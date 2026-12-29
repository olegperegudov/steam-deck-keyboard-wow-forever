// deck-swipe: under the field, on the left all chats and the last three people, the one used last first; on the right the
// word picks; each list scrolls on its own (27.12.2026). A tap moves the line in the field to that chat or person.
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
  window.__people = [];
  window.__deckSwipeHost = {
    waitClipboard: async () => true,
    saveHistory: async (p) => !!(window.__saved = JSON.parse(JSON.stringify(p))),
    loadPeople: async () => window.__people,
  };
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
    if (el?.matches(".osk-chan")) el.scrollIntoView({ inline: "center", block: "nearest" });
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
    const picks = document.querySelector(".osk-picks");
    const [c, p] = [row.getBoundingClientRect(), picks.getBoundingClientRect()];
    return {
      text: `${el.children[0].textContent}|${el.children[2].textContent}`,
      chan: el.dataset.chan ?? null,
      color: el.style.color,
      row: row.hidden ? null : [...row.children].map((x) => x.textContent).join(","),
      people: [...row.querySelectorAll(".person")].map((x) => x.textContent).join(","),
      peopleColor: row.querySelector(".person")?.style.color ?? null,
      scroll: row.scrollLeft,
      pickScroll: picks.scrollLeft,
      more: [row.classList.contains("more-l"), row.classList.contains("more-r")].join(),
      current: row.querySelector(".osk-chan.current")?.textContent ?? null,
      picks: document.querySelectorAll(".osk-pick").length,
      apart: row.hidden || (c.right < p.left && Math.abs(c.top - p.top) < 2 && Math.abs(c.bottom - p.bottom) < 2),
      pickLeft: p.left,
      keyTop: document.querySelector('[data-key="q"]').getBoundingClientRect().top,
    };
  });
const drag = (sel, dx) =>
  page.evaluate(
    (sel, dx) => {
      const el = document.querySelector(sel);
      const r = el.getBoundingClientRect();
      const at = (x) => new Touch({ identifier: 5, target: el, clientX: x, clientY: r.top + 9 });
      const fire = (type, x) =>
        el.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            touches: type === "touchend" ? [] : [at(x)],
            targetTouches: [],
            changedTouches: [at(x)],
          }),
        );
      fire("touchstart", r.left + 9);
      for (let k = 1; k <= 5; k++) fire("touchmove", r.left + 9 + (dx * k) / 5);
      fire("touchend", r.left + 9 + dx);
    },
    sel,
    dx,
  );

let s = await state();
check(
  s.row === "Trade,Party,Say,Raid,Guild,General,Yell,Battleground,Officer,Raid warning",
  "every chat is there, the last ones of the history first, /2 is Trade",
  JSON.stringify(s),
);
check(
  s.scroll === 0 && s.more === "false,true",
  "the list starts at its beginning and its right edge shows there is more",
  JSON.stringify(s),
);
const keyTop = s.keyTop;
check(
  (await page.evaluate(() => document.querySelector(".osk-hist-chip i").textContent)) === "Trade",
  "an old line marked 2 reads Trade in the history too",
);
check(
  (await page.evaluate(() =>
    [...document.querySelectorAll(".osk-chan")]
      .slice(0, 4)
      .map((e) => e.style.color)
      .join(" "),
  )) === "rgb(255, 192, 192) rgb(170, 170, 255) rgb(255, 255, 255) rgb(255, 127, 0)",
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
  s.chan === "Trade" && s.current === "Trade" && s.color === "rgb(255, 192, 192)" && s.text === before.text && s.row === before.row,
  "the same line is a Trade line now, the cursor and the buttons have not moved",
  JSON.stringify(s),
);
check(s.picks === before.picks && s.keyTop === keyTop, "the picks stay, the keys do not jump", JSON.stringify(s));
if (shots) await page.screenshot({ path: path.join(shots, "chans-trade.png") });
await chat("/p");
s = await state();
check(s.chan === "Party", "and back to Party with one tap", s.chan);
await chat("/y");
s = await state();
check(
  s.chan === "Yell" && s.row === before.row && s.scroll > 20,
  "a chat from the far end: the list stays where the finger left it",
  JSON.stringify(s),
);
await chat("/2");
let clip = await send();
check(clip === "/2 need a", "it goes out to /2", clip);
s = await state();
check(s.chan === "Trade" && s.row.startsWith("Trade,Party,Say"), "the next line stays in Trade", JSON.stringify(s));

await type("/g gz");
clip = await send();
s = await state();
check(
  clip === "/g gz" && s.row === "Guild,Trade,Party,Say,Raid,General,Yell,Battleground,Officer,Raid warning" && s.scroll === 0,
  "the chat a line went to is first now, none is lost",
  JSON.stringify(s),
);

