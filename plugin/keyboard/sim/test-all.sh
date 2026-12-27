#!/usr/bin/env bash
# Every simulator suite and the engine gates, JOBS at a time (2: more makes timing tests fail). Mac and Linux.
# Needs Steam's own UI files (scripts/fetch-steamui.sh) and Chrome (CHROME=path), so it runs locally, not in CI.
set -uo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
out=${OUT:-$(mktemp -d "${TMPDIR:-/tmp}/keyboard-tests-XXXXXX")}
mac="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
[ -n "${CHROME:-}" ] || { [ -x "$mac" ] && export CHROME=$mac; }
export GLYPHS=${GLYPHS:-$root/../.steamui/glyphs}
export root out
start=$SECONDS

# one <log name> <folder> <command...>: at most 15 minutes, the exit code goes into the last line of the log
one() {
  name=$1 dir=$2
  shift 2
  (cd "$root/$dir" && perl -e 'alarm 900; exec @ARGV' "$@") > "$out/$name.log" 2>&1
  echo "exit $?" >> "$out/$name.log"
}
export -f one

{
  for f in "$root"/sim/test.mjs "$root"/sim/*-test.mjs; do
    n=$(basename "$f" .mjs)
    [ "$n" = perf-test ] || echo "one $n sim node $n.mjs"
  done
  echo "one swipe-test-modes sim env WITH_MODES=1 node swipe-test.mjs"
  echo "one gates bench node gates.mjs --jobs 2"
} | tr '\n' '\0' | xargs -0 -P "${JOBS:-2}" -I{} bash -c '{}'
one perf-test sim node perf-test.mjs # alone: it measures time

fail=0
for log in "$out"/*.log; do
  n=$(basename "$log" .log)
  p=$(grep -c '^PASS' "$log")
  f=$(grep -c '^FAIL' "$log")
  s=ok
  if [ "$(tail -1 "$log")" != "exit 0" ] || [ "$f" != 0 ]; then s=FAIL fail=1; fi
  printf '%-18s %-4s pass %-3s fail %s\n' "$n" "$s" "$p" "$f"
  [ "$s" = ok ] || grep -m 8 -E '^FAIL|Error' "$log" | sed 's/^/    /'
done
echo "logs: $out  wall: $((SECONDS - start)) s"
exit $fail
