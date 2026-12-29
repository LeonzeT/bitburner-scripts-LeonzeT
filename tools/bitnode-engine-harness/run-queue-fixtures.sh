#!/usr/bin/env bash
# Actual compiled native worker fixtures only; no competitive progression.
set -euo pipefail
lane="${1:?semantics|small|high|high-plain|pressure}"
[[ "$lane" == semantics || "$lane" == small || "$lane" == high || "$lane" == high-plain || "$lane" == pressure ]]
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
logs="$root/queue-fixture-results"
mkdir -p "$logs"
engine="$(mktemp -d "${RUNNER_TEMP:-/tmp}/queue-fixture.XXXXXXXX")/engine"
git clone --quiet --depth 1 --branch v3.0.2 https://github.com/bitburner-official/bitburner-src.git "$engine"
cd "$engine"
test "$(git rev-parse HEAD)" = 5b36fe243bf74d3b667a9224f3a8579e61b24f28
npm ci --cache "${RUNNER_TEMP:-/tmp}/queue-npm-cache" --ignore-scripts --no-audit --no-fund > "$logs/npm.log" 2>&1
cp "$here/RunnerSeedBootstrap.cjs" "$here/NativeTimerQueueFixture.test.ts" test/jest/
cp "$here/jest.runner-rng.config.cjs" "$here/TimerQueueSemantics.cjs" .
# Preserve the previously validated real immediate host yield in BOTH arms.
node - <<'JS'
const fs=require('node:fs');
const pkg='node_modules/@sinonjs/fake-timers/package.json';
if(JSON.parse(fs.readFileSync(pkg,'utf8')).version!=='10.3.0')throw Error('Unexpected fake-timers version');
const file='node_modules/@sinonjs/fake-timers/src/fake-timers-src.js';
const source=fs.readFileSync(file,'utf8');
const anchor='const originalSetTimeout = _global.setImmediate || _global.setTimeout;';
if(source.split(anchor).length!==2)throw Error('Unexpected timer-source anchor');
fs.writeFileSync(file,source.replace(anchor,'const originalSetTimeout = require("node:timers").setImmediate;'));
JS
fake=node_modules/@sinonjs/fake-timers/src/fake-timers-src.js
cp "$fake" "$engine/runner-original-immediate.js"
patch_mode(){
    cp "$engine/runner-original-immediate.js" "$fake"
    HACK_TIMER_SINGLE_SCAN="$1" HACK_TIMER_SCAN_COUNTERS="$2" node "$here/patch-timer-single-scan.cjs"
}
if [[ "$lane" == semantics ]]; then
    for variant in 0 1; do
        patch_mode "$variant" 1
        HACK_SEMANTICS_OUT="$logs/semantics-$variant.json" timeout --kill-after=5s 45s node TimerQueueSemantics.cjs | tee "$logs/semantics-$variant.log"
    done
    python3 "$here/summarize-queue-fixtures.py" semantics "$logs"
    exit
fi
run_case(){
    local size="$1" seed="$2" pressure="$3" counted="$4" profiled="$5" variant="$6"
    local name="n${size}-s${seed}-p${pressure}-c${counted}-r${profiled}-v${variant}"
    mkdir -p "$logs/$name"
    patch_mode "$variant" "$counted"
    echo "NATIVE_QUEUE_CASE $name"
    HACK_SCRIPTS="$root" HACK_QUEUE_OUT="$logs/$name" HACK_SEED="$seed" HACK_WORKER_MAP_REALM=1 \
       HACK_QUEUE_WORKERS="$size" HACK_QUEUE_PRESSURE="$pressure" HACK_TIMER_SCAN_COUNTERS="$counted" HACK_QUEUE_PROFILE="$profiled" HACK_TIMER_SINGLE_SCAN="$variant" \
       timeout --kill-after=10s 180s ./node_modules/.bin/jest --config "$engine/jest.runner-rng.config.cjs" --runInBand test/jest/NativeTimerQueueFixture.test.ts 2>&1 | tee "$logs/$name/run.log"
}
if [[ "$lane" == small ]]; then
    for size in 128 1024; do
        for seed in 0 42; do
            for variant in 0 1; do run_case "$size" "$seed" 0 1 0 "$variant"; done
        done
    done
    for variant in 0 1; do run_case 1024 0 0 0 0 "$variant"; done
elif [[ "$lane" == high-plain ]]; then
    # Repeat one counted pair for cross-instrumentation parity, then independently measure plain and inspector lanes.
    for variant in 0 1; do run_case 6144 0 0 1 0 "$variant"; done
    for variant in 0 1; do run_case 6144 0 0 0 0 "$variant"; done
    for variant in 0 1; do run_case 6144 0 0 0 1 "$variant"; done
elif [[ "$lane" == pressure ]]; then
    # Original 20ms pressure pattern, reduced producer count only; no altered API, timeout, port, retries or clock.
    for seed in 0 42; do
        for variant in 0 1; do run_case 1024 "$seed" 1 1 0 "$variant"; done
    done
else
    # 6144 real workers in a bounded <=60-game-second fixture; includes
    # mutation/cancellation and a distinct port-pressure stress workload.
    for seed in 0 42; do
        for variant in 0 1; do run_case 6144 "$seed" 0 1 0 "$variant"; done
    done
    for variant in 0 1; do run_case 6144 0 1 1 0 "$variant"; done
    for variant in 0 1; do run_case 6144 0 0 0 0 "$variant"; done
    for variant in 0 1; do run_case 6144 0 0 0 1 "$variant"; done
fi
python3 "$here/summarize-queue-fixtures.py" "$lane" "$logs"
