# R3 minimum-offer and downstream player-wealth pilot

The optional absolute R3 lower bound `--r3-min-offer` is an additional
restriction, never a replacement for existing policy thresholds: the
effective threshold is max(user minimum, existing policy threshold).
The existing reserve anchor, near-peak, readiness and fresh confirmation
checks are retained. Default 0 preserves prior behavior. The amount can
be selected per BitNode and objective, rather than silently reducing
funding targets. A second independent opt-in
`--r3-post-funding-product-mult` (1–10, default 1) permits a bounded
0.5%-of-cash product-investment increase only AFTER R3 settlement;
do not adopt 4x or 10x by default, as they did not speed Q in this trial.

## Matched seed with the faster R2 pricing route

Actual fresh R1→R2 engine trajectory, native R2 price pilot achieved
$7.507373T in 27.803h from fresh. The RAM-reduced implementation matched
the initial version's entire native corporation state, clock and RNG.
Common R3 fixture SHA256
`96d9250808a38a4274181b0c9e40691caa3915fe68dbd08169d518dd86f3c727`.
Exact earlier guarded public scaling strategy (corp-early-scale-pilot).
R3 equity fixed 250M shares, player retains 300M/1.5B. All amounts
below are native accepted offers, elapsed game time from initial fresh
BN3 includes actual earlier stages (not wall time).

| R3 policy | R3 offer $T | IPO game h | $1Q game h |
|---|---:|---:|---:|
| Original | 6.015 | 38.601 | 46.687 |
| Protected 35% | 10.785 | 39.231 | 47.726 |
| Protected 50% | 10.855 | 39.212 | 48.770 |
| Protected 55% | 10.828 | 38.978 | 48.189 |
| Protected 60% | 11.014 | 39.328 | 49.184 |
| Protected 65% | 11.116 | 39.167 | 51.670 |
| Protected 70% | 11.301 | 39.328 | 62.351 |
| Protected 75% | 11.385 | 39.517 | 64.226 |
| Protected 65%, 4x product investment after funding | 11.116 | 39.167 | 51.884 |
| Protected 65%, 10x product investment after funding | 11.116 | 39.167 | 52.559 |
| **Protected 35% + $11.1159083T absolute R3 minimum** | **11.215** | **39.067** | **47.620** |
| Protected 60% + same absolute R3 minimum | 11.124 | 39.328 | 48.892 |

The 35%+minimum variant raises more than the default protected
65% reference and reaches $1Q 4.05h earlier. It remains only 0.93h
slower than the original low-offer R3 path. Native accepted
$11.2147909T, IPO profit $492.389M/s versus $276.264M/s in the
65% reference. All 18 routes ready, no loss market cycles and no
observed Tobacco undersell, sampled max public warehouse utilization
84.12%, 707.25GB. Exact $1T 42.378h, $1q 44.289h, $1Q 47.620h.
It does not deliberately reduce any acceptance target.

A higher anchored reserve is not automatically higher overall
income. Native product quality and the actual timing of investments
affect growth; the absolute floor directly constrains the desired
capital. More capital or a larger product budget alone can reduce
the later trajectory's efficiency. For now prefer the tested
35%+explicit minimum as a pilot, not a universal fixed target.

All five existing corporation offline suites pass. No merge into main
or live game changes. Run the paired native benchmark from independent
R2 states before selecting defaults; an absolute goal that cannot be
reached must be reported as a censored run rather than auto-reduced.

## Holdout fresh-R1-derived end-to-end validation

Two different native R2 market sequences with the RAM-reduced pricing
worker were completed, then the same 35% reserve and $11.1159083T absolute
R3 minimum policy and guarded early public scaling were applied. Each
path includes its actual R2, R3 and uninterrupted public elapsed
game time. R1 input was held constant; market RNG offset applies
after native R1 settlement. No extra manual capital was added.

| R2 future RNG offset | R2 funding $T | R3 funding $T | $1T game h | $1q game h | $1Q game h |
|---|---:|---:|---:|---:|---:|
| 0 | 7.507373 | 11.214791 | 42.378 | 44.289 | 47.620 |
| 1 | 7.506932 | 11.404018 | 41.406 | 43.339 | 46.864 |
| 42 | 7.551867 | 11.131040 | 42.795 | 44.884 | 47.937 |

All exact R2/R3 goal assertions, actual native share counts, full public
milestones and RAM-admission checks passed. All three public paths have
zero loss cycles, 18/18 routes ready and zero observed Tobacco
underselling; sampled max warehouse utilization 82.42–84.98%.
These results establish the robust tested preferred compromise:
target floor retained, Q reached in ~47h from fresh compared with
the original lower R3 offer path's single-seed 46.69h. It is not yet
a universal optimum for other BN modifiers or autonomous whole-game
progression. Live deployment remains untested.
