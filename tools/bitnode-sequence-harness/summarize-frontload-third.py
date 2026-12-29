#!/usr/bin/env python3
"""One actual native third-payout arm, compared with frozen two-payout evidence.
No victory claims from missing, failed, censored or unmatched native records."""
import json,sys,pathlib,math
root=pathlib.Path(sys.argv[1]);mode=sys.argv[2];horizon=8100 if mode=="gate" else 432000
p=root/'frontload-third'
def rows(path):
    if not path.exists():return []
    result=[]
    for l in path.read_text(errors='replace').splitlines():
        try:result.append(json.loads(l))
        except json.JSONDecodeError:pass
    return result
def load(path):return json.loads(path.read_text())
def equal(a,b,t=.01):return abs(a-b)<=t
m=dict(l.split("=",1) for l in (p/'manifest.txt').read_text().splitlines() if "=" in l) if (p/'manifest.txt').exists() else {}
cfg=json.loads(m.get('strategy_config','{}'))
raw=rows(p/'samples.jsonl')
def valid(x):return x.get('sequence') and not x.get('postError') and not x.get('postTransition') and 0<=x['seconds']<=horizon and equal(x['cycles']/5,x['seconds'],1e-6)
actual=[x for x in raw if valid(x)]
last=actual[-1] if actual else {}
if not (p/'workload.json').exists():
    print('FRONTLOAD_THIRD_GATE '+json.dumps({'verified':False,'terminal':'wall_censored' if m.get('exit_code') in ('124','137') else 'unverified_or_incomplete','lastValidSeconds':last.get('seconds'),'reason':'native terminal workload absent'}))
    sys.exit(1 if mode=='gate' else 0)
r=load(p/'workload.json'); oldroot=pathlib.Path('two-startup');old=load(next(oldroot.rglob('workload.json')))
oldm=dict(l.split("=",1) for l in next(oldroot.rglob('manifest.txt')).read_text().splitlines() if "=" in l)
oldcfg=json.loads(oldm['strategy_config'])
problems=[]
def require(ok,label):
    if not ok:problems.append(label)
require(cfg==dict(oldcfg,**{'frontload-home-third-payout-pilot':True}) and cfg['frontload-home-pilot'],'exact two-payout strategy plus third flag only')
require(m.get('seed')=='0' and m.get('mode')==mode and int(m['duration_seconds'])==horizon and m['timer_indexed_queue']=='1' and m['timer_single_scan']=='1','manifest')
require(r['startingProfile']==old['startingProfile'] and r['startingHome']==32 and r['startingCash']==1262,'actual fresh matching native profile')
v=r.get('uiCashModel') or {};require(not any(v.get(k) for k in ('workerFixture','resetFixture','staleFixture')) and 'events' in v,'actual no-gift nonfixture model')
log=(p/'runner.log').read_text(errors='replace')
def marks(tag):
    return [json.loads(l.split(tag+' ',1)[1]) for l in log.splitlines() if tag+' ' in l]
