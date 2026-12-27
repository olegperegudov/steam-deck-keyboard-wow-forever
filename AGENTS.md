# For agents

**Installing the keyboard for a player?** Read [INSTALL.md](INSTALL.md), not this file.

**Changing the keyboard?** This is how a change gets from here to every Deck.

## Where things are

| Path | What |
|---|---|
| `plugin/keyboard/src/patch.js` | The keyboard: drawing, touch, WoW chat |
| `plugin/src/`, `plugin/main.py` | The Decky plugin and its Python helper; `clipwait.py`, `nestclip.py` handle the game's clipboard |
| `engine/`, `models/`, `dicts/`, `langs/` | Swipe decoder, English model and words, language packs |
| `test/`, `plugin/test/`, `plugin/keyboard/sim/` | Tests: decoder and languages, plugin, the whole keyboard in a browser |
| `install.sh`, `scripts/` | Installer, release |

## A change

1. A test that fails without the change, then the change.
2. Raise `const VERSION` in `patch.js` (and in `engine/*.js` if you touched it), or a running keyboard is not replaced.
3. Say what changed for the player under `[Unreleased]` in `CHANGELOG.md`, in the same commit. Plain words, no file names.
4. Changed something the player sees? README, INSTALL and the pictures (`plugin/keyboard/sim/page-shots.mjs`) go along.
5. In `plugin/`: `pnpm run lint`, `pnpm test`, then `pnpm run test:sim`, about 15 minutes. `test:sim` needs Chrome and Steam's interface files from your own Deck (`scripts/fetch-steamui.sh deck@steamdeck`); they belong to Valve and never go into git. It writes `test-record.json`; without a fresh one nothing is packaged. No pnpm? `npx -y pnpm@9 run test:sim`.

## A report from a player

Issues say what the player did, wanted and got. Repeat exactly that in a test first, then fix it. If one of the three is missing and you cannot guess it, ask for it. English and Russian are tested in depth; the other languages are improved when somebody reports a problem, not in advance.

## A release

`scripts/release.sh 1.1.0` (needs the owner's go-ahead). It dates the changelog, raises the version, checks for private data, pushes the commit and the tag. GitHub tests, builds the zip and publishes it with the changelog section as the notes. Then the script downloads the release as a guest and checks it.

Released versions are never changed. Something wrong? Fix it and release the next one.

The maintainers' own Deck is updated the same way as everybody's: `sh install.sh`.

## Rules

- No names, chat lines, addresses or recorded swipes of real people in code, tests or commits: `scripts/check-private.sh`.
- Nothing sends data anywhere. A feature that needs the internet is a decision for the owner.
- Other people's work keeps its notice: `plugin/licenses/README.md` and `NOTICE.txt` in each language.
