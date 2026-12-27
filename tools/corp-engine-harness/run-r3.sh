#!/usr/bin/env bash
# Compare the actual R3 stage from two repository checkouts at identical native state.
set -euo pipefail
umask 077
if [[ $# != 4 ]]; then
  echo "Usage: $0 derived-r3-start.json expected-sha256 baseline-checkout candidate-checkout" >&2
  exit 2
fi
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export CORP_R3_START="$(realpath "$1")"
[[ "$(sha256sum "$CORP_R3_START" | cut -d' ' -f1)" == "$2" ]]
baseline="$(realpath "$3")"
candidate="$(realpath "$4")"
work="$(mktemp -d "${CORP_WORK_PARENT:-/tmp}/corp-r3.XXXXXXXX")"
engine="$work/bitburner"
echo "Isolated matched R3 benchmark: $work"
git clone --quiet --depth 1 --branch v3.0.2 https://github.com/bitburner-official/bitburner-src.git "$engine"
[[ "$(git -C "$engine" rev-parse HEAD)" == 5b36fe243bf74d3b667a9224f3a8579e61b24f28 ]]
cd "$engine"
npm ci --cache "${CORP_NPM_CACHE:-$work/npm-cache}" --ignore-scripts --no-audit --no-fund > "$work/npm.log" 2>&1
cp "$root/tools/corp-engine-harness/CorpR3AB.test.ts" test/jest/
cp "$root/tools/corp-engine-harness/jest.corp-r3.config.cjs" .
for variant in baseline candidate; do
  if [[ "$variant" == baseline ]]; then checkout="$baseline"; dir=fresh-scripts; else checkout="$candidate"; dir=r3-capital-scripts; fi
  mkdir -p "test/jest/$dir"
  cp -r "$checkout/corp" "test/jest/$dir/"
  cp "$checkout/helpers.js" "test/jest/$dir/"
done
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=4096}"
for variant in baseline candidate; do
  CORP_R3_VARIANT="$variant" CORP_R3_RESULT="$work/$variant.json" ./node_modules/.bin/jest --config jest.corp-r3.config.cjs --runInBand test/jest/CorpR3AB.test.ts 2>&1 | tee "$work/$variant.log"
done
echo "Matched evidence: $work"
