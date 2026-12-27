#!/usr/bin/env python3
"""Summarize matched public tests only; refuse incomparable pairs."""
import json
import statistics
import sys
from pathlib import Path

root = Path(sys.argv[1])
pairs = []
for fp in sorted(root.glob("baseline-seed*.json")):
    a = json.loads(fp.read_text())
    b = json.loads((root / fp.name.replace("baseline-", "candidate-", 1)).read_text())
    assert a["fixtureSha"] == b["fixtureSha"] and a["seed"] == b["seed"]
    assert a["initial"] == b["initial"]
    assert a["result"]["states"] == b["result"]["states"]
    pairs.append((a["result"], b["result"]))
assert pairs, "no matched pairs"
print("Matched pairs:", len(pairs))
print("Metric                     Baseline          Candidate         Change")
for key in ["avgRevenue", "avgExpenses", "avgProfit", "dividends", "lossCycles", "funds", "profit", "ram", "endMaxWarehousePct"]:
    a = statistics.mean(x[key] for x, _ in pairs)
    b = statistics.mean(y[key] for _, y in pairs)
    print(f"{key:23s} {a:17,.3f} {b:17,.3f} {100*(b/a-1) if a else float('nan'):8.2f}%")
for i in [0,1]:
    diags = [pair[i]["diagnosticEvidence"] for pair in pairs]
    print(("baseline","candidate")[i], "unique diagnostics", sum(d["samples"] for d in diags),
          "failed", sum(d["failedSamples"] for d in diags),
          "min effective/base", min(d["minTobaccoEffectiveRatio"] for d in diags),
          "max warehouse use", max(d["maxWarehousePct"] for d in diags))
