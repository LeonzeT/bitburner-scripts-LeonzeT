# Low-value R1 marginal allocation — native actual result

Run [52624466215](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52624466215), compare job162847619643 SUCCESS. Candidate e72a044cdbe3c2b5ccb3e4d6ac16f0dfe4ee0b04 vs exact capacity57eb2f0; only corp-round1.js differs; same harness fb268f47d865531db237a1e3a75cbc21fd313430, historical control ZIPs SHA256 verified, native v3.0.2. Five independent seed/profile cases, 7200s. All initial exact; high BN3 full raw/worker/refill parity, actual credit1038.2s, settled390.984868772B, handoff1050s. Four low arms censored and error-free, no zero-backed negative purchase pass. No target change, no release.

| Seed/node | Last cash B control→candidate | Last offer B | Actual sale units/s | Best offer B | Guard receipts |
|---|---:|---:|---:|---:|---:|
| 0-6-fresh | 2.082→4.626 | 40.148→50.332 | 749.61→934.05 | 62.133→66.201 | 54→46 |
| 42-6-fresh | 1.955→6.313 | 40.905→49.414 | 767.44→863.88 | 63.111→58.707 | 58→35 |
| 0-11-fresh | 2.082→4.626 | 20.074→25.166 | 749.61→934.05 | 31.066→33.101 | 54→46 |
| 42-11-fresh | 1.955→6.313 | 20.452→24.707 | 767.44→863.88 | 31.556→29.354 | 58→35 |

Native initial actual guard at242.2s both seeds, 151836 units, mix RE147726/HW2226/AI1884; quoted11.775B/12.136B within budget12.335B and reserve250.136M. Actual cash from12.585B→832.102M/470.691M after settlement. Phase2 first sample370s retains315.840M/313.494M vs19.612M/15.519M; production/sales699.44/674.75 vs603.52/579.36; no production gifts. Last sales lag production, so capacity & pricing/sales are separate constraints. Raw rows have produced/sold units, but no output marketPrice or quality; refill trace quotes only boost/input. Best mixed seed0 higher seed42 lower, no actual low-node acceptance; promising capital retention and throughput, not proven R1 speed. Preserve the capacity and guard baselines.
