# Native three-install matched trial — 2026-12-29

## Scope and reproducibility

[Workflow run 52330749938](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52330749938), isolated `bitnode-actions-pilot` branch, workflow commit `71b6eb80722052f2fc1145a725651f3ca250894d`. Native Bitburner v3.0.2 pinned `5b36fe243bf74d3b667a9224f3a8579e61b24f28`; compact file-backed ESM adapter; fresh synthetic BN2 with SF1/4/10 level 3; same seeds, strategy and code except `early-aug-budget-pilot` flag. No user save, fixture rewards, gifted resources, live deployment, main merge, or paid service. Headless exclusions: casino, infiltration, Go, corporation, Bladeburner. Stop after observing three actual native augmentation resets plus 15 game minutes, 12 game-hour ceiling, 90-minute Jest/95-minute shell cap, 110-minute job cap. Native `Player.lastAugReset` changes are recorded with actual reset timestamp and next-tick observed time (difference <=0.2s). Displayed tables use observed time. Last sampled observations are at 180s intervals; not exact stop clock.

## Contract regression

Both actual native contract submission gates passed all five IP fixtures on first attempt and zero console errors, including the previously failing input. Native fixture reward $375M each was isolated from progression. The source change was only returning a string array instead of an unquoted comma-delimited string in the legacy solver, commit `289cc5ff97ed7ed339fb021cf72eff804741f9b5`. See [regression report](CI-IP-CONTRACT-REGRESSION-20261229.md).

## Results: native resets

| Seed | Pilot | First | Second | Third | End state |
|---:|:---|---:|---:|---:|:---|
| 0 | off | 2:59:01 | 5:48:18 | 8:25:47 | pass |
| 0 | on | 2:59:06 | 5:04:10 | 7:25:42 | pass |
| 42 | off | 2:45:35 | 4:50:41 | 7:16:12 | pass |
| 42 | on | 2:05:04 | 4:50:19 | 7:42:41 | pass |
| 84 | off | 3:03:45 | 6:10:44 | censored | right-censored at 8:45:00 |
| 84 | on | 2:45:16 | 4:54:24 | 7:11:46 | pass |
| 126 | off | 2:54:43 | 5:06:31 | 7:11:37 | pass |
| 126 | on | 3:15:23 | 5:58:14 | 9:03:08 | pass |

Treatment minus control: seed 0 third reset **1:00:05 earlier (11.88%)**, seed 42 **0:26:28 later (6.07%)**, seed 126 **1:51:31 later (25.84%)**. Seed 84 treatment finishes third at 7:11:46; control had two resets at its last sampled 8:45:00, giving an observed lower bound of 1:33:14 on the advantage at censoring, not an actual completed time. Therefore 7/8 hit the goal (4/4 treatment, 3/4 control), two faster and two slower including the censored pair, not evidence of universal improvement. The control timeout is a wall-clock/test limit (exceeded 5,400,000 ms); it is not a native gameplay failure or proof it could never complete. No blind retry. First-reset gains are mixed: seed 0 5s later, 42 40m31s earlier, 84 18m29s earlier, 126 20m40s later. Earlier two-seed measurements preceded the contract fix and are a separate experiment.

## Persistent progress at each reset

Each cell is unique non-NFG augmentations / NeuroFlux Governor level / home RAM GiB / pre-reset hacking level / cumulative node hacking income ($B). The full installed names and deltas, actual times, queue history, pre/post tick amounts are in the summary artifact and `NATIVE_AUG_RESET` logs. Counts are not interchangeable with quality.

| Seed | Pilot | Reset 1 | Reset 2 | Reset 3 |
|---:|:---|---|---|---|
| 0 | off | 7 / 1 / 256 / 235 / 0.93 | 10 / 9 / 512 / 275 / 5.00 | 12 / 18 / 1024 / 344 / 16.05 |
| 0 | on | 7 / 3 / 512 / 250 / 2.17 | 10 / 12 / 1024 / 317 / 11.24 | 13 / 20 / 1024 / 382 / 25.24 |
| 42 | off | 7 / 2 / 512 / 246 / 1.52 | 9 / 11 / 1024 / 282 / 6.36 | 12 / 19 / 1024 / 340 / 19.20 |
| 42 | on | 7 / 1 / 128 / 218 / 0.46 | 8 / 11 / 512 / 283 / 5.97 | 10 / 20 / 2048 / 354 / 25.29 |
| 84 | off | 7 / 1 / 256 / 235 / 0.80 | 8 / 11 / 512 / 296 / 6.26 | — |
| 84 | on | 7 / 1 / 128 / 224 / 0.60 | 13 / 6 / 512 / 269 / 3.74 | 14 / 16 / 1024 / 325 / 11.64 |
| 126 | off | 7 / 2 / 256 / 248 / 1.39 | 14 / 6 / 512 / 282 / 6.07 | 17 / 15 / 1024 / 349 / 16.46 |
| 126 | on | 6 / 5 / 512 / 262 / 3.04 | 14 / 8 / 512 / 280 / 6.74 | 14 / 19 / 2048 / 346 / 19.35 |

