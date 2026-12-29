#!/usr/bin/env python3
"""Compare cumulative time to identical *earned* inventory; preserve censored arms."""
import json,re,sys,hashlib
from pathlib import Path
root,out=map(Path,sys.argv[1:3])
out.mkdir(parents=True,exist_ok=True)
INITIAL={"1":2,"4":3,"5":1}
GOAL={"1":3,"2":1,"3":3,"4":3,"5":1}
ROUTES={"legacy":["3.1","3.2","3.3","1.3","2.1"],"reordered":["2.1","1.3","3.1","3.2","3.3"]}
def rows(path):
    if not path.exists():return []
    result=[]
    for line in path.read_text(errors="replace").splitlines():
        try:result.append(json.loads(line))
        except json.JSONDecodeError:pass # partial, never fabricate records
    return result
def load(path):return json.loads(path.read_text()) if path.exists() else {}
def norm(d):return {str(k):v for k,v in (d or {}).items() if v}
def emit(tag,value):print(tag+" "+json.dumps(value,separators=(",",":")))
def check_events(events,order):
    owned=dict(INITIAL);prev_reset=None
    verified=[]
    for i,e in enumerate(events):
        if i>=len(ROUTES[order]):break
        wanted=ROUTES[order][i]
        n,l=map(int,wanted.split("."))
        before=dict(owned);owned[str(n)]=l
        to=int(ROUTES[order][i+1].split(".")[0]) if i+1<len(ROUTES[order]) else 10
        ok=(e.get("verified") is True and e.get("credit")==wanted and e.get("from")==n and e.get("to")==to
            and norm(e.get("before"))==before and norm(e.get("after"))==owned
            and isinstance(e.get("actualNodeReset"),(int,float)) and isinstance(e.get("previousNodeReset"),(int,float))
            and e["actualNodeReset"]>e["previousNodeReset"] and (prev_reset is None or e["previousNodeReset"]==prev_reset)
            and isinstance(e.get("seconds"),(int,float)) and e["seconds"]>=0 and e.get("goalReached")==(i==4))
        if not ok:break
        verified.append(e);prev_reset=e["actualNodeReset"]
    return verified
def compact(s):
    if not s:return None
    q=s.get("sequence") or {};p=s.get("nodeProgress") or {}
    return {"seconds":s.get("seconds"),"node":p.get("node"),"sourceLevel":p.get("sourceLevel"),
            "sourceFiles":q.get("sourceFiles"),"completed":q.get("completed"),"nodeAgeSeconds":q.get("nodeAgeSeconds"),
            "hack":s.get("hack"),"cash":s.get("cash"),"homeRam":s.get("homeRam"),
            "intelligence":q.get("intelligence"),"intelligenceExp":q.get("intelligenceExp"),
            "gang":(s.get("gang") or {}).get("members"),"corp":q.get("corporation"),
            "nodeProgress":p,"resetCount":q.get("resetCount"),"liquid":(s.get("stock") or {}).get("walletPlusLiquidation")}
