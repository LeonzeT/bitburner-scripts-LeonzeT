#!/usr/bin/env python3
"""Exact fixed-time native sequence prefix vs immutable valid wall-censored history."""
import pathlib,json,hashlib,sys
HORIZON=121500
EXPECTED_SAMPLE='2988b6c45037f30d0aadc80c311ee16c2545339f76d9be4ef217a4e0d43dff14'
EXPECTED_RESET='b36a3bf241db18759d4512a23fb5cf1ebc81f955a757f2fde8a1f37eb3c90854'
EXPECTED_TRANSITION='668503248fbdd1a00f1436170956b03587a59960b65544b9772ec6e79b39025f'
def sha(x):return hashlib.sha256(json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
def journal(p):return [json.loads(l) for l in p.read_text().splitlines() if l.strip()]
def records(log,tag):return [json.loads(l.split(tag+' ',1)[1]) for l in log.splitlines() if tag+' {' in l]
def manifest(p):return dict(l.split('=',1) for l in p.read_text().splitlines() if '=' in l)
def load(p,baseline):
    p=pathlib.Path(p)
    r=json.loads((p/'workload.json').read_text());log=(p/'runner.log').read_text();m=manifest(p/'manifest.txt')
    assert not any(r[k] for k in ('errors','consoleErrors','nativeErrors'))
    assert r['preimportRng'] is True and r['workerMapRealm'] is True and r['sequenceFailure'] is None and r['terminalNativeError'] is None
    def valid(x):
        return x.get('sequence') and x.get('nodeProgress') and not x.get('postTransition') and not x.get('postError') and 0<=x.get('seconds',-1)<=HORIZON and x.get('cycles')==5*x['seconds']
    samples=[x for x in journal(p/'samples.jsonl') if valid(x)]
    assert len(samples)==675 and [x['seconds'] for x in samples]==list(range(180,HORIZON+1,180))
    assert samples==[x for x in records(log,'HACK_SAMPLE') if valid(x)]
    trans=journal(p/'transitions.jsonl')
    assert trans==r['sequenceTransitions'] and trans==records(log,'NATIVE_SEQUENCE_TRANSITION')
    assert len(trans)==1 and trans[0]['verified'] and trans[0]['credit']=='2.1' and trans[0]['seconds']==86506.12 and trans[0]['actualNodeReset']==1767312106120
    reset=[x for x in records(log,'NATIVE_AUG_RESET') if x['gameResetAt']<=HORIZON]
    assert reset==[x for x in r['resetHistory'] if x['gameResetAt']<=HORIZON]
    assert len(reset)==17
    perf=[x for x in journal(p/'host-timing.jsonl') if x['to']<=HORIZON]
    assert len(perf)==675 and sum(x['gameSeconds'] for x in perf)==HORIZON
    assert [x['to'] for x in perf]==list(range(180,HORIZON+1,180))
    expected={'1':2,'2':1,'4':3,'5':1}
    assert {str(k):v for k,v in samples[-1]['sequence']['sourceFiles'].items()}==expected and not r['verifiedCommonGoal']
    assert m['seed']=='0' and m['order']=='reordered' and m['timer_single_scan']=='1'
    cfg=json.loads(m['strategy_config'])
    assert cfg['bn3-bootstrap-pilot'] is True and cfg['early-aug-budget-pilot'] is False and cfg['bn-sequence-pilot']=='reordered'
    if baseline:
        assert m['revision']=='4a7b0ab7ebd752c1c3b4b5474f96ce6a4e7e95ef' and m['duration_seconds']=='432000'
        assert r['cleanupClock']['valid'] is False and r['cleanupClock']['lastValidSampleSeconds']==HORIZON
    else:
        assert m['duration_seconds']==str(HORIZON) and m['prefix_target_seconds']==str(HORIZON) and m['timer_indexed_queue']=='1' and m['exit_code']=='0'
        assert r['cleanupClock']['valid'] is True and r['cleanupClock']['rawSeconds']==HORIZON and r['cycleCount']==HORIZON*5
        assert r['trace'][-1]['seconds']==HORIZON and not r['nodeTransition']
        assert 'INDEX_RAW_TABLE_AUDIT' in log and 'HOST_TIMER_INDEX_PATCH' in log
    assert sha(samples)==EXPECTED_SAMPLE,('checkpoint fingerprint divergence',sha(samples))
    assert sha(reset)==EXPECTED_RESET,('reset fingerprint divergence',sha(reset))
    assert sha(trans)==EXPECTED_TRANSITION,('transition fingerprint divergence',sha(trans))
    return r,m,samples,trans,reset,perf
def stats(rows):
    return {'chunks':len(rows),'gameSeconds':sum(x['gameSeconds'] for x in rows),'hostSeconds':sum(x['advanceMs']+x['observeMs']+x['journalMs'] for x in rows)/1000,
            'cpuSeconds':sum(x['cpuMs'] for x in rows)/1000,'peakWorkers':max(max(x['workersBefore'],x['workersAfter']) for x in rows),'maxAdvanceMs':max(x['advanceMs'] for x in rows)}
def phases(p,cut):
    return {'BN2':stats([x for x in p if x['to']<=cut]),'transitionChunk':stats([x for x in p if x['from']<cut<x['to']]),'BN1':stats([x for x in p if x['from']>=cut])}
a,am,ar,at,ares,ap=load(sys.argv[2],True)
if sys.argv[1]=='historical':
    print('INDEX_PREFIX_PREFLIGHT '+json.dumps({'historicalValidRows':len(ar),'resets':len(ares),'transition':at[0]['credit'],'sampleSha256':sha(ar),'clock':HORIZON,'historicalTiming':stats(ap)},separators=(',',':')))
    sys.exit(0)
b,bm,br,bt,bres,bp=load(sys.argv[3],False)
for k in ('mode','order','seed','start_node','source_files','common_target','engine','runtime_base','seed_preimport','host_yield_immediate','worker_map_realm','stop_on_native_error','sample_seconds','jest_wall_timeout_ms','shell_wall_limit','timer_single_scan'):
    assert am[k]==bm[k],k
assert json.loads(am['strategy_config'])==json.loads(bm['strategy_config'])
assert ar==br and at==bt and ares==bres
assert [{k:x[k] for k in ('from','to','gameSeconds','workersBefore','workersAfter')} for x in ap]==[{k:x[k] for k in ('from','to','gameSeconds','workersBefore','workersAfter')} for x in bp]
pa,pb=phases(ap,at[0]['seconds']),phases(bp,bt[0]['seconds'])
sa,sb=stats(ap),stats(bp)
print('INDEX_PREFIX_PAIR '+json.dumps({'exact':True,'nativeSeconds':HORIZON,'rows':len(ar),'rawSampleSha256':sha(ar),'resets':len(ares),'resetSha256':sha(ares),'transitions':at,'transitionSha256':sha(at),'candidateRngAtValidHorizon':b['seed'],'historicalRngComparable':False,'baseline':sa,'candidate':sb,'baselinePhases':pa,'candidatePhases':pb,'speedup':sa['hostSeconds']/sb['hostSeconds'],'BN1Speedup':pa['BN1']['hostSeconds']/pb['BN1']['hostSeconds']},separators=(',',':')))
print('INDEX_PREFIX_GATE exact historical valid native prefix, one earned SF2 credit; no common-goal or historical terminal RNG claim')
