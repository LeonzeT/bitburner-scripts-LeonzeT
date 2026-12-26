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
- Explicit reputation-only (or adaptive with `--infiltration-curated-only`) targets remain:
  The Red Pill, CashRoot Starter Kit, Neuregen, BitWire, Synaptic Enhancement
  Implant, Neurotrainer I, Neural-Retention Enhancement, Cranial Signal
  Processors - Gen I, DataJack. Configure via `--infiltration-priority-augs`.
  Uncurated reputation mode also discovers other affordable hacking/rep upgrades.
- Default **adaptive**, after NMI is installed, instead reads faction-manager's
  actual desired augmentations, priority order, providers, donation eligibility,
  omissions and already approved NeuroFlux levels. It chooses the next action
  to minimize estimated time to a *worthwhile ordinary install*, rather than
  cycling separate fixed reputation and money target lists.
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


## Install ETA planner (post-NMI adaptive)

The ordinary faction manager emits a timestamped install-planning snapshot in
`/Temp/affordable-augs.txt`. AP verifies the reset and purchased augmentation
list, refreshes actual prices, rep requirements, prerequisites and faction
reputation, and samples net liquid wealth/passive rep at 10-second or longer
intervals. Casino and infiltration earnings are excluded from passive income;
verified redeemed rep is subtracted from the next faction sample. Net
liquidation value matches the ordinary manager (unless `--ignore-stocks`).
Existing Daedalus, ordinary install, protected work, gang-rush, and UI/reset
safeguards remain authoritative. NMI retains its original protected campaign.

A bounded beam search explores prerequisite-compatible batches across joined
factions, using the ordinary manager's price multiplier and purchase ordering.
Already queued augs and currently approved NF filler count toward the *same*
regular and early quick-install thresholds as the actual installer. A
configured milestone is also a valid batch. Priorities break ties within a
bounded ETA window, instead of holding a materially faster valid install
forever. Donation-eligible providers compare real donation costs with rep raids;
the planner itself never donates or buys normal augs. It does not create an
unbounded NF grind or alter the ordinary manager's 4S NF guard.

For any batch, find the smallest feasible time T such that the sum of raid
seconds for remaining faction rep and cash, after projected passive gains, is
at most T. This is the continuous forecast; the first decision compares actual
discrete raid rewards, travel, shared market recovery, and passive completion.
Wait when passive income fills the need without enough benefit from a raid;
re-evaluate after each result. The ordinary purchase and install workflow is
unchanged and can run between every raid. With stale or missing manager data,
give it time to refresh before allowing the former bounded opportunistic cash
fallback. Forecasting only: this is not a guarantee of perfect global
optimization or of future income. Candidates are bounded by joined access,
conservative difficulty and 15 floors.

Inspect `/Temp/infiltration-install-eta.txt` for current batch, action, budget,
passive rates, thresholds, ETA, and market. Specific company/reward preview
rejections trigger a 5-minute exclusion (doubles on repeat, capped at 30 min),
shared by the ETA and opportunistic adaptive cash schedulers. Other interruptions
retain the ordinary 2-minute global cooldown but do not penalize a particular
company. Diagnostics: `/Temp/infiltration-install-rejected.txt` and
`/Temp/infiltration-install-last-failure.txt`. No cooldown is permanent.

Tested numerical cases and actual mocked Autopilot integration:
```
node tests/infiltration-install-eta.mjs
node tests/infiltration-reputation.mjs
node tests/infiltration-adaptive-controller.mjs
```
The ETA planner's continuous estimate is checked against analytic results; tests
also exercise discrete cash/rep switches, passive wait, manager snapshot
validity, queued thresholds, purchase order/prerequisites, common-faction rep
reuse, alternate providers, cooldown and ordinary reset arbitration. The
previous fresh-node NMI live verification applies to its preserved subsystem,
not to this new planner, which has not yet been verified in a complete live
BitNode through multiple post-NMI resets.

## Company navigation regression
Live Bitburner 3.0.2 displayed the company Noodle Bar under a changing title
(e.g. Toodlu Bar, Noodoe Bmp). The exact company name remained the city map
accessible label. The old exact heading test sent the worker back to City
although Infiltrate Company was available. The managed worker now remembers
the exact map-marker selection, verifies the returned company view, and
independently checks the canonical infiltration state before Start. It also
bounds failed transitions, pauses on unrelated game dialogs, and reports
the selected company and navigation error in its telemetry. Tests reproduce
the altered title and verify no raid starts at an unexpected company.

