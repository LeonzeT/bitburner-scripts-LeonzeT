# Faster native BitNode completion trial — terminal failure and valid milestone audit (2026-12-29)

## Verdict

All four actual native strategy arms progressed to installing The Red Pill, rooting the daemon, meeting the required hacking level and joining Daedalus. **None completed the native BN2→BN1 transition or earned SF2.** All four suffered the same real native error in the actual autopilot destruction helper: `singularity.destroyW0r1dD43m0n: sourceFileOverrides must be a Map.` All four also hit the 9,000,000-ms Jest host timeout. Their checks are informative readiness/trajectory comparisons, but not verified node wins. No early-budget policy winner is established for actual completion.

The seeded treatment reached the first sampled daemon-ready state **39 minutes earlier in seed 0** (83,880→81,540 simulation seconds) and **3 minutes earlier in seed 126** (85,140→84,960). This is a more direct victory-readiness milestone than earlier wealth/4S alone, but is sampled at 180s intervals and does not prove exact native transition time.

## Run evidence and immutable scenario

- Previous unoptimized reference trial 52349407426 was host-time-censored before the Red Pill. This separately seeded faster trial [52394007748](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52394007748), commit `de78052b0ff8f66dd8083eb6613d88e29ac23163`, branch `bitnode-completion-fast-rng-pilot`. Same frozen strategy tree as earlier completion run (prior runtime base `1d1801781bb07547f666c695f31efa9d3bb204e2`), no real user save. The improved runner uses pre-import deterministic RNG and actual immediate host yields; this is a fresh comparison, not pooling the earlier compromised seed trajectories.
- Native official v3.0.2 commit `5b36fe243bf74d3b667a9224f3a8579e61b24f28`; synthetic fresh BN2 SF1/4/10=3, auto-destruction enabled only in isolated test, gang/idle pilots, original no-corp/no-Bladeburner/no-casino/skip-Go settings, otherwise same strategy except early-budget off/on. Preserved 180s journal, 48h virtual ceiling, 150m Jest/155m shell/170m job caps.
- Gate 162065454038 passed frozen-tree/actual native 600-second instrumentation and config. Regression 162065454459 passed all 70 previously validated raw state hashes, reset digest and terminal RNG state.
- Jobs: 162067331307 seed0 off, 162067331329 seed0 on, 162067331313 seed126 off, 162067331262 seed126 on, summary job [162144872732](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52394007748/job/162144872732), summary artifact 18101931177. Four comparison jobs failed, summary succeeded.
- Independent read-only [historic artifact audit job 162148048942](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52418475075/job/162148048942) directly parsed all original artifacts (samples.jsonl, workload.json, host-timing.jsonl, runner.log, manifest), no gameplay rerun. Artifact `historic-fast-completion-audit` contains exact corrected endpoint and matched-checkpoint JSON.

## Valid terminal clocks versus invalid cleanup readout

The original summary picked a final cleanup `workload.trace` observation after the timeout, whose raw Date-based seconds were around 31,278,658–31,278,678. These values are impossible under the 172,800-second horizon and disagree with native cycle counts. The epoch-scale jump is consistent with the fake Date being restored on Jest timeout before cleanup observation. It is not game progress. All four artifacts have exactly one invalid final `trace` row, but **zero invalid durable sample rows**. The last fully journaled checkpoint satisfies seconds = cycles / 5 and has a complete native state. Final native cycle counts imply a partial additional chunk; these cycle-equivalent bounds are not accepted as a checkpoint or exact victory/error timestamp.

| Arm | Last full valid game s | Final cycle-equivalent s | Valid sample rows | Resets | Unique non-NFG / NFG | Hack | Home GB | Complete-chunk host time |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| 0-off | 85,500 | 85,666.8 | 475 | 14 | 98 / 46 | 23864 | 2,097,152 | 7,843.66 s |
| 0-on | 83,700 | 83,718.8 | 465 | 15 | 98 / 64 | 28071 | 4,194,304 | 8,856.792 s |
| 126-off | 87,300 | 87,401.8 | 485 | 14 | 98 / 48 | 24524 | 4,194,304 | 8,437.96 s |
| 126-on | 86,940 | 87,103.8 | 483 | 14 | 98 / 47 | 23540 | 4,194,304 | 7,863.924 s |

All four runner logs contain the exact Jest timeout marker `Exceeded timeout of 9000000 ms`. All final results contain one native error with the same helper path and message, 0 subscribed runtime error records and 0 console errors. There is **no** explicit `NATIVE_ERROR` timestamped marker in any of the four logs; the precise first API error time is not recoverable from them. Native cycle-equivalent partial progress is not substituted for missing state. All last valid checkpoints still show BN2, SF2 level0, no native transition. Do not compare final cleanup cash/hack values or claim the timeout occurred at those bogus game timestamps.

