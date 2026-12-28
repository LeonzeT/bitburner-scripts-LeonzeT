# Native Generate IP Addresses regression — 2026-12-29 local

[Run 52330749938](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52330749938), workflow commit `71b6eb80722052f2fc1145a725651f3ca250894d`. Legacy solver source fix `289cc5ff97ed7ed339fb021cf72eff804741f9b5`: return string[] instead of unquoted comma-delimited `ret.toString()`. The official v3.0.2 native validator expects string[] and converts string input via JSON parsing; the separate root solver already returns string[]. No algorithm or strategy change.

Both actual native Netscript entrypoints were run with identical five isolated fixed-state native coding contracts on fresh synthetic BN2, using native submission/validation, native reward handling, and actual contract removal. Cases: 25525511135 (multiple), 0000 (zero octets), 101023 (multiple/leading-zero exclusions), 2252215287 (previous benchmark failure), 999999999999 (empty answer).

| Entry point | Job | Contracts solved first try | Native fixture reward | Result | Artifact |
|---|---:|---:|---:|---|---:|
| Tasks/contractor.js.solver.js | 161848906425 | 5/5 | $375M | PASS, no console errors | 18064477198 |
| coding-contracts.js | 161848906708 | 5/5 | $375M | PASS, no console errors | 18063504045 |

The fixtures and their rewards are restricted to regression jobs, not granted to the ordinary progression arms. Eight matched multi-install jobs now active seed offsets 0,42,84,126 with budget off/on, same fixed solver both arms. No actual player save, main merge, live deployment, artificial progression grants, or paid service.
