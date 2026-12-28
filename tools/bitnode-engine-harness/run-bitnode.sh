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
cp "$here/BitNodeProgressionPilot.test.ts" test/jest/
HACK_PROFILE="$profile" HACK_PROFILE_SHA="$expected" HACK_NODE="$bn" HACK_SCRIPTS="$scripts" HACK_STRATEGY="$entry" HACK_ARGS_JSON="$args" HACK_DURATION_SECONDS="${HACK_DURATION_SECONDS:-3600}" HACK_SAMPLE_SECONDS="${HACK_SAMPLE_SECONDS:-120}" HACK_RESULT="$work/results/workload.json" ./node_modules/.bin/jest --runInBand test/jest/BitNodeProgressionPilot.test.ts 2>&1 | tee "$work/results/workload.log"
echo "Result: $work/results/workload.json"
