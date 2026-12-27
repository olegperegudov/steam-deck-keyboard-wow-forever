#!/bin/sh
# Every test, about 15 minutes; writes test-record.json, without which nothing is packaged
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d "${TMPDIR:-/tmp}/keyboard-release-XXXXXX")
pnpm run build > /dev/null
node scripts/provenance.mjs snapshot > "$work/before.json"
mkdir "$work/logs"
OUT="$work/logs" bash keyboard/sim/test-all.sh
python3 test/backend-test.py > "$work/backend.log" 2>&1 || { cat "$work/backend.log" && exit 1; }
tail -1 "$work/backend.log"
node test/plugin-sim.mjs
node scripts/provenance.mjs record "$work/before.json"
