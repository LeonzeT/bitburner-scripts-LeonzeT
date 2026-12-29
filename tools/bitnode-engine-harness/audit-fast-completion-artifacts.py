#!/usr/bin/env python3
"""Read historic artifacts only; distinguish valid checkpoint and cleanup wall-clock anomaly."""
import json,re,sys
from pathlib import Path
root,out=map(Path,sys.argv[1:3])
out.mkdir(parents=True,exist_ok=True)
def rows(p):
    data=[]
    for l in p.read_text(errors="replace").splitlines() if p.exists() else []:
        try:data.append(json.loads(l))
        except json.JSONDecodeError:pass
    return data
def valid(s):
    t=s.get("seconds");c=s.get("cycles")
    return isinstance(t,(int,float)) and isinstance(c,(int,float)) and 0<=t<=172800 and abs(t-c/5)<1e-6 and bool(s.get("nodeProgress"))
def compact(s):
    if not s:return None
    d={"seconds":s.get("seconds"),"cycles":s.get("cycles"),"cash":s.get("cash"),"liquid":(s.get("stock") or {}).get("walletPlusLiquidation"),
       "hack":s.get("hack"),"ram":s.get("homeRam"),"gang":(s.get("gang") or {}).get("members"),
       "nodeHacking":(s.get("nodeIncome") or {}).get("hacking"),"nodeTotal":(s.get("nodeIncome") or {}).get("total"),
       "installs":len(s.get("resetHistory") or []),"unique":sum(a["name"]!="NeuroFlux Governor" for a in s.get("installed",[])),
       "nfg":next((a["level"] for a in s.get("installed",[]) if a["name"]=="NeuroFlux Governor"),0),
       "4S":(s.get("stock") or {}).get("full"),"nodeProgress":s.get("nodeProgress")}
    return d
def emit(tag,obj):print(tag+" "+json.dumps(obj,separators=(",",":")))
arms={};series={}
for seed in (0,126):
    for policy in ("off","on"):
        name=f"native-seed-{seed}-{policy}"
        d=root/name
        r=json.loads((d/"workload.json").read_text())
        m=dict(l.split("=",1) for l in (d/"manifest.txt").read_text().splitlines() if "=" in l)
        journal=rows(d/"samples.jsonl")
        timing=rows(d/"host-timing.jsonl")
        good=[s for s in journal if valid(s)]
        trace=r.get("trace",[])
        bad=[s for s in trace if not valid(s)]
        log=(d/"runner.log").read_text(errors="replace")
        markers=[l[:500] for l in log.splitlines() if "NATIVE_ERROR " in l]
        timeout="Exceeded timeout of 9000000 ms" in log
        first_ready=next((s["seconds"] for s in good if s["nodeProgress"]["redPill"] and s["nodeProgress"]["daemonRooted"] and s["nodeProgress"]["daemonHackReady"]),None)
        terminal=r.get("cycleCount")
        arm={"name":name,"result":bool(r),"manifestExit":m.get("exit_code"),"journalRows":len(journal),"validJournalRows":len(good),
             "traceRows":len(trace),"invalidTraceRows":len(bad),"lastValid":compact(good[-1]) if good else None,
             "lastRawTrace":compact(trace[-1]) if trace else None,"nativeCycleCount":terminal,
             "cycleEquivalentSeconds":terminal/5 if isinstance(terminal,(int,float)) else None,
             "lastCompleteTiming":timing[-1] if timing else None,"firstDaemonReady":first_ready,
             "actualTransition":r.get("nodeTransition"),"nativeErrors":r.get("nativeErrors"),"errorMarkers":markers,
             "jestTimeoutMarker":timeout,"errorTimeRecorded":bool(markers),"milestones":r.get("milestones"),"resets":r.get("resetHistory")}
        arms[name]=arm;series[name]={s["seconds"]:compact(s) for s in good};emit("FAST_COMPLETION_VALID_ENDPOINT",arm)
matched={}
for seed in (0,126):
    a=series[f"native-seed-{seed}-off"];b=series[f"native-seed-{seed}-on"]
    common=sorted(set(a)&set(b));pick=[t for t in (50400,72000,79200,82800,86400,common[-1] if common else -1) if t in a and t in b]
    matched[str(seed)]=[{"seconds":t,"off":a[t],"on":b[t]} for t in sorted(set(pick))]
    for m in matched[str(seed)]:emit("FAST_COMPLETION_VALID_MATCH",{"seed":seed,**m})
(out/"historic-completion-audit.json").write_text(json.dumps({"arms":arms,"matched":matched},indent=2)+"\n")
