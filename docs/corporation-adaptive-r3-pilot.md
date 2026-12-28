# Optional adaptive R3 research gate / packaging replay

Native engine BitBurner v3.0.2 (5b36fe243bf74d3b667a9224f3a8579e61b24f28); unchanged native engine. Exact serialized R3/IPO checkpoints and deterministic RNG seeds, public mode 7 and $1T/q/Q cumulative player corporation income; game hours from fresh start. Experiments only.

## Adaptive gate

Optional `--r3-adaptive-ta2` flag, off by default. Explicit `--r3-require-ta2` takes precedence. Existing stage readiness, cap reserve, high-water observation, funding floor and ownership are unchanged. Estimate research rate using gross RP (balance + already-researched items' paid costs) over 120–600 game-seconds of completed state updates, rather than wall or bonus time. For outstanding TA2 prerequisite costs, estimated time is remaining RP / observed rate ×1.15.

Conservative heuristic based on earlier native funding studies, not exact economic optimization: projected post-TA2 offer is four times observed quote capped at $60T, time benefit = 0.5h per added IPO-cash doubling (maximum 1.25h). Charge 60% of estimated RP ETA as incremental time (earlier funding can accelerate research/setup), plus 6 min for settlement uncertainty. Wait only if expected saving outweighs that cost, reserve/profit gates hold, and a latched deadline of at most two game-hours remains. If the deadline or estimate fails, return to ordinary acceptance gates. No lowering of `--r3-min-offer`, no additional dilution.

### Native results (integrated candidate with repaired public policy dependency)
| R3 fixture | R3 investment | IPO h | $1T h | $1q h | $1Q h | Decision |
|---|---:|---:|---:|---:|---:|---|
| Adaptive seed0 | $11.909T | 37.692 | 40.012 | 41.651 | 44.370 | Decline wait (ETA 3.658h; projected incremental cost 2.295h vs benefit 0.889h) |
| Adaptive seed1 | $63.808T | 42.317 | 43.720 | 44.959 | 48.267 | Already TA2; ordinary gates |
| Adaptive seed42 | $11.136T | 36.503 | 39.117 | 40.417 | 43.164 | Decline wait (ETA 2.944h; projected incremental cost 1.866h vs benefit 0.887h) |

All private/public Jest tests PASS; no loss market cycles; all 18 routes confirmed; 20% ownership; max warehouse endpoints 78.28–82.99%. The adaptive IPO `playerSave`, virtual time, RNG seed and state count exactly equal archived ordinary R3 IPO economic state for all three seeds, proving the policy avoided the delays of forced TA2. It did not change ordinary acceptance for these seeds, so does not prove profit optimization. Positive hold, released deadline, TA2 acquired, far ETA, reserve guard and invariant acceptance threshold exercised by deterministic exact-function test (positive ETA 287.5s vs deadline budget 4696.6s; release after deadline). Fast480 R2 recreation attempt interrupted by cloud transport; no claim of positive native hold. Earlier exact fast480 accepted low R3 at h29.456, ordinary IPO h34.389, TA2 gate accepted h34.667, IPO h34.676. The conservative estimate may forgo that small incremental delay opportunity because offer stabilization and post-accept research speed are state dependent. Future test should separate actual TA2 unlock time from offer-ready timing.


The experimental branch inherits the packaging-only exact historical
public alias repair. The three adaptive private runs generated native
economic IPO state and RNG/time identical to historical ordinary IPO
states. Their public runs above used the dependency-restored newer
integrated shared helper versions, not the public aliases. The exact
alias closure separately replayed the fast480 native IPO exactly.

Test the deterministic policy from this checkout:
```sh
node tests/corp-r3-adaptive.test.mjs
```
