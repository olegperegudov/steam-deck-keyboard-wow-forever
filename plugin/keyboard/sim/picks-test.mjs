// deck-swipe: word picks under the compose field (30.11.2026, player report: "часто не то слово подставляет"). After a touch
// swipe a strip between the field and the keys holds the word that went in, the decoder's other guesses and other
// forms of the word ("посмотрел" -> посмотреть); a tap swaps the word in the field, a drag scrolls the strip. The row is
// there before the first swipe too, so the keys stay where they are.
// Run (after `pnpm run build`): CHROME=/path/to/chrome node picks-test.mjs   (SHOTS=dir saves pictures)
import fs from "node:fs";
import path from "node:path";
import { openSim, inject, settle } from "./run.mjs";
import { readRuntime as read } from "../runtime.mjs";
import { pageHelpers, sleep } from "./helpers.mjs";

const shots = process.env.SHOTS;
if (shots) fs.mkdirSync(shots, { recursive: true });

const { browser, page, errors } = await openSim({ backdrop: true });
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
const e0 = errors.length;
results.push(`inject: ${await inject(page, read("patch.js"), { compose: true })}`);
const { setSetting } = pageHelpers(page);
await setSetting("pasteSend", false);
const status = () => page.evaluate(() => window.__oskTrackpadFix.status());

// a clean swipe through the centres of the letters of `word`
async function swipe(word) {
  await page.evaluate(async (word) => {
    const rect = (k) =>
      [...document.querySelectorAll("[data-key]")]
        .find((e) => e.getAttribute("data-key") === k && e.getBoundingClientRect().width > 0)
        .getBoundingClientRect();
    const wp = [...word].map((k) => {
      const r = rect(k);
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    const pts = [];
    for (let i = 0; i + 1 < wp.length; i++)
      for (let k = 0; k < 8; k++)
        pts.push({ x: wp[i].x + ((wp[i + 1].x - wp[i].x) * k) / 8, y: wp[i].y + ((wp[i + 1].y - wp[i].y) * k) / 8 });
    pts.push(wp.at(-1));
    const target = document.elementFromPoint(pts[0].x, pts[0].y);
    const send = (type, p) => {
      const t = new Touch({ identifier: 1, target, clientX: p.x, clientY: p.y });
      const live = type === "touchend" ? [] : [t];
      target.dispatchEvent(
        new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: live, targetTouches: live, changedTouches: [t] }),
      );
    };
    send("touchstart", pts[0]);
    for (const p of pts.slice(1)) {
      send("touchmove", p);
      await new Promise((r) => setTimeout(r, 8));
    }
    send("touchend", pts.at(-1));
  }, word);
  await settle(page);
  await sleep(150);
}

const state = () =>
  page.evaluate(() => {
    const el = document.querySelector(".osk-echo.compose");
    const strip = document.querySelector(".osk-picks");
    const q = [...document.querySelectorAll("[data-key]")].find(
      (e) => /^[qй]$/.test(e.getAttribute("data-key")) && e.getBoundingClientRect().width > 0,
    );
    if (!el || el.hidden || !strip) return null;
    const f = el.getBoundingClientRect();
    const s = strip.getBoundingClientRect();
    return {
      text: el.children[0].textContent + el.children[2].textContent,
      shown: !strip.hidden && s.height > 20,
      below: s.top >= f.bottom - 1,
      aboveKeys: q ? s.bottom <= q.getBoundingClientRect().top + 1 : false,
      keyTop: q ? Math.round(q.getBoundingClientRect().top) : null,
      chips: [...strip.children].map((c) => c.textContent),
      current: strip.querySelector(".osk-pick.current")?.textContent ?? null,
      scroll: strip.scrollLeft,
    };
  });

const touchPick = (word, dx = 0) =>
  page.evaluate(
    async (word, dx) => {
      const el = [...document.querySelectorAll(".osk-pick")].find((c) => c.textContent === word) ?? document.querySelector(".osk-pick");
      if (!el) return;
      const r = el.getBoundingClientRect();
      const at = (x) => new Touch({ identifier: 12, target: el, clientX: x, clientY: r.top + r.height / 2 });
      const fire = (type, x) =>
        el.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            touches: type === "touchend" ? [] : [at(x)],
            targetTouches: type === "touchend" ? [] : [at(x)],
            changedTouches: [at(x)],
          }),
        );
      const x0 = r.left + Math.min(20, r.width / 2);
      fire("touchstart", x0);
      for (let k = 1; k <= 5 && dx; k++) fire("touchmove", x0 + (dx * k) / 5);
      fire("touchend", x0 + dx);
      await new Promise((r) => setTimeout(r, 150));
    },
    word,
    dx,
  );

