// A finger's path through key centers in pixels: curved (Catmull-Rom), ~125 points a second, each key missed a little.
exports.swipe = (keys, { slop = 0, seed = 1 } = {}) => {
  let s = seed;
  const rand = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
  const at = keys.map((k) => ({ x: k.x + gauss() * slop * k.w, y: k.y + gauss() * slop * k.h }));
  if (at.length === 1) at.push(at[0]);
  const p = [at[0], ...at, at[at.length - 1]];
  const curve = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const out = [];
  let t = 0;
  for (let i = 0; i + 3 < p.length; i++) {
    const steps = Math.max(5, Math.round(Math.hypot(p[i + 2].x - p[i + 1].x, p[i + 2].y - p[i + 1].y) / 12));
    for (let k = 0; k < steps; k++, t += 8) out.push({ x: curve(p[i].x, p[i + 1].x, p[i + 2].x, p[i + 3].x, k / steps), y: curve(p[i].y, p[i + 1].y, p[i + 2].y, p[i + 3].y, k / steps), t });
  }
  out.push({ ...at[at.length - 1], t });
  return out;
};
