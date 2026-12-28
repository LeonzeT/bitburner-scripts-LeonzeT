# Post-R2 research investment and TA.II earmark (experimental)

Opt-in R3 stage flags:
- `--r3-insight-budget-pct 3` allocates at most 3% of actual post-R2
  starting funds to native Project Insight purchases (max level 30). Default
  zero. The budget is anchored to the existing persistent post-R2 capital
  plan, each purchase debit is recorded before spending, and existing
  protected capital/bootstrap reserve and native purchase cost govern
  every level. No new API dependency.
- `--r3-focus-ta2` temporarily earmarks Tobacco research points for the
  Hi-Tech R&D Laboratory, Market-TA.I, Market-TA.II queue. No unrelated
  Tobacco research purchases until TA.II is unlocked. Other divisions
  keep their existing policy, and the normal queue resumes after TA.II.
  Default false.
- Combine experimentally with existing `--r3-adaptive-ta2`; do not
  mandate TA.II or lower any acceptance threshold. Tests used
  `--r3-capital-reserve-pct 35 --r3-min-offer 11115908300000`,
  R2 minimum $7.5T, 20% retained equity and the exact packaged public
  `--late-scale --early-scale --capital-surge-mode 7` manager.
  Native harness explicitly supplies mode7 to public stage; live auto
  propagation remains separate. No main/deployment changes.

## Main matched native engine test
Official BitBurner v3.0.2, deterministic native game-state checkpoints,
1TB home, equal R2 input/seed, $1T/q/Q cumulative *player* corporation
income, game-hours since fresh corporation start. All five paths use
the same completed R2 fixture; R2 accepted $7.50741992T at 22.083889h.

| R3 policy | TA.II h | R3 offer T | IPO h | $1T h | $1q h | $1Q h | Public loss cycles |
|---|---:|---:|---:|---:|---:|---:|---:|
| Ordinary adaptive |34.3533|11.1894|34.3561|36.8978|38.0950|40.8089|0|
| Insight 1% |31.0367|82.4249|31.3700|32.8533|33.9561|36.3478|0|
| Insight 3% |29.2033|77.4489|29.5339|30.9783|32.0283|33.9617|0|
| TA2 focus, no Insight |30.0617|66.9977|30.3144|32.5783|34.1311|36.9117|0|
| TA2 focus + Insight 3% |26.6867|33.8107|27.4589|29.6089|30.8367|32.6144|1|

1% spent $73.368B (9 purchased levels, existing 3 → 12). 3% spent $208.251B
(18 levels, 3 → 21, below $226.702B cap). Protected reserve ~$2.645T.
The early capital allocation paid off in faster research, R3 readiness,
and player cash. One positive native adaptive hold proven at 1%: h30.6839,
ordinary quote $11.419T, research ETA1457s, budget4739s, then TA.II at
h31.0367 and $82.425T acceptance h31.3617. With focus+3%, earlier IPO
outweighed smaller R3 funding. One brief loss cycle at public stage in
this path, minimum public funds remained >$2.371T, no route failures.

## Holdouts: focus + 3% Insight
These R3 state fixtures reproduce archived ordinary seed 0/42 economic
starting points; historical exact packaged mode7 baseline was previously
reproduced. Native treatment runs use same preserved states/seeds.

| Seed | Ordinary IPO h | New IPO h | New R3 T | Ordinary $1Q h | New $1Q h | New loss cycles |
|---|---:|---:|---:|---:|---:|---:|
| 0 |37.6922|30.3867|57.3621|44.0783|35.5783|0|
| 42 |36.5033|29.0311|69.4865|43.0172|34.1700|0|

All three focus+3% cases retain 20% shares, all 18 routes, end maximum
warehouse use ≤80.82%, and accept R3 above existing $11.1159083T floor.
Average $1Q 42.635h → 34.121h (−8.514h, ~20.0%); two of three public
runs zero loss cycles. This is strong simulated improvement, not a
universal guarantee or live-validated policy. Insight3-only is an
alternative with zero losses in the main test but no holdout validation yet.

## Pre-R2 screens (not included in this branch)
All matched from archived fast480 R2 start, with fixed $7.5T acceptance
floor:
| R2 variant | R2 h | R2 offer T | R2 unspent Tobacco RP | Research | $1Q h with ordinary R3 (where tested) |
|---|---:|---:|---:|---|---:|
| Existing |22.0839|7.5074|26221|none|40.8089|
| Early Lab→TA1→TA2 purchase priority |25.1117|7.5321|10520|Lab, TA1|42.7200|
| Priority + 35% satellite R&D |26.5261|7.5855|12020|Lab, TA1|43.1483|
| 1.25x HQ target + 1.5x product budget/cap |25.2228|7.5711|32765|none|not tested|
| Combined R2 knobs |26.4061|7.5091|11407|Lab, TA1|not tested|

Pre-R2 early spending on TA.I depleted RP and reduced initial product
quality (native scientific factor depends on unspent research). Product/HQ
and combined variants had higher product ratings but cost extra R2 time;
no $1Q assertion because downstream not tested. Do not ship these knobs as
a default optimization. The post-R2 investment/earmark is better-supported.

## Limits
Exact simulator API/economics only; no browser/live autopilot verification
and no cross-BN proof. No automatic launch or game/main branch changes.
