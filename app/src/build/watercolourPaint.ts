/**
 * A picture painted in watercolour (owner, 21 Dec: "the water color needs work to be more realistic"; the fox in
 * references/29-watercolour). The photo is only the model: nothing of it reaches the sheet except shapes and colours.
 *
 * The sheet starts white and is painted the way a painter does it, light to dark:
 *  1. plan: find the subject, choose a few colours, and split the tones so that the lightest part stays bare paper;
 *  2. first wash: large areas of light local colour, wet or dry against each other (dry ones leave a sliver of paper), and one
 *     or two loose background washes that end before the edge of the sheet;
 *  3. two smaller, darker layers on top, a little out of register;
 *  4. a few accents with a fine brush (eyes, nose, the deepest shadows).
 * Each area is a transparent glaze: absorbances add up over the paper colour. Pigment pools in a thin rim where a wash dried,
 * settles in the paper's hollows, drifts inside the wash, and is pushed aside by backruns.
 *
 * The plan is made on a coarse grid in millimetres, so the viewport and the export get the same painting; only the evaluation
 * runs per pixel. Deterministic by seed. Skill: few colours, too much water and runs at Daycare; reserved whites at Master;
 * flawless at God-like.
 */
import type { InkBleed } from '../model/papers';
import { boxMean, clamp01, lattice, smooth, valueNoise } from './watercolourNoise';

export interface PaintJob {
  /** RGBA tile; alpha is left alone */
  data: Uint8ClampedArray;
  w: number;
  h: number;
  /** the tile's top-left in the piece frame (px) */
  ox: number;
  oy: number;
  pxPerMm: number;
  seed: number;
  paperRgb: [number, number, number];
  p: InkBleed;
  /** ladder skill 0..1 */
  skill: number;
  /** where the picture is, in the piece frame; absent = everywhere */
  mask?: { width: number; height: number; data: ArrayLike<number> };
  /** a whole rectangular picture: it has a background and ends before the edge of its sheet. false = cut out along the mask */
  whole: boolean;
}