arms={};samples_by={}
for seed in (0,):
    for order in ("legacy","reordered"):
        name=f"sequence-seed-{seed}-{order}"
        d=root/name
        if not d.exists():continue
        manifest=dict(l.split("=",1) for l in (d/"manifest.txt").read_text().splitlines() if "=" in l) if (d/"manifest.txt").exists() else {}
        config=json.loads(manifest.get("strategy_config") or "{}")
        expected_cfg={"bn-sequence-pilot":order,"bn3-bootstrap-pilot":True,"next-bn":0,"gang-handoff-pilot":True,"idle-crime-pilot":True,"headless-pilot":True,
            "benchmark-skip-go":True,"disable-casino":True,"disable-casino-crimes":True,"disable-auto-destroy-bn":False,
            "no-tail-windows":True,"corp-mode":"auto","corp-growth-pilot":False,"corp-q-focused":False,"corp-low-valuation-pilot":False,
            "disable-bladeburner":False,"infiltration-mode":"off","early-aug-budget-pilot":False}
        valid_setup=(manifest.get("mode")=="tier1" and manifest.get("seed")==str(seed) and manifest.get("order")==order
                     and manifest.get("seed_preimport")==manifest.get("host_yield_immediate")==manifest.get("worker_map_realm")==manifest.get("stop_on_native_error")=="1"
                     and manifest.get("duration_seconds")=="1296000" and manifest.get("sample_seconds")=="180"
                     and manifest.get("jest_wall_timeout_ms")=="18000000" and manifest.get("shell_wall_limit")=="305m" and manifest.get("timer_single_scan")==manifest.get("timer_indexed_queue")=="1"
                     and config==expected_cfg)
        result=load(d/"workload.json")
        raw=rows(d/"samples.jsonl")
        def valid_clock(s):
            t=s.get("seconds");c=s.get("cycles")
            return isinstance(t,(int,float)) and isinstance(c,(int,float)) and 0<=t<=1296000 and abs(t-c/5)<1e-6
        invalid_clock=[s for s in raw if not valid_clock(s)]
        native=[s for s in raw if valid_clock(s) and s.get("sequence") and not s.get("postTransition") and not s.get("postError")]
        last=native[-1] if native else {}
        events=rows(d/"transitions.jsonl")
        log=(d/"runner.log").read_text(errors="replace") if (d/"runner.log").exists() else ""
        initial_records=[];log_events=[]
        for line in log.splitlines():
            for tag,dest in (("NATIVE_SEQUENCE_INITIAL ",initial_records),("NATIVE_SEQUENCE_TRANSITION ",log_events)):
                if tag not in line:continue
                try:dest.append(json.loads(line.split(tag,1)[1]))
                except json.JSONDecodeError:pass
        initial=initial_records[0] if len(initial_records)==1 else {}
        profile=initial.get("startingProfile",{})
        native_initial_ok=(norm(initial.get("sourceInventory"))==INITIAL
                           and {str(n):l for n,l in profile.get("sourceFiles",[])}==INITIAL
                           and initial.get("node")==(3 if order=="legacy" else 2) and initial.get("sequenceName")==order
                           and initial.get("sequenceExpected")==ROUTES[order] and profile.get("homeRam")==32 and profile.get("nativeHome")==32
                           and profile.get("cash")==1262 and profile.get("skills",{}).get("hacking")==1
                           and profile.get("karma")==0 and profile.get("sleeves")==[] and profile.get("factions")==[])
        valid_setup=valid_setup and native_initial_ok and "INDEX_RAW_TABLE_AUDIT" in log and "HOST_TIMER_INDEX_PATCH" in log and manifest.get("revision")==__import__("os").environ.get("GITHUB_SHA")
        # The file+log are written by the same native observation; a completed
        # result may add no unobserved event. If last file line was interrupted,
        # prefer a longer log only when the common events match exactly.
        if len(log_events)>len(events) and log_events[:len(events)]==events:events=log_events
        # Reconfirm the known exact high-worker prefix on this fresh longer replay
        # when it is reached; no reliance on a wall-censored terminal RNG.
        prefix_verified=None
        if order=="reordered" and last.get("seconds",0)>=121500:
            def sha(v):return hashlib.sha256(json.dumps(v,sort_keys=True,separators=(",",":"),ensure_ascii=False).encode()).hexdigest()
            prefix=[v for v in native if 180<=v["seconds"]<=121500]
            resets=[]
            for line in log.splitlines():
                if "NATIVE_AUG_RESET " in line:
                    try:
                        v=json.loads(line.split("NATIVE_AUG_RESET ",1)[1])
                        if v["gameResetAt"]<=121500:resets.append(v)
                    except (json.JSONDecodeError,KeyError):pass
            prefix_verified=(len(prefix)==675 and sha(prefix)=="2988b6c45037f30d0aadc80c311ee16c2545339f76d9be4ef217a4e0d43dff14"
                             and len(resets)==17 and sha(resets)=="b36a3bf241db18759d4512a23fb5cf1ebc81f955a757f2fde8a1f37eb3c90854"
                             and sha([v for v in events if v.get("seconds",float("inf"))<=121500])=="668503248fbdd1a00f1436170956b03587a59960b65544b9772ec6e79b39025f")
            valid_setup=valid_setup and prefix_verified
        verified=check_events(events,order)
        goal_event=verified[-1] if len(verified)==5 and len(events)==5 and verified[-1].get("goalReached") else None
        e={k:len(result[k]) if isinstance(result.get(k),list) else None for k in ("errors","consoleErrors","nativeErrors")}
        rc=manifest.get("exit_code")
        errors=sum("NATIVE_ERROR " in l for l in log.splitlines())
        mismatch=bool(result and result.get("sequenceTransitions")!=events)
        clean=bool(rc=="0" and result and result.get("preimportRng") is True and result.get("workerMapRealm") is True and not result.get("sequenceFailure") and not result.get("terminalNativeError") and all(v==0 for v in e.values()) and not errors and not mismatch and not invalid_clock and events==log_events and (result.get("cleanupClock") or {}).get("valid") is True)
        timeout=("Exceeded timeout of 18000000 ms" in log or rc in ("124","137"))
        if not valid_setup:terminal="setup_unverified"
        elif len(verified)!=len(events) or result.get("sequenceFailure") or mismatch:terminal="invalid_transition_or_evidence"
        elif goal_event and clean and result.get("verifiedCommonGoal") is True and norm((result.get("terminalPersistent") or {}).get("sourceFiles"))==GOAL and result.get("gameTimeAtCommonGoal")==goal_event["seconds"]:
            terminal="verified_common_inventory"
        elif goal_event:terminal="common_inventory_event_in_incomplete_or_error_run"
        elif errors or result.get("terminalNativeError") or any(v for v in e.values() if v is not None):terminal="runtime_error"
        elif timeout:terminal="right_censored_wall_cap"
        elif clean and last.get("seconds",0)>=1296000:terminal="right_censored_game_horizon"
        else:terminal="incomplete_unknown_or_runner_failure"
        time=goal_event["seconds"] if terminal=="verified_common_inventory" else None
        # The final native journal sample may trail a verified event; preserve
        # event and sample clocks separately, don't invent intermediate states.
        censored=max(last.get("seconds",0),verified[-1].get("seconds",0) if verified else 0)
        corp={}
        for s in native:
            q=s["sequence"];step=q.get("step")
            if q.get("corporation") and step not in corp:
                corp[step]={"firstObservedGameSeconds":s.get("seconds"),"node":s.get("nodeProgress",{}).get("node"),"state":q["corporation"]}
            if q.get("corporation") and step in corp:corp[step]["lastObservedState"]=q["corporation"]
        timing=rows(d/"host-timing.jsonl")
        wall=sum(sum(t[k] for k in ("advanceMs","observeMs","journalMs")) for t in timing)
        timed=sum(t["gameSeconds"] for t in timing)
        arm={"name":name,"seed":seed,"order":order,"terminal":terminal,"setupVerified":valid_setup,
             "nativeInitialEvidence":initial,"historicalIndexedPrefixVerified":prefix_verified,"verifiedCommonGoal":terminal=="verified_common_inventory","elapsedToCommonSeconds":time,
             "lastVerifiedClock":censored,"last":compact(last),"verifiedCredits":len(verified),
             "transitions":verified,"observedTransitions":len(events),"corpObservedByStep":corp,
             "timing":{"chunks":len(timing),"gameSeconds":timed,"hostMs":wall,"gamePerWallSecond":timed/(wall/1000) if wall else None},
             "errorCounts":e,"nativeErrorMarkers":errors,"terminalNativeError":result.get("terminalNativeError") or next(iter(rows(d/"terminal-errors.jsonl")),None),
             "cleanupClock":result.get("cleanupClock"),"invalidJournalClockRows":len(invalid_clock),
             "cycleEquivalentSeconds":result["cycleCount"]/5 if isinstance(result.get("cycleCount"),(int,float)) else None,
             "timeoutAlsoObserved":timeout,"resultPresent":bool(result),"exitCode":rc,
             "goalPersistent":result.get("terminalPersistent")}
        arms[name]=arm;samples_by[name]={s["seconds"]:compact(s) for s in native}
        emit("SEQUENCE_ARM",arm)
