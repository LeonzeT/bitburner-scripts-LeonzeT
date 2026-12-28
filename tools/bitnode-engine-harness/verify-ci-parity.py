#!/usr/bin/env python3
"""Verify native analyzer parity before starting longer CI runs."""
import json
import pathlib
import sys

root = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
names = ("absent-guarded", "absent-forced", "absent-original", "present-guarded", "present-original", "present-forced")
data = {}
for name in names:
    d = root / ("native-regression-" + name)
    records = [json.loads(l) for l in (d / "startup.jsonl").read_text().splitlines() if l.strip()]
    one = next(r for r in records if r["label"] == "analyzer:output:validated")
    fixture = next(r for r in records if r["label"] == "analyzer:fixture")
    labels = [r["label"] for r in records]
    assert ("Formulas.exe" in fixture["programs"]) == name.startswith("present-"), name
    data[name] = dict(count=one["count"], sha=one["sha"], rows=one["rows"], programs=fixture["programs"],
                      attempts=labels.count("analyzer:formulas:begin"),
                      real_calls=labels.count("analyzer:formulas:weakenTime:returned"),
                      catches=labels.count("analyzer:formulas:catch"),
                      fallback=labels.count("analyzer:fallback:begin"))
for name in ("absent-guarded", "absent-forced", "present-forced"):
    assert data[name]["attempts"] == 0 and data[name]["fallback"] > 0, name
for name in ("present-guarded", "present-original"):
    assert data[name]["real_calls"] > 0, name
assert data["absent-guarded"]["rows"] == data["absent-forced"]["rows"] == data["absent-original"]["rows"], "Absent-program fallback parity including actual caught errors"
assert data["absent-original"]["attempts"] == data["absent-original"]["catches"] == 124, "Original unavailable API calls still raise and are caught"
assert data["absent-guarded"]["sha"] == "4b2fe0ec274949c9b9afc3b8182f28fc78674407b8aba3450927c96201b00837", "File adapter vs data adapter fallback parity"
assert data["present-guarded"]["sha"] == "3b5412335726d045e7dd0d6cfcc43f523b19ce06422dd350bdc2b3a9f30561c6", "File adapter vs data adapter real formulas parity"
assert data["present-guarded"]["rows"] == data["present-original"]["rows"], "Present-program formula parity"
assert data["present-guarded"]["real_calls"] == data["present-original"]["real_calls"], "Same actual API execution count"
assert data["present-guarded"]["rows"] != data["present-forced"]["rows"], "Formula-enabled path must differ from forced fallback here"
summary = {name: {k: v for k, v in d.items() if k != "rows"} for name, d in data.items()}
summary["historical_absent_hash_matches"] = data["absent-guarded"]["sha"] == "4b2fe0ec274949c9b9afc3b8182f28fc78674407b8aba3450927c96201b00837"
(out / "formula-parity.json").write_text(json.dumps(summary, indent=2) + "\n")
print("FORMULAS_PARITY " + json.dumps(summary, separators=(",", ":")))
