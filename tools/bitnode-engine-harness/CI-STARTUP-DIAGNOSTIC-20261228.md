# GitHub-hosted startup diagnostic — 2026-12-28

[Run 52315276835](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52315276835), commit `066064e25beb52ca04b5c245f62dfadc0d6dfb84`, job 161795823232. Native engine v3.0.2 pinned as before. Same generic synthetic SF1/4/10 level 3, seed offset 0, budget policy off. 60 game-second target, one-second sampling, five-minute external limit. Diagnostic-only instrumentation; no changes to game strategies.

## Observed

- Initial native state recorded: game seconds 0, $1,262, hacking 1, 32 GB home, three sleeves. The initial observe, script installation, RAM catalog, and autopilot/stock/sleeve config application all completed.
- The actual native autopilot script RAM check passed (3.55 GB). `startWorkerScript` returned PID 1; launch completed. Worker logs were empty at that point.
- Last marker (14th): `{"label":"advance:begin","virtualNow":1767225600000,"elapsed":0,"step":1,"workers":[{"name":"autopilot.js","host":"home","logs":[]}]}`.
- No subsequent `advance:complete`, `observe:complete`, or `HACK_SAMPLE` appeared. External timeout exited 124 at 14:33:11 UTC. This is a timed-out first virtual-time advance, NOT a proven failure of worker creation, RAM, profile loading, or spending policy. No positive elapsed game-time sample verified.
- Artifact 18059625333, 3,933 bytes, uploaded successfully, digest sha256:8d899f5c246dafe3eafd1065d9dfce7b3577cc803d0dc8f6acd89f0527603583, expires Jan 4, 2027. Archive listing and logs verified, no ZIP content inspection.

## Next controlled diagnostic

The previous minimal native-worker clock smoke passed in the same CI environment, but the full native autopilot does not return from its first `jest.advanceTimersByTimeAsync(1000)` call, even when the sampling interval is reduced from 180 seconds to one second. Instrument separately: module compile/import start and completion, worker entry, first Engine update callback, and zero-time/200ms virtual timer advances. A minimal script sharing autopilot's import path versus a no-import control can discriminate between startup/import blocking and virtual-clock scheduling. Capture a bounded CPU profile or other stack evidence if the first advance blocks again. Avoid another four-arm/70-minute retry before establishing the exact mechanism. No strategy conclusions can be drawn from the startup stall.
