#!/usr/bin/env python3
"""Native indexed queue exact state, current single-scan control, separate timing."""
import sys,json,pathlib,hashlib,collections
lane,root=sys.argv[1:];root=pathlib.Path(root)
def load(p):return json.loads(p.read_text())
def emit(tag,x):print(tag,json.dumps(x,separators=(',',':'),sort_keys=True),flush=True)
def digest(x):return hashlib.sha256(json.dumps(x,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def diff(a,b):
    if a==b:return []
    if isinstance(a,dict) and isinstance(b,dict):return [k for k in a.keys()|b.keys() if a.get(k)!=b.get(k)]
    return ['value']
def profile(p):
    data=load(p); nodes={x['id']:x for x in data['nodes']}
    parent={c:i for i,n in nodes.items() for c in n.get('children',[])}
    def classify(n):
        f=n['callFrame']; name=f['functionName']; url=f['url']
        if 'fake-timers' in url:
            if name.startswith('runnerRange'):return 'timer-index'
            return 'timer-queue-scan' if name in ('firstTimerInRange','firstTimerInRangeScan','compareTimers','inRange') else 'timer-other'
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

if lane=='small':
    expected=[(n,s,0,1,0,1) for n in (128,1024) for s in (0,42)]+[(1024,0,0,0,0,0)]+[(1024,s,1,1,0,1) for s in (0,42)]
elif lane in ('high6144','high12288'):
    n=int(lane[4:]);expected=[(n,s,0,1,0,512) for s in (0,42)]+[(n,0,0,0,0,0),(n,0,0,0,1,0)]
elif lane in ('pressure','pressure256'):
    expected=[(12288,0,1,1,0,512),(12288,0,1,0,0,0)]
else:raise ValueError(lane)
seen={}
for n,s,p,c,r,shadow in expected:
    cases=[]
    for v in (0,1):
        d=root/f'n{n}-s{s}-p{p}-c{c}-r{r}-v{v}'
        x=load(d/'queue-fixture.json')
        assert x['size']==n and x['seed']==s and x['stress']==bool(p) and x['instrument']==bool(c) and x['profile']==bool(r)
        assert x['singleScan'] and x['indexed']==bool(v) and x['shadowEvery']==(shadow if v else 0)
        assert x['fixtureOnly'] and x['state']['workers']==[]
        if r:
            for phase in ('startup','advance'):emit('INDEX_NATIVE_PROFILE',{'case':d.name,'phase':phase,**profile(d/(phase+'.cpuprofile'))})
        cases.append(x)
    a,b=cases
    if lane=='pressure256':
        assert a['state']['initial']['pressureBurstWorkers']==256
        assert n-len(a['state']['killed'])-len(a['state']['events'])==0,'unexpected missing completion beyond native cancellation'
    assert a['state']==b['state'],('state mismatch',n,s,p,c,r,diff(a['state'],b['state']))
    assert a['workerTickVisits']==b['workerTickVisits'] and a['pendingAtStart']==b['pendingAtStart']
    assert a['workerEvents']==b['workerEvents']
    key=(n,s,p)
    if key in seen:assert seen[key]==a['state'],('measurement changed state',key,diff(seen[key],a['state']))
    seen[key]=a['state']
    if c:
        sa,sb=a['timerStats'],b['timerStats'];ix=b['indexStats']
        for k in ('fired','adds','hostYields','delay25Adds'):assert sa.get(k,0)==sb.get(k,0),(k,sa,sb)
        assert ix['queries']==sa['scans'],('same actual query count',ix,sa)
        assert not ix.get('fallbacks') and ix['queryVisits']<sa['visits']
        assert ix.get('inserts',0)>0 and ix.get('removes',0)>0
        if shadow==1:assert ix['shadowChecks']==ix['queries']
        else:assert 0<ix.get('shadowChecks',0)<=ix['queries']
        if p:assert sa.get('delay25Adds',0)>0,'pressure must produce actual 25ms native retry timers'
    fields=('startupMs','startupCpuMs','startupCompiled','startupStats','startupIndexStats','pendingAtStart','advanceMs','advanceCpuMs','advanceCompiled','workerTickVisits','engineMs','timerStats','indexStats','hostImmediateCreated','hostImmediateFired')
    emit('INDEX_NATIVE_PAIR',{'size':n,'seed':s,'pressure':p,'pressureBurstWorkers':a['state']['initial']['pressureBurstWorkers'],'counted':c,'profiled':r,'shadowEvery':shadow,
        'stateDigest':digest(a['state']),'eventCount':len(a['state']['events']),'killed':len(a['state']['killed']),
        'missingCompletions':n-len(a['state']['killed'])-len(a['state']['events']),'gameMs':a['gameMs'],
        'timingKind':'plain' if not(c or r) else 'instrumented-only','plainSpeedup':a['advanceMs']/b['advanceMs'] if not(c or r) else None,
        'baseline':{k:a[k] for k in fields},'indexed':{k:b[k] for k in fields}})
emit('INDEX_NATIVE_GATE',{'lane':lane,'pairs':len(expected),'status':'exact-parity','fixtureOnly':True,'baseline':'current-single-scan'})
