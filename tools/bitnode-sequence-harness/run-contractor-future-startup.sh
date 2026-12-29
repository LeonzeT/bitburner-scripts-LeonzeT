#!/usr/bin/env bash
# Native sequencing experiment starts at a common synthetic attained SF prefix.
# Only actual game callbacks grant source-file credit AFTER that starting point.
set -euo pipefail
mode=gate
order=legacy
seed=0
profile_name="${1:?2,10,8,9,9late}"
node="${profile_name%late}"
lane="${2:?reference or candidate}"
[[ "$profile_name" == 2 || "$profile_name" == 10 || "$profile_name" == 8 || "$profile_name" == 9 || "$profile_name" == 9late ]]
[[ "$lane" == reference || "$lane" == candidate ]]
export HACK_CONTRACTOR_STARTUP_FIXTURE=1 HACK_CONTRACTOR_FUTURE_PROFILE="$profile_name"
[[ "$mode" == gate || "$mode" == tier1 ]]
[[ "$order" == legacy || "$order" == reordered ]]
export HACK_TIMER_SINGLE_SCAN=1 HACK_TIMER_INDEXED_QUEUE=1
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
out="$root/contractor-future-results/$profile_name-$lane"
mkdir -p "$out" "$RUNNER_TEMP"
profile="$RUNNER_TEMP/sequence-synthetic-prefix.gz"
python3 - "$profile" "$profile_name" <<'PY'
import gzip,json,sys
sf={
"2":{1:3,3:3,4:3,5:1},
"10":{1:3,2:1,3:3,4:3,5:1},
"8":{1:3,2:1,3:3,4:3,5:1,10:1},
"9":{1:3,2:1,3:3,4:3,5:1,7:1,8:2,10:1,13:1},
"9late":{1:3,2:3,3:3,4:3,5:3,7:1,8:2,9:2,10:1,11:3,13:3,14:3}
}[sys.argv[2]]
p={"data":{"sourceFiles":{"data":list(sf.items())}}}
with gzip.open(sys.argv[1],"wt",encoding="utf-8") as f:json.dump({"data":{"PlayerSave":json.dumps(p)}},f)
PY
export HACK_PROFILE="$profile" HACK_PROFILE_SHA="$(sha256sum "$profile"|cut -d' ' -f1)"
export HACK_SCRIPTS="$root" HACK_STRATEGY=autopilot.js HACK_ARGS_JSON='[]' HACK_SEQUENCE_NAME="$order"
export HACK_SEED="$seed" HACK_SEED_PREIMPORT=1 HACK_HOST_YIELD_IMMEDIATE=1 HACK_WORKER_MAP_REALM=1 HACK_FILE_MODULES=1
export BN_OBSERVE_COMPLETION=1 BN_REQUIRE_AUTOPILOT=1
export HACK_TRACE_JSONL="$out/samples.jsonl" HACK_SEQUENCE_EVENTS="$out/transitions.jsonl" HACK_TERMINAL_JSONL="$out/terminal-errors.jsonl" HACK_RESULT="$out/workload.json" HACK_PERF_DIR="$out"
export HACK_NODE="$node"
# Same route strategy in both arms. Corp auto is ON (BN3 native seed and
# accessible later), and native hacking/factions/gang/stock/hacknet remain
# available. No game state is granted; no forced completion path.
# Headless omissions are explicit: casino UI/cheat, Go, and infiltration.
# Sleeves/grafting/Bladeburner locked by actual SF prefix; no artificial unlock.
export BN_AUTOPILOT_CONFIG_JSON="$(python3 - "$order" "$lane" <<'PY'
import json,sys
p={"bn-sequence-pilot":sys.argv[1],"bn3-bootstrap-pilot":False,"next-bn":0,
   "gang-handoff-pilot":True,"idle-crime-pilot":True,"headless-pilot":True,
   "benchmark-skip-go":True,"disable-casino":True,"disable-casino-crimes":True,
   "disable-auto-destroy-bn":False,"no-tail-windows":True,"corp-mode":"auto",
   "corp-growth-pilot":False,"corp-q-focused":False,"corp-low-valuation-pilot":False,
   "disable-bladeburner":False,"infiltration-mode":"off","early-aug-budget-pilot":False}
if sys.argv[2]=="candidate":p["contractor-admission-pilot"]=True
print(json.dumps(p))
PY
)"
if [[ "$mode" == gate ]]; then
    export HACK_DURATION_SECONDS=1200 HACK_SAMPLE_SECONDS=60 HACK_WALL_TIMEOUT_MS=600000
    # Contractor process events are captured by bounded native observer only.
    host_limit=12m
else
    # Conditional five-credit pilot. Never run unbounded; compare exact common
    # inventory time only when both arms attain it. Otherwise right-censor.
    export HACK_DURATION_SECONDS=121500 HACK_SAMPLE_SECONDS=180 HACK_WALL_TIMEOUT_MS=18000000
    host_limit=305m
fi
printf 'mode=%s\norder=%s\nseed=%s\nstart_node=%s\nsource_files=synthetic actual legacy route prefix from named fixture\ncommon_target=SF1=3 SF2=1 SF3=3 SF4=3 SF5=1\nengine=5b36fe243bf74d3b667a9224f3a8579e61b24f28\nruntime_base=6d482ab45d6f5e427c08a97a05a55f83a094b67e\nrevision=%s\nseed_preimport=1\nhost_yield_immediate=1\nworker_map_realm=1\nstop_on_native_error=1\nduration_seconds=%s\nsample_seconds=%s\njest_wall_timeout_ms=%s\nshell_wall_limit=%s\nstrategy_config=%s\n' \
    "$mode" "$order" "$seed" "$HACK_NODE" "$(git -C "$root" rev-parse HEAD)" "$HACK_DURATION_SECONDS" "$HACK_SAMPLE_SECONDS" \
    "$HACK_WALL_TIMEOUT_MS" "$host_limit" "$BN_AUTOPILOT_CONFIG_JSON" > "$out/manifest.txt"
printf 'timer_single_scan=1\ntimer_indexed_queue=1\nfuture_profile=%s\n' "$profile_name" >> "$out/manifest.txt"
set +e
timeout --kill-after=15s "$host_limit" bash "$here/run-sequence-native.sh" progression 2>&1 | tee "$out/runner.log"
rc=${PIPESTATUS[0]}
set -e
[[ "$rc" -ne 0 ]] || [[ -s "$out/workload.json" ]] || rc=1
printf 'exit_code=%s\n' "$rc" >> "$out/manifest.txt"
exit "$rc"
