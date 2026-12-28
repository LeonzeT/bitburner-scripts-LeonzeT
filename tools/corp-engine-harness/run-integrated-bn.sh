#!/usr/bin/env bash
# Native corporation screen from founding in one or more BitNodes.
# Usage: run-integrated-bn.sh private-profile-save.json.gz sha256 script-checkout 3 1 5 9 11
set -euo pipefail
umask 077
[[ $# -ge 4 ]] || { echo "Usage: $0 profile-save.gz sha256 script-checkout BN [BN...]" >&2; exit 2; }
root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
profile="$(realpath "$1")"; expected="$2"; checkout="$(realpath "$3")"; shift 3
[[ "$(sha256sum "$profile"|cut -d' ' -f1)" = "$expected" ]]
work="$(mktemp -d "${CORP_WORK_PARENT:-/tmp}/corp-cross-bn.XXXXXXXX")"
engine="$work/bitburner"; results="$work/results"; mkdir -p "$results"
git clone --quiet --depth 1 --branch v3.0.2 https://github.com/bitburner-official/bitburner-src.git "$engine"
[[ "$(git -C "$engine" rev-parse HEAD)" = 5b36fe243bf74d3b667a9224f3a8579e61b24f28 ]]
cd "$engine"
npm ci --cache "${CORP_NPM_CACHE:-$work/npm-cache}" --ignore-scripts --no-audit --no-fund > "$work/npm.log" 2>&1
cp "$root/SplitBNFresh.test.ts" "$root/SplitBNPublic.test.ts" test/jest/
cp "$root/jest.split-bn-fresh.config.cjs" "$root/jest.split-bn-public.config.cjs" .
mkdir -p test/jest/split-scripts; cp -r "$checkout/corp" test/jest/split-scripts/; cp "$checkout/helpers.js" test/jest/split-scripts/
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=4096}"
export CORP_EXPECTED_SHA256="$expected" CORP_CHECKPOINT="$profile" CORP_PATHS="$checkout/script-paths.json"
echo "Evidence directory: $results; scripts: $(git -C "$checkout" rev-parse HEAD)"
for node in "$@"; do
  case "$node" in 1|2|3|4) v=1;; 5) v=.75;; 6|7|15) v=.2;; 9|10) v=.5;; 11) v=.1;; 13) v=.001;; 14) v=.4;; 12) v="${CORP_BN12_VALUATION:?set matching actual BN12 valuation}";; 8) echo "BN8 corporate feature disabled"; continue;; *) echo "Unsupported BN $node"; exit 2;; esac
  read -r min pref r2 r3 < <(python3 -c 'import sys;v=float(sys.argv[1]);print(*(round(x*v) for x in (435e9,480e9,7.5e12,11115908300000)))' "$v")
  name="Integrated-BN$node-seed${CORP_FRESH_SEED_OFFSET:-0}-Q${CORP_Q_FOCUSED:-1}"
  CORP_FRESH_NODE="$node" CORP_EXPECTED_BN_VALUATION="$v" CORP_Q_FOCUSED="${CORP_Q_FOCUSED:-1}" CORP_LOW_PILOT="${CORP_LOW_PILOT:-0}" CORP_R1_MIN_OFFER="$min" CORP_R1_PREFERRED_OFFER="$pref" CORP_R1_CASH_RECOVERY=1 CORP_FRESH_R2_GOAL="$r2" CORP_R3_MIN_OFFER="$r3" CORP_R3_RESERVE_PCT=35 CORP_FRESH_MAX_STATES="${CORP_FRESH_MAX_STATES:-150000}" CORP_ALLOW_CENSORED=1 CORP_IPO_STATE_OUT="$results/$name-ipo.json" CORP_FRESH_RESULT="$results/$name-private.json" ./node_modules/.bin/jest --config jest.split-bn-fresh.config.cjs --runInBand test/jest/SplitBNFresh.test.ts 2>&1 | tee "$results/$name-private.log" || { echo "$name private error"; continue; }
  [[ -s "$results/$name-ipo.json" ]] || { echo "$name censored before IPO"; continue; }
  f="$results/$name-ipo.json"
  CORP_IPO_STATE="$f" CORP_EXPECTED_IPO_SHA="$(sha256sum "$f"|cut -d' ' -f1)" CORP_VARIANT=surge CORP_Q_FOCUSED="${CORP_Q_FOCUSED:-1}" CORP_PUBLIC_MODE="${CORP_PUBLIC_MODE:-auto}" CORP_PUBLIC_STATES="${CORP_PUBLIC_STATES:-150000}" CORP_MILESTONE_TARGET="${CORP_MILESTONE_TARGET:-1e18}" CORP_AB_RESULT="$results/$name-public.json" CORP_MILESTONE_STATE_OUT="$results/$name-final.json" ./node_modules/.bin/jest --config jest.split-bn-public.config.cjs --runInBand test/jest/SplitBNPublic.test.ts 2>&1 | tee "$results/$name-public.log" || echo "$name public error"
done
echo "Completed cross-BN screen: $results"
