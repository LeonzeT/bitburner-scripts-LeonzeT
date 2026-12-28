# GitHub Actions native-engine pilot — 2026-12-28

[Run 52299440691](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52299440691), head `ef645bbd5309b4ce5c917d52a6dd473e880350a3`; native engine v3.0.2 pinned `5b36fe243bf74d3b667a9224f3a8579e61b24f28`. Generic synthetic SF1/4/10 level 3 profile; not a player's save. No live or main-branch changes.

## Verified results

- Smoke succeeded on GitHub Ubuntu (Node 24): native worker clock 1,000 ms exactly for both Date and performance, deterministic RNG sample 0.6030684576835483. Jest 1/1 passed in 15.618 seconds. Smoke artifact 18050253989 (4,270 bytes).
- Every comparison installed 180 scripts and emitted the same native RAM catalog, including autopilot 3.55 GB and daemon 4.25 GB. No HACK_SAMPLE lines followed in any job. All four were terminated by the configured external 70-minute shell timeout (exit 124), not a reported environment disconnect or an observed game-engine assertion. No measured game-time sample, purchase, reset or matched strategy outcome is available; neither success nor failure of the economic strategy is established.
- All artifact uploads succeeded, independently of comparison process exit status.

| Seed / policy | Job ID | Artifact ID | Size | Last verified harness event |
| --- | ---: | ---: | ---: | --- |
| 0 / off | 161742940717 | 18055009437 | 1344 | RAM catalog, 12:57:42 UTC |
| 0 / on | 161742940719 | 18056851396 | 1344 | RAM catalog, 12:57:55 UTC |
| 42 / off | 161742940745 | 18055209128 | 1345 | RAM catalog, 12:57:55 UTC |
| 42 / on | 161742940816 | 18057725224 | 1345 | RAM catalog, 12:57:43 UTC |

Artifacts expire January 4, 2027; journal absence established from logs and upload counts (three files per comparison), not downloaded ZIP inspection. GitHub-hosted execution and evidence preservation worked as infrastructure. The larger native workload stalled somewhere after catalog generation and before first three-minute sample; the exact substep or cause remains unverified.

Next diagnostic recommendation: add test-only before/after markers and initial journal sample around config application, native worker launch, and virtual-time advancement. Run a short single arm with a bounded host timeout and inspect exact stall point rather than repeating four long runs. Hold strategy code constant; only after the startup diagnostic succeeds compare the matched policies. The synthetic source-file selection differs from earlier authorized private-profile runs, so absolute timings are not directly comparable.
