# Corporation funding and payout timing pilot

Experimental branch based on corp-adaptive-r3-pilot (4d6f7b5593344cd62ab576eb2c9aa989cc09d7d9). No user game changes, no main merge. Engine Bitburner 3.0.2 SHA 5b36fe243bf74d3b667a9224f3a8579e61b24f28.

## Why revise forecasting

Legacy auto funding expected a one-hour bootstrap, a half-hour ramp to $100B/s fixed operating profit and 30% ownership. Four matched genuine BN3 seed trajectories instead took 34.676–42.317 game-hours from corporation creation to IPO, then 5.367–6.386 game-hours to accumulate $1Q in player corporation income with capital surge mode7. Investment offers and corporation treasury are not personal income.

Native share accounting: seed-funded BN3 adds 500M investor shares to 1B original; after R1/R2/R3 fixed 100M/350M/250M sold and goPublic(0), owner has 300M/1.5B = 20%. Self-funded company costs $150B in player cash, has 300M/1B = 30% after identical rounds; 30% was not itself wrong for nonseed self-funding. BN3 zero-personal-cost seed launch remains immediate if eligibility and RAM/priority gates pass.

Native START payout formula: personal gross per cycle = max(0, operating-profit/sec * 10 * dividend-rate * owner-fraction), then power by CorporationSoftcap - 0.15 plus unlocked tribute deltas (0.05 Shady Accounting, 0.10 Government Partnership). Native charges corporation, not player, $500T and $2q for the respective unlocks. Four native replays instrumented 8,231 START cycles and matched historical milestones exactly; maximum payout formula relative error below 4e-14. Shady purchased 1.844–2.919h and Government 2.306–3.744h after IPO.

## Model and control

- corp/funding-curve-data.js compresses the four trajectories to 15-minute bins; half-log2 gross payout floor histogram, lower-quartile corporate cash/profit, native tax flags. Zero payout during private investment phase. Tax forecast only grants relief after native observed time plus conservative cash and 1-day incremental-payout affordability; no assumption of tax relief at startup. No double-count of company assets as personal income.
- Lower envelope of the four transferred curves controls auto funding. Median and upper estimate diagnostic only. At native BN3 seed bin endpoints, 93 checks and zero overestimates, ending cash estimate 83.7–87.0% of observed. Projection beyond earliest measured $1Q holds a conservative observed tail income rate, never exponential extrapolation.
- Cross-BN scenario transfer preserves actual live profile valuation, softcap, division availability and native tribute law. Conservative stress assumptions: lower valuation stretches the private/public timeline by 1/sqrt(valuation) and haircuts reference gross profit and cash by valuation. This is not an assertion of native mechanics or a measured speed on every BN: the authentic private/market path changes with funding/valuation. No automatic optimism for valuation >1. Root native independent BN1 and BN5 tests give additional direction; BN5/BN1 IPO ratio ~1.1375 for valuation .75, close to stress scaling 1.1547, but not a universal calibration.
- Compare corporation against hacking-only / host-first / split cash plans, actual $150B founding opportunity, observed income growth with 10-minute cap, candidate marginal host purchase, protected cash, and estimated income displaced by company worker RAM. --corp-ram-income-drag -1 (default) is an explicit sensitivity heuristic: half the maximum startup/public worker share of home RAM capped at 50%. Set 0–0.75 if informed by measured impact; all-source measured income is not necessarily hacking-only. Never present as exact realized income-loss.
- Existing --corp-hours 24 remains the planning window. The candidate correctly does not save for nonseed companies unless the lower-bound net advantage is positive within selected horizon. Explicit --corp-mode self still bypasses automatic economic forecast, but not availability/cash/RAM gates.
- Diagnostics include projected payout range, private/public timing ranges, forecast version, scenario stress factors, RAM drag and net advantage after startup/host consequences.

Example (200B cash, 20B protected, $100M/s measured income, 25% drag; representative sensitivities, not precise non-BN3 forecasts):

| Node | Legacy forecast crossover | Calibrated/stressed crossover | 24h auto |
|---|---:|---:|---|
| BN1 | 1.54h | 44.02h | No |
| BN2 | 4.69h | 45.32h | No |
| BN5 | 1.69h | 50.93h | No |
| BN6 | 5.92h | 103.01h | No |
| BN3 seed | immediate | immediate | Yes |

## Payout timing (optional experimental public flag)

--payout-timing-mode 0: existing capital surge policy unchanged.
--payout-timing-mode 1: retain profit until both tax unlocks or 1080 completed START cycles (~3 game-hours); then ordinary dividend policy resumes. Timer persists in /Temp/corp-payout-timing.txt keyed to BN reset+corporation name and capped at 1080. It counts observed normal START completions, not wall time; bonus-time/restart live behavior still needs browser validation.
--payout-timing-mode 2: raise payout to 50% when margin >55%, funds >=1T and no issued shares available. Not recommended after losing Q in both screened cases.
No change to default payout behavior, private acceptance floors or stock ownership; automatic private-to-public launch does not yet forward optional flag.

| Fixture | Default 1T | Mode1 1T | Default 1q | Mode1 1q | Default 1Q | Mode1 1Q |
|---|---:|---:|---:|---:|---:|---:|
| Fast480 | 36.287 | 36.873 | 37.456 | 37.148 | 40.364 | 40.181 |
| Adaptive0 | 40.012 | 40.401 | 41.609 | 40.698 | 44.078 | 43.492 |
| Adaptive1 | 43.720 | 44.378 | 44.889 | 44.595 | 47.739 | 47.414 |
| TA2 Adaptive42 | 41.745 | 42.376 | 42.967 | 42.667 | 45.812 | 45.531 |

Game hours from fresh. Mode1 wins all four at 1q and 1Q, zero loss cycles, all 18 verified routes, 20% owner shares; first 1T delayed 0.39–0.66h (corporation is unavailable to pay player earlier). Thus good optional Q-focused policy, not universal: if player needs first personal funds for another progression goal, keep normal payout.

Native resume check: first-hour zero-dividend checkpoint stored 360 cycles; 40s resume stored 364 with no payout, proving timer did not reset. Full resume reached Q43.595h vs uninterrupted 43.492h, no loss cycles and 18 routes. Final candidate mode1/mode0 replays match previous milestone/final objects exactly; native public manager RAM remains 707.25GB.

## Validation / limits

Seven existing and new corp offline test files pass. Funding sensitivity grid 720 cases, additional old/new comparison 540 cases. Legacy synthetic lifecycle simulation explicitly selects self-funded mode when testing private-stage debt/offer formulas (not auto funding gate). Exact native evidence, calibration generator, raw curves, derived results, source patches and checkpoint ZIPs stored separately; no browser/live autopilot testing. Native nonseed, lower valuation and tribute behavior must be re-evaluated against additional actual BitNode trajectories rather than extrapolation. No change to any main branch.
