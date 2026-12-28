#!/usr/bin/env bash
# Use native gang processor; IPC is synchronous test adaptation, not a complete autopilot run.
# Usage: run-gang.sh profile.gz sha256 scripts-checkout BN combat|hacking game-hours seed options-json
set -euo pipefail
umask 077
[[ $# -eq 8 ]] || { echo "Usage: $0 profile.gz sha256 scripts-checkout BN combat|hacking game-hours seed options-json" >&2; exit 2; }
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
profile="$(realpath "$1")"; expected="$2"; scripts="$(realpath "$3")"; bn="$4"; faction="$5"; hours="$6"; seed="$7"; options="$8"
[[ "$(sha256sum "$profile"|cut -d' ' -f1)" = "$expected" ]]
work="$(mktemp -d "${BITNODE_WORK_PARENT:-/tmp}/gang-pilot.XXXXXXXX")"; engine="$work/engine"
mkdir -p "$work/results"
git clone --quiet --depth 1 --branch v3.0.2 https://github.com/bitburner-official/bitburner-src.git "$engine"
[[ "$(git -C "$engine" rev-parse HEAD)" = 5b36fe243bf74d3b667a9224f3a8579e61b24f28 ]]
cd "$engine"
npm ci --cache "${BITNODE_NPM_CACHE:-$work/npm-cache}" --ignore-scripts --no-audit --no-fund > "$work/npm.log" 2>&1
cp "$here/GangNative.test.ts" test/jest/
cp "$here/jest.gang-native.config.cjs" .
mkdir -p test/jest/gang-native-scripts
cp "$here/gang-native-helpers.js" test/jest/gang-native-scripts/helpers.js
cp "$scripts/helpers.js" test/jest/gang-native-scripts/real-helpers.js
python3 - "$scripts/gangs/gangs.js" <<'PY'
from pathlib import Path
import sys
source = Path(sys.argv[1]).read_text()
assert source.count("while (true) {") >= 1
Path("test/jest/gang-native-scripts/exact.js").write_text(source.replace("while (true) {", "while (!ns.__end) {", 1))
PY
GANG_PROFILE="$profile" GANG_VARIANT=exact GANG_FACTION="$faction" GANG_NODE="$bn" GANG_HOURS="$hours" GANG_SEED="$seed" GANG_OPTIONS="$options" GANG_OUTPUT="$work/results/gang.json" ./node_modules/.bin/jest --config jest.gang-native.config.cjs --runInBand test/jest/GangNative.test.ts 2>&1 | tee "$work/results/gang.log"
echo "Result: $work/results/gang.json"
