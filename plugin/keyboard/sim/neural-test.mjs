// deck-swipe: touchscreen swipes in the real Steam OSK (simulated) through the neural decoder.
// Loads graph.js + nn.js like the plugin does, points __deckSwipeBase at dist/keyboard/swipe/,
// waits for the English model, then swipes "sloppy" human-like paths (each letter aimed off
// center by a seeded random offset, curved, uneven speed) with the neural decoder on and off,
// and compares what each one typed. Pad swipes must still use the classic engine.
// Run (after `pnpm run build`): CHROME=/path/to/chrome node neural-test.mjs
import { openSim, inject, settle } from "./run.mjs";
import { readRuntime as read } from "../runtime.mjs";
import { pageHelpers, sleep, textOut } from "./helpers.mjs";

const WORDS = (
  process.env.WORDS ??
  "come hello good there what about people would think because going right thanks really where something maybe night friend quest group need help time know just want like have with"
).split(" ");
const SLOP = Number(process.env.SLOP ?? 0.3); // aim error, in key widths (1 sigma)

const { browser, page, errors } = await openSim();
const results = [];
let failures = 0;
const check = (ok, what, detail = "") => {
  results.push(`${ok ? "PASS" : "FAIL"} ${what}${detail ? `\n      ${detail}` : ""}`);
  if (!ok) failures++;
};

await page.evaluate(["swipe/words.js", "swipe/lm.js", "swipe/engine.js", "swipe/graph.js", "swipe/nn.js"].map(read).join("\n;\n"));
await page.evaluate(() => {
  window.__oskUserWords = null;
  window.localStorage.clear();
  window.__deckSwipeBase = new URL("/__dist/swipe/", location.href).href;
});
const e0 = errors.length; // Steam's own boot noise in the sim comes before this
results.push(`inject: ${await inject(page, read("patch.js"))}`);
const { setSetting } = pageHelpers(page);
const status = () => page.evaluate(() => window.__oskTrackpadFix.status());

const t0 = Date.now();
while (!/en:ready/.test(await status()) && Date.now() - t0 < 30000) await sleep(100);
check(/en:ready/.test(await status()), "English model loads in the background", await status());

// one touch swipe through `word`, aimed like a hurried thumb; seed makes it repeatable
async function sloppySwipe(word, seed) {
  await page.evaluate(
    async (word, seed, slop) => {
      let s = seed;
      const rand = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
      const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
      const rect = (k) =>
        [...document.querySelectorAll("[data-key]")]
          .find((e) => e.getAttribute("data-key") === k && e.getBoundingClientRect().width > 0)
          .getBoundingClientRect();
      let wp = [...word].map((k) => {
        const r = rect(k);
        return { x: r.left + r.width / 2 + gauss() * slop * r.width, y: r.top + r.height / 2 + gauss() * slop * r.height * 0.8 };
      });
      if (wp.length === 1) wp = [wp[0], wp[0]];
      const pad = [wp[0], ...wp, wp[wp.length - 1]];
      const cr = (a0, a1, a2, a3, t) =>
        0.5 * (2 * a1 + (-a0 + a2) * t + (2 * a0 - 5 * a1 + 4 * a2 - a3) * t * t + (-a0 + 3 * a1 - 3 * a2 + a3) * t * t * t);
      const pts = [];
      for (let i = 0; i + 3 < pad.length; i++)
        for (let k = 0; k < 10; k++) {
          const t = k / 10;
          pts.push({
            x: cr(pad[i].x, pad[i + 1].x, pad[i + 2].x, pad[i + 3].x, t),
            y: cr(pad[i].y, pad[i + 1].y, pad[i + 2].y, pad[i + 3].y, t),
          });
        }
      pts.push(wp[wp.length - 1]);
      const target = document.elementFromPoint(pts[0].x, pts[0].y);
      const send = (type, p) => {
        const t = new Touch({ identifier: 1, target, clientX: p.x, clientY: p.y });
        target.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            touches: type === "touchend" ? [] : [t],
            targetTouches: type === "touchend" ? [] : [t],
            changedTouches: [t],
          }),
        );
      };
      send("touchstart", pts[0]);
      for (const p of pts.slice(1)) {
        send("touchmove", p);
        await new Promise((r) => setTimeout(r, 6 + rand() * 8));
      }
      send("touchend", pts[pts.length - 1]);
    },
    word,
    seed,
    SLOP,
  );
}

async function typed(fn) {
  await page.evaluate(() => {
    window.__keyLog.length = 0;
  });
  await fn();
  await settle(page);
  await sleep(40);
  return textOut(await page.evaluate(() => window.__keyLog.slice()));
}

