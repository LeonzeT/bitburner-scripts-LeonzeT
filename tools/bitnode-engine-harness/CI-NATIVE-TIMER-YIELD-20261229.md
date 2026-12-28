# Native timer yield diagnostic and candidate fidelity — 2026-12-29

## Verdict

The isolated runner-only immediate-yield patch removes the measured real 1-ms timer scheduling overhead. The four matched native 3.5-game-hour tests and every validation/summary job succeeded with no reported runtime, console, or native errors. Full measured gameplay-loop host speed improves by **10.17× (control) / 9.76× (traced)**. The most expensive 540-game-second post-reset window improves by **21.62× / 18.27×**, respectively. The same number of async continuation callbacks ran in the traced 900-game-second interval, preserving virtual-clock progression at the sampled checkpoints.

**Fidelity qualification:** all six pairwise comparisons of the four arms agree exactly on the same first 66/70 selected gameplay checkpoints, and all four have the exact same first augmentation reset event. But the last four samples differ, sometimes materially; original-vs-original runs also diverge. Do not equate faster execution with fully deterministic gameplay or use the isolated candidate as a validated replacement for long strategy/completion benchmarks yet. Investigate existing late-stage seeding variance and repeat a native holdout before promotion. No production/gameplay script changes or merging.

## Pinned test and evidence

- Engine official v3.0.2 commit `5b36fe243bf74d3b667a9224f3a8579e61b24f28`; Jest 29.7.0 / Sinon fake-timers 10.3.0 from its lock file.
- Original trace workflow commit `cb9e4daed632d79f6afa1af43de65b3bf809e50c3`, [run 52381597415](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52381597415). Gate 162023268674, trace 162023977092, control 162023977181, summary 162035082101.
- Candidate one-line guarded patch [777a9dc](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/commit/777a9dc47df56cf1b981ac4b24dd7a6431280a76), workflow commit `0cab756f887a6a6c3c82c8b0d3e2de0133a0049a`, [run 52381898002](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52381898002). Clock 162024294632, startup/timer gate 162024295200, trace 162024963103, control 162024963207, summary 162026698263.
- All arms use fresh synthetic native BN2, SF1/4/10=3, seed 0, budget enabled, 12,600 game seconds (63,000 native cycles), 180-second checkpoints and identical strategy. No real player save.
- Each comparison job logged 70 HACK_SAMPLE records and one NATIVE_AUG_RESET. Summary artifacts are runner-timer-summary and runner-immediate-summary. Performance figures below are sums of actual advance/observe/journal host monotonic timings, not npm/setup/checkout wall clock or elapsed CI job duration.

## Mechanism and direct timer evidence

