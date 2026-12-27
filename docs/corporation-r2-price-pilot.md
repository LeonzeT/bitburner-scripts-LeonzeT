# Round 2 adaptive pricing pilot

Isolated actual Bitburner v3.0.2 engine comparison, native fresh BN3
R1 settlement at state 266. Exact source-derived R2 fixture SHA256
`a378592aabdb15a0138ae76c666127f5eb2d7c9c454141924c2b942a7fe9b4ae`.
Reference source: corp-fresh-run-pilot `c7f124536`; only the R2 price
worker and manifest change here. The R2 $7.5T acceptance goal, funding
conditions, existing debt limits and equity rules are unchanged.

In the reference R2 worker, before TA.II a Tobacco product is sold at
MP (or native TA.I once researched). A native TA.I quote is not the
same as the price that maximizes realized revenue when full output
sells. The experimental worker observes **actual** product sale,
production and backlog per city, then adjusts a bounded markup
multiplier around MP. It preserves the normal TA.II behavior and
is active only in R2 buildout/wait phases 3–4, using the persisted
phase file rather than an additional 10 GB investment-offer API.
The existing treasury/stock/controller rules are intact. High
warehouse utilization or unsold backlog rapidly reduces markup;
MP is the emergency floor. Each city has its own sale order rather
than applying the final city's quote to all cities.
No hidden internal game values or future demand randomness are used
by the strategy. State is retained per product/city and reset/corp
identity, dropping inactive products.

## Native results and RAM

| R1-start RNG offset | Reference R2 time, fresh game h / offer | Adaptive R2 time, fresh game h / offer |
|---|---|---|
| 0 | 51.437 / $7.506639T | 27.803 / $7.507373T |
| 1 | Incomplete reference process, exit 137 | 26.914 / $7.506932T |
| 42 | 83.459 / $9.736159T | 28.614 / $7.551867T |

All adaptive runs accept at or above the strict $7.5T goal and retain
550M/1.5B shares after R2. The higher reference offer on offset 42
is a real opportunity-cost tradeoff, not ignored or treated as equal.
Native minimum R2 cash across the adaptive trials was approximately
-$1.4B, -$1.66B and -$2.49B; the existing authorized spike debt
ceiling was not changed. No script admission failures in the
RAM-reduced version. Price worker static RAM: 122.60GB.
The first prototype with an additional investment-offer API had one
temporary admission failure each on offsets 1/42; removing that API
produced the exact same native funding and timing while eliminating
the failures. Seed 0's native corporation object, clock, seed and
elapsed state count at R3 entry are identical across the two versions.

Native cumulative Tobacco sold/produced was about 99.88–99.90%.
Temporary underselling is expected in a price search; max native sampled
Tobacco warehouse usage was 40–57%, max Agriculture 91–93%.
The strategy must not be described as zero-undersell during R2.
Existing five corporation offline suites passed.

Control experiments: nominal HQ 15→24 was overridden by later staffing
rules and gave identical R2 results. AdVerts 5→8 accepted $7.997T at
83.339h, slower than the reference. Faster late-spend cadence was
stopped by the executor at ~130,000 states, last observed peak $6.279T;
no settlement claim. All are experimental results, not production changes.

## Downstream strategy

The exact faster R2 state was replayed through R3 and the guarded early
public scaling prototype separately. Original R3 accepted $6.015T
(under the existing original dynamic offer logic) and achieved
$1Q in 46.687 game hours from fresh. Protected 65% R3 accepted
$11.116T for the same fixed shares, reaching $1Q in 51.670h.
Neither changes the R2 funding goal. Additional R3 tradeoff tests in
the milestone harness evaluate reserve fractions and post-funding
product investment. Preserve capital per equity and compare time to
actual player wealth; do not blindly select a strategy based only
on the smallest time or largest individual offer.

This branch is isolated and not live deployed. Native browser and
full autopilot behavior still require separate validation.
