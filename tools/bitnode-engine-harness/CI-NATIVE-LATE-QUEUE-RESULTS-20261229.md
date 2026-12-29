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
