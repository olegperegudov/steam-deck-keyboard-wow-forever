#!/bin/sh
# Nothing private in what git would publish: addresses, home folders, keys.
# .private-patterns (one extended regex a line, git-ignored) adds names that only the owner knows.
set -eu
cd "$(dirname "$0")/.."
patterns='/Users/[a-z]|/home/[a-z]+|[a-z0-9._%+-]+@(gmail|icloud|yandex|mail|proton)\.[a-z]+|BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_[A-Za-z0-9]{20}|sk-[A-Za-z0-9_-]{20}|\b(10\.[0-9]{1,3}|192\.168|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7]))\.[0-9]{1,3}\.[0-9]{1,3}\b|[a-z0-9-]+\.ts\.net'
[ ! -f .private-patterns ] || patterns="$patterns|$(paste -sd '|' .private-patterns)"
# word lists hold every common name; /home/deck is the same on every Deck
hits=$(git ls-files -z --cached --others --exclude-standard |
  grep -zvE '^(dicts|langs/[a-z]+/words\.txt|plugin/keyboard/data|plugin/keyboard/bench/corpora)|(^|/)(pnpm-lock\.yaml|package-lock\.json)$|^scripts/check-private\.sh$' |
  xargs -0 grep -nIiE "$patterns" /dev/null 2> /dev/null |
  sed -E 's#/home/deck##g; s#olegperegudov##g' | grep -iE "$patterns" | cut -c1-200 || true)
if [ -n "$hits" ]; then
  printf 'looks private:\n%s\n' "$hits" >&2
  exit 1
fi
echo "check-private: clean"
