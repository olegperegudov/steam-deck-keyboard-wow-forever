#!/bin/sh
# scripts/release.sh 1.1.0: publishes what is on main as a new version, then checks it the way a stranger would get it.
# Before: write the changes under [Unreleased] in CHANGELOG.md, run `pnpm run test:sim` in plugin/, commit.
# The zip is built by GitHub from the tag, see .github/workflows/release.yml.
set -eu
cd "$(dirname "$0")/.."
version=${1:?usage: scripts/release.sh 1.1.0}
repo=olegperegudov/steam-deck-keyboard-wow-forever
command -v pnpm > /dev/null || pnpm() { npx -y pnpm@9 "$@"; }
die() {
  echo "release.sh: $*" >&2
  exit 1
}

[ "$(git branch --show-current)" = main ] || die "not on main"
[ -z "$(git status --porcelain)" ] || die "commit your changes first"
case $(git config user.email) in *@users.noreply.github.com) ;; *) die "git user.email must be the noreply address" ;; esac
! git log --format='%ae%n%ce' | grep -qvE '@users\.noreply\.github\.com$|^noreply@' || die "a commit carries a private address"
git fetch -q origin
[ -z "$(git rev-list HEAD..origin/main 2> /dev/null)" ] || die "origin/main has commits you do not have"
! git rev-parse -q --verify "refs/tags/v$version" > /dev/null || die "v$version exists already"

(cd plugin && pnpm exec prettier --check . && pnpm exec eslint . && pnpm exec tsc --noEmit) || die "GitHub would refuse this: run pnpm run format, then test:sim again"

notes=$(node scripts/changelog.mjs "$version" --release)
sed -i.bak -E "s/^(  \"version\": \")[^\"]+/\\1$version/" plugin/package.json && rm plugin/package.json.bak
(cd plugin && pnpm run package) # refuses files the simulator has not tested
sh scripts/check-private.sh
printf '\nv%s\n\n%s\n\n' "$version" "$notes"

git add CHANGELOG.md plugin/package.json
git diff --cached --quiet || git commit -qm "Release v$version"
git tag -a "v$version" -m "v$version"
git push -q --atomic origin main "v$version"

echo "Pushed. GitHub tests and builds it now."
sleep 10
run=$(gh run list -R "$repo" --workflow release.yml --branch "v$version" --limit 1 --json databaseId -q '.[0].databaseId')
gh run watch "$run" -R "$repo" --exit-status > /dev/null || die "the release build failed: gh run view $run -R $repo --log-failed"

work=$(mktemp -d)
cd "$work"
url=https://github.com/$repo/releases/latest/download/steam-deck-keyboard.zip
curl -fsSLO "$url" && curl -fsSLO "$url.sha256"
python3 -I - "$version" << 'EOF'
import hashlib, json, sys, zipfile
name = "steam-deck-keyboard.zip"
sha = hashlib.sha256(open(name, "rb").read()).hexdigest()
assert open(name + ".sha256").read().split()[0] == sha, "checksum differs"
got = json.loads(zipfile.ZipFile(name).read("steam-deck-keyboard/package.json"))["version"]
assert got == sys.argv[1], f"the latest release holds {got}"
print(f"Released v{got}: downloaded as a guest, checksum and version are right")
EOF
