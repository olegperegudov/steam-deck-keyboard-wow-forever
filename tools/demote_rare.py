"""Demote junk in dicts/en.txt: a word that is neither a common English word (SCOWL size <= 55) nor seen in the
chat corpus (>= 3 times) drops to the lowest score, so it still types when swiped cleanly but never beats a real word
(player report, 26.11.2026: "kil" instead of "kill", "xi" instead of "so"). Run after build_dicts.py.
usage: python3 tools/demote_rare.py [dicts/en.txt]"""
import collections, lzma, re, sys

INPUTS = "plugin/keyboard/data/inputs/"
FLOOR = 134  # the lowest score of the CleverKeys en_enhanced scale (build_dicts.py)
path = sys.argv[1] if len(sys.argv) > 1 else "dicts/en.txt"

common = set()
for line in lzma.open(INPUTS + "scowl-levels.txt.xz", "rt", encoding="utf-8"):
    word, level = line.split("\t")[:2]
    if int(level) <= 55:
        common.add(word.lower())
seen = collections.Counter(re.findall(r"[a-z']+", lzma.open(INPUTS + "chat-lines.txt.xz", "rt", encoding="utf-8").read().lower()))
common |= {w for w, n in seen.items() if n >= 3}

rows = [l.split() for l in open(path, encoding="utf-8")]
out = [(w, int(f) if w in common else min(int(f), FLOOR)) for w, f in rows]
with open(path, "w", encoding="utf-8") as fh:
    for w, f in sorted(out, key=lambda kv: (-kv[1], kv[0])):
        fh.write(f"{w} {f}\n")
print(path, "demoted", sum(1 for (w, f), (_, g) in zip(rows, out) if int(f) != g))
