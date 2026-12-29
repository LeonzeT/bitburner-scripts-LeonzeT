# Round1 warehouse freeze safety release

Exact installable release c9780c0c1faff4e438a08d261095dc8f45cc9e85, isolated bb-round1-freeze-safety-release, base be18190ee59bbc0fb42f20f9834d7bcfdfc2d48d. Only corp/corp-round1.js blob571641cec85453508d0dcfb4c185679d57aae133 plus manifest a489be5ef82c7774672abb472d960aa88c6357d2. Exact original valuation/acceptance/reserve/debt policy retained; not combined normalization or experimental other pilots. Scope: at frozen investment and live offer below existing floor, available existing bounded pressure sale logic stays active when genuine congestion; disable boost refill/refresh while frozen. At/above soft floor original cancellation behavior. No bypass of native round/working capital, no change to user save, no main/stable publish.

## Actual independent seed evidence

Seed0 [52617392573/job162823716687](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52617392573/job/162823716687) three independent fresh/seller matches all exact, no timing/financial/RNG differences in healthy cases: BN5 fresh913.2s, seller913.2s and BN9 fresh1122.2s. Each same native freeze timestamp (891.2/913.2/924.2) and exact 6/7/7 raw pre-freeze rows. Independent seed0 BN3 and seed42 [52619965168/job162832554456](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52619965168/job/162832554456) strict comparison success, actual native first freeze timestamp in both arms exact and all pre-freeze checkpoints equal. Zero native and console errors; all candidate cases real R1 acceptance and handoff.

| Seed / scenario | Control accepted native s | Maintenance accepted native s | Post-settlement funds control → candidate | First freeze (s); pre-freeze matched rows |
|---|---:|---:|---:|---|
|0 BN3 fresh|7200 censored|1038.2|not accepted → $390.984869B|895.2; 6|
|42 BN3 fresh|1111.2|1111.2|$395.397107B exact|1089.2; 7|
|42 BN5 fresh|1111.2|1111.2|$286.599647B exact|1089.2; 7|
|42 BN5 seller|1100.2|1144.2|$264.803179B → $269.003181B|704.2; 5|
|42 BN9 fresh|1562.2|1518.2|$179.765513B → $175.489766B|1111.2; 8|

Seed42 modest tradeoffs: seller 44s slower (4%) with +$4.2B settled; BN9 44s faster (2.82%) with −$4.276B settled, still above native working-cap minimum. This is a safety fix for irreversible warehouse jam (not universal speed gain), supported by exact dense prior actual first frozen log895.2s, no trim order thereafter, native sales collapse, repaired pressure-only trim restored actual sale=production and genuine settlement; details in [dense diagnosis](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/blob/bb-round1-freeze-maintenance-pilot/tools/corp-only-harness/R1-FREEZE-DIAGNOSIS-20261230.md). Low BN6/11 not fully validated for this repair alone; future bounded test planned.

## Exact immutable native and installer verification

[52620408758/job162833197236](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52620408758/job/162833197236) every step success. All43 prior native cases/5 suites, plus independent exact seed0 BN3 native rescue (1 separate suite) accepted1038.2s with390984868771.5179 funds and exact895.2s first freeze. Actual original sync entrypoint from be18190 verified all127 normalized hashes, one updated corp-round1.js/125 unchanged/0 failed then repeat0/126/0; valid existing config preserved byte identical, installer unchanged. Artifact18186202281 SHA256 fbd271cce592906804dca3b291a94b8593ea23ed9e7fdff3c93bc5ea07f2ace8.

Install by choice: stop AP and current Round1/setup workers by PID to avoid stale loaded code; don't delete phase file or corporation. `run sync.js c9780c0c1faff4e438a08d261095dc8f45cc9e85`; rerun autopilot existing config. If already R2 or later, not necessary to interrupt working corporation solely for this R1 safety fix; install during safe normal restart. No reset/recreation or new config. Rollback previous exact be18190 if needed. No live save test or user save access; no stable/main publish.
