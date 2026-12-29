#!/usr/bin/env bash
# Run against a separate sandbox checkout; never loads the user's live game.
# Usage: run-bitnode.sh profile.gz sha256 scripts-checkout bitnode entrypoint JSON_ARGS
set -euo pipefail
umask 077
[[ $# -eq 6 ]] || { echo "Usage: $0 profile.gz sha256 scripts-checkout bitnode entrypoint JSON_ARGS" >&2; exit 2; }
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
profile="$(realpath "$1")"; expected="$2"; scripts="$(realpath "$3")"; bn="$4"; entry="$5"; args="$6"
[[ "$(sha256sum "$profile"|cut -d' ' -f1)" = "$expected" ]]
work="$(mktemp -d "${BITNODE_WORK_PARENT:-/tmp}/bitnode-pilot.XXXXXXXX")"
engine="$work/engine"; mkdir -p "$work/results"
git clone --quiet --depth 1 --branch v3.0.2 https://github.com/bitburner-official/bitburner-src.git "$engine"
[[ "$(git -C "$engine" rev-parse HEAD)" = 5b36fe243bf74d3b667a9224f3a8579e61b24f28 ]]
cd "$engine"
npm ci --cache "${BITNODE_NPM_CACHE:-$work/npm-cache}" --ignore-scripts --no-audit --no-fund > "$work/npm.log" 2>&1
# Optional runner-only experiment. The pinned fake-timers async advance
# intentionally yields one native event-loop turn after EACH virtual timer.
# jsdom lacks setImmediate so Sinon falls back to a real 1ms setTimeout.
# Keep the single yield and virtual timer implementation; change only the
# host primitive to the Node API Sinon already prefers when available.
if [[ "${HACK_HOST_YIELD_IMMEDIATE:-0}" == 1 ]]; then
  node - <<'JS'
const fs=require('node:fs');
const pkg='node_modules/@sinonjs/fake-timers/package.json';
if(JSON.parse(fs.readFileSync(pkg,'utf8')).version!=='10.3.0')throw Error('Unexpected fake-timers version');
const file='node_modules/@sinonjs/fake-timers/src/fake-timers-src.js';
const source=fs.readFileSync(file,'utf8');
const anchor='const originalSetTimeout = _global.setImmediate || _global.setTimeout;';
if(source.split(anchor).length!==2)throw Error('Unexpected timer-source anchor');
fs.writeFileSync(file,source.replace(anchor,'const originalSetTimeout = require("node:timers").setImmediate;'));
console.log('HOST_YIELD_PATCH applied to disposable Sinon 10.3.0; virtual game timer logic unchanged');
JS
fi
# Optional additional timer optimization; disabled unless explicitly selected.
if [[ "${HACK_TIMER_SINGLE_SCAN:-0}" == 1 || "${HACK_TIMER_SCAN_COUNTERS:-0}" == 1 ]]; then
  [[ "${HACK_HOST_YIELD_IMMEDIATE:-0}" == 1 ]]
  node "$here/patch-timer-single-scan.cjs"
fi
# Staged opt-in only; actual progression gate must be separately authorized.
if [[ "${HACK_TIMER_INDEXED_QUEUE:-0}" == 1 ]]; then
  [[ "${HACK_HOST_YIELD_IMMEDIATE:-0}" == 1 && "${HACK_TIMER_SINGLE_SCAN:-0}" == 1 && "${HACK_TIMER_SCAN_COUNTERS:-0}" == 0 ]]
  # Guard against known raw clock timer-table access outside pinned Sinon.
  # This is a conservative source audit, not a general JS alias proof.
  if grep -REn '\b(clock|_clock|fakeTimers)\.timers\b|\.clock\.timers\b' src test/jest node_modules/@jest/fake-timers/build; then
    echo "Unexpected external raw fake timer table access; indexed runner not admitted" >&2
    exit 1
  else
    [[ "$?" == 1 ]] || exit 1
  fi
  echo "INDEX_RAW_TABLE_AUDIT no direct raw clock.timers access in pinned engine/Jest adapter"
  node "$here/patch-timer-indexed-queue.cjs"
fi
cp "$here/BitNodeProgressionPilot.test.ts" test/jest/
# Use a dedicated test configuration only for the isolated pre-import experiment.
jest_args=(--runInBand)
if [[ "${HACK_SEED_PREIMPORT:-0}" == 1 ]]; then
  cp "$here/RunnerSeedBootstrap.cjs" test/jest/
  cp "$here/jest.runner-rng.config.cjs" .
  jest_args+=(--config "$engine/jest.runner-rng.config.cjs")
fi
HACK_PROFILE="$profile" HACK_PROFILE_SHA="$expected" HACK_NODE="$bn" HACK_SCRIPTS="$scripts" HACK_STRATEGY="$entry" HACK_ARGS_JSON="$args" HACK_DURATION_SECONDS="${HACK_DURATION_SECONDS:-3600}" HACK_SAMPLE_SECONDS="${HACK_SAMPLE_SECONDS:-120}" HACK_RESULT="$work/results/workload.json" ./node_modules/.bin/jest "${jest_args[@]}" test/jest/BitNodeProgressionPilot.test.ts 2>&1 | tee "$work/results/workload.log"
echo "Result: $work/results/workload.json"
