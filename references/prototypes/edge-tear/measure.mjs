/** Line statistics shared by the photo tracing and the prototype (same windows, in samples). */
export const mean = (a) => { let s = 0; for (const v of a) s += v; return s / a.length; };
export const sd = (a) => { const m = mean(a); let s = 0; for (const v of a) s += (v - m) ** 2; return Math.sqrt(s / a.length); };
export const corr = (a, b) => { const p = mean(a), q = mean(b); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - p) * (b[i] - q); return s / a.length / (sd(a) * sd(b) || 1); };
export const smooth = (a, r) => Array.from(a, (_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - r); k <= Math.min(a.length - 1, i + r); k++) { s += a[k]; n++; } return s / n; });
export const hurst = (a, l0, l1) => {
  const X = [], Y = [];
  for (let l = l0; l <= l1; l = Math.max(l + 1, Math.round(l * 1.35))) { let s = 0, n = 0; for (let i = 0; i + l < a.length; i++) { s += (a[i + l] - a[i]) ** 2; n++; } X.push(Math.log(l)); Y.push(0.5 * Math.log(s / n)); }
  const mx = mean(X), my = mean(Y); let u = 0, v = 0;
  X.forEach((x, i) => { u += (x - mx) * (Y[i] - my); v += (x - mx) ** 2; });
  return u / v;
};
/** Two lines (outer, inner), one sample per 0.1 mm / per pixel. */
export function twoLines(o, i) {
  const w = Array.from(o, (v, k) => v - i[k]), R = 20, hp = (a) => { const s = smooth(a, R); return Array.from(a, (v, k) => v - s[k]); };
  const ws = smooth(w, 3); let half = 0;
  for (let l = 1; l < w.length / 2; l++) if (corr(ws.slice(0, -l), ws.slice(l)) < 0.5) { half = l; break; }
  const r = (v) => +v.toFixed(2);
  return { mean: r(mean(w)), cv: r(sd(w) / Math.abs(mean(w))), coarse: r(corr(smooth(o, R), smooth(i, R))), fine: r(corr(hp(o), hp(i))), Ho: r(hurst(o, 2, 12)), Hi: r(hurst(i, 2, 12)), half, fineSd: r(sd(hp(o))), shows: r(w.filter((v) => v > 0).length / w.length) };
}/** Follow a bright band column by column in a grey picture; guide = rough centre line. Where no core shows, width 0. */
export function traceBand(g, w, h, guide, T = 110) {
  const top = [], bot = [];
  for (let x = 0; x < Math.min(w, guide.length); x++) {
    let best = null;
    const c = guide[x], v = (y) => g[y * w + x];
    for (let y = Math.max(1, Math.round(c - 30)); y < Math.min(h - 1, c + 30); y++) {
      if (v(y) < T) continue;
      const a = y;
      while (y < h - 2 && v(y) >= T) y++;
      const b = y - 1, score = (c < a ? a - c : c > b ? c - b : 0) - 0.6 * Math.min(20, b - a + 1);
      if (!best || score < best.score) best = { a, b, score };
    }
    const edge = (p, q) => p + ((T - v(p)) / (v(q) - v(p) || 1)) * (q - p);
    if (best) { top.push(edge(best.a - 1, best.a)); bot.push(edge(best.b + 1, best.b)); }
    else { top.push(top.at(-1) ?? c); bot.push(top.at(-1)); }
  }
  return { top, bot };
}