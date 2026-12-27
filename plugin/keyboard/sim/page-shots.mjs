// Pictures for the GitHub page: the real keyboard in the simulator over a drawn, made-up game scene.
// Run (after `pnpm run build`): CHROME=/path/to/chrome GLYPHS=dir SHOTS=dir node page-shots.mjs
import fs from "node:fs";
import path from "node:path";
import { openSim, inject, settle } from "./run.mjs";
import { readRuntime as read } from "../runtime.mjs";
import { pageHelpers, sleep } from "./helpers.mjs";

const out = process.env.SHOTS;
fs.mkdirSync(path.join(out, "gif"), { recursive: true });
const { browser, page } = await openSim({ backdrop: true });

await page.evaluate(["swipe/words.js", "swipe/lm.js", "swipe/engine.js", "swipe/graph.js", "swipe/nn.js"].map(read).join("\n;\n"));
await page.evaluate(() => {
  window.localStorage.clear();
  window.__deckSwipeBase = new URL("/__dist/swipe/", location.href).href;
  const party = { id: "party", slash: "/p", label: "Party", color: "#aaaaff" };
  const raid = { id: "raid", slash: "/raid", label: "Raid", color: "#ff7f00" };
  const guild = { id: "guild", slash: "/g", label: "Guild", color: "#40ff40" };
  window.__deckSwipeHistoryData = {
    wow: [
      { text: "omw, two minutes", chan: party },
      { text: "need one healer", chan: raid },
      { text: "gz!", chan: guild },
      { text: "ready when you are", chan: party },
      { text: "anyone selling potions?", chan: guild },
    ],
    other: [],
  };
  window.__deckSwipeHost = { waitClipboard: async () => true, saveHistory: async () => true };
  window.SteamUIStore = { ...(window.SteamUIStore || {}), MainRunningApp: { appid: 7, display_name: "World of Warcraft" } };
  const d = document.getElementById("sim-backdrop");
  d.style.padding = "0";
  d.innerHTML = `<svg viewBox="0 0 854 534" width="854" height="534" style="position:absolute;inset:0">
    <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c3348"/><stop offset=".45" stop-color="#6d6f7c"/><stop offset=".62" stop-color="#d09a6a"/></linearGradient></defs>
    <rect width="854" height="534" fill="url(#sky)"/><circle cx="700" cy="52" r="26" fill="#ffe0ae"/>
    <path d="M0 190 90 110 160 165 260 70 350 170 430 120 520 185 640 100 740 170 854 105V534H0Z" fill="#48586a"/>
    <path d="M0 230Q120 170 260 215T520 205T854 190V534H0Z" fill="#2c4247"/>
    <path d="M0 270Q200 215 420 255T854 240V534H0Z" fill="#1b2d2f"/></svg>
    <div id="scene" style="position:absolute;inset:0;font:15px/1.5 Arial,sans-serif;text-shadow:0 1px 2px #000"></div>`;
});
await inject(page, read("patch.js"), { compose: true });
const { setSetting } = pageHelpers(page);
await setSetting("pasteSend", false);
const status = () => page.evaluate(() => window.__oskTrackpadFix.status());
const ready = async (lang) => {
  for (let i = 0; i < 300 && !new RegExp(`${lang}:ready`).test(await status()); i++) await sleep(100);
};
const scene = (html) => page.evaluate((h) => void (document.getElementById("scene").innerHTML = h), html);
const CHAT = `<div style="position:absolute;left:18px;top:14px;width:440px;padding:8px 12px;background:#0007;border-radius:4px">
  <div style="color:#aaaaff">[Party] Kestrel: where are you?</div><div style="color:#40ff40">[Guild] Mira: gz on the mount</div>
  <div style="color:#ff7f00">[Raid] Tamsin: pull in two minutes</div><div style="color:#aaaaff">[Party] Kestrel: we saved you a spot</div></div>`;
const AUCTION = (
  n,
) => `<div style="position:absolute;left:237px;top:16px;width:380px;padding:14px 18px;background:#1d1712f2;border:1px solid #7a6136;border-radius:6px;color:#f0e2c4">
  <b style="color:#ffd36a">Auction house</b><div style="display:flex;gap:12px;margin-top:8px;align-items:center">
  <span>Quantity</span><span style="background:#000;border:1px solid #d9b25c;border-radius:3px;padding:2px 8px;width:80px">${n}|</span>
  <span style="flex:1;background:#7c2318;border:1px solid #c9973f;border-radius:4px;padding:3px;text-align:center;color:#ffd36a">Post</span></div></div>`;

const box = (sel) =>
  page.evaluate((sel) => {
    const r = [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).find((r) => r.width > 0);
    return r && { x: r.left, y: r.top, w: r.width, h: r.height };
  }, sel);
