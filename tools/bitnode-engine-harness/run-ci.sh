#!/usr/bin/env bash
# CI-only, synthetic Source-File fixture. No user save or secrets are read.
set -euo pipefail
mode="${1:?smoke, diagnostic, import-probe, analyzer-probe, startup-check, contract-probe, comparison, multi-comparison, completion-check, or completion-comparison}"
seed="${2:-0}"
policy="${3:-off}"
probe="${4:-full}"
[[ "$probe" == full || "$probe" == import-only || "$probe" == no-import || "$probe" == default || "$probe" == forced-fallback || "$probe" == legacy || "$probe" == direct || "$probe" == absent-original || "$probe" == absent-guarded || "$probe" == absent-forced || "$probe" == present-guarded || "$probe" == present-original || "$probe" == present-forced ]]
[[ "$mode" == smoke || "$mode" == diagnostic || "$mode" == import-probe || "$mode" == analyzer-probe || "$mode" == startup-check || "$mode" == contract-probe || "$mode" == comparison || "$mode" == multi-comparison || "$mode" == completion-check || "$mode" == completion-comparison || "$mode" == profile-gate || "$mode" == profile-control || "$mode" == profile-sampled || "$mode" == timer-gate || "$mode" == timer-control || "$mode" == timer-trace ]]
[[ "$seed" == 0 || "$seed" == 42 || "$seed" == 84 || "$seed" == 126 ]]
[[ "$policy" == off || "$policy" == on ]]
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
out="$root/ci-benchmark-results"
mkdir -p "$out" "$RUNNER_TEMP/bitnode-work"
if [[ "${HACK_AUG_TIMING_EXPERIMENT:-0}" == 1 ]]; then
  [[ ( "$mode" == completion-comparison || "$mode" == completion-check ) && "$policy" == on ]]
  [[ "${HACK_INSTALL_TOTAL_THRESHOLD:-}" == 12 || "${HACK_INSTALL_TOTAL_THRESHOLD:-}" == 16 ]]
  export HACK_AUG_TIMING_TRACE_JSONL="$out/aug-timing-events.jsonl"
fi
if [[ "${HACK_STOP_ON_NATIVE_ERROR:-0}" == 1 ]]; then export HACK_TERMINAL_JSONL="$out/terminal-errors.jsonl"; fi
profile="$RUNNER_TEMP/synthetic-profile.gz"
# The harness reads only the sourceFiles map from this minimal envelope.
# Explicit generic progression fixture: SF1/4/10 level 3. It does not represent a user's save.
python3 - "$profile" <<'PY'
import gzip, json, sys
p={"data":{"sourceFiles":{"data":[[1,3],[4,3],[10,3]]}}}
envelope={"data":{"PlayerSave":json.dumps(p)}}
with gzip.open(sys.argv[1],"wt",encoding="utf-8") as f: json.dump(envelope,f)
PY
expected="$(sha256sum "$profile" | cut -d' ' -f1)"
export BITNODE_WORK_PARENT="$RUNNER_TEMP/bitnode-work"
export BITNODE_NPM_CACHE="$RUNNER_TEMP/npm-cache"
export HACK_TRACE_JSONL="$out/samples.jsonl" HACK_SEED="$seed"
export HACK_FILE_MODULES=1
export HACK_SAMPLE_SECONDS=180 HACK_WALL_TIMEOUT_MS=3600000
config='{"gang-handoff-pilot":true,"idle-crime-pilot":true,"headless-pilot":true,"benchmark-skip-go":true,"disable-casino":true,"disable-casino-crimes":true,"disable-auto-destroy-bn":true,"no-tail-windows":true,"corp-mode":"off","disable-bladeburner":true}'
host_limit=70m
args='[]'
if [[ "$mode" == smoke ]]; then
  export HACK_DURATION_SECONDS=60 HACK_SAMPLE_SECONDS=30
  entry=smoke
