# Native runner CPU profile — 2026-12-29

[Independent workflow 52372774126](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52372774126), commit 8ecb65c323badb456e8791d7e67ef326b06a5237. Profile branch based on native completion revision 1d1801781bb07547f666c695f31efa9d3bb204e2; no production script changes, no interference with completion runs or frozen in-game build, no user save. Native v3.0.2, synthetic SF1/4/10=3, seed0 first-install budget on, fixed 180s sampling, 12,600 game seconds. Real monotonic host clock captured before fake timers. V8 CPU inspector interval 5ms only in three windows. Control has same instrumentation except CPU profiler. Hosted runners independent: timing differences cannot establish profiler overhead.

Gate passed 540 game seconds/2700 native ticks, 1671 CPU profile samples. Both full arms passed, zero reported script/console/native errors. Summary job passed. [Summary artifact](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52372774126/artifacts/18082533716), [control](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52372774126/artifacts/18083867309), [sampled](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52372774126/artifacts/18082649807).

## Wall-time bottleneck

| Game seconds | Phase | Control real s | Profile real s | Control game:wall | Profile game:wall |
|---|---|---:|---:|---:|---:|
| 0–540 | fresh | 8.20 | 9.56 | 65.84x | 56.48x |
| 3600–4140 | early active hacking | 6.61 | 7.21 | 81.68x | 74.90x |
| 10800–11340 | just after first install | 604.98 | 590.04 | 0.893x | 0.915x |
| 0–12600 | full | 1074.40 | 1076.50 | 11.73x | 11.70x |

The same nine game minutes after reset took nearly ten **real** minutes, consuming 56%/55% of the total measured control/profile wall time. Individual 180s chunks took 196–203 real seconds in both arms. Both had 447 workers before reset, yet just 11–21 during the slow window. Only three compiled modules during the entire window. Thus neither worker volume nor module compilation alone explains the stall.

Advance consumed virtually all elapsed time. Across all 70 chunks, observe+journal took ~70ms control and ~75ms profiled; reducing journal logging cannot resolve this bottleneck. Total process CPU time in the slow window was 34.0s control, 55.5s profiled (5.6%/9.4% of wall). V8 main-thread time sampling classified **99.12% as idle** in the sampled late window (585.18s of 590.39s sampled interval). This is elapsed sample distribution, not percentage of CPU work. This supports a real-host wait/event-loop/timer issue, not a CPU compute bottleneck. Exact source of waits is not yet isolated.

## Actual hot paths

Fresh 0–540: 1918 samples, 10.88s sampled. Main-thread self idle 31.29%; native RAM calculator `findFunc` (Script/RamCalculations.ts:204) 30.60% self, `getRamUsage`/calculateRamUsage 34.45% inclusive; inspector start overhead 12.15% self. Early startup RAM parsing is a meaningful CPU target but only a small fraction of overall elapsed time.

Mid 3600–4140: 1418 samples, 7.63s sampled. Idle 51.97%, compiled Netscript self 19.09%, native engine/API self 13.95%, fake timer scheduler self 6.27%. Top frames: firstTimerInRange 4.93% self, getNsDataThroughFile_Custom 3.60% self/10.41% inclusive, daemon targeting 8.96% inclusive. Native parsing and repeated helper execution merit profiling only after the larger wait is resolved.

Post-reset 10800–11340: 115955 samples, 590.39s sampled. Idle 99.12%; native API 0.37% self, compiled Netscript 0.18%, GC 0.17%, timer scheduler only 0.04%. Inclusive percentages overlap; do not sum them. Native hacknet-upgrade-manager and helper calls appear in active stacks but this does not prove they caused the wait. Early and mid stages include profiler start/stop overhead, so exact percentages are diagnostic rather than absolute rates.

## Seeded trajectory fidelity

66 of 70 common samples matched exactly across the selected gameplay fields. Both had identical first observed native reset and augmentation composition, final hacking level 190, cumulative node hacking income 2,200,961,195.44397, home RAM 512, eight gang members, and no errors. First difference at game 12060s (3h21m): same exact cash and hacking, differing charisma (33 vs 37), karma (-37.13 vs -39.13), stock portfolio values and tiny floating-point gang territory difference. Final cash 34,884,339.67 vs 34,884,037.69; liquid stock holdings differed by about 462K. Exact selected trace checksums differ (control e9e28b02577cc717da26c6df256d2cd2659dcf425da114093aacae2b8d93a6de, sampled 4fcab913fcd20b30bd5f74eaf3749d4cd111ee68ab508f663613c47164236dbe). Same seeded inputs do not guarantee repeatable entire-world trajectory with current harness. Profiling cannot be proven the cause of divergence because the two hosted executions differ independently. Report as near match, not exact parity.

## Recommended next diagnostic

Trace real timer registrations and callbacks, async promise/event-loop waits, and per-virtual advance host time in the post-reset window. Correlate with actual scripts/engine callbacks; the compact ESM adapter currently binds Date, Math and performance to virtual time, but this alone does not establish that all real timer scheduling and asynchronous waits are virtualized. Determine which real-host wait is responsible **before changing any code paths or batching game ticks**. Compare diagnostic instrumentation with an uninstrumented matched run and deterministic checkpoints; use a shorter replay where possible only if it preserves relevant state and script scheduling. The late slowdown is repeating even in the control, so eliminating it could remove ~10 real minutes from a 3.5h trial if behavior remains equivalent. This is potential, not a demonstrated speedup. Separately investigate nondeterministic stock/karma changes before claiming exact replay. No production or optimization changes attempted in this profiling phase.
