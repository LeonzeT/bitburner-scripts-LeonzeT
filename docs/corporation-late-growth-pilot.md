# Experimental late-scaling strategy and native player-wealth benchmarks

## Objectives and provenance

Do not lower investment goals. The target metric is the time the player's
native corporation-derived money ledger first reaches $1T (10^12), $1q
(10^15), and $1Q (10^18), not corporate funds alone.

Official unmodified Bitburner v3.0.2 engine: commit
`5b36fe243bf74d3b667a9224f3a8579e61b24f28`.
Script baselines: `corp-engine-harness` `493ce29c`,
`corp-fresh-run-pilot` `c7f124536`, `corp-public-cycle-pilot`
`1dda1658`. The shared fresh-derived R3 start uses actual BN3 R1 and
R2 stage scripts, fixed source-file profile and 1TB home, native R1
$435.837B/R2 $7.506639T offers, with 92,591 elapsed native corporation
states (51.44 hours game time). Native source and exact scripts
are used; scheduling, clock, UI and launcher boundaries are adapted
in the isolated runner. No player save is modified and no separate
autopilot systems are simulated.

## First trillion: six strategy comparison

| Private / public | Hours from fresh, game time | Post-IPO hours |
|---|---:|---:|
| Original / original | 96.301 | 39.075 |
| Protected R3 / original | 108.023 | 50.600 |
| Protected R3 / cycle-safe auto-hybrid | 93.526 | 36.103 |
| Protected R3 / cycle-safe income | 85.092 | 27.669 |
| Original / cycle-safe auto-hybrid | 81.126 | 23.900 |
| Original / cycle-safe income | 74.339 | 17.114 |

The first seed's fastest strategy is 22.8% ahead of original/original.
Despite R3 funding $8.514T vs $15.374T, the original private variant's
IPO has higher Tobacco product ratings (21.2–23.8K vs 13.5–15.4K).
The public/cycle-safe strategy prioritizes SalesBots and AdVerts with
measured ROI, avoids needless material stock jams and excessive upkeep.
All strategies retain 300M/1.5B shares (20%).

## First quadrillion: growth vs payout

Native continuations from the respective verified $1T states (strategy
script restarts at the checkpoint; this is explicitly a segmented test).
Original private + cycle-safe auto-hybrid reaches $1q at 136.923h
from fresh; original private + cycle-safe forced income at 169.178h;
protected private + cycle-safe forced income at 203.128h. The original
manager is substantially behind at matched time. First $1T ranking
does not predict the first $1q. The auto-hybrid trajectory can afford
Government Partnership and Shady Accounting sooner; both remove the
BN3 dividend tribute (native tribute modifier ~0).

## Late scaling prototype

The cycle-safe public script's mandatory floors are intact, but above
those levels it only permits SalesBots when a measured incremental TA.II
price gain justifies the upgrade. Non-sales factory and staff upgrades
therefore remain essentially frozen despite increasing available capital;
office size likewise has finite revenue-tier targets.

This optional strategy retains existing mandatory floors, supply
routing, protected reserve and bounded purchase budget. Only when
public, profitable, at $1T/s+ revenue and both tribute-reducing unlocks
are owned:
- Enable conservative marginal gain estimates for Smart Factories and
  the four employee-stat upgrades beyond their floors. Each purchase
  still passes the existing 2%-of-spendable and 4-hour-payback test.
- Scale Tobacco HQ and support staffing targets gradually with revenue
  (HQ higher). Agriculture support grows conservatively; Chemical remains
  a bounded support division.
- Keep storage/research outside the new discretionary rule; maintain
  existing supply/warehouse protections.
- `--late-scale` enables this experiment. `--growth-mode` is a separate
  optional override that prevents automatic income transition. The
  normal auto-hybrid payout is preferable in the tested late stage.

The strategy is opt-in and experimental; no production router or user
game is changed. Test the same native q-start state with actual scripts
and controlled future RNG. Source-derived state SHA256 (uncompressed):
`60e76d31a47cfe85b5d596b4005e39a05ad2254c40b172902761c51a3439b324`.
It is a private derived test state and must never be imported as a game
save.

