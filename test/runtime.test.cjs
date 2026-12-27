// The in-keyboard path end to end: createRuntime loads the .dsg model and the dictionary
// through a fetch, takes key rects in screen pixels (the recorded Steam OSK geometry) and a
// pixel trace, and must give the same words as the onnxruntime decoder on the same swipes.
// Also: decode() answers null until the language is loaded, and timing per swipe.
// Run: node test/runtime.test.cjs [N=150]
const fs = require("fs");
const path = require("path");
const ort = require("onnxruntime-web");
const nn = require("../engine/nn.js");
const graph = require("../engine/graph.js");

ort.env.wasm.numThreads = 1;
const root = path.join(__dirname, "..");
const N = +(process.argv[2] || 150);
let fails = 0;
const check = (name, ok, info) => {
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${ok ? "" : " — " + info}`);
  if (!ok) fails++;
};
const fetchImpl = async (url) => {
  const file = path.join(root, new URL(url).pathname.replace(/^\/plugin\//, ""));
  if (!fs.existsSync(file)) return { ok: false, status: 404 };
  const b = fs.readFileSync(file);
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), text: async () => b.toString("utf8") };
};
const RU_PACK = JSON.parse(fs.readFileSync(path.join(root, "langs/ru/lang.json"), "utf8"));
const RU = Object.fromEntries([..."йцукенгшщзхфывапролджэячсмитьбю"].map((c, i) => [c, "qwertyuiop[asdfghjkl;'zxcvbnm,."[i]]));

// a word swiped through key centers in pixels, ~125 Hz, constant speed
function swipe(word, rects) {
  const pts = [...word].map((c) => rects[c]);
  const out = [];
  let t = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const steps = Math.max(2, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 6));
    for (let s = 0; s < steps; s++) {
      out.push({ x: a.x + ((b.x - a.x) * s) / steps, y: a.y + ((b.y - a.y) * s) / steps, t });
      t += 8;
    }
    if (a === b) for (let s = 0; s < 5; s++, t += 8) out.push({ x: a.x, y: a.y, t });
  }
  const z = pts[pts.length - 1];
  out.push({ x: z.x, y: z.y, t });
  return out;
}

(async () => {
  const geo = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "deck_geometry_en.json"), "utf8")).keys;
  const rt = nn.createRuntime({ graph, base: "http://local/plugin/", packs: [RU_PACK], fetchImpl });
  check("null before load", rt.decode("en", [{ x: 0, y: 0, t: 0 }, { x: 1, y: 1, t: 8 }], geo) === null, "decoded before ready");
  await rt.load("en");
  await rt.load("ru");
  console.log("  " + rt.status());
  for (const lang of ["en", "ru"]) {
    const { letters, params, words: list } = lang === "en" ? nn.EN : nn.langOf(RU_PACK);
    const rects = lang === "en" ? geo : Object.fromEntries([...letters].map((c) => [c, geo[RU[c] ?? c]]).filter(([, r]) => r));
    const words = nn.parseWords(fs.readFileSync(path.join(root, list), "utf8"));
    const ref = await nn.createDecoder(ort, { model: fs.readFileSync(path.join(root, "models", `${lang}.onnx`)), layout: nn.layoutFromRects(rects, letters), words, params });
    const test = words.filter(([w]) => w.length >= 2 && [...w].every((c) => rects[c])).slice(0, N);
    let same = 0;
    let hit = 0;
    let ms = 0;
    const diff = [];
    for (const [w] of test) {
      const tr = swipe(w, rects);
      const t0 = performance.now();
      const got = rt.decode(lang, tr, rects);
      ms += performance.now() - t0;
      const box = nn.layoutFromRects(rects, letters).box;
      const want = await ref.decode(
        tr.map((p) => (p.x - box.x0) / box.w),
        tr.map((p) => (p.y - box.y0) / box.h),
        tr.map((p) => p.t),
      );
      if (got.map((c) => c.word).join() === want.map((c) => c.word).join()) same++;
      else if (diff.length < 5) diff.push(`${w}: ${got[0]?.word}/${want[0]?.word}`);
      if (got[0]?.word === w) hit++;
    }
    check(`${lang} runtime == onnxruntime on ${test.length} swipes`, same === test.length, `${test.length - same} differ: ${diff.join(", ")}`);
    console.log(`  ${lang}: top-1 ${((100 * hit) / test.length).toFixed(1)}%, ${(ms / test.length).toFixed(1)} ms/swipe (model + beam, pure JS)`);
  }
  check("unknown language -> null", rt.decode("de", [], geo) === null, "not null");
  console.log(fails ? `${fails} FAILED` : "ALL GREEN");
  process.exit(fails ? 1 : 0);
})();
