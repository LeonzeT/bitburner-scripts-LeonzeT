#!/usr/bin/env bash
# Native sequencing experiment starts at a common synthetic attained SF prefix.
# Only actual game callbacks grant source-file credit AFTER that starting point.
set -euo pipefail
mode="${2:-gate}"
order=legacy
seed=0
lane="${1:?control or frontload}"
[[ "$lane" == frontload ]] # one approved candidate only; historical control reused
[[ "$mode" == gate || "$mode" == tier1 ]]
[[ "$order" == legacy || "$order" == reordered ]]
export HACK_TIMER_SINGLE_SCAN=1 HACK_TIMER_INDEXED_QUEUE=1
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
out="$root/frontload-results/$lane"
mkdir -p "$out" "$RUNNER_TEMP"
profile="$RUNNER_TEMP/sequence-synthetic-prefix.gz"
python3 - "$profile" <<'PY'
import gzip,json,sys
p={"data":{"sourceFiles":{"data":[[1,2],[4,3],[5,1]]}}}
with gzip.open(sys.argv[1],"wt",encoding="utf-8") as f:json.dump({"data":{"PlayerSave":json.dumps(p)}},f)
PY
export HACK_PROFILE="$profile" HACK_PROFILE_SHA="$(sha256sum "$profile"|cut -d' ' -f1)"
export HACK_SCRIPTS="$root" HACK_STRATEGY=autopilot.js HACK_ARGS_JSON='[]' HACK_SEQUENCE_NAME="$order"
export HACK_SEED="$seed" HACK_SEED_PREIMPORT=1 HACK_HOST_YIELD_IMMEDIATE=1 HACK_WORKER_MAP_REALM=1 HACK_FILE_MODULES=1
export BN_OBSERVE_COMPLETION=1 BN_REQUIRE_AUTOPILOT=1
export HACK_TRACE_JSONL="$out/samples.jsonl" HACK_SEQUENCE_EVENTS="$out/transitions.jsonl" HACK_TERMINAL_JSONL="$out/terminal-errors.jsonl" HACK_RESULT="$out/workload.json" HACK_PERF_DIR="$out"
if [[ "$order" == legacy ]]; then export HACK_NODE=3; else export HACK_NODE=2; fi
# Same route strategy in both arms. Corp auto is ON (BN3 native seed and
# accessible later), and native hacking/factions/gang/stock/hacknet remain
# available. No game state is granted; no forced completion path.
# Headless omissions are explicit: casino UI/cheat, Go, and infiltration.
# Sleeves/grafting/Bladeburner locked by actual SF prefix; no artificial unlock.
export BN_AUTOPILOT_CONFIG_JSON="$(python3 - "$order" "$lane" <<'PY'
import json,sys
p={"bn-sequence-pilot":sys.argv[1],"bn3-bootstrap-pilot":False,"contractor-admission-pilot":True,"startup-shared-ram-pilot":True,"next-bn":0,
   "gang-handoff-pilot":True,"idle-crime-pilot":True,"headless-pilot":True,
   "benchmark-skip-go":True,"disable-casino":True,"disable-casino-crimes":True,
   "disable-auto-destroy-bn":False,"no-tail-windows":True,"corp-mode":"auto",
   "corp-growth-pilot":False,"corp-q-focused":False,"corp-low-valuation-pilot":False,"r3-decision-window":True,
   "disable-bladeburner":False,"infiltration-mode":"off","early-aug-budget-pilot":False}
p.update({"disable-casino":False,"disable-casino-crimes":False,"infiltration-mode":"bootstrap","frontload-home-pilot":sys.argv[2]=="frontload"})
print(json.dumps(p))
PY
)"
if [[ "$mode" == gate ]]; then
    export HACK_DURATION_SECONDS=8100 HACK_SAMPLE_SECONDS=180 HACK_WALL_TIMEOUT_MS=900000
    export HACK_UI_CASH_MODEL=1 HACK_FRONTLOAD_OBSERVE=1 HACK_SHARED_RAM_PROOF=1
    unset HACK_UI_MODEL_VALIDATION HACK_UI_MODEL_WORKER_FIXTURE HACK_UI_MODEL_RESET_FIXTURE HACK_UI_MODEL_STALE_FIXTURE
    host_limit=16m
else
    # Conditional five-credit pilot. Never run unbounded; compare exact common
    # inventory time only when both arms attain it. Otherwise right-censor.
    export HACK_DURATION_SECONDS=432000 HACK_SAMPLE_SECONDS=180 HACK_WALL_TIMEOUT_MS=9000000 HACK_UI_CASH_MODEL=1 HACK_FRONTLOAD_OBSERVE=1 HACK_FRONTLOAD_STOP_FIRST_CREDIT=1
    unset HACK_UI_MODEL_VALIDATION HACK_UI_MODEL_WORKER_FIXTURE HACK_UI_MODEL_RESET_FIXTURE HACK_UI_MODEL_STALE_FIXTURE
    host_limit=155m
fi
export HACK_R3_TRIAL_OBSERVE=1 HACK_R3_EVENTS="$out/corp-stage-events.jsonl"
: "${HACK_R3_HIST_SAMPLES:?verified historical raw samples required}"
if [[ "$mode" == gate ]]; then export HACK_R3_PREFIX_CUTOFF=8100; else export HACK_R3_PREFIX_CUTOFF=106020; fi
printf 'mode=%s\norder=%s\nseed=%s\nstart_node=%s\nsource_files=synthetic common SF1=2 SF4=3 SF5=1\ncommon_target=SF1=3 SF2=1 SF3=3 SF4=3 SF5=1\nengine=5b36fe243bf74d3b667a9224f3a8579e61b24f28\nruntime_base=6d482ab45d6f5e427c08a97a05a55f83a094b67e\nrevision=%s\nseed_preimport=1\nhost_yield_immediate=1\nworker_map_realm=1\nstop_on_native_error=1\nduration_seconds=%s\nsample_seconds=%s\njest_wall_timeout_ms=%s\nshell_wall_limit=%s\nstrategy_config=%s\n' \
    "$mode" "$order" "$seed" "$HACK_NODE" "$(git -C "$root" rev-parse HEAD)" "$HACK_DURATION_SECONDS" "$HACK_SAMPLE_SECONDS" \
    "$HACK_WALL_TIMEOUT_MS" "$host_limit" "$BN_AUTOPILOT_CONFIG_JSON" > "$out/manifest.txt"
printf 'timer_single_scan=1\ntimer_indexed_queue=1\nui_cash_model=1\nfrontload_observe=1\nr3_decision_window=1\nr3_prefix_cutoff=%s\nlane=%s\n' "$HACK_R3_PREFIX_CUTOFF" "$lane" >> "$out/manifest.txt"
set +e
timeout --kill-after=15s "$host_limit" bash "$here/run-sequence-native.sh" progression 2>&1 | tee "$out/runner.log"
rc=${PIPESTATUS[0]}
set -e
[[ "$rc" -ne 0 ]] || [[ -s "$out/workload.json" ]] || rc=1
printf 'exit_code=%s\n' "$rc" >> "$out/manifest.txt"
exit "$rc"
