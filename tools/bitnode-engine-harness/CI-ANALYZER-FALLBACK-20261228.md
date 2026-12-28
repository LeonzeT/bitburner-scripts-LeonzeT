# Native analyzer fallback diagnostic — 2026-12-28

[Run 52319735930](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52319735930), workflow commit `429d1edc7dd985f6c04b4437449f34f52edfb768`; native v3.0.2 pinned as prior. Fresh BN2 generic synthetic SF1/4/10 level 3, seed offset 0, starting programs confirmed NUKE.exe only. Same actual analyzer and daemon arguments `--all --silent`, with the forced-fallback arm additionally using the existing `--disable-formulas-api` flag. The disposable test copy has trace markers only; production analyzer source unchanged.

| Arm | Native scan | Formula calls attempted / caught | Completed fallback rate calculations | Output | Outcome |
|---|---:|---:|---:|---|---|
| Default | 70 servers | 5 / 4 | 4 | Not produced | External 5-minute timeout, exit 124 |
| Forced fallback | 70 servers | 0 / 0 | 124 | 63 finite server rows | PASS; two game seconds, 10 native cycles |

Each of the first four unavailable `ns.formulas.hacking.weakenTime` calls took **52.18, 52.11, 52.13 and 52.22 host seconds** between the call-entry and catch markers. All four fallback calculations finished within about 1 ms after the catch. The fifth formula call was still blocked at the shell timeout. Thus the missing-Formulas API error path is the measured dominant stall, not the actual fallback computation. Exact internal reason for the unusually expensive native error path is not yet demonstrated.

Forced-fallback output SHA-256 (JSON serialization): `4b2fe0ec274949c9b9afc3b8182f28fc78674407b8aba3450927c96201b00837`. All 63 rows had finite gainRate and expRate, all 124 rate evaluations completed, and Jest passed. The default arm never produced a complete output, so no complete default-vs-fallback output equivalence claim is possible from this test alone.

## Accuracy-preserving correction

Do **not** disable Formulas permanently. Before attempting formulas calls, have the actual analyzer check both its existing opt-out flag and possession of Formulas.exe. Keep the existing fallback and error catch for unexpected failures; when Formulas.exe is available, retain the original native formulas path. Regression-test the guard in matched absent/present-program states: absent should match known forced-fallback rows/hash; present should match original formula-enabled output and make the actual formula API calls. Then run short full autopilot verification without artificially granting progression resources; only after those checks resume longer comparison. A program-present test fixture is strictly for regression testing branch parity, not a progression benchmark.

Artifacts: default 18060032460, 4641 bytes; forced fallback 18059507514, 12238 bytes. Both uploads verified; seven-day retention. No user save, main merge, live deployment, artificial game-resource grant or production strategy alteration.
