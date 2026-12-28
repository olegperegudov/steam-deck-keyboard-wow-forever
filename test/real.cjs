// Real Deck swipes (test/real/*.json: {word, prev, trace[[x,y,t,s]], dy: how much higher the
// keys stood than in deck_keys_en.json}) through the neural
// decoder, alone and reranked with VaporType's language model (engine.js, rerank).
// Run: node test/real.cjs   (prints a sweep of the weights, checks the shipped ones)
const fs = require("fs");
const path = require("path");
const nn = require("../engine/nn.js");
const graph = require("../engine/graph.js");
const root = path.join(__dirname, "..");
require("../plugin/keyboard/data/words.js");
require("../plugin/keyboard/data/lm.js");
const E = require("../plugin/keyboard/src/engine.js");
const eng = E.createEngine(globalThis.__oskWords.text, { lm: globalThis.__oskLM.text });
const rects = JSON.parse(fs.readFileSync(path.join(__dirname, "real", "deck_keys_en.json")));
const buf = fs.readFileSync(path.join(root, "models", "en.dsg"));
const { letters, params } = nn.EN;
const dec = nn.createSyncDecoder(graph.createModel(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)), {
  letters,
  words: nn.parseWords(fs.readFileSync(path.join(root, "dicts", "en.txt"), "utf8")),
  params,
});
dec.setRects(rects);
const samples = fs
  .readdirSync(path.join(__dirname, "real"))
  .filter((f) => /^en_.*\.json$/.test(f))
  .flatMap((f) => JSON.parse(fs.readFileSync(path.join(__dirname, "real", f))));
if (!samples.length) {
  console.log("skip: no recorded swipes in test/real/en_*.json (they are private and not in git)");
  process.exit(0);
}
const decoded = samples.map((s) => ({ ...s, cands: dec.decode(s.trace.map(([x, y, t]) => ({ x, y: y + (s.dy ?? 0), t }))) }));
const run = (name, weights) => {
  const miss = [];
  for (const s of decoded) {
    const r = weights === null ? s.cands : s.cands.map((c) => ({ ...c, score: c.score + eng.rerank(c.word, s.prev, weights) })).sort((a, b) => b.score - a.score);
    if (r[0]?.word !== s.word) miss.push(`${s.prev ?? "-"} ${s.word}→${r[0]?.word}`);
    const at = r.findIndex((c) => c.word === s.word);
    if (at > 1) miss[miss.length - 1] += ` (#${at + 1})`;
  }
  const hit = decoded.length - miss.length;
  console.log(`${name}: ${hit}/${decoded.length}  ${miss.join(", ")}`);
  return { hit, miss };
};
const inTop = decoded.filter((s) => s.cands.some((c) => c.word === s.word)).length;
console.log(`${decoded.length} swipes; truth in neural top-8: ${inTop}`);
run("decoder alone", null);
for (const context of [0.3, 0.5]) for (const rare of [0, 0.1, 0.2, 0.4, 0.6]) run(`context ${context} rare ${rare}`, { context, rare, common: 10.8 });
const { hit, miss } = run("shipped", undefined);
// "be raining" and "dont see" must stay right
const floor = Math.floor(decoded.length * 0.88);
const ok = hit >= floor && !miss.some((m) => /^(be raining|dont see|didnt see)→/.test(m));
console.log(ok ? "ok" : `FAIL: at least ${floor} expected, and "be raining" and "dont see" right`);
process.exit(ok ? 0 : 1);
