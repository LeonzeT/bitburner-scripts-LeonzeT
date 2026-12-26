# Augmentation-targeted infiltration pilot (Bitburner 3.0.2)

Opt in on a separate experimental branch; stable and bootstrap branches are unchanged.
Stop the old automation before syncing so already-running scripts don't retain old code.
Back up your game first; the intended behavior includes normal augmentation resets.
```
run sync.js infil-reputation-pilot
run autopilot.js --infiltration-mode adaptive
```
Alternatively use `--infiltration-mode reputation` for augmentation targets and the
casino seed only, without general post-NMI cash raids. Autopilot persists this
option through augmentation and BitNode resets. Both modes require SF4 for
automated reputation scheduling; the original seed mode works without SF4.

## Policy
- Casino startup still takes precedence.
- NMI is the first target. Select a joined faction selling it with the lowest
  remaining reputation and normal work eligibility; gang membership does not
  hide NMI at other factions. Prioritize Tian Di Hui invites when not yet joined.
- Select a suitable company across cities, accounting for travel and rate of
  reputation gain and market demand; confirm actual in-game previews. Maximum
  15 floors and a conservative modeled difficulty ceiling. Select and verify
  the exact faction in the victory dropdown. Re-read live reputation after each
  run. Never assume a payout, buy blindly or join a city faction as a side effect.
- Protect NMI's live price from discretionary spending; if reputation is
  sufficient but cash isn't, sell information for money instead. When both
  conditions are met, purchase NMI directly and launch normal ascend to install,
  subject to existing reset protections (grafting, Daedalus, near-4S, BN10 etc).
  Do not simply queue it indefinitely. Other eligible priorities are rep-only
  and feed the normal purchase/install planner.
- Default explicit targets: The Red Pill, CashRoot Starter Kit, Neuregen, BitWire, Synaptic Enhancement
  Implant, Neurotrainer I, Neural-Retention Enhancement, Cranial Signal
  Processors - Gen I, DataJack. Only target joined providers with all prerequisites
  and present affordability. Set `--infiltration-priority-augs` to configure the
  list; owned and already-rep-qualified targets are skipped. Once these have
  no useful reachable goal, discover other presently affordable hacking or
  faction-rep stat augmentations from joined providers and prioritize smallest
  remaining rep requirement. NeuroFlux is excluded. Use `--infiltration-curated-only`
  to disable automatic extra discovery.
- General adaptive cash raids are disabled until NMI is actually installed.
  Tagged faction management is briefly paused, while existing faction/crime/
  company work continues in the background. Hacking, HWGW, stock trading and
  gangs are not killed for raids. A not-yet-joined Bladeburner waiter may be
  briefly paused; active Bladeburner, grafting, custom faction controllers and
  conflicting UI operations defer. BN8 remains excluded. Normal ascend, as
  before, stops scripts and liquidates stocks at a reset.
- After gang membership, managed faction worker no longer endlessly commits
  Homicide only to idle; explicit requirements and gang-rush crimes are retained.
- Read `/Temp/infiltration-priority.txt` for the chosen goal and company,
  `/Temp/infiltration-last.json` for the actual last worker result, and
  `log.autopilot.txt` for resets. Failed raids back off for two minutes;
  a successful NMI pursuit delays an ordinary reset for at most 20 minutes.

## Verification
```
node tests/infiltration-reputation.mjs
node tests/infiltration-bootstrap.mjs
node tests/infiltration-adaptive-controller.mjs
node tests/infiltration-adaptive-sim.mjs
node tests/early-income.mjs
node tests/direct-infil-model.test.mjs
```
Controller paths are tested with mock Singularity APIs, including an
anonymized BN2-like snapshot and exact simulated voucher redemption. Game
model tests exercise eight official 3.0.2 game classes (6400 trials). These
are not a complete live SF4 installation/ascension test.

## Live worker smoke test
The published worker (1cc5e0d) completed two NetLink Technologies raids in the
disposable official v3.0.2 browser game, with all 12 floors successful and
HP unchanged at 10/10. Aevum reputation increased from 0.042 to approximately
1,151 and then 2,285. Money remained unchanged; the second run kept the
existing Aevum hacking-contract work and skill gains active. The actual
dropdown selection, reward trade and subsequent same-faction redemption
were verified. The current user's own save was not imported or modified.
The live browser lacks SF4; the full automatic purchase/ascend path therefore
remains integration-tested with mocked game APIs, not yet live verified.
The repository-wide module check links all 128 scripts; its unrelated
corporation fixture still fails because its mocked `ns.args` is undefined
(the same failure exists at the prior baseline).

