# Native public dividend strategy pilot and independent holdout

[52659500986](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52659500986/job/162965764819) all15 native + strict summary PASS. Latest merged5b634b4 control vs b8da629 only public corp-autopilot.js, actual same adaptive R2 and public reserve. Five known native founder profiles BN3 seed100189, BN5 seed100207, BN9 seed100237, BN10 seed100169/100333; three actual profiles control/retain/harvest. Fixed absolute72h, actual common-time player-corporation dividends, not company valuation or predicted payout. Exact private phase raw/logs/cash/events/workers, actual equity and IPO, public share ownership/issued/total/investor exact throughout. Actual native rate receipts after successful issueDividends readback verify floor, eligibility and native cap. Candidate retain withholds positive base only when actual liquidity below max(2× reserve,300s expenses), native issued0 and not forced income. Harvest includes this plus cash-rich positive payout premium guarded by actual max1T/4×reserve/600s expenses and margin>=60%. Tax-unlock ROI depends on actual selected rate. All15 actual IPO.

| Node/seed | Profile | IPO s | Pre-IPO rows exact | Actual rate changes vs base | Dividends36h B | 48h B | 72h B | End cash B |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 100189-3-fresh | control | 75552.2 | 441 | 0 | 8.572747 | 2928.549737 | 50129.285066 | 57581.948 |
| 100189-3-fresh | retain | 75552.2 | 441 | 101 | 0.065490 | 3000.393620 | 51929.044966 | 84584.337 |
| 100189-3-fresh | harvest | 75552.2 | 441 | 295 | 0.065490 | 3896.751751 | 57937.618176 | 133282.833 |
| 100207-5-fresh | control | 101236.2 | 592 | 0 | 53.930596 | 574.508054 | 80119.607704 | 55329.739 |
| 100207-5-fresh | retain | 101236.2 | 592 | 644 | 32.696021 | 498.218714 | 79515.404758 | 55669.456 |
| 100207-5-fresh | harvest | 101236.2 | 592 | 876 | 32.696021 | 530.009949 | 84604.918450 | 76040.927 |
| 100237-9-fresh | control | 91142.2 | 533 | 0 | 0.071062 | 0.151593 | 12.856537 | 6869.776 |
| 100237-9-fresh | retain | 91142.2 | 533 | 148 | 0.000114 | 0.004860 | 11.864746 | 2011.974 |
| 100237-9-fresh | harvest | 91142.2 | 533 | 447 | 0.000114 | 0.004860 | 14.656394 | 6566.129 |
| 100169-10-fresh | control | 161463.2 | 942 | 0 | 0.000000 | 0.619832 | 245.192439 | 2362.173 |
| 100169-10-fresh | retain | 161463.2 | 942 | 352 | 0.000000 | 0.023914 | 248.928843 | 10716.649 |
| 100169-10-fresh | harvest | 161463.2 | 942 | 654 | 0.000000 | 0.023914 | 308.514486 | 3210.223 |
| 100333-10-fresh | control | 157806.2 | 921 | 0 | 0.000000 | 2.162195 | 343.923747 | 3829.749 |
| 100333-10-fresh | retain | 157806.2 | 921 | 495 | 0.000000 | 0.858590 | 341.145408 | 7385.765 |
| 100333-10-fresh | harvest | 157806.2 | 921 | 842 | 0.000000 | 0.858590 | 425.369757 | 9665.940 |

Harvest 5/5 higher common72h paid native personal dividends, but strong delays/withdrawal in earlier36h/48h in many cases, and retain alone mixed. Example BN3 control 8.573B vs combined0.06549B at36h; BN9 control71.062M vs combined114k at36h and151.593M vs4.860M at48h. BN10 late IPO controls likewise earlier cash. User overall BitNode progress requires timely cash not solely maximized ending payout. No universal rollout. Next independent [52661890539](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52661890539) five untouched seed100351/100357/100361/100367/100369 across BN3/5/9/10/9, exact current control vs63e563f harvest-only and combined harvest. Harvest-only deliberately preserves original stale-snapshot cadence and tax ROI until an actual elevated eligible cash-rich positive premium, no withholding. Strict raw pre-first actual elevated rate and full exact unexercised, native milestones first/1B/10B personal dividends at exact tick, same 72h common endpoint, actual native rates/ownership/paid ledger, no production changes.

