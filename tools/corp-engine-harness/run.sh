#!/usr/bin/env bash
# Isolated test of the v3.0.2 corporation engine. Never imports or changes a live game.
set -euo pipefail
umask 077
if [[ $# -lt 2 || $# -gt 3 ]]; then
  echo "Usage: $0 checkpoint.json.gz expected_sha256 [candidate_checkout]" >&2
  exit 2
fi
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
tools="$root/tools/corp-engine-harness"
checkpoint="$(realpath "$1")"
expected="$2"
candidate=""
if [[ $# == 3 ]]; then candidate="$(realpath "$3")"; fi
baseline="$(realpath "${CORP_BASELINE_DIR:-$root}")"
work="$(mktemp -d "${CORP_WORK_PARENT:-/tmp}/corp-engine.XXXXXXXX")"
engine="$work/bitburner"
echo "Isolated output: $work"
echo "Baseline revision: $(git -C "$baseline" rev-parse HEAD)"
if [[ -n "$candidate" ]]; then echo "Candidate revision: $(git -C "$candidate" rev-parse HEAD)"; fi
git clone --quiet --depth 1 --branch v3.0.2 https://github.com/bitburner-official/bitburner-src.git "$engine"
[[ "$(git -C "$engine" rev-parse HEAD)" == 5b36fe243bf74d3b667a9224f3a8579e61b24f28 ]]
cd "$engine"
npm ci --cache "${CORP_NPM_CACHE:-$work/npm-cache}" --ignore-scripts --no-audit --no-fund > "$work/npm.log" 2>&1
cp "$tools"/Corp*.test.ts test/jest/
cp "$tools"/jest.corp-*.config.cjs .
args=("$checkpoint" "$expected" "$engine" "$baseline")
if [[ -n "$candidate" ]]; then args+=("$candidate"); fi
python3 "$tools/prepare.py" "${args[@]}"
export CORP_CHECKPOINT="$checkpoint" CORP_EXPECTED_SHA256="$expected"
export CORP_IPO_STATE_OUT="$work/ipo-fixture.json"
./node_modules/.bin/jest --config jest.corp-pilot.config.cjs --runInBand test/jest/CorpCheckpointPilot.test.ts 2>&1 | tee "$work/private-public.log"
if [[ -n "$candidate" ]]; then
  export CORP_IPO_STATE="$CORP_IPO_STATE_OUT"
  export CORP_PUBLIC_STATES="${CORP_PUBLIC_STATES:-5000}"
  mkdir -p "$work/ab"
  for s in ${CORP_AB_SEEDS:-0 1 42}; do
    for v in baseline candidate; do
      CORP_SEED_OFFSET="$s" CORP_VARIANT="$v" CORP_AB_RESULT="$work/ab/$v-seed$s.json" \
        ./node_modules/.bin/jest --config jest.corp-public.config.cjs --runInBand test/jest/CorpPublicAB.test.ts 2>&1 | tee "$work/ab/$v-seed$s.log"
    done
  done
  python3 "$tools/summarize.py" "$work/ab"
fi
echo "Private outputs (do not commit saves or derived fixtures): $work"
