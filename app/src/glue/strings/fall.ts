/**
 * How a drawn thread of hot glue comes to lie. A cold hair of it falls at about a metre a second and has no swing left when it lands, so only
 * where it comes to rest counts: a thin springy rod under its own weight on whatever is there. It is stiff over
 *
 *     l = (E r^2 / (4 rho g))^(1/3)      some 9 mm for a hair 0.08 mm across,
 *
 * so it touches here and there, hangs over the edge of a piece of paper and between the bends it froze with, and its thick foot stands up from the
 * bead the way the nozzle left. Near the bead it is still soft as it falls (`firm`): there it gives way and lies down before
 * it is hard. Seen from above it lies along the line given; the height is what is worked out (small slopes). PURE.
 */
import { GRAVITY, RHO, STIFF } from './melt';

/**
 * Heights (mm) of its middle at points `step` mm apart. `r`: half its thickness there, mm; `firm`: how much of its cold stiffness it has, 0..1; `bent`: how it is bent by itself up and down, 1 / mm;
 * `heavy`: so many times its weight; `floor`: the top of what lies there, mm; `foot`: the height of its middle where it leaves the glue, and `rise`: how steeply it does (tangent).
 */
export function lay(step: number, r: ArrayLike<number>, bent: ArrayLike<number>, firm: ArrayLike<number>, floor: ArrayLike<number>, foot: number, rise: number, heavy = 1): Float64Array {
  const n = r.length, z = new Float64Array(n), low = Float64Array.from({ length: n }, (_, i) => floor[i] + r[i]);
  // (N and mm: stiffness E pi r^4 / 4, weight rho g pi r^2)
  const E = STIFF * 1e-6, w = heavy * RHO * 1e-9 * GRAVITY, EI = Array.from({ length: n }, (_, i) => (firm[i] * E * Math.PI * r[i] ** 4) / 4), HOLD = 1e3;
  const on = new Uint8Array(n).fill(1);
  on[0] = 0;
  // (some 20 rounds on paper; it lets go of the ground a point at a time where that is far below)
  for (let round = 0; round < n + 20; round++) {
    // energy: the sum of EI / 2 (z'' - bent)^2 + weight z, a stiff spring where it touches; its derivative is five numbers a row
    const D = Array.from({ length: 5 }, () => new Float64Array(n)), f = new Float64Array(n), at = (i: number, j: number, v: number): void => { D[j - i + 2][i] += v; };
    for (let i = 1; i < n - 1; i++) {
      const k = EI[i] / step ** 3, c = [1, -2, 1];
      for (let a = 0; a < 3; a++) { for (let b = 0; b < 3; b++) at(i - 1 + a, i - 1 + b, k * c[a] * c[b]); f[i - 1 + a] += k * c[a] * bent[i] * step * step; }
    }
    for (let i = 0; i < n; i++) f[i] -= w * Math.PI * r[i] * r[i] * step;
    // where it leaves the glue it is held, and so is the way it goes
    const big = EI[0] / step ** 3 * 1e4;
    D[2][0] += big; f[0] += big * foot;
    if (n > 1) { D[2][1] += big; f[1] += big * (foot + rise * step); }
    const s = EI.map((v) => Math.max(1e-12, v / step ** 3) * HOLD);
    for (let i = 2; i < n; i++) if (on[i]) { D[2][i] += s[i]; f[i] += s[i] * low[i]; }
    // (a band of five: eliminated from above, no pivots: it is positive definite)
    const [, , d, e, g] = D, b1 = D[1], b2 = D[0];
    for (let i = 0; i < n; i++) {
      for (const [q, sub] of [[1, b1], [2, b2]] as const) {
        if (i + q >= n) continue;
        const m = sub[i + q] / d[i];
        if (!m) continue;
        if (q === 1) { d[i + 1] -= m * e[i]; e[i + 1] -= m * g[i]; } else { b1[i + 2] -= m * e[i]; d[i + 2] -= m * g[i]; }
        f[i + q] -= m * f[i];
      }
    }
    for (let i = n - 1; i >= 0; i--) z[i] = (f[i] - (i + 1 < n ? e[i] * z[i + 1] : 0) - (i + 2 < n ? g[i] * z[i + 2] : 0)) / d[i];
    // it is held up where it would go through, and let go where it would have to be held down
    let changed = 0;
    for (let i = 2; i < n; i++) {
      const now = on[i] ? (z[i] < low[i] ? 1 : 0) : z[i] < low[i] ? 1 : 0;
      if (now !== on[i]) { on[i] = now; changed++; }
    }
    if (!changed) break;
  }
  for (let i = 1; i < n; i++) z[i] = Math.max(z[i], low[i]);
  return z;
}

/** How high a thread may stand over all that lies within so many mm of it, mm. */
const ROOF_MM = 1.6, ROOF_WITHIN = 5;
/**
 * The same, for a thread that lands on paper that stands up (a loose corner): it is laid over it while it is still soft and goes down with it,
 * where a cold rod would go on straight into the air. Pressed down harder until no part of it stands far over what is under and beside it.
 */
export function layDown(step: number, r: ArrayLike<number>, bent: ArrayLike<number>, firm: ArrayLike<number>, floor: ArrayLike<number>, foot: number, rise: number): Float64Array {
  const n = r.length, k = Math.round(ROOF_WITHIN / step), roof = Array.from({ length: n }, (_, i) => { let m = i <= k ? foot : -Infinity; for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) m = Math.max(m, floor[j]); return m + ROOF_MM; });
  let z = lay(step, r, bent, firm, floor, foot, rise);
  for (let heavy = 4; heavy <= 4096 && z.some((v, i) => v > roof[i]); heavy *= 4) z = lay(step, r, bent, firm, floor, foot, rise, heavy);
  return z;
}
