# R2 independent numeric holdout results

[52638660905 summary162895863965](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52638660905/job/162895863965), summary artifact18193008968. Strict PASS 18 arms, 15 actual native credit and handoff, three right-censored at129600s (36h), zero native/console errors. Each profile effective named config receipt exact, pre-R2 native raw rows matched by profile+seed. Actual R2 handoff vs exact native equity event time explicitly separated. All native R1 phases reached phase4; no fabricated credits or gifts. Source ffc3a66a40ff478218ef083402453dab608c66ed; previous exact baseline, original economic targets retained.

| Trial | Profile | Exact prefix rows | Terminal | Handoff/censor s | Native R2 credit s | Actual R2 receipt T | End operating cash T | Sustained net after morale M/s | Products |
|---|---|---:|---|---:|---:|---:|---:|---:|---:|
| 77-3-fresh | balanced | 17 | accepted-and-handoff | 25730 | 25715 | 4.430747 | 4.441468 | 14.613 | 1 |
| 77-3-fresh | flow-drive | 17 | accepted-and-handoff | 35190 | 35175 | 4.482149 | 4.495521 | 14.467 | 1 |
| 77-3-fresh | cash-tight | 17 | accepted-and-handoff | 24820 | 24802 | 4.461204 | 4.470270 | 14.644 | 1 |
| 77-3-fresh | flow-cash | 17 | accepted-and-handoff | 28930 | 28916 | 4.477152 | 4.491270 | 14.551 | 1 |
| 77-3-fresh | classic-moderate | 17 | accepted-and-handoff | 30690 | 30676 | 4.392803 | 4.405104 | 14.778 | 1 |
| 77-5-fresh | balanced | 17 | accepted-and-handoff | 56530 | 56512 | 3.353599 | 3.356181 | 16.628 | 3 |
| 77-5-fresh | demand-first | 17 | accepted-and-handoff | 60740 | 60722 | 3.376589 | 3.377716 | 16.619 | 3 |
| 77-5-fresh | price-patient | 17 | accepted-and-handoff | 51940 | 51922 | 3.340699 | 3.342671 | 16.725 | 1 |
| 77-5-fresh | reinvest | 17 | accepted-and-handoff | 44260 | 44245 | 3.444678 | 3.451883 | 16.614 | 1 |
| 77-5-fresh | patient-demand | 17 | accepted-and-handoff | 49130 | 49112 | 3.724433 | 3.732936 | 16.522 | 1 |
| 314-9-fresh | balanced | 8 | censored | 129600 | — | — | 0.820673 | 13.899 | 3 |
| 314-9-fresh | flow-drive | 8 | accepted-and-handoff | 113150 | 113135 | 2.511501 | 3.074587 | 15.192 | 3 |
| 314-9-fresh | cash-tight | 8 | censored | 129600 | — | — | 0.673800 | 13.033 | 3 |
| 314-9-fresh | classic-moderate | 8 | censored | 129600 | — | — | 0.834389 | 13.325 | 3 |
| 314-10-fresh | balanced | 9 | accepted-and-handoff | 54520 | 54505 | 2.502919 | 2.713815 | 15.859 | 3 |
| 314-10-fresh | demand-first | 9 | accepted-and-handoff | 36810 | 36795 | 2.619419 | 2.641730 | 16.244 | 3 |
| 314-10-fresh | reinvest | 9 | accepted-and-handoff | 36920 | 36905 | 2.500392 | 2.541686 | 16.206 | 3 |
| 314-10-fresh | classic-moderate | 9 | accepted-and-handoff | 36150 | 36135 | 2.508180 | 2.524716 | 15.945 | 3 |

## Selection rationale and limits
- **BN3 cash-tight** actual handoff 25730→24820s (910s,3.54% shorter), received4.430747→4.461204T (+0.69%), net14.613→14.644M/s. Both screened seeds favor cash-tight on time and actual capital. Flow-drive was fastest on prior seed7 but much slower on new seed77 (35190s +9460s,36.77%, capital +1.16%), showing seed sensitivity. Flow-cash/classic-moderate not finalists.
- **BN5 reinvest** 56530→44260s (12270s,21.70% shorter), actual receipt3.353599→3.444678T (+2.72%); late net16.628→16.614M/s. Prior seed7 roughly tied handoff and +2.01% capital. Patient-demand first evaluated on seed77, 49130s (−7400s,13.09%), actual receipt3.724433T (+11.06%); alternate larger-capital profile merits further untuned lifecycle testing. Price-patient faster but lower credit in both seeds; demand-first inconsistent on BN5.
- **BN9 flow-drive** only actual R2 credit among four at 113150s (native credit113135s),2.511501T receipt,3.074587T operating cash/15.192M/s net. Control, cash-tight and classic-moderate all censored36h; no relative completion percent possible. No higher-quote-only winner.
- **BN10 demand-first** handoff54520→36810s (17710s,32.48% shorter), receipt2.502919→2.619419T (+4.65%), net15.859→16.244M/s. End cash2.714→2.642T, slightly lower despite greater receipt because of different spending/cash trajectory and earlier end. Classic-moderate even faster36150s but negligible capital gain; reinvest faster than control but effectively same credit. No universal default without actual downstream lifecycle.

## Predeclared next 12 fresh matched actual lifecycle arms
Source staged integrated81c2977 on exact latest narrow verified R3 live release66299fe4; only prior ffc3a66 R2 wait/price/profile scripts added. Both baseline and treatment have same latest R1 headroom and R3 fixed readiness, no extra R2/R1/R3 research changes. Native untouched seed2718 BN3 and BN5; 981 BN9 and BN10 (verify not used before launch). For each pair group: exact live66299fe4 control; integrated balanced (the common proven prior R2 baseline but new node seed); integrated profile-specific finalist. BN3 cash-tight, BN5 reinvest, BN9 flow-drive, BN10 demand-first. 72h or actual native R2/R3 equity and IPO plus first full public hour; actual credits, elapsed, cash, net, personal native dividends, raw pre-R2 prefix and config receipts, zero unknown errors. Censor explicitly and compare at common elapsed if stage unavailable. No claim that faster R2 is faster whole BitNode or superior initial public dividends. No production rollout, no private data, no stable/main; free bounded max12 native slots in this matrix and reserve up to6 for separately isolated productive phase3 capital strategy. Do not rank any stage without actual investment/transition evidence.

BN5 patient-demand and BN10 classic-moderate remain alternatives for subsequent predeclared independent lifecycle tests if useful. User wants broad repeated parameter exploration, not one-seed sweeping claims. No arbitrary lower offer goals.
