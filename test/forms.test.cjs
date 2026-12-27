// Other forms of a word for the picks strip (30.11.2026): nn.forms() over the real dictionaries.
// Russian: the commonest words that share the stem; English: the stem with an ending only, so "said" gets no "saint".
// Run: node test/forms.test.cjs
const fs = require("fs");
const path = require("path");
const nn = require("../engine/nn.js");

const root = path.join(__dirname, "..");
const pack = (code) => nn.langOf(JSON.parse(fs.readFileSync(path.join(root, `langs/${code}/lang.json`), "utf8")));
const trie = (l) => Object.assign(nn.buildTrie(l.letters, nn.parseWords(fs.readFileSync(path.join(root, l.words), "utf8")), { spellings: !!l.accents }), { english: l === nn.EN });
const ru = trie(pack("ru"));
const en = trie(nn.EN);
const de = trie(pack("de"));
let fails = 0;
const check = (name, ok, info) => {
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${ok ? "" : " — " + info}`);
  if (!ok) fails++;
};
const has = (t, word, want) => {
  const got = nn.forms(t, word, 8);
  check(`${word} -> ${want.join(", ")}`, want.every((w) => got.includes(w)) && !got.includes(word), got.join(" "));
};
has(ru, "посмотрел", ["посмотреть", "посмотрит", "посмотрела", "посмотрели"]);
has(ru, "сказал", ["сказать", "сказала", "сказали"]);
has(ru, "группа", ["группы", "группе", "группу"]);
has(ru, "был", ["была", "были", "было"]);
has(en, "looking", ["look", "looks", "looked"]);
has(en, "stopped", ["stop", "stops", "stopping"]);
has(en, "make", ["making", "makes"]);
const said = nn.forms(en, "said", 8);
check("said gets no look-alikes (saint, sail)", !said.some((w) => /^sai(nt|l)/.test(w)), said.join(" "));
check("an unknown stem gives nothing", nn.forms(ru, "ъъъъъ", 8).length === 0, "");
// completions of a word typed letter by letter (21.12.2026): the commonest dictionary words that start with it
const starts = (t, prefix, want) => {
  const got = nn.complete ? nn.complete(t, prefix, 8) : [];
  check(`${prefix}… -> ${want.join(", ")}`, want.every((w) => got.includes(w)) && got.every((w) => w.startsWith(prefix) && w !== prefix), got.join(" "));
};
starts(ru, "прив", ["привет"]);
starts(ru, "посм", ["посмотреть"]);
starts(en, "look", ["looking"]);
starts(en, "th", ["the", "that"]);
// a language with accents: words come back as they are written, from plain or accented letters
check("grü… -> grün", nn.complete(de, "grü", 8).includes("grün"), nn.complete(de, "grü", 8).join(" "));
check("schon offers schön and the other way round", nn.complete(de, "scho", 8).some((w) => /^sch[oö]n$/.test(w)) && nn.forms(de, "schon", 12).includes("schön"), nn.forms(de, "schon", 12).join(" "));
check("schönes gives no English endings", !nn.forms(de, "schönes", 8).includes("schönes"), "");
check("an unknown prefix completes to nothing", (nn.complete?.(ru, "ъъъ", 8) ?? [1]).length === 0, "");
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