// ── people: the last three whispered to, among the chats by the time of use (27.12.2026, player report) ──
check(s.people === "", "nobody whispered to yet: no people", JSON.stringify(s));
await type("/w mira dell hi");
s = await state();
check(s.chan === "→ mira dell" && s.text === "hi|", "/w mira dell leaves the field, her name is on the label", JSON.stringify(s));
await send();
await type("/w bob stone yo");
await send();
s = await state();
check(
  s.row.startsWith("bob stone,mira dell,Guild,Trade,Party") && s.row.split(",").length === 12,
  "both stand first, the last one before the other",
  s.row,
);
check(s.peopleColor === "rgb(255, 128, 255)", "their names are pink like a whisper", s.peopleColor);
await chat("/2");
await type("got a minute");
check(await tapAt('.osk-chans [data-slash="/w mira dell"]'), "the text is typed, tap mira dell");
s = await state();
check(
  s.chan === "→ mira dell" && s.current === "mira dell" && s.color === "rgb(255, 128, 255)" && s.text === "got a minute|",
  "the line is for mira dell now: her name on the label, no /w in the text",
  JSON.stringify(s),
);
if (shots) await page.screenshot({ path: path.join(shots, "chans-people.png") });
clip = await send();
check(clip === "/w mira dell got a minute", "Enter sends it to mira dell", clip);
s = await state();
check(s.row.startsWith("mira dell,bob stone,Guild"), "and she goes first", s.row);
await chat("/2");
await type("wts");
await send();
s = await state();
check(s.row.startsWith("Trade,mira dell,bob stone,Guild"), "a chat used after a person stands before them", s.row);
await type("/w verylongname personson x");
await send();
await type("/w tamsin reed yo");
await send();
await type("/w mira dell again");
await send();
s = await state();
check(s.people === "mira dell,tamsin reed,verylongname personson", "three people at most, the oldest leaves, one name once", s.people);
await type("lo");
s = await state();
check(s.picks > 3 && s.picks <= 8, "up to eight words", String(s.picks));
if (shots) await page.screenshot({ path: path.join(shots, "chans-long.png") });
const was = s;
await drag(".osk-chan", -120);
s = await state();
check(
  s.scroll > 80 && s.pickScroll === 0 && s.chan === was.chan && s.more === "true,true",
  "a drag on the left scrolls the chats only and picks nobody",
  JSON.stringify(s),
);
if (shots) await page.screenshot({ path: path.join(shots, "chans-dragged.png") });
const left = s.scroll;
await page.evaluate(() => (document.querySelector(".osk-picks").style.maxWidth = "200px"));
await drag(".osk-pick", -90);
s = await state();
check(s.pickScroll > 50 && s.scroll === left && s.text === was.text, "a drag on the right scrolls the words only", JSON.stringify(s));
await page.evaluate(() => (document.querySelector(".osk-picks").style.maxWidth = ""));
await tapAt('[data-key="Escape"]');
await chat("/2");

// ── people from the game's chat log, and the ✕ on a person (29.12.2026, player report) ──
const peopleLog = async (list) => {
  await page.evaluate((list) => {
    window.__people = list.map(([name, ago]) => ({ name, at: Date.now() - ago }));
  }, list);
  await sleep(4200); // asked for again no sooner than this
  await type("a");
  await tapAt('[data-key="Backspace"]');
  await sleep(200);
  return state();
};
const cross = async (slash) => {
  const at = await page.evaluate((slash) => {
    const el = [...document.querySelectorAll(".osk-chan")].find((e) => e.dataset.slash === slash);
    el?.scrollIntoView({ inline: "center", block: "nearest" });
    const r = el?.getBoundingClientRect();
    return r && { x: r.right - 14, y: r.top + r.height / 2 };
  }, slash);
  if (!at) return;
  await page.touchscreen.tap(at.x, at.y);
  await sleep(200);
};
s = await peopleLog([["Corin Ashdown", -500]]);
check(
  s.people === "Corin Ashdown,mira dell,tamsin reed",
  "someone answered by a click on the name comes from the chat log, first",
  s.people,
);
if (shots) await page.screenshot({ path: path.join(shots, "chans-log.png") });
await type("so");
await chat("/w Corin Ashdown");
s = await state();
check(s.chan === "→ Corin Ashdown" && s.text === "so|", "a tap on the name writes to that person", JSON.stringify(s));
clip = await send();
check(clip === "/w Corin Ashdown so", "both parts of the name go out", clip);
await chat("/2");
await type("wts");
await cross("/w mira dell");
s = await state();
check(
  !s.people.includes("mira dell") && s.people.includes("Corin Ashdown") && s.chan === "Trade" && s.text === "wts|",
  "the ✕ on a person takes them off the list, the line and its chat stay",
  JSON.stringify(s),
);
await cross("/w Corin Ashdown");
s = await peopleLog([
  ["Corin Ashdown", 60000],
  ["mira dell", 60000],
]);
check(!/Corin|mira/.test(s.people), "an older line in the log does not bring them back", s.people);
await sleep(1200);
const saved = await page.evaluate(() => window.__saved);
check(Object.keys(saved?.gone ?? {}).length === 2, "who was taken off is saved, for after a restart", JSON.stringify(saved?.gone));
s = await peopleLog([["mira dell", -500]]);
check(s.people.startsWith("mira dell"), "a new whisper does", s.people);
await tapAt('[data-key="Escape"]');
await chat("/2");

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
check(s.row === null, "Direct hides the chats and the people", JSON.stringify(s));
await tapAt(".osk-direct");
await tapAt('[data-key="Escape"]');

// 255 bytes with the prefix: "/2 " + 252; "/raid " would be three more
await page.evaluate(async () => {
  window.__deckSwipeWow.row.find((x) => x.ch.id === "raid").ch = { id: "raid", slash: "/raid", label: "Raid", color: "#ff7f00" };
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
check(s.row === null && s.pickLeft < 10, "another game: no chats, the picks take the whole row", JSON.stringify(s));

const errs = errors.filter((e, i) => i >= e0 && !/404|Failed to load|Transport|passive event listener|cancel a touchend/.test(e));
check(errs.length === 0, "no page errors", errs.join("\n"));
console.log(failures ? `\n${failures} FAILED` : "\nall passed");
await browser.close();
process.exit(failures ? 1 : 0);