async function tapKey(key) {
  const at = await page.evaluate((key) => {
    const r = [...document.querySelectorAll("[data-key]")]
      .find((e) => e.getAttribute("data-key") === key && e.getBoundingClientRect().width > 0)
      ?.getBoundingClientRect();
    return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, key);
  await page.touchscreen.tap(at.x, at.y);
  await settle(page);
  await sleep(60);
}

const t0 = Date.now();
while (!/en:ready/.test(await status()) && Date.now() - t0 < 30000) await sleep(100);
check(/en:ready/.test(await status()), "English model loads", await status());

// ── before any swipe: the row is there and empty, between the field and the keys ──
let s = await state();
check(
  s?.shown && s.chips.length === 0 && s.below && s.aboveKeys,
  "an empty picks row sits under the field, over the keys",
  JSON.stringify(s),
);
const keyTop = s?.keyTop;

// ── English ──
await swipe("looking");
s = await state();
check(s?.text === "looking", "the swipe types looking", JSON.stringify(s?.text));
check(s?.current === "looking" && s.chips[0] === "looking", "the word that went in comes first, marked", JSON.stringify(s?.chips));
check(
  ["looked", "looks", "look"].every((w) => s?.chips.includes(w)),
  "other forms of it are in the strip",
  JSON.stringify(s?.chips),
);
check(s?.keyTop === keyTop, "the keys did not move when the strip filled", `${keyTop} -> ${s?.keyTop}`);
if (shots) await page.screenshot({ path: path.join(shots, "picks-en.png") });
await touchPick("looked");
s = await state();
check(
  s?.text === "looked" && s.current === "looked",
  "a tap swaps the word in the field",
  JSON.stringify({ text: s?.text, current: s?.current }),
);
check(s?.chips[0] === "looking", "the strip keeps its words after a pick", JSON.stringify(s?.chips));
await touchPick("looking", -120);
s = await state();
check(s?.text === "looked", "a drag on the strip picks nothing", JSON.stringify(s?.text));
await swipe("good");
s = await state();
check(
  s?.text === "looked good" && s.current === "good",
  "the next swipe brings its own picks",
  JSON.stringify({ text: s?.text, chips: s?.chips }),
);
await touchPick("goods");
s = await state();
check(s?.text === "looked goods", "only the last word is swapped", JSON.stringify(s?.text));
await tapKey("Enter");
s = await state();
check(s?.text === "" && s.chips.length === 0 && s.shown, "after Enter the field and the strip are empty, the row stays", JSON.stringify(s));

// ── a touch on any word in the field brings its picks; a pick swaps that word only ──
const touchWord = (n) =>
  page.evaluate(async (n) => {
    const el = document.querySelector(".osk-echo.compose");
    let node = el.children[0].firstChild;
    const head = node ? node.data.length : 0;
    if (n >= head) {
      node = el.children[2].firstChild;
      n -= head;
    }
    const range = document.createRange();
    range.setStart(node, n);
    range.setEnd(node, n + 1);
    const b = range.getBoundingClientRect();
    const at = new Touch({ identifier: 13, target: el, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 });
    const fire = (type) =>
      el.dispatchEvent(
        new TouchEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          touches: type === "touchend" ? [] : [at],
          targetTouches: type === "touchend" ? [] : [at],
          changedTouches: [at],
        }),
      );
    fire("touchstart");
    fire("touchend");
    await new Promise((r) => setTimeout(r, 150));
  }, n);
await swipe("looking");
await swipe("good");
await swipe("there");
await touchWord(2);
s = await state();
check(
  s?.current === "looking" && ["looking", "looked", "looks"].every((w) => s.chips.includes(w)),
  "a touch on the first word brings its picks back",
  JSON.stringify({ current: s?.current, chips: s?.chips }),
);
await touchPick("looked");
s = await state();
check(
  s?.text === "looked good there" && s.current === "looked",
  "a pick swaps that word, the rest stays",
  JSON.stringify({ text: s?.text, current: s?.current }),
);
await touchPick("looking");
s = await state();
check(s?.text === "looking good there", "and back again from the same list", JSON.stringify(s?.text));
await touchWord(9);
s = await state();
check(
  s?.current === "good" && s.chips.includes("goods"),
  "a touch on the middle word shows its picks",
  JSON.stringify({ current: s?.current, chips: s?.chips }),
);
await touchPick("goods");
s = await state();
check(s?.text === "looking goods there", "and swaps it in the middle of the line", JSON.stringify(s?.text));
await tapKey("Enter");

// ── sentences: two spaces = ". ", a space after . and , before a letter, a capital after . ! ? ──
await swipe("hello");
await tapKey(" ");
await tapKey(" ");
s = await state();
check(s?.text === "hello. ", "two spaces after a word make a full stop", JSON.stringify(s?.text));
await swipe("there");
s = await state();
check(s?.text === "hello. There", "the next swiped word starts with a capital", JSON.stringify(s?.text));
await tapKey(",");
await tapKey("y");
await tapKey("o");
s = await state();
check(s?.text === "hello. There, yo", "a tapped letter after a comma gets a space, no capital", JSON.stringify(s?.text));
await tapKey(".");
await tapKey("o");
await tapKey("k");
s = await state();
check(s?.text === "hello. There, yo. Ok", "a tapped letter after a full stop gets a space and a capital", JSON.stringify(s?.text));
await tapKey(".");
await swipe("good");
s = await state();
check(s?.text === "hello. There, yo. Ok. Good", "a swipe after a full stop: space and capital", JSON.stringify(s?.text));
await touchPick("goods");
s = await state();
check(s?.text === "hello. There, yo. Ok. Goods", "a pick keeps the capital", JSON.stringify(s?.text));
await tapKey("Enter");

