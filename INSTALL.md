# Install and check

**Easier with an AI agent.** Give Claude Code, Codex or a similar agent this line and let it do the work:

> Install the keyboard on my Steam Deck by following https://github.com/olegperegudov/steam-deck-keyboard-wow-forever/blob/main/INSTALL.md and check every step.

You can also do it by hand. The steps are the same, take them in order.

## Rules for the agent

- **Ask first: "Which languages do you want to type in?"** Install only those. English is always included, so somebody who only writes English needs nothing else.
- Close the game first, or ask the player to. Step 3 restarts Decky.
- Never ask for the Deck password in chat. When a command needs `sudo`, let the player type it in their own terminal.
- Do not touch other plugins or Steam settings. Two exceptions: VaporType (step 3) and the keyboard layouts of the chosen languages (step 4).
- Read `install.sh` before you run it, and tell the player in one sentence what it does.
- After each step run its check. If a check fails, stop and go to **If something is wrong**.
- Only the player can see the keyboard: Steam screenshots leave it out. Ask them what they see.

## What gets installed

One Decky plugin, one folder: `~/homebrew/plugins/steam-deck-keyboard`. No separate programs, no account, no server.

| Part | What it does | Size |
|---|---|---|
| Keyboard | Changes the look and the keys of the Steam keyboard while Decky is running. It does not edit Steam's own files | under 1 MB |
| Neural network | Turns the path of your finger into a word. It runs on the Deck, not in a cloud | about 6 MB |
| English words | About 98,000 words, and which of them often go together | about 4 MB |
| Each language you add | Its words. Bulgarian, Greek, Russian and Ukrainian also bring a small network of their own | 0.5 MB, those four 2 MB |
| Helper in Python | Saves your settings and history, and checks that the game has your text before it is pasted | under 1 MB |

- **Disk:** about 10 MB with English, up to 25 MB with every language.
- **Memory:** about 80 MB with English. Another language takes memory only once you switch to it.
- **Internet:** the keyboard sends nothing and downloads nothing. Only the installer, or Decky, downloads the plugin itself.
- **Rights:** it runs as the normal Deck user, not as root. The password in step 3 is only for writing into Decky's plugin folder.
- **Your data:** learned words, settings and your last 20 lines stay in `~/homebrew/settings`. With **Private mode** on (hold the emoji key, System, Private mode) nothing is saved.
- **The code is open.** You, or your agent, can read all of it in this repository before you install.

**The way of a message:** your finger → the neural network guesses the word → the word waits in the field → Enter → Ctrl+F11 opens the game chat → the line is pasted → Enter sends it. The keyboard only presses keys and pastes text. It does not read or change the game.

## What you need

