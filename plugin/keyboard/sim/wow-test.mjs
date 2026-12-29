// deck-swipe: World of Warcraft chat in the compose field (19.11.2026). "/p " and friends at the start become the
// channel (chip + colour) and leave the field; the line goes out with the prefix; F11 opens the game's chat line before
// the paste; the paste waits until the game's clipboard holds the line, and is typed when it never does (the bug:
// an old clipboard went out instead of the new line); nothing past 255 bytes goes in; the field wraps to three lines.
// Run: CHROME=/path/to/chrome node wow-test.mjs   (SHOTS=dir saves pictures of the field)
import fs from "node:fs";
import path from "node:path";
import { openSim, inject } from "./run.mjs";
import { readRuntime as read } from "../runtime.mjs";
import { pageHelpers, sleep, textOut } from "./helpers.mjs";

const shots = process.env.SHOTS;
if (shots) fs.mkdirSync(shots, { recursive: true });

const { browser, page, errors } = await openSim({ backdrop: true });
const results = [];
let failures = 0;
const check = (ok, what, detail = "") => {
  results.push(`${ok ? "PASS" : "FAIL"} ${what}${detail ? `\n      ${detail}` : ""}`);
  if (!ok) failures++;
};

await page.evaluate(() => window.localStorage.clear());
await page.evaluate(read("swipe/words.js") + "\n;\n" + read("swipe/engine.js"));
const e0 = errors.length;
results.push(`inject: ${await inject(page, read("patch.js"), { compose: true })}`);
const { setSetting } = pageHelpers(page);
await setSetting("pasteSend", true);
await setSetting("autocorrect", false);

const WOW_ID = 3787762047;
await page.evaluate((id) => {
  window.__clip = null;
  navigator.clipboard.writeText = async (t) => void (window.__clip = t);
  window.__clipOk = true;
  window.__waits = [];
  window.__deckSwipeHost = {
    waitClipboard: async (t, appid) => (window.__waits.push([t, appid]), window.__clipOk),
    saveHistory: async (h) => ((window.__savedHist = JSON.parse(JSON.stringify(h))), true),
  };
  // what the backend kept from earlier sessions
  window.__deckSwipeHistoryData = {
    wow: [{ text: "old line", chan: { id: "party", slash: "/p", label: "Party", color: "#aaaaff" } }],
    other: [],
  };
  window.SteamUIStore = { ...(window.SteamUIStore || {}), MainRunningApp: { appid: id, display_name: "Battle.net-Setup.exe" } };
  window.appDetailsStore = { GetAppDetails: (a) => (a === id ? { strShortcutExe: '"/home/deck/.../Battle.net/Battle.net.exe"' } : null) };
}, WOW_ID);

// keys straight into the keyboard's key handler: the same path a tap or a swiped word takes, without the taps
const keys = (s) =>
  page.evaluate(async (s) => {
    for (const ch of s) window.__sim.vkm.HandleVirtualKeyDown(ch, false);
    await new Promise((r) => setTimeout(r, 50));
  }, s);
const enter = async () => {
  await page.evaluate(() => (window.__keyLog.length = 0));
  await page.evaluate(() => window.__sim.vkm.HandleVirtualKeyDown("Enter", false));
  await sleep(500);
  return page.evaluate(() => ({ clip: window.__clip, log: window.__keyLog.slice(), waits: window.__waits.splice(0) }));
};
const field = () =>
  page.evaluate(() => {
    const el = document.querySelector(".osk-echo.compose");
    if (!el || el.hidden) return null;
    const r = el.getBoundingClientRect();
    return {
      text: el.children[0].textContent + el.children[2].textContent,
      chan: el.dataset.chan ?? null,
      count: el.dataset.count ?? null,
      color: el.style.color,
      full: el.classList.contains("full"),
      height: r.height,
      lines: Math.round(el.scrollHeight / parseFloat(getComputedStyle(el).lineHeight)),
      scrolled: el.scrollTop,
      chip: getComputedStyle(el, "::before").content,
    };
  });
