"""Build dicts/en.txt ("word freq" lines) from CleverKeys' en_enhanced.json (scores 134..255, the scale the English
preset's lambda=4.0 was fit on). Then run tools/demote_rare.py. The other languages: tools/build_lang.py.
usage: python3 tools/build_dicts.py <en_enhanced.json>"""

import json
import sys

best = {}
for w, f in json.load(open(sys.argv[1], encoding="utf-8")).items():
    w = w.lower()
    if w.isascii() and w.isalpha() and f > best.get(w, 0):
        best[w] = f
with open("dicts/en.txt", "w", encoding="utf-8") as out:
    out.writelines(f"{w} {f}\n" for w, f in sorted(best.items(), key=lambda kv: (-kv[1], kv[0])))
print("dicts/en.txt", len(best))
