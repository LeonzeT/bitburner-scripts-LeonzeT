# Combined package release receipt — 2026-12-30

Immutable installable GitHub commit: `b6af111c7e52e2e0fe3e7a70e087166715d1cd9b` on isolated branch `bb-corp-liquidity-release`. Base stable `d9eb310f78bbe877b589ad0a25e2749578af93b3`; **no change to stable/main**. Release tree differs from stable in exactly six paths, all production files byte-exact to individually verified candidates:

- autopilot.js — d3ef5a79ac9ab6ae4dddd412704ddc3c4dad6f46
- stocks/stockmaster.js — d66d770d41e2ba589e2a046e3a4f457b9f27adff
- corp/corp-round1.js — e409b0990435c18e67a15f77565ec7aa4fbe27ba
- corp/liquidity.js — 9178944bdf431cddd9e3142b19e52383a757e7e0
- helpers.js — 6c398a6de4bd15afa7ed8856557cc6fbc952d8cc
- manifest.json — 8a388d71f5b7d9b14632ae7f6d09002f661bbe95 (125 normalized hashes)

The separate validation workflow never modifies the release tree. [Combined verification run52585064543](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52585064543), job162711686863, success all steps, artifact18172251224 zip SHA256 bfd8b89d3ffbf27033e954335693f67612cb10faaafac7dcabbd696671b883da. Actual original sync.js entrypoint using immutable ref accepted the SHA and fetched five changed files: 5 updated /119 unchanged /0 failed from stable; repeated 0 updated /124 unchanged /0 failed. Both old config bytes and corrected four-key config bytes preserved, installer unchanged, temp cleanup. Actual native engine pinned v3.0.2 commit5b36fe243bf74d3b667a9224f3a8579e61b24f28 compiled both exact prior suites: **22/22 pass** (17 config/threshold tests, 5 corporate liquidity controls; 25 threshold/start/actual reset/node observations, 2 strict unknown configuration rejection, 2 valid config forms). Exact prior $170B liquidity floor and partial native long/short sales + actual corporation creation, protected $20B cash and empty lease, zero errors. Native proof synthetic starting wallet only, no user save/live Steam verification.

Installation, when user chooses:
1. Stop existing managed scripts on home; preserve save and config backup.
2. Run `run sync.js b6af111c7e52e2e0fe3e7a70e087166715d1cd9b`.
3. Edit `autopilot.js.config.txt` to supported array:
```json
[["corp-mode","self"],["corp-liquidity-pilot",true],["disable-auto-destroy-bn",true],["no-tail-windows",true]]
```
4. Run `run autopilot.js`. Pilot is default off; only effective in explicit self-funded mode. Unsupported gang-handoff, idle-crime, corp-growth/corp-q, infiltration pilot settings are not included; helper now reports all unsupported keys instead of crashing. Existing actual free RAM can still constrain funding; no forced sale under insufficient RAM/wealth or priority conflict.

Rollback: stop managed scripts, remove corp-liquidity-pilot key from config (keep supported keys), sync original immutable stable `run sync.js d9eb310f78bbe877b589ad0a25e2749578af93b3`, restart autopilot. Original sync does not delete extra files; new unreferenced corp/liquidity.js may remain harmless, optional removal while stopped. No live save changes, production stable publish or unrelated beta strategies.