// Esc drops the draft; it is handled by the key itself, not the key handler, so it is tapped
const escape = () =>
  page.evaluate(async () => {
    const el = [...document.querySelectorAll('[data-key="Escape"]')].find((e) => e.getBoundingClientRect().width > 0);
    const r = el.getBoundingClientRect();
    const t = new Touch({ identifier: 9, target: el, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
    for (const type of ["touchstart", "touchend"])
      el.dispatchEvent(
        new TouchEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          touches: type === "touchend" ? [] : [t],
          targetTouches: type === "touchend" ? [] : [t],
          changedTouches: [t],
        }),
      );
    await new Promise((r) => setTimeout(r, 80));
  });
const chord = (log) =>
  log
    .filter((x) => x[1] !== "text")
    .map((x) => `${x[1]}:${x[2]}`)
    .join(" ");

// ── channel from the prefix ─────────────────────────────────────────
await keys("/p hi");
let f = await field();
check(f?.text === "hi", "'/p ' leaves the field", JSON.stringify(f?.text));
check(f?.chan === "Party" && /^"Party\s+✕"$/.test(f?.chip ?? ""), "the field says Party, with a ✕ on the pill", `${f?.chan} ${f?.chip}`);
check(f?.color === "rgb(170, 170, 255)", "party blue from the game's chat colours", f?.color);
check(f?.count === "5/255", "counter: bytes of the line that goes out, prefix included", f?.count);
if (shots) await page.screenshot({ path: path.join(shots, "wow-party.png") });

let out = await enter();
check(out.clip === "/p hi", "the clipboard gets the line with its prefix", JSON.stringify(out.clip));
check(
  out.waits.length === 1 && out.waits[0][0] === "/p hi" && out.waits[0][1] === WOW_ID,
  "the paste waits for the game's clipboard (WoW's app id)",
  JSON.stringify(out.waits),
);
check(
  chord(out.log) === "down:103 down:68 up:68 up:103 down:103 down:25 up:25 up:103" && textOut(out.log) === "\n",
  "Ctrl+F11 opens the chat line, then Ctrl+V, then Enter; no letters typed",
  JSON.stringify(out.log),
);

// ── sticky like the game; yell lasts one line ───────────────────────
await keys("ok");
f = await field();
check(f?.chan === "Party", "the next line stays in Party", f?.chan);
out = await enter();
check(out.clip === "/p ok", "and goes out to Party", out.clip);
await keys("/y lol");
f = await field();
check(f?.chan === "Yell" && f?.color === "rgb(255, 64, 64)", "/y: Yell, red", `${f?.chan} ${f?.color}`);
out = await enter();
check(out.clip === "/y lol", "yell goes out", out.clip);
await keys("x");
f = await field();
check(f?.chan === "Party", "after one yelled line it is back to Party", f?.chan);
await escape();

// ── whisper with a name, raid orange, a command as typed ────────────
await keys("/w Bob Stone hey");
f = await field();
check(
  f?.text === "hey" && f?.chan === "→ Bob Stone" && f?.color === "rgb(255, 128, 255)",
  "/w Bob Stone: whisper to Bob, pink",
  JSON.stringify(f),
);
out = await enter();
check(out.clip === "/w Bob Stone hey", "whisper goes out to Bob", out.clip);
await keys("/raid go");
f = await field();
check(f?.chan === "Raid" && f?.color === "rgb(255, 127, 0)", "/raid: orange", `${f?.chan} ${f?.color}`);
await enter();
await keys("/bg inc");
f = await field();
check(f?.chan === "Battleground" && f?.color === "rgb(255, 127, 0)", "/bg: battleground, orange", `${f?.chan} ${f?.color}`);
out = await enter();
check(out.clip === "/bg inc", "battleground line goes out with /bg", out.clip);
await keys("/reload");
f = await field();
check(f?.chan === "Command" && f?.color === "", "another slash command: no channel, plain colour", JSON.stringify(f));
out = await enter();
check(out.clip === "/reload", "a command goes out as typed", out.clip);

