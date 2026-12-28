#!/usr/bin/env bash
# Compare strict R2 timing from an identical native R1-settlement checkpoint.
set -euo pipefail
umask 077
if [[ $# != 4 ]]; then
  echo "Usage: $0 derived-r2-start.json expected_sha256 baseline-checkout candidate-checkout" >&2
  exit 2
fi
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export CORP_R2_START="$(realpath "$1")" CORP_EXPECTED_R2_SHA="$2"
[[ "$(sha256sum "$CORP_R2_START" | cut -d' ' -f1)" == "$CORP_EXPECTED_R2_SHA" ]]
baseline="$(realpath "$3")"; candidate="$(realpath "$4")"
work="$(mktemp -d "${CORP_WORK_PARENT:-/tmp}/corp-r2.XXXXXXXX")"
engine="$work/bitburner"
git clone --quiet --depth 1 --branch v3.0.2 https://github.com/bitburner-official/bitburner-src.git "$engine"
[[ "$(git -C "$engine" rev-parse HEAD)" == 5b36fe243bf74d3b667a9224f3a8579e61b24f28 ]]
cd "$engine"
npm ci --cache "${CORP_NPM_CACHE:-$work/npm-cache}" --ignore-scripts --no-audit --no-fund > "$work/npm.log" 2>&1
cp "$root/tools/corp-engine-harness/CorpMilestoneR2.test.ts" test/jest/
cp "$root/tools/corp-engine-harness/jest.corp-milestone-r2.config.cjs" .
for variant in baseline candidate; do
  if [[ "$variant" = baseline ]]; then checkout="$baseline"; else checkout="$candidate"; fi
  mkdir -p "test/jest/r2-$variant-scripts"
  cp -r "$checkout/corp" "test/jest/r2-$variant-scripts/"
  cp "$checkout/helpers.js" "test/jest/r2-$variant-scripts/"
done
export CORP_PATHS="$candidate/script-paths.json"
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=4096}"
for v in ${CORP_R2_VARIANTS:-baseline candidate}; do
  [[ "$v" = baseline || "$v" = candidate ]] || exit 2
  CORP_R2_STRATEGY="$v" CORP_R3_STATE_OUT="$work/r3-$v.json" CORP_FRESH_RESULT="$work/r2-$v.json" ./node_modules/.bin/jest --config jest.corp-milestone-r2.config.cjs --runInBand test/jest/CorpMilestoneR2.test.ts 2>&1 | tee "$work/r2-$v.log"
done
echo "Isolated R2 benchmark evidence: $work"
