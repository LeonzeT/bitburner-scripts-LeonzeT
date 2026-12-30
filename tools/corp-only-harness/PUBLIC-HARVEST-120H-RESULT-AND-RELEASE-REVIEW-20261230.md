# Native 120-hour harvest dividend validation and release review
[52662830857](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52662830857), comparison job162977653523, all14 native arms and strict compare success. Exact baseline5b634b4b02e572b265d7f9384b5605deb64432f3 vs 63e563f36da3915213df8a043c529fbc3c42c165 harvest-only. All native pre-IPO/credit/ownership parity, strict pre-first actual premium state, real rate/debit/eligibility, no withholding, native and console errors zero. Seven pairs, five prior and two independent untouched. Native 120h fixed common endpoint, not personal cash extrapolation. Values B actual personal dividends, native seconds, corporate funds/sustained net separate.

| trial | policy | IPO s | exact until premium rows | paid B 36/48/72/96/120h | first/1B/10B/100B ticks | end corp cash B | sustained net B/s | sampled under reserve % |
|---|---|---:|---:|---|---|---:|---:|---:|
| 100351-3-fresh | control | 75733.2 | — | 14.523499 / 372.303100 / 6492.865061 / 21277.200909 / 45554.645144 | 75752 / 79402 / 112932 / 160642 | 109985.237 | 280.1262 | 0.455 |
| 100351-3-fresh | harvest-only | 75733.2 | 940 | 14.523499 / 426.043452 / 8444.119067 / 27570.359259 / 60389.923684 | 75752 / 79402 / 112932 / 160642 | 67674.509 | 290.8995 | 0.455 |
| 100357-5-fresh | control | 89991.2 | — | 6.349195 / 247.635981 / 6393.942770 / 23252.872259 / 50926.010528 | 90012 / 93492 / 151162 / 169332 | 50479.274 | 224.4361 | 3.254 |
| 100357-5-fresh | harvest-only | 89991.2 | 982 | 6.349195 / 300.227662 / 8263.218249 / 31153.347448 / 66998.220428 | 90012 / 93492 / 151162 / 168982 | 91768.922 | 199.8150 | 3.254 |
| 100361-9-fresh | control | 98682.2 | — | 0.073169 / 0.195360 / 0.529477 / 0.989043 / 1.545735 | 98702 / 347352 / — / — | 310.665 | 0.8097 | 1.723 |
| 100361-9-fresh | harvest-only | 98682.2 | 2521 | 0.073169 / 0.195360 / 0.529477 / 0.989043 / 1.545735 | 98702 / 347352 / — / — | 310.665 | 0.8097 | 1.723 |
| 100367-10-fresh | control | 179203.2 | — | 0.000000 / 0.000000 / 76.607112 / 687.332805 / 1935.570463 | 179222 / 214262 / 238072 / 264202 | 48773.973 | 130.5527 | 2.999 |
| 100367-10-fresh | harvest-only | 179203.2 | 1365 | 0.000000 / 0.000000 / 87.424873 / 866.354798 / 2459.728745 | 179222 / 214262 / 237662 / 261552 | 6880.768 | 145.1975 | 2.999 |
| 100369-9-fresh | control | 95858.2 | — | 0.164549 / 0.522148 / 2.440523 / 3.913385 / 7.009111 | 95872 / 202712 / — / — | 2731.884 | 6.6948 | 0.054 |
| 100369-9-fresh | harvest-only | 95858.2 | 560 | 0.166886 / 0.525079 / 2.867899 / 5.070335 / 9.149272 | 95872 / 199382 / — / — | 689.314 | 7.4199 | 0.000 |
| 100373-3-fresh | control | 73012.2 | — | 15.640008 / 34.448027 / 154.963198 / 411.899275 / 824.110991 | 73032 / 77252 / 110482 / 229082 | 2631.787 | 2.9118 | 0.699 |
| 100373-3-fresh | harvest-only | 73012.2 | 1665 | 15.640008 / 34.448027 / 154.963198 / 451.598728 / 983.333584 | 73032 / 77252 / 110482 / 229082 | 2429.925 | 2.9455 | 0.699 |
| 100381-10-fresh | control | 123108.2 | — | 0.497216 / 4.013733 / 18.210824 / 39.368631 / 67.415684 | 123122 / 135872 / 221002 / — | 165.765 | 1.3504 | 0.466 |
| 100381-10-fresh | harvest-only | 123108.2 | 2053 | 0.497216 / 4.013733 / 18.210824 / 39.368631 / 70.331085 | 123122 / 135872 / 221002 / — | 775.362 | 1.3630 | 0.466 |

