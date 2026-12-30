# Native public dividend strategy screen — terminal evidence and narrow holdout
Run [52659500986](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52659500986), actual compare job162965764819 all 15 native arms/strict comparison green. Exact latest merged control 5b634b4b02e572b265d7f9384b5605deb64432f3 vs isolated b8da62938ee03b289a06834f56ab7c7847398f40, existing public reserve on all. All actual native private funding/IPO identical, no native/console errors, native rate verification/ownership. Values dollars in billions (not company valuation), native time seconds, common horizon72h. Working/cash-rich counts are logged rate-change receipts, not market cycles or tax unlocks.

| trial | strategy | IPO sec | working/harvest receipts | personal paid B 36/48/72h | end corp cash B | sustained net B/s | sampled time below reserve % |
|---|---|---:|---:|---|---:|---:|---:|
| 100189-3-fresh | control | 75552.2 | 0/0 | 8.572747 / 2928.549737 / 50129.285066 | 57581.948 | 638.0145 | 0.882 |
| 100189-3-fresh | retain | 75552.2 | 101/0 | 0.065490 / 3000.393620 / 51929.044966 | 84584.337 | 824.6116 | 1.367 |
| 100189-3-fresh | harvest | 75552.2 | 100/196 | 0.065490 / 3896.751751 / 57937.618176 | 133282.833 | 837.7663 | 1.367 |
| 100207-5-fresh | control | 101236.2 | 0/0 | 53.930596 / 574.508054 / 80119.607704 | 55329.739 | 658.5075 | 0.228 |
| 100207-5-fresh | retain | 101236.2 | 644/0 | 32.696021 / 498.218714 / 79515.404758 | 55669.456 | 658.9712 | 0.228 |
| 100207-5-fresh | harvest | 101236.2 | 648/229 | 32.696021 / 530.009949 / 84604.918450 | 76040.927 | 647.3160 | 0.228 |
| 100237-9-fresh | control | 91142.2 | 0/0 | 0.071062 / 0.151593 / 12.856537 | 6869.776 | 169.6550 | 3.114 |
| 100237-9-fresh | retain | 91142.2 | 148/0 | 0.000114 / 0.004860 / 11.864746 | 2011.974 | 141.6720 | 3.019 |
| 100237-9-fresh | harvest | 91142.2 | 151/296 | 0.000114 / 0.004860 / 14.656394 | 6566.129 | 136.7170 | 3.019 |
| 100169-10-fresh | control | 161463.2 | 0/0 | 0.000000 / 0.619832 / 245.192439 | 2362.173 | 65.4665 | 1.466 |
| 100169-10-fresh | retain | 161463.2 | 352/0 | 0.000000 / 0.023914 / 248.928843 | 10716.649 | 76.2584 | 2.788 |
| 100169-10-fresh | harvest | 161463.2 | 353/301 | 0.000000 / 0.023914 / 308.514486 | 3210.223 | 76.2915 | 2.788 |
| 100333-10-fresh | control | 157806.2 | 0/0 | 0.000000 / 2.162195 / 343.923747 | 3829.749 | 77.1782 | 0.178 |
| 100333-10-fresh | retain | 157806.2 | 495/0 | 0.000000 / 0.858590 / 341.145408 | 7385.765 | 97.6974 | 0.178 |
| 100333-10-fresh | harvest | 157806.2 | 494/348 | 0.000000 / 0.858590 / 425.369757 | 9665.940 | 96.6814 | 0.178 |

## Interpretation
Harvest with retention wins 5/5 final shared-clock dividends, clear improvements +5.60% to +25.82%. It also sacrifices early cash severely: BN3 paid8.573B vs0.065B at36h; BN9 .071B vs nearly0 at36h and .152B vs .005B at48h. BN10 s100169 paid .620B vs .024B at48h. Retention alone mixed (2/5 final wins), does not reliably improve time fraction under actual operating reserve (some outcomes worse), and removes funds when valuable for aug purchases. The stricter retention buffer includes 300×expenses; receipts document zero rate at funds~285B even during high-margin 118B/s corp profit, because recorded expense spike raises floor to293B. This makes withholding poorly aligned with sustained actual liquidity and marginal benefit. Do not select combined simply on one 72h terminal metric. Native shareholder ownership and no issued shares unchanged; mean public sampled rates show long zero stretches. BNP3 control 3 zero-rate rows, retain419, combined417. BN9 0 vs555/554. Native personal dividends are not the corporate debit and no claim that corporate balance alone pays aug purchases.

Crucial mechanism: the cash-rich rates actually reached native .35 (soft BN9 .175), versus .25/.125, all expected guard receipts. BN3 and BN5 eventually actually reached baseline .5 automatic income mode; premium did not raise that. At 72h native sustained net changed by +31.31% (BN3), -1.70% (BN5), -19.41% (BN9), +16.53% (BN10 s100169), +25.27% (BN10 s100333). Broad verdict no rollout, isolate active cash-rich boost against true control.

## Predeclared fresh holdout
Candidate 63e563f36da3915213df8a043c529fbc3c42c165, blob1772a853670e9145c056410038c1859711b0a2f7, branch bb-public-harvest-only-pilot. Preserve exact baseline snapshot cadence and original tax unlock ROI for harvest-only, no early live-snapshot substitution or retention. Only raise same original positive baseline rate if real fresh live cash-rich condition is met, native ownership issuedShares=0, policy soft scaling retained, explicit income mode unchanged. No rate reduction or spend/target changes. Existing harvest combined retained unchanged as comparator. 
Fresh predeclared profiles BN3 seed100351 balanced, BN5 100357 reinvest, BN9 100361/100369 flow-drive, BN10 100367 balanced; three arms each control/harvest-only/combined, fixed common72h, actual 36/48/72h payout and first meaningful cash if covered by real ledger. Reserve and setup on all, same pinned engine, no gifts. Verify exact private state/IPO/ownership, harvest-only exact pre-first actual higher rate full rows, no withholding, genuine actual readback and native ledger, cash-rich receipt eligibility. Report censored/unexercised honest. Preserve healthy trajectories: final dividends, first/early cash, retained corporate operating liquidity, sustained profit, native product output/rating, reserve fractions; no universal rollout until independent robust native proof. This remains corporation-only rather than node-level speed evidence.
