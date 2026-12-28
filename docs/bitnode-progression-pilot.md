# BitNode progression pilot — Dec 28
Experimental branch only; no main merge or live save changes. Base is the earlier gang startup-growth pilot, source engine Bitburner v3.0.2. Outcomes distinguish controlled post-eligibility gang tests, cold 32 GB starts, and mixed native worker workloads.

## Hacking-gang ascension
The earlier combat-oriented ascension policy required charisma progression even for hacking gangs and frequently blocked ascensions on a 99% predicted wanted gate. The candidate evaluates hacking as the primary ascendable stat and extends the 0.75% recovery buffer and 2% predicted post-ascension allowance to hacking gangs before a full roster. Existing respect/recruitment safeguards remain. Combat-specific logic is unchanged. Hacking gangs still need a different territory policy, and this does not establish their superiority to combat gangs.

Matched 12-game-hour post-eligibility tests (no starting-money gifts, no equipment or stat gifts):

| BN | Seed | Prior net cash | Candidate net cash | Prior members / ascensions | Candidate members / ascensions | Candidate faction rep / deaths |
|---|---:|---:|---:|---:|---:|---:|
| 2 | 12345678 | $259.645M | $32.627B | 9 / 0 | 12 / 709 | 621,498 / 0 |
| 2 | 98765432 | $260.146M | $33.647B | 9 / 0 | 12 / 719 | 622,742 / 0 |
| 1 | 314159265 | $260.034M | $35.514B | 9 / 0 | 12 / 710 | 624,958 / 0 |

These are subsystem results *after* faction/karma eligibility. Full roster first observed by 6.75–7.00 game-hours; wanted multiplier at full-roster samples never below ~98.0%. Exact revised script also passed one game-hour with real native WorkerScript and Engine scheduling (test-only 1 TB home, hacking faction supplied): 6 members, $2.210M in wallet, 3.7 GB manager, no native errors. That smoke is not equivalent to the 12-hour accelerated harness.

## Combat parameters, not promoted
Two BN2 24-hour matched seeds tested higher early equipment/augmentation budgets (`--no-4s-budget-multiplier 0.25`) and a stricter war threshold (`--territory-engage-threshold 0.65`).
* Higher budget: $69.31T and $14.93T net, versus prior $42.87T and $6.12T. One casualty in the holdout; spending rises and it does not reliably improve earlier cash thresholds. Leave the default unchanged until shared spending and equity of progression are benchmarked.
* Higher warfare threshold: $52.09T and $0.906T net; zero deaths on these two seeds but inconsistent results. Do not change default.
* Absolute return reflects isolated gang economics, not real fresh-BN duration or overall completion.

## Cold native autopilot, no gifted RAM or eligibility
UI-dependent casino/infiltration and corporation launches disabled for these controlled tests. These are deliberately *not* whole-game production defaults. Native 32 GB home and $1,262 opening. The recovered contractor previously threw when a dynamic 6.6 GB helper could not fit; the previous contract-race fix is included, plus a narrow transient RAM catch and failed solver-handoff log. Both fixed one-hour cold BN2 arms had no native errors.

| Native case, 1 game-hour | Baseline wallet | Combined wallet | Key difference |
|---|---:|---:|---|
| BN2 cold | $1,262 | $116,262 | $315K sleeve income; $200K TOR expense; player remained idle; hacked XP only |
| BN1 cold | $18.907M | $19.882M | identical $18.905M hacking income, plus $975K sleeve cash |

The combined candidate uses `--startup-cash-target 300000` via sleeve configuration. Do not assume the policy always pays; measure delay to sync and other progression.

## Concurrent workers
Native Engine, real gang + sleeve + daemon workers, 128 GB supplied home and BN2 Slum Snakes membership fixture, no cash gifts. One hour. The requested stock exclusion used an unprefixed path while the daemon resolved a leading-slash path, so native stockmaster did run in both arms; this is therefore a mixed concurrent workload, not isolated hacking-and-gang ablation. The resulting outcome illustrates why the wallet is insufficient to evaluate strategies.

| Metric | Baseline | Combined |
|---|---:|---:|
| Wallet | $818,924 | $2,179,930 |
| Gross stock position value (before liquidation cost) | $1,858,055 | $927,451 |
| Gross wallet + position value | $2,676,980 | $3,107,381 |
| Gang income | $3,330,616 | $3,081,560 |
| Hacking income | $557,179 | $455,347 |
| Sleeve income | $0 | $270,000 |
| Gang respect | 595.76 | 487.43 |
| Hacking level | 153 | 153 |

Both six members, no native errors. Cash is ~2.66x, gross assets only ~1.16x; neither proves completion-time improvement. The published harness adds native liquidation proceeds for future comparisons. Stock path normalization and controlled mixed-system ablations are pending.

## Early idle player: optional low-RAM fallback
The full faction worker cannot always fit into a fresh 32 GB home. The pilot starts a single low-RAM Mug crime after one minute of native aug time, only with gang-rush intent, no existing player work (atomic check inside the helper), no faction worker, no managed infiltration, no casino pending, no install/reserve/Daedalus/World Daemon/Bladeburner priority, a positive crime-money multiplier, and sufficient currently free helper RAM. It does not interrupt active work. No default changed.

In seed 12345678 BN2, the first 30 game-minutes with this policy ended at $54.43M, all combat skills 45, karma -68.70, natural Slum Snakes invite observed by 20 minutes. The combined policy without idle fallback remained at $316,262 with zero player activity at 30 minutes. This is not yet actual gang creation: faction invitation acceptance, RAM upgrade, first gang-launch handoff and eventual augmentation installs remain to be validated. Full all-controller high-RAM accelerated autopilot startup currently has an unresolved stall; the native controlled workload and 32 GB cold runs are passing. No UI-dependent functionality is claimed verified.

Independent BN2 holdout (seed 12345720, same 30-minute native scenario): $49.88M, combat skills 44, karma -65.10, natural Slum Snakes invitation, zero native errors. This supports the early idle fallback as a useful opt-in, not a general optimal policy. Future work should compare the autonomous gang-join/RAM handoff, with casino and infiltration enabled via calibrated UI-aware integration, and decide when sacrificing player time for crime ceases to be worthwhile.