// ── the game's clipboard never got the line: nothing is pressed (a letter with the chat shut is a hotkey), the line
// waits in the field with its channel and the field says so ──
await page.evaluate(() => (window.__clipOk = false));
await keys("/s yo");
out = await enter();
f = await field();
const hint = await page.evaluate(() => document.querySelector(".osk-echo.compose .osk-cm-hint")?.textContent ?? "");
check(out.log.length === 0, "clipboard not confirmed in WoW: no key reaches the game", JSON.stringify(out.log));
check(f?.text === "yo" && f?.chan === "Say", "the line is back in the field, in its channel", JSON.stringify(f));
check(/did not reach the game/.test(hint), "the field says it did not reach the game", hint);
await page.evaluate(() => (window.__clipOk = true));
out = await enter();
check(
  out.clip === "/s yo" && chord(out.log).includes("down:25"),
  "Enter again sends it once the clipboard gets there",
  JSON.stringify(out),
);
await page.evaluate(() => (window.__clipOk = true));

// ── the draft waits: the keyboard put away (mid-fight) and brought back keeps it; the game's chat was never touched ──
await page.evaluate(() => (window.__keyLog.length = 0));
await keys("/p wait for me");
await page.evaluate(() => window.__sim.vkm.SetVirtualKeyboardHidden());
await sleep(300);
await page.evaluate(() => window.__sim.vkm.SetVirtualKeyboardVisible());
await sleep(400);
f = await field();
const untouched = await page.evaluate(() => window.__keyLog.length === 0);
check(
  f?.text === "wait for me" && f?.chan === "Party" && untouched,
  "closing the keyboard keeps the draft; nothing reached the game",
  JSON.stringify({ f, untouched }),
);
await escape();

// ── 255 bytes ───────────────────────────────────────────────────────
await keys("/s " + "я".repeat(130));
f = await field();
check(
  Array.from(f?.text ?? "").length === 126 && f?.count === "255/255",
  "Cyrillic: 126 letters fill the 255 bytes with '/s ', the rest stays out",
  `${Array.from(f?.text ?? "").length} ${f?.count}`,
);
check(f?.full === true, "the counter turns red at the limit", JSON.stringify(f?.full));
check(f?.lines >= 3 && f?.height >= 70, "the field wraps to three lines", `${f?.lines} lines, ${f?.height}px`);
if (shots) await page.screenshot({ path: path.join(shots, "wow-full.png") });
await escape();

// ── history strip: sent lines, newest first, a tap puts one back with its channel ──
const strip = () =>
  page.evaluate(() => {
    const el = document.querySelector(".osk-hist");
    if (!el || el.hidden) return null;
    const field = document.querySelector(".osk-echo.compose").getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return {
      chips: [...el.children].map((c) => [c.querySelector("i")?.textContent ?? "", c.querySelector("span").textContent]),
      above: r.bottom <= field.top + 1,
      scroll: el.scrollLeft,
    };
  });
const touchChip = (i, dx = 0) =>
  page.evaluate(
    async (i, dx) => {
      const el = document.querySelectorAll(".osk-hist-chip")[i];
      const r = el.getBoundingClientRect();
      const at = (x) => new Touch({ identifier: 11, target: el, clientX: x, clientY: r.top + r.height / 2 });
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
      const x0 = r.left + 20;
      fire("touchstart", x0);
      for (let k = 1; k <= 5 && dx; k++) fire("touchmove", x0 + (dx * k) / 5);
      fire("touchend", x0 + dx);
      await new Promise((r) => setTimeout(r, 100));
    },
    i,
    dx,
  );