## NMI campaign coordination update
The ordinary faction worker used to be paused for individual raids and could
restart in the normal AP pass between raids, changing work, city, focus, and
the reward target. NMI now has one renewable, bounded UI reservation across
consecutive raids and market cooldowns. AP does not relaunch its tagged faction
controller during that campaign, and daemon defers competing UI scripts.
When safely taking over an auto-assigned activity, AP assigns background
work to the chosen NMI faction with focus disabled (unless a company job or
gang-rush crime should be preserved). Hacking, stocks, gangs and other
unrelated background scripts remain running. A completed raid hands UI
ownership back to AP before the next scheduling pass. Any failed/blocked raid,
infeasible target, protected activity, or elapsed 20-minute campaign releases
ownership; ordinary automation resumes and future attempts use a cooldown.
After NMI, other raids remain opportunistic. Repeated-raid, cooldown,
background alignment, failure, expiry and purchase handoff regressions are
tested with mocked Singularity and the actual AP functions. The prior live
worker smoke test still applies; full live SF4 campaign coordination awaits
in-game confirmation.

## Reset arbitration and scheduler diagnostics
A live BN2 save exposed another deadlock: the normal planner reserved a
$6.096B augmentation batch while the NMI scheduler was waiting for daemon
warm-up. The NMI scheduler then refused to raid because an ordinary reset
was scheduled, despite the player holding enough cash to buy NMI and having
over half the required reputation. NMI now owns the augmentation-reset
decision as soon as its joined provider is identified. Pending **ordinary**
batch countdowns are canceled; the live NMI price stays reserved. This
priority persists through temporary UI blocks and the raid failure cooldown,
independent of the UI lease. It expires after a bounded 20-minute pursuit
with a normal-reset opportunity if the goal has not progressed. Ready NMI
purchases still proceed, and installation still observes reset safeguards.
Do not cancel an already-running ascend process.

The AP acquires the UI reservation *before* waiting for periodic UI jobs to
drain. Backdoor automation completes its current backdoor and reconnects
home, then yields rather than starting another while the lease is present.
Custom/manual UI controllers remain protected.

Read `cat /Temp/infiltration-status.txt` to see the last exact scheduler
decision, including the goal, plan, work, retry time, and blocking scripts
or reason. The regression fixture reproduces the anonymized saved values
(46,557 rep, $1.045B NMI price, $1.179B cash, $6.096B ordinary reservation,
daemon still warming up), verifies it cancels the normal batch and launches
a raid once the daemon is ready, and tests periodic-worker draining. The
full live SF4 installation sequence was subsequently verified (below).

## Fresh BitNode startup headroom
In the opt-in managed mode, after the casino milestone and before launching
resident controllers, a bounded home-RAM prewarm may spend up to 10% of current
cash for at most 512GB home RAM, preserving the NMI/current cash reserve.
This avoids a 32→128GB startup deadlock observed in a fresh BN2.3 live test,
where optional controllers occupied 99% of home and even the RAM manager
could not launch. The managed AP and daemon also leave explicit helper
scratch RAM, including room for faction automation. This is opt-in only,
with no change to off/bootstrap behavior or stock-only BN8. The RAM-manager
cap is optional (normal default unchanged).
Managed infiltration defers the exact faction-invitation popup using
"Decide later" (does not join, reject, or dismiss other prompts). The first
unmodified fresh live test recovered after the RAM starvation and earned
14.8k Tian Di Hui rep while maintaining background work, but demonstrated
that stale invitation prompts can obstruct subsequent raids. A successful
redeemed NMI raid renews the reset hold (up to a 60-minute absolute cap);
a slow fresh BN should not lose tens of thousands of rep to an ordinary reset
solely because the initial 20-minute timer ended. The separate UI campaign
still yields after its bounded lease window.

Second live fresh-BN2.3 run: a real `b1t_flum3.exe` transition starting from
$1,262 and level-one skills, using an independently created disposable test
save with representative SF levels. Autopilot completed the casino and
prewarmed home from 32 to 512 GB before daemon startup, spending $460.79M;
the normal RAM manager then reached 1 TB, and AP launched the tagged
Tian Di Hui-first faction worker without the prior helper-RAM deadlock.
The disposable run then automatically purchased and installed NMI and seven
other augmentation types (including NeuroFlux Governor), restarting AP with
adaptive mode retained. Exported save data confirmed the NMI reset after
1,424.6 seconds of in-game BitNode play (~23m45s), with no manual progression
before installation. The second casino bootstrap also completed. Informational
game popups were manually dismissed after installation for inspection.

Post-install inspection identified a priority collision: when gang-unlock
crime has priority over a subsequent non-NMI reputation goal, that goal
previously also blocked adaptive cash raids. The scheduler now permits
adaptive cash fallback while retaining the reputation target and all
existing background-work and UI safeguards. A regression test verifies the
fallback and confirms regular reachable reputation goals retain priority.
