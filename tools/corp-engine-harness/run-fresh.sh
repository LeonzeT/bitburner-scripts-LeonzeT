#!/usr/bin/env bash
# Fresh corporation test: uses a checkpoint only for the existing SF profile,
# not for money, research, company state, or existing corporations.
set -euo pipefail
umask 077
if [[ $# != 2 ]]; then
  echo "Usage: $0 checkpoint-for-sourcefiles.json.gz expected_sha256" >&2
  exit 2
fi
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
tools="$root/tools/corp-engine-harness"
export CORP_CHECKPOINT="$(realpath "$1")" CORP_EXPECTED_SHA256="$2"
work="$(mktemp -d "${CORP_WORK_PARENT:-/tmp}/corp-fresh.XXXXXXXX")"
engine="$work/bitburner"
echo "Isolated fresh game benchmark: $work"
echo "Scripts under test: $(git -C "$root" rev-parse HEAD)"
git clone --quiet --depth 1 --branch v3.0.2 https://github.com/bitburner-official/bitburner-src.git "$engine"
[[ "$(git -C "$engine" rev-parse HEAD)" == 5b36fe243bf74d3b667a9224f3a8579e61b24f28 ]]
cd "$engine"
npm ci --cache "${CORP_NPM_CACHE:-$work/npm-cache}" --ignore-scripts --no-audit --no-fund > "$work/npm.log" 2>&1
cp "$tools/CorpFreshBNPilot.test.ts" test/jest/
cp "$tools/jest.corp-fresh.config.cjs" .
mkdir -p test/jest/fresh-scripts
cp -r "$root/corp" test/jest/fresh-scripts/
cp "$root/helpers.js" test/jest/fresh-scripts/
export CORP_PATHS="$root/script-paths.json" CORP_FRESH_RESULT="$work/fresh-result.json"
export CORP_R3_START_OUT="$work/r3-start.json"
export CORP_R2_START_OUT="${CORP_R2_START_OUT:-$work/r2-start.json}"
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=4096}"
./node_modules/.bin/jest --config jest.corp-fresh.config.cjs --runInBand test/jest/CorpFreshBNPilot.test.ts 2>&1 | tee "$work/fresh.log"
echo "Fresh-game evidence: $work"