- A Steam Deck in Gaming Mode.
- [Decky Loader](https://decky.xyz) 4.0 or newer.
- For WoW chat: World of Warcraft Forever, running on the Deck itself.
- For an agent on another computer: SSH access to the Deck.

## 1. Check Decky

By hand: press the **...** button. The plug icon in the menu is Decky. Its version is in Decky settings, General.

Agent:

```sh
systemctl is-active plugin_loader
ls ~/homebrew/plugins
```

**Check:** the first line says `active` and the version is 4.0 or newer. If Decky is missing, install it from decky.xyz first.

## 2. Choose your languages

| Language | Code |
|---|---|
| English, always there | `en` |
| Russian | `ru` |
| Bulgarian | `bg` |
| Czech | `cs` |
| Danish | `da` |
| Finnish | `fi` |
| French | `fr` |
| German | `de` |
| Greek | `el` |
| Hungarian | `hu` |
| Italian | `it` |
| Norwegian | `nb` |
| Polish | `pl` |
| Portuguese | `pt` |
| Romanian | `ro` |
| Spanish | `es` |
| Swedish | `sv` |
| Turkish (Q layout) | `tr` |
| Ukrainian | `uk` |

English and Russian are tested and used every day. The others were only checked briefly: some letters or words may come out wrong. Agent: tell the player this before you install one of them. If something is off, write to us, see [Tell us](#tell-us).

Not in the list? See [Another language](#another-language).

## 3. Install the keyboard

Agent, or by hand in Desktop Mode (Konsole). Put the player's languages between the quotes, here English and German:

```sh
curl -fsSLO https://github.com/olegperegudov/steam-deck-keyboard-wow-forever/releases/latest/download/install.sh
sh install.sh --langs "en de"
```

It downloads the latest release, compares its checksum, keeps only the chosen languages, saves the version you had, and restarts Decky. It asks for the Deck password once, the player types it. If VaporType is installed, it is moved aside: this keyboard is built on it and both change the same keys. Your learned words come along.

Without a terminal, straight in Decky (this way you get every language):

1. If you have VaporType, uninstall it first.
2. Decky settings, General: turn on **Developer mode**.
3. Developer, **Install Plugin from URL**, and paste:
   `https://github.com/olegperegudov/steam-deck-keyboard-wow-forever/releases/latest/download/steam-deck-keyboard.zip`
4. Confirm.

**Check:**

```sh
systemctl is-active plugin_loader
grep '"version"' ~/homebrew/plugins/steam-deck-keyboard/package.json
```

It says `active`, and the version is the one on the [releases page](https://github.com/olegperegudov/steam-deck-keyboard-wow-forever/releases/latest).

## 4. Open it for the first time

For each language besides English, turn on its layout in Steam: Settings, Keyboard, Active keyboards. The keyboard shows the languages you turn on there, and the globe key switches between them.

Press **Steam + X**. On the first start a card asks whether to learn new words. Choose what you like, it stays on the Deck.

**Check:** there is a text field above the keys and a **Direct** button to the right of it. If you see the plain Steam keyboard, restart the Deck once.

## 5. Teach WoW the chat key

The keyboard opens the chat with **Ctrl+F11**. The game does not know this key until you set it. Do it once for each character that has its own key bindings, and not in combat.

1. In the game open the keyboard and touch **Direct**, so the keys go right into the game.
2. Press Enter. The chat line opens.
3. Type this line and press Enter:

```
/run SetBinding("CTRL-F11","OPENCHAT") SaveBindings(GetCurrentBindingSet())
```

4. Touch **Direct** again to turn it off.

**Check:** type this the same way. The game prints `OPENCHAT`.

```
/run print(GetBindingAction("CTRL-F11"))
```

## 6. Check everything

Go through the list in the game. Use Say or a party with a friend, so you do not write to strangers.

| Do this | You should see |
|---|---|
| Type `/s hello` | The label says **Say**, and `/s` leaves the text |
| Press Enter | The chat opens, "hello" goes out, the chat closes |
| Swipe a word with a finger | The word is in the field, other guesses are in the row below |
| Touch an older word in the line | The row shows suggestions for that word |
| Type `/p test`, then tap **Raid** under the field | The label and the text turn orange, the text stays. Do not send it |
| Close the keyboard, open it again | The line is still there |
| Press Esc | The line is gone |
| Select a number box at the auction house, touch **Direct**, type 5 | The 5 is in the box at once |
| Close the keyboard, open it again | Direct is off |

Then press the globe key and swipe two or three words in every language you installed.

## If something is wrong

| What happens | What to do |
|---|---|
| Plain Steam keyboard | Check that the plugin is on in Decky, then restart the Deck. After a Steam update, look for a newer release |
| "did not reach the game, press Enter again" | Press Enter again. The line was not lost |
| The globe key does not show my language | Turn its layout on in Steam settings, Keyboard |
| My language types, but swiping gives nothing | Its words are not installed: run step 3 again with every language you want |
| Enter does nothing in chat, or bags and other windows open | The chat key is not set: do step 5 again |
| The answer to a whisper goes to the raid | Tap the person's pink name under the field. No name there yet? Touch the channel label with the ✕ before you type |
| An auction number goes to the chat | Direct was off. Touch it, then type |
| Trade goes to another channel | The Trade button sends to `/2`. If Trade has another number for you, type that number, for example `/3` |

## Tell us

Still broken, or a letter comes out wrong? [Open an issue](https://github.com/olegperegudov/steam-deck-keyboard-wow-forever/issues/new?template=bug_report.md) and write three things:

1. **What I did:** the language, the app or game, and what I typed or swiped.
2. **What I wanted to get.**
3. **What I got instead.**

Agent: write it for the player, and add the versions of the keyboard, Decky and Steam, and the check that failed. Show the text to the player before you send it. Leave out private chat, names and passwords.

## Another language

First choice: a language from the table. Run step 3 again and name all languages you want, for example `--langs "en de fr"`.

A language that is not in the table (agent, on a computer with Python and Node):

1. **Layout.** Pick the Steam keyboard the language is typed on, in Steam settings, Keyboard. Its internal name is one of the file names in `test/fixtures/layouts`. No keyboard of its own, but Latin letters? Take `qwerty_int`.
2. **Words.** Look here, in this order:
   - [CleverKeys language packs](https://github.com/tribixbite/CleverKeys/tree/main/scripts/dictionaries), `langpack-xx.zip`. For an alphabet other than Latin this is the only way: the pack must hold a swipe model.
   - [wordfreq](https://github.com/rspeer/wordfreq#supported-languages-) for a language with Latin letters.
3. **Build and test** in a copy of this repository. The example is Dutch, typed on Steam's "QWERTY International" layout; the start of `tools/build_lang.py` explains every option:

```sh
npm ci && pip install wordfreq
python3 tools/build_lang.py nl Dutch qwerty_int --wordfreq
node test/langs.test.cjs nl
```

4. **Install.** Copy `langs/nl` to `~/homebrew/plugins/steam-deck-keyboard/dist/keyboard/swipe/langs/` (this needs `sudo`), restart Decky with `sudo systemctl restart plugin_loader`, and turn the layout on in Steam. Updates keep the languages you added.

Works well? [Open an issue](https://github.com/olegperegudov/steam-deck-keyboard-wow-forever/issues/new), and it goes into the next release for everybody.

## Update

```sh
sh install.sh --check
sh install.sh
```

The first line shows your version and the latest one, the second installs it. Your languages, words and settings stay. In Decky: install the same link again. What changed is in the [changelog](CHANGELOG.md).

Is the new version worse? `sh install.sh --rollback` brings back the one before.

## Remove

Decky settings, Plugins, Steam Deck Keyboard, **...**, Uninstall. The built-in keyboard comes back.