Sinon `doTickInner` yields to the real host event loop after each virtual timer callback to permit native promise processing. Its pinned source captures `const originalSetTimeout = _global.setImmediate || _global.setTimeout;` [source](https://raw.githubusercontent.com/sinonjs/fake-timers/v10.3.0/src/fake-timers-src.js). jsdom lacks the preferred immediate primitive; the fallback schedules a real Node 1-ms timer through Window.setTimeout. The baseline trace gate observed 4,690 real Timeout:1 callbacks during 540 simulated seconds (2,700 native cycles), each with zero virtual advancement. Candidate modifies only the disposable dependency after npm ci, checks exact version and a unique anchor, and substitutes `require("node:timers").setImmediate` for the *real host continuation*. Opt-in `HACK_HOST_YIELD_IMMEDIATE=1`; one yield per virtual timer remains, no batching, no native API or user-script replacement.

The candidate exact worker clock probe passed: Date.now from 1767225600000 to 1767225601000 after ns.sleep(1000), new Date timestamp 1767225601000, performance.now delta 1000, RNG smoke value 0.6030684576835483. Startup/real immediate timer gate passed.

Matched traced interval 10620–11520 simulated seconds (900 seconds / 5 chunks):

| Signal | Original | Candidate |
|---|---:|---:|
| Host interval wall time | 760.143 s | 43.886 s |
| Actual host continuation type | Timeout:1 | Immediate:0 |
| Continuation created/fired | 693,037 / 693,037 | 693,037 / 693,037 |
| Continuations with zero virtual advancement | 693,037 | 693,037 |
| Summed continuation host wait | 750.671 s | 37.050 s |
| Summed continuation callback time | 10.305 s | 7.144 s |
| Virtual wait / advancement inside continuation | 0 ms | 0 ms |
| Separate reporter Timeout:100 callbacks | 759 | 44 |
| Separate Timeout:60000 callbacks | 8 | 0 |

Sampled real async-hook registration stacks: 2,704 registrations match original jsdom Window.setTimeout → fake-timers doTickInner:1321 → nextPromiseTick:1373; the candidate has the same 2,704 sample origins through node:timers setImmediate and the identical Sinon call sites. Five initial tickAsync origins (line 1411) in each arm; other samples from Jest reporter timers and baseline jsdom housekeeping. Continuation wait fell 20.26×; whole traced interval 17.32×; the 100-ms reporter and 60-s housekeeping waits overlap and should **not** be summed as exclusive wall time.

## Performance

| Game seconds | Original control → candidate | Speedup | Original trace → candidate | Speedup |
|---|---:|---:|---:|---:|
| 0-540 | 10.15 s → 4.75 s | 2.14× | 7.85 s → 4.51 s | 1.74× |
| 3600-4140 | 7.29 s → 2.75 s | 2.66× | 6.53 s → 2.49 s | 2.62× |
| 10800-11340 | 606.20 s → 28.04 s | 21.62× | 597.73 s → 32.72 s | 18.27× |
| 0-12600 | 1090.60 s → 107.27 s | 10.17× | 1066.90 s → 109.32 s | 9.76× |

Full original measured game/host conversion 11.55× / 11.81× versus 117.46× / 115.25× candidate. Post-reset 10800–11340 conversion 0.89× / 0.90× versus 19.26× / 16.51×. CPU rose in some candidate windows as expected when moving from idle waiting to actual computation; this is a measured CI comparison, not a promise of desktop or future whole-node conversion.

## Gameplay fidelity (same seed, all four arms)

Read all HACK_SAMPLE and NATIVE_AUG_RESET records directly from raw completed comparison job logs. Compared the same 29 selected fields as `summarize-runner-profile.py`: seconds, cycles, cash, hack, hackingIncome, skills, karma, factions, factionInvitations, installed, queued, lastAugReset, resetHistory, activeWork, workDetail, affordableAugs, earlyBudget, sleeves, nodeIncome, stock, hashes, purchasedServers, homePrograms, gang, rooted, homeRam, homeUsed, cashSources and nodeProgress. Objects compared by canonical sorted key order, arrays in recorded order. No numerical tolerance or fields removed.

| Arm A | Arm B | Exact common samples | First differing game second | Full reset equal |
|---|---|---:|---:|---|
| baseline control | baseline trace | 66/70 | 12060 | yes |
| baseline control | candidate control | 66/70 | 12060 | yes |
| baseline control | candidate trace | 66/70 | 12060 | yes |
| baseline trace | candidate control | 66/70 | 12060 | yes |
| baseline trace | candidate trace | 66/70 | 12060 | yes |
| candidate control | candidate trace | 66/70 | 12060 | yes |

All exact through 11880 s (3h18m). Full first purchase 10742.2 s, actual reset 10745.804 s (2h59m05.804s), observed 10746 s. Same 10 purchased augmentation levels (Speech Enhancement, Hacknet Node CPU Architecture Neural-Upload, BitWire, Synaptic Enhancement Implant, Hacknet Node Cache Architecture Neural-Upload, Hacknet Node NIC Architecture Neural-Upload, Neurotrainer I, NeuroFlux Governor level 3), same 8 unique installed augmentations, same pre-reset cash $226,748,197.04225639/hacking 250/home RAM 512/gang 7, same post-reset cash $1,262/hacking 1/home RAM 512/gang 7; same exact pre/post income snapshots. All final arms remain BN2 with one reset and identical installed augmentations, no NMI/Daedalus/Red Pill, faction work Netburners and 8 gang members.

Final 12600-s outcomes (money columns are game dollars; cumulative node totals are not cash balances):

| Arm | Cash | Hack | Cumulative hacking | Cumulative Darknet | Purchased / rooted servers | Home RAM GB | Gang |
|---|---:|---:|---:|---:|---:|---:|---:|
| baseline control | 52.793M | 191 | 2201.992M | 42.196M | 7 / 48 | 512 | 8 |
| baseline trace | 34.885M | 190 | 2200.961M | 0.001M | 5 / 46 | 512 | 8 |
| candidate control | 34.884M | 190 | 2200.961M | 0.001M | 5 / 46 | 512 | 8 |
| candidate trace | 78.279M | 214 | 2262.779M | 21.719M | 10 / 80 | 512 | 8 |

Original control final $52.793M vs original trace $34.885M; candidate control $34.884M vs candidate trace $78.279M. Candidate control versus original trace has **exact same** final cumulative hacking $2,200,961,195.44397, same hacking 190, post-reset cycle hacking $32,066,914.227157608, 5 purchased, 46 rooted, same available programs and RAM. Wallet cash difference about $411; stock liquidation-adjusted difference about $62,890. Candidate trace got additional SQLInject/Formulas by 12240 s and ended at hacking 214 with 10 purchased/80 rooted, so late progression difference is not immaterial. Original control differs too: end hack191, 7 purchased, 48 rooted. Candidate trace is the better-performing arm here, but this is not evidence that the runner improves strategy. Hacking income, cash/reinvestment and programs respond to late-phase randomized rewards. Candidate trace not universally superior or proven faithful by high speed.

### Localized late-stage repeatability investigation

At 11880 s all four arms have $20,262,641.056410424, hacking 147, cumulative hacking $2,168,895,804.425666, zero Darknet income and no DarkscapeNavigator.exe. At 12060 s all four have hacking 156 and DarkscapeNavigator.exe, the same cumulative hacking as at 11880 but very different Darknet income: original control $22,696,926.98, original trace $284.51, candidate control $0, candidate trace $21,718,530.78. Charisma, karma, stock and cash are also differing; additional divergence follows. The common first differing sample and high/low outcomes in both runner types indicate an existing seed/repeatability issue, not a demonstrated systematic candidate timer bias. The first 11,880 seconds, including the measured post-reset timing windows, are unaffected in the selected states. The exact cause is not yet isolated.

A concrete **source-level lead**: this harness statically imports native Engine and dependencies before installing its deterministic Math.random inside the test body (lines 179–181, in `BitNodeProgressionPilot.test.ts`). The compiled worker realm is also clock/RNG-bound, but the pinned game's [Darknet API probe](https://github.com/bitburner-official/bitburner-src/blob/5b36fe243bf74d3b667a9224f3a8579e61b24f28/src/NetscriptFunctions/Darknet.ts#L320-L340) imports Lodash shuffle and returns `shuffle(out)` for the neighbor list. The [pinned engine lock](https://github.com/bitburner-official/bitburner-src/blob/5b36fe243bf74d3b667a9224f3a8579e61b24f28/package-lock.json) specifies Lodash 4.18.1. Its source [captures nativeRandom = Math.random at initialization](https://github.com/lodash/lodash/blob/4.18.1/lodash.js#L1536-L1545), [baseRandom calls that captured function](https://github.com/lodash/lodash/blob/4.18.1/lodash.js#L3919-L3927), and [shuffleSelf uses baseRandom](https://github.com/lodash/lodash/blob/4.18.1/lodash.js#L6803-L6820). The game crawler's worker iterates dnet.probe results, and native [cache reward selection](https://github.com/bitburner-official/bitburner-src/blob/5b36fe243bf74d3b667a9224f3a8579e61b24f28/src/DarkNet/effects/cacheFiles.ts#L45-L70) consumes Math.random and produces money, stock, or other rewards with a karma cost. A pre-import RNG capture can bypass the harness's post-import seeded assignment, change order-dependent rewards and subsequently diverge through purchasing/hacking. This is a plausible, source-supported seed leak, **not an experimentally demonstrated causal explanation** yet. It should be instrumented independently before any alternate timer is promoted.

## Next controlled step

1. Preserve these runs as immutable evidence and isolate the native test-side RNG initialization order. Confirm whether the captured Lodash randomness escapes the intended generator; use an actual native probe repeatability fixture across separate processes, and record game reward/neighbor ordering around 11880–12060 s without replacing the game mechanics.
2. If confirmed, apply a guarded runner-only deterministic pre-import initialization (or an equivalent scoped binding retaining actual Lodash algorithm), and verify same-seed repeats with the original host timer independently before changing the candidate comparison. Check any other RNG sources or host-order dependence revealed by the trace. Do not suppress real game errors or simply disable Darknet to make parity pass.
3. Re-run matched original/candidate comparisons and at least one holdout seed across reset(s). Compare gameplay checkpoints, reset decisions, errors, aggregate timing and native clock/probe checks. Only after acceptable repeatability relative to native baseline promote the immediate-yield mechanism for full-node experimental benchmarks. No runtime game-script modifications are required by the timer result.
