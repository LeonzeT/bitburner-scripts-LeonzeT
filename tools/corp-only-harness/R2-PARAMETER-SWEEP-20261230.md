# R2 parameter sweep — actual native seed7 results

[52637888464](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52637888464) summary162892960512 PASS 12 fresh actual arms, exact source dc6be5b1eccb81b952d5a14fe33fbbef53854a4c based balanced f796227. Named immutable policy map covers factory/employee caps, agri/tobacco/employee/factory scorer weights, classic reserve/payback, product creator/minimum/actual demand/spare-slot funding, per-city feedback price cadence/increase/decrease/max; original native offer targets and cash admission unchanged. Explicit native wait parser receipt every arm exactly matches full profile map; native initial/R1/phase3 raw rows/cash/worker/events exact. Prior immutable BN3s7 balanced historical ZIP full raw, last, ledger, worker/events/terminal exact. Fresh balanced controls both nodes. All12 actual R2 accepted/handoff zero errors; native actual credit may be lower than best quote, preserve actual transaction.

| Profile | Policy | Actual handoff s | Actual R2 credit T | Posthandoff funds T | Last rolling net M/s | SF |
|---|---|---:|---:|---:|---:|---:|
| 7-3-fresh | balanced | 22520 | 4.1503 | 4.1603 | 15.225 | 15 |
| 7-3-fresh | flow-drive | 19420 | 4.4603 | 4.4666 | 14.873 | 14 |
| 7-3-fresh | product-drive | 23640 | 4.5716 | 4.5881 | 15.207 | 12 |
| 7-3-fresh | price-fast | 23680 | 4.4343 | 4.4489 | 14.907 | 15 |
| 7-3-fresh | cash-tight | 22060 | 4.4911 | 4.5001 | 15.081 | 12 |
| 7-5-fresh | balanced | 36130 | 3.8429 | 3.8498 | 16.698 | 16 |
| 7-5-fresh | price-patient | 34380 | 3.5376 | 3.5453 | 16.678 | 14 |
| 7-5-fresh | reinvest | 36160 | 3.9200 | 3.9317 | 17.085 | 14 |
| 7-5-fresh | demand-first | 35630 | 3.8668 | 3.8776 | 16.619 | 16 |
| 7-5-fresh | staff-first | 36080 | 3.7600 | 3.7677 | 16.089 | 11 |
| 7-5-fresh | flow-drive | 37150 | 3.7564 | 3.7634 | 16.391 | 15 |
| 7-5-fresh | product-drive | 35970 | 3.7823 | 3.7924 | 16.488 | 12 |

BN3s7 flow-drive −3100s vs balanced and +7.47% actual credit; cash-tight −460s and +8.21%; product-drive/price-fast slower but greater credit. BN5s7 price-patient −1750s but −7.94% credit; demand-first −500s and +0.62%; reinvest +30s and +2.01%; others mixed/slower. Actual terminal native product price orders show named factors (1.12/1.18/1.08 etc); instant price-worker logs not captured by 200ms journal, **not** absence of actual intervention. Production/handoff actual metrics, not theoretical price performance. No one seed universal conclusion.

Predeclared independent18-arm 36h holdout [52638660905](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52638660905) exact ffc3a66 on same source (only pure profile module additions). New profiles flow-cash, patient-demand, classic-moderate, prior configs unchanged. BN3/5 seed77, BN9/10 seed314 unseen in prior R2 corpus, fair fresh matched balanced control each; actual parsed setting, exact pre-R2 native raw/ledger/worker prefix, actual credit/handoff or censor. If R2 not reached, explicitly unexercised. Max18 native concurrency free public standard, no paid jobs. Downstream integrated lifecycle after R3 narrow release verified, select finalists from holdout, both arms same R3 fix. No production deployment.

## Independent 18-arm holdout
[Run 52638660905](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52638660905) passed native and comparison; immutable ffc3a66a40ff478218ef083402453dab608c66ed; fresh seeds 77/314, horizon 129600s. All profile receipts verified, zero errors, exact pre-R2 native raw rows/ledger/workers/events/logs and first equity. 15 actual handoffs; three BN9 censors. Times below are observed handoff; censored rows have no R2 credit. Net is last 1800+ seconds actual ledger after tea/parties.

| Node/seed | Profile | End seconds | R2 native credit (T) | Settled/end funds (T) | Net (M/s) | Prefix rows |
|---|---|---:|---:|---:|---:|---:|
| 77-3-fresh | balanced | 25730 | 4.430747 | 4.441468 | 14.6130 | 17 |
| 77-3-fresh | flow-drive | 35190 | 4.482149 | 4.495521 | 14.4674 | 17 |
| 77-3-fresh | cash-tight | 24820 | 4.461204 | 4.470270 | 14.6444 | 17 |
| 77-3-fresh | flow-cash | 28930 | 4.477152 | 4.491270 | 14.5514 | 17 |
| 77-3-fresh | classic-moderate | 30690 | 4.392803 | 4.405104 | 14.7784 | 17 |
| 77-5-fresh | balanced | 56530 | 3.353599 | 3.356181 | 16.6278 | 17 |
| 77-5-fresh | demand-first | 60740 | 3.376589 | 3.377716 | 16.6191 | 17 |
| 77-5-fresh | price-patient | 51940 | 3.340699 | 3.342671 | 16.7252 | 17 |
| 77-5-fresh | reinvest | 44260 | 3.444678 | 3.451883 | 16.6139 | 17 |
| 77-5-fresh | patient-demand | 49130 | 3.724433 | 3.732936 | 16.5217 | 17 |
| 314-9-fresh | balanced | 129600 (censored) | — | 0.820673 | 13.8991 | 8 |
| 314-9-fresh | flow-drive | 113150 | 2.511501 | 3.074587 | 15.1916 | 8 |
| 314-9-fresh | cash-tight | 129600 (censored) | — | 0.673800 | 13.0326 | 8 |
| 314-9-fresh | classic-moderate | 129600 (censored) | — | 0.834389 | 13.3253 | 8 |
| 314-10-fresh | balanced | 54520 | 2.502919 | 2.713815 | 15.8591 | 9 |
| 314-10-fresh | demand-first | 36810 | 2.619419 | 2.641730 | 16.2443 | 9 |
| 314-10-fresh | reinvest | 36920 | 2.500392 | 2.541686 | 16.2058 | 9 |
| 314-10-fresh | classic-moderate | 36150 | 2.508180 | 2.524716 | 15.9454 | 9 |

BN3 cash-tight 910s faster than balanced, flow-drive slower on this seed despite earlier seed7 win. BN5 reinvest 12270s faster with higher actual credit, patient-demand 7400s faster and notably higher capital. BN9 flow-drive the only completion (113150s vs balanced censor; not exact time saving). BN10 classic-moderate fastest (36150s), demand-first 36810 with higher actual credit than balanced or classic. No universal winner. The predeclared integrated lifecycle trial [52639382789](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52639382789) uses untouched seeds2718/981, exact latest live66299fe4 vs integrated81c2977, balanced and node-specific cash-tight/reinvest/flow-drive/demand-first; same R1/R3 fixes, genuine IPO+public dividend hour or 72h censor. No rollout from these stage results alone.
