# Native R1 freeze congestion — read-only comparison and repair protocol

Prior matched actual native R1 [52612851795](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52612851795) compared exact live be18190... to normalization545487f. Native acceptance/handoff results: fresh BN5 control913.2s accepted vs normalized7200s censored; BN5 synthetic seller control1100.2s vs normalized913.2s; BN9 control1353.2s vs normalized1609.2s; both BN3, BN6, BN11 censored7200s. No native errors; broad normalization not accepted for deployment.

SHA-verified native raw artifact audit [52616134614/job162818545485](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52616134614/job/162818545485) exact ZIP digests cdf26f1653ef19d0becec00711b8d1732c84e6898f06d89260a8589b1d144be4 control and e631879532ce89040aa9c9d8eb8a2ef07c28ed8f0b10777a2d4e500d8a245ba2 normalization.

## Actual data: first sampled divergence and terminal congestion

Shared fresh BN5 native rows through730s: t370 offer52.579B, avg77.74%, peak79.06%, 1287.45/s production=sales; t550 offer166.593B, avg77.24%, peak78.51%, 1412.94/s production=sales, native boost actual sale aggregate236.996/s; t730 quote301.945B, avg83.96%, peak85.55%, 1520.94/s production=sales, funds−40.466B.

| Fresh BN5 | At | Live offer B | Funds B | peak % | avg % | prod /s | sales /s | Revenue M/s |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| control |910|325.821|−39.331|89.64|86.62|1431.34|1431.34|5.923|
| normalization |910|300.914|−39.285|~100|97.05|1202.4|371.4|0.833|
| normalization |1090|99.398|−39.049|~100|96.65|1253.2|422.2|1.976|
| normalization |7200|104.047|−30.965|~100|93.68|1385.01|554.01|2.299|

Native final sampled raw occupancy avg93.68% vs script debug avg98.1% (different cycle observation instants; both severe). Last script log 573 stagnant checks, permanent freeze on, target326.25B, floor315B, script observed best323.137B (native raw max323.334B), current104.047B, trimRequested=0 trimActual=0 active cities=0, four cities100% used, two94%. BN3 both original and normalized native cash/revenue/RNG equal normalized BN5, same congestion, native current138.729B vs observed best430.849B and target435B. Native max431.112B exceeds freeze cutoff426.3B; normalized BN5 peak exceeds cutoff319.725B. Fine exact first latch unavailable in original 180s interval, bracket 730–910s; terminal logs show irreversible freeze.

## Source and narrow repair

R1 optional spending latch sets permanently on best>=.98*effective target. Frozen branch cancels all boost trim/refill orders, and later refreshBoosts can still refill if tracked capacity differs. A transient quote peak can freeze even when subsequent cash/warehouse production remains unhealthy. Data establishes congestion and poor throughput, not unique causal mechanism of valuation changes.

Candidate source2c3730a7ad960f5b65f3629a1bc45c385a0c64ea on bb-round1-freeze-maintenance-pilot: same normalized source except frozen current quote below existing soft floor permits *existing bounded pressure-only trim*, respects existing near-best protection, warehouse triggers, absolute floor and release conditions; forbid all boost refill during maintenance and capacity-driven refresh while frozen. At/above soft floor original cancellation behavior unchanged. No thaw, lower target, cash/debt cap change, new funds, or forced acceptance. Existing normal input/product sale flow remains. Actual order cancellation still performed whenever no active trim/refill, no competing boost buy/sell.

Dense bounded fresh BN5 1100s replay [52616474863](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52616474863), exact normalization-only vs this one source change. Same seed0 and fresh native corporation-only harness, no poststart gift. Collect explicit native logs and one-second direct warehouse, order, flow, offer and money observations; require read-only replay raw historical 1090s samples exact, candidate shared through730s. Only if evidence improves actual maintenance and/or genuine acceptance, extend candidate test to BN3, BN5 fresh/seller, BN9 using historical exact provenance. Not yet rollout. No live save, main/stable changes, paid compute or full-node gameplay.
