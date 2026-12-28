# Sleeve startup-economy pilot (2026-12-28)
Status: isolated experimental controller, not merged, not tested in live browser/autopilot yet. Exact official Bitburner v3.0.2 source-harness commit 5b36fe243 (see full SHA from corp repository benchmark manifests); baseline user repository experimental commit 41edd286d992b0a5bb24b0edd737414f876648a7. Source save Nite-Corp-BN3-20261228-0600-post-NMI-6ffa42b8.json.gz, SHA256 3fd778221645cc4b95ce0f69d128dd28a27b902da58830bb47268048db18ea0f; not included here.

## Native simulation
- Official test environment initializes Player, actual saved Source File profile, actual sleeve count/memory; official enterBitNode performs fresh reset, including its BN10 additional sleeve and reduced initial shock/sync.
- Exact controller main() and original helpers.js loaded in Jest. Actual generated temporary helper script content runs through native WorkerScript/NetscriptFunctions API and RAM checks; execution adapter only provides scheduling, prompt refusal, print capture, bounded virtual sleep and helper execution. No model-generated money, karma, reputation or experience. Each 200ms cycle processes native player and sleeve work, then updates native skill levels. Native session RNG seeded; no live game UI, network, other services, gang creation, casino, hacking, stocks, corporation or autopilot baseline execution. 1 TB home for script RAM permits helper execution; actual script main measured 2.6 GB, peak 9.2 GB in recorded scenarios. Native runtime scheduler overhead not calibrated.
- Fresh BN uses actual initial state; `ready` scenario intentionally initializes shock=0/sync=100 for comparisons of already recovered sleeves, and `partial` intentionally reinstates old shock/sync. Cash supplied in training scenarios is separately recorded; it is not simulated sleeve income. Optional faction membership and concurrent player work are explicit scenario conditions. No claim that NMI is acquired or gang unlocked by these short trials.
- Data files named final-* include exact controller SHA and minimum observed personal cash. Other result files are exploratory, including an intermediate policy with the training overdraft problem and an initial harness without player work processing; do not attribute those intermediate outcomes to the final candidate. Baseline is unchanged across both harness editions.

## Changes
- Opt-in `--startup-cash-target 300000` runs money-maximizing crimes before synchronization/recovery until wallet target first reached, then returns to normal immediately. Does not act in zero crime-money BN8, does not replace explicit manual dashboard assignment or forced crime, protects target reserve from training/augmentation thereafter. Decision and tradeoff: native cash is not scaled by shock/sync but native karma is sync-scaled and XP shock-scaled. The startup cash phase therefore postpones sync deliberately, and is useful only as a fallback to faster sources. It neither replaces casino/infiltration nor accelerates them if they already supply target cash.
- Previously the sole default follow-player sleeve was excluded from general faction work even with no player work to follow. Allow it to do suitable general faction work after follow-player branches.
- Optional `--priority-faction "Tian Di Hui" --priority-faction-rep 75000` makes one sleeve prioritize that joined faction until observed rep target, after sync and planned shock recovery (subject to special/gang faction restrictions, manual overrides and explicit crime). Uses existing 60-second rep cache, so overshoot possible. Native NMI base requirement is 75,000 reputation and $550M, but actual current augment pricing depends on BN and queue. NMI itself is not obtained in these tests.
- Training reserve: v3.0.2 source ClassWork, LocationsMetadata and Work/Formulas establish Powerhouse gym $2400/s and ZB course $1600/s. Prior script estimated $12000/sec for existing gym tasks while ignoring new tasks and studies. Candidate reserves an entire potential 2400/s assignment for each sleeve per loop, accounts for shared $200k travel and augmentation spend before assignment. Live scheduling delays and concurrent external debits can still cause reserve deviations; no claim of hard atomic reserve across all scripts.

## Reproduction
Place `test/jest/SleevePilot.test.ts`, `test/jest/sleeve-pilot-scripts/` and `jest.sleeve-pilot.config.cjs` in the official source-harness checkout, install dependencies, then use `SLEEVE_PROFILE`, `SLEEVE_OUT`, `SLEEVE_BN`, `SLEEVE_SEED`, `SLEEVE_MODE`, `SLEEVE_VARIANT`, `SLEEVE_SECONDS`, `SLEEVE_ARGS`, `SLEEVE_CASH`, `SLEEVE_FACTIONS`, `SLEEVE_PLAYER_FACTION` environment variables. See recorded start and args in JSON. Example:
```
SLEEVE_PROFILE=/absolute/path/to/source-save.json.gz SLEEVE_OUT=/absolute/path/to/result.json \
SLEEVE_VARIANT=candidate SLEEVE_BN=3 SLEEVE_SEED=12345678 SLEEVE_SECONDS=7200 \
SLEEVE_ARGS='["--startup-cash-target",300000,"--training-reserve",0]' \
./node_modules/.bin/jest --config jest.sleeve-pilot.config.cjs --runInBand --runTestsByPath test/jest/SleevePilot.test.ts
```

## Key findings
| Comparison | Baseline | Candidate |
| --- | --- | --- |
| BN3 fresh, one sleeve, 2h | no sleeve income, $1262 wallet | $300k sleeve income; target reached in 57m47s, 58m17s, 65m43s over 3 seeds |
| BN10 fresh, two sleeves, 2h | no sleeve income | $300k sleeve income; target in 11m11s (one seed) |
| BN8 fresh, $250M native startup | synchronization | synchronization retained, no zero-income crime detour |
| BN3 ready, joined TDH, priority disabled, 15m | 0 TDH rep, $600k income | 100.970 TDH rep, $0 income (objective changed from idle cash to useful rep) |
| BN3 ready, actual concurrent player CyberSec, sleeve TDH priority, 15m | not measured | 197.689 CyberSec rep plus 100.970 TDH rep; no work interruption |
| BN3 ready, $1262 initial, normal training/karma, 15m | -$2338 ending | $62 minimum/ending, same karma -24 |
| BN3 ready, $5M supplied, 2h karma training | -$2.692M net sleeve cash, karma -1320 | no-training baseline alternative +$3.746M net / karma -999; cash-first baseline alternative +$12.383M / karma -330 (different objectives) |

Fresh one-sleeve startup is not sufficient corporate financing; for the actual profile, full native synchronization from 1% at ~.001%/sec consumes ~27.5 game-hours. For all strategies, the relative value of delaying synchronization depends on concurrent progress and node/multipliers. Do not blindly enable cash-first; use only when startup cash is genuinely the limiting factor and faster sources cannot procure it. Training strategy should be benchmarked for gang karma over longer horizon versus net cash impact.

Supplemental ready-sleeve BN3, $5M supplied, 12 game-hours, one sleeve: training + Homicide achieved karma -23,490 and ending cash $85.43M vs crime-only Homicide karma -17,100 and cash $69.13M. Training spent heavily early, minimum wallet $112 in the tested zero-reserve scenario; protect user-selected reserves, and do not infer actual gang eligibility or fresh-sync speed from a hypothetical ready sleeve.

Primary native evidence Library archive Sleeve-Startup-Economy-Native-Pilot-20261228.zip; supplemental Sleeve-Karma-12h-Native-Benchmark-20261228.zip. Candidate flags are opt-in; budget/idle-follow fixes apply without requiring new cash target. No live autopilot release.