## Timing failures and post-install risk
A late Slash/guard stage formerly relied on polling the model's phase every
15ms. Slow browser timers could miss the 250–800ms distraction window. The
worker now subscribes to the game's actual stage-update event and only sends
the normal space action in the verified distracted phase. It unsubscribes on
completion/exit, continues to use the normal game result, and never presses
during setup or alert. A real failure records the observed floor and stage;
the exact informational infiltration-hospitalization alert can be closed,
not arbitrary dialogs.

Autopilot releases the UI on a failure and resumes ordinary work. Verified
gameplay failures temporarily exclude the company for both rewards (rather
than merely its selected payout), allow re-planning after 15s, and impose a
10-floor safety cap for five minutes (5 floors on repeated gameplay failure).
A rejected payout preview gets a 30s scheduler delay and reward-specific
company cooldown; missing telemetry or unrelated UI gets the previous 120s
global backoff. Company cooldowns are bounded and expire.

Every managed target is tested against current stats after the last reset,
the final floor's difficulty (starting difficulty + floors/50), and whether
current HP can survive a single mistake (3 × starting security, halved by
SoA - phyzical WKS harmonizer). The late-floor ceiling is 3.35 for up to
6 floors, 3.15 for 7–10, and 3.0 for 11–15. The worker also validates the
live model's final difficulty before pressing Start. Ordinary casino
bootstrap uses its own short, more permissive threshold and health check.

The post-NMI planner samples actual aggregate combat/charisma and max-HP
growth during ongoing controlled crime/gym/class work, discards samples
across aug resets or activity changes, and estimates how long a higher
yield company would take to unlock. It can wait briefly for verified
productive existing training if the estimated resource completion is
materially faster, but does not force an unmeasured gym loop or replace
manual work. Unsafe company diagnostics include the required aggregate
stats and HP. These are conservative forecasts, not guaranteed times.

## Post-NMI background work
A managed raid previously preserved an existing crime/faction action but did
not start one if the player was idle. The scheduler now fills only confirmed
idle time after NMI and after obtaining its UI lease. It prefers a useful,
joined, unfinished faction in the selected install batch, then compares
faction work types: prefer combat/field XP when the reputation rate stays at
least 75% of peak. Formulas.exe gives actual rates; otherwise v3.0.2 relative
reputation formulas and current skill multipliers provide an approximation.

If no useful rep target can be worked, short crimes are ranked by expected
weighted combat/charisma XP per second, including the game's 25% experience
on failure and actual crime chance, not hardcoded homicide spam. The crime
limit is 10 seconds or half the planned raid duration. If Formulas.exe is
available and local gym training would yield at least 20% more weighted XP,
a short gym job may be selected instead, within 0.1% of unreserved liquid
cash ($1M maximum). No travel for gym work independently of the raid and no
gym cost if rate/cost data is unavailable. Existing WFF no-crime/no-studying
and crime-priority choices and active Bladeburner protection are respected.

All such jobs start unfocused. A short-lived record binds the exact work
signature and AP/raid worker PIDs. Consecutive raids reuse the same useful
job, so skills/rep and partial crime progress are not needlessly reset.
A successful raid permits a 90-second inter-raid gap; a failed raid permits
30 seconds. An uninterrupted campaign is capped at three minutes, then
ordinary faction automation gets a handoff opportunity. Existing work is
only switched when the current install batch no longer needs that faction,
or a useful faction target becomes available during fallback training.
A pending ordinary installation or strategic milestone yields the claim;
a failed new launch cleans up only its newly created job. The faction
worker is not relaunched during the short retention window. Initial
pre-NMI behavior and existing/manual activities are not replaced.
Exact-match and cycle-count checks avoid stopping a possibly manually
restarted action; a stale or pre-reset claim cannot authorize a later stop.
No unconditional idle-crime fallback was reintroduced to work-for-factions.js.
Each RAM-dodged background operation uses its own immutable helper filename;
repeated work checks and starts no longer emit overwrite warnings. See
/Temp/infiltration-background.txt while a raid-owned job is active.

