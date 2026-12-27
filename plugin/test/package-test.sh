#!/bin/sh
# The packager takes only tested files. Runs on a copy with a test record of its own.
set -eu
repo=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/keyboard-pkg-XXXXXX")
tar -C "$repo" --exclude=node_modules --exclude=.steamui --exclude=.git --exclude=out --exclude='*.onnx' --exclude=./docs -cf - . | tar -C "$work" -xf -
cd "$work/plugin"
node scripts/provenance.mjs snapshot > before.json
node scripts/provenance.mjs record before.json > /dev/null
fails=0
expect() {
  if sh scripts/package.sh > last.log 2>&1; then got=packed; else got=refused; fi
  if [ "$got" = "$1" ]; then echo "PASS $2"; else echo "FAIL $2: $got" && cat last.log && fails=1; fi
}
expect packed "packs the tested files"
cp out/steam-deck-keyboard.zip first.zip
expect packed "packs them again"
if cmp -s first.zip out/steam-deck-keyboard.zip; then echo "PASS the same files give the same zip"; else echo "FAIL the zip differs" && fails=1; fi
echo >> ../CHANGELOG.md
expect packed "a changed text needs no new test run"
echo "x" > dist/extra.js
expect refused "refuses an extra file in dist/"
rm dist/extra.js
cp main.py main.bak && echo "#" >> main.py
expect refused "refuses a changed main.py"
mv main.bak main.py
echo "//" >> ../engine/nn.js
expect refused "refuses a source that is newer than the build"
exit $fails
