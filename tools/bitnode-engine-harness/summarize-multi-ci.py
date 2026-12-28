#!/usr/bin/env python3
"""Compare matched native progression arms through three actual augmentation resets."""
import json
import pathlib
import sys

root=pathlib.Path(sys.argv[1])
out=pathlib.Path(sys.argv[2])
out.mkdir(parents=True,exist_ok=True)
arms={}
observations={}
def compact(s):
    if not s:
        return None
    return dict(seconds=s.get("seconds"), cash=s.get("cash"), liquid=(s.get("stock") or {}).get("walletPlusLiquidation"),
                hack=s.get("hack"), ram=s.get("homeRam"), gang=(s.get("gang") or {}).get("members"),
                gangRespect=(s.get("gang") or {}).get("respect"), nodeHacking=(s.get("nodeIncome") or {}).get("hacking"),
                nodeTotal=(s.get("nodeIncome") or {}).get("total"),
                installs=len(s.get("resetHistory") or []), installed=s.get("installed"),
                has4S=(s.get("stock") or {}).get("full"))
for seed in (0,42,84,126):
    for policy in ("off","on"):
        name=f"native-seed-{seed}-{policy}"
        d=root/name
        rows=[]
        journal=d/"samples.jsonl"
        if journal.exists():
            for line in journal.read_text().splitlines():
                try: rows.append(json.loads(line))
                except json.JSONDecodeError: pass
        result=json.loads((d/"workload.json").read_text()) if (d/"workload.json").exists() else None
        if result and result.get("trace"): rows=result["trace"]
        manifest=dict(l.split("=",1) for l in (d/"manifest.txt").read_text().splitlines() if "=" in l) if (d/"manifest.txt").exists() else {}
        last=rows[-1] if rows else {}
        history=(result or {}).get("resetHistory",last.get("resetHistory") or [])
        # The lossless job log records resets before sample boundaries; also
        # recover those records after a shell timeout before the next sample.
        log=d/"runner.log"
        if log.exists():
            for line in log.read_text(errors="replace").splitlines():
                if "NATIVE_AUG_RESET " not in line: continue
                try: event=json.loads(line.split("NATIVE_AUG_RESET ",1)[1])
                except json.JSONDecodeError: continue
                if event.get("index")==len(history)+1: history.append(event)
        observations[name]={r["seconds"]:compact(r) for r in rows if "seconds" in r}
        e={k:(result or {}).get(k) for k in ("errors","consoleErrors","nativeErrors")}
        arms[name]=dict(exitCode=manifest.get("exit_code"), resultPresent=result is not None, samples=len(rows),
                        targetResets=3, resets=history, reachedThird=len(history)>=3, last=compact(last),
                        milestones=(result or {}).get("milestones"), errorCounts={k:len(v) if isinstance(v,list) else None for k,v in e.items()},
                        firstErrors={k:v[:3] if isinstance(v,list) else None for k,v in e.items()})
matched={}
for seed in (0,42,84,126):
    off=observations[f"native-seed-{seed}-off"]
    on=observations[f"native-seed-{seed}-on"]
    common=sorted(set(off)&set(on))
    pick=[t for t in common if t%3600==0 or t==common[-1]] if common else []
    matched[str(seed)]=[dict(seconds=t,off=off[t],on=on[t]) for t in pick]
report=dict(arms=arms,matched=matched)
(out/"multi-summary.json").write_text(json.dumps(report,indent=2)+"\n")
# Keep the job log compact and recoverable without downloading a ZIP.
for name,arm in arms.items():
    print("MULTI_ARM "+json.dumps(dict(name=name,**arm),separators=(",",":")))
for seed,checkpoints in matched.items():
    for checkpoint in checkpoints:
        print("MULTI_MATCH "+json.dumps(dict(seed=seed,**checkpoint),separators=(",",":")))