require(actual==[x for x in marks('HACK_SAMPLE') if valid(x)],'raw native checkpoint parity')
require([x['seconds'] for x in actual]==list(range(180,180*(len(actual)+1),180)),'contiguous native samples')
require(all(x['homeUsed']<=x['homeRam']+.00001 for x in actual),'actual home RAM use')
require(all(a['homeRam']<=b['homeRam'] and a['homeCores']<=b['homeCores'] for a,b in zip(actual,actual[1:])),'native home RAM/core continuity')
events=rows(p/'transitions.jsonl');require(events==r['sequenceTransitions']==marks('NATIVE_SEQUENCE_TRANSITION'),'actual native transitions')
resets=r['resetHistory'];require(resets==marks('NATIVE_AUG_RESET'),'actual native reset history')
models=v.get('events',[]);require(models==marks('MODELED_UI_EVENT'),'actual model event journal')
payouts=[e for e in models if e['kind']=='casino' and e['event']=='finish'];restarts=[e for e in models if e['kind']=='casino' and e['event']=='restart']
require(len(payouts)>=3 and len(payouts)==len(restarts) and len({(e['nodeReset'],e['augReset']) for e in payouts})==len(payouts),'unique actual payout/restart epochs')
require(all(equal(e['sourceAfter'],1e10) and equal(e['sourceAfter']-e['sourceBefore'],e['payout']) and equal(e['sourceNodeAfter']-e['sourceNodeBefore'],e['payout']) for e in payouts),'native modeled casino ledger')
obs=r.get('frontloadRecords',[]);require(obs==marks('FRONTLOAD_HOME_OBSERVED'),'native transaction record parity')
receipt=obs[-1]['record'] if obs else None;oldrec=old['frontloadRecords'][-1]['record']
require(receipt is not None and receipt.get('stage')=='done' and receipt.get('third',{}).get('ok'),'native third-payout receipt')
require(len(resets)>=2 and resets[0]==old['resetHistory'][0],'actual first reset exact to two-payout result')
require([x for x in actual if x['seconds']<=180]==[x for x in rows(next(oldroot.rglob('samples.jsonl'))) if x['seconds']<=180],'identical native first 180-second checkpoint')
prefix_old=old['uiCashModel']['events'];cut=prefix_old[-1]['at']
require([e for e in models if e['at']<=cut]==prefix_old,'identical model event sequence through second actual payout/restart')
if receipt and receipt.get('stage')=='done':
    require(receipt['firstEpoch']==oldrec['firstEpoch'] and receipt['secondEpoch']==oldrec['secondEpoch'] and receipt['ram']==oldrec['ram'] and receipt['core']==oldrec['core'],'identical native RAM/core quote/debits and prior cash')
    third=receipt['third'];p3=(payouts+[{}, {}, {}])[2]
    require(third['ram']==2048 and third['cores']==2 and third['queuedCount']==0 and third['installed']==oldrec['ram']['installed'] and third['casino']==1e10 and third['nodeCasino']==3e10 and third['epoch']==receipt['thirdEpoch']==p3.get('augReset'),'actual third payout ledger and hardware preserved')
    require(equal(third['cash'],p3.get('cashAfter',-1e99),1000),'third actual payout retained before ordinary progression')
    second=[e for e in resets if equal(receipt['firstEpoch']+1000*e['gameResetAt'],receipt['thirdEpoch'],1)]
    require(len(second)==1 and second[0]['index']==2 and not second[0]['added'] and not second[0]['largestObservedQueue'] and [x['name'] for x in second[0]['installed']]==oldrec['ram']['installed'] and second[0]['postResetFirstTick']['homeRam']==2048,'second native no-augmentation bootstrap reset')
    require(receipt['updatedAt']>=p3.get('at',1e99),'actual verification after third payout')
clean=m.get('exit_code')=='0' and not any(r[k] for k in ('errors','nativeErrors','consoleErrors')) and not r['terminalNativeError'] and not r['sequenceFailure'] and r['cleanupClock']['valid']
income=last.get('nodeIncome',{});productive=any(income.get(k,0)>0 for k in ('hacking','codingcontract','darknet'))
prefixVerified=None
if mode=='gate':
    ev=r.get('sharedRamEvents',[])
    outputs=sum(1 for x in actual if x.get('affordableAugs') is not None)
    scans=sum('Got ' in l and ' servers.' in l for e in ev if e['event']=='end' and e['name'].endswith('contractor.js') for l in e.get('logs',[]))
    require(clean and len(actual)==45 and last.get('seconds')==8100 and r['cleanupClock']['rawSeconds']==8100 and not events,'clean full startup horizon')
    require(productive and outputs>0 and scans>0,'actual productive nonmodel income, faction output, scans')
    terminal='clean_startup' if not problems else 'startup_failed'