interface Layer {
  /** interleaved [coverage field, kr, kg, kb] on the plan grid */
  f: Float32Array;
  /** blur of the coverage field (mm): turns it into a distance */
  sigma: number;
  dx: number;
  dy: number;
  /** 0..1 how much of its outline is soft */
  wet: number;
  rim: number;
  gap: number;
  dry: number;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Value of a per-level row at ladder skill s (0, .25, .5, .75, 1). */
function bySkill(s: number, row: readonly [number, number, number, number, number]): number {
  const t = clamp01(s) * 4, i = Math.min(3, Math.floor(t));
  return lerp(row[i], row[i + 1], t - i);
}

/** Blurred step (0..1) -> distance to the outline in units of the blur's sigma. */
const DIST = (() => {
  const N = 1024, t = new Float32Array(N + 2);
  const cdf = (x: number): number => {
    const z = Math.abs(x) / Math.SQRT2, u = 1 / (1 + 0.3275911 * z);
    const e = 1 - ((((1.061405429 * u - 1.453152027) * u + 1.421413741) * u - 0.284496736) * u + 0.254829592) * u * Math.exp(-z * z);
    return x >= 0 ? 0.5 + e / 2 : 0.5 - e / 2;
  };
  for (let i = 0; i <= N + 1; i++) {
    let a = -3, b = 3;
    for (let k = 0; k < 24; k++) {
      const m = (a + b) / 2;
      if (cdf(m) < i / N) a = m;
      else b = m;
    }
    t[i] = (a + b) / 2;
  }
  return t;
})();

/** The plan grid: q cells per mm. */
class Grid {
  readonly tmp: Float32Array;
  readonly n: number;
  constructor(readonly w: number, readonly h: number, readonly q: number) {
    this.n = w * h;
    this.tmp = new Float32Array(this.n);
  }
  make(): Float32Array {
    return new Float32Array(this.n);
  }
  /** gaussian (two box passes), sigma in mm, in place */
  blur(a: Float32Array, sigmaMm: number): Float32Array {
    const s = sigmaMm * this.q;
    const r = Math.round(Math.sqrt(1.5 * s * s + 0.25) - 0.5);
    if (r < 1) return a;
    boxMean(a, this.tmp, a, this.w, this.h, r);
    boxMean(a, this.tmp, a, this.w, this.h, r);
    return a;
  }
}

/** Drops islands and fills holes smaller than these areas (cells). */
function tidy(m: Uint8Array, w: number, h: number, minIsland: number, minHole: number): void {
  const n = w * h, seen = new Uint8Array(n), st = new Int32Array(n);
  for (let s = 0; s < n; s++) {
    if (seen[s]) continue;
    const v = m[s], lim = v ? minIsland : minHole;
    let top = 0, count = 0;
    st[top++] = s;
    seen[s] = 1;
    // a queue in one array: visited cells stay at the front, so it is also the list of members
    while (count < top) {
      const c = st[count++], x = c % w;
      if (x > 0 && !seen[c - 1] && m[c - 1] === v) { seen[c - 1] = 1; st[top++] = c - 1; }
      if (x < w - 1 && !seen[c + 1] && m[c + 1] === v) { seen[c + 1] = 1; st[top++] = c + 1; }
      if (c >= w && !seen[c - w] && m[c - w] === v) { seen[c - w] = 1; st[top++] = c - w; }
      if (c < n - w && !seen[c + w] && m[c + w] === v) { seen[c + w] = 1; st[top++] = c + w; }
    }
    if (count < lim) for (let i = 0; i < count; i++) m[st[i]] = v ? 0 : 1;
  }
}

/** Colour histogram (10 x 10 x 10 bins) spread a little to its neighbours. */
function smear(H: Float32Array): Float32Array {
  const o = new Float32Array(1000);
  for (let a = 0; a < 10; a++) {
    for (let b = 0; b < 10; b++) {
      for (let c = 0; c < 10; c++) {
        const i = a * 100 + b * 10 + c, v = H[i];
        if (v === 0) continue;
        o[i] += v;
        if (a > 0) o[i - 100] += v * 0.5;
        if (a < 9) o[i + 100] += v * 0.5;
        if (b > 0) o[i - 10] += v * 0.3;
        if (b < 9) o[i + 10] += v * 0.3;
        if (c > 0) o[i - 1] += v * 0.3;
        if (c < 9) o[i + 1] += v * 0.3;
      }
    }
  }
  return o;
}

/**
 * The subject of a photo without a cut-out mask: what differs in colour from the rim of the picture, is in focus and sits near
 * the middle. A few rounds of colour histograms (GrabCut without the graph) on a small grid. Null = no clear subject.
 */
export function estimateSubject(R: Float32Array, G: Float32Array, B: Float32Array, w: number, h: number): Float32Array | null {
  const N = 72, s = Math.max(1, Math.max(w, h) / N);
  const gw = Math.max(4, Math.round(w / s)), gh = Math.max(4, Math.round(h / s)), n = gw * gh;
  const bin = new Int16Array(n), sharp = new Float32Array(n), prior = new Float32Array(n), p = new Float32Array(n), tmp = new Float32Array(n);
  const slot = (v: number): number => Math.min(9, Math.max(0, Math.floor(v * 10)));
  const binOf = (r: number, g: number, b: number): number => slot(0.3 * r + 0.59 * g + 0.11 * b) * 100 + slot(0.5 + (r - g) * 1.6) * 10 + slot(0.5 + ((r + g) / 2 - b) * 1.2);
  let llr = new Float32Array(1000);
  const hue = new Float32Array(n * 3);
  let sMean = 0;
  for (let j = 0; j < gh; j++) {
    for (let i = 0; i < gw; i++) {
      const x0 = Math.min(w - 1, Math.floor((i * w) / gw)), x1 = Math.min(w, Math.max(x0 + 1, Math.floor(((i + 1) * w) / gw)));
      const y0 = Math.min(h - 1, Math.floor((j * h) / gh)), y1 = Math.min(h, Math.max(y0 + 1, Math.floor(((j + 1) * h) / gh)));
      let r = 0, g = 0, b = 0, c = 0, d = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const k = y * w + x;
          r += R[k];
          g += G[k];
          b += B[k];
          if (x + 1 < w) d += Math.abs(G[k + 1] - G[k]);
          if (y + 1 < h) d += Math.abs(G[k + w] - G[k]);
          c++;
        }
      }
      const k = j * gw + i;
      r /= c;
      g /= c;
      b /= c;
      bin[k] = binOf(r, g, b);
      const l = 0.3 * r + 0.59 * g + 0.11 * b;
      hue.set([0.45 * l, r - g, 0.8 * ((r + g) / 2 - b)], k * 3);
      sharp[k] = Math.sqrt(d / c);
      sMean += sharp[k];
      const u = (i + 0.5) / gw - 0.5, v = (j + 0.5) / gh - 0.54;
      prior[k] = 2.2 - 11 * (u * u + v * v * 0.8);
      // the rim of the picture is background, except below: subjects usually stand on the lower edge
      if (i < 3 || i >= gw - 3 || j < 2) prior[k] -= 2;
    }
  }
  sMean /= n;
  boxMean(sharp, tmp, sharp, gw, gh, 1);
  for (let k = 0; k < n; k++) p[k] = 1 / (1 + Math.exp(-prior[k]));
  // how much colour changes on the way in from the rim, against the way out from the middle: a floor or a wall is one walk
  const walk = (start: (k: number) => boolean): Float32Array => {
    const d = new Float32Array(n);
    for (let k = 0; k < n; k++) d[k] = start(k) ? 0 : 1e6;
    const via = (k: number, e: number): void => {
      const c = Math.abs(hue[k * 3] - hue[e * 3]) + Math.abs(hue[k * 3 + 1] - hue[e * 3 + 1]) + Math.abs(hue[k * 3 + 2] - hue[e * 3 + 2]);
      const v = d[e] + 0.004 + Math.max(0, c - 0.012);
      if (v < d[k]) d[k] = v;
    };
    for (let t = 0; t < 6; t++) {
      for (let k = 0; k < n; k++) {
        if (k % gw > 0) via(k, k - 1);
        if (k >= gw) via(k, k - gw);
      }
      for (let k = n - 1; k >= 0; k--) {
        if (k % gw < gw - 1) via(k, k + 1);
        if (k < n - gw) via(k, k + gw);
      }
    }
    return d;
  };
  const inward = walk((k) => k < gw || (k < 0.62 * n && (k % gw < 1 || k % gw >= gw - 1))), outward = walk((k) => prior[k] > 2);
  for (let k = 0; k < n; k++) prior[k] += 2.6 * ((inward[k] - outward[k]) / (inward[k] + outward[k] + 0.02));
  for (let it = 0; it < 8; it++) {
    const hf = new Float32Array(1000), hb = new Float32Array(1000);
    let nf = 0, nb = 0;
    for (let k = 0; k < n; k++) {
      const i = k % gw, side = i < 4 || i >= gw - 4 || k < 3 * gw ? 3 : 1;
      hf[bin[k]] += p[k];
      hb[bin[k]] += side * (1 - p[k]);
      nf += p[k];
      nb += side * (1 - p[k]);
    }
    const F = smear(hf), Q = smear(hb);
    llr = F.map((v, i) => Math.max(-2.5, Math.min(2.5, Math.log((v / (nf + 1) + 1e-4) / (Q[i] / (nb + 1) + 1e-4)))));
    for (let k = 0; k < n; k++) {
      p[k] = llr[bin[k]] + 1.1 * Math.max(-1.2, Math.min(1.2, sharp[k] / (sMean + 1e-6) - 1)) + (it < 2 ? 0.7 : 0.4) * prior[k];
    }
    boxMean(p, tmp, p, gw, gh, 1);
    boxMean(p, tmp, p, gw, gh, 1);
    for (let k = 0; k < n; k++) p[k] = 1 / (1 + Math.exp(-1.6 * p[k]));
  }
  const m = new Uint8Array(n);
  for (let k = 0; k < n; k++) m[k] = p[k] > 0.5 ? 1 : 0;
  tidy(m, gw, gh, n * 0.04, n * 0.03);
  let area = 0;
  for (let k = 0; k < n; k++) {
    area += m[k];
    p[k] = m[k] ? Math.max(0.5, p[k]) : Math.min(0.5, p[k]);
  }
  if (area < 0.08 * n || area > 0.86 * n) return null;
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const gy = Math.min(gh - 1, Math.max(0, ((y + 0.5) * gh) / h - 0.5)), j0 = Math.floor(gy), j1 = Math.min(gh - 1, j0 + 1), fy = gy - j0;
    for (let x = 0; x < w; x++) {
      const gx = Math.min(gw - 1, Math.max(0, ((x + 0.5) * gw) / w - 0.5)), i0 = Math.floor(gx), i1 = Math.min(gw - 1, i0 + 1), fx = gx - i0;
      out[y * w + x] = lerp(lerp(p[j0 * gw + i0], p[j0 * gw + i1], fx), lerp(p[j1 * gw + i0], p[j1 * gw + i1], fx), fy);
    }
  }
  // the coarse answer decides which part of the picture, the colours decide where exactly it ends
  const fine = new Float32Array(w * h), t = new Float32Array(w * h), rad = Math.max(1, Math.round(s / 3));
  for (let i = 0; i < fine.length; i++) fine[i] = llr[binOf(R[i], G[i], B[i])];
  boxMean(fine, t, fine, w, h, rad);
  boxMean(fine, t, fine, w, h, rad);
  const near = out.slice();
  boxMean(near, t, near, w, h, Math.round(1.6 * s));
  for (let i = 0; i < fine.length; i++) {
    const v = Math.min(0.995, Math.max(0.005, out[i])), rim = 1 - Math.abs(2 * near[i] - 1);
    out[i] = 1 / (1 + Math.exp(-(Math.log(v / (1 - v)) + 1.5 * smooth(0.05, 0.5, rim) * fine[i])));
  }
  const whole = new Uint8Array(w * h);
  for (let i = 0; i < whole.length; i++) whole[i] = out[i] > 0.5 ? 1 : 0;
  tidy(whole, w, h, w * h * 0.03, w * h * 0.03);
  for (let i = 0; i < whole.length; i++) out[i] = whole[i] ? Math.max(0.6, out[i]) : Math.min(0.4, out[i]);
  return out;
}

/** Guided filter of `src` by `guide` (radius in cells): snaps soft shapes to the picture's edges, or flattens texture. */
function guided(g: Grid, guide: Float32Array, src: Float32Array, r: number, eps: number): Float32Array {
  const { n, w, h, tmp } = g;
  const mI = g.make(), mP = g.make(), a = g.make(), b = g.make();
  for (let i = 0; i < n; i++) {
    a[i] = guide[i] * guide[i];
    b[i] = guide[i] * src[i];
  }
  boxMean(guide, tmp, mI, w, h, r);
  boxMean(src, tmp, mP, w, h, r);
  boxMean(a, tmp, a, w, h, r);
  boxMean(b, tmp, b, w, h, r);
  for (let i = 0; i < n; i++) {
    a[i] = (b[i] - mI[i] * mP[i]) / (Math.max(0, a[i] - mI[i] * mI[i]) + eps * eps);
    b[i] = mP[i] - a[i] * mI[i];
  }
  boxMean(a, tmp, a, w, h, r);
  boxMean(b, tmp, b, w, h, r);
  for (let i = 0; i < n; i++) b[i] += a[i] * guide[i];
  return b;
}

