# Capital surge: matched IPO checkpoints (experimental)

This branch builds on the investment-target pilot and early-scale public
manager. Enable with `--late-scale --early-scale --capital-surge-mode 7`.
The flag is off by default; the ordinary manager and existing gates are
unchanged when disabled. No automatic launch or real-game deployment.

The goal is to turn the large TA.II-before-R3 investment into profitable
post-IPO scaling. All strategies were tested in the actual Bitburner v3.0.2
native corporation engine, starting from identical serialized IPO states and
seed per paired row, through $1Q cumulative player corporation income.

## Variants

- 1: 3% product design+marketing budget vs 1%.
- 2: earlier healthy scaling gate, 5% discretionary per-purchase cap vs 2%,
  1.5x Tobacco growth targets, same product budget.
- 3: combination of 1 and 2.
- 4: 5% product budget, 10% discretionary cap, 2x otherwise allowed
  Tobacco growth targets. Existing estimated payback, cash reserves and
  route/warehouse safeguards retained.
- 5/6: mode 4 plus up to 3/6 purchases per manager iteration, with bounded
  4%/8% spendable cash burst (re-evaluated after each purchase). Faster but
  occasional loss cycles; not the recommended profile.
- 7: mode 4 plus one extra purchase for upgrades or ads only; bounded 2%
  burst and live recomputation. No extra same-iteration office or warehouse
  purchase. Profit margin >=35%, TA2 completed-cycle observation, at least
  $1T operating cash and $100M/s revenue required to activate surge. No
  reduction of reserve floor or extra dividend dilution.

## $94.305T R3 path screen

At IPO funds $97.04T, 20% ownership, same native seed/checkpoint.
| Public strategy | $1Q game-hours from fresh | Loss market cycles |
|---|---:|---:|
| Existing early-scale |43.139|0|
| Mode 1 |42.784|0|
| Mode 2 |42.703|0|
| Mode 3 |42.792|0|
| Mode 4 |42.673|0|
| Mode 5 |40.098|0|
| Mode 6 |39.984|6|
| Mode 7 |40.364|0|

## Matched validation of mode 7
| Native IPO state | IPO funds (T) | Existing $1Q h | Mode 7 $1Q h | Existing post-IPO h | Mode 7 post-IPO h |
|---|---:|---:|---:|---:|---:|
| Fast480, TA2 gate |97.04|43.139|40.364|8.464|5.689|
| Adaptive seed 0, TA2 gate |63.74|49.392|46.223|8.617|5.447|
| Adaptive seed 1, TA2 gate |66.10|51.362|47.487|8.994|5.119|
| Adaptive seed 42, TA2 gate |89.87|48.567|45.812|8.122|5.367|
| Adaptive seed 0, ordinary R3 |15.33|46.026|44.078|8.333|6.386|
| Adaptive seed 1, ordinary R3 |66.56|51.234|47.739|8.917|5.422|
| Adaptive seed 42, ordinary R3 |14.27|45.223|43.017|8.719|6.514|

All seven mode 7 runs reached all milestones with 0 public loss cycles,
18/18 supply routes ready, unchanged 20% ownership, endpoint maximum
warehouse utilization 78.1–81.8%. Mode 5 was faster in many cases
but did not hold the zero-loss result on holdouts. Mode 7 is the preferred
*tested experimental* policy; it still needs combined live-autopilot validation.

Do not force R3 TA.II merely because larger funding is attractive: in
adaptive seed 0 and 42, the wait to acquire TA.II exceeded the downstream
time saved even with mode 7. Seed 1 already had TA2 without a gate.
For future optimization, estimate research ETA, capital per share and
marginal time saved before accepting. Keep all existing acceptance floors.
Additional product divisions require recipe-specific supply routing,
research, staffing, a controlled matched A/B and longer-run milestones;
do not expand blindly based on capital alone.
