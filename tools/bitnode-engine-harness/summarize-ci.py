#!/usr/bin/env python3
"""Summarize synthetic native CI test outputs without assuming unobserved milestones."""
import json
import pathlib
import sys

root = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
arms = {}
samples_by_arm = {}
def compact(s):
    if not s:
        return None
    return dict(seconds=s.get("seconds"), cash=s.get("cash"), walletPlusLiquidation=(s.get("stock") or {}).get("walletPlusLiquidation"),
                hack=s.get("hack"), homeRam=s.get("homeRam"), gangMembers=(s.get("gang") or {}).get("members"),
                hackingIncome=s.get("hackingIncome"), affordableAugs=s.get("affordableAugs"),
                firstPurchaseAt=s.get("firstPurchaseAt"), firstPurchaseNames=s.get("firstPurchaseNames"),
                firstResetAt=s.get("firstResetAt"), firstResetSnapshot=s.get("firstResetSnapshot"),
                installed=s.get("installed"), queued=s.get("queued"))
for seed in (0, 42):
    for policy in ("off", "on"):
        name = f"native-seed-{seed}-{policy}"
        d = root / name
        rows = []
        if (d/"samples.jsonl").exists():
            for line in (d/"samples.jsonl").read_text().splitlines():
                try: rows.append(json.loads(line))
                except json.JSONDecodeError: pass
        result = json.loads((d/"workload.json").read_text()) if (d/"workload.json").exists() else None
        if result and result.get("trace"):
            rows = result["trace"]
        manifest = dict(l.split("=", 1) for l in (d/"manifest.txt").read_text().splitlines() if "=" in l) if (d/"manifest.txt").exists() else {}
        samples_by_arm[name] = {r["seconds"]: compact(r) for r in rows if "seconds" in r}
        last = rows[-1] if rows else None
        arms[name] = dict(exitCode=manifest.get("exit_code"), samples=len(rows), resultPresent=result is not None, last=compact(last),
                          firstPurchaseAt=result.get("firstPurchaseAt") if result else (last or {}).get("firstPurchaseAt"),
                          firstPurchaseNames=result.get("firstPurchaseNames") if result else (last or {}).get("firstPurchaseNames"),
                          firstResetAt=result.get("firstResetAt") if result else (last or {}).get("firstResetAt"),
                          firstResetSnapshot=result.get("firstResetSnapshot") if result else (last or {}).get("firstResetSnapshot"),
                          errors={k: result.get(k) for k in ("errors","consoleErrors","nativeErrors")} if result else None)
matched = {}
for seed in (0,42):
    off=samples_by_arm[f"native-seed-{seed}-off"]
    on=samples_by_arm[f"native-seed-{seed}-on"]
    common=sorted(set(off)&set(on))
    pick=[t for t in common if t%1800==0 or t==common[-1]] if common else []
    matched[str(seed)]=[dict(seconds=t,off=off[t],on=on[t]) for t in pick]
report=dict(arms=arms,matched=matched)
(out/"comparison-summary.json").write_text(json.dumps(report,indent=2)+"\n")
print("BENCHMARK_SUMMARY "+json.dumps(report,separators=(",",":")))
