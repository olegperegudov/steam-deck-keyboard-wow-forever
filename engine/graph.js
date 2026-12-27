// deck-swipe/engine/graph.js — tiny synchronous runner for the swipe encoders.
// Reads the .dsg format written by tools/export_graph.py and evaluates the graph in plain JS:
// no WASM, no workers, no async — a decode returns in the same tick, like VaporType's engine.
// Implements exactly the ONNX ops the CleverKeys CTC encoders use, with numpy broadcasting.
// Nodes that do not depend on the "features" input (the key-layout embedding) are cached per
// layout, so a swipe only pays for the temporal convolutions.
(function (root) {
  "use strict";
  const VERSION = 1;

  const tensor = (dims, v, t = "f") => ({ dims, v, t });
  const size = (dims) => dims.reduce((a, b) => a * b, 1);
  const strides = (dims) => {
    const s = new Array(dims.length);
    let acc = 1;
    for (let i = dims.length - 1; i >= 0; i--) {
      s[i] = acc;
      acc *= dims[i];
    }
    return s;
  };
  const axisOf = (a, rank) => (a < 0 ? a + rank : a);
  const ints = (t) => Array.from(t.v, Number);

  function load(buffer) {
    const bytes = new Uint8Array(buffer);
    const magic = String.fromCharCode(...bytes.subarray(0, 4));
    if (magic !== "DSG1") throw new Error("not a deck-swipe graph");
    const hlen = new DataView(buffer, 4, 4).getUint32(0, true);
    const header = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hlen)));
    const base = 8 + hlen + ((-(8 + hlen)) & 7);
    const consts = new Map();
    for (const [name, d] of Object.entries(header.tensors)) {
      const at = base + d.offset;
      // views into the file buffer (offsets are 8-aligned by the exporter): no copies
      const v = d.type === "f" ? new Float32Array(buffer, at, d.length) : d.type === "i" ? new Float64Array(buffer, at, d.length) : new Uint8Array(buffer, at, d.length);
      consts.set(name, tensor(d.dims, v, d.type));
    }
    return { header, consts };
  }

  // ---- broadcasting element-wise -------------------------------------------------------------
  function broadcast(ts, fn, outType) {
    const rank = Math.max(...ts.map((t) => t.dims.length));
    const dims = new Array(rank).fill(1);
    const padded = ts.map((t) => {
      const d = new Array(rank - t.dims.length).fill(1).concat(t.dims);
      d.forEach((n, i) => {
        if (n !== 1) {
          if (dims[i] !== 1 && dims[i] !== n) throw new Error(`broadcast ${dims} vs ${d}`);
          dims[i] = n;
        }
      });
      return d;
    });
    const n = size(dims);
    const type = outType ?? ts[0].t;
    const out = type === "f" ? new Float32Array(n) : type === "i" ? new Float64Array(n) : new Uint8Array(n);
    const same = ts.every((t, k) => size(padded[k]) === n);
    if (!same && ts.length === 2 && size(padded[0]) === n && ts[1].v.length === 1) {
      const a = ts[0].v;
      const c = ts[1].v[0];
      for (let i = 0; i < n; i++) out[i] = fn(a[i], c);
      return tensor(dims, out, type);
    }
    if (!same && ts.length === 2 && size(padded[1]) === n && ts[0].v.length === 1) {
      const c = ts[0].v[0];
      const b = ts[1].v;
      for (let i = 0; i < n; i++) out[i] = fn(c, b[i]);
      return tensor(dims, out, type);
    }
    if (same) {
      const vs = ts.map((t) => t.v);
      if (vs.length === 1) for (let i = 0; i < n; i++) out[i] = fn(vs[0][i]);
      else if (vs.length === 2) for (let i = 0; i < n; i++) out[i] = fn(vs[0][i], vs[1][i]);
      else for (let i = 0; i < n; i++) out[i] = fn(vs[0][i], vs[1][i], vs[2][i]);
      return tensor(dims, out, type);
    }
    const os = strides(dims);
    const ss = padded.map((d) => {
      const s = strides(d);
      return d.map((x, i) => (x === 1 ? 0 : s[i]));
    });
    const idx = new Array(ts.length);
    const args = new Array(ts.length);
    for (let i = 0; i < n; i++) {
      idx.fill(0);
      let r = i;
      for (let a = 0; a < rank; a++) {
        const c = Math.floor(r / os[a]);
        r -= c * os[a];
        for (let k = 0; k < ts.length; k++) idx[k] += c * ss[k][a];
      }
      for (let k = 0; k < ts.length; k++) args[k] = ts[k].v[idx[k]];
      out[i] = fn(...args);
    }
    return tensor(dims, out, type);
  }

  // Abramowitz–Stegun 7.1.26 is ~1e-7 absolute; use the higher-precision erfc rational
  // approximation (Numerical Recipes erfcc, |err| < 1.2e-7 relative) for GELU.
  function erf(x) {
    const z = Math.abs(x);
    const t = 1 / (1 + 0.5 * z);
    const r =
      t *
      Math.exp(
        -z * z -
          1.26551223 +
          t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
      );
    return x >= 0 ? 1 - r : r - 1;
  }

  // ---- shape ops -------------------------------------------------------------------------------
  function transpose(x, perm) {
    const rank = x.dims.length;
    perm = perm ?? x.dims.map((_, i) => rank - 1 - i);
    const dims = perm.map((p) => x.dims[p]);
    const is = strides(x.dims);
    const os = strides(dims);
    const n = size(dims);
    const out = new x.v.constructor(n);
    for (let i = 0; i < n; i++) {
      let r = i;
      let src = 0;
      for (let a = 0; a < rank; a++) {
        const c = Math.floor(r / os[a]);
        r -= c * os[a];
        src += c * is[perm[a]];
      }
      out[i] = x.v[src];
    }
    return tensor(dims, out, x.t);
  }

  function slice(x, starts, ends, axes, steps) {
    const rank = x.dims.length;
    axes = axes ?? starts.map((_, i) => i);
    steps = steps ?? starts.map(() => 1);
    const st = x.dims.map(() => 0);
    const step = x.dims.map(() => 1);
    const len = x.dims.slice();
    axes.forEach((ax, k) => {
      const a = axisOf(ax, rank);
      const d = x.dims[a];
      const sp = steps[k];
      let s = starts[k];
      let e = ends[k];
      if (s < 0) s += d;
      if (e < 0) e += d;
      if (sp > 0) {
        s = Math.min(Math.max(s, 0), d);
        e = Math.min(Math.max(e, 0), d);
        len[a] = Math.max(0, Math.ceil((e - s) / sp));
      } else {
        s = Math.min(Math.max(s, -1), d - 1);
        e = Math.min(Math.max(e, -1), d - 1);
        len[a] = Math.max(0, Math.ceil((e - s) / sp));
      }
      st[a] = s;
      step[a] = sp;
    });
    const is = strides(x.dims);
    const os = strides(len);
    const n = size(len);
    const out = new x.v.constructor(n);
    for (let i = 0; i < n; i++) {
      let r = i;
      let src = 0;
      for (let a = 0; a < rank; a++) {
        const c = Math.floor(r / os[a]);
        r -= c * os[a];
        src += (st[a] + c * step[a]) * is[a];
      }
      out[i] = x.v[src];
    }
    return tensor(len, out, x.t);
  }

  function concat(ts, axis) {
    const rank = ts[0].dims.length;
    const a = axisOf(axis, rank);
    const dims = ts[0].dims.slice();
    dims[a] = ts.reduce((s, t) => s + t.dims[a], 0);
    const outer = size(dims.slice(0, a));
    const out = new ts[0].v.constructor(size(dims));
    let o = 0;
    for (let i = 0; i < outer; i++)
      for (const t of ts) {
        const chunk = size(t.dims.slice(a));
        out.set(t.v.subarray(i * chunk, (i + 1) * chunk), o);
        o += chunk;
      }
    return tensor(dims, out, ts[0].t);
  }

  function gather(x, idx, axis) {
    const rank = x.dims.length;
    const a = axisOf(axis, rank);
    const outer = size(x.dims.slice(0, a));
    const inner = size(x.dims.slice(a + 1));
    const ids = ints(idx).map((i) => (i < 0 ? i + x.dims[a] : i));
    const dims = x.dims.slice(0, a).concat(idx.dims, x.dims.slice(a + 1));
    const out = new x.v.constructor(size(dims));
    let o = 0;
    for (let i = 0; i < outer; i++)
      for (const j of ids) {
        out.set(x.v.subarray((i * x.dims[a] + j) * inner, (i * x.dims[a] + j + 1) * inner), o);
        o += inner;
      }
    return tensor(dims, out, x.t);
  }

  function pad(x, pads, value) {
    const rank = x.dims.length;
    const before = pads.slice(0, rank);
    const after = pads.slice(rank);
    if (before.some((p) => p < 0) || after.some((p) => p < 0)) throw new Error("negative Pad");
    const dims = x.dims.map((d, i) => d + before[i] + after[i]);
    const out = new x.v.constructor(size(dims)).fill(value);
    const is = strides(x.dims);
    const os = strides(dims);
    const n = size(x.dims);
    for (let i = 0; i < n; i++) {
      let r = i;
      let dst = 0;
      for (let a = 0; a < rank; a++) {
        const c = Math.floor(r / is[a]);
        r -= c * is[a];
        dst += (c + before[a]) * os[a];
      }
      out[dst] = x.v[i];
    }
    return tensor(dims, out, x.t);
  }

  function reshape(x, shape, allowzero) {
    const dims = shape.map((d, i) => (d === 0 && !allowzero ? x.dims[i] : d));
    const known = dims.reduce((a, d) => (d === -1 ? a : a * d), 1);
    const n = size(x.dims);
    return tensor(
      dims.map((d) => (d === -1 ? n / known : d)),
      x.v,
      x.t,
    );
  }

  // ---- compute ops -----------------------------------------------------------------------------
  // 1-D convolution, NCW, group 1, as im2col + dot products: colT[t] holds the C*K inputs
  // under output step t, contiguous like the weight rows w[m] = (c, k), so each output is one
  // long dot product; four output channels share every colT load.
  function conv1d(x, w, b, at) {
    const [N, C, W] = x.dims;
    const [M, Cw, K] = w.dims;
    if (N !== 1 || Cw !== C || (at.group ?? 1) !== 1) throw new Error("Conv: only N=1, group=1");
    const s = (at.strides ?? [1])[0];
    const d = (at.dilations ?? [1])[0];
    const [p0, p1] = at.pads ?? [0, 0];
    const Wo = Math.floor((W + p0 + p1 - d * (K - 1) - 1) / s) + 1;
    const Q = C * K;
    const col = new Float32Array(Wo * Q);
    const xv = x.v;
    for (let t = 0; t < Wo; t++)
      for (let c = 0; c < C; c++)
        for (let k = 0; k < K; k++) {
          const j = t * s + k * d - p0;
          if (j >= 0 && j < W) col[t * Q + c * K + k] = xv[c * W + j];
        }
    const wv = w.v;
    const bv = b ? b.v : null;
    const out = new Float32Array(M * Wo);
    let m = 0;
    for (; m + 4 <= M; m += 4) {
      const w0 = m * Q;
      const w1 = w0 + Q;
      const w2 = w1 + Q;
      const w3 = w2 + Q;
      let t = 0;
      for (; t + 2 <= Wo; t += 2) {
        const c0 = t * Q;
        const c1 = c0 + Q;
        let a0 = 0, a1 = 0, a2 = 0, a3 = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0;
        for (let q = 0; q < Q; q++) {
          const x0 = col[c0 + q];
          const x1 = col[c1 + q];
          const v0 = wv[w0 + q];
          const v1 = wv[w1 + q];
          const v2 = wv[w2 + q];
          const v3 = wv[w3 + q];
          a0 += x0 * v0;
          a1 += x0 * v1;
          a2 += x0 * v2;
          a3 += x0 * v3;
          b0 += x1 * v0;
          b1 += x1 * v1;
          b2 += x1 * v2;
          b3 += x1 * v3;
        }
        const z0 = bv ? bv[m] : 0, z1 = bv ? bv[m + 1] : 0, z2 = bv ? bv[m + 2] : 0, z3 = bv ? bv[m + 3] : 0;
        out[m * Wo + t] = a0 + z0;
        out[(m + 1) * Wo + t] = a1 + z1;
        out[(m + 2) * Wo + t] = a2 + z2;
        out[(m + 3) * Wo + t] = a3 + z3;
        out[m * Wo + t + 1] = b0 + z0;
        out[(m + 1) * Wo + t + 1] = b1 + z1;
        out[(m + 2) * Wo + t + 1] = b2 + z2;
        out[(m + 3) * Wo + t + 1] = b3 + z3;
      }
      for (; t < Wo; t++)
        for (let r = 0; r < 4; r++) {
          let acc = 0;
          for (let q = 0; q < Q; q++) acc += col[t * Q + q] * wv[(m + r) * Q + q];
          out[(m + r) * Wo + t] = acc + (bv ? bv[m + r] : 0);
        }
    }
    for (; m < M; m++)
      for (let t = 0; t < Wo; t++) {
        let a = 0;
        for (let q = 0; q < Q; q++) a += col[t * Q + q] * wv[m * Q + q];
        out[m * Wo + t] = a + (bv ? bv[m] : 0);
      }
    return tensor([1, M, Wo], out);
  }

  // numpy matmul for rank >= 2 with batch broadcasting
  function matmul(a, b) {
    const ad = a.dims.length === 1 ? [1, a.dims[0]] : a.dims;
    const bd = b.dims.length === 1 ? [b.dims[0], 1] : b.dims;
    const [n, k] = ad.slice(-2);
    const [k2, m] = bd.slice(-2);
    if (k !== k2) throw new Error(`MatMul ${ad} x ${bd}`);
    const ab = ad.slice(0, -2);
    const bb = bd.slice(0, -2);
    const rank = Math.max(ab.length, bb.length);
    const pa = new Array(rank - ab.length).fill(1).concat(ab);
    const pb = new Array(rank - bb.length).fill(1).concat(bb);
    const batch = pa.map((x, i) => Math.max(x, pb[i]));
    const nb = size(batch);
    const out = new Float32Array(nb * n * m);
    const bs = strides(batch);
    const sa = strides(pa);
    const sb = strides(pb);
    const row = new Float64Array(m);
    for (let i = 0; i < nb; i++) {
      let r = i;
      let ia = 0;
      let ib = 0;
      for (let x = 0; x < rank; x++) {
        const c = Math.floor(r / bs[x]);
        r -= c * bs[x];
        if (pa[x] !== 1) ia += c * sa[x];
        if (pb[x] !== 1) ib += c * sb[x];
      }
      const ao = ia * n * k;
      const bo = ib * k * m;
      for (let p = 0; p < n; p++) {
        row.fill(0);
        for (let q = 0; q < k; q++) {
          const av = a.v[ao + p * k + q];
          if (av === 0) continue;
          const bq = bo + q * m;
          for (let j = 0; j < m; j++) row[j] += av * b.v[bq + j];
        }
        out.set(row, (i * n + p) * m);
      }
    }
    let dims = batch.concat([n, m]);
    if (a.dims.length === 1) dims = dims.slice(0, -2).concat([m]);
    else if (b.dims.length === 1) dims = dims.slice(0, -1);
    return tensor(dims, out);
  }

  function logSoftmax(x, axis) {
    const rank = x.dims.length;
    const a = axisOf(axis ?? -1, rank);
    if (a !== rank - 1) throw new Error("LogSoftmax: last axis only");
    const C = x.dims[a];
    const rows = size(x.dims) / C;
    const out = new Float32Array(x.v.length);
    for (let r = 0; r < rows; r++) {
      let mx = -Infinity;
      for (let c = 0; c < C; c++) mx = Math.max(mx, x.v[r * C + c]);
      let s = 0;
      for (let c = 0; c < C; c++) s += Math.exp(x.v[r * C + c] - mx);
      const l = mx + Math.log(s);
      for (let c = 0; c < C; c++) out[r * C + c] = x.v[r * C + c] - l;
    }
    return tensor(x.dims, out);
  }

  function cumsum(x, axis, at) {
    const rank = x.dims.length;
    const a = axisOf(axis, rank);
    const dims = x.dims;
    const inner = size(dims.slice(a + 1));
    const outer = size(dims.slice(0, a));
    const L = dims[a];
    const out = new x.v.constructor(x.v.length);
    const rev = !!at.reverse;
    const excl = !!at.exclusive;
    for (let o = 0; o < outer; o++)
      for (let i = 0; i < inner; i++) {
        let s = 0;
        for (let step = 0; step < L; step++) {
          const l = rev ? L - 1 - step : step;
          const at = (o * L + l) * inner + i;
          if (excl) {
            out[at] = s;
            s += x.v[at];
          } else {
            s += x.v[at];
            out[at] = s;
          }
        }
      }
    return tensor(dims, out, x.t);
  }

  const castTo = { 1: "f", 6: "i", 7: "i", 9: "b", 11: "f" };
  function cast(x, to) {
    const t = castTo[to];
    if (!t) throw new Error(`Cast to ${to}`);
    if (t === x.t) return x;
    const n = x.v.length;
    const out = t === "f" ? new Float32Array(n) : t === "i" ? new Float64Array(n) : new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = t === "i" ? Math.trunc(x.v[i]) : t === "b" ? (x.v[i] ? 1 : 0) : x.v[i];
    return tensor(x.dims.slice(), out, t);
  }

  const OPS = {
    Add: (i) => broadcast([i[0], i[1]], (a, b) => a + b),
    Sub: (i) => broadcast([i[0], i[1]], (a, b) => a - b),
    Mul: (i) => broadcast([i[0], i[1]], (a, b) => a * b),
    Div: (i) => broadcast([i[0], i[1]], i[0].t === "i" ? (a, b) => Math.trunc(a / b) : (a, b) => a / b),
    Greater: (i) => broadcast([i[0], i[1]], (a, b) => (a > b ? 1 : 0), "b"),
    Less: (i) => broadcast([i[0], i[1]], (a, b) => (a < b ? 1 : 0), "b"),
    Where: (i) => {
      const r = broadcast([i[0], i[1], i[2]], (c, a, b) => (c ? a : b), i[1].t);
      return r;
    },
    Sqrt: (i) => broadcast([i[0]], Math.sqrt),
    Sin: (i) => broadcast([i[0]], Math.sin),
    Cos: (i) => broadcast([i[0]], Math.cos),
    Atan: (i) => broadcast([i[0]], Math.atan),
    Erf: (i) => broadcast([i[0]], erf),
    Softplus: (i) => broadcast([i[0]], (x) => (x > 20 ? x : Math.log1p(Math.exp(x)))),
    Cast: (i, at) => cast(i[0], at.to),
    Gather: (i, at) => gather(i[0], i[1], at.axis ?? 0),
    Slice: (i) => slice(i[0], ints(i[1]), ints(i[2]), i[3] && ints(i[3]), i[4] && ints(i[4])),
    Concat: (i, at) => concat(i, at.axis),
    Reshape: (i, at) => reshape(i[0], ints(i[1]), at.allowzero),
    Transpose: (i, at) => transpose(i[0], at.perm),
    Unsqueeze: (i) => {
      const axes = ints(i[1]);
      const rank = i[0].dims.length + axes.length;
      const set = new Set(axes.map((a) => axisOf(a, rank)));
      const dims = [];
      let k = 0;
      for (let a = 0; a < rank; a++) dims.push(set.has(a) ? 1 : i[0].dims[k++]);
      return tensor(dims, i[0].v, i[0].t);
    },
    Pad: (i, at) => {
      if ((at.mode ?? "constant") !== "constant") throw new Error("Pad: constant only");
      return pad(i[0], ints(i[1]), i[2] ? i[2].v[0] : 0);
    },
    ConstantOfShape: (i, at, g) => {
      const dims = ints(i[0]);
      const val = at.value ? g.consts.get(at.value.tensor) : tensor([1], new Float32Array([0]));
      const out = new val.v.constructor(size(dims)).fill(val.v[0]);
      return tensor(dims, out, val.t);
    },
    CumSum: (i, at) => cumsum(i[0], Number(i[1].v[0]), at),
    Conv: (i, at) => conv1d(i[0], i[1], i[2], at),
    MatMul: (i) => matmul(i[0], i[1]),
    LogSoftmax: (i, at) => logSoftmax(i[0], at.axis),
  };

  // Build a runnable model. `varying` names the inputs that change per call (the swipe);
  // everything that depends only on other inputs is cached until those inputs change.
  function createModel(buffer, varying = ["features"]) {
    const g = load(buffer);
    const { nodes } = g.header;
    for (const n of nodes) if (!OPS[n.op]) throw new Error(`unsupported op ${n.op}`);
    const dynamic = new Set(varying);
    const isDynamic = nodes.map((n) => {
      const d = n.in.some((x) => dynamic.has(x));
      if (d) n.out.forEach((o) => dynamic.add(o));
      return d;
    });
    let cache = null;
    let cacheKey = null;
    return {
      inputs: g.header.inputs,
      outputs: g.header.outputs,
      // inputs: {name: {dims, data, type?}}; typed arrays compared by identity for the cache
      run(inputs, wanted = g.header.outputs) {
        const key = g.header.inputs.filter((n) => !varying.includes(n)).map((n) => inputs[n].data);
        const fresh = !cacheKey || key.some((v, i) => v !== cacheKey[i]);
        const env = new Map(g.consts);
        for (const [name, t] of Object.entries(inputs)) {
          const type = t.type ?? (t.data instanceof Float32Array ? "f" : t.data instanceof Uint8Array ? "b" : "i");
          env.set(name, tensor(t.dims, t.data, type));
        }
        if (!fresh) for (const [k, v] of cache) env.set(k, v);
        const keep = fresh ? new Map() : null;
        nodes.forEach((n, idx) => {
          if (!fresh && !isDynamic[idx]) return;
          const ins = n.in.map((x) => (x === "" ? null : env.get(x)));
          const r = OPS[n.op](ins, n.attrs, g);
          env.set(n.out[0], r);
          if (keep && !isDynamic[idx]) keep.set(n.out[0], r);
        });
        if (keep) {
          cache = keep;
          cacheKey = key;
        }
        return Object.fromEntries(wanted.map((w) => [w, env.get(w)]));
      },
    };
  }

  const api = { version: VERSION, createModel, load, erf };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DeckSwipeGraph = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
