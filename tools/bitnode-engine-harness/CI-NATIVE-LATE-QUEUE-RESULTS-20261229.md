# Native timer queue pilot: initial measured results and bounded pressure follow-up

Source artifacts [52421274108](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52421274108). Standalone semantics (four cases) passed. Native small gate passed five exact comparisons including 1,024-worker plain run, 1.764x measured advance speedup. High job 162158504318 failed when the original 6,144-worker 20ms pressure workload exceeded its 150s baseline case timeout. Candidate pressure arm was not run and no pressure speed estimate is valid.

Before that timeout, raw native artifacts of all four completed ordinary 6,144-worker arms were compared exactly by seed; 12,290 ordered worker lifecycle events, actual game state/tick/RNG, and host yields identical. Scan calls roughly 13,010 to 6,507 (half). Instrumented advance seed0 10.308 to 5.335s, seed42 10.208 to 5.287s, approximately 1.93x. These are counted, fixture-only measurements; no 6,144-worker plain performance claim yet.

## Why the stress case is different

Actual frozen HWGW workers retry the same native port write every 25ms for up to 2,000ms if full. A 6,144-worker pressure fixture schedules 16 batches of four completions per 20ms stagger group, up to 3,200 offered completions/game-second vs a drainer every 100ms. Many workers can become pending 25ms timers simultaneously, feeding a callback and scan amplification loop. The original fixture timed out without a finished counter record; that is a hypothesis, not a measured full-size stress count. It is intentionally not called a failed parity test: baseline was censored. Do not waive it or claim equivalence.

Follow-up [94362b7](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/commit/94362b72a7dbcde64fe08d2af8b7b7cbd7e2fcba):
- Repeat 6,144-worker normal counted seed0, then fresh plain pair and inspector profile pair; exact state/order parity both across the patch and across measurement modes. Profiles separate worker start/compile from advance and report disjoint leaf CPU/inclusive call-stack shares. Only plain pair supplies speed.
- Reduce original 20ms pressure fixture to 1,024 workers, seeds0 and42, retaining actual native API, actual worker, target state, drainer, cancellation, retry frequency and deadline. Optional counters explicitly count actual 25ms timer additions, require positive and identical counts for pressured arms; report missing completion messages (not silently credit losses), exact ordered worker events and game/RNG/ticks. This explores bounded retry amplification without pretending full 6,144 pressure passed.
- Separate sequential jobs preserve useful profile timing even if smaller pressure is still censored. In both stages each case remains 150s Jest /180s shell limit. No actual 3.5h replay or production roll-out.

Once both gates pass, compare the actual profile and pressure counts and plain speed. A full 3.5h paired native regression on seeds0/126 is the next validation, using identical pre-import RNG, same actual checkpoint protocol as previous trial, same workload/strategy. It must not be launched while the sequence trial occupies resources unless separate capacity is established and root coordinates. More powerful indexed queue research is not justified until measured source attribution and exact parity from these stages.

BN3 contractor recovery fixture plan is separately recorded in [CI-NATIVE-LATE-QUEUE-PLAN-20261229.md](CI-NATIVE-LATE-QUEUE-PLAN-20261229.md); no sequence rerun or error-waiver performed.

## Follow-up results (both gates passed)

[Run 52424042558](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52424042558), high_plain 162166941071 and pressure 162168147882 complete success. Three full-size exact comparisons, with matching state across counted, plain and inspector modes. 6,144-worker plain advance 13.101 to 6.783s (1.93145x); inspector advance CPU sampled exclusive leaf firstTimerInRange baseline 93.72%, candidate 90.57%. This confirms timer scanning, rather than engine ticks or worker startup, dominates the actual compiled heavy fixture. Remaining high CPU share is not a predicted benefit of an indexed queue.

| Bounded 1,024-worker pressure seed | Real 25ms timer adds (exact) | Actual completions / native cancels | Host yields (exact) | Scan calls baseline → candidate | Slots visited baseline → candidate | Counted advance seconds |
|---|---:|---:|---:|---:|---:|---:|
| 0 | 29,380 | 1,013 / 11 | 30,536 | 61,076 → 30,540 | 35,130,202 → 17,565,615 | 8.744 → 4.675 |
| 42 | 29,758 | 1,013 / 11 | 30,911 | 61,826 → 30,915 | 35,775,764 → 17,888,396 | 8.682 → 4.758 |

Both pressure pairs have zero missing completions, exact event ordering, state, RNG, native clocks, cancellation and worker lifecycle; no runtime errors. Counted speedup 1.87x and 1.82x. Original 6,144 pressure remains censored, not a pass. These results validate genuine 25ms retry amplification at smaller scale.

Gary approved full replay beyond the fixtures. [Regression workflow commit d683a11](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/commit/d683a11a0654d7ddbe3021535edad729b106d293) sequentially executes four replay arms (seeds0/42, baseline/single-scan), actual prior 12,600-game-second timer-control BN2 synthetic fixture, pinned Node24/engine, early budget on, preimport RNG, host immediate, Map bridge and strict native/clock safeguards held equal. Frozen gameplay tree diff against the prior exact RNG trial is fail-closed. Historical per-row checkpoint/reset fingerprints were independently derived from raw original seed0/42 immediate control logs, and every new recorded row must exactly match its within-seed partner, all 70 historical fingerprints, full augmentation reset and final RNG. Six-minute per-case shell cap, 30-minute job, only one runner. No long completion run launched before the exact replay gate.
