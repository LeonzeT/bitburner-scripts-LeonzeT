#!/usr/bin/env python3
"""Read-only historical provenance and single candidate gate. No modeled gifts added."""
import pathlib,json,sys,hashlib,math,tempfile,os
ROOT=pathlib.Path('.')
BASE_REV='e0af79e88678133156dc7bbc2f2f11762d7bbd96'
START_REV='c83723faa50fd3d8cfb17c7f45584568bbf0444e'
BASE_RAW='1f16361be750dba233267e2d992bb150c85aaf82087717e0fee022df5d189fe5'
BASE_SECONDS=144147.876
PRE_R3=106020
def find(root,name):
    f=list(pathlib.Path(root).rglob(name))
    assert len(f)==1,(root,name,f)
    return f[0]
def read(p):return json.loads(p.read_text())
def rows(p):return [json.loads(x) for x in p.read_text().splitlines() if x.strip()]
def raw_lines(p):return p.read_text().splitlines()
def valid(x,horizon=432000):
    return bool(x.get('sequence') and not x.get('postError') and not x.get('postTransition') and 0<=x['seconds']<=horizon and abs(x['cycles']/5-x['seconds'])<1e-6)
def manifest(p):return dict(x.split('=',1) for x in p.read_text().splitlines() if '=' in x)
def extract_logs(p,tag):
    out=[]
    for l in p.read_text(errors='replace').splitlines():
        if tag+' ' in l:
            try:out.append(json.loads(l.split(tag+' ',1)[1]))
            except ValueError:pass
    return out
