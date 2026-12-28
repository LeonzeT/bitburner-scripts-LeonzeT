# Native BitNode completion trial — 2026-12-29

[Workflow run 52349407426](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52349407426), commit 1d1801781bb07547f666c695f31efa9d3bb204e2. Native v3.0.2 pinned 5b36fe243bf74d3b667a9224f3a8579e61b24f28; compact file ESM adapter; synthetic SF1/4/10=3, no user save/gifts, same strategy except first-install budget toggle, casino/Go/infiltration/corporation/Bladeburner excluded. Two contrasting previously observed seeds, not holdouts. Auto-destroy enabled exclusively in this isolated synthetic run; target actual transition to BN1, native SF2 credit and new node reset. Gate passed 600 game seconds/3000 cycles and journal shape, not an actual end-node transition.

All four jobs reached the 150-minute Jest host-time cap (9,000,000ms), not the planned 24h game ceiling. None completed BN2; no Daedalus join, Red Pill, or eligible daemon root/required hacking level observed. Last complete native samples right-censor each arm; no final error counters available. Job logs show timeout, zero NATIVE_ERROR markers (not proof of all error counts). Summary succeeded. [Artifact](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52349407426/artifacts/18081929772).

| Seed | Budget | Last game clock | Resets | Unique non-NFG | NFG level | Home GiB | 4S first sample | NMI first sample | $100B liquid first sample |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 0 | off | 15h 39m | 7 | 47 | 27 | 4096 | 10h 39m | 12h 3m | 15h 30m |
| 0 | on | 14h 6m | 6 | 33 | 29 | 4096 | 10h 45m | 12h 30m | not observed |
| 126 | off | 14h 0m | 6 | 37 | 23 | 2048 | 13h 45m | 11h 18m | not observed |
| 126 | on | 17h 24m | 8 | 53 | 29 | 2048 | 10h 51m | 14h 27m | not observed |

Exact NMI times: seed0 off 43380s vs on45000s (+27m); seed126 off40680s vs on52020s (+3h09m). 4S seed0 off38340s vs on38700s (+6m); seed126 off49500s vs on39060s (-2h54m). $10B liquid seed0 off28620s/on18180s, seed126 off39960s/on36540s. More early cash and earlier 4S in one pair did not imply faster NMI. Seed0 control alone reached $100B liquid at 55800s; its counterpart was censored earlier, so this is not a matched comparison.

## Matched 14 game hours (50,400s)

| Seed | Budget | Resets | Unique non-NFG | NFG | Home GiB | Hacking level | Cumulative hacking $B | Liquid $B | Gang | NMI |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 0 | off | 6 | 39 | 24 | 2048 | 386 | 108.02 | 0.02 | 12 | yes |
| 0 | on | 6 | 33 | 29 | 4096 | 252 | 125.86 | 0.00 | 12 | yes |
| 126 | off | 6 | 37 | 23 | 2048 | 278 | 99.51 | 0.00 | 12 | yes |
| 126 | on | 5 | 29 | 23 | 2048 | 430 | 77.67 | 15.24 | 12 | no |

At 14h treatment seed0 had +16.5% cumulative hacking, double home RAM, but six fewer unique augments and lower current hacking level; seed126 had -22.0% hacking income, eight fewer unique augments, one fewer reset, no NMI yet, equal RAM. Both pairs' control reached NMI earlier. Do not compare final wealth across unequal time or current stats immediately after differing resets. At censored endpoint seed126 treatment had 53 unique augments over 17.4h, while control stopped at 14h with 37; that is not a demonstrated advantage at equal game clocks.

## Interpretation

Do not promote the early-budget pilot as a universal whole-node speedup. It is not a validated completion winner. Later trajectories differ from the earlier three-install trial despite same pinned source and seeds (e.g. control seed0 first reset 10369.4 vs 10741s before); long-run deterministic parity across harness variants/hosts cannot be assumed. Preserve this distinction rather than pooling results. Native gang reached 12 in all arms, and all four did obtain NMI and 4S eventually. Repeated resets trade current hacking level, wallet, and unique augmentation progress for persistent stats. Next step is the independently queued CPU profile to improve faithful throughput, then a targeted milestone-aware policy experiment with control, varied seeds and holdout. No strategy changes or retries were started here.
