// Every language pack on Steam's own layout for it: common words are swiped with a hand's inaccuracy over the keys they
// are written with (ä over the ä key when the board has one) and must come back as written.
// Synthetic swipes show that a pack fits its layout; they do not replace a person who writes the language.
// Run: node test/langs.test.cjs [code ...]
const fs = require("fs");
const path = require("path");
const nn = require("../engine/nn.js");
const graph = require("../engine/graph.js");
const { swipe } = require("./swipe.cjs");

const root = path.join(__dirname, "..");
const WORDS = 200;
const SLOP = 0.15; // how far from the middle of a key the finger passes, in key widths (1 sigma)
const MIN_TOP1 = 70;
const MIN_TOP4 = 88;
const only = process.argv.slice(2);
const codes = only.length ? only : fs.readdirSync(path.join(root, "langs")).filter((c) => fs.existsSync(path.join(root, "langs", c, "lang.json"))).concat("en");
const fetchImpl = async (url) => {
  const b = fs.readFileSync(path.join(root, new URL(url).pathname));
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), text: async () => b.toString("utf8") };
};

(async () => {
  let fails = 0;
  for (const code of codes) {
    const info = code === "en" ? nn.EN : JSON.parse(fs.readFileSync(path.join(root, "langs", code, "lang.json"), "utf8"));
    const rt = nn.createRuntime({ graph, base: "http://local/", packs: code === "en" ? [] : [info], fetchImpl });
    await rt.load(code);
    const { words } = code === "en" ? info : nn.langOf(info);
    const list = nn.parseWords(fs.readFileSync(path.join(root, words), "utf8")).map(([w]) => w);
    for (const layout of info.layouts) {
      const rects = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "layouts", `${layout}.json`), "utf8"));
      const row = Math.min(...[...(info.letters ?? nn.EN.letters)].map((c) => rects[c]?.y ?? Infinity)) - 1;
      const keyOf = (c) => (rects[c]?.y > row ? c : (nn.fold(c, new Map(Object.keys(rects).map((k) => [k, 0]).filter(([k]) => /[a-zα-ωа-я]/.test(k)))) ?? c));
      const test = list.filter((w) => w.length >= 3 && [...w].every((c) => [...keyOf(c)].every((k) => rects[k]))).slice(0, WORDS);
      let top1 = 0;
      let top4 = 0;
      const miss = [];
      test.forEach((w, i) => {
        const got = (rt.decode(code, swipe([...w].flatMap((c) => [...keyOf(c)].map((k) => rects[k])), { slop: SLOP, seed: 1000 + i * 17 }), rects) ?? []).map((c) => c.word);
        if (got[0] === w) top1++;
        else if (miss.length < 8) miss.push(`${w}>${got[0]}`);
        if (got.slice(0, 4).includes(w)) top4++;
      });
      const p = (n) => (100 * n) / test.length;
      const ok = test.length === WORDS && p(top1) >= MIN_TOP1 && p(top4) >= MIN_TOP4;
      if (!ok) fails++;
      console.log(`${ok ? "PASS" : "FAIL"} ${code} on ${layout}: first ${p(top1).toFixed(0)}%, in four ${p(top4).toFixed(0)}% of ${test.length}   ${miss.join(" ")}`);
    }
  }
  process.exit(fails ? 1 : 0);
})();