/** A child's paintbox. */
const POSTER: readonly (readonly [number, number, number])[] = [
  [214, 60, 48], [232, 176, 40], [58, 146, 84], [44, 110, 190], [150, 92, 56], [92, 88, 100],
];

/**
 * Absorbance of a colour (0..1 channels) scaled to luminance 1, written to out[0..2]. clean = how much of its grey part is left
 * out; greys are mixed from a brown and a blue (cool 0..1), never from black.
 */
function pigment(r: number, g: number, b: number, clean: number, cool: number, out: Float32Array): void {
  let kr = -Math.log(Math.max(0.03, r)), kg = -Math.log(Math.max(0.03, g)), kb = -Math.log(Math.max(0.03, b));
  const lo = Math.min(kr, kg, kb), hi = Math.max(kr, kg, kb);
  const t = 0.75 * clamp01(1 - (hi - lo) / (0.5 * hi + 0.12));
  // greens are mixed, never straight from the tube: they keep their grey part
  const green = smooth(0.1, 0.4, (Math.min(kr, kb) - kg) / (hi + 0.02));
  const c = clean * (1 - 0.9 * green), dull = 0.02 + 0.13 * green;
  kr -= c * lo;
  kg -= c * lo;
  kb -= c * lo;
  let l = 0.3 * kr + 0.59 * kg + 0.11 * kb + 1e-4;
  kr = lerp(kr / l, lerp(0.72, 1.36, cool), t);
  kg = lerp(kg / l, lerp(1.02, 0.94, cool), t);
  kb = lerp(kb / l, lerp(1.7, 0.42, cool), t);
  kr = lerp(kr, 1, dull);
  kg = lerp(kg, 1, dull);
  kb = lerp(kb, 1, dull);
  l = 0.3 * kr + 0.59 * kg + 0.11 * kb;
  out[0] = kr / l;
  out[1] = kg / l;
  out[2] = kb / l;
}

/** Too much water: paint that ran down from the lower edge of an area (a Daycare hand). */
function runs(m: Uint8Array, label: Uint8Array, gw: number, gh: number, q: number, U: number, count: number, seed: number): void {
  const rs = seed ^ 0x6a09e667;
  let done = 0;
  for (let t = 0; t < 80 && done < count; t++) {
    const x = Math.floor(lattice(t, 1, rs) * gw), from = Math.floor(lattice(t, 2, rs) * gh * 0.8);
    let y = from;
    while (y < gh - 1 && !(m[y * gw + x] && !m[(y + 1) * gw + x])) y++;
    if (y >= gh - 3) continue;
    const len = lerp(5, 17, lattice(t, 3, rs)) * U * q, wd = lerp(0.7, 1.15, lattice(t, 4, rs)) * U * q, k = label[y * gw + x];
    for (let j = -Math.round(2 * wd); j <= len + wd * 1.4; j++) {
      const yy = y + j;
      if (yy < 0 || yy >= gh - 1) continue;
      // a thin neck and a round drop at the end
      const u = j / len;
      const half = j > len ? wd * 1.35 * Math.sqrt(Math.max(0, 1 - ((j - len) / (wd * 1.4)) ** 2)) : wd * (u < 0.15 ? 1.6 - 4.6 * Math.max(0, u) : 0.9 + 0.45 * smooth(0.7, 1, u));
      const cx = x + 0.5 * wd * (valueNoise(yy / (3 * q * U), t, rs) - 0.5);
      for (let i = Math.max(0, Math.round(cx - half)); i <= Math.min(gw - 1, Math.round(cx + half)); i++) {
        m[yy * gw + i] = 1;
        label[yy * gw + i] = k;
      }
    }
    done++;
  }
}

/** A stroke of the fine brush: a quadratic curve in mm of the tile, with its strength 0..1. */
interface Stroke { x0: number; y0: number; x1: number; y1: number; x2: number; y2: number; s: number; thin: boolean }

/** The clearest thin lines of the picture: ridges and valleys of its lightness, followed and straightened into one curve each. */
function findStrokes(g: Grid, L: Float32Array, S: Float32Array, M: Float32Array, focus: Float32Array, count: number, U: number): Stroke[] {
  const { w, h, n, q } = g;
  const inner = g.blur(M.slice(), 1.2 * U);
  const a = g.blur(L.slice(), 0.3 * U), res = g.make(), dirX = g.make(), dirY = g.make();
  const d = Math.max(1, Math.round(0.3 * U * q));
  for (let y = d; y < h - d; y++) {
    for (let x = d; x < w - d; x++) {
      const i = y * w + x;
      if (inner[i] < 0.97 || S[i] < 0.12) continue;
      const xx = a[i - d] + a[i + d] - 2 * a[i], yy = a[i - d * w] + a[i + d * w] - 2 * a[i];
      const xy = (a[i + d * w + d] + a[i - d * w - d] - a[i + d * w - d] - a[i - d * w + d]) / 4;
      const tr = (xx + yy) / 2, de = Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
      // the strong curvature runs across the line; a blob has two and is no line
      const big = tr >= 0 ? tr + de : tr - de, small = tr >= 0 ? tr - de : tr + de;
      const line = Math.abs(big) - 1.6 * Math.abs(small);
      if (line <= 0.012) continue;
      res[i] = big > 0 ? line : -line;
      const th = 0.5 * Math.atan2(2 * xy, xx - yy) + (tr >= 0 ? Math.PI / 2 : 0);
      dirX[i] = Math.cos(th);
      dirY[i] = Math.sin(th);
    }
  }
  const seeds: number[] = [];
  for (let y = d + 1; y < h - d - 1; y += 2) for (let x = d + 1; x < w - d - 1; x += 2) if (Math.abs(res[y * w + x]) > 0.03 && S[y * w + x] > 0.5) seeds.push(y * w + x);
  seeds.sort((i, j) => Math.abs(res[j]) - Math.abs(res[i]) || i - j);
  const used = new Uint8Array(n), out: (Stroke & { score: number })[] = [];
  const clear = Math.max(1, Math.round(0.9 * U * q));
  for (const s of seeds.slice(0, 4000)) {
    if (used[s]) continue;
    const sign = res[s] > 0 ? 1 : -1, floor = Math.abs(res[s]) * 0.3;
    const side: number[][][] = [[], []];
    let sum = 0, cnt = 0;
    for (let k = 0; k < 2; k++) {
      let x = s % w, y = Math.floor(s / w), vx = dirX[s] * (k ? -1 : 1), vy = dirY[s] * (k ? -1 : 1);
      for (let t = 0; t < 16 * U * q; t++) {
        x += vx;
        y += vy;
        const i = Math.round(y) * w + Math.round(x);
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1 || used[i] || res[i] * sign < floor) break;
        const c = dirX[i] * vx + dirY[i] * vy;
        if (Math.abs(c) < 0.8) break;
        vx = 0.7 * vx + 0.3 * Math.sign(c) * dirX[i];
        vy = 0.7 * vy + 0.3 * Math.sign(c) * dirY[i];
        const l = Math.hypot(vx, vy);
        vx /= l;
        vy /= l;
        side[k].push([x, y]);
        sum += Math.abs(res[i]);
        cnt++;
      }
    }
    const pts = [...side[1].reverse(), [s % w, Math.floor(s / w)], ...side[0]];
    for (const [x, y] of pts) {
      for (let v = -clear; v <= clear; v++) for (let u = -clear; u <= clear; u++) {
        const X = Math.round(x) + u, Y = Math.round(y) + v;
        if (X >= 0 && Y >= 0 && X < w && Y < h) used[Y * w + X] = 1;
      }
    }
    const len = pts.length / q;
    // a light line becomes a thin dark one (whiskers), if it is long
    if (len < (sign > 0 ? 2.2 : 5.5) * U || cnt === 0) continue;
    const A = pts[0], C = pts[pts.length - 1], B = pts[pts.length >> 1];
    out.push({
      x0: A[0] / q, y0: A[1] / q, x2: C[0] / q, y2: C[1] / q,
      x1: (2 * B[0] - (A[0] + C[0]) / 2) / q, y1: (2 * B[1] - (A[1] + C[1]) / 2) / q,
      s: Math.min(1, (sum / cnt) * 9), thin: sign < 0, score: (sum / cnt) * Math.sqrt(len) * (sign > 0 ? 1 : 0.8) * (0.08 + focus[s]),
    });
  }
  return out.sort((i, j) => j.score - i.score).slice(0, count);
}

