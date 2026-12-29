#!/usr/bin/env python3
"""Native 12 vs 16 NF-inclusive install timing; exact evidence, no censored winner."""
import pathlib,json,hashlib,sys,re,collections
root,out=map(pathlib.Path,sys.argv[1:]);out.mkdir(parents=True,exist_ok=True)
BASE={"gang-handoff-pilot":True,"idle-crime-pilot":True,"headless-pilot":True,"benchmark-skip-go":True,
 "disable-casino":True,"disable-casino-crimes":True,"disable-auto-destroy-bn":False,"no-tail-windows":True,
 "corp-mode":"off","disable-bladeburner":True,"next-bn":1,"early-aug-budget-pilot":True}
def read(p):return json.loads(p.read_text()) if p.exists() else {}
def rows(p):
    ans=[]
    if p.exists():
        for l in p.read_text(errors='replace').splitlines():
            try:ans.append(json.loads(l))
            except json.JSONDecodeError:pass
    return ans
def sha(x):return hashlib.sha256(json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
def emit(tag,x):print(tag,json.dumps(x,separators=(',',':'),sort_keys=True),flush=True)
def logrows(log,tag):
    ans=[]
    for l in log.splitlines():
        if tag+' {' in l:
            try:ans.append(json.loads(l.split(tag+' ',1)[1]))
            except json.JSONDecodeError:pass
    return ans
def nfg(a):return next((x['level'] for x in a if x['name']=='NeuroFlux Governor'),0)
def compact(s):
    if not s:return None
    a=s.get('installed') or [];node=s.get('nodeProgress') or {};inc=s.get('nodeIncome') or {}
    return {'seconds':s['seconds'],'cash':s.get('cash'),'hack':s.get('hack'),'homeRAM':s.get('homeRam'),
        'installedOrdinary':len([x for x in a if x['name']!='NeuroFlux Governor']),'installedNF':nfg(a),'resetCount':len(s.get('resetHistory') or []),
        'augSpending':-inc['augmentations'] if isinstance(inc.get('augmentations'),(int,float)) else None,
        'affordableAugs':s.get('affordableAugs'),'redPill':node.get('redPill'),'daemonReady':node.get('daemonHackReady')}
# Original gate assumed PID uniquely identifies a process across augmentation
# prestige; native resetPidCounter() reuses PID1. Preserve its failure receipt.
# Direct existing native waiting status is emitted from active installThresholds
# values, independent of eventual outcome; nonfloor threshold gap is exact.
AUDIT_HASHES={
 (0,16):("ceeca2fda6919c0d5160b7d9f830b03adf9babf2d022f211b0d7f43fc329100b","70a53a2d2b7be7322f18aca11b17581673022c6dee6f1dd2c6443194d177f6ec","cfdb4c7ab8e583acd1c7fa2eeab291a1414cc07562ada8f02e5ac4003b9f789f",78343.6,1767303943461,960421303),
 (126,12):("22296006a2a666219d4fd33d2e41ebc07d84392ab36c7030c884c9569b311bd8","991f493cf4c435616bfe2a9db30ed78c0ebd29babb9008061d077b6b6d185269","ba1cc746e5ea05ffbc370fb9807720c53047995b4b181cba16214415cbb8277e",84957,1767310556950,3952552671),
 (126,16):("22066724443ec7b4a328a0298c51adb45752f5195a1d5e42453f7effb9270cd0","5a0f5853d7706ce3000740bd7fcee9f5d44989825ef895bef1083a4a7fe5a74a","4e809d1756c0e17af82566d3f3a33186cebeb8e4a0a0e86bad1999c8fc9f68bf",78910.6,1767304510409,1561428897)
}
def effective_audit(seed,t,raw,resets,trace,tr,r):
    expected=AUDIT_HASHES[(seed,t)]
    assert (sha(raw),sha(resets),sha(trace),tr['seconds'],tr['actualNodeReset'],r['seed'])==expected,'artifact fingerprint/terminal mismatch'
    bound=[0]+[x['gameResetAt'] for x in resets]
    allwait=[e for e in trace if e['kind']=='waiting']
    proof=[]
    for i,start in enumerate(bound):
        end=bound[i+1] if i+1<len(bound) else tr['seconds']
        es=[e for e in trace if start<=e['seconds']<end]
        waiting=[e for e in es if e['kind']=='waiting']
        invokes=[e for e in es if e['kind']=='persistent-invoke']
        assert waiting,'no direct runtime threshold evidence in cycle'
        assert len(invokes)==(1 if i<len(resets) else 0),'invocation evidence does not match actual install interval'
        pairs=[]
        for e in waiting:
            match=re.search(r'Waiting for (\d+) new augs \(or (\d+) including NeuroFlux levels\)',e['message'])
            assert match and tuple(map(int,match.groups()))==(e['waitingUnique'],e['waitingTotal'])
            u,v=map(int,match.groups())
            assert u>1 and v>1 and v-u==t-8,'effective live threshold gap mismatch'
            # Native observer timestamp/age confirm this belongs to actual
            # Aug reset epoch, not reused PID's previous lifetime.
            assert abs(e['ageMs']-(e['seconds']-start)*1000)<1.0
            assert e['pid']==1
            pairs.append((u,v))
        proof.append({'cycle':i+1,'start':start,'end':end,'waitCount':len(waiting),'effectivePairs':sorted(set(pairs)),'firstWaitAt':waiting[0]['seconds'],'persistentInvokeCount':len(invokes)})
    assert sum(x['waitCount'] for x in proof)==len(allwait)
    # Observer selects only actual home.runningScriptMap key autopilot.js*[].
    assert all(w.get('args')==[] for w in r['workers'].values() if w.get('name')=='autopilot.js')
    return {'complete':True,'cycleCount':len(proof),'waitCount':len(allwait),'effectiveGap':t-8,'cycles':proof,'traceSha256':sha(trace)}
def arm(d,seed,t,historical=False,prior126=False):
    m=dict(l.split('=',1) for l in (d/'manifest.txt').read_text().splitlines() if '=' in l) if (d/'manifest.txt').exists() else {}
    r=read(d/'workload.json');raw=rows(d/'samples.jsonl');trace=rows(d/'aug-timing-events.jsonl')
    log=(d/'runner.log').read_text(errors='replace') if (d/'runner.log').exists() else ''
    cfg=json.loads(m.get('strategy_config') or '{}');expected=dict(BASE)
    if t==16:expected['install-at-aug-plus-nf-count']=16
    setup=(cfg==expected and m.get('mode')=='completion-comparison' and m.get('seed')==str(seed) and m.get('policy')=='on'
        and m.get('duration_seconds')=='172800' and m.get('sample_seconds')=='180' and m.get('jest_wall_timeout_ms')=='9000000' and m.get('shell_wall_limit')=='155m'
        and m.get('seed_preimport')==m.get('host_yield_immediate')==m.get('worker_map_realm')==m.get('stop_on_native_error')=='1'
        and m.get('source_files')=='synthetic SF1=3 SF4=3 SF10=3' and dict(r.get('startingProfile',{}).get('sourceFiles',[]))=={1:3,4:3,10:3}
        and r.get('preimportRng') is True and r.get('workerMapRealm') is True)
    valid=[x for x in raw if x.get('nodeProgress') and not x.get('postError') and not x.get('postTransition') and isinstance(x.get('seconds'),(int,float)) and 0<=x['seconds']<=172800 and x.get('cycles')==5*x['seconds']]
    resets=r.get('resetHistory') or logrows(log,'NATIVE_AUG_RESET')
    tr=r.get('nodeTransition') or next(iter(logrows(log,'NATIVE_NODE_TRANSITION')),None)
    configLogs=[x for x in trace if x.get('kind')=='parsed-config']
    afterReset=bool(resets and any(x['seconds']>resets[0]['gameResetAt'] for x in configLogs))
    parsedInitial=bool(configLogs and all(x.get('parsedTotal')==t and x.get('parsedUnique')==8 and x.get('parsedCountdown')==300000 for x in configLogs))
    originalParsed=bool(parsedInitial and (not resets or afterReset))
    audit=None
    if historical:
        provenance=(m.get('revision')=='e781e95df6b6a15eca359a29f25a6c5183fe6549' and m.get('timer_single_scan')==m.get('timer_indexed_queue')=='1'
          and sha(raw)=='f490a1d2249b287457fbe31a29b0ffcbdaeb8c568c187e02d8f49c3465984170' and sha(resets)=='29ac54fb8b1af732687d98bcb17bbc325df8193925754fb69904c089e2ef207a')
        parserStatus='source default12 and exact immutable historical runtime/config; no new trace'
    elif prior126:
        provenance=(m.get('revision')=='bd0d70ee4084800ffe763edf3580c81b0b6f50b8')
        parserStatus='historical source default12; no observer'
    else:
        audit=effective_audit(seed,t,raw,resets,trace,tr,r)
        provenance=(m.get('timer_single_scan')==m.get('timer_indexed_queue')=='1' and m.get('install_total_threshold')==str(t) and m.get('timing_observer')=='1' and parsedInitial and audit['complete'])
        parserStatus='initial parsed native settings plus direct effective waiting-threshold evidence in EVERY native reset epoch; original PID-only dedup bug preserved'
    errors={k:len(r[k]) if isinstance(r.get(k),list) else None for k in ('errors','consoleErrors','nativeErrors')}
    clean=(m.get('exit_code')=='0' and bool(r) and all(v==0 for v in errors.values()) and not r.get('terminalNativeError') and not logrows(log,'NATIVE_TERMINAL_ERROR'))
    confirmed=bool(tr and tr.get('verified') and tr.get('from')==2 and tr.get('to')==1 and tr.get('startingNodeSourceLevel')==0 and tr.get('sourceLevel')==1 and tr.get('actualNodeReset',0)>tr.get('startingNodeReset',0) and 0<tr.get('seconds',0)<=172800)
    verified=bool(setup and provenance and clean and confirmed)
    if not setup or not provenance:terminal='setup_or_provenance_unverified'
    elif verified:terminal='verified_completion'
    elif confirmed:terminal='transition_in_incomplete_or_error_run'
    elif any(v for v in errors.values() if v is not None) or r.get('terminalNativeError'):terminal='native_or_runtime_error'
    elif 'Exceeded timeout of 9000000 ms' in log or m.get('exit_code') in ('124','137'):terminal='right_censored_wall_cap'
    elif clean and valid and valid[-1]['seconds']>=172800:terminal='right_censored_game_horizon'
    else:terminal='incomplete_or_unknown'
    perf=rows(d/'host-timing.jsonl')
    last=valid[-1] if valid else {}
    endInstalled=resets[-1]['installed'] if resets else last.get('installed') or []
    detailed=[]
    for e in resets:
        a=e.get('added') or []
        ordinary=sum(x.get('levels',1) for x in a if x['name']!='NeuroFlux Governor')
        nf=sum(x.get('levels',0) for x in a if x['name']=='NeuroFlux Governor')
        detailed.append({'index':e['index'],'gameResetAt':e['gameResetAt'],'firstQueueObservedAt':e.get('firstQueueObservedAt'),'ordinaryAdded':ordinary,'nfAdded':nf,'installedNF':nfg(e['installed']),'installedOrdinary':len([x for x in e['installed'] if x['name']!='NeuroFlux Governor'])})
    kinds={k:sum(x.get('kind')==k for x in trace) for k in ('parsed-config','waiting','reserving','extension','quick','favor','invoke','persistent-invoke')}
    milestones={k:next((s['seconds'] for s in valid if predicate(s)),None) for k,predicate in {'redPill':lambda s:s['nodeProgress']['redPill'],'daemonReady':lambda s:s['nodeProgress']['daemonHackReady'],'NMI':lambda s:s['nodeProgress']['nmi'],'4S':lambda s:s['stock']['full']}.items()}
    info={'seed':seed,'threshold':t,'historicalReuse':historical,'setupVerified':setup,'provenanceVerified':provenance,'parsedThresholdEvidence':parserStatus,
        'parsedConfigPIDs':len(set(x['pid'] for x in configLogs)),'parsedAfterFirstReset':afterReset,'originalParsedGate':originalParsed,'effectiveCycleAudit':audit,'observerEventCounts':kinds,'terminal':terminal,'verifiedVictory':verified,
        'victorySeconds':tr['seconds'] if verified else None,'transition':tr,'rng':r.get('seed'),'resetCount':len(resets),'firstActualReset':resets[0]['gameResetAt'] if resets else None,
        'resetDetails':detailed,'finalInstalledNF':nfg(endInstalled),'finalOrdinary':len([x for x in endInstalled if x['name']!='NeuroFlux Governor']),
        'milestones':milestones,'lastValidCheckpoint':compact(last),'errors':errors,'cleanupClock':r.get('cleanupClock'),
        'hostSeconds':sum(x['advanceMs']+x['observeMs']+x['journalMs'] for x in perf)/1000,'sampleCount':len(valid),'rawSampleSha256':sha(raw),'resetSha256':sha(resets)}
    return info,raw,resets,tr,r,valid,trace
arms={}; evidence={}
for seed in (0,126):
    for t in (12,16):
        d=root/f'aug-timing-s{seed}-t{t}'
        x=arm(d,seed,t,historical=(seed,t)==(0,12))
        arms[f'{seed}-{t}']=x[0];evidence[(seed,t)]=x
        emit('AUG_TIMING_AUDITED_ARM',x[0])
prior=arm(root/'historical126',126,12,prior126=True);fresh=evidence[(126,12)]
cross=bool(prior[0]['verifiedVictory'] and fresh[0]['verifiedVictory'] and prior[1:4]==fresh[1:4] and prior[4].get('seed')==fresh[4].get('seed'))
emit('AUG_TIMING_AUDITED_HISTORICAL126',{'exact':cross,'historicalVictory':prior[0]['victorySeconds'],'freshVictory':fresh[0]['victorySeconds'],'historicalRng':prior[0]['rng'],'freshRng':fresh[0]['rng']})
pairs={};aligned={}
for seed in (0,126):
    a,b=arms[f'{seed}-12'],arms[f'{seed}-16']
    both=a['verifiedVictory'] and b['verifiedVictory'] and (seed!=126 or cross)
    delta=(a['victorySeconds']-b['victorySeconds']) if both else None
    row={'seed':seed,'bothVerifiedComparable':both,'threshold12Victory':a['victorySeconds'],'threshold16Victory':b['victorySeconds'],'threshold16SavedSeconds':delta,
         'threshold16Ratio':a['victorySeconds']/b['victorySeconds'] if both else None,'winner':('16' if delta>0 else '12' if delta<0 else 'tie') if both else None,
         'terminal12':a['terminal'],'terminal16':b['terminal']}
    pairs[str(seed)]=row;emit('AUG_TIMING_AUDITED_PAIR',row)
    aa={x['seconds']:x for x in evidence[(seed,12)][5]};bb={x['seconds']:x for x in evidence[(seed,16)][5]}
    common=sorted(aa.keys()&bb.keys());aligned[str(seed)]=[{'seconds':t,'threshold12':compact(aa[t]),'threshold16':compact(bb[t])} for t in common if t%3600==0 or t==common[-1]]
(out/'timing-summary.json').write_text(json.dumps({'arms':arms,'pairs':pairs,'historical126Exact':cross,'aligned':aligned,'observedTimingLogs':{f'{s}-{t}':evidence[(s,t)][6] for s in (0,126) for t in (12,16)}},indent=2)+'\n')
emit('AUG_TIMING_AUDITED_GATE',{'pairsBothVerified':sum(x['bothVerifiedComparable'] for x in pairs.values()),'historical126Exact':cross,'noWinnerForCensoredPair':True})
