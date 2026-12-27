// engine/graph.js (pure JS) must reproduce onnxruntime's outputs on both encoders:
// the golden swipes plus random feature tensors, same layout, and again after a layout change
// (exercises the per-layout cache). Also times one run per model.
// Run: node test/graph.test.cjs
const fs = require("fs");
const path = require("path");
const ort = require("onnxruntime-web");
const nn = require("../engine/nn.js");
const graph = require("../engine/graph.js");

ort.env.wasm.numThreads = 1;
const root = path.join(__dirname, "..");
let fails = 0;
const check = (name, ok, info) => {
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${ok ? "" : " — " + info}`);
  if (!ok) fails++;
};
const maxDiff = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i]) / Math.max(1, Math.abs(b[i]))), 0); // relative above 1: masked slots sit near -1e4
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

async function suite(lang) {
  const g = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", `${lang}_golden.json`), "utf8"));
  const session = await ort.InferenceSession.create(fs.readFileSync(path.join(root, "models", `${lang}.onnx`)));
  const buf = fs.readFileSync(path.join(root, lang === "en" ? "models/en.dsg" : `langs/${lang}/model.dsg`));
  const model = graph.createModel(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const layouts = [g.layout, JSON.parse(fs.readFileSync(path.join(root, "layouts", `deck_${lang}.json`), "utf8"))];
  const feats = g.cases.map((c) => [c.name, nn.featurize(c.points.x, c.points.y, c.points.t)]);
  for (let r = 0; r < 3; r++) feats.push([`random${r}`, Float32Array.from({ length: 128 }, rand)]);
  for (const [li, layout] of layouts.entries()) {
    const lt = nn.layoutTensors(layout);
    const keys = { dims: [1, 64, 2], data: lt.keys };
    const mask = { dims: [1, 64], data: lt.mask, type: "b" };
    for (const [name, f] of feats) {
      const ref = await session.run({
        features: new ort.Tensor("float32", f, [1, 2, 64]),
        layout_keys: new ort.Tensor("float32", lt.keys, [1, 64, 2]),
        layout_mask: new ort.Tensor("bool", lt.mask, [1, 64]),
      });
      const got = model.run({ features: { dims: [1, 2, 64], data: f }, layout_keys: keys, layout_mask: mask });
      for (const out of ["log_emissions", "lambda"]) {
        const d = maxDiff(got[out].v, ref[out].data);
        const shape = got[out].dims.join("x") === ref[out].dims.join("x");
        check(`${lang} layout${li} ${name} ${out}`, shape && d < 1e-4, `${got[out].dims} vs ${ref[out].dims}, max diff ${d}`);
      }
    }
    const f = feats[0][1];
    const t0 = performance.now();
    for (let i = 0; i < 10; i++) model.run({ features: { dims: [1, 2, 64], data: f }, layout_keys: keys, layout_mask: mask });
    console.log(`  ${lang}: ${((performance.now() - t0) / 10).toFixed(1)} ms per run (pure JS)`);
  }
}

(async () => {
  await suite("en");
  await suite("ru");
  console.log(fails ? `${fails} FAILED` : "ALL GREEN");
  process.exit(fails ? 1 : 0);
})();
