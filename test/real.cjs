// Real Deck swipes (test/real/*.json: {word, prev, trace[[x,y,t,s]]}) through the neural
// decoder, alone and reranked with VaporType's word prior (frequency + bigram context).
// Run: node test/real.cjs [A=...]   (A = weight of the prior; prints a sweep without it)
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
const decoded = samples.map((s) => ({ ...s, cands: dec.decode(s.trace.map(([x, y, t]) => ({ x, y, t }))) }));
// context-only: how much more likely the word is after `prev` than on its own. The neural
// decoder already weighs plain word frequency, so adding the unigram again double-counts it
// (sloppy "hello" -> "help"). No previous word -> no change.
const boost = (w, prev) => {
  if (!prev) return 0;
  const a = eng.prior(w, prev);
  const b = eng.prior(w, null);
  return a == null || b == null ? 0 : a - b;
};
const rerank = (cands, prev, A) => cands.map((c) => ({ ...c, s2: c.score + A * boost(c.word, prev) })).sort((a, b) => b.s2 - a.s2);
const run = (A, show) => {
  let hit = 0;
  const miss = [];
  for (const s of decoded) {
    const r = A ? rerank(s.cands, s.prev, A) : s.cands;
    if (r[0]?.word === s.word) hit++;
    else miss.push(`${s.prev ?? "-"} ${s.word}→${r[0]?.word}`);
  }
  if (show) console.log(`A=${A}: ${hit}/${decoded.length}  ${miss.join(", ")}`);
  return hit;
};
const inTop = decoded.filter((s) => s.cands.some((c) => c.word === s.word)).length;
console.log(`${decoded.length} swipes; truth in neural top-8: ${inTop}`);
if (process.argv[2]) run(+process.argv[2], true);
else {
  for (const A of [0, 0.1, 0.2, 0.3, 0.5, 0.8, 1.2]) run(A, true);
  // the weight shipped in patch.js (NN_PRIOR_WEIGHT): "be raining" must stay fixed
  const shipped = run(0.3, false);
  const floor = 15;
  console.log(shipped >= floor ? `ok A=0.3 ${shipped}/${decoded.length}` : `FAIL A=0.3 ${shipped}/${decoded.length} < ${floor}`);
  process.exit(shipped >= floor ? 0 : 1);
}
