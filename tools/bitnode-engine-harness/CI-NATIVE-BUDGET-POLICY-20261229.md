# Native early-augmentation budget policy experiment — 2026-12-29

## Question

Does the early-augmentation budget pilot improve actual native BN2 completion time, not merely early cash or readiness? Compare matched fresh seed0 and126, budget OFF vs ON. Original 52394007748 four arms reached Red Pill/daemon-ready but all stopped on native worker Map realm mismatch; no winner was established. Preserve that evidence separately. The [corrected runner full-node pair](CI-NATIVE-LATE-QUEUE-RESULTS-20261229.md) established exact actual transition, 453 full-state observations, 15 augmentation resets and final RNG, with 1.82x measured host processing gain when single scan is enabled. This strategy experiment holds that validated runner equal, not a simulator experiment.

## Immutable protocol

Workflow [bd0d70e](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/commit/bd0d70ee4084800ffe763edf3580c81b0b6f50b8) on isolated `bitnode-runner-timer-queue-pilot`. Candidate branch default-off optimization is explicitly enabled on every trial. Frozen game scripts and full native runner must exactly match prior completed trial e7143d75c5e48fec6e87138aff3eecebd1bc8f02 (Git diff gate excludes only workflow/report/new summary); engine v3.0.2 commit5b36fe243bf74d3b667a9224f3a8579e61b24f28, Node24. Actual existing autopilot.js entry, same fresh synthetic SF1/4/10=3 BN2 fixture. Preimport RNG, host immediate, Map realm bridge, terminal-error/clock guards, 180s observations, corporation off, casino/Go/Bladeburner disabled, same actual next BN1 config (auto destroy enabled), exactly one policy flag changes. No private save or donated game progress. Native 48h horizon, Jest150m/shell155m/job170m. One hosted runner at a time; ongoing sequence run remains untouched.

Three new arms: seed0 OFF, seed126 OFF/ON. Reuse the previously verified seed0 ON candidate from [52426830242](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52426830242), job162176320459, artifact18105772393 (ZIP sha256 c945d974fe5fd83328d4e8f784b93ffa6ebd338a55fc52e3453726f833d26dcd), only after frozen runtime and raw checkpoint/reset hashes exactly verified in preflight. Previously actual native BN2→BN1 occurred 81,531.2s, SF2 0→1, 15 resets, RNG2761249103; reuse NOT the older Map-error run, nor the older duplicate-scan control. This avoids repeating an already verified arm, but its host processing times are from a different run date/session; compare primary native time, not host wall as strategy metric.

Each newly executed arm journals actual native state/transition/error and carries explicit provenance receipt. Matrix fail-fast false so another match can run even if an earlier arm fails/censors; max-parallel1 avoids resource competition. Final summary verifies setup, error-free actual victory/SF2/reset credit, exact seed/artifact provenance. Compare native victory time only when both matched arms truly complete, no winner on censored or failed arms. Report individual actual reset time/count, last reset augmentation unique count and NFG level, sampled cumulative augmentation expenditure (not exact terminal spend), observed Red Pill, Daedalus, 4S, daemon-ready and liquid capital milestones; preserve common aligned checkpoints and distinguish actual reset/transition from sampled milestones. No synthetic gift, no fake post-state, no imputed victory on timeout. No production script/default change, no further sequence job.

## Result limitations

Two seeds cannot establish universal policy superiority; exact runner fidelity previously validated seed0 full route and seeds0/42 early progression; seed126 policy arms are independent native runs and no guarantee of exact old nondeterministic trajectories. Early policy-off/on is the only intentional gameplay variable. Cash, NF levels or augmentation counts at different native victory times are not equal-horizon comparisons: inspect common sampled intervals and report native completion as primary. The benchmark cannot verify the user's current Steam save or live UI; it runs actual autopilot entry and pinned native engine in a disposable synthetic environment.

## Terminal results — all four actual victories

[Run 52435113414](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52435113414), [summary162238020490](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52435113414/job/162238020490) emitted allFourVerified=true, pairedVictories=2. All arms provenance verified, native BN2→BN1 with SF2 credit0→1, no native/console/runtime errors. Three fresh arms plus previously audited seed0 budget-on result; no missing or censored outcome.