## Independent harvest-only versus combined holdout
[52661890539](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52661890539/job/162973819382) all15 native + strict summary successful. Exact latest5b634b4 control vs63e563f source, untouched seeds100351 BN3/100357 BN5/100361 BN9/100367 BN10/100369 BN9. Same actual stored adaptive config and current reserve. Real native IPO and full prepublic exact, actual public ownership/issued/total/investor unchanged at matched observations. Harvest-only strict full raw/ledger/events/worker/log parity until actual first elevated rate, and true no-intervention entire raw exact. No withholding harvest-only. Actual native receipt readback and guard, exact native first player dividend / cumulative1B /10B tick milestones, common72h paid native totals. Combined native withholding and premium measured separately.

| Node/seed | Profile | Pre-premium exact rows (harvest-only) | Actual interventions | Div36h B | 48h B | 72h B | First paid s | 1B s | 10B s |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 100351-3-fresh | control | — | 0 | 14.523499 | 372.303100 | 6492.865061 | 75752 | 79402 | 112932 |
| 100351-3-fresh | harvest-only | 940 | 439 | 14.523499 | 426.043452 | 8444.119067 | 75752 | 79402 | 112932 |
| 100351-3-fresh | harvest | — | 845 | 3.083292 | 410.882000 | 8234.556847 | 75752 | 115012 | 154062 |
| 100357-5-fresh | control | — | 0 | 6.349195 | 247.635981 | 6393.942770 | 90012 | 93492 | 151162 |
| 100357-5-fresh | harvest-only | 982 | 398 | 6.349195 | 300.227662 | 8263.218249 | 90012 | 93492 | 151162 |
| 100357-5-fresh | harvest | — | 484 | 0.616591 | 324.133082 | 12082.624803 | 90022 | 168272 | 168322 |
| 100361-9-fresh | control | — | 0 | 0.073169 | 0.195360 | 0.529477 | 98702 | — | — |
| 100361-9-fresh | harvest-only | 1513 | 0 | 0.073169 | 0.195360 | 0.529477 | 98702 | — | — |
| 100361-9-fresh | harvest | — | 325 | 0.000193 | 0.039463 | 0.254049 | 98702 | — | — |
| 100367-10-fresh | control | — | 0 | 0.000000 | 0.000000 | 76.607112 | 179222 | 214262 | 238072 |
| 100367-10-fresh | harvest-only | 1365 | 142 | 0.000000 | 0.000000 | 87.424873 | 179222 | 214262 | 237662 |
| 100367-10-fresh | harvest | — | 395 | 0.000000 | 0.000000 | 77.455407 | 179222 | 234022 | 242182 |
| 100369-9-fresh | control | — | 0 | 0.164549 | 0.522148 | 2.440523 | 95872 | 202712 | — |
| 100369-9-fresh | harvest-only | 560 | 407 | 0.166886 | 0.525079 | 2.867899 | 95872 | 199382 | — |
| 100369-9-fresh | harvest | — | 623 | 0.145214 | 0.515612 | 2.913470 | 95872 | 199282 | — |

Harvest-only 4/4 exercised pairs higher final actual payout, fifth genuinely unexercised full exact, first payout never later and 1B/10B equal or earlier in all relevant pairs. Combined has larger payout in some cases but materially delayed early funds in BN3/5/10 and severe regression BN9 100361. Harvest-only also changes reinvestment outcomes: BN3/10 candidate end cash lower than controls, so common72h payout not enough to establish long-horizon wealth superiority. Root approved 120h paired extension [52662830857](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52662830857): same five seed pairs exact historical raw 72h artifact plus genuinely untouched BN3 100373 and BN10 100381, exact latest/63e563f, control and harvest-only only, 14 native arms; common36/48/72/96/120 personal dividends and native first/1B/10B/100B ticks. Historical full raw rows/end state/ledger/events/workers/logs/receipts/checkpoints/milestones verified per old artifact ID and SHA (no assumption horizon extension exact). Same no-withholding and native pre-premium parity. No production change.