comparisons={}
for seed in (0,):
    a=arms.get(f"sequence-seed-{seed}-legacy");b=arms.get(f"sequence-seed-{seed}-reordered")
    if not a or not b:continue
    result={"seed":seed,"bothComplete":a["verifiedCommonGoal"] and b["verifiedCommonGoal"],
            "legacySeconds":a["elapsedToCommonSeconds"],"reorderedSeconds":b["elapsedToCommonSeconds"],
            "legacyTerminal":a["terminal"],"reorderedTerminal":b["terminal"],
            "legacyCredits":a["verifiedCredits"],"reorderedCredits":b["verifiedCredits"]}
    if result["bothComplete"]:
        result["reorderedMinusLegacySeconds"]=b["elapsedToCommonSeconds"]-a["elapsedToCommonSeconds"]
        result["reorderedVsLegacyRatio"]=b["elapsedToCommonSeconds"]/a["elapsedToCommonSeconds"]
    else:
        for winner,other in [(a,b),(b,a)]:
            if winner["verifiedCommonGoal"] and other["terminal"].startswith("right_censored_") and other["lastVerifiedClock"]>=winner["elapsedToCommonSeconds"]:
                result["conditionalLowerBound"]={"earlierVerifiedRoute":winner["order"],"otherRoute":other["order"],
                     "otherObservedAtLeastSeconds":other["lastVerifiedClock"],"gapAtLeastSeconds":other["lastVerifiedClock"]-winner["elapsedToCommonSeconds"]}
    am=samples_by[a["name"]];bm=samples_by[b["name"]]
    common=sorted(set(am)&set(bm))
    matched=[{"seconds":t,"legacy":am[t],"reordered":bm[t]} for t in common if t%3600==0 or t==common[-1]] if common else []
    result["lastCommonGameClock"]=common[-1] if common else None
    comparisons[str(seed)]=result
    emit("SEQUENCE_MATCH",result)
    for m in matched:emit("SEQUENCE_CHECKPOINT",{"seed":seed,**m})
summary={"arms":arms,"comparisons":comparisons,
         "bothSeedPairsComplete":set(comparisons)=={"0"} and all(v["bothComplete"] for v in comparisons.values())}
(out/"sequence-summary.json").write_text(json.dumps(summary,indent=2)+"\n")
emit("SEQUENCE_RESULT",{"bothSeedPairsComplete":summary["bothSeedPairsComplete"],"seed0PairComplete":comparisons.get("0",{}).get("bothComplete",False),"comparisons":comparisons})
