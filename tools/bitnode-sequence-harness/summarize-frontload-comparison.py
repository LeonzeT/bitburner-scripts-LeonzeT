#!/usr/bin/env python3
"""Verify native bootstrap receipts and matched actual first BN3 credit (if reached).
Failed/censored arms never become completion-time winners."""
import json,sys,pathlib,math,hashlib
root=pathlib.Path(sys.argv[1]); mode=sys.argv[2]; horizon=8100 if mode=="gate" else 432000
def rows(p):
    if not p.exists():return []
    return [json.loads(l) for l in p.read_text().splitlines() if l.strip()]
def same(a,b,tol=.01):return abs(a-b)<=tol
def inspect(lane):
    p=root/('frontload-'+lane)
    m=dict(l.split("=",1) for l in (p/'manifest.txt').read_text().splitlines() if "=" in l) if (p/'manifest.txt').exists() else {}
    cfg=json.loads(m.get('strategy_config','{}'))
    if not (p/'workload.json').exists():
        partial=[]
        if (p/'samples.jsonl').exists():
            for line in (p/'samples.jsonl').read_text(errors="replace").splitlines():
                try:
                    x=json.loads(line)
                    if x.get('sequence') and not x.get('postError') and not x.get('postTransition') and 0<=x['seconds']<=horizon and abs(x['cycles']/5-x['seconds'])<1e-6:partial.append(x)
                except (ValueError,KeyError):pass
        terminal='wall_censored' if m.get('exit_code') in ('124','137') else 'unverified_or_incomplete'
        result={'lane':lane,'config':cfg,'terminal':terminal,'problems':['native workload result absent; no verified credit'],'clean':False,'lastValidSeconds':partial[-1]['seconds'] if partial else None,'nativeRows':len(partial),'firstCredit':None}
        print('FRONTLOAD_ARM '+json.dumps(result,separators=(',',':')));return result
    r=json.loads((p/'workload.json').read_text())
    problems=[]
    def require(ok,label):
        if not ok:problems.append(label)
    require(m['seed']=='0' and m['mode']==mode and int(m['duration_seconds'])==horizon and m['timer_indexed_queue']=='1' and m['timer_single_scan']=='1','manifest')
    require(cfg['startup-shared-ram-pilot'] and cfg['contractor-admission-pilot'] and not cfg['bn3-bootstrap-pilot'] and not cfg['early-aug-budget-pilot'] and cfg['frontload-home-pilot']==(lane=='frontload'),'policy')
    require(not cfg['disable-casino'] and not cfg['disable-casino-crimes'] and cfg['infiltration-mode']=='bootstrap','modeled casino config')
    require(r['startingCash']==1262 and r['startingHome']==32 and r['startingProfile']['sourceFiles']==[[1,2],[4,3],[5,1]],'native fresh start')
    v=r.get('uiCashModel') or {};require(not any(v.get(k) for k in ('workerFixture','resetFixture','staleFixture')) and 'events' in v,'native nonfixture model')
    raw=rows(p/'samples.jsonl')
    def valid(x):return x.get('sequence') and not x.get('postError') and not x.get('postTransition') and 0<=x['seconds']<=horizon and same(x['cycles']/5,x['seconds'],1e-6)
    actual=[x for x in raw if valid(x)]
    log=(p/'runner.log').read_text(errors='replace')
    def marks(tag):
        result=[]
        for l in log.splitlines():
            if tag+' ' in l:
                try:result.append(json.loads(l.split(tag+' ',1)[1]))
                except json.JSONDecodeError:pass
        return result
    require(actual==[x for x in marks("HACK_SAMPLE") if valid(x)],'raw sample parity')
    require([x['seconds'] for x in actual]==list(range(180,180*(len(actual)+1),180)),'contiguous native samples')
    require(all(x['homeUsed']<=x['homeRam']+.00001 for x in actual),'actual home RAM use')
    require(all(a['homeRam']<=b['homeRam'] and a['homeCores']<=b['homeCores'] for a,b in zip(actual,actual[1:])),'native home upgrade monotonicity')
    events=rows(p/'transitions.jsonl');require(events==r['sequenceTransitions']==marks("NATIVE_SEQUENCE_TRANSITION"),'native transition journal')
    resets=r['resetHistory'];require(resets==marks("NATIVE_AUG_RESET"),'actual reset journal')
    modeled=v.get('events',[])
    require(modeled==marks("MODELED_UI_EVENT"),'model raw event journal')
    payouts=[e for e in modeled if e['kind']=='casino' and e['event']=='finish']
    restarts=[e for e in modeled if e['kind']=='casino' and e['event']=='restart']
    require(len(payouts)>0 and len(payouts)==len(restarts) and len({(e['nodeReset'],e['augReset']) for e in payouts})==len(payouts),'actual model payout/restart epochs')
    require(all(same(e['sourceAfter'],1e10) and same(e['sourceAfter']-e['sourceBefore'],e['payout']) and same(e['sourceNodeAfter']-e['sourceNodeBefore'],e['payout']) for e in payouts),'native modeled casino ledger')
    obs=r.get('frontloadRecords',[]);require(obs==marks("FRONTLOAD_HOME_OBSERVED"),'frontload observation parity')
    receipt=obs[-1]['record'] if obs else None
    if lane=='control':
        require(not obs,'normal AP has no bootstrap record')
    else:
        require(receipt is not None and receipt.get('stage')=='done','native bootstrap done')
        if receipt and receipt.get('stage')=='done':
            ram,core=receipt["ram"],receipt["core"];p1,p2=(payouts+[{},{}])[:2]
            require(len(payouts)>=2 and p1.get('augReset')==receipt['firstEpoch'] and p2.get('augReset')==receipt['secondEpoch'] and p1.get('nodeReset')==p2.get('nodeReset')==receipt['nodeReset'],'two actual bootstrap casino epochs')
            rr=ram['receipts'];require([x['before'] for x in rr]==[32,64,128,256,512,1024] and [x['after'] for x in rr]==[64,128,256,512,1024,2048],'actual native six RAM purchases')
            require(ram['start']==32 and ram['end']==2048 and ram['queuedCount']==core['queuedCount']==0 and ram['installed']==core['installed'],'fresh zero queued and unchanged installed list')
            require(all(x['cost']>0 and same(x['cashBefore']-x['cashAfter'],x['cost']) for x in rr) and same(ram['cashBefore']-ram['cashAfter'],sum(x['cost'] for x in rr)),'RAM native quote/debit')
            require(core['before']==1 and core['after']==2 and core['ram']==2048 and core['cost']>0 and same(core['cashBefore']-core['cashAfter'],core['cost']),'actual native core quote/debit')
            require(core['cashAfter']>0 and same(p2.get('cashAfter',-1e99),core['cashBefore'],1000),'second payout retained budget before normal controllers')
            native_boot=[e for e in resets if same(receipt['firstEpoch']+1000*e['gameResetAt'],receipt['secondEpoch'],1)]
            require(len(native_boot)==1 and native_boot[0]['index']==1 and not native_boot[0]['added'] and not native_boot[0]['largestObservedQueue'] and [x['name'] for x in native_boot[0]['installed']]==ram['installed'] and native_boot[0]['postResetFirstTick']['homeRam']==2048,'one actual no-augmentation bootstrap reset')
            require(receipt['updatedAt']>=p2.get('at',1e99),'core after actual second casino')
    last=actual[-1] if actual else {}
    nonmodel=last.get('nodeIncome',{})
    productive=any(nonmodel.get(k,0)>0 for k in ('hacking','codingcontract','darknet'))
    clean=m.get('exit_code')=='0' and not any(r[k] for k in ('errors','nativeErrors','consoleErrors')) and not r['terminalNativeError'] and not r['sequenceFailure'] and r['cleanupClock']['valid']
    credit=r.get('firstCreditStop')
    first_verified=bool(credit and credit['verified'] and credit['credit']=='3.1' and credit['from']==3 and credit['to']==3 and credit.get('goalReached') is False and credit['before']=={'1':2,'4':3,'5':1} and credit['after']=={'1':2,'3':1,'4':3,'5':1} and len(events)==1 and events[0]==credit and r['terminalPersistent']['sourceFiles']==credit['after'] and credit['actualNodeReset']>credit['previousNodeReset'])
    prefixVerified=None
    if mode=='tier1':
        proof=pathlib.Path('startup-proof')/('frontload-'+lane)
        old=json.loads(next(proof.rglob('workload.json')).read_text())
        previous=rows(next(proof.rglob('samples.jsonl')))
        pfx=[x for x in actual if x['seconds']<=8100]
        oldclock=old['startingProfile']
        require(r['startingProfile']==oldclock,'exact startup native initial profile')
        node_start=old['uiCashModel']['events'][0]['nodeReset']
        prefixEvents=[x for x in modeled if x['at']<=node_start+8100000]
        prefixResets=[x for x in resets if x['gameResetAt']<=8100]
        prefixObs=[x for x in obs if x['seconds']<=8100]
        rngmark=marks('FRONTLOAD_PREFIX_RNG')
        prefixVerified=(len(pfx)==45 and pfx==previous and prefixEvents==old['uiCashModel']['events'] and prefixResets==old['resetHistory'] and prefixObs==old['frontloadRecords'] and r.get('frontloadPrefixRng')==old['seed'] and rngmark==[{'seconds':8100,'seed':old['seed']}])
        require(prefixVerified,'exact prior native 8100s prefix state, model events, actual resets, transaction records, RNG')
    if mode=='gate':
        ev=r.get('sharedRamEvents',[])
        factionOutputSamples=sum(1 for x in actual if x.get('affordableAugs') is not None)
        scans=sum('Got ' in l and ' servers.' in l for e in ev if e['event']=='end' and e['name'].endswith('contractor.js') for l in e.get('logs',[]))
        require(factionOutputSamples>0 and scans>0,'actual faction output and contractor scans under shared RAM coordination')
        if lane=='control':
            proof=pathlib.Path('prior-shared')
            old=json.loads(next(proof.rglob('workload.json')).read_text())
            prev=rows(next(proof.rglob('samples.jsonl')))
            normalized=[{k:v for k,v in x.items() if k not in ('homeCores','frontloadRecord')} for x in actual]
            require(normalized==prev and r['seed']==old['seed'] and resets==old['resetHistory'] and modeled==old['uiCashModel']['events'],'control exact prior natural shared-RAM model replay')
        require(clean and len(actual)==45 and last.get('seconds')==8100 and r['cleanupClock']['rawSeconds']==8100,'bounded actual clean startup')
        require(productive,'native productive income after bootstrap')
        require(not events,'no fixture/early credit')
    terminal='clean_startup' if mode=='gate' and not problems else 'startup_failed'
    if mode!='gate':
        if not problems and clean and first_verified:terminal='verified_first_credit'
        elif r.get('terminalNativeError') or r.get('sequenceFailure') or any(r[k] for k in ('errors','nativeErrors','consoleErrors')):terminal='native_runtime_error'
        elif 'Exceeded timeout of 9000000 ms' in log or m.get('exit_code') in ('124','137'):terminal='wall_censored'
        elif clean and last.get('seconds')==horizon and not credit:terminal='game_censored'
        else:terminal='unverified_or_incomplete'
    out={'lane':lane,'config':cfg,'terminal':terminal,'problems':problems,'clean':clean,'lastValidSeconds':last.get('seconds'),'productive':productive,'homeRam':last.get('homeRam'),'homeCores':last.get('homeCores'),'cash':last.get('cash'),'hack':last.get('hack'),'nodeIncome':nonmodel,'bootstrap':receipt,'nativeResets':len(resets),'firstCredit':credit,'modelPayouts':payouts,'modelRestarts':restarts,'cleanup':r['cleanupClock'],'nativeError':r['terminalNativeError'],'rngAtCleanup':r['seed'],'nativeRows':len(actual),'historical8100PrefixVerified':prefixVerified,'prefixRng':r.get('frontloadPrefixRng'),'errorCounts':{k:len(r[k]) for k in ('errors','nativeErrors','consoleErrors')},'factionOutputSamples':factionOutputSamples if mode=='gate' else None,'contractorScans':scans if mode=='gate' else None}
    timing=rows(p/'host-timing.jsonl')
    out['measuredProcessingSeconds']=sum(x['advanceMs']+x['observeMs']+x['journalMs'] for x in timing)/1000
    print('FRONTLOAD_ARM '+json.dumps(out,separators=(',',':')))
    return out
