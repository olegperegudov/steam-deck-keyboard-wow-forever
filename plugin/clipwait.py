#!/usr/bin/python3
"""deck-swipe: wait until the game's X display holds a text on its CLIPBOARD.

The keyboard writes the clipboard on Steam's X display and the game reads it on its own; gamescope copies it across
a moment later, and a Ctrl+V sent before that pasted the line before (19.11.2026). Run by main.py with the system
Python (it has tkinter, Decky's bundled one does not): the text comes on stdin; arguments are the timeout in ms and
the Steam app id of the running game. Only that game's displays are read: other X servers of the session (a nested
desktop left running) may never answer a clipboard request. Exit 0 once they hold the text, 1 on timeout, 3 when
no display of the game is found. Nothing is written to the clipboard.
"""

import os
import sys
import time
import tkinter

POLL_S = 0.015
# After the display holds the text, Wine still learns of the new owner through its own X connection; no reply tells
# when that happened, so a short pause covers it (one frame of the game is ~16 ms).
SETTLE_S = 0.06


def read(root):
    for kind in ("UTF8_STRING", "STRING"):
        try:
            return root.selection_get(selection="CLIPBOARD", type=kind)
        except tkinter.TclError:
            continue
    return None


def game_displays(appid):
    """DISPLAY of the processes Steam started for this app (SteamAppId, or the app id inside SteamGameId)."""
    found = set()
    for pid in os.listdir("/proc"):
        if not pid.isdigit():
            continue
        try:
            with open(f"/proc/{pid}/environ", "rb") as f:
                env = dict(v.split(b"=", 1) for v in f.read().split(b"\0") if b"=" in v)
        except OSError:
            continue  # gone, or another user's
        game = env.get(b"SteamGameId", b"0")
        ids = {env.get(b"SteamAppId"), game, str(int(game) >> 32 if game.isdigit() else 0).encode()}
        if appid in ids and env.get(b"DISPLAY"):
            found.add(env[b"DISPLAY"].decode())
    return sorted(found)


def main():
    want = sys.stdin.buffer.read().decode("utf-8")
    deadline = time.monotonic() + int(sys.argv[1]) / 1000
    displays = game_displays(sys.argv[2].encode())
    roots = []
    for display in displays:
        try:
            root = tkinter.Tk(screenName=display)
        except tkinter.TclError:
            continue
        root.withdraw()
        roots.append(root)
    if not roots:
        print(f"no display of the game ({displays})")
        return 3
    pending = roots
    while True:
        pending = [r for r in pending if read(r) != want]
        if not pending:
            time.sleep(SETTLE_S)
            return 0
        if time.monotonic() > deadline:
            print(f"timeout: {len(pending)} of {displays} without the text")
            return 1
        time.sleep(POLL_S)


if __name__ == "__main__":
    sys.exit(main())
