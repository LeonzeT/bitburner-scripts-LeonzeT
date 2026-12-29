#!/usr/bin/env python3
"""Read-only native completion trial summary; preserves right-censored journals."""
import json,re
from pathlib import Path
import sys
root,out=map(Path,sys.argv[1:3])
out.mkdir(parents=True,exist_ok=True)
arms={}
observations={}
def compact(s):
    if not s: return None
    stock=s.get("stock") or {}
    node=s.get("nodeProgress") or {}
    installed=s.get("installed") or []
    return dict(seconds=s["seconds"],cash=s.get("cash"),liquid=stock.get("walletPlusLiquidation"),
                hack=s.get("hack"),ram=s.get("homeRam"),gang=(s.get("gang") or {}).get("members"),
                gangRespect=(s.get("gang") or {}).get("respect"),nodeHacking=(s.get("nodeIncome") or {}).get("hacking"),
                nodeTotal=(s.get("nodeIncome") or {}).get("total"),
                installs=len(s.get("resetHistory") or []),unique=sum(a["name"]!="NeuroFlux Governor" for a in installed),
                nfg=next((a["level"] for a in installed if a["name"]=="NeuroFlux Governor"),0),
                has4S=stock.get("full"),nodeProgress=node)
for seed in (0,126):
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
        # Durable samples are primary; cleanup trace is supplemental only.
        manifest=dict(l.split("=",1) for l in (d/"manifest.txt").read_text().splitlines() if "=" in l) if (d/"manifest.txt").exists() else {}
        def valid_clock(s):
            t=s.get("seconds");c=s.get("cycles")
            return isinstance(t,(int,float)) and isinstance(c,(int,float)) and 0<=t<=172800 and abs(t-c/5)<1e-6
        native_rows=[s for s in rows if valid_clock(s) and not s.get("postTransition") and not s.get("postError") and s.get("nodeProgress")]
        invalid_rows=[s for s in rows if not valid_clock(s)]
        last=native_rows[-1] if native_rows else {}
        history=(result or {}).get("resetHistory",last.get("resetHistory") or [])
        transition=(result or {}).get("nodeTransition") or next((s["nodeTransition"] for s in rows if s.get("nodeTransition")),None)
        log=d/"runner.log"
        log_text=log.read_text(errors="replace") if log.exists() else ""
        if log_text:
            for line in log_text.splitlines():
                for tag in ("NATIVE_AUG_RESET ","NATIVE_NODE_TRANSITION "):
                    if tag not in line: continue
                    try: event=json.loads(line.split(tag,1)[1])
                    except json.JSONDecodeError: continue
                    if tag.startswith("NATIVE_AUG") and event.get("index")==len(history)+1: history.append(event)
                    if tag.startswith("NATIVE_NODE"): transition=event
        # Derive only sample-observed milestones even if the run timed out.
        milestones=(result or {}).get("milestones") or {}
        for s in native_rows:
            p=s["nodeProgress"]
            conditions={"NMI":p["nmi"],"4S":s["stock"]["full"],"RedPill":p["redPill"],"Daedalus:invited":p["daedalusInvited"],"Daedalus:joined":p["daedalusJoined"],
                        "Daedalus:hack2500":s["hack"]>=2500,"Daemon:ready":p["redPill"] and p["daemonRooted"] and p["daemonHackReady"],
                        "liquid:10B":s["stock"]["walletPlusLiquidation"]>=1e10,"liquid:100B":s["stock"]["walletPlusLiquidation"]>=1e11}
            for k,v in conditions.items():
                if v: milestones.setdefault(k,s["seconds"])
        e={k:(result or {}).get(k) for k in ("errors","consoleErrors","nativeErrors")}
        rc=manifest.get("exit_code")
        horizon=int(manifest.get("duration_seconds") or 172800)
        confirmed=bool(transition and transition.get("verified") and transition.get("from")==2 and transition.get("to")==1
                       and isinstance(transition.get("sourceLevel"),(int,float)) and isinstance(transition.get("startingNodeSourceLevel"),(int,float))
                       and transition["sourceLevel"]>transition["startingNodeSourceLevel"]
                       and isinstance(transition.get("actualNodeReset"),(int,float)) and isinstance(transition.get("startingNodeReset"),(int,float))
                       and transition["actualNodeReset"]>transition["startingNodeReset"])
        errors={k:len(v) if isinstance(v,list) else None for k,v in e.items()}
        native_markers=sum("NATIVE_ERROR " in l for l in log_text.splitlines())
        timeout=bool(re.search(r"Exceeded timeout of 9000000 ms",log_text) or rc in ("124","137"))
        config=json.loads(manifest.get("strategy_config") or "{}")
        expected_config={"gang-handoff-pilot":True,"idle-crime-pilot":True,"headless-pilot":True,"benchmark-skip-go":True,
                         "disable-casino":True,"disable-casino-crimes":True,"disable-auto-destroy-bn":False,"no-tail-windows":True,
                         "corp-mode":"off","disable-bladeburner":True,"next-bn":1,"early-aug-budget-pilot":policy=="on"}
        setup_ok=(config==expected_config and manifest.get("seed_preimport")=="1" and manifest.get("host_yield_immediate")=="1"
                  and manifest.get("worker_map_realm")=="1" and manifest.get("stop_on_native_error")=="1"
                  and manifest.get("seed")==str(seed) and manifest.get("policy")==policy and horizon==172800
                  and manifest.get("jest_wall_timeout_ms")=="9000000" and manifest.get("shell_wall_limit")=="155m")
        clean=rc=="0" and result is not None and all(v==0 for v in errors.values()) and not native_markers and not invalid_rows and result.get("preimportRng") is True and result.get("workerMapRealm") is True and not result.get("terminalNativeError")
        if not setup_ok: terminal="setup_unverified"
        elif confirmed and clean: terminal="verified_completion"
        elif confirmed: terminal="verified_transition_in_incomplete_or_error_run"
        elif transition: terminal="invalid_transition"
        elif native_markers or any(v for v in errors.values() if v is not None): terminal="native_or_runtime_error"
        elif timeout: terminal="right_censored_wall_cap"
        elif clean and last.get("seconds",0)>=horizon: terminal="right_censored_game_horizon"
        else: terminal="incomplete_unknown_or_runner_failure"
        # Host monotonic timing only for complete observed chunks, not total
        # checkout/setup/compilation/job duration nor the exact mid-chunk victory time.
        timing=[]
        p=d/"host-timing.jsonl"
        if p.exists():
            for line in p.read_text().splitlines():
                try: timing.append(json.loads(line))
                except json.JSONDecodeError: pass
        wall=sum(sum(t[k] for k in ("advanceMs","observeMs","journalMs")) for t in timing)
        timed_game=sum(t["gameSeconds"] for t in timing)
        arms[name]=dict(exitCode=rc,resultPresent=result is not None,samples=len(native_rows),terminal=terminal,
                        setupVerified=setup_ok,seedPreimport=manifest.get("seed_preimport"),hostYieldImmediate=manifest.get("host_yield_immediate"),
                        gameHorizon=horizon,jestWallCapMs=manifest.get("jest_wall_timeout_ms"),shellWallCap=manifest.get("shell_wall_limit"),
                        verifiedCompletion=bool(confirmed and clean and setup_ok),verifiedTransitionObserved=confirmed,nodeTransition=transition,
                        hostTiming=dict(chunks=len(timing),gameSeconds=timed_game,wallMs=wall,
                                        gamePerWallSecond=timed_game/(wall/1000) if wall else None),
                        nativeErrorMarkers=native_markers,timeoutAlsoObserved=timeout,invalidJournalClockRows=len(invalid_rows),
                        cleanupClock=(result or {}).get("cleanupClock"),terminalNativeError=(result or {}).get("terminalNativeError"),
                        cycleEquivalentSeconds=(result or {}).get("cycleCount",0)/5 if isinstance((result or {}).get("cycleCount"),(int,float)) else None,
                        resets=history,last=compact(last),milestones=milestones,errorCounts=errors,
                        firstErrors={k:v[:3] if isinstance(v,list) else None for k,v in e.items()})
        observations[name]={s["seconds"]:compact(s) for s in native_rows}
matched={}
for seed in (0,126):
    off=observations[f"native-seed-{seed}-off"]
    on=observations[f"native-seed-{seed}-on"]
    common=sorted(set(off)&set(on))
    pick=[t for t in common if t%3600==0 or t==common[-1]] if common else []
    matched[str(seed)]=[dict(seconds=t,off=off[t],on=on[t]) for t in pick]
(out/"completion-summary.json").write_text(json.dumps(dict(arms=arms,matched=matched),indent=2)+"\n")
for name,arm in arms.items():
    print("COMPLETION_ARM "+json.dumps(dict(name=name,**arm),separators=(",",":")))
for seed,checkpoints in matched.items():
    for checkpoint in checkpoints:
        print("COMPLETION_MATCH "+json.dumps(dict(seed=seed,**checkpoint),separators=(",",":")))
