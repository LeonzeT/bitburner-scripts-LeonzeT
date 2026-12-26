# Direct infiltration experiment (Bitburner 3.0.2)
This experimental controller uses the published game's private React stage models. It is not a supported Netscript API, so updates may break it. It solves the actual eight challenges by submitting valid keys to the active stage, not by calling the success/reward routines directly. It does not need Singularity, Python, a websocket, or other processes; it uses 1.60 GB of home RAM in v3.0.2. Do not run alongside the existing external Infil solver. It is not integrated into Autopilot or the normal sync manifest.

## Install from the experimental branch
In the game's terminal:
```
wget https://raw.githubusercontent.com/LeonzeT/bitburner-scripts-LeonzeT/002e941741860ac441fb5749750b3311eb2196a6/Infil/direct-infil.js Infil/direct-infil.js
run Infil/direct-infil.js --start
```
Open City, select an infiltratable company, and click Infiltrate Company. The script starts and completes one infiltration, then leaves the victory reward selection to you. With `--start` omitted it waits for you to start manually. If the company's difficulty is impossible, it stops without starting.

To test a bounded automatic cash loop in Sector-12:
```
run Infil/direct-infil.js --start --company "Joe's Guns" --runs 3 --reward money
```
After launching, open the City page. The script selects the named company in your current city, enters each infiltration, solves every supported stage, sells the reward, returns to the city and repeats up to the requested count. Use an exact location name. It does not travel between cities. Without `--company`, it only solves the one manually selected infiltration. For faction reputation, leave reward manual and select the desired faction after completion. For help: `run Infil/direct-infil.js --help`. Stop through Active Scripts or `kill <PID>` when not infiltrating; use Cancel Infiltration if inside an active run. If the solver stops during a challenge, the timer can still run out; cancel promptly. Keep the script and game active, and avoid sending manual puzzle inputs simultaneously.

## Verification (2026-12-26 UTC)
* Official browser game v3.0.2 (5b36fe2), fresh disposable save, starting stats 1 and $1.262k, 8GB home RAM.
* First implementation required 26.60GB; revised version tested through the actual `run` and `mem` commands, reports 1.60GB.
* Tested inaccessible Alpha Enterprises: stopped before Start with HP 10/10.
* Three automated infiltrations at Joe's Guns, 15/15 floors passed, terminal reported three completions, balance $13.839m, HP remained 10/10. Each run was actually started, solved and sold in the browser game.
* Source-model tests: 6,400 randomized minigame runs covering four difficulty settings and augmentation guard variants; all solved, mock session tests passed. Model constructors and onKey implementations came from the pinned official release, with lightweight dependency and timer mocks. Wire-cutting JSX rendering alone is stubbed.
* Reproduce model tests using Node 24 and curl: `node tests/direct-infil-model.test.mjs`. With no network, supply actual official model files named Backward.ts etc. and WireCutting.tsx in a directory via BB_MODEL_DIR.
* No direct Steam or existing save verification; not a claim that every future puzzle or UI configuration is supported.

## Limitations
Game model fields are version-sensitive. Unknown stage or recorded failure stops the solver. The game's infiltration market demand drops as you clear more floors; repeated raids give diminishing and potentially zero rewards. This initial test version does not optimize the pause between runs or automatically select the best company. Use a short bounded batch first.
