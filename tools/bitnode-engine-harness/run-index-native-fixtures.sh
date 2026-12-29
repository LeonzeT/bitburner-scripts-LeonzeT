#!/usr/bin/env bash
# Bounded native worker fixture only; no gameplay progression or private state.
set -euo pipefail
lane="${1:?small|high6144|high12288|pressure|pressure256}"
[[ "$lane" == small || "$lane" == high6144 || "$lane" == high12288 || "$lane" == pressure || "$lane" == pressure256 ]]
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
logs="$root/index-native-results"
mkdir -p "$logs"
engine="$(mktemp -d "${RUNNER_TEMP:-/tmp}/index-native.XXXXXXXX")/engine"
git clone --quiet --depth 1 --branch v3.0.2 https://github.com/bitburner-official/bitburner-src.git "$engine"
cd "$engine"
test "$(git rev-parse HEAD)" = 5b36fe243bf74d3b667a9224f3a8579e61b24f28
# The native engine needs full pinned deps; one retry for the previously proven
# transient ECONNRESET only. Preserve both logs.
if ! npm ci --cache "${RUNNER_TEMP:-/tmp}/index-npm-cache" --ignore-scripts --no-audit --no-fund > "$logs/npm.log" 2>&1; then
    cat "$logs/npm.log"
    grep -q 'ECONNRESET' "$logs/npm.log" || exit 1
    npm ci --cache "${RUNNER_TEMP:-/tmp}/index-npm-cache" --ignore-scripts --no-audit --no-fund > "$logs/npm-retry.log" 2>&1 || { cat "$logs/npm-retry.log"; exit 1; }
fi
cp "$here/RunnerSeedBootstrap.cjs" "$here/NativeIndexedTimerQueueFixture.test.ts" test/jest/
cp "$here/jest.runner-rng.config.cjs" .
node - <<'JS'
const fs=require("node:fs"),pkg="node_modules/@sinonjs/fake-timers/package.json";
if(JSON.parse(fs.readFileSync(pkg,"utf8")).version!=="10.3.0")throw Error("Unexpected fake-timers version");
const p="node_modules/@sinonjs/fake-timers/src/fake-timers-src.js",s=fs.readFileSync(p,"utf8");
const anchor="const originalSetTimeout = _global.setImmediate || _global.setTimeout;";
if(s.split(anchor).length!==2)throw Error("Host immediate anchor");
fs.writeFileSync(p,s.replace(anchor,'const originalSetTimeout = require("node:timers").setImmediate;'));
JS
fake=node_modules/@sinonjs/fake-timers/src/fake-timers-src.js
cp "$fake" "$engine/runner-original-immediate.js"
run_case(){
    local size="$1" seed="$2" pressure="$3" counted="$4" profiled="$5" variant="$6" shadow="$7"
    local name="n${size}-s${seed}-p${pressure}-c${counted}-r${profiled}-v${variant}"
    mkdir -p "$logs/$name"
    cp "$engine/runner-original-immediate.js" "$fake"
    if [[ "$variant" == 0 ]]; then
        HACK_TIMER_SINGLE_SCAN=1 HACK_TIMER_SCAN_COUNTERS="$counted" node "$here/patch-timer-single-scan.cjs"
    else
        HACK_TIMER_SINGLE_SCAN=1 HACK_TIMER_SCAN_COUNTERS=0 node "$here/patch-timer-single-scan.cjs"
        HACK_HOST_YIELD_IMMEDIATE=1 HACK_TIMER_SINGLE_SCAN=1 HACK_TIMER_INDEXED_QUEUE=1 HACK_TIMER_INDEX_NATIVE_COUNTERS="$counted" node "$here/patch-timer-indexed-queue.cjs"
    fi
    echo "INDEX_NATIVE_CASE $name shadow=$shadow"
    HACK_SCRIPTS="$root" HACK_QUEUE_OUT="$logs/$name" HACK_SEED="$seed" HACK_WORKER_MAP_REALM=1 \
       HACK_QUEUE_WORKERS="$size" HACK_QUEUE_PRESSURE="$pressure" HACK_TIMER_SCAN_COUNTERS="$counted" HACK_QUEUE_PROFILE="$profiled" HACK_TIMER_SINGLE_SCAN=1 \
       HACK_TIMER_INDEXED_QUEUE="$variant" HACK_TIMER_INDEX_SHADOW=0 HACK_TIMER_INDEX_SHADOW_EVERY="$shadow" \
       timeout --kill-after=10s 180s ./node_modules/.bin/jest --config "$engine/jest.runner-rng.config.cjs" --runInBand test/jest/NativeIndexedTimerQueueFixture.test.ts 2>&1 | tee "$logs/$name/run.log"
}
pair(){
    local n="$1" seed="$2" pressure="$3" counted="$4" profiled="$5" shadow="$6"
    run_case "$n" "$seed" "$pressure" "$counted" "$profiled" 0 0
    run_case "$n" "$seed" "$pressure" "$counted" "$profiled" 1 "$shadow"
}
if [[ "$lane" == small ]]; then
    for n in 128 1024; do for seed in 0 42; do pair "$n" "$seed" 0 1 0 1; done; done
    pair 1024 0 0 0 0 0
    for seed in 0 42; do pair 1024 "$seed" 1 1 0 1; done
elif [[ "$lane" == high6144 || "$lane" == high12288 ]]; then
    n="${lane#high}"
    for seed in 0 42; do pair "$n" "$seed" 0 1 0 512; done
    pair "$n" 0 0 0 0 0
    pair "$n" 0 0 0 1 0
else
    if [[ "$lane" == pressure256 ]]; then export HACK_QUEUE_PRESSURE_BURST=256; fi
    # Full 12,288 pending actual workers; bounded producer subset offered as a
    # 20ms pressure burst while remaining producers retain normal stagger.
    pair 12288 0 1 1 0 512
    pair 12288 0 1 0 0 0
fi
python3 "$here/summarize-index-native.py" "$lane" "$logs"
