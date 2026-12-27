#!/usr/bin/python3
"""deck-swipe: put a line on the nested desktop's clipboard, so Ctrl+V pastes it there.

The nested desktop (KDE inside game mode, a shortcut to steamos-nested-desktop) has its own X server and clipboard,
which Steam's clipboard never reaches; typing instead goes through gamescope, which types a letter missing from the
US layout by remapping the key 1, and the nested desktop never sees the new keymap, so a Russian line came out as
"1111 111" (28.11.2026). Run by main.py with the system Python (it has tkinter): the text comes on stdin, the argument
is the Steam app id of the shortcut. The newest X display started by that shortcut is used: a nested desktop left
running from an earlier launch keeps the same app id. A child process owns the CLIPBOARD there and serves it until
something else is copied or SERVE_S passes; the parent reads it back on its own connection.
Exit 0 once the display holds the text, 1 when it does not, 3 when no display of the shortcut is found.
"""

import os
import select
import sys
import time
import tkinter

SERVE_S = 600
READY_S = 1.0


def displays(appid):
    """(start time, DISPLAY, XAUTHORITY) of the processes Steam started for this app, newest first."""
    found = []
    for pid in os.listdir("/proc"):
        if not pid.isdigit():
            continue
        try:
            with open(f"/proc/{pid}/environ", "rb") as f:
                env = dict(v.split(b"=", 1) for v in f.read().split(b"\0") if b"=" in v)
            with open(f"/proc/{pid}/stat", "rb") as f:
                started = int(f.read().rsplit(b")", 1)[1].split()[19])
        except (OSError, ValueError, IndexError):
            continue  # gone, or another user's
        game = env.get(b"SteamGameId", b"0")
        ids = {env.get(b"SteamAppId"), game, str(int(game) >> 32 if game.isdigit() else 0).encode()}
        if appid in ids and env.get(b"DISPLAY") and env.get(b"XAUTHORITY"):
            found.append((started, env[b"DISPLAY"].decode(), env[b"XAUTHORITY"].decode()))
    return sorted(found, reverse=True)


def read(root):
    for kind in ("UTF8_STRING", "STRING"):
        try:
            return root.selection_get(selection="CLIPBOARD", type=kind)
        except tkinter.TclError:
            continue
    return None


def serve(text, display, ready):
    """Child: own the clipboard, tell the parent, then answer paste requests until it is taken or SERVE_S pass."""
    os.setsid()
    null = os.open(os.devnull, os.O_RDWR)
    for fd in (0, 1, 2):
        os.dup2(null, fd)
    root = tkinter.Tk(screenName=display)
    root.withdraw()
    # Tk's clipboard keeps Cyrillic; a selection handler served "????" (28.11.2026)
    root.clipboard_clear()
    root.clipboard_append(text)
    root.update()
    os.write(ready, b"1")
    os.close(ready)
    end = time.monotonic() + SERVE_S
    check = 0.0
    while time.monotonic() < end:
        root.update()
        time.sleep(0.05)
        if time.monotonic() > check:  # Tk never says its clipboard was taken: it then reads back another text
            check = time.monotonic() + 0.5
            if read(root) != text:
                break
    os._exit(0)


def main():
    text = sys.stdin.buffer.read().decode("utf-8")
    found = displays(sys.argv[1].encode())
    if not found:
        print("no display of the shortcut")
        return 3
    _, display, xauth = found[0]
    os.environ["XAUTHORITY"] = xauth
    r, w = os.pipe()
    if os.fork() == 0:
        os.close(r)
        try:
            serve(text, display, w)
        finally:
            os._exit(1)
    os.close(w)
    ready, _, _ = select.select([r], [], [], READY_S)
    if not ready or os.read(r, 1) != b"1":
        print(f"could not own the clipboard on {display}")
        return 1
    root = tkinter.Tk(screenName=display)
    root.withdraw()
    if read(root) != text:
        print(f"{display} does not hold the text")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
