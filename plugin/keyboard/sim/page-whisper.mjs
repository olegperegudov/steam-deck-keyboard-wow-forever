// The clip "Answering a whisper" for the GitHub page, step by step.
// Run (after `pnpm run build`): CHROME=/path/to/chrome GLYPHS=dir SHOTS=dir node page-whisper.mjs
// then: ffmpeg -framerate 10 -i $SHOTS/gif/%04d.png -vf "scale=854:534:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle" -loop 0 whisper.gif
import { settle } from "./run.mjs";
import { sleep } from "./helpers.mjs";
import { browser, page, ready, scene, box, tap, type, frame, shot } from "./page-stage.mjs";

const PINK = "#ff80ff";
const says = [
  ["#ff7f00", "[Raid] Tamsin: pull in two minutes"],
  [PINK, `<b id="mira" style="padding:0 2px">[Mira]</b> whispers: are you coming?`],
];
let line = null; // what stands in the game's own chat line, null = closed
const chat = () =>
  scene(`<div style="position:absolute;left:14px;top:10px;width:400px;padding:6px 12px;background:#000a;border-radius:4px;font-size:16px">
    ${says
      .slice(-3)
      .map(([c, t]) => `<div style="color:${c}">${t}</div>`)
      .join("")}
    <div style="visibility:${line === null ? "hidden" : "visible"};margin-top:4px;padding:1px 8px;border:1px solid ${PINK};border-radius:4px;background:#000;color:${PINK}">To Mira: ${line ?? ""}|</div></div>`);

await page.evaluate(() => {
  const o = document.createElement("div");
  o.innerHTML = `<style>
    #step{position:fixed;right:14px;top:10px;width:396px;min-height:84px;box-sizing:border-box;display:flex;align-items:center;gap:14px;padding:10px 16px;
      background:#d3141c;color:#fff;border-radius:8px;font:700 21px/1.25 Arial,sans-serif;z-index:2147483646}
    #step b{flex:none;font-size:15px;line-height:1;text-align:center}#step b i{display:block;font:800 40px/1 Arial,sans-serif}
    #ring{position:fixed;border:4px solid #ff1f2a;border-radius:10px;box-shadow:0 0 0 2px #fff;z-index:2147483645;display:none;box-sizing:border-box}
    #ring.hit{background:#ff1f2a77}
    #mouse{position:fixed;z-index:2147483647;display:none}</style>
    <div id="step"></div><div id="ring"></div>
    <svg id="mouse" width="26" height="34" viewBox="0 0 13 17"><path d="M1 1v13l3.4-3 2.3 5 2.2-1-2.3-5H11z" fill="#fff" stroke="#000"/></svg>`;
  o.style.pointerEvents = "none";
  document.body.append(o);
});
const step = (n, text) =>
  page.evaluate(
    (n, text) => void (document.getElementById("step").innerHTML = `${n ? `<b>STEP<i>${n}</i></b>` : ""}<span>${text}</span>`),
    n,
    text,
  );
const ring = async (sel, hit = false) => {
  const r = sel && (await box(sel));
  await page.evaluate(
    (r, hit) => {
      const e = document.getElementById("ring");
      e.style.display = r ? "block" : "none";
      e.className = hit ? "hit" : "";
      if (r) Object.assign(e.style, { left: `${r.x - 5}px`, top: `${r.y - 5}px`, width: `${r.w + 10}px`, height: `${r.h + 10}px` });
    },
    r,
    hit,
  );
};
const mouse = (x, y) =>
  page.evaluate(
    (x, y) =>
      Object.assign(document.getElementById("mouse").style, { display: x === undefined ? "none" : "block", left: `${x}px`, top: `${y}px` }),
    x,
    y,
  );
// the board slides in from below; `down` = how far it is out of sight, 0..1
const board = (down) =>
  page.evaluate((down) => {
    let e = document.querySelector("[data-key]");
    while (e.parentElement !== document.body && !e.parentElement.querySelector("#sim-backdrop")) e = e.parentElement;
    e.style.transform = down ? `translateY(${down * 100}vh)` : "";
  }, down);
// the ring blinks twice, then the touch
const press = async (sel, act) => {
  for (const on of [1, 0, 1, 0, 1]) {
    await ring(on ? sel : null);
    await frame(3);
  }
  await ring(sel, true);
  await frame(3);
  await ring(null);
  await act();
};

await ready("en");
await tap("a");
await tap("Backspace");
await sleep(6000); // the first-use tip goes away
await type("/raid ready");
await tap("Enter");
await settle(page);

await board(1);
await chat();
await step(1, "Click the name in the game chat");
await mouse(330, 180);
await frame(12);
const name = await box("#mira");
for (let i = 1; i <= 8; i++) {
  await mouse(330 + ((name.x + 30 - 330) * i) / 8, 180 + ((name.y + 12 - 180) * i) / 8);
  await frame();
}
await press("#mira", async () => {
  line = "";
  await chat();
});
await step(1, "The game opens a whisper to Mira");
await frame(18);
await mouse();
await step(2, "Open the keyboard: Steam + X");
await frame(12);
for (const d of [0.6, 0.35, 0.15, 0.05, 0]) {
  await board(d);
  await frame();
}
await frame(6);
await step(2, "It still says Raid");
await frame(14);
await shot("whisper-2");
await step(3, "Touch the label with the ✕");
await frame(6);
const f = await box(".osk-echo.compose");
await page.evaluate((f) => {
  const m = document.createElement("i");
  m.id = "label";
  m.style.cssText = `position:fixed;pointer-events:none;left:${f.x + 4}px;top:${f.y + 4}px;width:100px;height:${f.h - 8}px`;
  document.body.append(m);
}, f);
await press("#label", async () => {
  await page.touchscreen.tap(f.x + 50, f.y + f.h / 2);
  await settle(page);
  await sleep(200);
});
await step(3, "The label is gone");
await frame(14);
await shot("whisper-3");
await step(4, "Type your answer");
await frame(6);
for (const k of "on my way") {
  await tap(k);
  await frame(2);
}
await frame(8);
await step(5, "Press Enter");
await frame(4);
await press('[data-key="Enter"]', () => tap("Enter"));
line = "on my way";
await chat();
await frame(6);
line = null;
says.push([PINK, "To [Mira]: on my way"]);
await chat();
await step("✓", "Sent to Mira. Your next line goes to Raid again");
await frame(35);
await shot("whisper-5");
await browser.close();
