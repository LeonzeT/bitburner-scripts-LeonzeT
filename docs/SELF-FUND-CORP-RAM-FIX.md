# Self-funded corporation startup RAM fix

This branch is based on the frozen validated in-game package. No main merge or live game change. The startup funding policy previously required enough *currently free* home RAM before deciding to found a self-funded corporation, but reserved RAM only for BN3 seed creation or an existing corporation. Competing native workers could refill RAM indefinitely.

## Changes

- `corp/ram-policy.js` separates physical home capacity, financially approved startup intent, and current free-RAM admission. A fresh, funded intent can hold RAM before launch; cash, actual reserve, higher priorities, disabled mode, and stale plans are guarded.
- `autopilot.js` plans based on physical capacity, publishes the startup RAM gap for existing daemon/HWGW consumers, invalidates a pending funding intent when augmentation, Daedalus, or casino priority takes over, and launches only after free RAM fits. The unchanged automatic economic planner can still decline a corporation that offers no projected payoff within its planning horizon.
- `corp/corp-round1.js` rechecks fresh same-node/same-reset funded status and live cash, while respecting an active augmentation install window. It does not demand extra free RAM from a founding worker that already occupies its admitted RAM.
- Updated deployment manifest. No changes to augmentation thresholds, hacking, gang, or corporation growth strategy.

## Verification

[Native and package regression, second run](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52378068473), workflow commit `1f8432441f8a3b5bbc78d7ddb759d7ed462a39e7`.

Package job 162011150438: regenerated all 152 manifest hashes with no diff, linked 151 scripts, passed installer/entrypoint mocks, existing native-forecast math tests, and funded RAM intent tests including cancellation/priority/cash/age/automatic-mode guards.

Native job 162011282420: synthetic fresh BN2 SF1/3/4/10 level3, native v3.0.2 pinned engine, 500B fixture cash, 32TiB test home, sleeping RAM holder uses all but about 100GiB for 120 game seconds. This is a deliberately supplied **isolated regression fixture**, not a fresh-game progression measurement or real user's save.

- 10s sample: actual native autopilot funded but waiting for free RAM (93 GiB free, 524.05 GiB necessary), gap 524.05 GiB and `launch:false`.
- 120s fixture holder exits; home remains 32TiB.
- 130s observation: real native corporation exists following actual self-funded creation. Test suite passed.
- The previous 1TiB test (run 52377679234, job 162009937010) reserved 524.05 GiB while crowded and actually founded a corporation at 20s, but failed the wait-until-holder assertion because ordinary home upgrades expanded RAM to 8TiB. Corrected the synthetic fixture only; no runtime changes between the two native gates.

## Installation

Back up the save and stop existing in-game automation after any pending augmentation install has resolved. Use the already-installed integrity-checking installer from home:

```
run sync.js corp-self-fund-ram-fix
```

Wait for **0 failed** before restarting. For intentional self-funded founding:

```
run autopilot.js --corp-mode self
```

Existing saved config is preserved; add any other desired flags explicitly if they aren't configured. Optional `--corp-growth-pilot --corp-q-focused` enables the previously isolated-tested integrated growth route, not required for founding. `--corp-mode auto` remains a conservative economic decision; `self` overrides that forecast but does not bypass active augmentation reserves, eligibility, or actual launch RAM constraints. Verify actual corporation creation in-game; synthetic regression is not confirmation of a live user-game outcome.
