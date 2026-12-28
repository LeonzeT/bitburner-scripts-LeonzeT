# Native BN2 first-install protected spending pilot — complete, 2026-12-28

[GitHub Actions run 52326366263](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52326366263), workflow commit `9a4c16a19c89e8f876af66b9665ab83f28210e2a`. All six analyzer regression checks, clock smoke, actual formula parity, ten-game-minute fresh autopilot startup, four matched native progression arms and summary job 161844101315 passed. See [compact adapter result](CI-COMPACT-MODULE-RESULT-20261228.md) for test integrity. Synthetic fresh BN2 SF1, SF4, SF10 level 3; no user's actual save or granted resources. Native game v3.0.2. Casino, infiltration, Go, corporation and Bladeburner excluded. Same source and seed per pair, only protected budget flag differs, no reduced install thresholds in treatment. Native purchase queue and lastAugReset were observed independently. Stop 15+ game minutes after actual first reset at next sample. No final BN completion comparison.

| Seed offset | Budget | First purchase | First reset | Unique non-NFG | NFG levels | Home RAM at reset | Gang size | Post-reset follow-up | End cash | End hack |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 0 | off | 2:57:51.6 | 2:57:55.4 | 7 | 2 | 256 GB | 7 | 0:17:04.6 | $14.59M | 151 |
| 0 | on | 2:21:00.6 | 2:21:04.4 | 7 | 0 | 128 GB | 7 | 0:17:55.6 | $7.13M | 122 |
| 42 | off | 2:58:10.6 | 2:58:14.6 | 8 | 2 | 512 GB | 7 | 0:16:45.4 | $7.61M | 145 |
| 42 | on | 2:05:00.6 | 2:05:04.4 | 7 | 1 | 128 GB | 7 | 0:15:55.6 | $116.50M | 171 |

Seed 0 first reset **2,211 seconds (36m51s, 20.71%) earlier**; seed 42 **3,190.2 seconds (53m10.2s, 29.83%) earlier**. Mean pairwise improvement 25.27%; four actual installs, no first-reset censoring. Baseline installs have more NFG, and seed42 baseline has one additional unique augmentation (not identical sets); baseline home RAM also larger at reset. Treatment is a first-install speed improvement, not proof of better later BN win time. Post-reset follow-up durations differ slightly. Only seed offsets 0 and 42 were tested; do not infer results from other seeds.

## Matched pre-reset checkpoints

| Seed | Game minutes | Budget off (cash / home / hack / gang) | Budget on (cash / home / hack / gang) |
|---|---:|---|---|
| 0 | 60 | $20.43M / 32GB / hack 183 / gang 6 | $20.43M / 32GB / hack 183 / gang 6 |
| 0 | 90 | $8.19M / 32GB / hack 196 / gang 6 | $144.41M / 64GB / hack 196 / gang 6 |
| 0 | 120 | $10.03M / 32GB / hack 206 / gang 7 | $327.30M / 128GB / hack 210 / gang 7 |
| 42 | 60 | $24.37M / 32GB / hack 187 / gang 6 | $24.37M / 32GB / hack 187 / gang 6 |
| 42 | 90 | $30.83M / 32GB / hack 202 / gang 6 | $71.08M / 64GB / hack 199 / gang 6 |
| 42 | 120 | $94.08M / 64GB / hack 218 / gang 7 | $608.82M / 128GB / hack 216 / gang 7 |

At 120 minutes, seed0 cumulative hacking income $102.07M off vs $296.87M on, seed42 $219.75M off vs $425.34M on; after reset the native income ledger and wallet reset, so absolute later cash is not a valid head-to-head comparison without accounting for reset. At the roughly 16–18 minute post-reset checkpoints, treatment seed0 had lower RAM/cash/hack and seed42 had lower RAM but higher cash/hack; mixed second-cycle performance. All four retained seven gang members. More seeds and at least the second/third real installs plus progression toward node completion are needed to judge total speed, and compare upgrade/augmentation quality.

## Installed batch contents

- native-seed-0-off: Speech Enhancement; Hacknet Node CPU Architecture Neural-Upload; BitWire; Synaptic Enhancement Implant; Hacknet Node Cache Architecture Neural-Upload; Hacknet Node NIC Architecture Neural-Upload; Neurotrainer I; NeuroFlux Governor ×2.
- native-seed-0-on: Speech Enhancement; Hacknet Node CPU Architecture Neural-Upload; BitWire; Synaptic Enhancement Implant; Hacknet Node Cache Architecture Neural-Upload; Hacknet Node NIC Architecture Neural-Upload; Neurotrainer I.
- native-seed-42-off: Social Negotiation Assistant (S.N.A); Nuoptimal Nootropic Injector Implant; ADR-V1 Pheromone Gene; Speech Enhancement; Hacknet Node CPU Architecture Neural-Upload; Hacknet Node Cache Architecture Neural-Upload; Hacknet Node NIC Architecture Neural-Upload; Neurotrainer I; NeuroFlux Governor ×2.
- native-seed-42-on: ADR-V1 Pheromone Gene; Speech Enhancement; Hacknet Node CPU Architecture Neural-Upload; Synaptic Enhancement Implant; Hacknet Node Cache Architecture Neural-Upload; Hacknet Node NIC Architecture Neural-Upload; Neurotrainer I; NeuroFlux Governor.

## Errors and evidence

All four native tests exit 0, nativeErrors and errors arrays empty; there were nonfatal console errors in seed0 off (14 lines), seed0 on (8), seed42 on (16), involving invalid IP-address contract answers and JSON parsing. Seed42 off zero console errors. No evidence that these specific errors invalidate observed native first resets, but a separate solver regression is warranted; avoid claiming zero console errors. Summary artifact 18065545104, 3104 bytes, SHA256 62aab7af990f54ab926e6ac0ce909456cc2d35107180416a87a302594dc6386d. Arm artifacts: seed0 off 18063536927, seed0 on 18064088069, seed42 off 18062694850, seed42 on 18063927582. Artifacts retained 7 days. Public synthetic results only; no actual player save, live deployment or main merge.