## 120-hour independent/continued harvest-only confirmation
[52662830857](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52662830857/job/162977653523) strict all14 native + summary PASS. Same frozen latest5b634b4 control vs63e563f harvest-only, five prior seed pairs and two untouched100373/100381. Ten historical72h raw artifacts downloaded/authenticated exact SHA, all ten match full1513 raw rows at common native259200s, exact historical last native state, actual events/cash/workers/logs/receipts/ledger/milestones and previous stage. All14 real native IPO, actual cumulative paid personal dividends at common36/48/72/96/120h; actual first/1B/10B/100B native tick milestone times, strict no withholding, actual pre-first premium parity and ownership unchanged.

| Node/seed | Profile | Actual premium actions | Div36h B | 48h B | 72h B | 96h B | 120h B | 100B milestone s |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 100351-3-fresh | control | 0 | 14.523499 | 372.303100 | 6492.865061 | 21277.200909 | 45554.645144 | 160642 |
| 100351-3-fresh | harvest-only | 439 | 14.523499 | 426.043452 | 8444.119067 | 27570.359259 | 60389.923684 | 160642 |
| 100357-5-fresh | control | 0 | 6.349195 | 247.635981 | 6393.942770 | 23252.872259 | 50926.010528 | 169332 |
| 100357-5-fresh | harvest-only | 398 | 6.349195 | 300.227662 | 8263.218249 | 31153.347448 | 66998.220428 | 168982 |
| 100361-9-fresh | control | 0 | 0.073169 | 0.195360 | 0.529477 | 0.989043 | 1.545735 | — |
| 100361-9-fresh | harvest-only | 0 | 0.073169 | 0.195360 | 0.529477 | 0.989043 | 1.545735 | — |
| 100367-10-fresh | control | 0 | 0.000000 | 0.000000 | 76.607112 | 687.332805 | 1935.570463 | 264202 |
| 100367-10-fresh | harvest-only | 410 | 0.000000 | 0.000000 | 87.424873 | 866.354798 | 2459.728745 | 261552 |
| 100369-9-fresh | control | 0 | 0.164549 | 0.522148 | 2.440523 | 3.913385 | 7.009111 | — |
| 100369-9-fresh | harvest-only | 613 | 0.166886 | 0.525079 | 2.867899 | 5.070335 | 9.149272 | — |
| 100373-3-fresh | control | 0 | 15.640008 | 34.448027 | 154.963198 | 411.899275 | 824.110991 | 229082 |
| 100373-3-fresh | harvest-only | 185 | 15.640008 | 34.448027 | 154.963198 | 451.598728 | 983.333584 | 229082 |
| 100381-10-fresh | control | 0 | 0.497216 | 4.013733 | 18.210824 | 39.368631 | 67.415684 | — |
| 100381-10-fresh | harvest-only | 76 | 0.497216 | 4.013733 | 18.210824 | 39.368631 | 70.331085 | — |

Six exercised pairs all actual 120h cumulative dividends higher (approx +4.3–32.6%), one full exact unexercised. All earlier meaningful cash milestones equal or earlier; no measured delay. Company funds not universally higher (some spend and dividend paths differ), and actual player BitNode victory not measured by this isolated stage harness. Stronger evidence for narrow default positive-only premium, preserving original snapshot cadence/tax ROI, no withholding, explicit income-mode excluded. Exact staged installable review pin7ec166c5c83ee8ddbf01c032688679efcd670b3a only corp-autopilot.js blob bd5ae4d518093b8466375e63b0068b715098c652 normalized SHA256 bb4b37282e420ee4155ea810a7bdee9b48d52852b3ea7cfe60c1b2883be16556 and manifest one key (134 entries), removes research-only profile selector, adds direct manager --legacy-dividends rollback option. No production deployment until validation: primary full prior native/NMI/installer [52667245729](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52667245729), prior adaptive/public fixture/reserve compatibility [52667301280](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52667301280), actual package historical exercised/unexercised/legacy optout natural replay [52667485946](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52667485946), actual matched explicit income-mode native rich fixture [52667547835](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52667547835). No infiltration merge/stable/main.
