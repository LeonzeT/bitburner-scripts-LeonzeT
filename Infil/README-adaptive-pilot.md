# Adaptive idle infiltration pilot (Bitburner 3.0.2)
The bootstrap branch is separately tested end-to-end. This is a new, optional **pilot** for cash raids after the casino has been completed (or casino use disabled). It must not be assumed production-ready solely because the bootstrap controller passed. 

Mode `--infiltration-mode adaptive` also includes the existing bootstrap path and 8 GB casino handoff. In its post-casino phase it:
* Samples the actual money-source counters from ordinary background income. It excludes casino and infiltration windfalls, negative expenses, and requires two samples before deciding.
* Evaluates eligible, current-city companies of at most 15 floors against the exact published game's reward and market-demand formulas.
* Uses a conservative 45-second idle window estimate and a 30-second check interval, plus a minimum cash reward of $1M or 20% of the existing measured income rate for the estimated run time.
* Requires at least 32 GB home RAM, Singularity access to confirm no current player work, and no competing UI activity. It defers during augmentation or Daedalus priorities and in BN8. Unknown or outdated daemons are incompatible; Autopilot starts a cooperative daemon tagged with `--infiltration-ui-lease` when adaptive mode is requested. It waits until that daemon is mature and does not displace a running faction/backdoor/Bladeburner controller.
* Reserves the game UI via a short-lived PID lease and rechecks work immediately before dispatch. The daemon reads the lease before launching UI-sensitive optional helpers, including at a delayed retry, while hacking workers continue. When the solver exits the lease clears; stale dead-PID leases expire.
* Verifies actual market demand and the actual cash preview in the infiltration screen before Start. On an incompatible state it stops and returns control.
* Records the measured market demand and outcome in `/Temp/infiltration-last.json` and planning decisions in `/Temp/infiltration-adaptive.txt`.

Faction-specific reputation valuation is available as a pure model (rep/sec, capped at remaining desired rep), but automatic reward redemption for factions and interruption of a faction worker are **not implemented**. This mode cannot choose infiltration over existing player work without a future cooperative decision from that worker.

## Simulation
`node tests/infiltration-adaptive-sim.mjs` compares a fixed company's steady-state optimal repeat period against immediate reruns using the exact game accumulator: at each completed raid, floors are added as of the game-start timestamp; the accumulator decays at 0.02/s; payout multiplier is max(0,1-0.001*accumulator²).

306 cases varied six cities, five skill profiles and three modeled floor durations. The market-aware schedule won 100 cases, tied 206 and lost none over a modeled one-hour interval. This is a fixed-company model with specified durations, not measured game income, comparative global company-optimality, or a guarantee of no losses in live gameplay. Some fast cycles benefited from waiting; others should immediately repeat when already slower than the optimal period.

| Scenario | Immediate $/h | Market-aware $/h | UI time saved |
|---|---:|---:|---:|
| Joe's Guns, 10.5s per run | $891.10M | $948.76M | 567s |
| Joe's Guns, 15.5s per run | $891.93M | $891.93M | 0s |
| Alpha Enterprises, 18s per run | $1.970B | $2.288B | 810s |
| NWO, 78s per run (50 floors; out of initial pilot floor bound) | $93.394B | $93.394B | 0s |

The adaptive planner uses the formula-derived optimum rather than trying to maximize raid speed at all costs. The actual solver previews demand to protect against untracked manual infiltrations and model uncertainty.

## Tests
```
node tests/infiltration-adaptive-sim.mjs
node tests/infiltration-adaptive-controller.mjs
node tests/infiltration-bootstrap.mjs
node tests/early-income.mjs
node tests/direct-infil-model.test.mjs
```
The adaptive integrated controller/lease cases are mocks executed using the actual control functions. The disposable browser save lacks SF4, so the complete adaptive scheduling path alongside a live SF4 daemon/faction manager is not yet verified. Keep this branch separate from the verified bootstrap branch and normal stable until that test can be completed.

## Actual worker smoke test (2026-12-26 UTC)
Downloaded the pilot worker from revision 7812283 into the disposable browser game (BN1, no SF4, HP 10/10). With a $1M minimum cash preview and 65% minimum demand, the worker navigated to NetLink Technologies from Terminal, solved all six floors and sold the reward. Its saved telemetry reported a $7.337M cash preview, 100% demand, six successful floors and 13.669 seconds from preview to completion. A second run with an intentionally impossible $1T minimum cash target returned to the city before starting, with zero completed floors and no HP loss. This verifies the worker's new preview and telemetry paths, not the live Singularity-based Autopilot/daemon coordination.
