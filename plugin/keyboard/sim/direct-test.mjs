// deck-swipe: the Direct button (27.12.2026). A player changed 15 to 5 in an auction's quantity box: the keyboard held the 5 in
// its field and Enter sent it as a chat line ("/2 5") while the auction kept 15. With Direct on each key reaches the box
// that has focus at once; nothing is pasted, no chat line opens; closing the keyboard turns it off.
// Run: CHROME=/path/to/chrome node direct-test.mjs   (SHOTS=dir saves pictures)
import fs from "node:fs";
import path from "node:path";
import { openSim, inject, settle } from "./run.mjs";
import { readRuntime as read } from "../runtime.mjs";
import { pageHelpers, sleep, textOut } from "./helpers.mjs";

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
console.log(`inject: ${await inject(page, read("patch.js"), { compose: true })}`);
const { setSetting } = pageHelpers(page);
await setSetting("pasteSend", true);
await page.evaluate(() => {
  window.__clip = null;
  navigator.clipboard.writeText = async (t) => void (window.__clip = t);
  window.__deckSwipeHost = { waitClipboard: async () => true, saveHistory: async () => true };
  window.__deckSwipeHistoryData = {
    wow: [{ text: "old line", chan: { id: "party", slash: "/p", label: "Party", color: "#aaaaff" } }],
    other: [],
  };
  window.SteamUIStore = { ...(window.SteamUIStore || {}), MainRunningApp: { appid: 7, display_name: "World of Warcraft" } };
});
await settle(page);
// an update replaces the running keyboard; v52 left its field in the row, the full width of it
await page.evaluate(() => {
  window.__oskTrackpadFix.stop();
  const row = document.querySelector('[data-key^="OSKSug_"]').parentElement;
  row.append(Object.assign(document.createElement("div"), { className: "osk-echo row compose", id: "left-over" }));
});
await inject(page, read("patch.js"), { compose: true });
await sleep(200);