def historical():
    bp=pathlib.Path('historical/frontload-frontload')
    sp=pathlib.Path('startup-proof/frontload-frontload')
    hm=manifest(find(bp,'manifest.txt'));sm=manifest(find(sp,'manifest.txt'))
    assert hm['revision']==BASE_REV and sm['revision']==START_REV
    assert hm['seed']==sm['seed']=='0' and hm['lane']==sm['lane']=='frontload'
    cfg=json.loads(hm['strategy_config']);assert cfg==json.loads(sm['strategy_config'])
    assert cfg['frontload-home-pilot'] and cfg['corp-mode']=='auto' and not cfg['corp-growth-pilot'] and not cfg['corp-q-focused'] and not cfg['corp-low-valuation-pilot'] and not cfg['early-aug-budget-pilot'] and not cfg['bn3-bootstrap-pilot']
    assert cfg['startup-shared-ram-pilot'] and cfg['contractor-admission-pilot']
    assert hm['duration_seconds']=='432000' and hm['jest_wall_timeout_ms']=='9000000' and hm['shell_wall_limit']=='155m' and hm['sample_seconds']=='180'
    for m in (hm,sm):
        assert m['timer_indexed_queue']==m['timer_single_scan']==m['seed_preimport']==m['host_yield_immediate']==m['worker_map_realm']==m['ui_cash_model']=='1'
        assert m['exit_code']=='0'
    hist_samples=find(bp,'samples.jsonl')
    actual=[x for x in rows(hist_samples) if valid(x)]
    # Historical audit rawSha was canonical valid-row JSON, not the whole raw file.
    assert hashlib.sha256(json.dumps(actual,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()==BASE_RAW
    assert len(actual)==800 and actual==[x for x in extract_logs(find(bp,'runner.log'),'HACK_SAMPLE') if valid(x)]
    assert [x['seconds'] for x in actual]==list(range(180,144001,180))
    pre=[x for x in actual if x['seconds']<=PRE_R3]
    assert len(pre)==589 and all((x['sequence'].get('corporation') or {}).get('fundingRound',0)<2 for x in pre)
    assert actual[len(pre)]['seconds']==106200 and actual[len(pre)]['sequence']['corporation']['fundingRound']==2
    old=read(find(bp,'workload.json'));start=read(find(sp,'workload.json'))
    assert all(not old[k] for k in ('errors','nativeErrors','consoleErrors','terminalNativeError','sequenceFailure'))
    assert all(not start[k] for k in ('errors','nativeErrors','consoleErrors','terminalNativeError','sequenceFailure'))
    assert old['firstCreditStop']['seconds']==BASE_SECONDS and old['firstCreditStop']['verified'] and old['firstCreditStop']['credit']=='3.1'
    assert old['firstCreditStop']['before']=={'1':2,'4':3,'5':1} and old['firstCreditStop']['after']=={'1':2,'3':1,'4':3,'5':1}
    assert old['startingCash']==start['startingCash']==1262 and old['startingHome']==start['startingHome']==32 and old['startingProfile']==start['startingProfile']
    assert old['frontloadPrefixRng']==start['seed']==1593900389
    assert [x for x in actual if x['seconds']<=8100]==rows(find(sp,'samples.jsonl'))
    assert raw_lines(hist_samples)[:45]==raw_lines(find(sp,'samples.jsonl'))
    summary=read(find('historical-summary','frontload-summary.json'))
    assert summary['pair']['bothVerified'] and summary['arms']['frontload']['terminal']=='verified_first_credit' and summary['arms']['frontload']['firstCredit']['seconds']==BASE_SECONDS
    sg=read(find('startup-summary','frontload-summary.json'))
    assert sg['pair']['bothVerified'] and sg['arms']['frontload']['terminal']=='clean_startup' and sg['arms']['frontload']['nativeRows']==45
    print('R3_HISTORICAL_PROVENANCE '+json.dumps({'baselineRevision':BASE_REV,'actualNativeSeconds':BASE_SECONDS,'canonicalValidRowsSha256':BASE_RAW,'rawFileSha256':hashlib.sha256(hist_samples.read_bytes()).hexdigest(),'validRows':len(actual),'exactPreR3Rows':len(pre),'preR3Last':PRE_R3,'firstHistoricalR3Sample':106200,'startupPrefixRng':start['seed']},separators=(',',':')))
    return bp,sp,hm,cfg,actual,old,start
def main():
    mode=sys.argv[1]
    bp,sp,hm,cfg,hist,old,start=historical()
    if mode=='preflight':return
    assert mode in ('gate','tier1')
    cp=pathlib.Path('frontload-results/frontload')
    m=manifest(cp/'manifest.txt')
    if mode=='gate':assert m['revision']=='37de4c09b05e899bc734e6bc3a69ac0bb0a75ac6','immutable already-executed startup artifact revision'
    elif os.environ.get('GITHUB_SHA'):assert m['revision']==os.environ['GITHUB_SHA']
    actual_cfg=json.loads(m['strategy_config']);assert actual_cfg.pop('r3-decision-window') is True and actual_cfg==cfg
    assert m['seed']=='0' and m['timer_single_scan']==m['timer_indexed_queue']==m['ui_cash_model']=='1' and m['r3_decision_window']=='1'
    cutoff=8100 if mode=='gate' else PRE_R3
    assert int(m['r3_prefix_cutoff'])==cutoff
    actual=[x for x in rows(cp/'samples.jsonl') if valid(x,8100 if mode=='gate' else 432000)]
    prefix=[x for x in actual if x['seconds']<=cutoff]
    expected=[x for x in hist if x['seconds']<=cutoff]
    prefix_ok=prefix==expected and len(prefix)==cutoff//180
    # Reuse the exact historical verified per-arm inspector, without requiring
    # or rerunning a control lane.
    original=pathlib.Path('tools/bitnode-sequence-harness/summarize-frontload-comparison.py').read_text()
    source=original.split("arms={lane:inspect(lane) for lane in ('control','frontload')}")[0]
    assert len(source)<len(original)
    oldargs=sys.argv
    # Original inspector expects artifact layout root/frontload-frontload;
    # actual runner output is frontload-results/frontload. Alias only for this
    # read-only inspection; never move/rewrite the executed native evidence.
    with tempfile.TemporaryDirectory(prefix='r3-inspect-') as tmp:
        (pathlib.Path(tmp)/'frontload-frontload').symlink_to(cp.resolve(),target_is_directory=True)
        sys.argv=[oldargs[0],tmp,mode]
        scope={};exec(compile(source,'historical-arm-inspector','exec'),scope)
        arm=scope['inspect']('frontload')
    sys.argv=oldargs
    events=rows(cp/'corp-stage-events.jsonl') if (cp/'corp-stage-events.jsonl').exists() else []
    finance={}
    for kind in ('corp_created','funding_round','public_transition','dividend_rate','actual_r3_worker','private_decision','native_engine_dividend','between_tick_corp_ledger','other_engine_corp_ledger'):
        finance[kind]=[x for x in events if x['kind']==kind]
    worker=finance['actual_r3_worker'];decisions=finance['private_decision'];payout=finance['native_engine_dividend']
    first_hold=next((x for x in decisions if x['decision'].get('holdOptional')),None)
    result=read(cp/'workload.json') if (cp/'workload.json').exists() else {}
    obs=result.get('r3Observation',{})
    valid_stage_events=all(x['current']['at']>=x['previous']['at'] and x['current']['at']-x['previous']['at']<=.201 for kind in ('funding_round','public_transition','dividend_rate') for x in finance[kind] if x['previous'])
    valid_decisions=all(x['at']>=x['decisionAt'] and x['at']-x['decisionAt']<=.201 for x in decisions)
    payout_total=sum(x['delta'] for x in payout)
    journal_ok=bool(obs and obs.get('eventCount')==len(events) and obs.get('dividendCount')==len(payout) and math.isclose(obs.get('dividendTotal',-1),payout_total,rel_tol=0,abs_tol=.01) and valid_stage_events and valid_decisions)
    worker_args_ok=bool(worker and all(x['args'].count('--r3-decision-window')==1 for x in worker))
    pre_worker_ok=bool(worker and worker[0]['at']>=PRE_R3 and obs.get('firstWorkerAt')==worker[0]['at'])
    gate_ok=prefix_ok and journal_ok and obs.get('prefixCompared')==cutoff//180
    if mode=='gate':
        gate_ok=gate_ok and arm['terminal']=='clean_startup' and result['seed']==start['seed'] and result['resetHistory']==start['resetHistory'] and result['uiCashModel']['events']==start['uiCashModel']['events'] and result['frontloadRecords']==start['frontloadRecords'] and not worker and not decisions
    else:
        gate_ok=gate_ok and worker_args_ok and pre_worker_ok and arm.get('historical8100PrefixVerified') is True
    compared=bool(mode=='tier1' and gate_ok and arm['terminal']=='verified_first_credit' and first_hold)
    report={'mode':mode,'preR3PrefixVerified':prefix_ok,'prefixRows':len(prefix),'prefixExpected':len(expected),'nativeJournalVerified':journal_ok,'stageWorkerArgsVerified':worker_args_ok,'preWorkerVerified':pre_worker_ok,'gateVerified':gate_ok,'candidate':arm,'historicalNativeSeconds':BASE_SECONDS,'firstHoldDecision':first_hold,'decisions':len(decisions),'holds':sum(bool(x['decision'].get('holdOptional')) for x in decisions),'fundingTransitions':finance['funding_round'],'publicTransitions':finance['public_transition'],'dividendRateEvents':finance['dividend_rate'],'firstCorp':next(iter(finance['corp_created']),None),'r3Workers':worker,'firstActualDividend':next(iter(payout),None),'dividendCount':len(payout),'actualEngineDividendTotal':payout_total,'otherCorporateLedgerTotal':obs.get('otherLedgerTotal'),'comparableVerified':compared}
    if compared:
        got=arm['firstCredit']['seconds'];report.update({'candidateNativeSeconds':got,'savedSeconds':BASE_SECONDS-got,'shorterPercent':100*(BASE_SECONDS-got)/BASE_SECONDS})
    (cp/'r3-summary.json').write_text(json.dumps(report,indent=2))
    print('R3_WINDOW_RESULT '+json.dumps({k:v for k,v in report.items() if k!='candidate'},separators=(',',':')))
    print('R3_WINDOW_GATE '+json.dumps({'mode':mode,'verified':gate_ok,'terminal':arm['terminal'],'comparableVerified':compared},separators=(',',':')))
    if mode=='gate':assert gate_ok
if __name__=='__main__':main()
