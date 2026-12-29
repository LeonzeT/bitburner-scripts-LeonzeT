#!/usr/bin/env python3
"""Strict full-state matched native sequence runner parity; no competition evidence."""
import json,pathlib,hashlib,sys
root=pathlib.Path(sys.argv[1]);mode=sys.argv[2]
pairs=[('legacy',0),('reordered',0)] if mode=='gate' else [('legacy',0),('legacy',42)]
duration=600 if mode=='gate' else 8100
sample=30 if mode=='gate' else 180
def sha(x):return hashlib.sha256(json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
def arm(o,seed,v):
    d=root/f'{mode}-{o}-s{seed}-v{v}'
    r=json.loads((d/'workload.json').read_text())
    m=dict(l.split('=',1) for l in (d/'manifest.txt').read_text().splitlines() if '=' in l)
    p=r['startingProfile']; expected={"1":2,"4":3,"5":1}
    assert {str(n):l for n,l in p['sourceFiles']}==expected
    assert p['homeRam']==32 and p['nativeHome']==32 and p['skills']['hacking']==1 and p['cash']==1262
    assert not p['sleeves'] and p['karma']==0 and not p['factions']
    assert m['timer_single_scan']==str(v) and m['seed']==str(seed) and m['exit_code']=='0'
    assert json.loads(m['strategy_config'])['bn3-bootstrap-pilot'] is True
    assert r['node']==(3 if o=='legacy' else 2) and r['cycleCount']==duration*5 and r['cleanupClock']['valid'] and r['trace'][-1]['seconds']==duration
    assert r['preimportRng'] and r['workerMapRealm'] and r['sequenceName']==o
    assert r['sequenceFailure'] is None and r['terminalNativeError'] is None
    assert not r['sequenceTransitions'] and not r['verifiedCommonGoal'] and {str(k):v for k,v in r['finalSourceFiles'].items()}==expected
    assert not any(r[k] for k in ('errors','consoleErrors','nativeErrors'))
    observed=[s['sequence']['selection'] for s in r['trace'] if s.get('sequence',{}).get('selection')]
    assert observed and all(s['name']==o and s['next']['node']==(3 if o=='legacy' else 1) and s['owned']==expected for s in observed)
    log=(d/'runner.log').read_text()
    def records(tag):return [json.loads(l.split(tag+' ',1)[1]) for l in log.splitlines() if tag+' {' in l]
    rows=records('HACK_SAMPLE')
    assert len(rows)==duration//sample and [s['seconds'] for s in rows]==list(range(sample,duration+1,sample))
    assert all(s['cycles']==5*s['seconds'] for s in rows)
    reset=records('NATIVE_AUG_RESET')
    assert reset==r['resetHistory']
    perf=records('PERF_TIMING')
    assert len(perf)==len(rows)
    if mode=='parity':
        assert any(s['homeRam']>=64 for s in rows)
        assert any(s['homeRam']>=64 and any(w['name']=='hacking/hwgw-manager.js' for w in s.get('running',[])) for s in rows)
        assert not any(s['homeRam']<64 and any(w['name']=='hacking/hwgw-manager.js' for w in s.get('running',[])) for s in rows)
        assert (rows[-1].get('nodeIncome') or {}).get('hacking',0)>0
    return r,rows,reset,sum(x['advanceMs']+x['observeMs']+x['journalMs'] for x in perf)
for o,seed in pairs:
    a,ar,ares,at=arm(o,seed,0);b,br,bres,bt=arm(o,seed,1)
    assert ar==br,('full sample divergence',o,seed,[i for i,(x,y) in enumerate(zip(ar,br)) if x!=y][:10])
    assert a['trace']==b['trace'],('full native trace divergence',o,seed)
    assert ares==bres and a['seed']==b['seed'] and a['finalSourceFiles']==b['finalSourceFiles']
    print('SEQUENCE_ACCEL_PAIR '+json.dumps({'mode':mode,'order':o,'seed':seed,'rows':len(ar),'sha256':sha(ar),'resets':len(ares),'resetSha256':sha(ares),'rng':a['seed'],'nativeSeconds':duration,
        'baselineHostMs':at,'candidateHostMs':bt,'speedup':at/bt,'last':{k:ar[-1].get(k) for k in ('cash','hack','homeRam','nodeIncome')},'exact':True},separators=(',',':')))
print('SEQUENCE_ACCEL_GATE '+json.dumps({'mode':mode,'pairs':len(pairs),'exact':True,'fixtureOrBoundedOnly':True},separators=(',',':')))