// real taps on the board, so the whole path of a key is under test
async function tapAt(sel) {
  const at = await page.evaluate((sel) => {
    const el = [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().width > 0);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, sel);
  if (!at) return false;
  await page.touchscreen.tap(at.x, at.y);
  await settle(page);
  await sleep(120);
  return true;
}
const tap = (key) => tapAt(`[data-key="${key}"]`);
const direct = () => tapAt(".osk-direct");
const shot = async (name) => shots && (await page.screenshot({ path: path.join(shots, `${name}.png`) }));
const take = () => page.evaluate(() => ({ log: window.__keyLog.splice(0), clip: window.__clip }));
const state = () =>
  page.evaluate(() => {
    const el = document.querySelector(".osk-echo.compose");
    const btn = document.querySelector(".osk-direct");
    if (!el || el.hidden || !btn) return null;
    const [f, b] = [el.getBoundingClientRect(), btn.getBoundingClientRect()];
    const key = document.querySelector('[data-key="q"]').getBoundingClientRect();
    return {
      text: el.children[0].textContent + el.children[2].textContent,
      hint: el.children[3].textContent,
      caret: el.children[1].getBoundingClientRect().height > 0,
      chan: el.dataset.chan ?? null,
      on: btn.classList.contains("on"),
      apart: f.right <= b.left && Math.abs(f.top - b.top) < 3 && Math.abs(f.bottom - b.bottom) < 3,
      keyTop: key.top,
    };
  });

await tap("a");
let s = await state();
check(s?.text === "a" && s.chan === "Say" && !s.on, "Direct is off at first: a key waits in the field", JSON.stringify(s));
check(s?.apart, "the button stands beside the field, same height, not over it", JSON.stringify(s));
check(
  await page.evaluate(() => document.querySelectorAll(".osk-echo.compose").length === 1 && !document.getElementById("left-over")),
  "the field a replaced version left behind is gone",
);
await shot("direct-off");
const keyTop = s?.keyTop;
await take();

check(await direct(), "there is a Direct button");
s = await state();
check(
  s?.on && s.text === "" && s.chan === null && /straight into the game/.test(s.hint) && /draft is kept/.test(s.hint),
  "on: the field says so and hides the channel and the draft",
  JSON.stringify(s),
);
check(s?.keyTop === keyTop, "the keys do not jump");
await tap("Backspace");
await tap("Backspace");
await tap("5");
let out = await take();
// Steam sends Backspace as the character \u0002
check(
  out.log.map((x) => x[2]).join("") === "\u0002\u00025",
  "15 -> 5: two Backspaces and the 5 reach the game at once",
  JSON.stringify(out.log),
);
check(!textOut(out.log).includes("\n") && out.clip === null, "no Enter, nothing pasted", JSON.stringify(out));
s = await state();
check(s?.text === "5" && s.hint === "" && s.caret, "the field shows what was typed into the game, with a cursor", JSON.stringify(s));
check(s?.keyTop === keyTop, "and the keys still do not jump");
await shot("direct-on");
for (const k of ["l", "i", "n", " ", "c"]) await tap(k);
await tap("Backspace");
s = await state();
check(s?.text === "5lin ", "letters, a space and Backspace are followed", JSON.stringify(s));
// a pause is long for the word tracker (30 s), but the player still wants to see the line
await page.evaluate(() => {
  const now = performance.now.bind(performance);
  performance.now = () => now() + 60000;
});
await tap("x");
s = await state();
check(s?.text === "5lin x", "a minute later the text is still there", JSON.stringify(s));
await tap("ArrowLeft");
await tap("z");
s = await state();
check(s?.text === "…z", "after an arrow the place is unknown: it starts over with …", JSON.stringify(s));
await take();

await tap("Enter");
out = await take();
s = await state();
check(s?.text === "" && /straight into the game/.test(s.hint), "Enter empties it", JSON.stringify(s));
check(
  textOut(out.log) === "\n" && out.clip === null && !out.log.some((x) => x[2] === 68),
  "Enter is a plain Enter: no chat line, no paste",
  JSON.stringify(out),
);

for (const k of "/run looking for a very long line in the search box of the bags to see how it wraps and where the cursor stays")
  await tap(k);
s = await state();
check(
  s?.text.endsWith("cursor stays") && s.chan === null && s.keyTop === keyTop,
  "a long line, even a command: all of it, no label",
  JSON.stringify(s),
);
await shot("direct-long");
await tap("Enter");
await take();

await setSetting("privateMode", true);
await tap("p");
s = await state();
check(
  textOut((await take()).log) === "p" && s?.text === "" && /Private mode/.test(s.hint),
  "Private mode: typed, not shown",
  JSON.stringify(s),
);
await setSetting("privateMode", false);
await tap("q");
s = await state();
check(s?.text === "…q", "Private mode off: shown again, … stands for the private part", JSON.stringify(s));

await direct();
s = await state();
check(!s?.on && s?.text === "a" && s.chan === "Say", "off again: the draft and its channel are back", JSON.stringify(s));

await direct();
s = await state();
check(s?.on && s.text === "", "on again: nothing left from the last time", JSON.stringify(s));
await tapAt(".osk-hist-chip");
s = await state();
check(
  !s?.on && s?.text === "old line" && s.chan === "Party",
  "a line picked from the history goes to the field and turns Direct off",
  JSON.stringify(s),
);

await direct();
await page.evaluate(() => window.__sim.vkm.SetVirtualKeyboardHidden());
await sleep(300);
await page.evaluate(() => window.__sim.vkm.SetVirtualKeyboardVisible());
await sleep(400);
s = await state();
check(s && !s.on && s.text === "old line", "closing the keyboard turns Direct off, the draft stays", JSON.stringify(s));
await take();
await tap("Enter");
await sleep(500);
out = await take();
check(out.clip === "/p old line" && out.log.some((x) => x[2] === 68), "and chat sends as before: chat line, paste", JSON.stringify(out));

await direct();
await setSetting("compose", false);
await settle(page);
await sleep(100);
check(
  await page.evaluate(() => document.querySelector(".osk-direct")?.hidden === true),
  "with the field switched off in the settings the button is gone too",
);

const errs = errors.filter((e, i) => i >= e0 && !/404|Failed to load|Transport|passive event listener|cancel a touchend/.test(e));
check(errs.length === 0, "no page errors", errs.join("\n"));
console.log(failures ? `\n${failures} FAILED` : "\nall passed");
await browser.close();
process.exit(failures ? 1 : 0);
