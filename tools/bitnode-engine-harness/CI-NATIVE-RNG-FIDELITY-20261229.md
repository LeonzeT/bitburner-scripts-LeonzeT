# Native pre-import RNG capture and immediate timer fidelity — 2026-12-29

## Verdict

**The bounded native comparison passes.** The suspected pre-import RNG capture leak was experimentally confirmed in the real Darknet probe API. Installing a stable seeded RNG before native module imports and resetting the same function's state at gameplay start restores repeatability in the tested scenarios. With that corrected runner-side RNG initialization held fixed, the immediate host-yield optimization is **12.06–12.62× faster** across the 3.5-game-hour tests and **22.69–28.47× faster** in the first full 540-game-second post-reset timing windows. All six progression jobs completed with zero runtime, console, or native errors, and every same-seed pair is exactly equal across all 70 actual recorded gameplay state rows, full augmentation-reset events, and final seeded RNG state. This includes the previously divergent late Darknet interval and a distinct seed 42 holdout.

This qualifies the isolated, opt-in runner for further native experimental benchmarking. It does not establish full-node, other-node, different-strategy, or all possible seed fidelity; no production script or actual game save was changed, and no branches were merged. Old late divergent comparisons should remain documented as insufficiently seeded, not reinterpreted as strategy improvements.

## Provenance and test design

- Preceding [host timer and late repeatability report](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/blob/bitnode-runner-immediate-pilot/tools/bitnode-engine-harness/CI-NATIVE-TIMER-YIELD-20261229.md), baseline branch `bitnode-runner-immediate-pilot`; prior 66/70 equality prompted targeted source investigation.
- New branch `bitnode-runner-rng-pilot`, workflow commit [c600e59](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/commit/c600e59df3a7d6ce759b6d028fc201dcfc3c19a3), [run 52388045359](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52388045359).
- Engine v3.0.2 commit `5b36fe243bf74d3b667a9224f3a8579e61b24f28`, Node 24 CI, pinned Lodash 4.18.1, Jest 29.7.0 / Sinon fake-timers 10.3.0.
- Proof job [162045223913](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52388045359/job/162045223913) and virtual worker clock jobs 162046238179 (original) / 162046238147 (immediate) all passed before the progression matrix launched.
- Full synthetic fresh BN2 SF1/4/10=3, early budget enabled, duration 12,600 game seconds / 63,000 native cycles. Four seed 0 arms (original control+trace, immediate control+trace), two seed 42 holdout controls (original+immediate). Identical game logic/configuration across matched arms, no real player save.
- Raw completed jobs: 162046879495 (0 original control), 162046879522 (0 original trace), 162046879660 (0 immediate control), 162046879947 (0 immediate trace), 162046879461 (42 original control), 162046879445 (42 immediate control).
- [Summary job 162059856157](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52388045359/job/162059856157) passed and emitted `RNG_RELEASE_READY {"allArmsPresent":true,"missing":[],"allExact":true}`. Artifact `runner-rng-summary` contains `rng-comparison-summary.json`; `rng-probe-proof` contains the six raw fixture logs and `rng-proof.json`.

## 1. Direct proof of captured host randomness

