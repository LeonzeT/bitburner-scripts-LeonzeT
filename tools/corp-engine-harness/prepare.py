#!/usr/bin/env python3
"""Materialize only game script code from a verified checkpoint; do not edit the save."""
import gzip
import hashlib
import json
import shutil
import sys
from pathlib import Path

checkpoint, expected, engine, baseline, *candidate = sys.argv[1:]
raw = Path(checkpoint).read_bytes()
assert hashlib.sha256(raw).hexdigest() == expected.lower(), "checkpoint hash mismatch"
save = json.loads(gzip.decompress(raw))["data"]
player = json.loads(save["PlayerSave"])["data"]
corp = player["corporation"]["data"]
assert corp["fundingRound"] == 3 and not corp["public"], "expected ownership-max phase-nine pre-IPO checkpoint"
home = json.loads(save["AllServersSave"])["home"]["data"]
assert dict(home["textFiles"]["data"])["corp-setup-phase.txt"]["data"]["text"] == "9", "expected phase 9"
scripts = {name: value["data"]["code"] for name, value in home["scripts"]["data"]}
engine_root = Path(engine) / "test" / "jest"
base = Path(baseline)
names = ["helpers.js"] + sorted(str(p.relative_to(base).as_posix()) for p in (base / "corp").glob("*.js"))
assert "corp/corp-round3.js" in names and "corp/corp-autopilot.js" in names
for name in names:
    assert name in scripts, f"missing baseline checkpoint script: {name}"
    # The game synchronizer strips BOM and normalizes line endings.
    expected_code = (base / name).read_text(encoding="utf-8-sig")
    assert scripts[name].lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n") == expected_code, f"baseline source mismatch: {name}"
    dest = engine_root / "checkpoint-scripts" / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(scripts[name].encode())
if candidate:
    c = Path(candidate[0])
    cdir = engine_root / "candidate-scripts"
    cdir.mkdir(parents=True, exist_ok=True)
    shutil.copytree(c / "corp", cdir / "corp", dirs_exist_ok=True)
    shutil.copy2(c / "helpers.js", cdir / "helpers.js")
    manifest = json.loads((c / "manifest.json").read_text(encoding="utf-8-sig"))
    for name in ["helpers.js"] + sorted(str(p.relative_to(c).as_posix()) for p in (c / "corp").glob("*.js")):
        actual = hashlib.sha256((c / name).read_text(encoding="utf-8-sig").encode()).hexdigest()
        assert manifest.get(name) == actual, f"candidate manifest mismatch: {name}"
print(f"Verified checkpoint SHA-256, phase 9 and {len(names)} baseline source files.")
