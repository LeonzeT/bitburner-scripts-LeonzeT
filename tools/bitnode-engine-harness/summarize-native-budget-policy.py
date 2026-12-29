#!/usr/bin/env python3
"""Compare the sole early-augmentation budget policy variable; reuse audited exact seed0 on."""
import json,sys,pathlib,subprocess,hashlib
root,out=map(pathlib.Path,sys.argv[1:]);out.mkdir(parents=True,exist_ok=True)
here=pathlib.Path(__file__).parent
# Existing bounded censor/clock/strategy validation, with stdout kept separately.
with (out/'detailed.log').open('w') as log:
    subprocess.run([sys.executable,str(here/'summarize-fast-completion-ci.py'),str(root),str(out)],stdout=log,check=True)
raw=json.loads((out/'completion-summary.json').read_text())
def sha(x):return hashlib.sha256(json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
def rows(d):
    p=d/'samples.jsonl'
    if not p.exists():return []
    ans=[]
    for line in p.read_text().splitlines():
        try:ans.append(json.loads(line))
        except json.JSONDecodeError:pass
    return ans
def emit(tag,x):print(tag,json.dumps(x,separators=(',',':'),sort_keys=True),flush=True)
def nfg(installed):return next((a['level'] for a in installed if a['name']=='NeuroFlux Governor'),0)
arms={}
for seed in (0,126):
    for policy in ('off','on'):
        name=f'native-seed-{seed}-{policy}'
        d=root/name; old=raw['arms'][name]; journal=rows(d)
        valid=[x for x in journal if x.get('nodeProgress') and isinstance(x.get('seconds'),(float,int)) and 0<=x['seconds']<=172800 and x.get('cycles')==5*x['seconds']]
        last=valid[-1] if valid else {}
        receipt=(d/'strategy-receipt.json')
        manifest=(d/'manifest.txt').read_text() if (d/'manifest.txt').exists() else ''
        m=dict(l.split('=',1) for l in manifest.splitlines() if '=' in l)
        historical=(seed,policy)==(0,'on')
        provenance=False
        if historical:
            # Previously verified full victory using single scan at exact frozen completion commit.
            provenance=(m.get('revision')=='e7143d75c5e48fec6e87138aff3eecebd1bc8f02'
              and sha(journal)=='f490a1d2249b287457fbe31a29b0ffcbdaeb8c568c187e02d8f49c3465984170'
              and sha(old['resets'])=='29ac54fb8b1af732687d98bcb17bbc325df8193925754fb69904c089e2ef207a')
        elif receipt.exists():
            rec=json.loads(receipt.read_text())
            provenance=(rec.get('singleScan')==1 and rec.get('seed')==seed and rec.get('policy')==policy and rec.get('revision')==m.get('revision') and rec.get('frozenCompletionCommit')=='e7143d75c5e48fec6e87138aff3eecebd1bc8f02')
        transition=old['nodeTransition'] or {}
        completed=old['verifiedCompletion'] and provenance and transition.get('startingNodeSourceLevel')==0 and transition.get('sourceLevel')==1 and 0<transition.get('seconds',0)<=172800
        resets=old['resets']; final_install=resets[-1].get('installed',[]) if resets else last.get('installed',[])
        income=last.get('nodeIncome') or {}
        arm={'seed':seed,'policy':policy,'provenanceVerified':provenance,'reusedPriorCandidate':historical,
             'terminal':old['terminal'] if provenance else 'provenance_unverified','verifiedCompletion':bool(completed),
             'nativeVictorySeconds':transition.get('seconds') if completed else None,'transition':transition or None,
             'lastValidCheckpoint':old['last'],'checkpointCount':old['samples'],'resetCount':len(resets),
             'resetSeconds':[r.get('gameResetAt') for r in resets],
             'installedUniqueAtLastReset':len([a for a in final_install if a['name']!='NeuroFlux Governor']),
             'nfgAtLastReset':nfg(final_install),'lastObservedNodeAugSpending':-(income['augmentations']) if isinstance(income.get('augmentations'),(float,int)) else None,
             'lastObservedSpendingSeconds':last.get('seconds'),
             'milestones':old['milestones'],'hostTiming':old['hostTiming'],'cleanupClock':old['cleanupClock'],'errors':old['errorCounts'],'terminalNativeError':old['terminalNativeError']}
        arms[name]=arm;emit('STRATEGY_ARM',arm)
pairs={}
for seed in (0,126):
    a=arms[f'native-seed-{seed}-off'];b=arms[f'native-seed-{seed}-on']
    both=a['verifiedCompletion'] and b['verifiedCompletion']
    d=(a['nativeVictorySeconds']-b['nativeVictorySeconds']) if both else None
    pair={'seed':seed,'bothVerified':both,'offVictory':a['nativeVictorySeconds'],'onVictory':b['nativeVictorySeconds'],
          'budgetOnTimeSavedSeconds':d,'budgetOnRatio':a['nativeVictorySeconds']/b['nativeVictorySeconds'] if both else None,
          'winner':('on' if d>0 else 'off' if d<0 else 'tie') if both else None,
          'offTerminal':a['terminal'],'onTerminal':b['terminal']}
    pairs[str(seed)]=pair;emit('STRATEGY_PAIR',pair)
(out/'strategy-summary.json').write_text(json.dumps({'arms':arms,'pairs':pairs,'matched':raw['matched']},indent=2)+'\n')
emit('STRATEGY_GATE',{'allFourVerified':all(a['verifiedCompletion'] for a in arms.values()),'pairedVictories':sum(p['bothVerified'] for p in pairs.values()),'noWinnerForCensoredPair':True})
