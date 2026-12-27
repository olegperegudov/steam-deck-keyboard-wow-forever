// Synthetic accuracy + latency on the Deck layouts: the N most frequent words of each language
// are swiped along a Catmull-Rom path through their key centers (CleverKeys' ctc_reference.py
// generator) with seeded jitter, then decoded with the full dictionary.
// Also tries the English model on the Russian layout ("one model for both").
// Run: node test/accuracy.cjs [N=300] [jitter=0.02]
const fs = require("fs");
const path = require("path");
const ort = require("onnxruntime-web");
const nn = require("../engine/nn.js");

ort.env.wasm.numThreads = 1;
const N = +(process.argv[2] || 300);
const JITTER = +(process.argv[3] || 0.02);
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p));
const words = (lang) =>
  read(lang === "en" ? "dicts/en.txt" : `langs/${lang}/words.txt`).toString("utf8").trim().split("\n").map((l) => {
    const [w, f] = l.split(" ");
    return [w, +f];
  });
const PRESET = {
  en: { gamma: 0.9, lambda: 4.0, beta: 0.25, gammaPrune: 0.25, betaPrune: 0.9882, beamWidth: 100, topK: 4 },
  ru: { gamma: 1.05, lambda: 2.0, beta: 0.2, gammaPrune: 0.3734, betaPrune: 0.9882, beamWidth: 100, topK: 4 },
};

let seed = 12345;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());

function synthesize(word, centers) {
  let wp = [...word].map((c) => centers[c]);
  if (wp.length === 1) wp = [wp[0], wp[0]];
  const pad = [wp[0], ...wp, wp[wp.length - 1]];
  const cr = (a0, a1, a2, a3, t) =>
    0.5 * (2 * a1 + (-a0 + a2) * t + (2 * a0 - 5 * a1 + 4 * a2 - a3) * t * t + (-a0 + 3 * a1 - 3 * a2 + a3) * t * t * t);
  const dense = [];
  for (let i = 0; i < pad.length - 3; i++)
    for (let s = 0; s < 24; s++) {
      const t = s / 24;
      dense.push([cr(pad[i][0], pad[i + 1][0], pad[i + 2][0], pad[i + 3][0], t), cr(pad[i][1], pad[i + 1][1], pad[i + 2][1], pad[i + 3][1], t)]);
    }
  dense.push(wp[wp.length - 1]);
  const cum = [0];
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const total = cum[cum.length - 1];
  let rep = 0;
  for (let i = 1; i < word.length; i++) if (word[i] === word[i - 1]) rep++;
  const dur = total / 0.0016 + rep * 40;
  const n = Math.max(2, Math.floor(dur / 8) + 1);
  const xs = [], ys = [], ts = [];
  for (let i = 0; i < n; i++) {
    const frac = i / (n - 1);
    const target = frac * total;
    let lo = 0, hi = cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    const k = Math.max(1, lo);
    const span = cum[k] - cum[k - 1];
    const loc = span > 1e-12 ? (target - cum[k - 1]) / span : 0;
    xs.push(dense[k - 1][0] + loc * (dense[k][0] - dense[k - 1][0]) + JITTER * gauss());
    ys.push(dense[k - 1][1] + loc * (dense[k][1] - dense[k - 1][1]) + JITTER * gauss());
    ts.push(frac * dur);
  }
  return [xs, ys, ts];
}

async function run(label, modelLang, dictLang, layoutFile) {
  const layout = JSON.parse(read(`layouts/${layoutFile}`));
  const dict = words(dictLang);
  const dec = await nn.createDecoder(ort, { model: read(`models/${modelLang}.onnx`), layout, words: dict, params: PRESET[dictLang] });
  const centers = Object.fromEntries([...layout.letters].map((c, i) => [c, [layout.cx[i], layout.cy[i]]]));
  const test = dict.filter(([w]) => w.length >= 2 && [...w].every((c) => centers[c])).slice(0, N).map(([w]) => w);
  let top1 = 0, top4 = 0, ms = 0;
  const misses = [];
  for (const w of test) {
    const [x, y, t] = synthesize(w, centers);
    const t0 = performance.now();
    const r = await dec.decode(x, y, t);
    ms += performance.now() - t0;
    if (r[0]?.word === w) top1++;
    else misses.length < 8 && misses.push(`${w}→${r[0]?.word}`);
    if (r.some((c) => c.word === w)) top4++;
  }
  console.log(`${label}: top-1 ${((100 * top1) / test.length).toFixed(1)}%  top-4 ${((100 * top4) / test.length).toFixed(1)}%  ` +
    `${(ms / test.length).toFixed(1)} ms/swipe  (${test.length} words, ${dec.trie.words} in dict)  misses: ${misses.join(" ")}`);
}

(async () => {
  console.log(`jitter ${JITTER} (letter-box units)`);
  await run("EN model, EN       ", "en", "en", "deck_en.json");
  await run("RU model, RU       ", "ru", "ru", "deck_ru.json");
  await run("EN model on RU (1) ", "en", "ru", "deck_ru.json");
})();
