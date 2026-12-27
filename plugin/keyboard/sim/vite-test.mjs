// 17.12.2026: Steam (client 1797451042) moved its UI from webpack to Vite ES modules. window.webpackChunksteamui is
// gone; the keyboard's modules are seen only through Decky 4's module map (window.DFL.moduleScopes: each module's
// top-level variables). player report: "клавиатуру пока не вижу в игре исправленную" — status said layouts=0 keyboard=waiting.
// Here the old Steam UI is dressed as the new one: its layout module and input settings go into a DFL scope, webpack
// is taken away, and the keyboard must still be found and patched.
import puppeteer from "puppeteer-core";
import { openSim, inject, waitKeyboard } from "./run.mjs";
import { readRuntime as read } from "../runtime.mjs";
import { makeCheck } from "./helpers.mjs";

const PRELUDE = ["swipe/words.js", "swipe/lm.js", "swipe/engine.js", "modes.js"].map(read).join("\n;\n");
const PATCH = read("patch.js");
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
});
let failures = 0;
const results = [];
const check = makeCheck(
  (line) => results.push(line),
  () => failures++,
);

const sim = await openSim({ browser });
await sim.page.evaluate(PRELUDE);
const moved = await sim.page.evaluate(() => {
  let req;
  window.webpackChunksteamui.push([[`vite-${Math.random()}`], {}, (r) => (req = r)]);
  const scope = {};
  for (const id of Object.keys(req.m)) {
    const src = Function.prototype.toString.call(req.m[id]);
    if (!src.includes("#KeyboardLayout_QWERTY") || !src.includes("rgLayout")) continue;
    const mod = req(id);
    for (const k of Object.keys(mod)) if (typeof mod[k] === "function") scope[`v_${k}`] = mod[k];
  }
  for (const m of Object.values(req.c ?? {}))
    for (const k of Object.keys(m?.exports ?? {})) {
      let v;
      try {
        v = m.exports[k];
      } catch (e) {
        continue;
      }
      if (v && typeof v === "object" && "TrackpadTypingTriggerAsClick" in v) scope.sX = v;
    }
  // Vite Steam keeps no name -> class table; its CSS still marks each keyboard class with --key-* variables.
  // Rebuild those marker rules (copied in shape from Steam's chunk~51a72c6b13.css) on the sim's own class names.
  let cls = {};
  for (const id of Object.keys(req.m)) {
    const src = Function.prototype.toString.call(req.m[id]);
    if (src.includes('TouchpadPointerContainer:"') && src.includes('KeyboardKey:"'))
      for (const m of src.matchAll(/"?([\w-]+)"?:"([\w-]+)"/g)) cls[m[1]] ??= m[2];
    else if (src.includes('BackgroundGlass:"') && src.includes('DrawBackground:"'))
      for (const k of ["BackgroundGlass", "DrawBackground"]) cls[k] = src.match(new RegExp(`${k}:"([\\w-]+)"`))[1];
  }
  const c = (k) => "." + cls[k];
  const css = `${c("KeyboardKey")}{background-color:var(--key-background-color);color:var(--key-color)}
${c("Keyboard")}.DefaultTheme ${c("KeyboardKey")}{border-radius:6px}
${c("KeyboardKey")}${c("Focused")}{background-color:var(--key-focused-background-color)}
${c("KeyboardKey")} ${c("ShiftedLabel")}{color:var(--key-shift-label-color)}
${c("KeyboardKey")}${c("Focused")} ${c("ShiftedLabel")}{color:var(--key-focused-shift-label-color)}
${c("KeyboardKey")}${c("Touched")} ${c("ShiftedLabel")}{color:var(--key-focused-shift-label-color)}
${c("ToggleOn")}{background-color:var(--key-toggleon-background-color)}
${c("TouchpadPointerContainer")} ${c("TouchpadPointer")}{stroke:var(--key-pointer-stroke-color)}
${c("TouchpadPointerContainer")}${c("LeftTrackpad")}{left:0}
${c("TouchpadPointerContainer")}${c("RightTrackpad")}{right:0}
${c("BackgroundGlass")}{z-index:3900}
${c("BackgroundGlass")}${c("DrawBackground")}{background:rgba(0,0,0,.7)}`;
  const st = document.createElement("style");
  st.textContent = css;
  document.head.appendChild(st);
  window.__simCls = cls;
  window.DFL = { modules: new Map([["chunk~kbd.js", {}]]), moduleScopes: new Map([["chunk~kbd.js", scope]]) };
  delete window.webpackChunksteamui;
  delete window.__oskReq;
  window.__oskUserWords = null;
  window.localStorage.clear();
  window.__oskInstall = { date: "2026-10-23" };
  return Object.keys(scope).length;
});
check(moved > 0, "old Steam UI dressed as Vite: no webpack, modules only in DFL", `scope vars ${moved}`);
await inject(sim.page, PATCH).catch(() => {});
await waitKeyboard(sim.page).catch(() => {});
const st = await sim.page.evaluate(() => window.__oskTrackpadFix?.status?.() ?? "none");
check(/layouts=[1-9]/.test(st), "layouts found through DFL.moduleScopes", st);
check(/keyboard=patched/.test(st), "keyboard patched without webpack", st);

// A player's photo, 17.12: keys huge, chat history smeared over the screen — our look CSS never applied, because
// the class names were only read from webpack.
await new Promise((r) => setTimeout(r, 1500));
const look = await sim.page.evaluate(() => {
  const css = document.getElementById("osk-look-style")?.textContent ?? "";
  const C = window.__simCls;
  const need = ["Keyboard", "KeyboardKey", "Touched", "ToggleOn", "Focused"];
  return { len: css.length, missing: need.filter((k) => !css.includes("." + C[k])) };
});
check(
  look.len > 0 && !look.missing.length,
  "look CSS built from Steam's own CSS rules (no webpack)",
  `len ${look.len} missing ${look.missing.join(",")}`,
);

for (const r of results) console.log(r);
await browser.close();
process.exit(failures ? 1 : 0);
