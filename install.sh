#!/bin/sh
# Installs or updates the Steam Deck Keyboard. Run it on the Deck, as the normal user:
#   sh install.sh [--langs "en ru de"] [--version 1.0.0] [--file x.zip] [--force] [--check] [--rollback]
#   --langs     languages to install, English is always there; without it: what is installed now, or a question
#   --version   a release other than the latest
#   --file      a zip you already have; <file>.sha256 must lie next to it
#   --force     go on although a game is running (Decky restarts, the game stays)
#   --check     only say whether there is a newer release
#   --rollback  put back the version that was there before the last install
# It asks for your password once: Decky's plugin folder belongs to root.
set -eu

repo=olegperegudov/steam-deck-keyboard-wow-forever
folder=steam-deck-keyboard
plugins=${DECKY_HOME:-$HOME/homebrew}/plugins
keep=$HOME/.local/share/$folder
backup=$keep/previous
sudo=${SUDO:-sudo} # "sudo -S" reads the password from stdin

langs='' version='' file='' force='' check='' rollback=''
while [ $# -gt 0 ]; do
  case $1 in
    --langs | --version | --file)
      [ $# -gt 1 ] || { echo "$1 needs a value" >&2 && exit 2; }
      case $1 in
        --langs) langs=$2 ;;
        --version) version=${2#v} ;;
        --file) file=$2 ;;
      esac
      shift
      ;;
    --force) force=1 ;;
    --check) check=1 ;;
    --rollback) rollback=1 ;;
    *) echo "unknown option $1" >&2 && exit 2 ;;
  esac
  shift
done

die() {
  echo "install.sh: $*" >&2
  exit 1
}
version_in() { sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$1/package.json" 2> /dev/null | head -1; }
langs_in() { [ ! -d "$1" ] || (cd "$1" && for l in *; do [ ! -d "$l" ] || printf '%s ' "$l"; done); }

[ "$(id -u)" -ne 0 ] || die "run this as your normal user (deck), not as root"
[ -d "$plugins" ] || die "Decky Loader is not installed ($plugins is missing); get it from https://decky.xyz first"
have=$(version_in "$plugins/$folder")

if [ -n "$check" ]; then
  # .../releases/latest answers with a redirect to .../releases/tag/v1.0.0
  new=$(curl -fsSLI -o /dev/null -w '%{url_effective}' "https://github.com/$repo/releases/latest" | sed 's|.*/v||')
  echo "installed: ${have:-none}, latest: $new"
  exit 0
fi

if [ -z "$force" ] && pgrep -f 'SteamLaunch AppId=' > /dev/null; then
  die "a game is running. Close it first, or add --force"
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

if [ -n "$rollback" ]; then
  [ -d "$backup" ] || die "there is no earlier version to go back to"
  cp -R "$backup" "$work/$folder"
  new=$(version_in "$backup")
else
  zip=$folder.zip
  if [ -n "$file" ]; then
    cp "$file" "$work/$zip"
    cp "$file.sha256" "$work/$zip.sha256"
  else
    url=https://github.com/$repo/releases/latest/download
    [ -z "$version" ] || url=https://github.com/$repo/releases/download/v$version
    echo "Downloading $url/$zip"
    curl -fsSL --retry 3 -o "$work/$zip" "$url/$zip" || die "download failed"
    curl -fsSL --retry 3 -o "$work/$zip.sha256" "$url/$zip.sha256" || die "checksum download failed"
  fi
  want=$(cut -d' ' -f1 "$work/$zip.sha256")
  got=$(sha256sum "$work/$zip" | cut -d' ' -f1)
  [ "$want" = "$got" ] || die "checksum mismatch: expected $want, got $got"
  python3 -I -m zipfile -e "$work/$zip" "$work"
  new=$(version_in "$work/$folder")
  [ -n "$new" ] || die "not a zip of this keyboard"

  # languages: asked for, else the ones installed now, else a question
  packs=$work/$folder/dist/keyboard/swipe/langs
  mine=$plugins/$folder/dist/keyboard/swipe/langs
  all=$(langs_in "$packs")
  if [ -z "$langs" ] && [ -n "$have" ]; then
    langs="en $(langs_in "$mine")"
  elif [ -z "$langs" ] && [ -t 0 ]; then
    echo "Languages besides English:"
    for l in $all; do echo "  $l  $(sed -n 's/.*"name": *"\([^"]*\)".*/\1/p' "$packs/$l/lang.json" | head -1)"; done
    printf 'Which ones do you want? For example: ru de. Just Enter = English only: '
    read -r langs
    langs="en $langs"
  elif [ -z "$langs" ]; then
    die "say which languages to install, for example --langs \"en ru\". There are: en $all"
  fi
  langs=$(echo "$langs" | tr ',' ' ')
  for l in $langs; do
    [ "$l" = en ] || [ -d "$packs/$l" ] || {
      # a language somebody added on this Deck stays
      [ -d "$mine/$l" ] || die "no language '$l'. There are: en $all"
      cp -R "$mine/$l" "$packs/$l"
    }
  done
  for l in $all; do
    case " $langs " in *" $l "*) ;; *) rm -rf "${packs:?}/$l" ;; esac
  done
fi

if [ -n "$have" ] && [ -z "$rollback" ]; then
  rm -rf "$backup"
  mkdir -p "$keep"
  cp -R "$plugins/$folder" "$backup"
fi

# The only part that runs as root.
cat > "$work/apply.sh" << 'EOF'
set -eu
src=$1 plugins=$2 folder=$3 keep=$4 owner=$5
if [ -d "$plugins/VaporType" ]; then
  # it changes the same keys; the keyboard takes over its words and settings by itself
  mkdir -p "$keep"
  rm -rf "$keep/VaporType"
  mv "$plugins/VaporType" "$keep/VaporType"
  chown -R "$owner" "$keep"
  echo "VaporType was moved to $keep/VaporType: the two cannot run together"
fi
rm -rf "$plugins/$folder.new"
cp -R "$src" "$plugins/$folder.new"
chown -R root:root "$plugins/$folder.new"
chmod -R u=rwX,go=rX "$plugins/$folder.new"
rm -rf "${plugins:?}/$folder"
mv "$plugins/$folder.new" "$plugins/$folder"
systemctl restart plugin_loader.service
EOF
echo "Installing (your password is needed to write into Decky's plugin folder)"
$sudo sh "$work/apply.sh" "$work/$folder" "$plugins" "$folder" "$keep" "$(id -un):$(id -gn)"

[ "$(version_in "$plugins/$folder")" = "$new" ] || die "the plugin folder does not hold version $new"
systemctl is-active --quiet plugin_loader.service || die "Decky did not start again; see: journalctl -u plugin_loader -n 50"
echo "Installed: Steam Deck Keyboard $new${have:+ (was $have)}"
echo "Languages: en $(langs_in "$plugins/$folder/dist/keyboard/swipe/langs")"
echo "Open the keyboard with Steam + X."
