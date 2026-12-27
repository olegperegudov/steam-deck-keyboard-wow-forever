// Parity with CleverKeys' golden fixtures: our featurize, beam and greedy must reproduce their
// numbers exactly, and our ONNX run must reproduce their emissions, for English and Russian.
// Run: node test/golden.test.cjs
const fs = require("fs");
const path = require("path");
const ort = require("onnxruntime-web");
const nn = require("../engine/nn.js");

ort.env.wasm.numThreads = 1;
let fails = 0;
const check = (name, ok, info) => {
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${ok ? "" : " — " + info}`);
  if (!ok) fails++;
};
const maxDiff = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);

async function suite(lang, model) {
  const g = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", `${lang}_golden.json`), "utf8"));
  console.log(`${lang}: ${g.source_onnx}`);
  const layout = g.layout;
  const session = await ort.InferenceSession.create(fs.readFileSync(path.join(__dirname, "..", "models", model)));
  const lt = nn.layoutTensors(layout);
  for (const c of g.cases) {
    const f = nn.featurize(c.points.x, c.points.y, c.points.t);
    check(`${c.name} features`, maxDiff(f, c.features) < 1e-6, maxDiff(f, c.features));
    if (c.kind !== "beam") continue;
    const T = c.emissions.length;
    const lp = Float32Array.from(c.emissions.flat());
    const trie = nn.buildTrie(c.alphabet, c.lexicon);
    const got = nn.beam(lp, T, trie, c.params);
    const same = got.length === c.topk.length && got.every((r, i) => r.word === c.topk[i][0] && Math.abs(r.score - c.topk[i][1]) < 1e-4);
    check(`${c.name} beam top-${c.params.topK}`, same, JSON.stringify(got.map((r) => [r.word, +r.score.toFixed(4)])));
    check(`${c.name} greedy`, nn.greedy(lp, T, c.alphabet) === c.greedy, nn.greedy(lp, T, c.alphabet));
    const out = await session.run({
      features: new ort.Tensor("float32", f, [1, 2, 64]),
      layout_keys: new ort.Tensor("float32", lt.keys, [1, 64, 2]),
      layout_mask: new ort.Tensor("bool", lt.mask, [1, 64]),
    });
    const e = nn.sliceEmissions(out.log_emissions.data, out.log_emissions.dims[1], lt.K);
    check(`${c.name} model emissions`, maxDiff(e, lp) < 2e-3, maxDiff(e, lp));
  }
}

(async () => {
  await suite("en", "en.onnx");
  await suite("ru", "ru.onnx");
  console.log(fails ? `${fails} FAILED` : "ALL GREEN");
  process.exit(fails ? 1 : 0);
})();
