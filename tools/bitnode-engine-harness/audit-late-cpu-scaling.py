#!/usr/bin/env python3
"""Read historic native timing journals; quantify scaling, not causation."""
import collections,json,math,statistics,sys
from pathlib import Path
root,out=map(Path,sys.argv[1:3])
out.mkdir(parents=True,exist_ok=True)
def rows(p):
    data=[]
    for line in p.read_text(errors="replace").splitlines() if p.exists() else []:
        try:data.append(json.loads(line))
        except json.JSONDecodeError:pass
    return data
def quantile(v,p):
    return sorted(v)[max(0,math.ceil(p*len(v))-1)] if v else None
def emit(tag,value):print(tag+" "+json.dumps(value,separators=(",",":")))
ranges=[(0,99),(100,499),(500,999),(1000,1999),(2000,3999),(4000,5999),(6000,100000000)]
arms={}
for seed in (0,126):
    for policy in ("off","on"):
        name=f"native-seed-{seed}-{policy}"
        d=root/name;result=json.loads((d/"workload.json").read_text())
        timing=[t for t in rows(d/"host-timing.jsonl") if t.get("gameSeconds")==180 and t.get("to",1e99)<=172800 and t.get("from",-1)>=0]
        samples={s["seconds"]:s for s in rows(d/"samples.jsonl") if isinstance(s.get("seconds"),(int,float)) and s.get("cycles")==s["seconds"]*5 and s.get("nodeProgress")}
        for t in timing:
            t["workersMaxEndpoint"]=max(t["workersBefore"],t["workersAfter"])
            t["wallMs"]=sum(t[k] for k in ("advanceMs","observeMs","journalMs"))
        total=sum(t["wallMs"] for t in timing)
        bins=[]
        for lo,hi in ranges:
            ts=[t for t in timing if lo<=t["workersMaxEndpoint"]<=hi]
            zero=[t for t in ts if t["compiledModules"]==0]
            if not ts:continue
            v={"workerEndpointRange":[lo,hi],"chunks":len(ts),"firstGameFrom":ts[0]["from"],"lastGameTo":ts[-1]["to"],
               "medianAdvanceMs":statistics.median(t["advanceMs"] for t in ts),
               "p95AdvanceMs":quantile([t["advanceMs"] for t in ts],.95),
               "sumWallMs":sum(t["wallMs"] for t in ts),"wallFraction":sum(t["wallMs"] for t in ts)/total,
               "medianCpuPerAdvance":statistics.median(t["cpuMs"]/t["advanceMs"] for t in ts),
               "compiledZeroChunks":len(zero),"zeroCompiledMedianAdvanceMs":statistics.median(t["advanceMs"] for t in zero) if zero else None,
               "medianWorkersBefore":statistics.median(t["workersBefore"] for t in ts)}
            bins.append(v);emit("LATE_CPU_BIN",{"arm":name,**v})
        peak=sorted(timing,key=lambda t:t["advanceMs"],reverse=True)[:5]
        for t in peak:
            s=samples.get(t["to"],{})
            emit("LATE_CPU_WINDOW",{"arm":name,**t,"sample":{"hack":s.get("hack"),"homeRam":s.get("homeRam"),"cash":s.get("cash"),
                "workers":s.get("workers"),"runningFirst30":collections.Counter(w.get("name") for w in s.get("running",[]))}})
        workers=result.get("workers",{})
        names=collections.Counter(w.get("name") for w in workers.values())
        high=[t for t in timing if t["workersMaxEndpoint"]>=4000]
        roll={"arm":name,"chunks":len(timing),"totalWallMs":total,"maxWorkersEndpoint":max((t["workersMaxEndpoint"] for t in timing),default=0),
              "atLeast4000EndpointChunks":len(high),"atLeast4000WallFraction":sum(t["wallMs"] for t in high)/total if total else None,
              "atLeast4000ZeroCompileChunks":sum(t["compiledModules"]==0 for t in high),
              "sampleObservedWorkerPidRecords":len(workers),"sampleObservedWorkerNames":dict(names.most_common(16)),
              "maxObservedPid":max((int(k) for k in workers if k.isdecimal()),default=0),
              "bins":bins,"peak":peak}
        arms[name]=roll;emit("LATE_CPU_ARM",roll)
(out/"late-cpu-historic-scaling.json").write_text(json.dumps(arms,indent=2)+"\n")
