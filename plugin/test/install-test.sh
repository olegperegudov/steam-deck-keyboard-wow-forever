#!/bin/sh
# install.sh against a pretend Deck: a home folder of its own, small zips, no root, no systemd.
set -eu
repo=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/keyboard-install-XXXXXX")
export HOME="$work/deck" DECKY_HOME="$work/deck/homebrew" SUDO=env
plugins=$DECKY_HOME/plugins
here=$plugins/steam-deck-keyboard
packs=$here/dist/keyboard/swipe/langs
mkdir -p "$plugins" "$work/bin"
stub() { printf '#!/bin/sh\n%s\n' "$2" > "$work/bin/$1" && chmod +x "$work/bin/$1"; }
stub systemctl "echo \"\$*\" >> $work/systemctl.log"
stub chown "exit 0"
stub pgrep "test -f $work/game"
command -v sha256sum > /dev/null || stub sha256sum 'exec shasum -a 256 "$@"'
export PATH="$work/bin:$PATH"

release() { # version, languages
  python3 - "$work/$1.zip" "$@" << 'EOF'
import hashlib, sys, zipfile
out, version, *langs = sys.argv[1:]
with zipfile.ZipFile(out, "w") as z:
    z.writestr("steam-deck-keyboard/package.json", f'{{\n  "version": "{version}"\n}}\n')
    for code in langs:
        z.writestr(f"steam-deck-keyboard/dist/keyboard/swipe/langs/{code}/lang.json", f'{{"code": "{code}", "name": "{code}"}}\n')
open(out + ".sha256", "w").write(hashlib.sha256(open(out, "rb").read()).hexdigest() + "  steam-deck-keyboard.zip\n")
EOF
}
fails=0
check() { if [ "$2" = "$3" ]; then echo "PASS $1"; else echo "FAIL $1: expected '$3', got '$2'" && fails=1; fi; }
run() { if sh "$repo/install.sh" "$@" > "$work/last.log" 2>&1 < /dev/null; then echo ok; else echo refused; fi; }
state() { echo "$(sed -n 's/.*"version": "\(.*\)".*/\1/p' "$here/package.json" 2> /dev/null) $(cd "$packs" 2> /dev/null && echo *)"; }

release 1.0.0 de fr ru
release 1.1.0 de fr ru
release 1.2.0 de fr ru
echo broken >> "$work/1.2.0.zip"

check "without languages it asks, and does not guess" "$(run --file "$work/1.0.0.zip")" refused
check "an unknown language is refused" "$(run --file "$work/1.0.0.zip" --langs "en xx")" refused
check "nothing was installed so far" "$(state)" " "
mkdir -p "$plugins/VaporType" && echo mine > "$plugins/VaporType/file"
check "installs" "$(run --file "$work/1.0.0.zip" --langs "en,de")" ok
check "only the chosen language" "$(state)" "1.0.0 de"
check "VaporType is moved, not deleted" "$(cat "$HOME/.local/share/steam-deck-keyboard/VaporType/file")" mine
check "and is out of Decky" "$(ls "$plugins")" steam-deck-keyboard
check "Decky was restarted" "$(head -1 "$work/systemctl.log")" "restart plugin_loader.service"
mkdir "$packs/nl"
touch "$work/game"
check "refuses while a game runs" "$(run --file "$work/1.1.0.zip")" refused
check "goes on with --force" "$(run --file "$work/1.1.0.zip" --force)" ok
rm "$work/game"
check "an update keeps the languages, added ones too" "$(state)" "1.1.0 de nl"
check "a damaged download is refused" "$(run --file "$work/1.2.0.zip")" refused
check "and the old version stays" "$(state)" "1.1.0 de nl"
check "rolls back" "$(run --rollback)" ok
check "to the version before, as it was" "$(state)" "1.0.0 de nl"
check "English only" "$(run --file "$work/1.1.0.zip" --langs en)" ok
check "leaves no language folder" "$(state)" "1.1.0 *"
exit $fails