- Seed 0 treatment obtains BitWire earlier and ultimately Cranial Signal Processors Gen I, Wired Reflexes, CashRoot Starter Kit (starting cash advantage); 13 vs 12 non-NFG augmentations, 20 vs 18 NFG, equal RAM, third reset sooner.
- Seed 42 treatment gives up Social Negotiation Assistant and Nuoptimal Nootropic Injector compared with control, gets Synaptic Enhancement Implant and BitWire only by third in control as well; fewer unique augmentations (10 vs 12), 20 vs 19 NFG, 2048 vs 1024 GiB, later third reset. Initial 40m31s lead is lost.
- Seed 84 treatment has 14 unique augments and 16 NFG vs control's eight and NFG11 at censor; treatment gets Artificial Synaptic Potentiation and more Hacknet implants by second. Control had 1024 GiB and $7.86B cash plus liquidatable holdings at its last sample; no third reset observed, not necessarily poor overall progress.
- Seed 126 treatment has only NFG additions on third install and lacks Artificial Synaptic Potentiation, Cranial Signal Processors Gen I, Neurotrainer II and Wired Reflexes relative to control, but gains INFRARET Enhancement. Higher RAM (2048 vs 1024) and NFG (19 vs 15) do not erase the much longer time and reduced unique augmentation diversity.

## Common game-time checkpoint (7h)

All eight have two resets at 7h. A matched clock removes the unequal elapsed-time bias of comparing final income at different third resets. Cash is not net wealth; liquid includes stock liquidation. Dollar values in billions.

| Seed | Pilot | Hacking level | Home GiB | Node hacking income | Node total net | Cash | Liquid | Gang members |
|---:|:---|---:|---:|---:|---:|---:|---:|---:|
| 0 | off | 236 | 512 | 5.35 | 0.43 | 0.16 | 0.16 | 8 |
| 0 | on | 355 | 1024 | 18.10 | 2.69 | 2.17 | 5.66 | 8 |
| 42 | off | 327 | 1024 | 15.11 | 5.41 | 4.04 | 5.97 | 8 |
| 42 | on | 322 | 512 | 13.56 | 1.02 | 0.60 | 5.31 | 8 |
| 84 | off | 212 | 512 | 6.30 | 0.98 | 0.00 | 0.00 | 8 |
| 84 | on | 316 | 512 | 9.81 | 1.41 | 0.77 | 5.53 | 8 |
| 126 | off | 342 | 1024 | 14.37 | 3.11 | 2.20 | 6.16 | 8 |
| 126 | on | 214 | 512 | 6.82 | 0.40 | 0.02 | 0.02 | 8 |

Cumulative hacking at hour 7: treatment wins seed 0 (3.39x) and 84 (1.56x), loses 42 (0.90x) and 126 (0.47x). Across four runs summed income is $48.29B vs $41.12B (+17.4%), dominated by seed 0; not a reliable general speedup. At third-reset endpoints treatment has higher cumulative hacking income in the three completed pairs, but seed 42 and 126 had more game time. All seven finish around 15–18 sampled minutes after third reset; seed 0 and 126 treatment had 9 gang members vs controls' 8, others 8. The gang creation sampled milestone is identical within pairs (24 or 27 minutes). No arm showed NMI or Red Pill installed/queued, or full 4S stock access, in the observed journals. This experiment is not a completed BitNode.

## Terminal evidence and next step

All seven finished runs report zero script/console/native errors. Seed 84 control timed out at Jest cap (5423s elapsed test including reporting); its journal and partial reset history are preserved, but complete error counters/milestones are unavailable. Summary job passed. [Summary artifact](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52330749938/artifacts/18071412499). [Censored control job](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52330749938/job/161849601522).

Recommendation: keep flag experimental, do not merge or declare a BitNode speedup. The evidence supports examining the reset decision, augmentation composition and payback/capital allocation across cycles, particularly seed 126's NFG-only third reset. Before more sweeping tuning, establish a native end-to-end progression milestone protocol (NMI, 4S, Red Pill, actual node completion where feasible), measure at equal game clocks, include matched seed holdouts and use a sufficiently bounded runner. Keep corporation experiment separate. No more runs were started in this checkpoint.
