// node scripts/changelog.mjs 1.2.0           prints that version's section of CHANGELOG.md
// node scripts/changelog.mjs 1.2.0 --release  first turns "Unreleased" into that version, dated today
import fs from "node:fs";

const file = new URL("../CHANGELOG.md", import.meta.url);
const [version, flag] = process.argv.slice(2);
const section = (name) => {
  const text = fs.readFileSync(file, "utf8");
  const start = text.indexOf(`\n## [${name}]`);
  if (start < 0) return "";
  const body = text.slice(text.indexOf("\n", start + 1) + 1);
  return body.split(/^## \[|^\[[^\]]+\]: /m)[0].trim();
};
if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) throw new Error("usage: node scripts/changelog.mjs 1.2.0 [--release]");
if (flag === "--release" && !section(version)) {
  if (!section("Unreleased")) throw new Error("CHANGELOG.md: nothing is written under [Unreleased]");
  const today = new Date().toISOString().slice(0, 10);
  const text = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, text.replace("\n## [Unreleased]\n", `\n## [Unreleased]\n\n## [${version}] - ${today}\n`));
}
const notes = section(version);
if (!notes) throw new Error(`CHANGELOG.md has no section for ${version}`);
console.log(notes);
