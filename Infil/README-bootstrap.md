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