## Historical exact gate
Every prior 72h native raw artifact authenticated by ID and SHA, actual 1513 checkpoint rows, ledger/events/state/workers/logs/receipts/milestones matched completely, not a save resume. New seeds have no historical comparison.
- 100351-3-fresh control: artifact 18204670370, SHA256 `2a4729c52bee81d624e233d4e91ebdc764a61cc1a4bd661bc573e98ca028f48b`, 1513 exact rows, 72h actual paid 6492865061235.513.
- 100351-3-fresh harvest-only: artifact 18203867215, SHA256 `ace3edb90a56333a242b153944e37e1a623c573c5ac9c8f3bb3d62d989ee33f4`, 1513 exact rows, 72h actual paid 8444119067363.075.
- 100357-5-fresh control: artifact 18203694709, SHA256 `5f6d4c824ce5a30afbc60bdfe264b676aebcb219e93b8438374709b28dcd7607`, 1513 exact rows, 72h actual paid 6393942769855.455.
- 100357-5-fresh harvest-only: artifact 18204277502, SHA256 `b9afa899e67fee5b3d1d0428bcf23df74e9c4de82d02376ad02054fce8b67c26`, 1513 exact rows, 72h actual paid 8263218249338.914.
- 100361-9-fresh control: artifact 18203988227, SHA256 `681d1eb5bf7aeb2a5b703e1011c5d58cd691c1ba8fe157797ccc3777fa3d2afb`, 1513 exact rows, 72h actual paid 529476967.88809204.
- 100361-9-fresh harvest-only: artifact 18203871762, SHA256 `5e36f5038ca1e0da2179f1c7b65826a825ae264ca5b0f99cc91fe473f250e7a5`, 1513 exact rows, 72h actual paid 529476967.88809204.
- 100367-10-fresh control: artifact 18202958786, SHA256 `ae0ba059e92d7b1c9526f9197bd8af60604dbd0c4b7cae0afa4d5c98beafddef`, 1513 exact rows, 72h actual paid 76607112276.2711.
- 100367-10-fresh harvest-only: artifact 18203837113, SHA256 `7db66d4d42e950469f9931902403f82c935f35bcbd2f611d28b66fca7605e7e0`, 1513 exact rows, 72h actual paid 87424873112.22931.
- 100369-9-fresh control: artifact 18204740476, SHA256 `0e07260f7f21ae7a86a38b7f2374f4e12022d602e69ad20b7e029211c0c3519d`, 1513 exact rows, 72h actual paid 2440523109.6754456.
- 100369-9-fresh harvest-only: artifact 18202773975, SHA256 `757c29538ea2f0252a9431b4f2eac19f380732ddff3d687fa85bfec6dba69318`, 1513 exact rows, 72h actual paid 2867898716.860901.

## Results
Harvest-only 6/6 exercised wins 120h actual native personal dividends, one exact unexercised (2521 full matching native rows). Improvements: BN3 100351 +32.566%, BN5 100357 +31.559%, BN10 100367 +27.081%, BN9 100369 +30.537%, BN3 new100373 +19.321%, BN10 new100381 +4.324%; unexercised exact. First/1B/10B/100B cash milestones unchanged or earlier wherever reached, no deterioration in sampled reserve fraction. Absolute baseline cash payout variation large across profiles; do not aggregate a huge seed as sole evidence. Sustained net 5/6 exercised wins; BN5 seed100357 224.436→199.815B/s (-10.97%) despite +31.56% personal paid at120h and end funds50.479T→91.769T. This is measured tradeoff, no claim of later infinity. Corporate terminal funds often vary substantially (e.g. BN10 s100367 48.774T→6.881T with net130.553→145.198B/s), no claim of universally rising corporate wealth. Prior 72h net reductions did not cancel actual shareholder gains through 120h on these seven trajectories. Direct in-game Steam and actual whole BitNode completion not established.

## Narrow package review
On exact already delivered5b634b4, narrow release-review pin 7ec166c5c83ee8ddbf01c032688679efcd670b3a. Only managed corp/corp-autopilot.js blob bd5ae4d518093b8466375e63b0068b715098c652 SHA256 bb4b37282e420ee4155ea810a7bdee9b48d52852b3ea7cfe60c1b2883be16556 and one manifest key (134 entries, manifest SHA256 7538979dff7a9322e8c7867e33d03ae9f984aca0c0aac127da79d9460ee67311). Exact candidate extraction: no benchmark temp flag, no retain/combined behavior, default cash-rich premium above original snapshot rate only if fresh native guard, original tax unlock ROI and no forced withholding, original income-mode excluded. Direct manager flag --legacy-dividends opts out (not silently added to autopilot config; existing AP launch remains unchanged). Existing reviewed NMI and adaptive/working-capital code intact, pending infiltration separate.
Package remains review-only until native prior suite/actual installer and exact exercised/unexercised replay plus optout/native validation pass. No stable/main, no game save modification. Final corporation-only stage after package verification: further strategy requires decision on whole-node opportunity cost or other priorities. 
