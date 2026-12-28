# GitHub CI import / first-tick isolation — 2026-12-28

[Run 52317287259](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52317287259), commit `fbb2f75b83a54c349e2cbb7d81bca13eeafd54ce`. Native v3.0.2 pinned as previous tests. Same generic synthetic SF1/4/10 level 3, seed offset 0, budget policy off. Five game seconds per arm, five-minute external cap, separate zero-time and 200ms timer advances; opt-in diagnostic wrappers trace actual compiler imports/worker entry without changing strategy.

| Probe | Job | Imports started/resolved | Worker main entries/returned | Game sample seconds | Outcome |
|---|---:|---:|---:|---|---|
| No import | 161802720426 | 1/1 | 1/1 | 1, 2, 3, 4, 5 | PASS |
| Import-only (actual autopilot graph) | 161802719935 | 17/17 | 1/1 | 1, 2, 3, 4, 5 | PASS |
| Full autopilot | 161802720345 | 46/46 | 72/71 | none | exit 124 |

Both controls completed their first native engine tick, write/sleep assertions, and all 25 native cycles. The import-only arm successfully evaluated every actual autopilot dependency, including a 895,888-byte data URL for autopilot itself. Full autopilot also passed the zero-ms advance, evaluated all 46 started imports, invoked its own main, and launched sleeve, daemon, and generated helpers. It did **not** finish the first 200ms advance or reach the first engine tick. Last marker:

```json
{"label":"worker:main:entry","virtualNow":1767225600020,"name":"home/analyze-hack.js"}
```

This came immediately after that module evaluated and imported successfully; its first synchronous segment never returned a promise before the five-minute host timeout. The stall is thus localized to execution inside `analyze-hack.js` at 20 ms of virtual time, rather than a general import, native launch or timer failure. Exact statement within analyzer is not yet verified.

## Candidate explanation and next experiment

Synthetic starting inventory has NUKE.exe, no Formulas.exe. In the actual analyzer, `getRatesAtHackLevel` initially attempts Formulas API calls inside a per-server try/catch and only then falls back, potentially repeatedly provoking the native error path. Official engine `src/NetscriptFunctions/Formulas.ts` checks possession of Formulas.exe and throws an error when it is absent. On the data-URL-based test adapter, error formatting might be unusually expensive. This is a hypothesis, not proof.

Test analyzer directly in the same native fresh state, with matched arguments, default vs its existing `--disable-formulas-api` flag. Add bounded before/after markers at scan, getServer map, formulas-call and fallback phases. If the explicit fallback completes, test a narrow availability guard (check whether Formulas.exe exists before attempting calls), preserving existing fallback and allowing actual formulas when owned. Only then retry full autopilot for a short native interval; no four-arm long rerun until validated. The earlier smoke and import controls rule out general GitHub process persistence or module loading as the primary stall.

Artifacts (seven-day retention, remote metadata and logs verified): no-import 18058778998, import-only 18057304392, full 18059267763. No actual user save, main merge, or live deployment.