| Market seed offset | Late scale + growth-only, q→Q game h | Late scale + auto-hybrid, q→Q game h |
|---|---:|---:|
| 0 | 3.892 | 3.533 |
| 1 | 4.239 | 3.558 |
| 42 | 4.633 | 4.367 |

Each hit the native $1Q player income milestone. The same unchanged
cycle-safe public manager, exactly 7005 states after the common $1q
checkpoint, had only $2.378q player income (vs $1.004Q for late-scale
growth-only). Late-scale growth-only seed 0: Smart Factories 18→207,
employee upgrades 5→186–187, Tobacco HQ 165→327 employees, support
office sizes 309–372, completed product ratings ~180K→4.1–4.7M,
operating profit ~$1.019T/s→$11.896q/s. No new share dilution. All six
late-scale runs had no loss cycles and no failed route samples, all
18 routes ready, no observed Tobacco underselling; sampled warehouse
utilization stayed below 82%. Temporary effective rating dips exist
during early product/production cycles, but final product effective
ratings and sales approximately equal their base rating/output (see
individual native diagnostic evidence). Current native public RAM
707.25GB, unchanged by the new policy. Six existing offline
corporation test suites also pass.

## Next iterative development

1. Verify a single uninterrupted public run from the fresh-derived
   original IPO through $1Q with late scale automatically gated;
   repeat across independent market seeds, not merely late seed offsets.
2. Reduce the ~51h fresh R2 waiting cost while maintaining $7.5T target.
   Compare earlier revenue reinvestment, forced-spike cash gate, actual
   debt excursion, research and upgrade allocation on matched native
   R1→R2 starts. Test R1 seed/liquidity strategy independently too.
3. Improve R3 reserve/product development together. Measure native
   effective product rating, quality, demand, elapsed time, funds,
   and total time-to-wealth, not only investment cash raised.
4. Screen earlier late-scale activation and tax-unlock timing with the
   same actual engine and held-out seeds. Check cash/warehouse/route
   and RAM safety before choosing default routing.
5. Expand beyond the three current industries only with a general,
   quality-aware supply-chain design; test marginal returns against
   concentrated Tobacco scale. Do not assume adding divisions is faster.
6. Keep native UI/autopilot validation separate from isolated engine
   evidence. Compare full fresh paths with BN-specific multipliers,
   and do not conflate corporation proceeds with other automation income.

## Integrated validation (one uninterrupted public run)

Original private IPO from the verified fresh-derived path, late scaling
enabled in auto-hybrid mode throughout the public stage (no intermediate
script restart at either player-income threshold):

| Player income | Game hours from fresh |
|---|---:|
| $1T | 81.1256 |
| $1q | 134.8144 |
| $1Q | 137.5089 |

Actual complete 144,510 public native states. 28,902 route samples,
zero failed samples, no Tobacco undersell observations, zero loss
market cycles, max sampled warehouse use 80.998%, RAM 707.25GB.
The original cycle-safe public policy reached $1Q at 311.184h in
the previously described segmented control, and forced income at
322.837h, so the new integrated trajectory is approximately 55.8%
faster than that segmented auto-hybrid comparator. A same-q-start
matched 7005-state controlled run and three future-seed comparisons
establish the direction independently of strategy-resume overhead.
The original/original public strategy was still below $1q at the
235.189h horizon (native player income $125.943T).

Uninterrupted public-stage holdout market seeds from the identical
original IPO state also completed all milestones:

| Future RNG offset | $1T game h | $1q game h | $1Q game h |
|---|---:|---:|---:|
| 0 | 81.126 | 134.814 | 137.509 |
| 1 | 82.395 | 152.887 | 155.803 |
| 42 | 83.134 | 171.862 | 177.651 |

All three had zero failed route samples and no observed product
underselling; max sampled warehouse utilization 81.24%, one loss
cycle in total. These are independent future market sequences
from the same native IPO, not independent fresh-R1/R2 seeds.
The original/original private/public R2 and IPO path remains the
reference for stage-specific comparisons; no claim that the 137.5h
path is globally optimal.
