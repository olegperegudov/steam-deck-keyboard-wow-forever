// deck-swipe/engine/nn.js — neural swipe decoder for any alphabet (English, Russian, ...).
// Port of CleverKeys' CTC engine (web_demo/demo/ctc-engine.js, GPL-3.0), itself a port of
// FUTO swipe-library: featurize -> ONNX encoder -> Viterbi beam over a word trie.
// Differences from the donor: the alphabet is data (the model has no letters, slot c of
// layout_keys is "letter c"), the trie is a plain Map trie, ONNX runtime is passed in.
(function (root) {
  "use strict";
  const VERSION = 3;
  const T_IN = 64; // encoder input length
  const MAX_KEYS = 64; // layout slots; head width is MAX_KEYS + 1 (blank last)
  const HZ_MS = 1000 / 60;

  // Python round(): half to even, as the reference resampler uses
  function pyRound(v) {
    const f = Math.floor(v);
    const d = v - f;
    if (d > 0.5) return f + 1;
    if (d < 0.5) return f;
    return f % 2 === 0 ? f : f + 1;
  }
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const lerp = (a, b, t) => a + t * (b - a);
  function bisectLeft(arr, x) {
    let lo = 0;
    let hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  // stage 1: resample the pointer stream to 60 Hz by time
  function resample60(x, y, t) {
    const n = x.length;
    if (n === 0) return { x: [], y: [] };
    if (n === 1) return { x: [x[0], x[0]], y: [y[0], y[0]] };
    const dur = t[n - 1] - t[0];
    if (dur <= 1e-12) return { x: [x[0], x[n - 1]], y: [y[0], y[n - 1]] };
    const m = Math.max(2, pyRound(dur / HZ_MS) + 1);
    const step = dur / (m - 1);
    const ox = new Array(m);
    const oy = new Array(m);
    for (let i = 0; i < m; i++) {
      const tt = Math.min(t[0] + i * step, t[n - 1]);
      const j = bisectLeft(t, tt);
      if (j === 0) {
        ox[i] = x[0];
        oy[i] = y[0];
      } else if (j >= n) {
        ox[i] = x[n - 1];
        oy[i] = y[n - 1];
      } else {
        const seg = t[j] - t[j - 1];
        const f = seg > 1e-12 ? (tt - t[j - 1]) / seg : 0;
        ox[i] = lerp(x[j - 1], x[j], f);
        oy[i] = lerp(y[j - 1], y[j], f);
      }
    }
    return { x: ox, y: oy };
  }

  // stage 2: index-uniform resample to T_IN points, clipped to [0,1]
  function resampleFixed(x, y) {
    const n = x.length;
    const ox = new Array(T_IN).fill(0);
    const oy = new Array(T_IN).fill(0);
    if (n === 0) return { x: ox, y: oy };
    if (n === 1) return { x: ox.fill(clamp01(x[0])), y: oy.fill(clamp01(y[0])) };
    for (let i = 0; i < T_IN; i++) {
      const idx = (i / (T_IN - 1)) * (n - 1);
      const i0 = Math.trunc(idx);
      const i1 = Math.min(i0 + 1, n - 1);
      ox[i] = clamp01(lerp(x[i0], x[i1], idx - i0));
      oy[i] = clamp01(lerp(y[i0], y[i1], idx - i0));
    }
    return { x: ox, y: oy };
  }

  // points in the [0,1] frame of the letter keys' bounding box, t in ms -> [2,64] row-major
  function featurize(px, py, pt) {
    const hz = resample60(px, py, pt);
    const f = resampleFixed(hz.x, hz.y);
    const out = new Float32Array(2 * T_IN);
    out.set(f.x, 0);
    out.set(f.y, T_IN);
    return out;
  }

  // [T,65] raw head -> [T,K+1]: the K letter slots, then the blank
  // aliases[i] = the letter slot that extra slot K + i stands for (the key "ä" -> "a"); its probability joins that letter's
  function sliceEmissions(full, T, K, aliases = []) {
    const C = K + 1;
    const out = new Float32Array(T * C);
    for (let t = 0; t < T; t++) {
      for (let c = 0; c < K; c++) out[t * C + c] = full[t * (MAX_KEYS + 1) + c];
      for (let i = 0; i < aliases.length; i++) {
        const at = t * C + aliases[i];
        const a = out[at];
        const b = full[t * (MAX_KEYS + 1) + K + i];
        out[at] = Math.max(a, b) + Math.log1p(Math.exp(-Math.abs(a - b)));
      }
      out[t * C + K] = full[t * (MAX_KEYS + 1) + MAX_KEYS];
    }
    return out;
  }

  // Spelling -> the letters the model knows ("schön" -> "schon", "straße" -> "strasse", "ї" -> "і"). A letter of the
  // alphabet stays as it is; null when something is left over. Rules: CleverKeys' AccentNormalizer.
  const SPECIAL = { ß: "ss", ø: "o", ð: "d", þ: "th", æ: "ae", œ: "oe", ł: "l", đ: "d", ı: "i" };
  function fold(word, idx) {
    let out = "";
    for (const c of word) {
      if (idx.has(c)) out += c;
      else {
        const plain = SPECIAL[c] ?? c.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        if (!plain) return null;
        for (const p of plain) if (!idx.has(p)) return null;
        out += plain;
      }
    }
    return out;
  }

  // Word trie over the layout's letters. Node 0 is the root.
  // Words with a letter outside the alphabet are skipped; log_freq = ln(freq + 1e-10), keep max.
  // Built with Maps, then packed into typed arrays (children of node n are edges
  // first[n]..first[n+1]-1, in insertion order, so beam ties break like the reference).
  // With `spellings` a word outside the alphabet is stored under its folded letters and comes back as written.
  function buildTrie(alphabet, entries, { spellings = false } = {}) {
    const idx = new Map([...alphabet].map((ch, i) => [ch, i]));
    let kids = [new Map()];
    const ch = [-1];
    const depth = [0];
    const parent = [-1];
    const lf = [0];
    const word = [0];
    const spelled = new Map(); // node -> [[spelling, log_freq], ...] where a word is not written with plain letters only
    let words = 0;
    for (const [w, freq] of entries) {
      const full = String(w).toLowerCase();
      const s = spellings ? fold(full, idx) : full;
      let node = 0;
      let ok = !!s;
      for (const c of s ?? "") if (!idx.has(c)) ok = false;
      if (!ok) continue;
      for (const c of s) {
        const ci = idx.get(c);
        let next = kids[node].get(ci);
        if (next === undefined) {
          next = kids.length;
          kids.push(new Map());
          ch.push(ci);
          depth.push(depth[node] + 1);
          parent.push(node);
          lf.push(0);
          word.push(0);
          kids[node].set(ci, next);
        }
        node = next;
      }
      const l = Math.log(Math.max(1, freq) + 1e-10);
      if (spellings) {
        if (!spelled.has(node)) spelled.set(node, []);
        spelled.get(node).push([full, l]);
      }
      if (!word[node]) {
        word[node] = 1;
        lf[node] = l;
        words++;
      } else if (l > lf[node]) lf[node] = l;
    }
    const n = kids.length;
    const first = new Int32Array(n + 1);
    const edgeCh = new Uint8Array(n - 1);
    const edgeNode = new Int32Array(n - 1);
    let e = 0;
    for (let i = 0; i < n; i++) {
      first[i] = e;
      for (const [ci, child] of kids[i]) {
        edgeCh[e] = ci;
        edgeNode[e++] = child;
      }
    }
    first[n] = e;
    kids = null;
    const T = {
      alphabet,
      first,
      edgeCh,
      edgeNode,
      ch: Int8Array.from(ch),
      depth: Uint8Array.from(depth),
      parent: Int32Array.from(parent),
      lf: Float64Array.from(lf),
      word: Uint8Array.from(word),
      words,
      nodes: n,
    };
    T.wordAt = (node) => {
      const out = [];
      for (let m = node; m > 0; m = T.parent[m]) out.push(alphabet[T.ch[m]]);
      return out.reverse().join("");
    };
    T.spellings = (node) => spelled.get(node) ?? [[T.wordAt(node), T.lf[node]]];
    T.fold = (w) => (spellings ? fold(w, idx) : w);
    return T;
  }

  // FUTO single-stream Viterbi trie beam. Hypothesis = (score, node, blankEnded), merged with max.
  function beam(lp, T, trie, p) {
    const C = trie.alphabet.length + 1;
    const BLANK = C - 1;
    const prune = (s, d) => s / Math.pow(d > 0 ? d : 1, p.gammaPrune) + p.betaPrune * d;
    let hs = [{ s: 0, n: 0, b: 0 }];
    for (let t = 0; t < T; t++) {
      const row = t * C;
      const seen = new Map();
      const next = [];
      const offer = (s, n, b) => {
        const key = n * 2 + b;
        const at = seen.get(key);
        if (at === undefined) {
          seen.set(key, next.length);
          next.push({ s, n, b });
        } else if (next[at].s < s) next[at].s = s;
      };
      for (const h of hs) {
        offer(h.s + lp[row + BLANK], h.n, 1); // blank: stay
        for (let e = trie.first[h.n], end = trie.first[h.n + 1]; e < end; e++) offer(h.s + lp[row + trie.edgeCh[e]], trie.edgeNode[e], 0); // new letter
        if (h.b === 0 && trie.depth[h.n] > 0) offer(h.s + lp[row + trie.ch[h.n]], h.n, 0); // repeat
      }
      if (next.length > p.beamWidth) {
        const keyed = next.map((h, i) => [prune(h.s, trie.depth[h.n]), i]);
        keyed.sort((a, b) => b[0] - a[0] || a[1] - b[1]); // stable, like Python sorted()
        hs = keyed.slice(0, p.beamWidth).map(([, i]) => next[i]);
      } else hs = next;
      if (!hs.length) break;
    }
    const best = new Map();
    for (const h of hs) {
      const d = trie.depth[h.n];
      if (!trie.word[h.n] || d === 0) continue;
      const path = h.s / Math.pow(d, p.gamma) + p.beta * d;
      for (const [w, lf] of trie.spellings(h.n)) {
        const score = path + p.lambda * lf;
        if (!best.has(w) || best.get(w) < score) best.set(w, score);
      }
    }
    return [...best]
      .sort((a, b) => b[1] - a[1])
      .slice(0, p.topK)
      .map(([word, score]) => ({ word, score }));
  }

  function greedy(lp, T, alphabet) {
    const C = alphabet.length + 1;
    let out = "";
    let prev = -1;
    for (let t = 0; t < T; t++) {
      let arg = 0;
      for (let c = 1; c < C; c++) if (lp[t * C + c] > lp[t * C + arg]) arg = c;
      if (arg !== prev && arg !== C - 1) out += alphabet[arg];
      prev = arg;
    }
    return out;
  }

  // layout: { letters: "abc...", cx: [...], cy: [...] } in the letter-box [0,1] frame
  function layoutTensors(layout) {
    const K = layout.letters.length;
    const all = K + (layout.aliases?.length ?? 0);
    if (all > MAX_KEYS) throw new Error("more than 64 letter keys");
    const keys = new Float32Array(MAX_KEYS * 2);
    const mask = new Uint8Array(MAX_KEYS);
    for (let i = 0; i < all; i++) {
      keys[i * 2] = layout.cx[i];
      keys[i * 2 + 1] = layout.cy[i];
      mask[i] = 1;
    }
    return { keys, mask, K, aliases: layout.aliases };
  }

  // One language: ONNX session + layout + trie. ort = onnxruntime-web module.
  async function createDecoder(ort, { model, layout, words, params }) {
    const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
    const trie = buildTrie(layout.letters, words);
    let lt = layoutTensors(layout);
    return {
      trie,
      setLayout(next) {
        if (next.letters !== trie.alphabet) throw new Error("layout letters must match the trie");
        lt = layoutTensors(next);
      },
      async emissions(features) {
        const out = await session.run({
          features: new ort.Tensor("float32", features, [1, 2, T_IN]),
          layout_keys: new ort.Tensor("float32", lt.keys, [1, MAX_KEYS, 2]),
          layout_mask: new ort.Tensor("bool", lt.mask, [1, MAX_KEYS]),
        });
        const e = out.log_emissions;
        const T = e.dims[1];
        return { lp: sliceEmissions(e.data, T, lt.K), T };
      },
      async decode(px, py, pt) {
        const { lp, T } = await this.emissions(featurize(px, py, pt));
        return beam(lp, T, trie, params);
      },
    };
  }

  // Letter centers over the letter-key bounding box, from on-screen key rects
  // ({ch: {x, y, w, h}}, centers + sizes in any pixel space). null if a letter is missing.
  // With `accents` a key of its own for an accented letter ("ä" on a German board) becomes an extra slot that counts as
  // its plain letter. The model sees key centers, not letters, so it needs no retraining: CleverKeys measured it on real
  // German swipes, 81.5% -> 83.8% of all words and 54% -> 77% of the words with an umlaut
  // (their docs/eval/2026-10-25-ctc-accent-keys.md).
  function layoutFromRects(rects, letters, { accents = false } = {}) {
    const slot = new Map([...letters].map((c, i) => [c, i]));
    const top = Math.min(...[...letters].map((c) => rects[c]?.y ?? Infinity)) - 1;
    // not the accent keys on the number row (French é, Czech ě)
    const extra = accents ? Object.keys(rects).filter((c) => !slot.has(c) && rects[c].y > top && slot.has(fold(c, slot))) : [];
    const rs = [...letters, ...extra].map((c) => rects[c]);
    if (rs.some((r) => !r || !(r.w > 0) || !(r.h > 0))) return null;
    const x0 = Math.min(...rs.map((r) => r.x - r.w / 2));
    const x1 = Math.max(...rs.map((r) => r.x + r.w / 2));
    const y0 = Math.min(...rs.map((r) => r.y - r.h / 2));
    const y1 = Math.max(...rs.map((r) => r.y + r.h / 2));
    if (!(x1 > x0) || !(y1 > y0)) return null;
    return {
      letters,
      cx: rs.map((r) => (r.x - x0) / (x1 - x0)),
      cy: rs.map((r) => (r.y - y0) / (y1 - y0)),
      aliases: extra.map((c) => slot.get(fold(c, slot))),
      box: { x0, y0, w: x1 - x0, h: y1 - y0 },
    };
  }

  // Synchronous decoder on engine/graph.js: decode() returns candidates in the same tick.
  // model = graph.createModel(.dsg buffer); words = [[word, freq], ...] or a ready trie.
  function createSyncDecoder(model, { letters, words, trie, params, accents = false }) {
    trie = trie ?? buildTrie(letters, words, { spellings: accents });
    let lt = null;
    let box = null;
    let keys = null;
    let mask = null;
    return {
      trie,
      // rects in the same pixel space as the trace; cheap when the board has not moved
      setRects(rects) {
        const layout = layoutFromRects(rects, letters, { accents });
        if (!layout) return false;
        const same =
          box &&
          lt &&
          Math.abs(layout.box.x0 - box.x0) < 0.5 &&
          Math.abs(layout.box.y0 - box.y0) < 0.5 &&
          Math.abs(layout.box.w - box.w) < 0.5 &&
          Math.abs(layout.box.h - box.h) < 0.5;
        if (same) return true;
        lt = layoutTensors(layout);
        box = layout.box;
        keys = { dims: [1, MAX_KEYS, 2], data: lt.keys };
        mask = { dims: [1, MAX_KEYS], data: lt.mask, type: "b" };
        return true;
      },
      // trace: [{x, y, t}] in pixels/ms; returns [{word, score}] best first
      decode(trace) {
        if (!lt || trace.length < 2) return [];
        const px = trace.map((p) => (p.x - box.x0) / box.w);
        const py = trace.map((p) => (p.y - box.y0) / box.h);
        const pt = trace.map((p) => p.t);
        const out = model.run({ features: { dims: [1, 2, T_IN], data: featurize(px, py, pt) }, layout_keys: keys, layout_mask: mask }, ["log_emissions"]);
        const e = out.log_emissions;
        return beam(sliceEmissions(e.v, e.dims[1], lt.K, lt.aliases), e.dims[1], trie, params);
      },
    };
  }

  // "word freq" lines -> [[word, freq], ...]
  function parseWords(text) {
    const out = [];
    for (const line of text.split("\n")) {
      const sp = line.lastIndexOf(" ");
      if (sp > 0) out.push([line.slice(0, sp), +line.slice(sp + 1)]);
    }
    return out;
  }

  // Scoring presets, tuned by CleverKeys. Every Latin language runs on the English model with a word list of its own;
  // other scripts bring their own model. English's list has another frequency scale, hence its own lambda.
  const LATIN = "abcdefghijklmnopqrstuvwxyz";
  const PRESETS = {
    latin: { gamma: 0.9, lambda: 2.0, beta: 0.25, gammaPrune: 0.25, betaPrune: 0.9882, beamWidth: 100, topK: 8 },
    script: { gamma: 1.05, lambda: 2.0, beta: 0.2, gammaPrune: 0.3734, betaPrune: 0.9882, beamWidth: 100, topK: 8 },
  };
  const EN = { code: "en", layouts: ["qwerty", "qwerty_int"], letters: LATIN, params: { ...PRESETS.latin, lambda: 4.0 }, model: "models/en.dsg", words: "dicts/en.txt" };
  // langs/<code>/lang.json -> what the runtime needs. No `letters` = a Latin language.
  function langOf(info) {
    const dir = `langs/${info.code}/`;
    return info.letters
      ? { ...info, params: PRESETS.script, model: `${dir}model.dsg`, words: `${dir}words.txt`, accents: !!info.accents }
      : { ...info, letters: LATIN, params: PRESETS.latin, model: EN.model, words: `${dir}words.txt`, accents: true };
  }

  // In-keyboard runtime: English plus the installed language packs (`packs`, their lang.json files). Loads a language
  // from `base` in the background; decode() answers null until it is ready (caller falls back).
  function createRuntime({ graph, base, packs = [], fetchImpl = (u) => fetch(u, { cache: "no-store" }) }) {
    const langs = Object.fromEntries([EN, ...packs.map(langOf)].map((l) => [l.code, l]));
    const slots = Object.fromEntries(Object.values(langs).map((l) => [l.code, new Map([...l.letters].map((c, i) => [c, i]))]));
    const ready = {};
    const loading = {};
    const errors = {};
    function load(lang) {
      if (!langs[lang]) return Promise.reject(new Error(`no model for ${lang}`));
      loading[lang] ??= (async () => {
        const get = async (rel) => {
          const r = await fetchImpl(new URL(rel, base).href);
          if (!r.ok) throw new Error(`${rel}: HTTP ${r.status}`);
          return r;
        };
        const { letters, params, model, words, accents } = langs[lang];
        const [buf, text] = await Promise.all([get(model).then((r) => r.arrayBuffer()), get(words).then((r) => r.text())]);
        const t0 = Date.now();
        const d = createSyncDecoder(graph.createModel(buf), { letters, words: parseWords(text), params, accents });
        d.trie.english = lang === "en";
        d.loadMs = Date.now() - t0;
        return (ready[lang] = d);
      })().catch((e) => {
        errors[lang] = String(e?.message ?? e);
        throw e;
      });
      return loading[lang];
    }
    return {
      load,
      langs: Object.keys(langs),
      // can this language's board write the word?
      spells: (lang, word) => !!langs[lang] && fold(String(word).toLowerCase().replace(/'/g, ""), slots[lang]) !== null,
      status: () =>
        Object.keys(langs)
          .map((l) => `${l}:${ready[l] ? `ready ${ready[l].trie.words}w ${ready[l].loadMs}ms` : errors[l] ? `error ${errors[l]}` : loading[l] ? "loading" : "idle"}`)
          .join(" "),
      decode(lang, trace, rects) {
        const d = ready[lang];
        if (!d) {
          if (!loading[lang] && langs[lang]) load(lang).catch(() => {});
          return null;
        }
        if (!d.setRects(rects)) return null;
        return d.decode(trace);
      },
      // [] until the language is loaded
      forms: (lang, word, n) => (ready[lang] ? forms(ready[lang].trie, word, n) : []),
      complete: (lang, prefix, n) => (ready[lang] ? complete(ready[lang].trie, prefix, n) : []),
    };
  }

  // Other forms of a word: the commonest dictionary words that share its stem ("посмотрел" -> посмотреть,
  // посмотрим, посмотри...). Russian: the stem is the word minus its last 1-3 letters (an ending, roughly), and words
  // that keep more of the word and are closer to it in length come first. English: only the stem with an ending
  // (-s, -ed, -ing, -er, -ly...), "said" has none. A word of three letters or less is its own stem.
  const EN_SUFFIX = /(?:ing|ers|er|ed|es|ly|s)$/;
  const EN_FORM = /^(?:ing|ers?|ed|es|ly|s|e(?:s|d|rs?)?)?$/;
  // the ending after the stem; a doubled last letter (stop -> stopped) belongs to it
  const enRest = (w, stem) => (w[stem.length] === stem.at(-1) && w.length > stem.length + 1 ? w.slice(stem.length + 1) : w.slice(stem.length));
  function forms(trie, word, n = 8) {
    const typed = String(word).toLowerCase();
    const s = trie.fold(typed) ?? typed;
    const chars = [...s];
    const L = chars.length;
    const latin = trie.english !== false && /^[a-z]+$/.test(s); // English endings
    const suffix = latin ? (EN_SUFFIX.exec(s)?.[0].length ?? 0) : 0;
    const cut = L <= 3 ? 0 : latin ? (L - suffix >= 3 ? suffix : 0) : L <= 4 ? 1 : L <= 6 ? 2 : 3;
    let stem = chars.slice(0, L - cut).join("");
    // stopped -> stop, make -> mak (making, maker)
    if (latin && cut && stem.length > 3 && stem.at(-1) === stem.at(-2)) stem = stem.slice(0, -1);
    else if (latin && !cut && L >= 4 && s.endsWith("e")) stem = stem.slice(0, -1);
    const idx = new Map([...trie.alphabet].map((ch, i) => [ch, i]));
    let node = 0;
    for (const c of stem) {
      const ci = idx.get(c);
      let next = -1;
      for (let e = trie.first[node]; e < trie.first[node + 1]; e++) if (trie.edgeCh[e] === ci) next = trie.edgeNode[e];
      if (next < 0) return [];
      node = next;
    }
    const found = [];
    const stack = [node];
    let visited = 0;
    while (stack.length && visited++ < 20000) {
      const m = stack.pop();
      const d = trie.depth[m];
      if (trie.word[m]) {
        const w = trie.wordAt(m);
        if ((w !== s || typed !== s || trie.spellings(m).length > 1) && (!latin || EN_FORM.test(enRest(w, stem)))) {
          let same = 0;
          while (same < L && w[same] === chars[same]) same++;
          found.push([w, latin ? trie.lf[m] : trie.lf[m] + 0.3 * same - 0.3 * Math.abs(d - L), m]);
        }
      }
      if (d >= L + 4) continue;
      for (let e = trie.first[m]; e < trie.first[m + 1]; e++) stack.push(trie.edgeNode[e]);
    }
    return found
      .sort((a, b) => b[1] - a[1])
      .flatMap(([, , m]) => trie.spellings(m).map(([w]) => w))
      .filter((w) => w !== typed)
      .slice(0, n);
  }

  // Words that start with `prefix` (a word typed letter by letter, 21.12.2026), commonest first, the prefix itself
  // left out. Best-first over the trie: a node's priority is the best frequency anywhere below it (computed once per
  // trie), so the top n come out without walking the whole subtree.
  function bestBelow(trie) {
    if (!trie.best) {
      const best = Float64Array.from(trie.word, (w, i) => (w ? trie.lf[i] : -Infinity));
      // children are always numbered after their parent
      for (let i = trie.nodes - 1; i > 0; i--) if (best[i] > best[trie.parent[i]]) best[trie.parent[i]] = best[i];
      trie.best = best;
    }
    return trie.best;
  }
  function complete(trie, prefix, n = 8) {
    const typed = String(prefix).toLowerCase();
    const s = trie.fold(typed) ?? typed;
    if (!s) return [];
    const idx = new Map([...trie.alphabet].map((ch, i) => [ch, i]));
    let node = 0;
    for (const c of s) {
      const ci = idx.get(c);
      let next = -1;
      for (let e = trie.first[node]; e < trie.first[node + 1]; e++) if (trie.edgeCh[e] === ci) next = trie.edgeNode[e];
      if (next < 0) return [];
      node = next;
    }
    const best = bestBelow(trie);
    // queue of [priority, node, word]; small, kept sorted by insertion
    const q = [[best[node], node, null]];
    const push = (it) => {
      let i = q.length;
      while (i > 0 && q[i - 1][0] < it[0]) i--;
      q.splice(i, 0, it);
    };
    const out = [];
    let steps = 0;
    while (q.length && out.length < n && steps++ < 20000) {
      const [, m, w] = q.shift();
      if (w !== null) {
        if (w !== typed) out.push(w);
        continue;
      }
      if (trie.word[m]) for (const [full, lf] of trie.spellings(m)) push([lf, m, full]);
      for (let e = trie.first[m]; e < trie.first[m + 1]; e++) push([best[trie.edgeNode[e]], trie.edgeNode[e], null]);
    }
    return out;
  }

  const api = {
    version: VERSION,
    forms,
    complete,
    featurize,
    sliceEmissions,
    buildTrie,
    beam,
    greedy,
    layoutTensors,
    layoutFromRects,
    createDecoder,
    createSyncDecoder,
    createRuntime,
    parseWords,
    PRESETS,
    EN,
    langOf,
    fold,
    T_IN,
    MAX_KEYS,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DeckSwipeNN = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