else:
    prefix=pathlib.Path('third-startup');pr=load(next(prefix.rglob('workload.json')))
    cutoff=pr['uiCashModel']['events'][0]['nodeReset']+8100000
    prefixVerified=([x for x in actual if x['seconds']<=8100]==rows(next(prefix.rglob('samples.jsonl'))) and [e for e in models if e['at']<=cutoff]==pr['uiCashModel']['events'] and [e for e in resets if e['gameResetAt']<=8100]==pr['resetHistory'] and [x for x in obs if x['seconds']<=8100]==pr['frontloadRecords'] and r['frontloadPrefixRng']==pr['seed'])
    require(prefixVerified,'exact prior native third 8100s prefix and RNG')
    credit=r.get('firstCreditStop')
    first=bool(credit and credit['verified'] and credit['credit']=='3.1' and credit['from']==3 and credit['to']==3 and credit['before']=={'1':2,'4':3,'5':1} and credit['after']=={'1':2,'3':1,'4':3,'5':1} and len(events)==1 and events[0]==credit and r['terminalPersistent']['sourceFiles']==credit['after'] and credit['actualNodeReset']>credit['previousNodeReset'])
    if not problems and clean and first:terminal='verified_first_credit'
    elif r.get('terminalNativeError') or r.get('sequenceFailure') or any(r[k] for k in ('errors','nativeErrors','consoleErrors')):terminal='native_runtime_error'
    elif m.get('exit_code') in ('124','137') or 'Exceeded timeout of 9000000 ms' in log:terminal='wall_censored'
    elif clean and last.get('seconds')==horizon:terminal='game_censored'
    else:terminal='unverified_or_incomplete'
result={'mode':mode,'terminal':terminal,'problems':problems,'config':cfg,'clean':clean,'lastValidSeconds':last.get('seconds'),'nativeRows':len(actual),'homeRam':last.get('homeRam'),'homeCores':last.get('homeCores'),'cash':last.get('cash'),'hack':last.get('hack'),'nodeIncome':income,'bootstrap':receipt,'nativeResets':len(resets),'modelPayouts':payouts,'modelRestarts':restarts,'firstCredit':r.get('firstCreditStop'),'cleanup':r['cleanupClock'],'prefixVerified':prefixVerified,'errorCounts':{k:len(r[k]) for k in ('errors','nativeErrors','consoleErrors')},'nativeError':r['terminalNativeError'],'rngAtCleanup':r['seed'],'hostSeconds':sum(x['advanceMs']+x['observeMs']+x['journalMs'] for x in rows(p/'host-timing.jsonl'))/1000}
if mode=='gate':
    result.update({'contractorScans':scans,'factionOutputSamples':outputs})
else:
    ref=load(next(pathlib.Path('two-completion').rglob('frontload-summary.json')))['arms']['frontload']
    refok=(ref['terminal']=='verified_first_credit' and ref.get('historical8100PrefixVerified') is True and ref['clean'] and not ref['problems'] and cfg==dict(ref['config'],**{'frontload-home-third-payout-pilot':True}))
    if terminal=='verified_first_credit' and refok:
        a,b=ref['firstCredit']['seconds'],r['firstCreditStop']['seconds']
        result['comparison']={'bothVerified':True,'twoNativeSeconds':a,'threeNativeSeconds':b,'savedSeconds':a-b,'shorterPercent':100*(a-b)/a}
    else:result['comparison']={'bothVerified':False,'twoTerminal':ref['terminal'],'threeTerminal':terminal}
print('FRONTLOAD_THIRD_ARM '+json.dumps(result,separators=(',',':')))
ok=terminal==('clean_startup' if mode=='gate' else 'verified_first_credit')
print('FRONTLOAD_THIRD_GATE '+json.dumps({'mode':mode,'verified':ok,'nativeActualNoGift':True}))
(root/'frontload-third-summary.json').write_text(json.dumps(result,indent=2))
if mode=='gate':assert ok
