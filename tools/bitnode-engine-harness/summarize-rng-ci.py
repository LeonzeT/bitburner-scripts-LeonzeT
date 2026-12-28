#!/usr/bin/env python3
"""Compare all native same-seed arms, including within-runner repeatability."""
import itertools, json, sys
from pathlib import Path
root,out=map(Path,sys.argv[1:3])
out.mkdir(parents=True,exist_ok=True)
fields=("seconds","cycles","cash","hack","hackingIncome","skills","karma","factions","factionInvitations","installed","queued","lastAugReset","resetHistory","activeWork","workDetail","affordableAugs","earlyBudget","sleeves","nodeIncome","stock","hashes","purchasedServers","homePrograms","gang","rooted","homeRam","homeUsed","cashSources","nodeProgress")
def emit(tag,obj): print(tag+" "+json.dumps(obj,separators=(",",":")))
def rows(p):
    return [json.loads(l) for l in p.read_text().splitlines()] if p.exists() else []
expected={"rng-arm-0-original-control","rng-arm-0-original-trace","rng-arm-0-immediate-control","rng-arm-0-immediate-trace","rng-arm-42-original-control","rng-arm-42-immediate-control"}
arms={}
for d in sorted(root.glob("rng-arm-*")):
    mf=d/"manifest.txt"
    manifest=dict(l.split("=",1) for l in mf.read_text().splitlines() if "=" in l) if mf.exists() else {}
    p=d/"workload.json"
    result=json.loads(p.read_text()) if p.exists() else {}
    samples=rows(d/"samples.jsonl")
    timing=rows(d/"host-timing.jsonl")
    state={s["seconds"]:{k:s.get(k) for k in fields} for s in samples}
    full=bool(samples and samples[-1]["seconds"]==12600 and len(state)==70 and result.get("cycleCount")==63000)
    errors={k:len(result[k]) if isinstance(result.get(k),list) else None for k in ("errors","consoleErrors","nativeErrors")}
    ok=full and manifest.get("seed_preimport")=="1" and result.get("preimportRng") is True and manifest.get("exit_code")=="0" and not any(v is None or v!=0 for v in errors.values())
    wall=sum(sum(t[k] for k in ("advanceMs","observeMs","journalMs")) for t in timing)
    final=samples[-1] if samples else {}
    timers=rows(d/"host-timers.jsonl")
    timer_counts={}
    for t in timers:
        for k,b in t.get("buckets",{}).items():
            v=timer_counts.setdefault(k,{"fired":0,"zeroVirtualAdvance":0,"hostWaitMs":0})
            for f in v:v[f]+=b.get(f,0)
    entry={"name":d.name,"manifest":manifest,"complete":full,"valid":ok,"errors":errors,"samples":len(state),
           "wallMs":wall,"gamePerWallSecond":final.get("seconds",0)/(wall/1000) if wall else None,
           "final":{k:final.get(k) for k in ("seconds","cash","hack","skills","karma","installed","gang","stock","nodeIncome","purchasedServers","rooted","homePrograms","homeRam","nodeProgress")},
           "resetHistory":result.get("resetHistory"),"endSeed":result.get("seed"),"timers":timer_counts}
    emit("RNG_ARM",entry)
    arms[d.name]={"entry":entry,"state":state}
pairs=[]
for a,b in itertools.combinations(arms.values(),2):
    if a["entry"]["manifest"].get("seed")!=b["entry"]["manifest"].get("seed"):continue
    common=sorted(set(a["state"])&set(b["state"]))
    diff=[{"seconds":t,"fields":[k for k in fields if a["state"][t][k]!=b["state"][t][k]]} for t in common if a["state"][t]!=b["state"][t]]
    pair={"seed":a["entry"]["manifest"].get("seed"),"a":a["entry"]["name"],"b":b["entry"]["name"],"common":len(common),"equalCommon":len(common)-len(diff),
          "firstDifference":diff[0] if diff else None,"diffs":diff,
          "exactEqual":len(common)==70 and not diff,"resetEqual":a["entry"]["resetHistory"]==b["entry"]["resetHistory"],
          "endSeedEqual":a["entry"]["endSeed"]==b["entry"]["endSeed"]}
    pairs.append(pair);emit("RNG_PARITY",pair)
ready=set(arms)==expected and all(a["entry"]["valid"] for a in arms.values()) and len(pairs)==7 and all(p["exactEqual"] and p["resetEqual"] and p["endSeedEqual"] for p in pairs)
report={"allArmsPresent":set(arms)==expected,"missing":sorted(expected-set(arms)),"allExact":ready,"arms":[a["entry"] for a in arms.values()],"pairs":pairs}
emit("RNG_RELEASE_READY",{"allArmsPresent":report["allArmsPresent"],"missing":report["missing"],"allExact":ready})
(out/"rng-comparison-summary.json").write_text(json.dumps(report,indent=2)+"\n")
