# Autopilot infiltration bootstrap (experimental)
This branch adds an opt-in casino-seed acquisition method to Autopilot. The normal scripts and casino behavior are unchanged when infiltration is off.

## Test installation
```
run sync.js infil-autopilot-experimental
run autopilot.js --infiltration-mode bootstrap
```

If you are starting from a fresh game and have no sync script, first download the installer from this branch. Existing Autopilot processes should be stopped before synchronizing/restarting. Back up your game; this branch is based on stable revision a902282 and should not be used to replace later unrelated revisions without checking their changes.

Bootstrap triggers at the early part of an augmentation cycle if cash is below the existing casino goal ($300K normally, $100K in Aevum). The controller chooses a feasible short company in the current city, launches the 1.6 GB solver for one cash run, and holds UI coordination until the worker exits. The worker starts from Terminal/City, navigates automatically, verifies the live preview can cover the cash deficit, solves the games, and sells the reward. Autopilot then rereads player cash and uses the existing casino launch logic. No new Singularity requirement; if Singularity is available, the controller refuses to interrupt ongoing player work. It also refuses conflicting daemon, faction, or infiltration scripts, avoids BN8, and falls back to existing crime/hacking behavior when it cannot use infiltration. There is only one managed attempt per active Autopilot session.

The current bootstrap option is deliberately not an adaptive money/reputation scheduler. Repeated infiltration quickly reduces market demand; applications beyond initial seed money require a separate measured-payoff/idle scheduler.

To turn it off, run Autopilot with `--infiltration-mode off`. This is a string option and can be overridden without hand-editing the config. The stable branch remains unchanged.

## Tests
```
node tests/infiltration-bootstrap.mjs
node tests/early-income.mjs
node tests/direct-infil-model.test.mjs
```
The pinned model test downloads public official source if local fixtures are unavailable. The older broad check links all scripts, but currently fails on a pre-existing mocked corporation call lacking ns.args in both the untouched base and experimental branch.

## Live test (2026-12-26 UTC)
Tested the actual browser game version 3.0.2 (5b36fe2) on a disposable BN1 save after a soft reset, at level-1 stats, $1,262 and 8 GB home RAM. Installed the actual Autopilot, solver, policy, helper, corporation-import and casino/cleanup scripts from this branch.

1. Initial live test exposed City sidebar being a role="button" DIV instead of a native button. Corrected and retested.
2. Next test solved 5/5 floors at Joe's Guns, raised money to $4.718M, exited the solver, and reached the casino automatically. It also exposed a pre-existing low-RAM casino startup deadlock when Autopilot and casino occupied 6.75 GB together.
3. Final test of revision 9657820 (including the low-RAM handoff fix): Autopilot earned the infiltration cash, handed off to the casino, which completed its $10B target, and successfully restarted Autopilot. End balance $10.012B, HP 10/10. No manual City selection, travel, infiltration keypress, or casino input. The test only installed the dependencies needed for this handoff, so daemon launch afterward was intentionally not tested.
4. Actual game memory measurements: Autopilot 3.35 GB, direct solver 1.60 GB, casino 3.40 GB. On tight RAM the bootstrap mode relinquishes Autopilot after verified casino launch, allowing the temporary casino startup helpers to run. The existing casino completion mechanism restarts it.

All new scenario tests, existing early-income regression, and 6,400 randomized official-source minigame model simulations pass. The updated manifest includes 126 entries, with 125 JavaScript files linked. Steam/live personal save and later faction work are not verified.
