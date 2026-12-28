#!/usr/bin/env python3
"""Aggregate observed genuine Node timer resources in the slow window."""
from pathlib import Path
from collections import Counter
import json
import sys
root,out=map(Path,sys.argv[1:3])
out.mkdir(parents=True,exist_ok=True)
path=root/"runner-profile-sampled"/"host-timers.jsonl"
rows=[]
if path.exists():
    for line in path.read_text().splitlines():
        try:rows.append(json.loads(line))
        except json.JSONDecodeError:pass
buckets={};origins=Counter()
for row in rows:
    print("TIMER_CHUNK "+json.dumps(dict(window=row["window"],hostMs=row["hostMs"],virtualMs=row["virtualMs"],buckets=row["buckets"],pending=row["pending"]),separators=(",",":")))
    for key,b in row["buckets"].items():
        dest=buckets.setdefault(key,{})
        for k,v in b.items():
            dest[k]=max(dest.get(k,0),v) if k=="maxWaitMs" else dest.get(k,0)+v
    for s in row["origins"]: origins[s["stack"]]+=s["count"]
report=dict(chunks=len(rows),wallMs=sum(r["hostMs"] for r in rows),virtualMs=sum(r["virtualMs"] for r in rows),
            buckets=buckets,origins=[dict(stack=s,count=n) for s,n in origins.most_common(20)])
(out/"timer-summary.json").write_text(json.dumps(report,indent=2)+"\n")
print("TIMER_TOTAL "+json.dumps({k:v for k,v in report.items() if k!="origins"},separators=(",",":")))
for o in report["origins"]: print("TIMER_ORIGIN "+json.dumps(o,separators=(",",":")))
