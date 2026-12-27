// The stage for the pictures of the GitHub page: the real keyboard in the simulator over a drawn, made-up game scene.
// Used by page-shots.mjs and page-whisper.mjs; the pictures go to SHOTS, the frames of a clip to SHOTS/gif.
import fs from "node:fs";
import path from "node:path";
import { openSim, inject, settle } from "./run.mjs";
import { readRuntime as read } from "../runtime.mjs";
import { pageHelpers, sleep } from "./helpers.mjs";

const out = process.env.SHOTS;
fs.mkdirSync(path.join(out, "gif"), { recursive: true });
export const { browser, page } = await openSim({ backdrop: true });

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
export const { setSetting } = pageHelpers(page);
await setSetting("pasteSend", false);
const status = () => page.evaluate(() => window.__oskTrackpadFix.status());
export const ready = async (lang) => {
  for (let i = 0; i < 300 && !new RegExp(`${lang}:ready`).test(await status()); i++) await sleep(100);
};
export const scene = (html) => page.evaluate((h) => void (document.getElementById("scene").innerHTML = h), html);
export const box = (sel) =>
  page.evaluate((sel) => {
    const r = [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).find((r) => r.width > 0);
    return r && { x: r.left, y: r.top, w: r.width, h: r.height };
  }, sel);
export async function tapAt(sel) {
  const r = await box(sel);
  if (!r) throw new Error(`nothing at ${sel}`);
  await page.touchscreen.tap(r.x + r.w / 2, r.y + r.h / 2);
  await settle(page);
  await sleep(90);
}
export const tap = (k) => tapAt(`[data-key="${k}"]`);
export const type = async (s) => {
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
export const frame = async (times = 1) => {
  const buf = await page.screenshot({ type: "png" });
  for (let i = 0; i < times; i++) fs.writeFileSync(path.join(out, "gif", `${String(n++).padStart(4, "0")}.png`), buf);
};
export async function swipe(word, film = false) {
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
export const shot = async (name, clip) => {
  await page.screenshot({ path: path.join(out, `${name}.png`), ...(clip ? { clip } : {}) });
  console.log(name, "→", await text());
};
