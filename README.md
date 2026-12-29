# Steam Deck Keyboard for World of Warcraft Forever

A Decky plugin that replaces the built-in Steam Deck keyboard. Swipe whole words, see your line before it goes out, and pick the chat channel by colour.

![Swiping three words on the keyboard, with word suggestions under the text field](docs/pictures/swipe.gif)

**Made for WoW Forever chat. Typing and swiping work in other games too.**

## Install

**Easier with an AI agent.** Give this line to Claude Code, Codex or another agent:

> Install the keyboard on my Steam Deck by following https://github.com/olegperegudov/steam-deck-keyboard-wow-forever/blob/main/INSTALL.md and check every step.

It will ask which languages you want. English and Russian are well tested, 17 more can be installed the same way.

By hand, in short. The full steps with checks are in [INSTALL.md](INSTALL.md).

1. Install [Decky Loader](https://decky.xyz) 4.0 or newer.
2. In Decky open the gear icon, then General, and turn on **Developer mode**.
3. Go to Developer, **Install Plugin from URL**, and paste this link: `https://github.com/olegperegudov/steam-deck-keyboard-wow-forever/releases/latest/download/steam-deck-keyboard.zip`
4. Open the keyboard with **Steam + X**, as always.

**For WoW chat, do this once.** The keyboard opens the chat line with Ctrl+F11, so the game has to know that key. The [guide](INSTALL.md#5-teach-wow-the-chat-key) shows how to send this line in the game:

`/run SetBinding("CTRL-F11","OPENCHAT") SaveBindings(GetCurrentBindingSet())`

## What you are installing

One Decky plugin in one folder. Inside: the keyboard, small neural networks that turn a swipe into a word, the word lists of your languages, and a small helper that saves your settings.

- **Everything runs on the Deck.** The keyboard sends nothing to the internet and needs no account.
- **About 10 MB on disk with English**, up to 25 MB with every language, and about 80 MB of memory.
- **No root rights.** It does not edit Steam's files and does not read or change the game: it only presses keys and pastes text.
- **Open code.** Read it, or ask your agent to, before you install. Each part is listed in [INSTALL.md](INSTALL.md#what-gets-installed).

## How it works

What you type does not go into the game yet. It waits in a field above the keys, where you can still change it. When you press **Enter**, the keyboard does the rest for you:

1. opens the game chat,
2. writes the channel, for example `/raid`,
3. adds your message,
4. presses Enter to send it.

So do not open the chat yourself. Open the keyboard, type `/raid need one healer`, press Enter. The chat opens, the line goes out, the chat closes.

- **Fix any word.** Touch a word anywhere in the line, even the first one, and you get suggestions for that word.
- **Fight started? Just close the keyboard.** Nothing is sent. Open it again after the fight and your message is still there.
- **Esc clears the whole line.**

## Chat channels in their own colours

Start a line the way you do in the game. The channel moves to a label on the left and the text takes its colour, so you see where the line is going before you send it.

| Type | You see |
|---|---|
| `/p` | ![Party line, light blue](docs/pictures/chan-party.png) |
| `/raid` | ![Raid line, orange](docs/pictures/chan-raid.png) |
| `/y` | ![Yell line, red](docs/pictures/chan-yell.png) |
| `/g` | ![Guild line, green](docs/pictures/chan-guild.png) |
| `/w mira dell` | ![Whisper to Mira, pink](docs/pictures/chan-whisper.png) |

Say, officer, raid warning, battleground, `/r` and numbered channels like `/2` work too. The keyboard remembers your channel for the next line. Yell and raid warning last for one line only.

## Change the chat with one tap

All your chats are buttons under the field on the left, each in its own colour. Wrote a line for the raid but it belongs in trade? Tap **Trade**. The text stays, only the chat changes.

![A raid line, with the chats as coloured buttons under it on the left and word suggestions on the right](docs/pictures/chat-raid.png)

![The same line after a tap on Trade](docs/pictures/chat-trade.png)

Typing `/2` or `/p` at the start of the line does the same.

The last three people you whispered with stand among them, in pink. The ✕ on a name takes that person off the list until the next whisper. To see people you answered in the game itself, type `/chatlog` after you log in: the keyboard takes only the names from that file, on your Deck. The game writes it in portions, so a name can come late. The chat or person you wrote to last goes first. Drag the list sideways with a finger to see the rest: Say, Party, Raid, Guild, Trade, General, Yell, Battleground, Officer, Raid warning.

## Answering a whisper

**The short way, for someone you have already whispered to from this keyboard.** Write your line, tap the pink name in the list under the field, press Enter. The last person you wrote to is at the front. The name takes the place of the channel, and the keyboard adds `/w` itself. You can tap the name before or after typing.

![A line for Mira: the pink name is on the label and marked in the row under the field](docs/pictures/chat-person.png)

**The long way, for everyone else.** Someone wrote to you, you clicked their name, and the game opened a whisper to them. The keyboard does not know that. It still shows your last channel, say Raid, and would put `/raid` in front of your answer.

![The five steps below, one after another, on the real keyboard over a drawn game chat](docs/pictures/whisper.gif)

1. Click the name in the game chat. The game opens a whisper.
2. Open the keyboard with Steam + X. It still shows your last channel.
3. **Touch the channel label with the ✕.** The label goes away.
4. Type your answer.
5. Press Enter. It goes into the whisper as it is, with nothing in front.

The ✕ works for one line, then your channel comes back. In the history such lines are marked `<direct>`. You can also skip the click: start with `/r` to answer the last whisper, or `/w name`.

## Suggestions, swiping or tapping

Swipe a word and the list under the field on the right shows up to eight words: yours, other guesses and other forms of it. Tap one to swap the word, drag to see the rest.

Typing letter by letter? The list offers endings and fixes. Your own spelling stays until you pick another.

![Typed letter by letter: tomorow, with tomorrow offered in the list below](docs/pictures/letters.png)

## Direct: straight into the game

For the auction house and other boxes where you just need a number or a few letters. Select the box in the game, touch **Direct**, and every key goes right into it. The field above the keys shows what you have typed since you turned Direct on, even when the keyboard covers the box. For chat, leave Direct off.

![Direct is on: the key 5 goes into the quantity box of a drawn auction window](docs/pictures/direct.png)

Close the keyboard and Direct turns itself off. A line you had not finished is still there.

## Languages

You choose them during the installation. English is always there, add only what you need. The globe key on the keyboard switches between them, and swiping works in each.

![Russian layout with a swiped word and its other forms](docs/pictures/russian.png)

- **English and Russian** are tested and used every day.
- **Bulgarian, Czech, Danish, Finnish, French, German, Greek, Hungarian, Italian, Norwegian, Polish, Portuguese, Romanian, Spanish, Swedish, Turkish and Ukrainian** can be installed too, but were only checked briefly. Some letters or words may come out wrong. If that happens, [tell us](#something-wrong-or-missing) and we will fix it.
- **Yours is not here?** Your agent can add it: [INSTALL.md](INSTALL.md#another-language) says where to find the words and how to build it.

## And more

- **Your last 20 lines** sit above the field. Tap one to bring it back with its channel.
- **A counter** shows how much of the game's 255-byte limit you have used.
- **Two spaces** make a full stop, and the next word starts with a capital.
- **Hold Space and slide** to move the cursor.
- **Esc, Ctrl and Alt** are on the keyboard.
- **Trackpads** can swipe words too.
- **Three themes** and see-through settings, so the game stays visible.

Hold the emoji key to open the settings.

![The OLED theme, black keys](docs/pictures/theme-oled.png)

## Good to know

- Tap Direct, the suggestions and your old lines with a finger. The trackpads cannot press them.
- The keyboard remembers new words and your last 20 lines, only on your Deck. Before you type a password, turn on **Private mode**, and it remembers nothing: hold the emoji key, then System, then Private mode.
- It replaces VaporType: the two cannot run together.
- A Steam update can break it until the next release. To get the built-in keyboard back, uninstall the plugin in Decky.

## Updates

What changed is in [CHANGELOG.md](CHANGELOG.md). To update, ask your agent, or install the same link again. Your words and settings stay.

## Something wrong, or missing?

[Open an issue](https://github.com/olegperegudov/steam-deck-keyboard-wow-forever/issues/new?template=bug_report.md) and write three things:

1. **What I did:** the language, the app or game, and what I typed or swiped.
2. **What I wanted to get.**
3. **What I got instead.**

For example: "German, WoW chat, swiped *schön*. Wanted *schön*. Got *schn*." That is enough to find the mistake.

Steam screenshots do not show the keyboard, so a phone photo is fine. Please leave out passwords and private chat.

## Credits

Built on [VaporType](https://github.com/dmitrii-galantsev/VaporType) by Dmitrii Galantsev (MIT), with the swipe models and language packs of [CleverKeys](https://github.com/tribixbite/CleverKeys) (GPL-3.0) and word frequencies from [wordfreq](https://github.com/rspeer/wordfreq) (CC BY-SA 4.0). Everything is listed in [licenses](plugin/licenses/README.md). Free, GPL-3.0.

The game scenes in the pictures are drawn. Not affiliated with Valve or Blizzard. Steam Deck is a trademark of Valve, World of Warcraft is a trademark of Blizzard Entertainment.