The pinned native [Darknet probe](https://github.com/bitburner-official/bitburner-src/blob/5b36fe243bf74d3b667a9224f3a8579e61b24f28/src/NetscriptFunctions/Darknet.ts#L320-L340) shuffles its actual neighbor list using Lodash. Pinned Lodash [captures Math.random](https://github.com/lodash/lodash/blob/4.18.1/lodash.js#L1536-L1545) at initialization, and [baseRandom](https://github.com/lodash/lodash/blob/4.18.1/lodash.js#L3919-L3927) / [shuffleSelf](https://github.com/lodash/lodash/blob/4.18.1/lodash.js#L6803-L6820) use that capture. The previous runner first seeded Math.random after static Engine imports; thus a dependency retaining the earlier function could bypass the seeded game stream.

The synthetic fixture calls the **actual native** `ns.dnet.probe()` 20 times against a six-neighbor fixture list, validates membership of every returned list, and compares all 120 seeded draws / permutation orders against an independent pinned-algorithm reference. Six independent Jest processes, 3 late and 3 pre-import, seed 0 twice and seed 42 once each:

| Mode | Seed / repeat | Seeded draws | Observed RNG state | First permutation (neighbor indices) | All 20 match reference |
|---|---:|---:|---:|---|---|
| late | 0a | 0 | 12345678 | 3, 4, 5, 0, 1, 2 | no |
| late | 0b | 0 | 12345678 | 4, 5, 0, 3, 2, 1 | no |
| late | 42 | 0 | 12345720 | 4, 1, 3, 2, 0, 5 | no |
| preimport | 0a | 120 | 3058189158 | 5, 4, 1, 0, 2, 3 | yes |
| preimport | 0b | 120 | 3058189158 | 5, 4, 1, 0, 2, 3 | yes |
| preimport | 42 | 120 | 4003887696 | 5, 3, 1, 4, 2, 0 | yes |

The prior late-seed path consumes **zero seeded draws** in probe and produces different full permutations on repeated same-seed processes. The pre-import path consumes exactly 120 draws, matches every permutation and final state against the independent reference, replays the same seed across processes, and distinguishes seed 42. This demonstrates a real RNG capture leak, not merely a speculative source reading. The prior full progression divergence began when Darknet first became accessible; the same-seed progression comparisons below establish that targeted initialization resolves the observed late-run repeatability problem on this fixture. This does not imply every imaginable native randomness source was exhaustively audited.

The opt-in correction is `HACK_SEED_PREIMPORT=1`, through `RunnerSeedBootstrap.cjs` as a dedicated Jest `setupFiles` entry (preserving the engine's existing polyfills). It creates the **same LCG** used before, with a stable Math.random function reference; native dependency captures now refer to that function. The progression test resets that function's internal state to exactly the original initial seed before entering the game (rather than replacing the function again); recorded final state comes from the same generator. Existing worker realm clock/RNG hooks continue to use actual engine Math.random. Default/legacy path remains unchanged unless opted in. Game code, Lodash algorithm, and strategy are unchanged. The previously validated guarded `HACK_HOST_YIELD_IMMEDIATE=1` remains a separate opt-in and changes only the disposable pinned Sinon real host continuation, not virtual/game scheduling.

Both virtual worker clock jobs passed with exactly the same probe values: starting Date.now 1767225600000, ending Date.now and constructed new Date 1767225601000, performance.now delta 1000, RNG sample 0.6030684576835483. The actual native worker slept for 1000 virtual ms in both arms. Both clocks reported no runtime, console, or native errors.

## 2. Raw progression state agreement and reset equality

Each of the six completed native logs has exactly 70 `HACK_SAMPLE` rows, one `NATIVE_AUG_RESET`, 70 `PERF_TIMING` records. The workflow summary explicitly compared every one of the seven within-seed pairs across its 29 selected fields. In addition, independent post-run parsing compared canonicalized JSON of **every recorded field** of the raw HACK_SAMPLE objects (arrays in original order, object keys sorted); all seven pairs also match fully. No tolerance, no fields omitted, no divergence. 420 individual recorded checkpoint rows and 490 pairwise row comparisons.

| Arm A | Arm B | All raw sample fields exact | Full reset event exact | End seeded state equal |
|---|---|---:|---|---|
| 0-original-control | 0-original-trace | 70/70 | yes | yes |
| 0-original-control | 0-immediate-control | 70/70 | yes | yes |
| 0-original-control | 0-immediate-trace | 70/70 | yes | yes |
| 0-original-trace | 0-immediate-control | 70/70 | yes | yes |
| 0-original-trace | 0-immediate-trace | 70/70 | yes | yes |
| 0-immediate-control | 0-immediate-trace | 70/70 | yes | yes |
| 42-original-control | 42-immediate-control | 70/70 | yes | yes |

The original/control/trace repeat and optimized/control/trace repeat are mutually exact throughout seed 0, including 11880–12600 s, the previously divergent interval. Seed 42 is independently exact between original and optimized. All six jobs reached duration 12600 s, 63000 cycles, exited successfully, and recorded 0 runtime / console / native errors.

### Same-seed endpoint outcomes

| Metric at 12600 simulation seconds | Seed 0, identical in four arms | Seed 42, identical in two arms |
|---|---:|---:|
| Game cash | 78,746,321.62672704 | 188,348,399.28920296 |
| Hacking level | 213 | 227 |
| Cumulative node hacking income | 2,263,670,611.246778 | 877,499,408.5450724 |
| Cumulative node Darknet income | 437.47780191725656 | 67,582,831.34097551 |
| Purchased servers | 11 | 25 |
| Rooted servers | 81 | 95 |
| Home RAM GB | 512 | 128 |
| Gang members | 8 | 8 |
| Augmentation installs/resets | 1 | 1 |
| First queue observed game seconds | 10742.2 | 7500.6 |
| First actual reset game seconds | 10745.804 | 7504.204 |
| First post-reset observation | 10746 | 7504.4 |
| Final LCG state | 3011500821 | 2112837599 |

Seed 0 pre-reset state identical to prior native comparison: hacking 250, home RAM 512 GB, 7 gang members, cash 226,748,197.04225639; after reset cash 1262, hacking 1, same home and gang. Installed Speech Enhancement, Hacknet Node CPU Architecture Neural-Upload, BitWire, Synaptic Enhancement Implant, Hacknet Node Cache Architecture Neural-Upload, Hacknet Node NIC Architecture Neural-Upload, Neurotrainer I, NeuroFlux Governor level 3 (8 unique / 10 levels).

Seed 42 pre-reset hacking 218, RAM 128 GB, 7 gang members, cash 78,002,051.90137258; after reset cash 1262, hacking 1, same home and gang. Installed ADR-V1 Pheromone Gene, Speech Enhancement, Hacknet Node CPU Architecture Neural-Upload, Synaptic Enhancement Implant, Hacknet Node Cache Architecture Neural-Upload, Hacknet Node NIC Architecture Neural-Upload, Neurotrainer I, NeuroFlux Governor level 1 (8 unique / 8 levels). Full reset event objects, including queue, additions, and before/after income snapshots, agree exactly within seed.

## 3. Measured speed and retained continuation counts

Independently parsed all raw `PERF_TIMING` rows from all six comparison jobs. Host wall sums are the advance + observation + journal host-monotonic timings, not clone/npm/setup/checkout or total job elapsed. Post-reset windows use the first **complete 180-second chunk boundary after actual reset**; the partial chunk crossing reset is excluded from the post-reset-only statistics. 540 seconds comprises three complete chunks.

| Matched pair | Full 12600s host seconds original → immediate | Full speedup | First full 540s post-reset game window | Host seconds original → immediate | Speedup | Entire aligned post-reset game window | Host seconds original → immediate | Speedup |
|---|---:|---:|---|---:|---:|---|---:|---:|
| 0-control | 1052.207 → 83.368 | 12.62× | 10800–11340 | 579.030 → 20.340 | 28.47× | 10800–12600 | 701.359 → 29.704 | 23.61× |
| 0-trace | 1075.601 → 89.207 | 12.06× | 10800–11340 | 588.975 → 24.470 | 24.07× | 10800–12600 | 715.451 → 34.471 | 20.75× |
| 42-control | 1311.769 → 107.482 | 12.20× | 7560–8100 | 607.574 → 26.783 | 22.69× | 7560–12600 | 1101.808 → 66.886 | 16.47× |

Full game/host-time ratios: seed 0 control 11.97× → 151.14×, seed 0 trace 11.71× → 141.24×; seed 42 control 9.61× → 117.23×. These are ratios from hosted measurements of these specific workloads, not a guarantee of wider native node or desktop throughput.

Seed 0 instrumented interval 10620–11520 (900 game seconds), host timer counters from the CI artifact summary:

| Continuation metric | Original | Immediate |
|---|---:|---:|
| Real event-loop continuation type | Timeout:1 | Immediate:0 |
| Fired callbacks | 693,037 | 693,037 |
| Fired with zero virtual advancement | 693,037 | 693,037 |
| Summed continuation wait (host s) | 741.449 | 27.437 |
| Actual reporter Timeout:100 callbacks | 751 | 33 |
| Separate housekeeping Timeout:60000 callbacks | 8 | 0 |

This replicates the timer mechanism and maintains the same observed actual continuation count; the former real millisecond wait is replaced, not the virtual timer callback sequence. The summed continuation waiting decreases 27.02×. The reporter/housekeeping durations overlap and should not be counted as exclusive host time. The traced and untraced arms have identical native state trajectories within seed.

## 4. Scope and recommendation

This is bounded evidence of deterministic same-seed equivalence and performance, not a proof of arbitrary-game-state identity or all possible concurrency behaviors. It validates one augmentation reset in each of two seeds at 12,600 game seconds, with repeated seed 0 process/trace arms and a holdout seed 42. The earlier uncorrected 66/70 late-divergent outcomes are historical experiments with known compromised repeatability and cannot simply be mixed with newly seeded baselines.

For later intentionally authorized strategy or whole-node trial work, use the isolated runner with both flags enabled, keep a matched pre-import-seeded original host-timer control available, record seed, config and exact native checkpoints, and periodically repeat a held-out seed and reset/transition regression. Use old strategy scripts unchanged. No further test has been launched in this task, no merging, no production deployment or real save.
