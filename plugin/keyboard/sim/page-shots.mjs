// Pictures for the GitHub page, except the whisper clip (page-whisper.mjs).
// Run (after `pnpm run build`): CHROME=/path/to/chrome GLYPHS=dir SHOTS=dir node page-shots.mjs
import { settle } from "./run.mjs";
import { sleep } from "./helpers.mjs";
import { browser, page, setSetting, ready, scene, box, tap, tapAt, type, frame, swipe, shot } from "./page-stage.mjs";

const CHAT = `<div style="position:absolute;left:18px;top:14px;width:440px;padding:8px 12px;background:#0007;border-radius:4px">
  <div style="color:#aaaaff">[Party] Kestrel: where are you?</div><div style="color:#40ff40">[Guild] Mira: gz on the mount</div>
  <div style="color:#ff7f00">[Raid] Tamsin: pull in two minutes</div><div style="color:#aaaaff">[Party] Kestrel: we saved you a spot</div></div>`;
const AUCTION = (
  n,
) => `<div style="position:absolute;left:237px;top:16px;width:380px;padding:14px 18px;background:#1d1712f2;border:1px solid #7a6136;border-radius:6px;color:#f0e2c4">
  <b style="color:#ffd36a">Auction house</b><div style="display:flex;gap:12px;margin-top:8px;align-items:center">
  <span>Quantity</span><span style="background:#000;border:1px solid #d9b25c;border-radius:3px;padding:2px 8px;width:80px">${n}|</span>
  <span style="flex:1;background:#7c2318;border:1px solid #c9973f;border-radius:4px;padding:3px;text-align:center;color:#ffd36a">Post</span></div></div>`;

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
  ["whisper", "/w mira dell", "got a minute"],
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
await type("got a minute");
await tapAt(".osk-chan.person");
await shot("chat-person", await rows());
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
