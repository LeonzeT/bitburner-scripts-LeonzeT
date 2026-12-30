# Native Bitburner browser deployment fixtures (v3.0.2)

These are *browser* integration tests, not JSDOM tests or reward simulations. They run the game in independent Chromium browser contexts against the public Bitburner v3.0.2 engine commit `5b36fe243bf74d3b667a9224f3a8579e61b24f28`. The built-in development-build `window.Bitburner` objects are used for synthetic setup before the actual measured script is started and read-only native telemetry afterward. The game minigames, reward calculation, victory UI and ledger are unmodified. Random live minigames are not deterministically seeded. Never import or upload a real player's save.

## Reproduce

Use a fresh disposable working directory, with these Python scripts and an `engine` subdirectory:
```bash
git clone --depth 1 --branch v3.0.2 https://github.com/bitburner-official/bitburner-src.git engine
test "$(git -C engine rev-parse HEAD)" = 5b36fe243bf74d3b667a9224f3a8579e61b24f28
(cd engine && npm ci --no-audit --no-fund && npx webpack --mode development)
python -m pip install playwright
# Use a genuinely installed compatible Chromium executable. Example:
export CHROMIUM_BIN=/path/to/chromium
# If an installed system browser is unavailable, the cloud test used the
# version-pinned public npm package @sparticuz/chromium@131.0.1 locally.
```

On the Dot cloud, the existing development source/dependencies were reused; only the webpack build configuration was adjusted for isolated build provenance (fixed public commit label in source archive, disable redundant typecheck and source maps, no shared cache). Compilation succeeded; there were **no game-runtime source edits**. The official Playwright binary download failed with HTTP403 and the platform Chromium launcher was missing its binary; the pinned npm headless Chromium package worked. 

The candidate argument is a read-only checked-out source tree with `manifest.json`, not a private save. Source hashes are printed. Each invocation starts a separate local HTTP server on `UI_PORT` (default18765); each browser profile is disposable and created fresh.

```bash
python native-ui-test.py /path/to/candidate direct money
python native-ui-test.py /path/to/candidate direct rep
UI_PORT=18777 UI_AP_SECONDS=260 python native-ui-deployment.py /path/to/candidate chongqing-received-frozen
UI_PORT=18778 UI_AP_SECONDS=310 python native-ui-deployment.py /path/to/candidate nmi-bbidle-chongqing-received-frozen
UI_PORT=18780 UI_AP_SECONDS=180 python native-ui-deployment.py /path/to/candidate nmi-bbidle-chongqing-received-frozen-fastinstall
UI_PORT=18779 UI_AP_SECONDS=105 python native-ui-deployment.py /path/to/candidate bbactive-fresh-received-frozen
```

The direct script invokes the actual in-game terminal and native Netscript solver three times independently for cash or once for rep. The deployment script creates a native save via the actual game Save button and reloads it to apply the **real BN11 multipliers**, then adjusts experience through native gain functions to precisely 96/101 skills (HP20). The mature setup pre-receives only standard earlier progression messages j0/j1/csec-test and fl1ght program; these are native inventory items consistent with hack101, not rewards or code changes. The test closes only the synthetic save's expected Offline Progress dialog before measuring. Foreground faction invitations are real and left to the actual solver's narrowly scoped defer behavior. All other dialogs remain untouched. Existing work/Bladeburner state starts via actual native Netscript APIs before AP starts. No artificial funds, rep or experience are added after the initial AP command. The specific NMI case starts with invented 74,800 Tian Di Hui rep, $2.5B, six previously installed ordinary augs, native idle BB membership, and explicitly requests NMI installation via existing `--install-for-augs` option so actual acquisition can be tested independently of ordinary install thresholds. The separate `fastinstall` scenario supplies the supported existing `--install-countdown 10000` flag at initial AP launch to observe an actual purchase/install in a short bounded browser run. It does not alter source, current policy or state after launch. The fixture uses a real WFF configuration with Tian Di Hui first, no studying/focus to isolate this mature case. A separate earlier no-message-inventory diagnostic preserved natural unknown-sender dialog blocking; don't treat lack of solver progress there as a solved positive case.

Logs are JSONL with source hashes separately printed, read-only native balances, actual money-source infiltration ledger, faction reputation, real UI stage/floor, worker PID/args, receipts, native work/BB and modals, aug inventory. Screenshots are from disposable profiles only. Inspect outcomes, don't infer success from script launch or log claims: require actual native ledger/faction gain, completed receipt with no error, and observed true stages. For relocation require actual native source-city/destination and success receipt plus actual \$200k native other ledger debit, not only an AP log. For NMI purchase/install require native actual queue/installed inventory after earned rep, and verify any real reset separately. An absent reward, blocked unrelated dialog, early augmentation priority, active BB, or time limit is a non-completion/negative control. The Python process completing does not certify these gameplay outcomes; the case must pass its evidence checks. Browser timing is real wall time, not the accelerated headless engine. Deployment fixtures intentionally test a bounded artificial starting state; no general full-node strategy conclusion.

No production branch or release changes are made by these harnesses.