## Real milestones and matched comparison

Observed native game seconds (except exact first augmentation-reset event timestamps):

| Milestone | Seed0 off | Seed0 on | Seed126 off | Seed126 on |
|---|---:|---:|---:|---:|
| First actual augmentation reset | 11,802.803 | 10,745.804 | 10,587.203 | 11,723.204 |
| 4S | 39,240 | 36,000 | 50,040 | 52,920 |
| NMI | 46,440 | 49,500 | 51,120 | 53,820 |
| RedPill | 68,040 | 65,160 | 69,120 | 66,600 |
| Daedalus:joined | 79,380 | 76,500 | 81,180 | 79,920 |
| Daemon:ready | 83,880 | 81,540 | 85,140 | 84,960 |

Treatment first reset is 1,056.999 s earlier for seed0, 1,136.001 s later for seed126. NMI is 51m and 45m later respectively. 4S is 54m earlier in seed0 but 48m later in seed126. Nevertheless the treatment reaches Red Pill 48m and 42m earlier, Daedalus join 48m and 18m earlier, then daemon-ready 39m and 3m earlier. All four achieve 12 gang members, 4S, NMI and eventually 98 distinct non-NFG installs. Distinct trajectories and repeated-reset transients mean a larger liquid wallet at one unmatched endpoint is not a win condition.

Selected **matched, valid** game clocks from the durable journals (off / on), cumulative native hacking income in billions:

| Seed | Game s | Installs | Unique non-NFG | Hack | Home GB | Cumulative hacking $B |
|---|---:|---|---|---|---|---|
| 0 | 50,400 | 5 / 6 | 31 / 37 | 395 / 381 | 2,048 / 2,048 | 79.53 / 124.11 |
| 0 | 72,000 | 9 / 10 | 60 / 70 | 978 / 1359 | 4,096 / 8,192 | 339.47 / 888.44 |
| 0 | 83,700 | 13 / 15 | 96 / 98 | 9052 / 28071 | 1,048,576 / 4,194,304 | 307375.97 / 3088306.91 |
| 126 | 50,400 | 5 / 5 | 28 / 29 | 511 / 445 | 2,048 / 2,048 | 83.74 / 62.53 |
| 126 | 72,000 | 9 / 9 | 61 / 58 | 952 / 988 | 2,048 / 4,096 | 272.11 / 266.41 |
| 126 | 86,940 | 14 / 14 | 98 / 98 | 23667 / 23540 | 2,097,152 / 4,194,304 | 2349187.16 / 3023082.87 |

At 14h seed0 on +56% cumulative hacking with six vs five installs and more distinct augmentations; seed126 on −25% cumulative hacking and no 4S or NMI yet at matched 14h. At 20h seed0 on still has substantially more persistent progress; seed126 pair is closer but mixed. At seed0's last common 23h15m the treatment already meets daemon hacking requirement while control does not. At seed126's last common 24h09m both are daemon-ready, with equal 14 resets and 98 unique non-NFG levels. Do not rank actual completion by these proxies when the identical final API failed in all four.

## Diagnosis and bounded next work