let h = await strip();
check(h?.above === true, "the history strip sits above the field", JSON.stringify(h));
check(h?.chips[0]?.[1] === "yo" && h?.chips[0]?.[0] === "Say", "newest line first, with its channel", JSON.stringify(h?.chips.slice(0, 3)));
check(
  h?.chips.some(([c, t]) => c === "→ Bob Stone" && t === "hey") && h?.chips.some(([c, t]) => c === "Command" && t === "/reload"),
  "whispers and commands are in it too",
  JSON.stringify(h?.chips),
);
check(h?.chips.at(-1)?.[1] === "old line", "lines from earlier sessions come after this session's", JSON.stringify(h?.chips.at(-1)));
check(h?.chips.filter(([, t]) => t === "hi").length === 1, "one chip per line, however often it went out", JSON.stringify(h?.chips));
const bob = h.chips.findIndex(([c]) => c === "→ Bob Stone");
await touchChip(bob);
f = await field();
check(f?.text === "hey" && f?.chan === "→ Bob Stone", "a tap puts the line back in the field, in its channel", JSON.stringify(f));
out = await enter();
check(out.clip === "/w Bob Stone hey", "and it goes out again from there", out.clip);
h = await strip();
check(h?.chips[0]?.[1] === "hey", "a line sent again moves to the front", JSON.stringify(h?.chips.slice(0, 2)));
for (const w of [
  "looking for group for the deadmines run",
  "selling copper ore cheap, whisper me",
  "need a healer for scarlet monastery",
  "anyone has spare linen cloth to trade",
]) {
  await keys(w);
  await enter();
}
const over = await page.evaluate(() => {
  const el = document.querySelector(".osk-hist");
  return el.scrollWidth > el.clientWidth + 10;
});
check(over, "a longer history runs past the edge of the strip");
await touchChip(2, -160);
f = await field();
h = await strip();
check(f?.text === "" && h?.scroll > 0, "a drag scrolls the strip and picks nothing", JSON.stringify({ f: f?.text, scroll: h?.scroll }));
await sleep(1200);
const saved = await page.evaluate(() => window.__savedHist);
check(
  saved?.wow?.[0]?.text === "anyone has spare linen cloth to trade" &&
    saved.wow.length <= 20 &&
    saved.wow.some((x) => x.text === "old line"),
  "the list is handed to the backend to keep",
  JSON.stringify(saved?.wow?.slice(0, 2)),
);
await setSetting("privateMode", true);
await keys("secret");
await enter();
h = await strip();
check(!h?.chips.some(([, t]) => t === "secret"), "private mode records nothing", JSON.stringify(h?.chips.slice(0, 2)));
await setSetting("privateMode", false);
if (shots) await page.screenshot({ path: path.join(shots, "wow-history.png") });

// ── ✕ on the pill: the line goes into whatever box has focus as typed (auction house search), one line only ──
const tapPillX = () =>
  page.evaluate(async () => {
    const el = document.querySelector(".osk-echo.compose");
    // the pill's left part, away from the ✕: the whole pill is the button (27.11.2026)
    const r = el.getBoundingClientRect();
    const x = r.left + 20,
      y = r.top + r.height * 0.8;
    const t = new Touch({ identifier: 13, target: el, clientX: x, clientY: y });
    for (const type of ["touchstart", "touchend"])
      el.dispatchEvent(
        new TouchEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          touches: type === "touchend" ? [] : [t],
          targetTouches: type === "touchend" ? [] : [t],
          changedTouches: [t],
        }),
      );
    await new Promise((r) => setTimeout(r, 80));
  });
