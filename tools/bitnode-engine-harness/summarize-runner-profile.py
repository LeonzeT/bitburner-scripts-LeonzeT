#!/usr/bin/env python3
"""Compare identical seeded gameplay and identify host CPU hot paths."""
import hashlib
import json
from collections import Counter
from pathlib import Path
import sys
root,out=map(Path,sys.argv[1:3])
out.mkdir(parents=True,exist_ok=True)
def readjsonl(path):
    if not path.exists(): return []
    rows=[]
    for line in path.read_text().splitlines():
        try: rows.append(json.loads(line))
        except json.JSONDecodeError: pass
    return rows
def sha(x): return hashlib.sha256(json.dumps(x,sort_keys=True,separators=(",",":")).encode()).hexdigest()
def emit(tag,x): print(tag+" "+json.dumps(x,separators=(",",":")))
arms={}
for arm in ("control","sampled"):
    d=root/f"runner-profile-{arm}"
    timing=readjsonl(d/"host-timing.jsonl")
    samples=readjsonl(d/"samples.jsonl")
    manifest=dict(l.split("=",1) for l in (d/"manifest.txt").read_text().splitlines() if "=" in l) if (d/"manifest.txt").exists() else {}
    result=json.loads((d/"workload.json").read_text()) if (d/"workload.json").exists() else {}
    arms[arm]=dict(timing=timing,samples=samples,exitCode=manifest.get("exit_code"),errors={k:len(result[k]) if isinstance(result.get(k),list) else None for k in ("errors","consoleErrors","nativeErrors")})
fields=("seconds","cycles","cash","hack","hackingIncome","skills","karma","factions","factionInvitations","installed","queued","lastAugReset","resetHistory","activeWork","workDetail","affordableAugs","earlyBudget","sleeves","nodeIncome","stock","hashes","purchasedServers","homePrograms","gang","rooted","homeRam","homeUsed","cashSources","nodeProgress")
def selected(s): return {k:s.get(k) for k in fields}
off={s["seconds"]:selected(s) for s in arms["control"]["samples"]}
on={s["seconds"]:selected(s) for s in arms["sampled"]["samples"]}
common=sorted(set(off)&set(on))
diffs=[dict(seconds=t,fields=[k for k in fields if off[t][k]!=on[t][k]]) for t in common if off[t]!=on[t]]
parity=dict(commonSamples=len(common),controlSamples=len(off),profileSamples=len(on),equalCommon=len(common)-len(diffs),firstDifference=diffs[0] if diffs else None,
            exactEqual=bool(common and not diffs and set(off)==set(on)),controlSHA=sha([off[t] for t in common]),profileSHA=sha([on[t] for t in common]),errors={k:v["errors"] for k,v in arms.items()},exitCodes={k:v["exitCode"] for k,v in arms.items()})
emit("PERF_PARITY",parity)
windows={}
for a,b in [(0,540),(3600,4140),(10800,11340),(0,12600)]:
    w={}
    for arm,data in arms.items():
        rows=[r for r in data["timing"] if r["from"]>=a and r["to"]<=b]
        if not rows: continue
        sums={k:sum(r[k] for r in rows) for k in ("advanceMs","observeMs","journalMs","cpuMs","gameSeconds","compiledModules")}
        wall=sums["advanceMs"]+sums["observeMs"]+sums["journalMs"]
        w[arm]=dict(**sums,wallMs=wall,gamePerWallSecond=sums["gameSeconds"]/(wall/1000) if wall else None,maxWorkers=max(r["workersAfter"] for r in rows),maxHeap=max(r["heapUsed"] for r in rows),chunks=len(rows))
    windows[f"{a}-{b}"]=w
    emit("PERF_WINDOWS",dict(window=f"{a}-{b}",**w))
directory=root/"runner-profile-sampled"
origins_file=directory/"module-origins.json"
origins=json.loads(origins_file.read_text()) if origins_file.exists() else {}
def frame_label(frame):
    url=frame.get("url","")
    name=frame.get("functionName") or "(anonymous)"
    if url in origins: url=origins[url]["name"]+" ["+url.rsplit("/",1)[-1]+"]"
    elif "/src/" in url: url=url.split("/src/",1)[-1]
    elif "/node_modules/" in url: url=url.split("/node_modules/",1)[-1]
    elif len(url)>180: url=url[-180:]
    return f"{name} @ {url}:{frame.get('lineNumber',-1)+1}"
def classify(frame):
    url=frame.get("url","").lower()
    name=frame.get("functionName","").lower()
    if name in ("(idle)","(program)","(garbage collector)","(root)"):return name
    if "fake-timers" in url or "sinon" in url:return "virtual timer scheduler"
    if "/bb-native-esm-" in url:return "actual compiled Netscript"
    if "/src/" in url:return "native Bitburner engine/API"
    if "node:internal" in url or "node:fs" in url or "node:vm" in url:return "Node runtime"
    if "jest" in url or "ts-jest" in url:return "Jest/test harness"
    return "other"
hotspots={}
for f in sorted(directory.glob("*.cpuprofile")):
    p=json.loads(f.read_text());nodes={n["id"]:n for n in p["nodes"]}
    parent={child:n["id"] for n in nodes.values() for child in n.get("children",[])}
    leaf=Counter();classes=Counter();incl=Counter();inclusive_frames=Counter()
    for ident,dt in zip(p.get("samples",[]),p.get("timeDeltas",[])):
        frame=nodes[ident]["callFrame"]
        leaf[frame_label(frame)]+=dt
        classes[classify(frame)]+=dt
        seen=set();seen_frames=set()
        while ident in nodes:
            ancestor=nodes[ident]["callFrame"];seen.add(classify(ancestor));seen_frames.add(frame_label(ancestor))
            if ident not in parent:break
            ident=parent[ident]
        for k in seen:incl[k]+=dt
        for k in seen_frames:inclusive_frames[k]+=dt
    total=sum(leaf.values()) or 1
    def top(counter,n):return [dict(frame=k,cpuMs=round(v/1000,1),pct=round(v*100/total,2)) for k,v in counter.most_common(n)]
    v=dict(window=f.stem,samples=len(p.get("samples",[])),sampledMs=round(total/1000,1),leafClasses=top(classes,20),inclusiveClasses=top(incl,20),topSelf=top(leaf,18),topInclusive=top(inclusive_frames,18))
    hotspots[f.stem]=v;emit("PERF_HOTSPOTS",v)
(out/"profile-summary.json").write_text(json.dumps(dict(parity=parity,windows=windows,hotspots=hotspots),indent=2)+"\n")
