#!/usr/bin/env python3
"""Independent predeclared native seed42 timing holdout; epoch-scoped observation."""
import json,pathlib,sys,re,hashlib,collections
root,out=map(pathlib.Path,sys.argv[1:]);out.mkdir(parents=True,exist_ok=True)
BASE={"gang-handoff-pilot":True,"idle-crime-pilot":True,"headless-pilot":True,"benchmark-skip-go":True,"disable-casino":True,"disable-casino-crimes":True,"disable-auto-destroy-bn":False,"no-tail-windows":True,"corp-mode":"off","disable-bladeburner":True,"next-bn":1,"early-aug-budget-pilot":True}
def sha(x):return hashlib.sha256(json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
def rows(p):
    if not p.exists():return []
    result=[]
    for l in p.read_text(errors='replace').splitlines():
        try:result.append(json.loads(l))
        except json.JSONDecodeError:pass
    return result
def read(p):return json.loads(p.read_text()) if p.exists() else {}
def logs(s,tag):
    result=[]
    for l in s.splitlines():
        if tag+' {' in l:
            try:result.append(json.loads(l.split(tag+' ',1)[1]))
            except json.JSONDecodeError:pass
    return result
def emit(tag,x):print(tag,json.dumps(x,sort_keys=True,separators=(',',':')),flush=True)
def nf(a):return next((x['level'] for x in a if x['name']=='NeuroFlux Governor'),0)
def compact(s):
    if not s:return None
    a=s.get('installed') or [];inc=s.get('nodeIncome') or {}
    return {'seconds':s['seconds'],'cash':s.get('cash'),'hack':s.get('hack'),'homeRAM':s.get('homeRam'),'ordinary':sum(x['name']!='NeuroFlux Governor' for x in a),
      'NF':nf(a),'resets':len(s.get('resetHistory') or []),'augSpending':-inc['augmentations'] if isinstance(inc.get('augmentations'),(int,float)) else None,'redPill':(s.get('nodeProgress') or {}).get('redPill')}
def inspect(t):
    d=root/f'aug-holdout-s42-t{t}'
    r=read(d/'workload.json');raw=rows(d/'samples.jsonl');trace=rows(d/'aug-timing-events.jsonl')
    log=(d/'runner.log').read_text(errors='replace') if (d/'runner.log').exists() else ''
    m=dict(l.split('=',1) for l in (d/'manifest.txt').read_text().splitlines() if '=' in l) if (d/'manifest.txt').exists() else {}
    cfg=json.loads(m.get('strategy_config') or '{}');expect=dict(BASE)
    if t==16:expect['install-at-aug-plus-nf-count']=16
    setup=cfg==expect and m.get('seed')=='42' and m.get('policy')=='on' and m.get('mode')=='completion-comparison' and m.get('install_total_threshold')==str(t) and m.get('timing_observer')=='1'
    setup=setup and m.get('timer_single_scan')==m.get('timer_indexed_queue')==m.get('seed_preimport')==m.get('host_yield_immediate')==m.get('worker_map_realm')==m.get('stop_on_native_error')=='1'
    setup=setup and m.get('duration_seconds')=='172800' and m.get('sample_seconds')=='180' and m.get('jest_wall_timeout_ms')=='9000000' and m.get('shell_wall_limit')=='155m'
    setup=setup and dict(r.get('startingProfile',{}).get('sourceFiles',[]))=={1:3,4:3,10:3} and r.get('preimportRng') is True and r.get('workerMapRealm') is True
    valid=[s for s in raw if s.get('nodeProgress') and not s.get('postError') and not s.get('postTransition') and isinstance(s.get('seconds'),(float,int)) and 0<=s['seconds']<=172800 and s.get('cycles')==5*s['seconds']]
    resets=r.get('resetHistory') or logs(log,'NATIVE_AUG_RESET')
    tr=r.get('nodeTransition') or next(iter(logs(log,'NATIVE_NODE_TRANSITION')),None)
    errors={k:len(r[k]) if isinstance(r.get(k),list) else None for k in ('errors','consoleErrors','nativeErrors')}
    clean=bool(r and m.get('exit_code')=='0' and all(v==0 for v in errors.values()) and not r.get('terminalNativeError') and r.get('cleanupClock',{}).get('valid') is True)
    actual=bool(tr and tr.get('verified') and tr.get('from')==2 and tr.get('to')==1 and tr.get('startingNodeSourceLevel')==0 and tr.get('sourceLevel')==1 and tr.get('actualNodeReset',0)>tr.get('startingNodeReset',0) and 0<tr.get('seconds',0)<=172800)
    # Require every actual epoch to have direct evidence. Prefer native parsed
    # config after epoch-scoped dedup; waiting status directly exposes effective
    # live thresholds as an independent cross-check and fallback if logs roll.
    proof=[];bad=[];parsedCount=0
    if actual:
        bound=[0]+[x['gameResetAt'] for x in resets];startEpoch=tr['startingNodeReset']
        for i,start in enumerate(bound):
            end=bound[i+1] if i+1<len(bound) else tr['seconds'];epoch=startEpoch+round(start*1000)
            es=[e for e in trace if start<=e['seconds']<end]
            parsed=[e for e in es if e['kind']=='parsed-config'];waiting=[e for e in es if e['kind']=='waiting']
            cfgOK=bool(parsed) and all(e.get('augmentationEpoch')==epoch and e.get('parsedTotal')==t and e.get('parsedUnique')==8 for e in parsed)
            if parsed and not cfgOK:bad.append(f'epoch {i+1} parsed config mismatch')
            pairs=[]
            for e in waiting:
                found=re.search(r'Waiting for (\d+) new augs \(or (\d+) including NeuroFlux levels\)',e['message'])
                if not found or tuple(map(int,found.groups()))!=(e.get('waitingUnique'),e.get('waitingTotal')):bad.append(f'epoch {i+1} waiting parse mismatch');continue
                u,v=map(int,found.groups())
                if u<=1 or v<=1 or v-u!=t-8 or e.get('augmentationEpoch')!=epoch or abs(e['ageMs']-(e['seconds']-start)*1000)>=1:bad.append(f'epoch {i+1} effective threshold mismatch')
                else:pairs.append((u,v))
            waitOK=bool(pairs) and len(pairs)==len(waiting)
            if not(cfgOK or waitOK):bad.append(f'epoch {i+1} no direct live threshold proof')
            if i==0 and not cfgOK:bad.append('initial parsed config missing')
            parsedCount+=int(cfgOK)
            proof.append({'index':i+1,'epoch':epoch,'start':start,'end':end,'parsedConfigCount':len(parsed),'parsedConfigVerified':cfgOK,'waitingCount':len(waiting),'effectivePairs':sorted(set(pairs)),'waitingVerified':waitOK,'persistentInvokes':sum(e['kind']=='persistent-invoke' for e in es),'proof':'parsed+waiting' if cfgOK and waitOK else 'parsed' if cfgOK else 'waiting-runtime-fallback' if waitOK else 'missing'})
        # Every relevant epoch either parsed or direct live waiting. Require
        # actual post-reset parse if available; otherwise full waiting coverage
        # and source/callback persistence proof established in preceding audit.
        if not any(x['parsedConfigVerified'] for x in proof[1:]) and not all(x['waitingVerified'] for x in proof):bad.append('no post-reset parsed config and incomplete direct waiting proof')
    provenance=bool(proof and not bad)
    journalOK=bool(raw and raw==logs(log,'HACK_SAMPLE') and resets==logs(log,'NATIVE_AUG_RESET') and (not tr or [tr]==logs(log,'NATIVE_NODE_TRANSITION')))
    verified=bool(setup and clean and actual and provenance and journalOK)
    if not setup or not provenance:terminal='setup_or_provenance_unverified'
    elif verified:terminal='verified_completion'
    elif actual:terminal='transition_in_incomplete_or_error_run'
    elif any(v for v in errors.values() if v is not None) or r.get('terminalNativeError'):terminal='native_or_runtime_error'
    elif 'Exceeded timeout of 9000000 ms' in log or m.get('exit_code') in ('124','137'):terminal='right_censored_wall_cap'
    elif clean and valid and valid[-1]['seconds']>=172800:terminal='right_censored_game_horizon'
    else:terminal='unknown_incomplete'
    details=[]
    for x in resets:details.append({'index':x['index'],'gameResetAt':x['gameResetAt'],'ordinaryAdded':sum(a.get('levels',1) for a in x['added'] if a['name']!='NeuroFlux Governor'),'nfAdded':sum(a.get('levels',0) for a in x['added'] if a['name']=='NeuroFlux Governor'),'installedNF':nf(x['installed']),'installedOrdinary':sum(a['name']!='NeuroFlux Governor' for a in x['installed'])})
    final=resets[-1]['installed'] if resets else []
    perf=rows(d/'host-timing.jsonl')
    milestones={k:next((s['seconds'] for s in valid if f(s)),None) for k,f in {'redPill':lambda s:s['nodeProgress']['redPill'],'NMI':lambda s:s['nodeProgress']['nmi'],'4S':lambda s:s['stock']['full']}.items()}
    x={'seed':42,'threshold':t,'setupVerified':setup,'provenanceVerified':provenance,'journalVerified':journalOK,'terminal':terminal,'verifiedVictory':verified,'actualTransition':tr,'victorySeconds':tr['seconds'] if verified else None,'rng':r.get('seed'),
       'errors':errors,'cleanupClock':r.get('cleanupClock'),'resetCount':len(resets),'firstActualReset':resets[0]['gameResetAt'] if resets else None,'finalNF':nf(final),'finalOrdinary':sum(a['name']!='NeuroFlux Governor' for a in final),'resetDetails':details,
       'directEvidenceEpochCount':len(proof),'actualParsedEpochCount':parsedCount,'actualParsedAfterReset':any(z['parsedConfigVerified'] for z in proof[1:]),'proof':proof,'provenanceProblems':bad,
       'observedLogCounts':dict(collections.Counter(e['kind'] for e in trace)),'milestones':milestones,'lastValidCheckpoint':compact(valid[-1] if valid else {}),
       'sampleSha256':sha(raw),'resetSha256':sha(resets),'traceSha256':sha(trace),'hostSeconds':sum(x['advanceMs']+x['observeMs']+x['journalMs'] for x in perf)/1000}
    emit('AUG_TIMING_HOLDOUT_ARM',x)
    return x,valid
a,ar=inspect(12);b,br=inspect(16)
both=a['verifiedVictory'] and b['verifiedVictory']
delta=a['victorySeconds']-b['victorySeconds'] if both else None
pair={'seed':42,'bothVerifiedComparable':both,'threshold12Victory':a['victorySeconds'],'threshold16Victory':b['victorySeconds'],'threshold16SavedSeconds':delta,'threshold16Ratio':a['victorySeconds']/b['victorySeconds'] if both else None,'winner':('16' if delta>0 else '12' if delta<0 else 'tie') if both else None,'terminal12':a['terminal'],'terminal16':b['terminal']}
emit('AUG_TIMING_HOLDOUT_PAIR',pair)
aa={x['seconds']:x for x in ar};bb={x['seconds']:x for x in br};common=sorted(set(aa)&set(bb))
aligned=[{'seconds':s,'threshold12':compact(aa[s]),'threshold16':compact(bb[s])} for s in common if s%3600==0 or s==common[-1]]
(out/'holdout-summary.json').write_text(json.dumps({'arms':{'12':a,'16':b},'pair':pair,'aligned':aligned},indent=2)+'\n')
emit('AUG_TIMING_HOLDOUT_GATE',{'bothVerifiedComparable':both,'noWinnerForCensoredPair':True,'singleSeedHoldout':42})
