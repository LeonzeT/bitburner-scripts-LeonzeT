#!/usr/bin/env python3
"""Fail closed on exact state/order parity; profile and plain timings separately."""
import sys,json,pathlib,hashlib,collections,re
lane,root=sys.argv[1:]; root=pathlib.Path(root)
def load(p): return json.loads(p.read_text())
def emit(tag,x): print(tag,json.dumps(x,separators=(',',':'),sort_keys=True),flush=True)
def digest(x): return hashlib.sha256(json.dumps(x,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def compare_stats(a,b):
    for k in ('fired','adds','hostYields'): assert a[k]==b[k],(k,a[k],b[k])
    assert a.get('delay25Adds',0)==b.get('delay25Adds',0),('25ms retry timers',a,b)
    for k in ('scans','visits'): assert b[k]<a[k],(k,a[k],b[k])
def diff(a,b):
    if a==b:return []
    if isinstance(a,dict) and isinstance(b,dict):return [k for k in a.keys()|b.keys() if a.get(k)!=b.get(k)]
    return ['value']
def profile(p):
    data=load(p); nodes={x['id']:x for x in data['nodes']}
    parent={c:i for i,n in nodes.items() for c in n.get('children',[])}
    def classify(n):
        f=n['callFrame']; name=f['functionName']; url=f['url']
        if 'fake-timers' in url:return 'timer-queue-scan' if name in ('firstTimerInRange','compareTimers','inRange') else 'timer-other'
        if name in ('startWorkerScript','createAndAddWorkerScript','killWorkerScript','killWorkerScriptByPid','removeWorkerScript','updateRecentScripts'):return 'worker-lifecycle'
        if name=='updateOnlineScriptTimes':return 'engine-online-worker-tick'
        if 'Engine' in url or name=='updateGame':return 'engine'
        if 'bb-real-hwgw' in url or 'hwgw-' in url:return 'actual-hwgw-worker'
        if '/src/' in url:return 'native-source'
        if name=='(garbage collector)':return 'gc'
        if url.startswith('node:') or '/node_modules/' in url:return 'host-runtime'
        return 'other'
    leaf=collections.Counter(); inc=collections.Counter(); frames=collections.Counter()
    for i,dt in zip(data.get('samples',[]),data.get('timeDeltas',[])):
        if dt<0:continue
        n=nodes[i]; f=n['callFrame']
        leaf[classify(n)]+=dt
        frames[(f['functionName'],f['url'])]+=dt
        categories=set()
        while i in nodes:
            categories.add(classify(nodes[i]))
            if i not in parent:break
            i=parent[i]
        for c in categories:inc[c]+=dt
    total=sum(leaf.values())
    assert total>0,p
    return {'sampleUs':total,'sampleCount':len(data['samples']),
            'leafShare':{k:round(v/total,4) for k,v in leaf.items()},
            'inclusiveShare':{k:round(v/total,4) for k,v in inc.items()},
            'topFrames':[{'fn':f,'url':u,'share':round(v/total,4)} for (f,u),v in frames.most_common(12)]}
if lane=='semantics':
    a,b=[load(root/f'semantics-{v}.json') for v in (0,1)]
    assert len(a)==len(b)==4
    for x,y in zip(a,b):
        aa={k:v for k,v in x.items() if k!='stats'};bb={k:v for k,v in y.items() if k!='stats'}
        assert aa==bb,diff(aa,bb)
        compare_stats(x['stats'],y['stats'])
        emit('QUEUE_SEMANTICS_PARITY',{'seed':x['seed'],'stress':x['stress'],'events':len(x['events']),'digest':digest(aa),'baseline':x['stats'],'candidate':y['stats']})
    sys.exit(0)
expected=([(n,s,0,1,0) for n in (128,1024) for s in (0,42)]+[(1024,0,0,0,0)] if lane=='small' else [(6144,s,0,1,0) for s in (0,42)]+[(6144,0,1,1,0),(6144,0,0,0,0),(6144,0,0,0,1)])
if lane=='high-plain':expected=[(6144,0,0,1,0),(6144,0,0,0,0),(6144,0,0,0,1)]
if lane=='pressure':expected=[(1024,s,1,1,0) for s in (0,42)]
assert lane in ('small','high','high-plain','pressure')
seen={}
for n,s,p,c,r in expected:
    cases=[]
    for v in (0,1):
        d=root/f'n{n}-s{s}-p{p}-c{c}-r{r}-v{v}'
        x=load(d/'queue-fixture.json')
        assert x['size']==n and x['seed']==s and x['stress']==bool(p) and x['instrument']==bool(c) and x['profile']==bool(r) and x['singleScan']==bool(v)
        assert x['fixtureOnly'] and x['state']['workers']==[]
        if r:
            for phase in ('startup','advance'):emit('QUEUE_FIXTURE_PROFILE',{'case':d.name,'phase':phase,**profile(d/(phase+'.cpuprofile'))})
        cases.append(x)
    a,b=cases
    assert a['state']==b['state'],('state mismatch',n,s,p,c,r,diff(a['state'],b['state']))
    assert a['workerTickVisits']==b['workerTickVisits']
    assert a['pendingAtStart']==b['pendingAtStart']
    assert a['workerEvents']==b['workerEvents']
    key=(n,s,p)
    if key in seen:assert seen[key]==a['state'],('measurement changed state',key,diff(seen[key],a['state']))
    seen[key]=a['state']
    if c:
        compare_stats(a['timerStats'],b['timerStats'])
        if p:assert a['timerStats'].get('delay25Adds',0)>0,'pressure lane did not cause actual 25ms timers'
    fields=('startupMs','startupCpuMs','startupCompiled','startupStats','pendingAtStart','advanceMs','advanceCpuMs','advanceCompiled','workerTickVisits','engineMs','timerStats','hostImmediateCreated','hostImmediateFired')
    emit('QUEUE_FIXTURE_PAIR',{'size':n,'seed':s,'pressure':p,'counted':c,'profiled':r,'stateDigest':digest(a['state']),
       'eventCount':len(a['state']['events']),'killed':len(a['state']['killed']),'missingCompletions':n-len(a['state']['killed'])-len(a['state']['events']),'gameMs':a['gameMs'],
       'timingKind':'plain' if not(c or r) else 'instrumented-only',
       'plainSpeedup':a['advanceMs']/b['advanceMs'] if not(c or r) else None,
       'baseline':{k:a[k] for k in fields},'candidate':{k:b[k] for k in fields}})
emit('QUEUE_FIXTURE_GATE',{'lane':lane,'pairs':len(expected),'status':'exact-parity','fixtureOnly':True})