Pinned [native validateBitNodeOptions](https://github.com/bitburner-official/bitburner-src/blob/5b36fe243bf74d3b667a9224f3a8579e61b24f28/src/Netscript/NetscriptHelpers.tsx#L936-L971) checks `options.sourceFileOverrides instanceof Map` before validating entries and constructing its native JSONMap. Frozen autopilot's actual helper at [autopilot.js](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/blob/1d1801781bb07547f666c695f31efa9d3bb204e2/autopilot.js) constructs `{sourceFileOverrides: new Map()}` in a compiled native worker. The external Node ESM worker and Jest/jsdom engine use distinct intrinsic constructors. That is a concrete plausible runner realm defect: the worker's genuine Map can fail the engine's realm-specific `instanceof` while the same parameter is valid in a shared browser realm. The previously passing clock/seed gates did not exercise this native destruction API at all.

A separate, bounded actual compiled-worker fixture [52418475075](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52418475075) is testing host-map reproduction vs worker import of the actual engine Map constructor, actual BN2→BN1/source credit/new native reset/callback, and rejection of non-Map/invalid entries. Synthetic daemon eligibility in this *fixture only* is not a completion benchmark. No full trajectory rerun is justified until actual API acceptance is proven; do not loosen validation or grant victory in instrumentation. No retained complete native save exists in these comparison artifacts; sampled game states/reset histories cannot reconstruct the exact late trajectory by themselves.

### Separate late CPU-heavy throughput limit

Per-arm last completed 180-game-second timing record, direct artifact audit:

| Arm | Game window s | Async native advance wall s | Process CPU s | Observe+journal ms | New compiled modules | Workers before→after |
|---|---|---:|---:|---:|---:|---|
| 0-off | 85320–85500 | 1225.957 | 1240.726 | 91.411 | 0 | 6869 → 6478 |
| 0-on | 83520–83700 | 1377.679 | 1394.701 | 4.970 | 0 | 7071 → 6106 |
| 126-off | 87120–87300 | 1014.642 | 1028.010 | 24.586 | 0 | 6916 → 6369 |
| 126-on | 86760–86940 | 1003.632 | 1016.909 | 5.616 | 0 | 5580 → 7645 |

These chunks ran at approximately 0.13–0.18 game seconds per host-second, versus short-window candidate figures previously 115–151× over 3.5h. Aggregate full observed conversion was approximately 9.45–11.06×. Actual async timer advancement accounts for >99.99% of measured last-chunk wall time; observe/journal is only 5–91 ms, and compiled module count is zero. Process CPU roughly equals the advance elapsed host time (may exceed elapsed because process CPU is aggregated), so this is not the former near-idle real 1-ms timeout overhead. Worker counts are in the thousands. The `PERF_TIMING` records delimit the costly phase as **native advance with active worker workload**; they do not prove which internal engine/API, worker callback execution, worker startup/RAM evaluation, or promise/timer callback operation dominates. Zero newly compiled modules rules out new ESM compilation as the immediate explanation in those final chunks, but not worker launches using already compiled scripts.

Smallest next fidelity-preserving optimization: fix the known native Map realm acceptance and terminate promptly at real victory, eliminating wasted post-error high-worker progression. Then, only as needed for long multi-node testing, use bounded actual Node CPU sampling during high-worker native windows and count actual worker start/stop, timer callbacks and engine update invocations (not change them); compare with a repeat at equal game clocks. Reduce runner overhead only after stacks identify it, retain one actual virtual callback/promise yield, actual APIs and real game strategies. Existing snapshots are not full native continuations: a future checkpoint/resume would need a deliberately measured complete engine + persistent script/worker state, seeded RNG, virtual clock and timer schedule restoration with exact subsequent trajectory parity before use. For now uninterrupted bounded runs and valid incremental journals, or separate actual victory events, are the defensible path. No speculative batched/disabled gameplay, gifted victory, or unverified partial-state restart.

Next runner-only correction after proof: bind compiled worker `Map` to the actual engine/Jest realm constructor (like existing Date/Math binding) without changing the engine's `instanceof` or sourcefile override logic; check exact earlier 3.5h native regression digest again. Independently guard cleanup game-time observation against real-clock restoration/invalid seconds, preserve valid journals, and timestamp/stop true terminal native errors instead of waiting until wall cap. Keep actual victories distinct from readiness, error, and censoring. No production script changes, no private save, no merging.


### Follow-up: realm defect experimentally confirmed

[Run 52418917943 / proof job 162149556733](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52418917943/job/162149556733) passed four actual compiled native-worker fixture processes. The initial narrow attempt 52418475075 stopped before API because the genuine worker calculated 34.6GB RAM against native 32GB fresh home; the single narrow retry grants fixture-only 128GB launch admission. Real competitive progression receives no such grant.

- Unbridged actual worker: constructed `[object Map]`, worker own `instanceof Map` true; native API-returned Map is not instance of worker realm constructor. Exactly the same native `sourceFileOverrides must be a Map.` error; BN2 and SF2=0 unchanged, no callback.
- Bridged actual worker: the exported worker Map points to the exact engine/Jest constructor. Both maps satisfy same-realm `instanceof`. Exact native destruction succeeds, BN2→BN1, SF2 0→1, lastNodeReset 1767225600000→1767225600200. Actual native callback sees that new node/reset/credit, zero errors.
- Bad non-Map object still produces native Map-type error and no credit/transition; actual bridged Map with invalid BitNode 99 still produces native sourceFileOverrides entry validation error and no credit/transition. Thus the bridge does not weaken validation, simulate victory or alter game logic.
- The corrected runner-side opt-in and safe clock/error guard were prepared on separate branch `bitnode-completion-map-retry` (bridge commit `73c2ca5327aae85e2ae99bc7222de62695a2ebea`, summary/manifest updates through `f683df117ba42ac479f2f7818245925c3503604a`). No expensive four-arm repeat launched. The separately approved sequence pilot uses the compiled-worker bridge and is gated on actual same-node/cross-node callback fixtures and no-gift native startup. Earlier competitive outcomes remain non-victories.