| Seed | Early budget | Native victory seconds | First actual augmentation reset seconds | Actual reset count | Ordinary unique augs at last reset | NFG at last reset | Sampled cumulative augmentation spending (T) / game seconds |
|---|---|---:|---:|---:|---:|---:|---|
| 0 | off | 83,780 | 11,802.803 | 14 | 98 | 46 | 8.999 / 83,700 |
| 0 | on | 81,531.2 | 10,745.804 | 15 | 98 | 64 | 23.802 / 81,360 |
| 126 | off | 84,979 | 10,587.203 | 14 | 98 | 48 | 38.510 / 84,960 |
| 126 | on | 84,957 | 11,723.204 | 14 | 98 | 47 | 3.956 / 84,780 |

Seed0 budget-on saved 2,248.8 native seconds =37m28.8s, 2.684% shorter vs off, first actual reset1,056.999s earlier. Seed126 budget-on saved only22 native seconds =0.0259%, while its first reset was **1,136.001s later**. Both observed victories are slightly faster with the pilot, but practically the second seed is a tie. Two seeds, no default promotion, no inference of one causal mechanism.

Sample-observed milestones (180s resolution):

| Seed | Budget | home64GB | 4S | Red Pill | NMI | liquid100B |
|---|---|---:|---:|---:|---:|---:|
| 0 | off | 8460 | 39240 | 68040 | 46440 | 71640 |
| 0 | on | 4860 | 36000 | 65160 | 49500 | 56160 |
| 126 | off | 8100 | 50040 | 69120 | 51120 | 74700 |
| 126 | on | 5760 | 52920 | 66600 | 53820 | 70920 |

First reset actual times are from the native augmentation event, not rounded milestone rows. Red Pill and 4S here are first **sampled** observations, not exact installation/purchase seconds. Last observed cumulative aug spending is not exact terminal or same-time spending; the row horizons differ and may straddle a reset. E.g. seed126 off row84,960 is post-final actual reset84,958.811, whereas on row84,780 precedes final reset84,938.946. Their final installed NFG levels are from full actual reset events (48 vs47), not sample NFG48 vs35. Seed0 on final NFG64 vs pre-final sample50, off46 vs34. Raw cash/spending compared across these different phase windows is misleading. The summary artifact preserves aligned common checkpoints, resets and per-arm milestones; even matched sampled time does not automatically equal matched progression phase. Do not equate all augmentation spending with NeuroFlux spending; no itemized purchase cost record establishes that. Distinct NFG counts/early reset times suggest hypotheses, not proof of cause.

## Recommended next small isolated experiment (not launched)

Hold the early budget ON on both sides as the exact existing native baseline; change **one existing config value** `install-at-aug-plus-nf-count` 12→16 (or matched default12 control) for two fresh candidate seeds0/126. This tests whether waiting for a larger NF-inclusive total before initiating ordinary resets is better than current policy, rather than forbidding NFG or changing ordinary augmentation selection/prices. No game/script modification required. Actual autopilot args default ordinary unique threshold8, total12; `Infil/install-eta-policy.js::installThresholds` reduces both thresholds over elapsed game hours (0.5/hour default), adds SF11 and floors at1. `autopilot.js` may still reset at unique threshold8 (adjusted), Red Pill, Daedalus donation/favor event, or separate quick-install condition (first20m, gang6/non-gang4), and its countdown extension formula also uses the inclusive threshold. Thus 12→16 affects the initial NF-inclusive reset threshold and the countdown response, not just NF cost or guaranteed reset interval; preserve other mechanics exactly.

Preflight: freeze exact tested game/runner revision, assert treatment config diff is one field (baseline manifest lacks it, source default12 verified), verify native code-unit threshold/quick/Red Pill controls, and verify candidate config survives actual native reset callback. Reuse provenance-verified existing budget-on seed0/126 arm artifacts if frozen runtime/config/seed/horizon match exactly, identical 48h/caps and true victory gates. Use one separate runner sequentially. Primary falsifiable result: actual native BN2→BN1 victory seconds per same seed, not amount of cash or NFG at arbitrary stopping point. Secondary: exact native reset timestamps/count, ordinary/NFG additions per reset, matched sampled affordability/spending/readiness, preserve special milestone exceptions and classify censoring. If both matched victories don't materially improve or result mixed, retain baseline pending more evidence. Require user decision before launch. This tests timing first; a subsequent purchase-allocation experiment should separately change NF purchase selection or budget, not combine both changes.