/** The strokes as coverage 0..255 per tile pixel: pressed in the middle, lifted off to a point at the end. */
function drawStrokes(list: Stroke[], w: number, h: number, ppm: number, U: number, shake: number, seed: number): Uint8Array {
  const out = new Uint8Array(w * h);
  list.forEach((c, k) => {
    const len = Math.hypot(c.x2 - c.x0, c.y2 - c.y0);
    const flip = lattice(k, 5, seed) < 0.5;
    const steps = Math.max(8, Math.ceil(len * ppm * 0.7));
    const full = (c.thin ? 0.075 : 0.15 + 0.1 * c.s) * Math.sqrt(U) * (0.8 + 0.5 * lattice(k, 6, seed));
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, t = flip ? 1 - u : u, v = 1 - t;
      const wob = shake * 0.16 * U;
      const x = (v * v * c.x0 + 2 * v * t * c.x1 + t * t * c.x2 + wob * (valueNoise((t * len) / 2.5, k, seed ^ 31) - 0.5)) * ppm;
      const y = (v * v * c.y0 + 2 * v * t * c.y1 + t * t * c.y2 + wob * (valueNoise((t * len) / 2.5, k, seed ^ 57) - 0.5)) * ppm;
      const rad = Math.max(0.35, full * ppm * (0.25 + 0.75 * smooth(0, 0.2, u)) * (1 - 0.9 * smooth(0.45, 1, u)));
      const alpha = 255 * (0.65 + 0.35 * c.s) * (1 - 0.35 * u);
      const x0 = Math.max(0, Math.floor(x - rad - 1)), x1 = Math.min(w - 1, Math.ceil(x + rad + 1));
      for (let yy = Math.max(0, Math.floor(y - rad - 1)); yy <= Math.min(h - 1, Math.ceil(y + rad + 1)); yy++) {
        for (let xx = x0; xx <= x1; xx++) {
          const cv = alpha * clamp01(rad + 0.5 - Math.hypot(xx + 0.5 - x, yy + 0.5 - y)) * Math.min(1, rad / 0.5);
          if (cv > out[yy * w + xx]) out[yy * w + xx] = cv;
        }
      }
    }
  });
  return out;
}

