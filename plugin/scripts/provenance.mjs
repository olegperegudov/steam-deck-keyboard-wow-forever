// What goes into the zip, and proof that it is what the simulator tested.
//   snapshot              hashes of the files as they are now
//   record <before.json>  writes test-record.json, if nothing changed since the snapshot
//   package-list          "file in the repo<TAB>file in the zip", only if test-record.json still matches
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RUNTIME } from "../keyboard/runtime.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RECORD = path.join(root, "test-record.json");
const TESTED = [
  "plugin.json",
  "main.py",
  "clipwait.py",
  "nestclip.py",
  "dist/index.js",
  "dist/keyboard/manifest.json",
  ...Object.keys(RUNTIME).map((f) => `dist/keyboard/${f}`),
];
// texts and the version number: they may change without a new test run
const TEXTS = {
  "package.json": "package.json",
  "../LICENSE": "LICENSE",
  "../CHANGELOG.md": "CHANGELOG.md",
  ...Object.fromEntries(fs.readdirSync(path.join(root, "licenses")).map((f) => [`licenses/${f}`, `licenses/${f}`])),
};

const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const fail = (msg) => {
  console.error(`provenance: ${msg}`);
  process.exit(1);
};
const walk = (dir) =>
  fs
    .readdirSync(path.join(root, dir), { recursive: true, withFileTypes: true })
    .filter((e) => !e.isDirectory())
    .map((e) => path.relative(root, path.join(e.parentPath, e.name)));

function snapshot() {
  const extra = walk("dist").filter((f) => !TESTED.includes(f) && f !== "dist/index.js.map");
  if (extra.length) fail(`unexpected files in dist/: ${extra.join(", ")}`);
  const files = {};
  for (const f of TESTED) {
    if (!fs.existsSync(path.join(root, f))) fail(`${f} missing; run pnpm run build`);
    files[f] = sha(path.join(root, f));
  }
  for (const [f, src] of Object.entries(RUNTIME))
    if (files[`dist/keyboard/${f}`] !== sha(path.join(root, "keyboard", src))) fail(`dist/keyboard/${f} is stale; run pnpm run build`);
  return files;
}

const changed = (a, b) => Object.keys({ ...a, ...b }).filter((f) => a[f] !== b[f]);

const [mode, arg] = process.argv.slice(2);
if (mode === "snapshot") {
  console.log(JSON.stringify(snapshot(), null, 2));
} else if (mode === "record") {
  const files = snapshot();
  const moved = changed(JSON.parse(fs.readFileSync(arg, "utf8")), files);
  if (moved.length) fail(`changed while the tests ran, test again: ${moved.join(", ")}`);
  fs.writeFileSync(RECORD, JSON.stringify({ tested: new Date().toISOString().slice(0, 10), files }, null, 2) + "\n");
  console.log(`recorded ${Object.keys(files).length} file hashes in test-record.json`);
} else if (mode === "package-list") {
  if (!fs.existsSync(RECORD)) fail("no test-record.json; run pnpm run test:sim first");
  const moved = changed(JSON.parse(fs.readFileSync(RECORD, "utf8")).files, snapshot());
  if (moved.length) fail(`changed since the last passing test run (pnpm run test:sim): ${moved.join(", ")}`);
  for (const [from, to] of [...TESTED.map((f) => [f, f]), ...Object.entries(TEXTS)]) console.log(`${from}\t${to}`);
} else {
  console.error("usage: node scripts/provenance.mjs snapshot | record <before.json> | package-list");
  process.exit(2);
}