## Ordinary faction worker and gang-provider progression
The legacy work-for-factions gang filter assumed every augmentation offered
by a gang was effectively already available. With a 98-augmentation gang
catalogue and only 22 owned augmentation types, it could strip the same
augs from every ordinary faction and incorrectly mark all as complete.
Managed infiltration mode now keeps ordinary and gang providers available;
only actual owned augmentations (and explicit user skips) remove normal
targets. Standalone unmanaged behavior retains the original option. The
scheduler passes the existing disable-gang-only-provider flag and upgrades
an already-running tagged faction worker that lacks it. Incomplete provider
caches are refreshed rather than interpreted as empty lists.

After NMI, normal invite and gang-unlock priorities remain in force. If
there is a fresh, same-reset ETA batch with an already-joined actionable
rep deficit, the worker can fill it using a competitive faction work type.
When no normal useful work remains, a managed fallback checks real remaining
desired reputation targets, otherwise chooses short crimes by expected
combat/stat XP (or money rate once combat stats/HP are mature). It rechecks
priorities every 15 seconds, re-scores crime rate periodically, and doesn't
restart an unchanged job or grind an arbitrary 1,000 karma. It preserves
different existing jobs, respects no-crime, no-focus, invite-only, active
Bladeburner/grafting protections and the managed infiltration UI lease.
Income and infiltration controllers remain independent; a background action
is not a reason to block an otherwise worthwhile money raid.

## RAM accounting (BitBurner v3.0.2)
The game's static RAM estimator charges some ordinary identifier names
as Netscript calls. Internal raid-planner travel costs and hacking/share
estimates use unambiguous identifiers (`travelCost`, `hackingSkill`,
`shareMultiplier`), not names shared with expensive game APIs. This is
a naming-only change to the formulas; the travel fee still reduces the
estimated spendable budget. NEXUS uses one DOM global, `document`,
and its standard `defaultView` for the same React/viewport access,
rather than paying separately for `window` and `document`.
The measured candidate costs on v3.0.2 were 3.35 GB for Autopilot,
3.10 GB for work-for-factions, and 27.85 GB for the dashboard UI,
versus 9.85, 5.60, and 52.85 GB respectively. These are one-thread
static costs, not the peak including temporary helpers and workers.

## Shortcuts and the ordinary install countdown
The NEXUS Shortcuts infiltration panel routes a selected company and reward
to the native direct solver, rather than the old external WebSocket/Python
automation. The requested raid can queue briefly (up to two minutes) while
an earlier AP raid owns the UI. A manual controller holds its own cooperative
lease, will not take over a protected activity, and only pauses the exact
tagged AP faction controller when compatible. The existing background game
action continues unfocused with NMI. The panel reports each outcome and can
cancel only the selected manual request. Manual requests yield to an active
augmentation install countdown.

In adaptive mode after NMI, the ordinary augmentation countdown permits
worthwhile same-city raids before the final 45-second safety window, when
the pending purchase reserve is covered. It favors the extra augmentations
a single raid can unlock, then meaningful additional purchase money if
more desired augmentations or NeuroFlux remain available. No travel or
new paid work is started for these optional raids. Launching one fixes
the original install deadline; it cannot extend the countdown. At the
cutoff, AP releases or stops its exact optional raid worker and gives
installation priority. A short quick-install timer naturally has no raid
window. Diagnostics: /Temp/infiltration-install-countdown.txt and
/Temp/infiltration-install-window.txt.

## Idle-cash fallback diagnostics
/Temp/infiltration-adaptive.txt includes the last plan, measured passive
income, actual launch/defer reason, exact blocking controllers and confirmed
worker result (or launch/payout failure). Under a cooperative UI lease the
cash fallback waits up to ten seconds for already-running periodic readonly
faction-manager, backdoor, and short-lived work helpers to finish. It does
not interrupt them or purchase/install, grafting, or unmanaged controllers.
A longer operation yields and retries; a tagged managed controller is
paused only after hard conflicts are ruled out, and normal automation can
resume afterward. A city or safety change while preparing triggers a new
plan. Rejecting one company does not disable all alternative cash raids.