else
  export BN_REQUIRE_AUTOPILOT=1 BN_SLEEVE_CASH_TARGET=300000
  if [[ "$mode" == contract-probe ]]; then
    export HACK_DURATION_SECONDS=5 HACK_SAMPLE_SECONDS=1 HACK_DIAG_JSONL="$out/startup.jsonl" HACK_CONTRACT_PROBE="$probe"
    host_limit=5m
  elif [[ "$mode" == analyzer-probe ]]; then
    export HACK_DURATION_SECONDS=2 HACK_SAMPLE_SECONDS=1 HACK_DIAG_JSONL="$out/startup.jsonl" HACK_IMPORT_PROBE="$probe" HACK_ANALYZER_PROBE="$probe"
    host_limit=5m
  elif [[ "$mode" == multi-comparison ]]; then
    export HACK_DURATION_SECONDS=43200 HACK_REQUIRE_GANG=1 BN_STOP_RESET_COUNT=3 BN_POST_RESET_SECONDS=900 HACK_WALL_TIMEOUT_MS=5400000
    host_limit=95m
  elif [[ "$mode" == timer-gate || "$mode" == timer-control || "$mode" == timer-trace ]]; then
    export HACK_PERF_DIR="$out" BN_OBSERVE_COMPLETION=1 HACK_SAMPLE_SECONDS=180
    config="$(python3 -c 'import json,sys; p=json.loads(sys.argv[1]); p["disable-auto-destroy-bn"]=False; p["next-bn"]=1; print(json.dumps(p))' "$config")"
    if [[ "$mode" == timer-gate ]]; then
      export HACK_DURATION_SECONDS=540 HACK_HOST_TIMER_TRACE=1 HACK_HOST_TIMER_START=0 HACK_HOST_TIMER_END=540
      host_limit=12m
    else
      export HACK_DURATION_SECONDS=12600 HACK_REQUIRE_GANG=1 HACK_WALL_TIMEOUT_MS=3600000
      host_limit=65m
      if [[ "$mode" == timer-trace ]]; then export HACK_HOST_TIMER_TRACE=1 HACK_HOST_TIMER_START=10620 HACK_HOST_TIMER_END=11520; fi
    fi
  elif [[ "$mode" == profile-gate || "$mode" == profile-control || "$mode" == profile-sampled ]]; then
    export HACK_PERF_DIR="$out" BN_OBSERVE_COMPLETION=1
    config="$(python3 -c 'import json,sys; p=json.loads(sys.argv[1]); p["disable-auto-destroy-bn"]=False; p["next-bn"]=1; print(json.dumps(p))' "$config")"
    export HACK_SAMPLE_SECONDS=180
    if [[ "$mode" == profile-gate ]]; then
      export HACK_DURATION_SECONDS=540 HACK_CPU_PROFILE=1 HACK_PROFILE_WINDOWS='[[0,540]]'
      host_limit=12m
    else
      export HACK_DURATION_SECONDS=12600 HACK_REQUIRE_GANG=1 HACK_PROFILE_WINDOWS='[[0,540],[3600,4140],[10800,11340]]' HACK_WALL_TIMEOUT_MS=3600000
      host_limit=65m
      if [[ "$mode" == profile-sampled ]]; then export HACK_CPU_PROFILE=1; fi
    fi
  elif [[ "$mode" == completion-check || "$mode" == completion-comparison ]]; then
    # Native victory is only enabled on the fresh synthetic benchmark.
    # No gifted progress; change the observation window, not the strategy.
    export BN_OBSERVE_COMPLETION=1
    config="$(python3 -c 'import json,sys; p=json.loads(sys.argv[1]); p["disable-auto-destroy-bn"]=False; p["next-bn"]=1; print(json.dumps(p))' "$config")"
    if [[ "$mode" == completion-check ]]; then
      export HACK_DURATION_SECONDS=600 HACK_SAMPLE_SECONDS=30 HACK_DIAG_JSONL="$out/startup.jsonl"
      host_limit=12m
    else
      # Keep the original 24 h horizon by default; isolated long retry may
      # choose 48 h. The prior 150-minute Jest / 155-minute shell caps remain.
      horizon="${HACK_COMPLETION_HORIZON_SECONDS:-86400}"
      [[ "$horizon" == 86400 || "$horizon" == 172800 ]]
      export HACK_DURATION_SECONDS="$horizon" HACK_REQUIRE_GANG=1 HACK_SAMPLE_SECONDS=180 HACK_WALL_TIMEOUT_MS=9000000
      if [[ "${HACK_COMPLETION_TIMING:-0}" == 1 ]]; then export HACK_PERF_DIR="$out"; fi
      host_limit=155m
    fi
  elif [[ "$mode" == startup-check ]]; then
    export HACK_DURATION_SECONDS=600 HACK_SAMPLE_SECONDS=30 HACK_DIAG_JSONL="$out/startup.jsonl"
    host_limit=12m
  elif [[ "$mode" == import-probe ]]; then
    export HACK_DURATION_SECONDS=5 HACK_SAMPLE_SECONDS=1 HACK_DIAG_JSONL="$out/startup.jsonl" HACK_IMPORT_PROBE="$probe"
    host_limit=5m
  elif [[ "$mode" == diagnostic ]]; then
    export HACK_DURATION_SECONDS=60 HACK_SAMPLE_SECONDS=1 HACK_DIAG_JSONL="$out/startup.jsonl"
    host_limit=5m
  else
    export HACK_DURATION_SECONDS=14400 HACK_REQUIRE_GANG=1 BN_STOP_AFTER_AUG_SECONDS=900
  fi
  export BN_AUTOPILOT_CONFIG_JSON="$(python3 -c 'import json,sys; p=json.loads(sys.argv[1]); p["early-aug-budget-pilot"]=sys.argv[2]=="on"; print(json.dumps(p))' "$config" "$policy")"
  if [[ "${HACK_AUG_TIMING_EXPERIMENT:-0}" == 1 && "$HACK_INSTALL_TOTAL_THRESHOLD" == 16 ]]; then
    export BN_AUTOPILOT_CONFIG_JSON="$(python3 -c 'import json,sys; p=json.loads(sys.argv[1]); p["install-at-aug-plus-nf-count"]=16; print(json.dumps(p))' "$BN_AUTOPILOT_CONFIG_JSON")"
  fi
  entry=autopilot.js
  if [[ "$mode" == contract-probe ]]; then
    unset BN_REQUIRE_AUTOPILOT
    case "$probe" in
      legacy) entry=Tasks/contractor.js.solver.js ;;
      direct) entry=coding-contracts.js ;;
      *) exit 2 ;;
    esac
  elif [[ "$mode" == analyzer-probe ]]; then
    unset BN_REQUIRE_AUTOPILOT
    entry=analyze-hack.js
    case "$probe" in
      default|absent-guarded) args='["--all","--silent"]' ;;
      forced-fallback|absent-forced) args='["--all","--silent","--disable-formulas-api"]' ;;
      present-guarded) export HACK_ANALYZER_PRESENT=1; args='["--all","--silent"]' ;;
      present-original|absent-original)
        if [[ "$probe" == present-original ]]; then export HACK_ANALYZER_PRESENT=1; fi
        export HACK_ANALYZER_ORIGINAL="$RUNNER_TEMP/original-analyze-hack.js"
        git -C "$root" show 429d1edc7dd985f6c04b4437449f34f52edfb768:analyze-hack.js > "$HACK_ANALYZER_ORIGINAL"
        args='["--all","--silent"]' ;;
      present-forced) export HACK_ANALYZER_PRESENT=1; args='["--all","--silent","--disable-formulas-api"]' ;;
      *) exit 2 ;;
    esac
  elif [[ "$mode" == import-probe && "$probe" != full ]]; then
    unset BN_REQUIRE_AUTOPILOT
    case "$probe" in
      import-only) entry=native-import-probe.js ;;
      no-import) entry=native-noimport-probe.js ;;
    esac
  fi
