"""Deck on-screen keyboard -> model layouts (letter centers over the letter-key bounding box).
Source: VaporType's recorded Steam OSK geometry (QWERTY). Russian letters sit on the standard
ЙЦУКЕН physical keys of that board — to be re-checked against Steam's own Russian layout.
usage: python3 tools/layouts.py test/fixtures/deck_geometry_en.json"""
import json, sys

RU = dict(zip("йцукенгшщзхфывапролджэячсмитьбю",
              "qwertyuiop[asdfghjkl;'zxcvbnm,."))  # ъ (]) is not in the RU model's alphabet

def layout(keys, letters, phys):
    rects = [keys[phys[c]] for c in letters]
    x0 = min(r["x"] - r["w"] / 2 for r in rects); x1 = max(r["x"] + r["w"] / 2 for r in rects)
    y0 = min(r["y"] - r["h"] / 2 for r in rects); y1 = max(r["y"] + r["h"] / 2 for r in rects)
    return {"letters": letters,
            "cx": [round((r["x"] - x0) / (x1 - x0), 6) for r in rects],
            "cy": [round((r["y"] - y0) / (y1 - y0), 6) for r in rects]}

keys = json.load(open(sys.argv[1]))["keys"]
en = "abcdefghijklmnopqrstuvwxyz"
ru = "абвгдежзийклмнопрстуфхцчшщыьэюя"  # model slot order: codepoint-sorted, no ё/ъ
json.dump(layout(keys, en, {c: c for c in en}), open("layouts/deck_en.json", "w"))
json.dump(layout(keys, ru, RU), open("layouts/deck_ru.json", "w"), ensure_ascii=False)
print("ok")