async function tapAt(sel) {
  const r = await box(sel);
  if (!r) throw new Error(`nothing at ${sel}`);
  await page.touchscreen.tap(r.x + r.w / 2, r.y + r.h / 2);
  await settle(page);
  await sleep(90);
}
const tap = (k) => tapAt(`[data-key="${k}"]`);
const type = async (s) => {
  for (const k of s) await tap(k);
};
const touch = (kind, p) =>
  page.evaluate(
    (kind, p) => {
      if (kind === "touchstart") window.__t = document.elementFromPoint(p.x, p.y);
      const t = new Touch({ identifier: 1, target: window.__t, clientX: p.x, clientY: p.y });
      const live = kind === "touchend" ? [] : [t];
      window.__t.dispatchEvent(
        new TouchEvent(kind, { bubbles: true, cancelable: true, composed: true, touches: live, targetTouches: live, changedTouches: [t] }),
      );
    },
    kind,
    p,
  );
let n = 0;
const frame = async (times = 1) => {
  const buf = await page.screenshot({ type: "png" });
  for (let i = 0; i < times; i++) fs.writeFileSync(path.join(out, "gif", `${String(n++).padStart(4, "0")}.png`), buf);
};
async function swipe(word, film = false) {
  const wp = [];
  for (const k of word) {
    const r = await box(`[data-key="${k}"]`);
    wp.push({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  }
  const pts = [];
  for (let i = 0; i + 1 < wp.length; i++)
    for (let k = 0; k < 6; k++)
      pts.push({ x: wp[i].x + ((wp[i + 1].x - wp[i].x) * k) / 6, y: wp[i].y + ((wp[i + 1].y - wp[i].y) * k) / 6 });
  pts.push(wp.at(-1));
  await touch("touchstart", pts[0]);
  for (const [i, p] of pts.slice(1).entries()) {
    await touch("touchmove", p);
    if (film && i % 2) await frame();
    else await sleep(8);
  }
  await touch("touchend", pts.at(-1));
  await settle(page);
  await sleep(200);
}
const text = () =>
  page.evaluate(() => {
    const e = document.querySelector(".osk-echo.compose");
    return [
      e.dataset.chan,
      e.children[0].textContent + e.children[2].textContent,
      [...document.querySelectorAll(".osk-pick")].map((c) => c.textContent).join(" "),
    ].join(" | ");
  });
const shot = async (name, clip) => {
  await page.screenshot({ path: path.join(out, `${name}.png`), ...(clip ? { clip } : {}) });
  console.log(name, "→", await text());
};

await ready("en");
await scene(CHAT);
await tap("a");
await tap("Backspace");
await sleep(6000); // the first-use tip goes away
await shot("empty");

await frame(6);
for (const w of ["looking", "good", "there"]) {
  await swipe(w, true);
  await frame(w === "there" ? 12 : 5);
}
await shot("swipe");
await tap("Enter");

const field = async () => {
  const f = await box(".osk-echo.compose");
  return { x: f.x, y: f.y, width: f.w, height: f.h };
};
for (const [name, slash, line] of [
  ["party", "/p", "on my way"],
  ["raid", "/raid", "need one healer"],
  ["yell", "/y", "dragon at the gate"],
  ["guild", "/g", "gz"],
  ["whisper", "/w mira", "got a minute"],
]) {
  await type(`${slash} ${line}`);
  await shot(`chan-${name}`, await field());
  if (name === "raid") await shot("raid-full");
  await tap("Enter");
}
const rows = async () => {
  const f = await box(".osk-echo.compose");
  const c = await box(".osk-chans");
  return { x: 0, y: f.y - 5, width: 854, height: c.y + c.h - f.y + 10 };
};
for (const l of ["/p on my way", "/2 wts linen cloth", "/raid anyone selling potions"]) {
  await type(l);
  if (l.startsWith("/raid")) break;
  await tap("Enter");
}
await shot("chat-raid", await rows());
await tapAt('.osk-chan[data-slash="/2"]');
await shot("chat-trade", await rows());
await tap("Escape");
await type("/p ");
await type("see you tomorow");
await shot("letters");
await tap("Enter");
await scene(AUCTION(15));
await tapAt(".osk-direct");
await tap("Backspace");
await tap("Backspace");
await tap("5");
await scene(AUCTION(5));
await shot("direct");
await tapAt(".osk-direct");
await scene(CHAT);
for (const t of ["steam", "oled"]) {
  await setSetting("theme", t);
  await sleep(300);
  await shot(`theme-${t}`);
}
await setSetting("theme", "modern");

await page.evaluate(() => {
  const api = window.__oskTrackpadFix.layoutApi;
  const ru = api.enabled().find((l) => l.name === "russian");
  api.current = () => ru;
  const key = document.querySelector("[data-key]");
  const fk = Object.keys(key).find((k) => k.startsWith("__reactFiber"));
  for (let f = key[fk]; f; f = f.return)
    if (typeof f.stateNode?.HandleTrackpadClick === "function") {
      f.stateNode.setState({ standardLayout: ru });
      break;
    }
  window.__oskTrackpadFix.tickNow?.();
});
await page.waitForSelector('[data-key="ж"]');
await settle(page);
await swipe("да");
await ready("ru");
await tap("Enter");
await swipe("посмотрел");
await shot("russian");
await browser.close();
