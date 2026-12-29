#!/usr/bin/env bash
# Jest with failures and the summary only.
#   scripts/test-quiet.sh [jest pattern or file ...]     default: the whole suite
set -uo pipefail
cd "$(dirname "$0")/.."
LOG="$(mktemp)"; trap 'rm -f "$LOG"' EXIT
CI=true npx react-scripts test --watchAll=false --silent --maxWorkers="${JEST_WORKERS:-4}" "$@" > "$LOG" 2>&1
code=$?
grep -vE '^PASS |^\s*$|^(Snapshots|Time|Ran all)' "$LOG"
exit "$code"
