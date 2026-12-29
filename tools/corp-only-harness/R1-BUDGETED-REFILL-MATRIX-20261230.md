# Native low-valuation R1 optional refill budget matrix

[52622331924/job162840420412](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52622331924/job/162840420412): all 12 independent matched native arms and comparison succeeded. Exact baseline c9780c0c1faff4e438a08d261095dc8f45cc9e85, candidate e213a10d0b00d7db9294875304f5a5debcdf7b27 (parent branch bb-round1-budgeted-refill-pilot), only optional low valuation zero-backed-debt phase2 boost refill changes. Native v3.0.2 actual founding, seed0/42 independent per process, 7200s bounded, no private save or poststart funds. Every pair raw checkpoint prefix 4 rows exact through370s; first control optional refill logged440.2s. BN3/BN5 state, RNG, handoff and actual orders bit-exact (1038.2s/913.2s). No native or console errors.

## Low profile results: real debt guard succeeds; throughput fails

| Profile | Control zero-backing negative-funds purchase passes | Candidate | Control last funds B | Candidate last funds B | Control last live offer B | Candidate | Control sale units/s | Candidate |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| BN6 seed0 |21|0|−11.8765|+0.320986|77.0482|18.2429|1389.25|325.13|
| BN6 seed42 |55|0|−14.0165|+0.324426|82.2775|19.3527|1515.08|335.54|
| BN11 seed0 |24|0|−12.4417|+0.320986|38.4293|9.12143|1410.48|325.13|
| BN11 seed42 |51|0|−15.9393|+0.324426|34.66599|9.67635|1314.95|335.54|

All low arms censored7200s (no actual R1 investment acceptance). Negative cash control first order440.2s: seed0 funds−4.873M, positive boost rate52,898.718/s; actual native PURCHASE at444s adds528,987.182 boost units, immediate occupancy92.69%. Seed42 similar. Material purchases settle in native SALE accounting cycle, so immediate before/after PURCHASE funds equal; don't misinterpret as free transaction or claim exact debit at purchase. Candidate first positive orders delayed1212.2s until actual funds>reserve. Both low seeds actual first guarded pass receipt observed1222.2s: seed0 126 units native actual, $10.176M quoted/planned within $10.489M budget, cash263.395M→255.230M after settlement; seed42 54 units, $4.328M within $4.570M budget, cash256.236M→255.094M. 60 guarded logs and actual purchase passes each, no negative-funds purchase in observed phase2, no high/medium guard activity. Last peak ~15–16% (control84–99%), output=sales but production capacity severely underutilized.

**Decision: do not release as a speed or general R1 improvement.** Avoids unsupported optional debt but strips productive leverage and severely lowers native offer/throughput. No genuine credit within horizon, better solvency alone not success. Parent to inspect actual budget/reserve tradeoffs and compare a better staged approach with evidence. Existing verified safety release c9780c0 remains current recommendation.

Read-only observer stored actual order changes, native quotes/average price, stored boost/input quantities, current funds and native PURCHASE pre/post samples; compare source references and digest from job artifact metadata. The first matched low divergence occurs after actual refill decision; no extrapolated or fabricated progress. No stable/main, no live save intervention.