fi
printf 'mode=%s\nseed=%s\npolicy=%s\nprobe=%s\nsource_files=synthetic SF1=3 SF4=3 SF10=3\nmodule_adapter=file-esm\nrevision=%s\nengine=5b36fe243bf74d3b667a9224f3a8579e61b24f28\n' "$mode" "$seed" "$policy" "$probe" "$(git -C "$root" rev-parse HEAD)" > "$out/manifest.txt"
printf 'seed_preimport=%s\nhost_yield_immediate=%s\nworker_map_realm=%s\nstop_on_native_error=%s\n' "${HACK_SEED_PREIMPORT:-0}" "${HACK_HOST_YIELD_IMMEDIATE:-0}" "${HACK_WORKER_MAP_REALM:-0}" "${HACK_STOP_ON_NATIVE_ERROR:-0}" >> "$out/manifest.txt"
printf 'timer_single_scan=%s\ntimer_indexed_queue=%s\n' "${HACK_TIMER_SINGLE_SCAN:-0}" "${HACK_TIMER_INDEXED_QUEUE:-0}" >> "$out/manifest.txt"
if [[ "${HACK_AUG_TIMING_EXPERIMENT:-0}" == 1 ]]; then printf 'install_total_threshold=%s\ntiming_observer=1\n' "$HACK_INSTALL_TOTAL_THRESHOLD" >> "$out/manifest.txt"; fi
printf 'duration_seconds=%s\nsample_seconds=%s\njest_wall_timeout_ms=%s\nshell_wall_limit=%s\nstrategy_config=%s\n' "$HACK_DURATION_SECONDS" "$HACK_SAMPLE_SECONDS" "$HACK_WALL_TIMEOUT_MS" "$host_limit" "${BN_AUTOPILOT_CONFIG_JSON:-}" >> "$out/manifest.txt"
set +e
timeout --kill-after=15s "$host_limit" bash "$root/tools/bitnode-engine-harness/run-bitnode.sh" "$profile" "$expected" "$root" 2 "$entry" "$args" 2>&1 | tee "$out/runner.log"
rc=${PIPESTATUS[0]}
set -e
for work in "$BITNODE_WORK_PARENT"/bitnode-pilot.*; do
  [[ -d "$work" ]] || continue
  for f in "$work"/npm.log "$work"/results/workload.json; do
    [[ ! -f "$f" ]] || cp -- "$f" "$out/"
  done
done
# No profile, native save, checkout, or secrets in uploaded artifacts.
[[ "$rc" -ne 0 ]] || [[ -s "$out/workload.json" ]] || rc=1
printf 'exit_code=%s\n' "$rc" >> "$out/manifest.txt"
exit "$rc"
