# Phase9 numerical screen: actual 36-hour common-time payouts

[52646306133 summarize162921673839](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52646306133/job/162921673839) strict PASS. Exact candidate da2ed27d4aa5d784aab0307772ffc604f42df67d, base integrated81c2977. All14 real native R3 credit and IPO, fixed absolute game endpoint129600s, all actual profile receipts and precredit raw native rows exact by group (134 BN3,225 BN5), no artificial funds/IPO and zero unknown errors. Same R2 and public code within each profile. Native paid personal dividend counter/ledger exact at common24/30/36h (86400/108000/129600). Actual first TA2 observation may lag acquisition by sampling interval.

| Trial | Phase9 profile | Exact preR3 rows | Native R3 credit time s | TA2 sampled s | Actual IPO s | Cumulative PERSONAL dividends at24/30/36h B | End operating cash B | End instantaneous net M/s | PI at TA2 | Actual PI phase9 spent B |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 314159-3-fresh | control | 134 | 22713 | 72910 | 72732.2 | 37.545441 / 64.274969 / 95.301861 | 142.069205 | 1358.634 | — | — |
| 314159-3-fresh | rp-only | 134 | 22713 | 62830 | 62678.2 | 3.138002 / 8.644458 / 16.273765 | 39.000249 | 175.897 | 0 | 0.000000 |
| 314159-3-fresh | pi8 | 134 | 22713 | 57600 | 57573.2 | 0.532668 / 0.732870 / 0.932370 | 0.007096 | 6.833 | 8 | 51.299013 |
| 314159-3-fresh | pi12 | 134 | 22713 | 55450 | 55409.2 | 142.328916 / 573.896366 / 1605.476319 | 2251.157984 | 48775.926 | 12 | 89.442256 |
| 314159-3-fresh | pi20 | 134 | 22713 | 51670 | 51510.2 | 0.639411 / 0.833768 / 1.031389 | 0.010093 | 6.748 | 20 | 204.977462 |
| 314159-3-fresh | pi16-staff | 134 | 22713 | 48250 | 48174.2 | 8.573459 / 17.356952 / 41.217504 | 122.837682 | 1342.478 | 16 | 139.440268 |
| 314159-3-fresh | pi12-cash | 134 | 22713 | 53290 | 53184.2 | 15.211489 / 30.584456 / 62.511058 | 243.108137 | 1470.175 | 12 | 89.442256 |
| 271828-5-fresh | control | 225 | 38403 | 88030 | 87983.2 | 0.000000 / 0.550225 / 0.881846 | 0.001287 | 8.222 | — | — |
| 271828-5-fresh | rp-only | 225 | 38403 | 77950 | 78272.2 | 1.753789 / 8.407300 / 17.499122 | 37.441771 | 220.755 | 0 | 0.000000 |
| 271828-5-fresh | pi8 | 225 | 38403 | 70030 | 69973.2 | 3.448947 / 8.986401 / 16.852735 | 42.919061 | 198.802 | 8 | 51.299013 |
| 271828-5-fresh | pi12 | 225 | 38403 | 69670 | 69666.2 | 42.841833 / 117.349465 / 250.712655 | 510.014232 | 14698.642 | 12 | 89.442256 |
| 271828-5-fresh | pi20 | 225 | 38403 | 66070 | 66006.2 | 31.132963 / 87.793757 / 218.780827 | 844.598282 | 5657.312 | 20 | 204.977462 |
| 271828-5-fresh | pi16-staff | 225 | 38403 | 67330 | 67168.2 | 42.303987 / 123.303286 / 265.568599 | 144.735592 | 7655.869 | 16 | 139.440268 |
| 271828-5-fresh | pi12-cash | 225 | 38403 | 66610 | 66902.2 | 3.252578 / 9.361568 / 16.750596 | 21.506276 | 212.716 | 12 | 89.442256 |

Actual R3 credit BN3 seed314159 6.35875605T, BN5 seed271828 6.544696275T; exact within each group. PI12 actual native debit89.442256B both, within 2% witnessed entry cash limits135.783285B/131.671400B. PI16-staff debit139.440268B, PI20 debit204.977462B, PI8 debit51.299013B. Queue-only zero native PI phase9 debit; later public upgrades are separate. All true source receipts; no accounting estimate substituted.

## Interpretation
- BN3 PI12: native IPO55409.2 vs72732.2 (−17323s), actual common36h personal payout1.605476T rather than95.301861B; cumulative advantage already at24h and continues through36h. End operating cash2.251T rather than142.069B, instant net48.776B/s rather than1.359B/s. This seed/profile strong but not universal; earlier PI8/PI20 IPO even fast but both severe public cash and production collapse, <1.1B actual payout. PI16-staff fastest IPO48174.2s but payout41.218B <control95.3B; capital floor variant62.511B also below control.
- BN5 PI12: native IPO69666.2 vs87983.2 (−18317s), actual common36h personal payout250.713B rather than0.882B. PI16-staff higher265.569B with earlier IPO67168.2, but BN3 regresses; PI20 also218.781B on BN5 but dramatically worse than control on BN3. Earlier IPO plus more research does not monotonically imply more payout. 
- Native current public-sales maintenance defect still exists in both controls/variants, independent repair under investigation. Dividends and operating cash trajectories can differ because of real product quality, actual sales/order timing, liquidity, staffing and investment decisions; these are combined strategy outcomes not proof any single parameter causes all improvement. No roll out.

## Predeclared independent matched holdout
Use exact already tested source da2ed27d and common-clock observer; no new candidate code or changed public strategy. Four untouched seeds predeclared, verify unused:
- BN3 seed141421, balanced R2, phase9 control/pi12/pi16-staff.
- BN5 seed173205, reinvest R2, control/pi12/pi16-staff/pi20 (earlier PI20 strongly beneficial only here).
- BN9 seed223607, flow-drive R2, control/pi12/pi16-staff.
- BN10 seed244949, balanced R2, control/pi12/pi16-staff.

13 actual fresh native arms; max total native18, reserve at least4 slots for separate verification; no paid or private data. R2 profile fixed within each matched seed. 36h native absolute endpoint, no stop-on-IPO; actual paid personal dividends at24/30/36, native PI receipt/actual credit/IPO/ownership, end operating cash and sustained net, real product sales, real research/staffing. Strict pre-R3 exact state and actual credit/config; explicit phase censor if no genuine transition, no ranking by peak or hypothetical payout. No universal default or delivery prior independent robust evidence and eventual matching public-maintenance repair. Additional numerical exploration if holdout mixed; choose true common-time outcome, don't optimize IPO alone.
