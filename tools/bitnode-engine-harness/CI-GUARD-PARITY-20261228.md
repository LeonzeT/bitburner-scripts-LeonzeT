# Formulas guard parity and first startup result — 2026-12-28

[Run 52322529074](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52322529074), workflow commit `59a51eb242a8d8c054ffc1a6013ef237285911e6`, guard source commit `5d6fe5fa910f7646ec1a1ee29af35960e7c2ab37`. All five direct analyzer regressions and parity gate passed. Synthetic fixture present Formulas only for isolated analyzer parity, never progression.

| Case | Rows | Actual formula calls | Fallbacks | Exact output SHA-256 |
|---|---:|---:|---:|---|
| Absent guarded and forced fallback | 63 each | 0 | 124 each | 4b2fe0ec274949c9b9afc3b8182f28fc78674407b8aba3450927c96201b00837 |
| Present guarded and original | 63 each | 124 each | 0 | 3b5412335726d045e7dd0d6cfcc43f523b19ce06422dd350bdc2b3a9f30561c6 |
| Present forced fallback | 63 | 0 | 124 | 4b2fe0ec274949c9b9afc3b8182f28fc78674407b8aba3450927c96201b00837 |

Original verified data-adapter fallback hash also matched exactly. No accuracy loss established in either path.

Startup job 161821583880 timed out externally at 12 host minutes (exit 124). Unlike prior startup stall, it completed first native tick and 30 game seconds (150 cycles), $136,262 cash ($135,000 sleeve earnings), 11 active workers, 8 rooted servers, 32 GB home, no Formulas. The initial 30 seconds occupied around 7m27s host time, then the next 30-second advancement never completed before timeout. Artifact 18061268776 uploaded. No matched comparison launched due to gate. This is native simulation throughput failure, not a confirmed gameplay bug or a proven single new script hang.

Candidate general mechanism: official native error formatting reads Error.stack and parses stack lines using regexes including greedy dot-star expressions. Jest's historical data-URL compiler adapter embeds large module sources and nested dependency URLs in the stack/dependency identities. Browser native blob URLs are short. A compact, test-only file URL adapter can reduce pathological stack formatting cost without suppressing errors or changing formulas. Validate against original absent-Formulas script (124 real attempted/caught errors and exact historical fallback output), both prior parity hashes, and the original worker clock smoke. Only then retry normal full autopilot and matched comparisons.
