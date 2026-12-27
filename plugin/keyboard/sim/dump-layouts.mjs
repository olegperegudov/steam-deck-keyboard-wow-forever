// Writes the letter-key rectangles of every Steam keyboard layout to test/fixtures/layouts/<name>.json, for
// test/langs.test.cjs. Run again when Steam changes a layout: CHROME=/path/to/chrome node dump-layouts.mjs
import fs from "node:fs";
import path from "node:path";
import { openSim, inject, settle } from "./run.mjs";
import { KEYBOARD_DIR, readRuntime } from "../runtime.mjs";

const out = path.join(KEYBOARD_DIR, "../../test/fixtures/layouts");
fs.mkdirSync(out, { recursive: true });
const { browser, page } = await openSim();
await inject(page, readRuntime("patch.js"));
const names = await page.evaluate(() => window.__oskTrackpadFix.layoutApi.enabled().map((l) => l.name));
for (const name of names) {
  await page.evaluate((name) => {
    const api = window.__oskTrackpadFix.layoutApi;
    const layout = api.enabled().find((l) => l.name === name);
    api.current = () => layout;
    const key = document.querySelector("[data-key]");
    for (let f = key[Object.keys(key).find((k) => k.startsWith("__reactFiber"))]; f; f = f.return)
      if (typeof f.stateNode?.HandleTrackpadClick === "function") {
        f.stateNode.setState({ standardLayout: layout });
        break;
      }
    window.__oskTrackpadFix.tickNow?.();
  }, name);
  await settle(page);
  const keys = await page.evaluate(() => {
    const keys = {};
    for (const el of document.querySelectorAll("[data-key]")) {
      const k = el.getAttribute("data-key");
      const r = el.getBoundingClientRect();
      if (/^\p{Ll}$/u.test(k) && r.width && !keys[k])
        keys[k] = { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    }
    return keys;
  });
  const order = Object.keys(keys).join("");
  console.log(`${name.padEnd(32)} ${order}`);
  if (order) fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(keys) + "\n");
}
await browser.close();
