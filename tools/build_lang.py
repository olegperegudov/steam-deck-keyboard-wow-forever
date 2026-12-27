#!/usr/bin/env python3
"""Build a language pack: langs/<code>/{lang.json, words.txt, NOTICE.txt[, model.dsg]}.

    python3 tools/build_lang.py de German german --pack langpack-de.zip
    python3 tools/build_lang.py pl Polish polish --wordfreq

--pack      a CleverKeys language pack, https://github.com/tribixbite/CleverKeys/tree/main/scripts/dictionaries
--wordfreq  a Latin-alphabet language CleverKeys has no pack for: word frequencies from the wordfreq package

The third argument is Steam's name of the keyboard layout (see test/fixtures/layouts/). Latin languages run on the
English model with their own words; another alphabet needs the model from its pack and --letters, the model's
letters in its slot order (CleverKeys: CtcScriptSupport.kt).
Needs `pip install wordfreq` for --wordfreq, `pip install onnx numpy` for a pack with a model.
Then: node test/langs.test.cjs <code>
"""
import argparse
import json
import pathlib
import struct
import subprocess
import sys
import tempfile
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORDS = 40000
WORDFREQ_NOTICE = """Word frequencies: wordfreq by Robyn Speer et al., https://github.com/rspeer/wordfreq
License of the data: Creative Commons Attribution-ShareAlike 4.0, https://creativecommons.org/licenses/by-sa/4.0/
Includes SUBTLEX (Brysbaert et al.; freely available data), OpenSubtitles (opensubtitles.org, via OPUS) and
Google Books Ngram data (books.google.com/ngrams).
Modified: the most frequent words, letters only, with the frequency rescaled to 1..255.
"""


def pack_words(raw):
    """CleverKeys' dictionary.bin (CKDT v2): word, then one byte of rank; frequency = 255 - rank."""
    magic, version = struct.unpack_from("<4sI", raw, 0)
    if (magic, version) != (b"CKDT", 2):
        sys.exit(f"dictionary.bin: unknown format {magic} v{version}")
    count, at = struct.unpack_from("<II", raw, 12)
    for _ in range(count):
        (size,) = struct.unpack_from("<H", raw, at)
        yield raw[at + 2 : at + 2 + size].decode("utf-8"), max(1, 255 - raw[at + 2 + size])
        at += 3 + size


def wordfreq_words(code):
    import wordfreq

    words = [w for w in wordfreq.top_n_list(code, WORDS * 2, wordlist="best") if w.isalpha()][:WORDS]
    zipf = {w: wordfreq.zipf_frequency(w, code) for w in words}
    high = max(zipf.values())
    for w in words:  # the slope of CleverKeys' packs, which the decoder's frequency weight is tuned to
        yield w, max(1, round(255 - 39.4 * (high - zipf[w])))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("code")
    p.add_argument("name")
    p.add_argument("layout", nargs="+")
    p.add_argument("--letters", help="another alphabet: the model's letters in slot order")
    p.add_argument("--accents", action="store_true", help="another alphabet: accented words and keys count as their plain letter")
    source = p.add_mutually_exclusive_group(required=True)
    source.add_argument("--pack", type=pathlib.Path)
    source.add_argument("--wordfreq", action="store_true")
    a = p.parse_args()

    out = ROOT / "langs" / a.code
    out.mkdir(parents=True, exist_ok=True)
    info = {"code": a.code, "name": a.name, "layouts": a.layout}
    if a.letters:
        info |= {"letters": a.letters, "accents": a.accents}
    if a.wordfreq:
        words, notice = dict(wordfreq_words(a.code)), WORDFREQ_NOTICE
    else:
        z = zipfile.ZipFile(a.pack)
        words, notice = {}, z.read("NOTICE.txt").decode("utf-8")
        for w, f in pack_words(z.read("dictionary.bin")):
            w = w.lower()
            if a.code == "ru":  # the model has no ё
                w = w.replace("ё", "е")
            if a.code == "el" and w.endswith("σ"):  # the list was case-folded, the final sigma got lost
                w = w[:-1] + "ς"
            words[w] = max(f, words.get(w, 0))
        if "model.onnx" in z.namelist():
            if not a.letters:
                sys.exit("this pack has its own model: --letters is needed")
            with tempfile.TemporaryDirectory() as tmp:
                z.extract("model.onnx", tmp)
                subprocess.run([sys.executable, ROOT / "tools/export_graph.py", f"{tmp}/model.onnx", out / "model.dsg"], check=True)
    rows = sorted(words.items(), key=lambda kv: (-kv[1], kv[0]))
    (out / "words.txt").write_text("".join(f"{w} {f}\n" for w, f in rows), encoding="utf-8")
    (out / "lang.json").write_text(json.dumps(info, ensure_ascii=False) + "\n", encoding="utf-8")
    (out / "NOTICE.txt").write_text(notice, encoding="utf-8")
    print(f"{out.relative_to(ROOT)}: {len(rows)} words")


if __name__ == "__main__":
    main()
