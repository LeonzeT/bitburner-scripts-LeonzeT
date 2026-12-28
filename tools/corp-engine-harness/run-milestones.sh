#!/usr/bin/env bash
# Two independent real-engine R3-to-IPO runs and public strategy comparisons.
set -euo pipefail
umask 077
if [[ $# != 5 ]]; then
  echo "Usage: $0 derived-r3-start.json sha256 original-checkout private-candidate-checkout public-candidate-checkout" >&2
  exit 2
fi
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export CORP_R3_START="$(realpath "$1")" CORP_EXPECTED_R3_SHA="$2"
[[ "$(sha256sum "$CORP_R3_START" | cut -d' ' -f1)" == "$CORP_EXPECTED_R3_SHA" ]]
baseline="$(realpath "$3")"; private="$(realpath "$4")"; public="$(realpath "$5")"
[[ -z "${CORP_LATE_CHECKOUT:-}" ]] || CORP_LATE_CHECKOUT="$(realpath "$CORP_LATE_CHECKOUT")"
[[ -z "${CORP_EARLY_CHECKOUT:-}" ]] || CORP_EARLY_CHECKOUT="$(realpath "$CORP_EARLY_CHECKOUT")"
[[ -z "${CORP_SURGE_CHECKOUT:-}" ]] || CORP_SURGE_CHECKOUT="$(realpath "$CORP_SURGE_CHECKOUT")"
work="$(mktemp -d "${CORP_WORK_PARENT:-/tmp}/corp-milestones.XXXXXXXX")"
engine="$work/bitburner"
echo "Isolated milestone benchmark: $work"
git clone --quiet --depth 1 --branch v3.0.2 https://github.com/bitburner-official/bitburner-src.git "$engine"
[[ "$(git -C "$engine" rev-parse HEAD)" == 5b36fe243bf74d3b667a9224f3a8579e61b24f28 ]]
cd "$engine"
npm ci --cache "${CORP_NPM_CACHE:-$work/npm-cache}" --ignore-scripts --no-audit --no-fund > "$work/npm.log" 2>&1
cp "$root/tools/corp-engine-harness/CorpMilestone"{Private,Public}.test.ts test/jest/
cp "$root/tools/corp-engine-harness/jest.corp-milestone-"{private,public}.config.cjs .
for pair in "private-baseline-scripts|$baseline" "private-candidate-scripts|$private" "checkpoint-scripts|$baseline" "candidate-scripts|$public"; do
  IFS='|' read -r dir checkout <<< "$pair"
  mkdir -p "test/jest/$dir"
  cp -r "$checkout/corp" "test/jest/$dir/"
  cp "$checkout/helpers.js" "test/jest/$dir/"
done
if [[ -n "${CORP_LATE_CHECKOUT:-}" ]]; then
  late="$(realpath "$CORP_LATE_CHECKOUT")"
  mkdir -p test/jest/late-scripts
  cp -r "$late/corp" test/jest/late-scripts/
  cp "$late/helpers.js" test/jest/late-scripts/
fi
if [[ -n "${CORP_EARLY_CHECKOUT:-}" ]]; then
  mkdir -p test/jest/early-scripts
  cp -r "$CORP_EARLY_CHECKOUT/corp" test/jest/early-scripts/
  cp "$CORP_EARLY_CHECKOUT/helpers.js" test/jest/early-scripts/
fi
if [[ -n "${CORP_SURGE_CHECKOUT:-}" ]]; then
  mkdir -p test/jest/surge-scripts
  cp -r "$CORP_SURGE_CHECKOUT/corp" test/jest/surge-scripts/
  cp "$CORP_SURGE_CHECKOUT/helpers.js" test/jest/surge-scripts/
fi
export CORP_PATHS="$private/script-paths.json"
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=4096}"
for v in ${CORP_PRIVATE_VARIANTS:-baseline candidate}; do
  [[ "$v" = baseline || "$v" = candidate ]] || exit 2
  CORP_PRIVATE_STRATEGY="$v" CORP_IPO_STATE_OUT="$work/ipo-$v.json" CORP_FRESH_RESULT="$work/private-$v.json" ./node_modules/.bin/jest --config jest.corp-milestone-private.config.cjs --runInBand test/jest/CorpMilestonePrivate.test.ts 2>&1 | tee "$work/private-$v.log"
done
for combo in ${CORP_MILESTONE_COMBOS:-baseline:baseline candidate:candidate}; do
  IFS=: read -r priv pub <<< "$combo"
  export CORP_IPO_STATE="$work/ipo-$priv.json" CORP_EXPECTED_IPO_SHA="$(sha256sum "$work/ipo-$priv.json" | cut -d' ' -f1)"
  CORP_VARIANT="$pub" CORP_AB_RESULT="$work/public-$priv-$pub.json" CORP_MILESTONE_STATE_OUT="$work/end-$priv-$pub.json" ./node_modules/.bin/jest --config jest.corp-milestone-public.config.cjs --runInBand test/jest/CorpMilestonePublic.test.ts 2>&1 | tee "$work/public-$priv-$pub.log"
done
echo "Milestone evidence: $work"
