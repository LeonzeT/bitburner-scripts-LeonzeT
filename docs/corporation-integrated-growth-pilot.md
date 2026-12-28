# Integrated corporation growth pilot (experimental)

This combines the cross-BitNode route/phase fixes, optional cash-backed low-valuation promotion, verified Project Insight + TA.II focus pilot, the calibrated founding-opportunity forecast, and optional Q-focused dividend timing. It does not enable the experimental growth policy by default. No main or live-game changes.

Sources tested separately:
- Route/promotion branch 93a7d230bf02bec0b0c8a789a27dc2977cd7cf82.
- R3 Insight/focus c2e64290f52ee2a556b79693bffc3b13ceede778: across three matched starts Q avg42.635→34.121 hours; one transient loss cycle, otherwise all routes/reserves/ownership intact.
- Funding forecast c0d88d1b36f213df1d4141c201c0c017b9d946fc: native measured phases and distribution curves; four matched Q-focused timing wins, first $1T delayed. Cross-BN estimates remain conservative scenario forecasts, not guaranteed payoff.
- Exact public helper aliases from the verified 40.3644h replay.

## Opt-in launcher

Manual setup: `run corp/corp-setup.js --corp-growth-pilot` (on BN3 seed or a self-funded available corporation), or top-level `run autopilot.js --corp-growth-pilot`. For a long-term player-wealth objective add `--corp-q-focused`; this may delay the first income milestone. For low-valuation trials only, add `--corp-low-valuation-pilot`. Autopilot still requires its normal cash, RAM, funding forecast and priority admission; `--corp-mode self` is the existing manual override for choosing self-funding, not the default.

The pure profile adds valuation-scaled R1 min/preferred, R2/R3 additional floors, R3 reserve35, Insight budget3%, TA2 focus/adaptive, and public late+early+surge7; explicit individual flags take precedence. The low-valuation opt-in activates actual net R1 reserve and one-way R2 cash promotion only when valuation<.75 and division capacity >=15. Q focus adds payout timing1. No acceptance floor reduced for BN3. Public handoff filters private flags and preserves valid explicit public settings, both at first IPO and when restoring a public corp. The native test starts at actual corp-setup entrypoint, not the entire top-level hacking/stock/casino runtime.

The recovery package and forecast still need integrated live browser validation, particularly repeated reload under bonus time, background RAM pressure, and startup acquisition funding. Baseline modes remain unchanged unless the user passes the opt-in switches.


## Initial composed native screen (seed 0, actual setup entry and public handoff)

| BN | Baseline R2 T | Combined R2 T | Baseline IPO h | Combined IPO h | Baseline Q h | Combined Q h |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 7.524 | 7.569 |37.734|42.634|43.953|47.084|
| 3 |7.524|7.569|37.734|42.634|44.114|47.181|
| 5 |5.652|5.652|42.923|35.798|49.537|41.089|

All three composed runs completed through $1Q, zero public loss cycles, all 18 routes ready, ownership unchanged (30% self-funded, 20% BN3 seed). Actual public handoff contained mode7 and payout timing1, with private args filtered. BN5 private R2 matched the original to the state and R3 rose from $8.445T to $39.159T. BN1/3 R2 timing was slower (state68146 instead of47236), while their combined R3 offer was $125.129T rather than $12.136T. This is **not** evidence of a universal overall speed improvement. A diagnostic from exactly the same archived R2 economic state reproduces the R2 divergence, so don't enable the integrated speed policy by default before isolating or correcting it.

### Corrected integration: split ordinary and low-valuation R2 workers

The initial monolithic wait worker composed correctly but reproduced a slower high-valuation R2 trajectory from the exact same archived economic state/seed. Replacing only the modified R2 wait worker restored the original R2 sample; replacing all newer funding economics did not. We therefore retain the exact native-tested pre-promotion wait worker for ordinary profiles and place optional low-valuation promotion in a dedicated worker. The launcher selects it only when explicitly requested, with eligible division capacity. The lifecycle guard and top-level active-stage list include this worker; a single R2 worker runs at a time. This is a deliberately auditable compatibility split, not a claim the root numerical discrepancy is fully understood.

| BN | Baseline IPO h | Corrected integrated IPO h | Baseline Q h | Corrected integrated Q h |
|---|---:|---:|---:|---:|
|1|37.734|30.378|43.953|35.237|
|9 (prior promotion)|49.478|41.239|68.603|56.103|

BN1 R2 acceptance matches baseline precisely at $7.52421642T/state47236; R3 $73.93925735T. T/q/Q32.798/32.987/35.237h, no losses, 18 routes, 30% retained. BN9 again preserves the same R2 funding ($3.78210924T) and reaches R3 $13.958034525T/IPO41.239h. T/q/Q47.381/48.128/56.103h, eight public loss cycles and max endpoint warehouse91.03%; all routes and 30% retained equity. Lower-valuation surge therefore remains experimental pending healthier settings/holdouts. BN5 monolithic integrated run already preserved the earlier R2 trajectory, reached Q41.089h, but the exact split source was not yet retested in BN5.

BN3 corrected split native full setup entry also passed. Same R1/R2/R3 as split BN1, IPO30.378h, T/q/Q32.798/33.045/35.384h (baseline Q44.114h). Zero losses, 18/18 routes, 20% ownership. This validates both exact ordinary R2 preservation and actual R3→public flag forwarding on the seeded path. A BN9 same-IPO mode4, instead of mode7, reached Q58.526h with nine loss cycles and endpoint warehouse85.97%; it did not solve the low-valuation health problem, so mode7 is retained as explicit experiment, not a general default. The optional combined launch is best supported for BN1/BN3 with high-budget private funding. BN5 completed earlier monolithic combination; lower multipliers need more health/variation tests. No plan to release to main based on these trials alone.