// each word stands alone: Enter ends the sentence, so the previous test word is no context
// (the list is not a sentence; context reranking is measured on real phrases in test/real.cjs)
async function newSentence() {
  const at = await page.evaluate(() => {
    const b = [...document.querySelectorAll('[data-key="Enter"]')]
      .find((e) => e.getBoundingClientRect().width > 0)
      ?.getBoundingClientRect();
    return b && { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
  if (!at) throw new Error("no Enter key on the simulated OSK");
  await page.touchscreen.tap(at.x, at.y);
  await settle(page);
}

const score = {};
const rows = [];
for (const neural of [true, false]) {
  await setSetting("neural", neural);
  let hit = 0;
  const got = [];
  for (const [i, w] of WORDS.entries()) {
    await newSentence();
    const out = (await typed(() => sloppySwipe(w, 1000 + i * 17))).trim().toLowerCase();
    got.push(out);
    if (out === w) hit++;
  }
  score[neural ? "neural" : "classic"] = hit;
  rows.push(got);
}
const table = WORDS.map((w, i) => `${w.padEnd(10)} neural ${rows[0][i].padEnd(11)} classic ${rows[1][i]}`).join("\n      ");
results.push(`sloppy touch swipes (aim sigma ${SLOP} key):\n      ${table}`);
check(score.neural >= score.classic, `neural ${score.neural}/${WORDS.length} vs classic ${score.classic}/${WORDS.length}`);
check(
  rows[0][WORDS.indexOf("come")] === "come" || !WORDS.includes("come"),
  `"come" is typed as come`,
  `got ${rows[0][WORDS.indexOf("come")]}`,
);
await setSetting("neural", true);
check(/nn=en:ready/.test(await status()), "status reports the model", await status());

// ---- Russian board (Steam layout "russian"): touch swipes go to the Russian model ----
const RU_WORDS = (process.env.RU_WORDS ?? "привет как дела сегодня спасибо хорошо пойдём играть группа нужно").split(" ");
const useBoard = async (name) => {
  const ok = await page.evaluate((name) => {
    const api = window.__oskTrackpadFix.layoutApi;
    const layout = api.enabled().find((l) => l.name === name);
    if (!layout) return false;
    api.current = () => layout;
    const key = document.querySelector("[data-key]");
    const fk = Object.keys(key).find((k) => k.startsWith("__reactFiber"));
    for (let f = key[fk]; f; f = f.return)
      if (typeof f.stateNode?.HandleTrackpadClick === "function") {
        f.stateNode.setState({ standardLayout: layout });
        break;
      }
    return true;
  }, name);
  await page.evaluate(() => window.__oskTrackpadFix.tickNow?.());
  await settle(page);
  return ok;
};
const ruOk = await useBoard("russian");
check(ruOk, "switched the simulated OSK to Steam's Russian layout");
await page.waitForFunction(() => !!document.querySelector('[data-key="ж"]'), { timeout: 5000 }).catch(() => {});
// the first swipe on the board starts loading the Russian model
await typed(() => sloppySwipe("да", 1));
const t1 = Date.now();
while (!/ru:ready/.test(await status()) && Date.now() - t1 < 30000) await sleep(100);
check(/ru:ready/.test(await status()), "Russian model loads when the Russian board is used", await status());
let ruHit = 0;
const ruRows = [];
for (const [i, w] of RU_WORDS.entries()) {
  const out = (await typed(() => sloppySwipe(w, 500 + i * 13))).trim().toLowerCase();
  ruRows.push(`${w.padEnd(10)} ${out}`);
  if (out === w.replace(/ё/g, "е")) ruHit++;
}
results.push(`russian sloppy touch swipes:\n      ${ruRows.join("\n      ")}`);
check(ruHit >= Math.ceil(RU_WORDS.length * 0.7), `Russian words typed: ${ruHit}/${RU_WORDS.length}`);
const sugRu = await page.evaluate(() => [0, 1, 2].map((i) => document.querySelector(`[data-key="OSKSug_${i}"]`)?.textContent ?? null));
check(
  sugRu.some((x) => x && /[а-я]/.test(x)) && !sugRu.some((x) => x && /[a-z]/i.test(x)),
  "suggestion row shows Russian alternatives only",
  JSON.stringify(sugRu),
);
// Backspace right after a Russian swipe takes the whole word back
const tapRu = await typed(() => sloppySwipe("дом", 77));
await page.evaluate(() => {
  window.__keyLog.length = 0;
});
const bs = await page.evaluate(() => {
  const b = document.querySelector('[data-key="Backspace"]').getBoundingClientRect();
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
});
await page.touchscreen.tap(bs.x, bs.y);
await settle(page);
await sleep(400);
const dels = await page.evaluate(() => window.__keyLog.filter(([, k, v]) => k === "text" && v === "\u0002").length);
check(/дом/.test(tapRu), "Russian swipe types Cyrillic", JSON.stringify(tapRu));
check(
  dels === tapRu.trimStart().length,
  "Backspace right after a Russian swipe removes the whole word, not the space before it",
  `${dels} deletes for ${JSON.stringify(tapRu)}`,
);

// ---- German board: a language pack on the English model, its accent keys included ----
const DE_WORDS = "schön für über grün danke heute gruppe spielen können gegner".split(" ");
check(await useBoard("german"), "switched the simulated OSK to Steam's German layout");
await page.waitForSelector('[data-key="ü"]', { timeout: 5000 }).catch(() => {});
await typed(() => sloppySwipe("ja", 1));
await page.waitForFunction(() => /de:ready/.test(window.__oskTrackpadFix.status()), { timeout: 30000 }).catch(() => {});
check(/de:ready/.test(await status()), "German loads when its board is used", await status());
const deRows = [];
for (const [i, w] of DE_WORDS.entries()) deRows.push((await typed(() => sloppySwipe(w, 900 + i * 13))).trim().toLowerCase());
const deHit = deRows.filter((w, i) => w === DE_WORDS[i]).length;
// ten careless swipes show that the way works; how well each language guesses is measured in test/langs.test.cjs
check(deHit >= 5, `German words typed: ${deHit}/${DE_WORDS.length}`, deRows.join(" "));
check(
  deRows.some((w) => /[äöü]/.test(w)),
  "words come out with their umlauts",
);

const bad = errors.filter((e, i) => i >= e0 && !/404|Failed to load|Transport|passive event listener|cancel a touchend/.test(e));
check(bad.length === 0, "no page errors", bad.join(" | "));
console.log(results.join("\n"));
console.log(`status: ${await status()}`);
console.log(failures ? `${failures} FAILED` : "ALL PASS");
await browser.close();
process.exit(failures ? 1 : 0);