arms={lane:inspect(lane) for lane in ('control','frontload')}
a,b=arms.values();diff={k for k in set(a['config'])|set(b['config']) if a['config'].get(k)!=b['config'].get(k)}
cfg_ok=bool(a['config'] and b['config'] and diff=={'frontload-home-pilot'})
ok=cfg_ok and all(x['terminal']==('clean_startup' if mode=='gate' else 'verified_first_credit') for x in arms.values())
pair={'mode':mode,'bothVerified':ok,'configDiff':sorted(diff),'controlTerminal':a['terminal'],'frontloadTerminal':b['terminal'],'controlLastValid':a['lastValidSeconds'],'frontloadLastValid':b['lastValidSeconds']}
if mode=='tier1' and ok:
    ac=a['firstCredit']['seconds'];bc=b['firstCredit']['seconds'];pair.update({'controlNativeSeconds':ac,'frontloadNativeSeconds':bc,'savedSeconds':ac-bc,'shorterPercent':100*(ac-bc)/ac})
print('FRONTLOAD_PAIR '+json.dumps(pair,separators=(',',':')))
print('FRONTLOAD_GATE '+json.dumps({'mode':mode,'bothVerified':ok,'nativeActualNoGift':True}))
(root/'frontload-summary.json').write_text(json.dumps({'arms':arms,'pair':pair},indent=2))
if mode=="gate":assert ok
