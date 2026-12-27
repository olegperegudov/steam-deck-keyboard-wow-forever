// deck-swipe: the last three chats left of the word picks (27.12.2026). A tap moves the line in the field to that chat.
// Run (after `pnpm run build`): CHROME=/path/to/chrome node chans-test.mjs   (SHOTS=dir saves pictures)
import fs from "node:fs";
import path from "node:path";
import { openSim, inject, settle } from "./run.mjs";
import { readRuntime as read } from "../runtime.mjs";
import { pageHelpers, sleep } from "./helpers.mjs";

const shots = process.env.SHOTS;
if (shots) fs.mkdirSync(shots, { recursive: true });
const { browser, page, errors } = await openSim({ backdrop: true });
let failures = 0;
const check = (ok, what, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${what}${detail && !ok ? `\n      ${detail}` : ""}`);
  if (!ok) failures++;
};
await page.evaluate(() => window.localStorage.clear());
await page.evaluate(read("swipe/words.js") + "\n;\n" + read("swipe/engine.js"));
const e0 = errors.length;
await page.evaluate(() => {
  navigator.clipboard.writeText = async (t) => void (window.__clip = t);
  window.__deckSwipeHost = { waitClipboard: async () => true, saveHistory: async () => true };
  // "2" is how a trade line was labelled before v55
  window.__deckSwipeHistoryData = {
    wow: [
      { text: "wts ore", chan: { id: "channel", slash: "/2", label: "2", color: "#ffc0c0" } },
      { text: "copper", raw: true, chan: null },
      { text: "hi", chan: { id: "party", slash: "/p", label: "Party", color: "#aaaaff" } },
    ],
    other: [],
  };
  window.SteamUIStore = { ...(window.SteamUIStore || {}), MainRunningApp: { appid: 7, display_name: "World of Warcraft" } };
});
await inject(page, read("patch.js"), { compose: true });
const { setSetting } = pageHelpers(page);
await setSetting("pasteSend", true);
await settle(page);

async function tapAt(sel) {
  const at = await page.evaluate((sel) => {
    const el = [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().width > 0);
    const r = el?.getBoundingClientRect();
    return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, sel);
  if (!at) return false;
  await page.touchscreen.tap(at.x, at.y);
  await settle(page);
  await sleep(100);
  return true;
}
const type = async (s) => {
  for (const k of s) await tapAt(`[data-key="${k}"]`);
};
const chat = (slash) => tapAt(`.osk-chan[data-slash="${slash}"]`);
const send = async () => {
  await tapAt('[data-key="Enter"]');
  await sleep(300);
  return page.evaluate(() => window.__clip);
};
const state = () =>
  page.evaluate(() => {
    const el = document.querySelector(".osk-echo.compose");
    const row = document.querySelector(".osk-chans");
    const [c, p] = [row.getBoundingClientRect(), document.querySelector(".osk-picks").getBoundingClientRect()];
    return {
      text: `${el.children[0].textContent}|${el.children[2].textContent}`,
      chan: el.dataset.chan ?? null,
      color: el.style.color,
      row: row.hidden ? null : [...row.children].map((x) => x.textContent).join(","),
      current: row.querySelector(".current")?.textContent ?? null,
      picks: document.querySelectorAll(".osk-pick").length,
      apart: row.hidden || (c.right <= p.left && Math.abs(c.top - p.top) < 2 && Math.abs(c.bottom - p.bottom) < 2),
      pickLeft: p.left,
      pickRight: p.right,
      keyTop: document.querySelector('[data-key="q"]').getBoundingClientRect().top,
    };
  });

let s = await state();
check(s.row === "Trade,Party,Raid", "last chats of the history first, /2 is Trade, the free place gets a usual one", JSON.stringify(s));
const keyTop = s.keyTop;
check(
  (await page.evaluate(() => document.querySelector(".osk-hist-chip i").textContent)) === "Trade",
  "an old line marked 2 reads Trade in the history too",
);
check(
  (await page.evaluate(() => [...document.querySelectorAll(".osk-chan")].map((e) => e.style.color).join(" "))) ===
    "rgb(255, 192, 192) rgb(170, 170, 255) rgb(255, 127, 0)",
  "each button has its chat's colour",
);
await type("/p need a");
await tapAt(".osk-hist"); // between chips: nothing
s = await state();
check(
  s.chan === "Party" && s.current === "Party" && s.picks > 0 && s.apart,
  "Party on and marked, the picks stand to the right of the chats",
  JSON.stringify(s),
);
if (shots) await page.screenshot({ path: path.join(shots, "chans.png") });
const before = s;
check(await chat("/2"), "tap Trade");
s = await state();
check(
  s.chan === "Trade" && s.current === "Trade" && s.color === "rgb(255, 192, 192)" && s.text === before.text,
  "the same line is a Trade line now, the cursor has not moved",
  JSON.stringify(s),
);
check(s.picks === before.picks && s.keyTop === keyTop, "the picks stay, the keys do not jump", JSON.stringify(s));
if (shots) await page.screenshot({ path: path.join(shots, "chans-trade.png") });
await chat("/p");
s = await state();
check(s.chan === "Party", "and back to Party with one tap", s.chan);
await chat("/2");
let clip = await send();
check(clip === "/2 need a", "it goes out to /2", clip);
s = await state();
check(s.chan === "Trade" && s.row === "Trade,Party,Raid", "the next line stays in Trade, the buttons keep their places", JSON.stringify(s));

await type("/g gz");
clip = await send();
s = await state();
check(
  clip === "/g gz" && /Guild/.test(s.row) && /Trade/.test(s.row) && s.row.split(",").length === 3,
  "a new chat takes one place, the one just used stays",
  JSON.stringify(s),
);

// ✕, then a chat: the ✕ is off again
await type("ok");
await page.evaluate(() => {});
const pill = await page.evaluate(() => {
  const r = document.querySelector(".osk-echo.compose").getBoundingClientRect();
  return { x: r.left + 30, y: r.top + r.height / 2 };
});
await page.touchscreen.tap(pill.x, pill.y);
await sleep(150);
s = await state();
check(s.chan === null && s.current === null, "after the ✕ no chat is marked", JSON.stringify(s));
await chat("/2");
s = await state();
check(s.chan === "Trade" && s.text === "ok|", "a chat button brings the channel back", JSON.stringify(s));
await tapAt(".osk-direct");
s = await state();
check(s.row === null, "Direct hides the chats", JSON.stringify(s));
await tapAt(".osk-direct");
await tapAt('[data-key="Escape"]');

// 255 bytes with the prefix: "/2 " + 252; "/raid " would be three more
await page.evaluate(async () => {
  window.__deckSwipeWow.recent[0].ch = { id: "raid", slash: "/raid", label: "Raid", color: "#ff7f00" };
  window.__deckSwipeWow.sticky = { id: "channel", slash: "/2", label: "Trade", color: "#ffc0c0" };
  for (let i = 0; i < 252; i++) window.__sim.vkm.HandleVirtualKeyDown("x", false);
  await new Promise((r) => setTimeout(r, 200));
});
await chat("/raid");
s = await state();
check(
  s.chan === "Trade" && s.text.length === 253,
  "a chat whose prefix does not fit any more is refused, no text is lost",
  JSON.stringify([s.chan, s.text.length]),
);
await tapAt('[data-key="Escape"]');

await page.evaluate(() => (window.SteamUIStore.MainRunningApp = { appid: 5, display_name: "Factorio" }));
await type("a");
s = await state();
check(s.row === null && s.pickLeft < 10 * (s.pickRight / 800), "another game: no chats, the picks take the whole row", JSON.stringify(s));

const errs = errors.filter((e, i) => i >= e0 && !/404|Failed to load|Transport|passive event listener|cancel a touchend/.test(e));
check(errs.length === 0, "no page errors", errs.join("\n"));
console.log(failures ? `\n${failures} FAILED` : "\nall passed");
await browser.close();
process.exit(failures ? 1 : 0);