// ── a word typed letter by letter (21.12.2026, player report: "если я печатаю буквы индивидуально, подсказки не работают.
// Как печатаю, так и должно оставаться"): the strip shows what was typed plus words that start with it; nothing in
// the field changes until a tap on the strip ──
for (const k of "look") await tapKey(k);
s = await state();
check(
  s?.text === "look" && s.current === "look" && s.chips[0] === "look",
  "letters typed one by one: the typed word comes first, marked",
  JSON.stringify({ text: s?.text, chips: s?.chips }),
);
check(s?.chips.includes("looking"), "words that start with it are in the strip", JSON.stringify(s?.chips));
await touchPick("looking");
s = await state();
check(
  s?.text === "looking" && s.current === "looking",
  "a tap puts the picked word in place of the typed one",
  JSON.stringify({ text: s?.text, current: s?.current }),
);
check(s?.chips[0] === "look", "the strip keeps its words after a pick", JSON.stringify(s?.chips));
await tapKey(" ");
for (const k of "teh") await tapKey(k);
s = await state();
check(
  s?.text === "looking teh" && s.current === "teh",
  "the next typed word brings its own picks",
  JSON.stringify({ text: s?.text, chips: s?.chips }),
);
await tapKey(" ");
s = await state();
check(s?.text === "looking teh ", "a typed word stays as typed after the space", JSON.stringify(s?.text));
await tapKey("Enter");

// ── Russian ──
const ruOk = await page.evaluate(() => {
  const api = window.__oskTrackpadFix.layoutApi;
  const ru = api.enabled().find((l) => l.name === "russian");
  if (!ru) return false;
  api.current = () => ru;
  const key = document.querySelector("[data-key]");
  const fk = Object.keys(key).find((k) => k.startsWith("__reactFiber"));
  for (let f = key[fk]; f; f = f.return)
    if (typeof f.stateNode?.HandleTrackpadClick === "function") {
      f.stateNode.setState({ standardLayout: ru });
      break;
    }
  return true;
});
await page.evaluate(() => window.__oskTrackpadFix.tickNow?.());
await settle(page);
check(ruOk, "switched to Steam's Russian layout");
await page.waitForFunction(() => !!document.querySelector('[data-key="ж"]'), { timeout: 5000 }).catch(() => {});
await swipe("да");
const t1 = Date.now();
while (!/ru:ready/.test(await status()) && Date.now() - t1 < 30000) await sleep(100);
await tapKey("Enter");
await swipe("посмотрел");
s = await state();
check(s?.text === "посмотрел" && s.current === "посмотрел", "the Russian swipe types посмотрел", JSON.stringify(s?.text));
check(
  ["посмотреть", "посмотрите", "посмотрела"].every((w) => s?.chips.includes(w)),
  "its forms are in the strip",
  JSON.stringify(s?.chips),
);
const wide = await page.evaluate(() => {
  const el = document.querySelector(".osk-picks");
  return el.scrollWidth > el.clientWidth + 10;
});
check(wide, "a long list runs past the edge of the strip");
await touchPick("посмотреть");
s = await state();
check(s?.text === "посмотреть", "a tap swaps it for посмотреть", JSON.stringify(s?.text));
await tapKey(".");
await swipe("мира");
s = await state();
check(s?.text === "посмотреть. Мира", "Russian: a space and a capital after a full stop", JSON.stringify(s?.text));
await tapKey(" ");
await tapKey(" ");
s = await state();
check(s?.text === "посмотреть. Мира. ", "Russian: two spaces make a full stop", JSON.stringify(s?.text));
await tapKey("Enter");
for (const k of "прив") await tapKey(k);
s = await state();
check(
  s?.text === "прив" && s.current === "прив" && s.chips.includes("привет"),
  "Russian letters typed one by one: привет is in the strip",
  JSON.stringify({ text: s?.text, chips: s?.chips }),
);
await touchPick("привет");
s = await state();
check(s?.text === "привет", "a tap puts привет in the field", JSON.stringify(s?.text));
if (shots) await page.screenshot({ path: path.join(shots, "picks-ru.png") });

const bad = errors.filter((e, i) => i >= e0 && !/404|Failed to load|Transport|passive event listener|cancel a touchend/.test(e));
check(bad.length === 0, "no page errors", bad.join(" | "));
console.log(results.join("\n"));
console.log(failures ? `${failures} FAILED` : "ALL PASS");
await browser.close();
process.exit(failures ? 1 : 0);
