#!/usr/bin/env python3
"""Verify actual native victory or classify censor/failure; compare same-seed controls strictly."""
import sys,json,pathlib
def read(p):return json.loads(p.read_text())
def emit(tag,obj):print(tag,json.dumps(obj,separators=(',',':'),sort_keys=True),flush=True)
def arm(d):
    d=pathlib.Path(d); log=(d/'runner.log').read_text() if (d/'runner.log').exists() else ''
    def records(tag):return [json.loads(x.split(tag+' ',1)[1]) for x in log.splitlines() if tag+' {' in x]
    samples=records('HACK_SAMPLE'); perf=records('PERF_TIMING'); transitions=records('NATIVE_NODE_TRANSITION'); terminals=records('NATIVE_TERMINAL_ERROR')
    r=read(d/'workload.json') if (d/'workload.json').exists() else {}
    transition=r.get('nodeTransition')
    verified=bool(transition and transition.get('verified') is True and transition['from']==2 and transition['to']==1 and transition['startingNodeSourceLevel']==0 and transition['sourceLevel']==1 and transition['actualNodeReset']>transition['startingNodeReset'] and 0<transition['seconds']<=172800 and transitions==[transition])
    errors={k:r.get(k) for k in ('errors','consoleErrors','nativeErrors')}
    clean=all(v==[] for v in errors.values()) and r.get('terminalNativeError') is None and not terminals
    valid=verified and clean and r.get('preimportRng') is True and r.get('workerMapRealm') is True and r.get('duration')==172800
    # Count completed perf chunks only. An unfinished chunk after a wall timeout is censored, not zero.
    last=samples[-1] if samples else None
    outcome='verified-native-victory' if valid else ('native-or-runtime-error' if terminals or any(v for v in errors.values()) else 'censored-or-incomplete')
    info={'outcome':outcome,'transition':transition or (transitions[-1] if transitions else None),'lastValidSampleSeconds':next((x['seconds'] for x in reversed(samples) if x.get('nodeProgress') and x['seconds']<=172800),None),
          'clockCleanup':r.get('cleanupClock'),'terminalError':terminals[-1] if terminals else None,'rng':r.get('seed'),'samples':len(samples),'perfChunks':len(perf),
          'measuredHostSeconds':sum(x['advanceMs']+x['observeMs']+x['journalMs'] for x in perf)/1000,'resetCount':len(r.get('resetHistory',[]))}
    emit('QUEUE_COMPLETION_ARM',info)
    return valid,info,samples,r
if sys.argv[1]=='arm':
    ok,*_=arm(sys.argv[2]);sys.exit(0 if ok else 1)
a,ai,asamples,ar=arm(sys.argv[2]);b,bi,bsamples,br=arm(sys.argv[3])
assert a and b,'Both actual native victories required'
assert asamples==bsamples,'Full recorded checkpoint divergence'
assert ar['resetHistory']==br['resetHistory'],'Augmentation reset divergence'
assert ar['nodeTransition']==br['nodeTransition'],'Actual native transition divergence'
assert ar['seed']==br['seed'],'Final RNG divergence'
emit('QUEUE_COMPLETION_PAIR',{'exact':True,'nativeSeconds':ar['nodeTransition']['seconds'],'sourceLevel':ar['nodeTransition']['sourceLevel'],'rng':ar['seed'],'fullSamples':len(asamples),'baselineHostSeconds':ai['measuredHostSeconds'],'candidateHostSeconds':bi['measuredHostSeconds'],'speedup':ai['measuredHostSeconds']/bi['measuredHostSeconds']})