export function paintPicture(job: PaintJob): void {
  const { data, w, h, ox, oy, pxPerMm, paperRgb, p, mask, whole } = job;
  const seed = job.seed | 0, skill = clamp01(job.skill);
  const wmm = w / pxPerMm, hmm = h / pxPerMm;

  // ---- the picture on the plan grid ----
  const q = Math.min(pxPerMm, 8, Math.max(2.5, Math.sqrt(180000 / (wmm * hmm))));
  const g = new Grid(Math.max(2, Math.ceil(wmm * q)), Math.max(2, Math.ceil(hmm * q)), q);
  const gw = g.w, gh = g.h, n = g.n;
  const R = g.make(), G = g.make(), B = g.make(), M = g.make();
  let covered = 0;
  for (let j = 0; j < gh; j++) {
    const y0 = Math.min(h - 1, Math.round((j * h) / gh)), y1 = Math.min(h, Math.max(y0 + 1, Math.round(((j + 1) * h) / gh)));
    for (let i = 0; i < gw; i++) {
      const x0 = Math.min(w - 1, Math.round((i * w) / gw)), x1 = Math.min(w, Math.max(x0 + 1, Math.round(((i + 1) * w) / gw)));
      let r = 0, gg = 0, b = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0, k = (y * w + x0) * 4; x < x1; x++, k += 4) {
          r += data[k];
          gg += data[k + 1];
          b += data[k + 2];
        }
      }
      const k = j * gw + i, s = 1 / (255 * (x1 - x0) * (y1 - y0));
      R[k] = r * s;
      G[k] = gg * s;
      B[k] = b * s;
      M[k] = 1;
      if (mask) {
        const mx = ((x0 + x1) >> 1) + ox, my = ((y0 + y1) >> 1) + oy;
        M[k] = mx >= 0 && my >= 0 && mx < mask.width && my < mask.height ? mask.data[my * mask.width + mx] / 255 : 0;
      }
      covered += M[k];
    }
  }
  const water = Math.min(2, p.amount);
  if (mask && covered > 0) {
    const near = g.blur(M.slice(), 1.5), far = g.blur(M.slice(), 8);
    for (const P of [R, G, B]) {
      const a = g.make(), b = g.make();
      for (let i = 0; i < n; i++) a[i] = b[i] = P[i] * M[i];
      g.blur(a, 1.5);
      g.blur(b, 8);
      for (let i = 0; i < n; i++) {
        const v = near[i] > 0.02 ? a[i] / near[i] : b[i] / (far[i] + 1e-4);
        P[i] = M[i] * P[i] + (1 - M[i]) * v;
      }
    }
  }
  // the painter's brush: millimetres on an A6 sheet, smaller on a small picture
  const U = Math.min(1.5, Math.max(0.3, Math.pow(Math.max(20, covered / (q * q)) / 15500, 0.35)));
  const brush = bySkill(skill, [2.4, 1.5, 0.95, 0.75, 0.65]) * U * (0.55 + 0.45 * water);
  const L = g.make();
  for (let i = 0; i < n; i++) L[i] = 0.3 * R[i] + 0.59 * G[i] + 0.11 * B[i];
  const flatL = guided(g, L, L, Math.max(1, Math.round(1.3 * brush * q)), 0.085);

  // ---- subject ----
  let S = M;
  let open = false; // a whole picture with a clear subject: the rest is background
  // the picture inside the tile (cells): a tile has a margin around it
  let bx0 = gw, by0 = gh, bx1 = -1, by1 = -1;
  for (let i = 0; i < n; i++) {
    if (M[i] <= 0.5) continue;
    const x = i % gw, y = (i / gw) | 0;
    if (x < bx0) bx0 = x;
    if (x > bx1) bx1 = x;
    if (y < by0) by0 = y;
    if (y > by1) by1 = y;
  }
  const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;
  if (whole && bw > 8 && bh > 8) {
    const part = (P: Float32Array): Float32Array => {
      const o = new Float32Array(bw * bh);
      for (let y = 0; y < bh; y++) o.set(P.subarray((by0 + y) * gw + bx0, (by0 + y) * gw + bx0 + bw), y * bw);
      return o;
    };
    const found = estimateSubject(part(R), part(G), part(B), bw, bh);
    let e: Float32Array | null = null;
    if (found) {
      e = g.make();
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) e[y * gw + x] = found[Math.min(bh - 1, Math.max(0, y - by0)) * bw + Math.min(bw - 1, Math.max(0, x - bx0))];
    }
    if (e) {
      open = true;
      S = guided(g, L, e, Math.max(1, Math.round(2.2 * U * q)), 0.05);
      g.blur(S, 0.35 * brush);
      for (let i = 0; i < n; i++) S[i] = clamp01(S[i]);
    }
  }
  const isSub = (i: number): boolean => !open || S[i] > 0.5;

  // ---- colours ----
  const sr = g.blur(R.slice(), 0.8 * brush), sg = g.blur(G.slice(), 0.8 * brush), sb = g.blur(B.slice(), 0.8 * brush);
  const nCol = Math.round(bySkill(skill, [3, 4, 5, 6, 7])), nBack = open ? 2 : 0, K = nCol + nBack;
  const fa = g.make(), fb = g.make(), fl = g.make();
  for (let i = 0; i < n; i++) {
    fa[i] = (sr[i] - sg[i]) * 1.5;
    fb[i] = ((sr[i] + sg[i]) / 2 - sb[i]) * 1.1;
    fl[i] = (0.3 * sr[i] + 0.59 * sg[i] + 0.11 * sb[i]) * 0.4;
  }
  const label = new Uint8Array(n);
  /** k-means from far-apart starts (no randomness). */
  const cluster = (from: number, count: number, inside: (i: number) => boolean): void => {
    const idx: number[] = [];
    const st = Math.max(1, Math.floor(n / 9000));
    for (let i = 0; i < n; i += st) if (inside(i)) idx.push(i);
    if (!idx.length) return;
    const mean = [0, 0, 0];
    for (const i of idx) {
      mean[0] += fa[i] / idx.length;
      mean[1] += fb[i] / idx.length;
      mean[2] += fl[i] / idx.length;
    }
    const c: number[][] = [mean];
    const dist = (i: number, k: number): number => (fa[i] - c[k][0]) ** 2 + (fb[i] - c[k][1]) ** 2 + (fl[i] - c[k][2]) ** 2;
    const near = new Float32Array(idx.length).fill(1e9);
    while (c.length < count) {
      let bi = idx[0], bd = -1;
      for (let j = 0; j < idx.length; j++) {
        near[j] = Math.min(near[j], dist(idx[j], c.length - 1));
        if (near[j] > bd) {
          bd = near[j];
          bi = idx[j];
        }
      }
      c.push([fa[bi], fb[bi], fl[bi]]);
    }
    const best = (i: number): number => {
      let bk = 0, bd = 1e9;
      for (let k = 0; k < count; k++) {
        const d = dist(i, k);
        if (d < bd) {
          bd = d;
          bk = k;
        }
      }
      return bk;
    };
    for (let it = 0; it < 10; it++) {
      const s = c.map(() => [0, 0, 0, 0]);
      for (const i of idx) {
        const t = s[best(i)];
        t[0] += fa[i];
        t[1] += fb[i];
        t[2] += fl[i];
        t[3]++;
      }
      for (let k = 0; k < count; k++) if (s[k][3]) c[k] = [s[k][0] / s[k][3], s[k][1] / s[k][3], s[k][2] / s[k][3]];
    }
    for (let i = 0; i < n; i++) if (inside(i)) label[i] = from + best(i);
  };
  cluster(0, nCol, isSub);
  if (open) cluster(nCol, nBack, (i) => S[i] <= 0.5);
  // smooth outlines: every place takes the colour that dominates around it
  {
    const best = g.make().fill(-1), next = new Uint8Array(n), t = g.make();
    for (let k = 0; k < K; k++) {
      for (let i = 0; i < n; i++) t[i] = label[i] === k ? 1 : 0;
      g.blur(t, (k < nCol ? 0.9 : 3) * brush);
      for (let i = 0; i < n; i++) {
        if (isSub(i) === k < nCol && t[i] > best[i]) {
          best[i] = t[i];
          next[i] = k;
        }
      }
    }
    label.set(next);
  }
  // paint colour of every place: its area's own colour with a little of the local one bled into it
  const cr = g.make(), cg = g.make(), cb = g.make();
  {
    const used = new Set<number>();
    const t = [g.make(), g.make(), g.make(), g.make()];
    for (let k = 0; k < K; k++) {
      let any = 0;
      const mean = [0, 0, 0];
      for (let i = 0; i < n; i++) {
        const on = label[i] === k ? 1 : 0;
        any += on;
        t[0][i] = on * sr[i];
        t[1][i] = on * sg[i];
        t[2][i] = on * sb[i];
        t[3][i] = on;
        mean[0] += t[0][i];
        mean[1] += t[1][i];
        mean[2] += t[2][i];
      }
      if (!any) continue;
      for (let c = 0; c < 3; c++) mean[c] /= any;
      let own = 0.35;
      if (skill < 0.2) {
        // the nearest pot of poster paint
        const ml = 0.3 * mean[0] + 0.59 * mean[1] + 0.11 * mean[2];
        let bd = 1e9, pot = POSTER[0], pi = 0;
        for (let j = 0; j < POSTER.length; j++) {
          const c = POSTER[j];
          const cl = (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255;
          const d = ((mean[0] - mean[1]) * 1.8 - (c[0] - c[1]) / 255) ** 2 + (((mean[0] + mean[1]) / 2 - mean[2]) * 1.8 - ((c[0] + c[1]) / 2 - c[2]) / 255) ** 2 + 0.3 * (ml - cl) ** 2 + (used.has(j) ? 0.35 : 0);
          if (d < bd) {
            bd = d;
            pot = c;
            pi = j;
          }
        }
        used.add(pi);
        const u = clamp01((0.2 - skill) / 0.1);
        for (let c = 0; c < 3; c++) mean[c] = lerp(mean[c], pot[c] / 255, u);
        own = Math.max(own, u);
      }
      for (const a of t) g.blur(a, 2 * U);
      for (let i = 0; i < n; i++) {
        if (label[i] !== k) continue;
        const v = 1 / (t[3][i] + 1e-5);
        cr[i] = lerp(t[0][i] * v, mean[0], own);
        cg[i] = lerp(t[1][i] * v, mean[1], own);
        cb[i] = lerp(t[2][i] * v, mean[2], own);
      }
    }
  }

  // ---- slow noise on the plan grid (piece frame, mm) ----
  const px0 = ox / pxPerMm, py0 = oy / pxPerMm;
  const field = (cellMm: number, s: number): Float32Array => {
    const a = g.make();
    const f = Math.max(1, Math.floor((cellMm * q) / 6)), cw = Math.ceil(gw / f) + 2, ch = Math.ceil(gh / f) + 2, c = new Float32Array(cw * ch);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      // turned, so no wash shows the squares of the noise lattice
      const x = ((i * f) / q + px0) / cellMm, y = ((j * f) / q + py0) / cellMm;
      c[j * cw + i] = 0.8 * valueNoise(0.819 * x + 0.574 * y, 0.819 * y - 0.574 * x, seed ^ s) + 0.2 * valueNoise(1.9 * x - 0.9 * y, 1.9 * y + 0.9 * x, seed ^ s ^ 0x9e37);
    }
    for (let y = 0; y < gh; y++) {
      const j = Math.floor(y / f), fy = y / f - j;
      for (let x = 0; x < gw; x++) {
        const i = Math.floor(x / f), fx = x / f - i, k = j * cw + i;
        a[y * gw + x] = lerp(lerp(c[k], c[k + 1], fx), lerp(c[k + cw], c[k + cw + 1], fx), fy);
      }
    }
    return a;
  };
  const slow = field(17 * U, 0x510e527f), mid = field(6 * U, 0x1f83d9ab), wetF = field(8 * U, 0x5be0cd19), tone = field(11 * U, 0x71374491);

  // ---- tones ----
  // light patches: where the picture is flat the painter still leaves part of a shape thin or bare
  const local = g.make();
  for (let i = 0; i < n; i++) local[i] = Math.abs(L[i] - flatL[i]);
  g.blur(local, 5 * U);
  const wide = g.blur(flatL.slice(), 6 * U);
  const T = g.make(), W = g.make();
  let plain = 0; // how much of the subject is flat colour (a drawing)
  for (let i = 0; i < n; i++) {
    const flat = 1 - smooth(0.01, 0.045, local[i] + 0.5 * Math.abs(flatL[i] - wide[i]));
    const spread = (tone[i] - 0.5) * (0.06 + 0.22 * flat) + (mid[i] - 0.5) * 0.1 * flat;
    T[i] = flatL[i] + spread;
    if (M[i] > 0.5) plain += flat;
    // what may stay bare is what is white, not what is light: a yellow needs paint
    W[i] = 0.4 * flatL[i] + 0.6 * Math.min(sr[i], sg[i], sb[i]) + 0.8 * spread;
  }
  // in a coloured area the light patches fall anywhere, not on whichever colour happens to be the lightest, and never on a
  // small thing of its own colour (a bauble, a ribbon)
  const aa = g.blur(fa.slice(), 5 * U), ab5 = g.blur(fb.slice(), 5 * U);
  for (let k = 0; k < nCol; k++) {
    let c = 0, sum = 0;
    for (let i = 0; i < n; i++) {
      if (label[i] !== k || M[i] <= 0.5) continue;
      c++;
      sum += flatL[i];
    }
    for (let i = 0; i < n; i++) {
      if (label[i] !== k) continue;
      const chroma = Math.max(sr[i], sg[i], sb[i]) - Math.min(sr[i], sg[i], sb[i]);
      W[i] = lerp(W[i], 0.3 + 0.12 * (flatL[i] - sum / Math.max(1, c)) + 0.8 * (T[i] - flatL[i]) - 0.45 * (Math.abs(fa[i] - aa[i]) + Math.abs(fb[i] - ab5[i])), 0.85 * smooth(0.2, 0.42, chroma));
    }
  }
  const quantiles = (a: Float32Array, at: number[]): number[] => {
    const H = new Float64Array(512);
    let c = 0;
    for (let i = 0; i < n; i++) {
      if (M[i] <= 0.5 || !isSub(i)) continue;
      H[Math.min(511, Math.max(0, Math.floor((a[i] * 0.6 + 0.2) * 512)))]++;
      c++;
    }
    return at.map((f) => {
      let s = 0, k = 0;
      while (k < 511 && s + H[k] < f * c) s += H[k++];
      return ((k + 0.5) / 512 - 0.2) / 0.6;
    });
  };
  const drawing = smooth(0.35, 0.8, plain / Math.max(1, covered));
  const bare = bySkill(skill, [0.12, 0.16, 0.22, 0.27, 0.27]) * lerp(1, 0.5, drawing);
  const cut = quantiles(T, [1 - bare, lerp(0.5, 0.34, drawing), lerp(0.21, 0.07, drawing)]);
  // white things stay paper, and a pale picture is not forced dark
  const white = Math.min(0.8, Math.max(0.2, quantiles(W, [1 - bare])[0]));
  cut[0] = Math.min(0.93, Math.max(cut[0], 0.34));
  cut[1] = Math.min(cut[0] - 0.06, 0.74, cut[1]);
  cut[2] = Math.min(cut[1] - 0.07, 0.5, cut[2]);
  // and what is black in the picture is dark in the painting, however much of it there is
  cut[1] = Math.max(cut[1], Math.min(0.26, cut[0] - 0.06));
  cut[2] = Math.max(cut[2], 0.09);
  // transmitted light each layer builds up to: far above the picture's darks
  const band = [(cut[0] + cut[1]) / 2, (cut[1] + cut[2]) / 2, cut[2] * 0.75].map((v, i) => lerp([0.8, 0.56, 0.34][i], 0.26 + 0.7 * v, 0.4));
  const dens = [-Math.log(band[0]), Math.max(0.12, Math.log(band[0] / band[1])), Math.max(0.15, Math.log(band[1] / band[2]))];

  // ---- layers ----
  const layers: Layer[] = [];
  const cells = (mm2: number): number => mm2 * U * U * q * q;
  const few = bySkill(skill, [5, 2.6, 1.5, 1, 0.8]);
  const slip = bySkill(skill, [1.7, 0.8, 0.4, 0.2, 0]) * U;
  const off = (s: number): [number, number] => {
    const a = lattice(s, 11, seed) * Math.PI * 2, r = slip * (0.6 + 0.6 * lattice(s, 12, seed));
    return [Math.cos(a) * r, Math.sin(a) * r];
  };
  const col = new Float32Array(3);
  const drift = field(9 * U, 0x3c6ef372), charge = bySkill(skill, [0.2, 0.7, 1, 1, 1]);
  const colour = (f: Float32Array, clean: number, cool: number, coolVar: number, k: number, areaDens: (i: number) => number): void => {
    for (let i = 0; i < n; i++) {
      pigment(cr[i], cg[i], cb[i], clean, clamp01(cool + (slow[i] - 0.5) * coolVar), col);
      // a second pigment charged into the wet wash: towards red or towards yellow / green, luminance kept by its density
      const hi = Math.max(cr[i], cg[i], cb[i]), t = (drift[i] - 0.5) * charge * lerp(0.12, 0.75, smooth(0.12, 0.5, (hi - Math.min(cr[i], cg[i], cb[i])) / (hi + 0.02)));
      col[0] *= 1 - 0.55 * t;
      col[1] *= 1 + 0.5 * t;
      col[2] *= 1 - 0.7 * t;
      const d = k * Math.max(0, areaDens(i));
      f[i * 4 + 1] = col[0] * d;
      f[i * 4 + 2] = col[1] * d;
      f[i * 4 + 3] = col[2] * d;
    }
  };
  /** Coverage of areas split by colour: wet neighbours run into each other, dry ones keep a sliver of paper between them. */
  const cover = (m: Uint8Array, sigma: number, wetBias: number): Float32Array => {
    const f = new Float32Array(n * 4), sum = g.make(), top = g.make(), t = g.make();
    for (let k = 0; k < K; k++) {
      let any = 0;
      for (let i = 0; i < n; i++) any += t[i] = m[i] && label[i] === k ? 1 : 0;
      if (!any) continue;
      g.blur(t, sigma);
      for (let i = 0; i < n; i++) {
        sum[i] += t[i];
        if (t[i] > top[i]) top[i] = t[i];
      }
    }
    for (let i = 0; i < n; i++) f[i * 4] = Math.min(1, lerp(top[i], sum[i], smooth(0.42, 0.58, wetF[i] + wetBias)));
    return f;
  };
  const edgeAt = (i: number): number => {
    const x = i % gw, y = (i / gw) | 0;
    return Math.min(x - bx0, y - by0, bx1 - x, by1 - y) / q;
  };
  const edgeMax = (0.06 * Math.min(bw, bh)) / q;
  const m = new Uint8Array(n);
  let base = 0;
  // background: one or two loose washes around the subject; the outer side thins out and ends well before the edge of the sheet
  if (open) {
    const halo = g.blur(S.slice(), 15 * U), big = field(26 * U, 0x243f6a88), back = g.make();
    for (let i = 0; i < n; i++) back[i] = halo[i] * 1.25 + (big[i] - 0.5) * 0.9 + (mid[i] - 0.5) * 0.14 - 0.2 - 0.6 * (1 - smooth(1.5 * U, 15 * U, edgeAt(i)));
    for (let l = 0; l < (skill < 0.13 ? 1 : 2); l++) {
      for (let i = 0; i < n; i++) m[i] = label[i] >= nCol && M[i] > 0.35 && (l === 0 ? back[i] > 0 : back[i] > 0.24 && mid[i] + 0.7 * tone[i] > 0.78) ? 1 : 0;
      tidy(m, gw, gh, cells(30 * few), cells(12 * few));
      const sigma = (l === 0 ? 1.1 : 0.8) * brush;
      const f = cover(m, sigma, 0.2);
      colour(f, 0.75, 0.55, 0.8, l === 0 ? 0.24 : 0.3, (i) => (0.25 + 1.1 * smooth(0, 0.34, back[i])) * (1 + 1.1 * (tone[i] - 0.5)) * lerp(1.5, 0.75, flatL[i]));
      layers.push({ f, sigma, dx: 0, dy: 0, wet: l === 0 ? 0.62 : 0.75, rim: 0.9, gap: 0.1 * U, dry: 1 });
    }
  }
  // 1. first wash
  {
    const t1 = g.blur(W.slice(), 0.75 * brush);
    for (let i = 0; i < n; i++) {
      m[i] = label[i] < nCol && t1[i] < white && M[i] > 0.35 ? 1 : 0;
      // a whole picture ends before the edge of its sheet
      if (whole && p.fade > 0 && edgeAt(i) < Math.min(edgeMax, (0.8 + 10 * slow[i] * mid[i]) * U) * p.fade) m[i] = 0;
    }
    tidy(m, gw, gh, cells(9 * few), cells(3.2 * few));
    if (skill < 0.4) runs(m, label, gw, gh, q, U, Math.round(lerp(9, 0, skill / 0.4)), seed);
    const sigma = 0.55 * brush;
    const pool = 1.1 * clamp01(1 - skill / 0.4);
    const f = cover(m, sigma, bySkill(skill, [0.12, 0.06, 0, -0.03, -0.03]));
    const lift = g.blur(flatL.slice(), 1.2 * brush);
    colour(f, 0.72, 0.3, 0.9, dens[0], (i) => 1 + p.gradient * 2.6 * (tone[i] - 0.5) + 0.5 * (cut[0] - lift[i]) + pool * smooth(0.56, 0.7, mid[i]));
    base = layers.length;
    layers.push({ f, sigma, dx: 0, dy: 0, wet: 0.42, rim: 1, gap: 0.12 * U, dry: 0.6 });
  }
  // 2. and 3. smaller, darker areas over it
  for (let l = 1; l < (skill < 0.13 ? 2 : 3); l++) {
    const t = g.blur(T.slice(), (l === 1 ? 0.55 : 0.4) * brush);
    for (let i = 0; i < n; i++) m[i] = t[i] < cut[l] && label[i] < nCol && M[i] > 0.35 && layers[base].f[i * 4] > 0.35 ? 1 : 0;
    tidy(m, gw, gh, cells((l === 1 ? 5 : 2.4) * few), cells((l === 1 ? 3 : 1.6) * few));
    const sigma = (l === 1 ? 0.42 : 0.32) * brush;
    const f = cover(m, sigma, 0.1);
    colour(f, l === 1 ? 0.6 : 0.45, l === 1 ? 0.5 : 0.62, 0.8, dens[l], (i) => 1 + p.gradient * 2 * (mid[i] - 0.5) + 0.5 * (cut[l] - T[i]));
    const [dx, dy] = off(l);
    layers.push({ f, sigma, dx, dy, wet: l === 1 ? 0.52 : 0.3, rim: 0.85, gap: 0, dry: 0.5 });
  }
  const focus = g.make();
  // 4. accents: small places clearly darker than what is around them
  {
    const fine = g.blur(L.slice(), 0.16 * brush), around = g.blur(L.slice(), 2.6 * U);
    for (let i = 0; i < n; i++) m[i] = around[i] - fine[i] > 0.1 && fine[i] < cut[2] && label[i] < nCol && M[i] > 0.6 && S[i] > 0.6 && (!whole || edgeAt(i) > 1.5 * U) ? 1 : 0;
    const st = new Int32Array(n), seen = new Uint8Array(n);
    const found: { from: number; to: number; score: number }[] = [];
    let top = 0;
    for (let s = 0; s < n; s++) {
      if (!m[s] || seen[s]) continue;
      const from = top;
      let head = top, score = 0;
      st[top++] = s;
      seen[s] = 1;
      while (head < top) {
        const c = st[head++], x = c % gw;
        score += around[c] - fine[c];
        for (let d = 0; d < 4; d++) {
          if (d === 0 ? x === 0 : d === 1 ? x === gw - 1 : d === 2 ? c < gw : c >= n - gw) continue;
          const e = c + (d === 0 ? -1 : d === 1 ? 1 : d === 2 ? -gw : gw);
          if (m[e] && !seen[e]) {
            seen[e] = 1;
            st[top++] = e;
          }
        }
      }
      const area = top - from;
      if (area >= cells(0.25) && area <= cells(16)) found.push({ from, to: top, score: score / Math.sqrt(area) });
    }
    found.sort((a, b) => b.score - a.score || a.from - b.from);
    const f = new Float32Array(n * 4), t = g.make();
    if (found.length) {
      for (const a of found.slice(0, 6)) focus[st[(a.from + a.to) >> 1]] = 1;
      g.blur(focus, 9 * U);
      const top6 = focus.reduce((a, b) => Math.max(a, b), 1e-9);
      for (let i = 0; i < n; i++) focus[i] /= top6;
      for (const a of found) a.score *= 0.4 + focus[st[a.from]];
      found.sort((a, b) => b.score - a.score || a.from - b.from);
    }
    for (const a of found.slice(0, Math.round(bySkill(skill, [2, 7, 14, 22, 26])))) for (let k = a.from; k < a.to; k++) t[st[k]] = 1;
    const sigma = 0.2 * U;
    g.blur(t, sigma);
    for (let i = 0; i < n; i++) f[i * 4] = Math.min(1, t[i]);
    colour(f, 0.2, 0.55, 0.5, bySkill(skill, [0.6, 0.65, 0.75, 0.85, 0.85]), (i) => 1 + 0.5 * (mid[i] - 0.5));
    const [dx, dy] = off(4);
    layers.push({ f, sigma, dx: dx * 0.5, dy: dy * 0.5, wet: 0, rim: 0.3, gap: 0, dry: 0.25 });
  }

  // ---- backruns: a drop of water pushes the pigment outwards and leaves a hard, scalloped edge ----
  const blooms: { x: number; y: number; r: number; s: number }[] = [];
  const nBloom = Math.round(bySkill(skill, [5, 4, 2, 1, 0]) * Math.min(1.5, water));
  if (nBloom > 0) {
    const first = layers[base].f, room = g.make(), bs = seed ^ 0x3956c25b;
    for (let i = 0; i < n; i++) room[i] = first[i * 4] > 0.5 ? 1 : 0;
    g.blur(room, 2.6 * U);
    for (let t = 0; t < 60 && blooms.length < nBloom; t++) {
      const x = Math.floor(lattice(t, 1, bs) * gw), y = Math.floor(lattice(t, 2, bs) * gh);
      if (room[y * gw + x] < 0.86) continue;
      const r = lerp(3.5, 8.5, lattice(t, 3, bs)) * U;
      if (blooms.some((b) => Math.hypot(b.x - x / q, b.y - y / q) < b.r + r + 6 * U)) continue;
      blooms.push({ x: x / q, y: y / q, r, s: bs ^ (t * 7919) });
    }
  }

  // ---- fine brush: a few confident strokes along the clearest lines of the picture (lids, whiskers, folds) ----
  const nLine = Math.round(bySkill(skill, [0, 5, 13, 24, 28]));
  const pen = nLine > 0 ? drawStrokes(findStrokes(g, L, S, M, focus, nLine, U), w, h, pxPerMm, U, bySkill(skill, [2, 1.6, 1.1, 0.8, 0.7]), seed) : null;

  // ---- painting, per pixel ----
  const [pr, pg, pb] = paperRgb;
  const step = q / pxPerMm;
  const wob = field(1.1 * U, 0x2545f491), dryF = field(5 * U, 0x12835b01);
  const rimK = p.edgeDark * (0.6 + 0.4 * water), rimW = 1 / p.edgeMm, tooth = 0.34;
  const shaky = bySkill(skill, [2.2, 1.5, 1, 0.7, 0.5]);
  // the rim: a thin dark line and a broad, faint gathering of pigment behind it, by distance from the outline (1/100 mm)
  const RIM = Float32Array.from({ length: 501 }, (_, i) => 0.8 * Math.exp((-i / 100) * rimW) + 0.18 * Math.exp((-i / 100) * rimW * 0.22) - 0.05);
  const lx = layers.map((l) => l.dx * q), ly = layers.map((l) => l.dy * q);
  // cells a layer reaches (with their right and lower neighbours): the rest of the sheet costs nothing
  const reach = layers.map((l) => {
    const a = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (l.f[i * 4] < 0.02) continue;
      a[i] = 1;
      if (i > 0) a[i - 1] = 1;
      if (i >= gw) a[i - gw] = 1;
      if (i > gw) a[i - gw - 1] = 1;
    }
    return a;
  });
  const maxX = gw - 1.001, maxY = gh - 1.001, last = layers.length - 1;
  const ink = new Float32Array([1.04, 1.0, 0.84]);
  for (let y = 0; y < h; y++) {
    const gy0 = Math.min(maxY, Math.max(0, (y + 0.5) * step - 0.5)), my = y / pxPerMm;
    const ky = (gy0 | 0) * gw, ey = gy0 - (gy0 | 0);
    for (let x = 0; x < w; x++) {
      const gx0 = Math.min(maxX, Math.max(0, (x + 0.5) * step - 0.5)), mx = x / pxPerMm;
      let ar = 0, ag = 0, ab = 0, nz = -1, wb = 0, wt = 0, dr = 0, sh = 1;
      for (let li = 0; li < layers.length; li++) {
        const l = layers[li], f = l.f;
        const gx = Math.min(maxX, Math.max(0, gx0 - lx[li])), gy = Math.min(maxY, Math.max(0, gy0 - ly[li]));
        const i = gx | 0, j = gy | 0, fx = gx - i, fy = gy - j;
        if (reach[li][j * gw + i] === 0) continue;
        const a = (j * gw + i) * 4, b = a + gw * 4;
        const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
        const c = f[a] * w00 + f[a + 4] * w10 + f[b] * w01 + f[b + 4] * w11;
        if (c < 0.02) continue;
        if (nz < 0) {
          const k = ky + (gx0 | 0), ex = gx0 - (gx0 | 0);
          const v00 = (1 - ex) * (1 - ey), v10 = ex * (1 - ey), v01 = (1 - ex) * ey, v11 = ex * ey;
          wb = (wob[k] * v00 + wob[k + 1] * v10 + wob[k + gw] * v01 + wob[k + gw + 1] * v11 - 0.5) * 2;
          wt = wetF[k] * v00 + wetF[k + 1] * v10 + wetF[k + gw] * v01 + wetF[k + gw + 1] * v11;
          dr = dryF[k] * v00 + dryF[k + 1] * v10 + dryF[k + gw] * v01 + dryF[k + gw + 1] * v11;
          const ux = mx + px0, uy = my + py0;
          nz = valueNoise(ux / tooth, uy / tooth, seed) * 0.6 + valueNoise((0.8 * ux + 0.6 * uy) / 0.8, (0.8 * uy - 0.6 * ux) / 0.8, seed ^ 0x5bd1e995) * 0.4;
          for (const bl of blooms) {
            const bx = mx - bl.x, by = my - bl.y, d2 = bx * bx + by * by, lim = bl.r * 1.7;
            if (d2 > lim * lim) continue;
            const d = Math.sqrt(d2) + 1e-6, cx = bx / d, cy = by / d;
            const edge = bl.r * (0.72 + 0.5 * valueNoise(cx * 1.3 + 7, cy * 1.3 + 7, bl.s) + 0.4 * Math.abs(valueNoise(cx * 4.5 + 9, cy * 4.5 + 9, bl.s ^ 5) - 0.5) + 0.07 * valueNoise(cx * 13, cy * 13, bl.s ^ 9));
            const e = edge - d; // > 0 inside
            if (e > 0) {
              const part = smooth(0.25, 0.62, valueNoise(cx * 1.1 + 3, cy * 1.1 + 3, bl.s ^ 77)); // its front is only sharp on some sides
              sh *= lerp(1, lerp(0.66, 0.9, clamp01(1 - e / (0.8 * bl.r))), smooth(0.2, lerp(3, 0.7, part), e)) * (1 + 0.6 * part * Math.exp(-e / 0.2) * smooth(0, 0.08, e));
            }
          }
        }
        // two layers never wander the same way
        const wobble = li & 1 ? wb + 0.8 * (dr - 0.5) : 0.7 * wb - 1.4 * (dr - 0.5);
        const ragged = l.dry * smooth(0.58, 0.8, dr) * p.dryBrush;
        const u = c * 1024, ui = u | 0;
        const dist = (DIST[ui] + (DIST[ui + 1] - DIST[ui]) * (u - ui)) * l.sigma - l.gap + wobble * p.warpMm * 0.4 * shaky * Math.min(1, l.sigma * 2) + (nz - 0.5) * (0.1 + 1.5 * ragged);
        const soft = l.wet > 0 ? smooth(0.9 - l.wet, 1.18 - l.wet, li & 1 ? 1 - wt : wt) : 0;
        const width = 0.05 + soft * 2.2 * l.sigma;
        const cov = smooth(-width, width, dist);
        if (cov <= 0) continue;
        const inn = dist > 0 ? dist : 0;
        const rim = l.rim * rimK * (1 - soft) * (1 - 0.7 * ragged) * RIM[inn < 5 ? (inn * 100) | 0 : 500];
        const kr = f[a + 1] * w00 + f[a + 5] * w10 + f[b + 1] * w01 + f[b + 5] * w11;
        const kg = f[a + 2] * w00 + f[a + 6] * w10 + f[b + 2] * w01 + f[b + 6] * w11;
        const kb = f[a + 3] * w00 + f[a + 7] * w10 + f[b + 3] * w01 + f[b + 7] * w11;
        // blue and brown pigments are coarse and settle in the hollows; yellows and reds stain evenly
        const lean = (kr - kb) / (kr + kb + 1e-4);
        const heavy = 0.6 + (lean > 0 ? 1.6 * lean : kr > 0.35 * kb ? -0.7 * lean : 0);
        const dn = cov * (1 + rim) * (1 + p.granulation * heavy * (1 - 2 * nz)) * (li < last ? sh : 1);
        ar += kr * dn;
        ag += kg * dn;
        ab += kb * dn;
      }
      if (pen && pen[y * w + x] > 0) {
        const d = (1.35 * pen[y * w + x]) / 255;
        ar += ink[0] * d;
        ag += ink[1] * d;
        ab += ink[2] * d;
      }
      // glazes never add up to black: a full brush of dark paint still lets a little paper through
      const D = 0.3 * ar + 0.59 * ag + 0.11 * ab;
      if (D > 0.7) {
        const k = 1 / Math.sqrt(1 + ((D - 0.7) / 1.5) ** 2);
        ar *= k;
        ag *= k;
        ab *= k;
      }
      const o = (y * w + x) * 4;
      data[o] = ar > 0 ? pr * Math.exp(-ar) : pr;
      data[o + 1] = ag > 0 ? pg * Math.exp(-ag) : pg;
      data[o + 2] = ab > 0 ? pb * Math.exp(-ab) : pb;
    }
  }
}
