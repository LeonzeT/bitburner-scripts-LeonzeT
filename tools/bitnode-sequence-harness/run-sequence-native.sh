#!/usr/bin/env bash
# Disposable pinned native engine only. No user save or production changes.
set -euo pipefail
umask 077
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
case "${1:?fixture or progression}" in
  fixture) file=SequenceNativeTransitionFixture.test.ts ;;
  progression) file=BitNodeSequencePilot.test.ts ;;
  *) exit 2 ;;
esac
work="$(mktemp -d "${RUNNER_TEMP:-/tmp}/sequence-native.XXXXXXXX")"
engine="$work/engine"
git clone --quiet --depth 1 --branch v3.0.2 https://github.com/bitburner-official/bitburner-src.git "$engine"
test "$(git -C "$engine" rev-parse HEAD)" = 5b36fe243bf74d3b667a9224f3a8579e61b24f28
cd "$engine"
npm ci --cache "${RUNNER_TEMP:-/tmp}/sequence-npm-cache" --ignore-scripts --no-audit --no-fund > "$work/npm.log" 2>&1
test "${HACK_SEED_PREIMPORT:-0}" = 1
test "${HACK_HOST_YIELD_IMMEDIATE:-0}" = 1
test "${HACK_WORKER_MAP_REALM:-0}" = 1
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
# Separate runner-only acceleration, default OFF. No change to gameplay or fixture gates.
if [[ "${HACK_TIMER_SINGLE_SCAN:-0}" == 1 ]]; then
  node "$here/patch-timer-single-scan.cjs"
fi
# Separate default-off exact indexed runner port. No native sequence/API change.
if [[ "${HACK_TIMER_INDEXED_QUEUE:-0}" == 1 ]]; then
  [[ "${HACK_HOST_YIELD_IMMEDIATE:-0}" == 1 && "${HACK_TIMER_SINGLE_SCAN:-0}" == 1 && "${HACK_TIMER_SCAN_COUNTERS:-0}" == 0 ]]
  if grep -REn '\b(clock|_clock|fakeTimers)\.timers\b|\.clock\.timers\b' src test/jest node_modules/@jest/fake-timers/build; then
    echo "Unexpected external raw fake timer table access; indexed runner not admitted" >&2
    exit 1
  else
    [[ "$?" == 1 ]] || exit 1
  fi
  echo "INDEX_RAW_TABLE_AUDIT no direct raw clock.timers access in pinned engine/Jest adapter"
  node "$here/patch-timer-indexed-queue.cjs"
fi
cp "$here/$file" "$here/RunnerSeedBootstrap.cjs" test/jest/
cp "$here/UiCashModel.ts" test/jest/
cp "$here/ui-cash-model-policy.js" test/jest/UiCashModelPolicy.js
cp "$root/bitnode-sequence-pilot.js" test/jest/SequencePlanUnderTest.js
cp "$here/sequence-observer.js" test/jest/SequenceObserverUnderTest.js
cp "$here/jest.runner-rng.config.cjs" .
# Native progression path uses the same validated file-ESM + seed bootstrap.
./node_modules/.bin/jest --config "$engine/jest.runner-rng.config.cjs" --runInBand "test/jest/$file"