await keys("/p ");
await keys("copper ore");
await field();
if (shots) await page.screenshot({ path: path.join(shots, "wow-pill-x.png"), clip: { x: 0, y: 230, width: 1280, height: 230 } });
const pill = await page.evaluate(() => {
  const el = document.querySelector(".osk-echo.compose");
  return { h: parseFloat(getComputedStyle(el, "::before").height), line: parseFloat(getComputedStyle(el).lineHeight) };
});
check(pill.h >= pill.line * 2.5, "the pill is three lines high, a fat button", JSON.stringify(pill));
const caretBefore = await page.evaluate(() => document.querySelector(".osk-echo.compose").children[0].textContent.length);
await tapPillX();
f = await field();
check(
  f?.chan === null && f?.chip === "none" && f?.color === "" && f?.text === "copper ore",
  "✕: the pill is gone, the text stays",
  JSON.stringify(f),
);
check(f?.count === "10/255", "the counter counts the text alone", f?.count);
check(
  (await page.evaluate(() => document.querySelector(".osk-echo.compose").children[0].textContent.length)) === caretBefore,
  "the ✕ does not move the cursor",
);
out = await enter();
check(out.clip === "copper ore", "the line goes out as typed, no /p", JSON.stringify(out.clip));
check(
  chord(out.log) === "down:103 down:25 up:25 up:103" && textOut(out.log) === "\n",
  "no Ctrl+F11: just the paste and Enter, into the box that has focus",
  JSON.stringify(out.log),
);
await keys("x");
f = await field();
check(f?.chan === "Party", "after that one line the pill is back, in the channel it was", f?.chan);
await escape();
h = await strip();
check(
  h?.chips[0]?.[0] === "<direct>" && h?.chips[0]?.[1] === "copper ore",
  "history: the line is marked <direct>",
  JSON.stringify(h?.chips[0]),
);
await touchChip(0);
f = await field();
check(f?.text === "copper ore" && f?.chan === null, "picked from the history it goes as typed again", JSON.stringify(f));
await escape();
await keys("y");
f = await field();
check(f?.chan === "Party", "Esc brings the pill back", f?.chan);
await escape();
// the usual case: Party already on, ✕, an auction search, and the next line is Party again
await keys("silk cloth");
await tapPillX();
out = await enter();
await keys("z");
f = await field();
check(
  out.clip === "silk cloth" && f?.chan === "Party",
  "Party on, ✕, search sent as typed: the next line is Party again",
  JSON.stringify({ clip: out.clip, chan: f?.chan }),
);
await escape();
// a slash command ignores the ✕: it is for the chat line only (23.11.2026, player report: "/console ..." after a ✕ went out
// with no Ctrl+F11, the chat line stayed shut and every letter was a game hotkey while the pill said Command)
await keys("ab");
await tapPillX();
await page.evaluate(() => ["Backspace", "Backspace"].forEach((k) => window.__sim.vkm.HandleVirtualKeyDown(k, false)));
await keys("/console autopushspelltoactionbar 0");
out = await enter();
check(
  out.clip === "/console autopushspelltoactionbar 0" && chord(out.log) === "down:103 down:68 up:68 up:103 down:103 down:25 up:25 up:103",
  "✕ then a slash command: Ctrl+F11 opens the chat line before the paste",
  JSON.stringify({ clip: out.clip, log: out.log }),
);
h = await strip();
check(h?.chips[0]?.[0] === "Command", "history: the command is a Command, not <direct>", JSON.stringify(h?.chips[0]));

// ── another game: no channel, no Ctrl+F11
await page.evaluate(() => {
  window.SteamUIStore.MainRunningApp = { appid: 5, display_name: "Game" };
});
await keys("hi");
f = await field();
check(f?.chan === null && f?.count === null && f?.color === "", "another game: plain field", JSON.stringify(f));
out = await enter();
check(
  out.clip === "hi" && chord(out.log) === "down:103 down:25 up:25 up:103",
  "another game: no Ctrl+F11, paste as before",
  JSON.stringify(out.log),
);
check(out.waits.length === 1 && out.waits[0][1] === 5, "another game: the paste waits for its clipboard too", JSON.stringify(out.waits));
await keys("long words go on ".repeat(40));
f = await field();
check(
  f?.lines > 3 && f?.height < 90 && f?.scrolled > 0,
  "a long text stays three lines tall and scrolls to the cursor",
  `${f?.lines} lines, ${f?.height}px, scrollTop ${f?.scrolled}`,
);
await escape();
f = await field();
check(f?.text === "", "Esc drops the draft", JSON.stringify(f?.text));
await page.evaluate(() => (window.__clipOk = false));
await keys("hey");
out = await enter();
check(textOut(out.log) === "hey\n" && !chord(out.log), "another game, clipboard not confirmed: typed", JSON.stringify(out.log));

h = await strip();
check(
  h?.chips.map(([, t]) => t).join(",") === "hey,hi" && h.chips.every(([c]) => c === ""),
  "another game: its own list, no channel chips",
  JSON.stringify(h?.chips),
);

const errs = errors.filter((e, i) => i >= e0 && !/404|Failed to load|Transport|passive event listener|cancel a touchend/.test(e));
check(errs.length === 0, "no page errors", errs.join("\n"));
for (const r of results) console.log(r);
console.log(failures ? `\n${failures} FAILED` : "\nall passed");
await browser.close();
process.exit(failures ? 1 : 0);
