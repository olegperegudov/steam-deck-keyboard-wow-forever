// deck-swipe: the compose field. Text waits in a full-width field above the keys and reaches the game only on Enter;
// a touch on the field moves the cursor, Backspace and letters edit at the cursor, Esc drops the draft, and Steam's
// own text boxes keep getting keys directly.
// Run: CHROME=/path/to/chrome node compose-test.mjs   (SHOTS=dir saves a picture of the field)
import fs from "node:fs";
import path from "node:path";
import { openSim, inject, settle } from "./run.mjs";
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
await setSetting("pasteSend", false);

const keyAt = (key) =>
  page.evaluate((key) => {
    const el = [...document.querySelectorAll("[data-key]")].find(
      (e) => e.getAttribute("data-key") === key && e.getBoundingClientRect().width > 0,
    );
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, key);

async function tap(key) {
  const at = await keyAt(key);
  if (!at) throw new Error(`no key ${key}`);
  await page.touchscreen.tap(at.x, at.y);
  await settle(page);
  await sleep(30);
}

async function type(s) {
  for (const ch of s) await tap(ch === " " ? " " : ch);
}

const field = () =>
  page.evaluate(() => {
    const el = document.querySelector(".osk-echo.compose");
    if (!el || el.hidden) return null;
    const row = el.parentElement.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const chip = document.querySelector('[data-key^="OSKSug_"]');
    return {
      text: el.children[0].textContent + el.children[2].textContent,
      caret: Array.from(el.children[0].textContent).length,
      width: (r.width + document.querySelector(".osk-direct").getBoundingClientRect().width) / row.width,
      chips: chip ? getComputedStyle(chip).visibility : "none",
    };
  });

const sent = () => page.evaluate(() => window.__keyLog.filter((x) => x[1] === "text").map((x) => [x[0], x[2]]));
const clearLog = () => page.evaluate(() => (window.__keyLog.length = 0));

// x of the boundary after the n-th character of the field
const boundaryX = (n) =>
  page.evaluate((n) => {
    const el = document.querySelector(".osk-echo.compose");
    const nodes = [el.children[0].firstChild, el.children[2].firstChild].filter(Boolean);
    let left = n;
    for (const node of nodes) {
      if (left <= node.data.length && left > 0) {
        const r = document.createRange();
        r.setStart(node, left - 1);
        r.setEnd(node, left);
        const b = r.getBoundingClientRect();
        return { x: b.right, y: b.top + b.height / 2 };
      }
      left -= node.data.length;
    }
    return null;
  }, n);

await clearLog();
const f0 = await field();
check(!!f0, "compose field shows above the keys", JSON.stringify(f0));
check(f0 && f0.width > 0.95, "field and the Direct button span the whole row", `width ${f0?.width?.toFixed(3)} of the row`);
check(f0?.chips === "hidden", "suggestion chips are hidden", f0?.chips);

await type("hello world");
let f = await field();
check(f?.text === "hello world", "typed letters land in the field", JSON.stringify(f?.text));
check(f?.caret === 11, "cursor sits after the last letter", String(f?.caret));
check((await sent()).length === 0, "nothing reaches the game before Enter", JSON.stringify(await sent()));

if (shots) await page.screenshot({ path: path.join(shots, "compose-typed.png") });

// touch after "hello" -> cursor there; Backspace deletes the "o", "p" goes in its place
const at = await boundaryX(5);
await page.touchscreen.tap(at.x, at.y);
await settle(page);
f = await field();
check(f?.caret === 5, "touching the field moves the cursor to the touch", `caret ${f?.caret}`);
await tap("Backspace");
f = await field();
check(f?.text === "hell world" && f?.caret === 4, "Backspace deletes before the cursor", JSON.stringify(f));
await tap("p");
f = await field();
check(f?.text === "hellp world" && f?.caret === 5, "a letter goes in at the cursor", JSON.stringify(f));
check((await sent()).length === 0, "editing sends nothing to the game", JSON.stringify(await sent()));

// drag on the field moves the cursor along
const a2 = await boundaryX(2);
const a8 = await boundaryX(8);
await page.evaluate(
  async (a, b) => {
    const target = document.querySelector(".osk-echo.compose");
    const send = (type, p) => {
      const t = new Touch({ identifier: 7, target, clientX: p.x, clientY: p.y });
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
    send("touchstart", a);
    for (let i = 1; i <= 6; i++) {
      send("touchmove", { x: a.x + ((b.x - a.x) * i) / 6, y: a.y });
      await new Promise((r) => setTimeout(r, 10));
    }
    send("touchend", b);
  },
  a2,
  a8,
);
await settle(page);
f = await field();
check(f?.caret === 8, "dragging on the field drags the cursor", `caret ${f?.caret}`);

// Enter sends the whole field, then Enter, at the usual pacing
await clearLog();
await tap("Enter");
await sleep(600);
const out = await sent();
const text = textOut(out.map(([t, v]) => [t, "text", v]));
check(text === "hellp world\n", "Enter sends the field to the game, then Enter", JSON.stringify(text));
const gaps = out.slice(1).map(([t], i) => t - out[i][0]);
check(
  gaps.every((g) => g >= 11),
  "characters go out one at a time, at least 12 ms apart",
  `min gap ${Math.min(...gaps).toFixed(1)} ms`,
);
check(
  out.every(([, v]) => Array.from(v).length === 1),
  "one character per SendText",
);
f = await field();
check(f?.text === "", "the field is empty after sending", JSON.stringify(f?.text));

// Send by paste: the field goes to the clipboard, the game gets Ctrl+V then Enter, no letter-by-letter typing
await setSetting("pasteSend", true);
await page.evaluate(() => {
  window.__clip = null;
  navigator.clipboard.writeText = async (t) => void (window.__clip = t);
});
await type("hi");
await clearLog();
await tap("Enter");
await sleep(300);
const pasted = await page.evaluate(() => ({ clip: window.__clip, log: window.__keyLog.slice() }));
const keys = pasted.log.filter((x) => x[1] !== "text").map((x) => `${x[1]}:${x[2]}`);
check(pasted.clip === "hi", "Enter puts the field on the clipboard", JSON.stringify(pasted.clip));
check(
  JSON.stringify(keys) === JSON.stringify(["down:103", "down:25", "up:25", "up:103"]) &&
    JSON.stringify(pasted.log.filter((x) => x[1] === "text").map((x) => x[2])) === JSON.stringify(["\u0001"]),
  "then Ctrl+V and Enter reach the game, no letters are typed",
  JSON.stringify(pasted.log),
);
f = await field();
check(f?.text === "", "the field is empty after pasting", JSON.stringify(f?.text));

// nested desktop (KDE inside game mode) has its own clipboard: paste would put nothing there, so the field is typed
await page.evaluate(() => {
  window.__clip = null;
  window.SteamUIStore = { ...(window.SteamUIStore || {}), MainRunningApp: { appid: 77, display_name: "My desktop" } };
  window.appDetailsStore = { GetAppDetails: (id) => (id === 77 ? { strShortcutExe: '"steamos-nested-desktop"' } : null) };
});
await type("yt");
await clearLog();
await tap("Enter");
await sleep(400);
const nested = await page.evaluate(() => ({ clip: window.__clip, log: window.__keyLog.slice() }));
check(
  nested.clip === null && textOut(nested.log) === "yt\n",
  "nested desktop: the field is typed, the clipboard is left alone",
  JSON.stringify(nested),
);
// with the backend the line goes onto the nested desktop's own clipboard, then Ctrl+V: typing Russian there printed
// "1111 111", because gamescope remaps the key 1 for a letter missing from the US layout (28.11.2026)
await page.evaluate(() => {
  window.__nested = [];
  window.__deckSwipeHost = { nestedClipboard: async (t, id) => (window.__nested.push([t, id]), true) };
});
await type("hey");
await clearLog();
await tap("Enter");
await sleep(400);
const nestedPaste = await page.evaluate(() => ({ nested: window.__nested, clip: window.__clip, log: window.__keyLog.slice() }));
check(
  JSON.stringify(nestedPaste.nested) === JSON.stringify([["hey", 77]]) && nestedPaste.clip === null,
  "nested desktop: the line goes to its own clipboard, Steam's is left alone",
  JSON.stringify(nestedPaste.nested),
);
check(
  JSON.stringify(nestedPaste.log.filter((x) => x[1] !== "text").map((x) => `${x[1]}:${x[2]}`)) ===
    JSON.stringify(["down:103", "down:25", "up:25", "up:103"]) &&
    JSON.stringify(nestedPaste.log.filter((x) => x[1] === "text").map((x) => x[2])) === JSON.stringify(["\u0001"]),
  "nested desktop: then Ctrl+V and Enter, no letters are typed",
  JSON.stringify(nestedPaste.log),
);
await page.evaluate(() => {
  window.__deckSwipeHost = { nestedClipboard: async () => false };
});
await type("yt");
await clearLog();
await tap("Enter");
await sleep(400);
const nestedFail = await page.evaluate(() => window.__keyLog.slice());
check(textOut(nestedFail) === "yt\n", "nested desktop: clipboard refused, the field is typed", JSON.stringify(nestedFail));
await page.evaluate(() => {
  delete window.__deckSwipeHost;
});
await page.evaluate(() => {
  window.SteamUIStore.MainRunningApp = { appid: 5, display_name: "Game" };
});

// clipboard refused: the field is typed as before
await page.evaluate(() => {
  navigator.clipboard.writeText = async () => {
    throw new Error("denied");
  };
  document.execCommand = () => false;
});
await type("ok");
await clearLog();
await tap("Enter");
await sleep(400);
check(textOut(await page.evaluate(() => window.__keyLog.slice())) === "ok\n", "without a clipboard the field is typed letter by letter");
await setSetting("pasteSend", false);

// empty field: Enter, Backspace go straight to the game (open / edit the game's own chat line)
await clearLog();
await tap("Enter");
await tap("Backspace");
check(
  JSON.stringify((await sent()).map((x) => x[1])) === JSON.stringify(["\u0001", "\u0002"]),
  "with an empty field Enter and Backspace reach the game",
  JSON.stringify(await sent()),
);

// Esc drops the draft and sends nothing
await clearLog();
await type("oops");
await tap("Escape");
f = await field();
const esc = await page.evaluate(() => window.__keyLog.slice());
check(f?.text === "" && esc.length === 0, "Esc drops the draft, nothing reaches the game", JSON.stringify({ f, esc }));

// a Steam text box (onTextEntered) gets keys directly; the field hides
await clearLog();
const got = await page.evaluate(() => {
  const vkm = window.__sim.vkm;
  window.__boxText = "";
  vkm.m_ActiveElementProps = { onTextEntered: (k) => (window.__boxText += k) };
  return true;
});
await tap("a");
await tap("b");
const box = await page.evaluate(() => window.__boxText);
f = await field();
check(got && box === "ab" && !f, "Steam's own text boxes get keys directly and the field hides", JSON.stringify({ box, f }));
await page.evaluate(() => (window.__sim.vkm.m_ActiveElementProps = null));

// setting off: keys go to the game at once, the field is gone
await setSetting("compose", false);
await settle(page);
await clearLog();
await type("hi");
await sleep(200);
check(
  textOut(await page.evaluate(() => window.__keyLog.slice())) === "hi" && !(await field()),
  "with the setting off keys go straight to the game",
);

const errs = errors.filter((e, i) => i >= e0 && !/404|Failed to load|Transport|passive event listener|cancel a touchend/.test(e));
check(errs.length === 0, "no page errors", errs.join("\n"));
for (const r of results) console.log(r);
console.log(failures ? `\n${failures} FAILED` : "\nall passed");
await browser.close();
process.exit(failures ? 1 : 0);
