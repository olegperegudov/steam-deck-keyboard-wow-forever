# Changelog

What changed for you in every version, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [Semantic Versioning](https://semver.org): the last number is a fix, the middle one something new, the first one something you have to do yourself.

## [Unreleased]

## [1.2.0] - 2026-12-29

### Added

- **People you whispered with in the game appear in the list too**, not only those you wrote to with `/w` from the keyboard. Their names come from the game's own chat log: type `/chatlog` in the game after you log in. The game writes that file in portions, so a name can come late.
- **✕ on a person** takes them off the list. They come back with the next whisper. A tap on the name still writes to them.

### Fixed

- **Names of two parts**: `/w Name Surname` kept only the first part on the pink button, so the next line to that person went nowhere.

## [1.1.0] - 2026-12-28

### Added

- **All chats and the last three people you whispered to** are in one list under the field, on the left. The one you wrote to last goes first, people are pink. Tap a name, before or after typing, and Enter sends the line to that person. The keyboard adds `/w` itself.

### Changed

- **The row under the field is two lists now**, chats on the left and suggestions on the right. Each scrolls on its own. There are up to eight suggestions.
- **English swipes pick rare words less often**, and words like dont and didnt now help to choose the next word: "dont see" no longer becomes "dont se".
- **Direct shows what you type.** The keyboard covers half of the game, so the letters you send into a search or price box now also appear in the field above the keys. In Private mode they stay hidden.

## [1.0.0] - 2026-12-27

The first public release. It grew out of [VaporType](https://github.com/dmitrii-galantsev/VaporType) 0.2.8, and this is what is different.

### Writing in WoW Forever

- **Your line waits in a field** above the keys, three lines tall, and goes out only when you press Enter. Touch any place in it to move the cursor.
- **Enter does the whole sequence**: opens the chat, puts the channel in front, pastes the line, sends it. The line is pasted only once the game really has it, so an older text can never go out instead. If the game does not take it, the line stays in the field.
- **Channels in their colours**: `/p`, `/raid`, `/g`, `/y`, `/w name`, `/r`, `/o`, `/bg`, `/2` and others become a label, and the text takes the game's chat colour. The channel stays for the next line, except yell and raid warning.
- **The last three chats as buttons** under the field. A tap moves the line you wrote to that chat.
- **✕ on the label** sends one line exactly as it is, for whispers you opened by clicking a name.
- **Direct** sends every key straight into the game: auction prices, amounts, search boxes. It turns itself off when you close the keyboard.
- **History**: the last 20 lines with their channels, one tap brings a line back.
- **A counter** for the game's 255-byte limit, with the channel counted in.
- Closing the keyboard keeps an unfinished line.

### Typing

- **Swipes are read by a neural network** (CleverKeys) that runs on the Deck. Trackpad swipes use VaporType's own engine.
- **Suggestions for every word**: other guesses after a swipe, endings and other forms, fixes for a word typed letter by letter. Touch any earlier word to get suggestions for it.
- A word typed letter by letter stays as you typed it, nothing is corrected behind your back.
- Two spaces make a full stop, the next word starts with a capital, and a forgotten space after a comma is added.
- Backspace after a swipe takes the word and leaves the space before it.
- 34,000 rare English words no longer win over common ones ("kill", not "kil").

### Languages

- English and Russian, tested and used every day.
- Bulgarian, Czech, Danish, Finnish, French, German, Greek, Hungarian, Italian, Norwegian, Polish, Portuguese, Romanian, Spanish, Swedish, Turkish and Ukrainian, checked briefly: some letters or words may come out wrong.
- You choose the languages when you install. A language takes memory only once you use it.
- `tools/build_lang.py` builds a pack for another language.

### Installing

- `install.sh` checks the download, asks for languages, keeps the version you had for `--rollback`, and does not start while a game runs.
- Words and settings from VaporType are taken over.

### Works with

- Steam's new interface (client of December 2026) and Decky Loader 4.0.
- Steam's nested desktop, Russian included.

[Unreleased]: https://github.com/olegperegudov/steam-deck-keyboard-wow-forever/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/olegperegudov/steam-deck-keyboard-wow-forever/releases/tag/v1.0.0
