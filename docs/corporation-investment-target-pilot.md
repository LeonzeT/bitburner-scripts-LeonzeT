# Investment targets and research timing (experimental, BN3)

Official Bitburner 3.0.2 native corporation engine, fresh BN3 profile,
1 TB home RAM, deterministic seed offsets, actual Netscript stage workers.
Milestone time is simulated game time from corporation creation to net
player corporation income; not wall-clock runtime. No changes to main or live game.
All comparison paths retain 20% after R3 (same shares sold).

## Options

- R1: `--round1-min-offer 435000000000 --round1-preferred-offer 480000000000 --round1-adaptive --round1-cash-recovery`
  keeps the minimum and accepts a near-peak plateau after readiness checks.
  Prefer this over a hard $480B target, which stalled on one of three seeds.
  The separately tested strict-target recovery and exact-freeze switches are
  not default recommendations. `--round1-high-growth` is an unsuccessful
  experimental configuration; do not enable it in ordinary runs.
- R2: `--round2-min-offer 7500000000000` is an explicit *additional* floor.
  $10T and $15T alternatives retain the underlying policy minimum and economic
  gates. On these trajectories, higher offers did not improve time to $1Q.
- R3: `--r3-require-ta2` requires Market-TA.II before accepting investment.
  Test with `--r3-capital-reserve-pct 35 --r3-min-offer 11115908300000`.
  This never lowers the existing investment goals. This is an optional stage
  flag, not yet propagated into ordinary autopilot configuration.
- Default behavior with all new switches disabled is retained.

## Target sweep (single fresh seed initial screen)
| R1 accepted (B) | R2 accepted (T) | R3 accepted (T) | IPO h | $1Q h |
|---:|---:|---:|---:|---:|
|435.837|10.024|11.372|49.712|57.431|
|435.837|15.089|72.091|57.656|66.117|
|450.419|7.568|11.152|38.192|46.401|
|475.143|7.546|11.152|37.426|45.812|
|480.038|7.516|11.161|34.389|43.103|
|480.038|8.591|11.224|36.531|45.167|
|480.038|10.007|12.280|38.195|46.620|
|601.256|7.508|11.135|36.706|45.298|
|714.336|7.532|68.169|42.056|50.176|

Pure $600B/$800B target increases stalled at $460.921B/$763.668B
within the tested horizon. Cash-only warehouse boost restoration permitted
$601.256B after 4.86h. Exact freeze with cash recovery got $714.336B
after 4.90h. Fixed $475–480B failed on seed offset 1 but adaptive
stretch succeeded on all three tested offsets. No acceptance below the
explicit minimum.

## Paired adaptive R1 vs explicit $435B fixed minimum
| Seed | Fixed R1 (B) | Adaptive R1 (B) | Fixed $1Q h | Adaptive $1Q h |
|---:|---:|---:|---:|---:|
|0|435.837|470.358|53.159|46.026|
|1|435.466|466.874|50.406|51.234|
|42|435.300|480.320|49.412|45.223|

Same downstream R2 floor and R3/public policy. Average 51.0h vs 47.5h.
Six passed, no public loss cycles, fully routed 18/18. Two of three paired
wins; not a guarantee of faster time under every seed. Different trajectories
consume RNG differently; seed offsets and checkpoints are recorded.

## Research timing
From the exact fast $480B R1 / $7.516T R2 state, requiring TA.II
before R3 raised accepted offer from $11.161T to $94.305T (8.45x), IPO
34.389h to 34.676h, $1Q 43.103h to 43.139h, no loss cycles.
Reference R2 checkpoint: $11.215T to $85.462T; $1Q 47.620h to 47.406h.
Additional adaptive fresh paths gave $60.951T, $63.398T and $87.101T;
two required another 3–4h to IPO, one was already close to TA.II.

Requiring TA.II *before R2* (separate prototype) did achieve $9.848T
and $11.886T offers, but was slower ($1Q 65.048h and 57.812h),
and had 7 and 12 public loss cycles. It is not included in the
recommended candidate; save experimental logs and source separately.

The high-capital variant and aggressive public reinvestment remain
experimental; benchmark against same state and seed. No live deployment.

### R3 gate holdouts, matched with the adaptive R1 path

| Seed | Without TA2 gate R3 (T) | Gate R3 (T) | Without gate $1Q h | Gate $1Q h |
|---:|---:|---:|---:|---:|
|0|11.909|60.951|46.026|49.392|
|1|63.808|63.398|51.234|51.362|
|42|11.136|87.101|45.223|48.567|

All completed with no post-IPO loss cycles and all 18 routes. Seed 1 already
had TA2 in the ungated run. The high-capital gate is a real option rather
than a universally faster policy: test deployment of the extra capital
before selecting a default.
