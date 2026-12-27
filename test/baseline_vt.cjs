// The same synthetic English swipes (test/accuracy.cjs generator) through VaporType's current
// statistical engine, for a like-for-like baseline. VT = path to a VaporType checkout.
// Run: VT=<vaportype> node test/baseline_vt.cjs [N=300] [jitter=0.02]
const path = require("path");
const fs = require("fs");
const VT = process.env.VT;
require(path.join(VT, "keyboard/data/words.js"));
require(path.join(VT, "keyboard/data/lm.js"));
require(path.join(VT, "keyboard/src/engine.js"));
const geo = require("./fixtures/deck_geometry_en.json");
const N = +(process.argv[2] || 300), JITTER = +(process.argv[3] || 0.02);
const src = fs.readFileSync(path.join(__dirname, "accuracy.cjs"), "utf8");
const synthesize = new Function("JITTER", src.match(/let seed[\s\S]*?\nfunction synthesize[\s\S]*?\n}\n/)[0] + "return synthesize;")(JITTER);
const L = "abcdefghijklmnopqrstuvwxyz";
const keys = Object.fromEntries([...L].map((c) => [c, geo.keys[c]]));
const rects = Object.values(keys);
const x0 = Math.min(...rects.map((r) => r.x - r.w / 2)), x1 = Math.max(...rects.map((r) => r.x + r.w / 2));
const y0 = Math.min(...rects.map((r) => r.y - r.h / 2)), y1 = Math.max(...rects.map((r) => r.y + r.h / 2));
const centers = Object.fromEntries([...L].map((c) => [c, [(keys[c].x - x0) / (x1 - x0), (keys[c].y - y0) / (y1 - y0)]]));
const g = globalThis;
const make = g.__oskSwipe?.createEngine || g.createEngine || Object.values(g).find((v) => v && v.createEngine)?.createEngine;
const eng = make(g.__oskWords.text, { lm: g.__oskLM });
const dict = fs.readFileSync(path.join(__dirname, "../dicts/en.txt"), "utf8").trim().split("\n").map((l) => l.split(" ")[0]);
const test = dict.filter((w) => w.length >= 2).slice(0, N);
let top1 = 0, top4 = 0, ms = 0;
for (const w of test) {
  const [xs, ys, ts] = synthesize(w, centers);
  const trace = xs.map((x, i) => ({ x: x0 + x * (x1 - x0), y: y0 + ys[i] * (y1 - y0), t: ts[i] }));
  const t0 = performance.now();
  const r = eng.decode(trace, keys, {});
  ms += performance.now() - t0;
  if (r[0]?.key === w || r[0]?.word?.toLowerCase() === w) top1++;
  if (r.slice(0, 4).some((c) => c.key === w || c.word?.toLowerCase() === w)) top4++;
}
console.log(`VaporType engine, EN: top-1 ${((100 * top1) / test.length).toFixed(1)}%  top-4 ${((100 * top4) / test.length).toFixed(1)}%  ${(ms / test.length).toFixed(1)} ms/swipe`);
