#!/usr/bin/env bash
# Native concurrent worker pilot. UI-dependent scripts are not yet supported.
# Usage: run-native-workload.sh profile-save.gz SHA256 script-checkout BN entrypoint [JSON_ARGS]
set -euo pipefail
umask 077
[[ $# -ge 5 ]] || { echo "Usage: $0 profile-save.gz sha256 scripts-checkout BN entrypoint [JSON args]" >&2; exit 2; }
root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
profile="$(realpath "$1")"; expected="$2"; scripts="$(realpath "$3")"; node="$4"; mode="$5"; args="${6:-[]}"
[[ "$(sha256sum "$profile"|cut -d' ' -f1)" = "$expected" ]]
work="$(mktemp -d "${CORP_WORK_PARENT:-/tmp}/native-workload.XXXXXXXX")"
engine="$work/bitburner"; mkdir -p "$work/results"
git clone --quiet --depth 1 --branch v3.0.2 https://github.com/bitburner-official/bitburner-src.git "$engine"
[[ "$(git -C "$engine" rev-parse HEAD)" = 5b36fe243bf74d3b667a9224f3a8579e61b24f28 ]]
cd "$engine"
npm ci --cache "${CORP_NPM_CACHE:-$work/npm-cache}" --ignore-scripts --no-audit --no-fund > "$work/npm.log" 2>&1
cp "$root/NativeWorkloadPilot.test.ts" test/jest/
HACK_PROFILE="$profile" HACK_PROFILE_SHA="$expected" HACK_NODE="$node" HACK_SCRIPTS="$scripts" HACK_STRATEGY="$mode" HACK_ARGS_JSON="$args" HACK_DURATION_SECONDS="${HACK_DURATION_SECONDS:-900}" HACK_SAMPLE_SECONDS="${HACK_SAMPLE_SECONDS:-30}" HACK_RESULT="$work/results/workload.json" HACK_STATE="$work/results/native-state.json" ./node_modules/.bin/jest --runInBand test/jest/NativeWorkloadPilot.test.ts 2>&1 | tee "$work/results/workload.log"
echo "Native workload evidence: $work/results"
