#!/usr/bin/env python3
"""Diagnostic-only native error/recovery evidence. No statement of node victory or permanent failure."""
import pathlib,json,sys
root=pathlib.Path(sys.argv[1]); results={}
for lane in ('natural','release','hold'):
    d=root/lane;p=d/'contractor-events.jsonl'
    if not p.exists():
        results[lane]={'outcome':'missing-or-not-run'};continue
    events=[json.loads(l) for l in p.read_text().splitlines() if l.strip()]
    errors=[e for e in events if e['kind']=='exact-ram-admission']
    first=errors[0] if errors else None
    starts=[e for e in events if e['kind']=='contractor-start' and first and e['seconds']>first['seconds']]
    found=[]
    for e in starts:
        logs=[x for x in events if x['kind']=='contractor-log' and x['pid']==e['pid']]
        scan=next((x for x in logs if 'Searching for contracts on each' in x['line']),None)
        enum=next((x for x in logs if 'Found no contracts to solve' in x['line'] or 'contracts to solve.' in x['line']),None)
        if scan and enum:found.append({'pid':e['pid'],'startSeconds':e['seconds'],'scan':scan,'enumeration':enum})
    r=json.loads((d/'workload.json').read_text()) if (d/'workload.json').exists() else {}
    terminal=r.get('terminalNativeError')
    ending=r.get('cleanupClock') or {}
    record={'lane':lane,'outcome':'observed-recovery' if found and not terminal else 'unexpected-native-error' if terminal else 'observed-no-recovery' if first else 'failure-not-reproduced',
        'firstExactError':first,'exactErrors':len(errors),'subsequentContractorStarts':starts,'actualRecovery':found,
        'occupancy':[x for x in events if x['kind'].startswith('occupancy-')],'nativeTerminal':terminal,'endingClock':ending,
        'runtimeErrorsCount':len(r.get('errors',[])),'consoleErrorsCount':len(r.get('consoleErrors',[])),
        'lastSample':next(({k:s.get(k) for k in ('seconds','cash','hack','homeRam','homeUsed','nodeIncome')} for s in reversed(r.get('trace',[])) if s.get('nodeProgress')),None)}
    results[lane]=record;print('CONTRACTOR_DIAG_SUMMARY '+json.dumps(record,separators=(',',':')),flush=True)
(root/'summary.json').write_text(json.dumps(results,indent=2)+'\n')
