/**
 * A tear mended with gold (docs/GOLD_AND_POST.md 1): the pale torn lips, the crack, a bead of lacquer and on it the gold
 * powder, as one relief sprite. The maker's skill says how neat: at God-like the gold lies exactly on the tear, one width,
 * smooth; below that the hand wobbles, pools, runs thin, drips. Pure; runs in a piece worker.
 * Only for cards mended before 25 Dec 2026, which keep it; new ones are mended by goldMend.ts.
 */
import { resample, sideCracks, sideways, wave } from './goldTear';
import type { CraftSpec } from './model';
import { Canvas, hexRgb, noise, rng, type Sprite } from './sprites';

type Rgb = [number, number, number];
type Pt = [number, number];
const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const LACQUER: Rgb = [0.33, 0.12, 0.055];
const CRACK: Rgb = [0.2, 0.15, 0.11];

/** A line with a value per point, and for every pixel near it: the nearest distance (px) and where along the line that is. */
export function near(cv: Canvas, line: readonly Pt[], reach: number, hit: (i: number, d: number, seg: number, t: number, side: number) => void): void {
  for (let k = 0; k + 1 < line.length; k++) {
    const ax = line[k][0] - cv.x0, ay = line[k][1] - cv.y0, bx = line[k + 1][0] - cv.x0, by = line[k + 1][1] - cv.y0;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-6;
    const x1 = Math.min(cv.w - 1, Math.ceil(Math.max(ax, bx) + reach)), y1 = Math.min(cv.h - 1, Math.ceil(Math.max(ay, by) + reach));
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - reach)); y <= y1; y++)
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - reach)); x <= x1; x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay, t = clamp((px * dx + py * dy) / l2);
        const d = Math.hypot(px - dx * t, py - dy * t);
        if (d < reach) hit(y * cv.w + x, d, k, t, px * dy - py * dx < 0 ? 1 : -1);
      }
  }
}

/** 1 inside the card's outline (even-odd), 0 beyond it. */
export function inside(cv: Canvas, rings: readonly (readonly Pt[])[]): Uint8Array {
  const out = new Uint8Array(cv.n);
  if (!rings.length) return out.fill(1);
  for (let y = 0; y < cv.h; y++) {
    const at = cv.y0 + y + 0.5, xs: number[] = [];
    for (const r of rings)
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > at !== r[j][1] > at) xs.push(r[i][0] + ((at - r[i][1]) * (r[j][0] - r[i][0])) / (r[j][1] - r[i][1]) - cv.x0);
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) out.fill(1, y * cv.w + Math.max(0, Math.round(xs[k])), y * cv.w + Math.max(0, Math.min(cv.w, Math.round(xs[k + 1]))));
  }
  return out;
}

/** What one stretch of the hand's gold is like at each point of it. */
interface Bead {
  line: Pt[];
  /** Half width px; how thin the gold is there (0 none .. 1 bare lacquer); how far the lacquer stands out beside it, px. */
  hw: number[];
  thin: number[];
  rim: number[];
}

export function goldSprite(it: CraftSpec, ppm: number): Sprite {
  const tear = (it.path ?? []) as Pt[];
  const seed = it.seed | 0;
  const slop = 1 - clamp(it.skill);
  const half = (it.sizeMm / 2) * ppm;
  const cracks = sideCracks(tear, ppm, seed).map((c) => c.line as Pt[]);
  const margin = Math.ceil((it.sizeMm / 2 + 5) * ppm);
  const all = [tear, ...cracks].flat();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of all) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y));
  x0 = Math.floor(x0) - margin; y0 = Math.floor(y0) - margin;
  const cv = new Canvas(x0, y0, Math.ceil(x1) + margin - x0, Math.ceil(y1) + margin - y0, ppm);
  const on = inside(cv, (it.clip ?? []) as Pt[][]);
  const rand = rng(seed + 11);
  const core = hexRgb(it.core ?? '#f1ede4');
  const gold = hexRgb(it.color);

  // --- the torn lips: the pale inside of the board, wide on one side, thin on the other, and the crack between them
  const lip = new Float32Array(cv.n).fill(1e9), lipS = new Float32Array(cv.n), lipSide = new Int8Array(cv.n), lipLine = new Uint8Array(cv.n);
  [tear, ...cracks].forEach((line, n) => {
    let s = 0;
    const at = line.map((p, i) => (i ? (s += Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) / ppm) : 0));
    near(cv, line, 2.2 * ppm, (i, d, k, t, side) => {
      if (d >= lip[i]) return;
      lip[i] = d;
      lipS[i] = at[k] + (at[k + 1] - at[k]) * t + n * 500;
      lipSide[i] = side;
      lipLine[i] = n;
    });
  });
  for (let y = 0; y < cv.h; y++)
    for (let x = 0; x < cv.w; x++) {
      const i = y * cv.w + x;
      if (lip[i] > 1e8 || !on[i]) continue;
      const s = lipS[i], side = lipSide[i], small = lipLine[i] ? 0.45 : 1;
      // (which half kept the pale paper changes along the way)
      const lean = smooth(-0.35, 0.35, wave(seed, 'lean', s / 23)) * side + (1 - smooth(-0.35, 0.35, wave(seed, 'lean', s / 23))) * -side;
      const fibre = 0.22 * noise((x + cv.x0) / (0.35 * ppm), (y + cv.y0) / (0.35 * ppm), seed);
      const wide = small * Math.max(0.08, (lean > 0 ? 0.5 + 0.32 * wave(seed, 'lipw', s / 4) : 0.13 + 0.08 * wave(seed, 'lipn', s / 3)) + fibre);
      const d = lip[i] / ppm;
      const cov = clamp((wide - d) * ppm * 0.8 + 0.5);
      if (cov > 0) {
        const shade = 1 + 0.07 * noise((x + cv.x0) / (0.18 * ppm), (y + cv.y0) / (0.18 * ppm), seed + 3) - 0.07 * smooth(0.3, 1, d / wide);
        cv.put(i, cov * 0.94, [core[0] * shade, core[1] * shade, core[2] * shade], 0.035 * (1 - d / wide) + 0.012, { gloss: 0.03, rough: 0.9, op: 0.3 });
      }
      const gap = clamp((0.075 * small * (1 + 0.5 * wave(seed, 'gap', s / 2)) - d) * ppm + 0.5);
      if (gap > 0) cv.put(i, gap * 0.85, CRACK, 0.01, { gloss: 0.03, rough: 0.9, op: 0 });
    }

  // --- the gold: laid along the tear by a hand that is more or less steady
  const beadOf = (line: Pt[], n: number, small: number): Bead => {
    const s0 = n * 500;
    const even = resample(line, 0.4 * ppm) as Pt[];
    const wobble = 1.5 * slop ** 1.15;
    const laid = sideways(even, ppm, (s) => wobble * (0.85 * wave(seed, 'hand', (s + s0) / 11) + 0.35 * wave(seed, 'shake', (s + s0) / 3.2))) as Pt[];
    const bead: Bead = { line: laid, hw: [], thin: [], rim: [] };
    laid.forEach((_, i) => {
      const s = i * 0.4 + s0;
      const breathe = 1 + slop * (0.62 * wave(seed, 'wide', s / 5) + 0.3 * wave(seed, 'lump', s / 1.4));
      // (Daycare leaves stretches bare: the brush ran dry and nobody saw)
      const bare = slop > 0.75 ? smooth(0.55, 0.75, wave(seed, 'dry', s / 8)) * smooth(0.75, 1, slop) : 0;
      // a crack ends in a point
      const end = n ? smooth(0, 1, (laid.length - 1 - i) / Math.min(laid.length - 1, 16)) * 0.75 + 0.25 : 1;
      bead.hw.push(Math.max(0.1 * ppm, half * small * end * breathe) * (1 - bare));
      bead.thin.push(slop * smooth(0.05, 0.75, wave(seed, 'thin', s / 7) + 0.3 * wave(seed, 'thin2', s / 2)));
      bead.rim.push((0.06 + slop * Math.max(0, 0.22 + 0.3 * wave(seed, 'rim', s / 2.6))) * ppm * small);
    });
    return bead;
  };
  const beads = [beadOf(tear, 0, 1), ...cracks.map((c, k) => beadOf(c, k + 1, 0.42))];
  const q = new Float32Array(cv.n).fill(9), ql = new Float32Array(cv.n).fill(9), thin = new Float32Array(cv.n), wpx = new Float32Array(cv.n);
  const relief = new Float32Array(cv.n);
  for (const b of beads) {
    const reach = b.hw.reduce((a, v, i) => Math.max(a, v + b.rim[i]), 0) + 1.5;
    near(cv, b.line, reach, (i, d, k, t) => {
      const hw = b.hw[k] + (b.hw[k + 1] - b.hw[k]) * t;
      if (hw <= 0) return;
      const own = d / hw, lac = d / (hw + b.rim[k]);
      if (lac < ql[i]) ql[i] = lac;
      if (own >= q[i]) return;
      q[i] = own;
      wpx[i] = hw;
      thin[i] = b.thin[k] + (b.thin[k + 1] - b.thin[k]) * t;
    });
  }
  // pools: where a crack leaves the tear, and where the brush rested
  const pools: { x: number; y: number; r: number; k: number }[] = cracks.map((c, k) => ({ x: c[0][0], y: c[0][1], r: half * (1.02 + 1.1 * slop), k }));
  const main = beads[0].line;
  for (let k = 0, most = Math.round((main.length * 0.4 * slop) / 22); k < most; k++) {
    const i = Math.floor(rand() * (main.length - 1));
    pools.push({ x: main[i][0], y: main[i][1], r: half * (1 + (0.3 + 1.1 * rand()) * slop), k: k + 7 });
  }
  // drips and dabs beside the seam, and powder that was shaken on and stayed where there was a trace of lacquer
  for (let k = 0, most = Math.round(9 * smooth(0.35, 1, slop)); k < most; k++) {
    const i = Math.floor(rand() * (main.length - 1)), side = rand() < 0.5 ? -1 : 1, off = half + (0.4 + 2.6 * rand()) * ppm;
    const a = Math.atan2(main[i + 1][1] - main[i][1], main[i + 1][0] - main[i][0]) + (side * Math.PI) / 2;
    const r = (0.18 + 0.75 * rand() * rand()) * ppm * (0.6 + slop * 0.6);
    pools.push({ x: main[i][0] + Math.cos(a) * off, y: main[i][1] + Math.sin(a) * off, r, k: k + 30 });
    if (rand() < 0.5) pools.push({ x: main[i][0] + Math.cos(a) * off * 0.65, y: main[i][1] + Math.sin(a) * off * 0.65, r: r * 0.45, k: k + 60 });
  }
  for (const p of pools) {
    const cx = p.x - cv.x0, cy = p.y - cv.y0, R = p.r * 1.6;
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(cv.h - 1, cy + R); y++)
      for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(cv.w - 1, cx + R); x++) {
        const i = y * cv.w + x, dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        const rr = p.r * (1 + slop * (0.34 * noise(Math.atan2(dy, dx) * 1.7, p.k, seed) + 0.14 * noise((x + cv.x0) / ppm, (y + cv.y0) / ppm, seed + p.k)));
        const own = Math.hypot(dx, dy) / rr;
        if (own < ql[i]) ql[i] = own;
        if (own >= q[i]) continue;
        q[i] = own;
        wpx[i] = rr;
        thin[i] *= own;
      }
  }
  const specks = Math.round(smooth(0.1, 1, slop) * main.length * 1.4);
  for (let k = 0; k < specks; k++) {
    const i = Math.floor(rand() * main.length), far = rand() * rand() * 4.5 * ppm, a = rand() * 6.283;
    const x = Math.round(main[i][0] + Math.cos(a) * far - cv.x0), y = Math.round(main[i][1] + Math.sin(a) * far - cv.y0);
    const v = 0.65 + 0.6 * rand(), solid = 0.55 + 0.4 * rand();
    if (x < 1 || y < 1 || x >= cv.w - 1 || y >= cv.h - 1 || !on[y * cv.w + x]) continue;
    // (a tenth of a millimetre across: in a coarse build a part of one px, in a fine one a few)
    const r = 0.11 * ppm, R = Math.floor(r);
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        const cover = r < 0.7 ? Math.min(1, Math.PI * r * r) : clamp(r - Math.hypot(dx, dy) + 0.5);
        const i = (y + dy) * cv.w + x + dx;
        if (cover > 0 && on[i]) cv.put(i, solid * cover, [gold[0] * v, gold[1] * v, gold[2] * v], 0.05, { gloss: 0.9, rough: 0.3, op: 0 });
      }
  }

  const H = 0.2 * it.sizeMm;
  const grainy = 0.08 + 0.16 * slop;
  for (let y = 0; y < cv.h; y++)
    for (let x = 0; x < cv.w; x++) {
      const i = y * cv.w + x;
      if (!on[i] || ql[i] > 1.3) continue;
      const X = (x + cv.x0) / ppm, Y = (y + cv.y0) / ppm;
      const soft = wpx[i] || half;
      // the lacquer under the gold: a low dark brown bed that shows where it stands out beside it
      const lac = clamp((1 - ql[i]) * soft + 0.5);
      const bed = lac > 0 ? H * 0.34 * Math.sqrt(clamp(1 - ql[i] * ql[i])) : 0;
      if (lac > 0) cv.put(i, lac, mix(LACQUER, gold, 0.12 * (1 + noise(X * 3, Y * 3, seed))), bed + 0.02, { gloss: 0.86, rough: 0.16, occ: 0.92 });
      const cov = clamp((1 - q[i]) * soft + 0.5);
      if (cov <= 0) continue;
      const lumps = 1 + slop * (0.26 * noise(X / 1.1, Y / 1.1, seed + 5) + 0.2 * noise(X / 0.42, Y / 0.42, seed + 6));
      const dome = Math.sqrt(clamp(1 - Math.min(1, q[i]) ** 2.6));
      const h = bed + H * (0.2 + 0.8 * dome) * lumps * (1 - 0.55 * thin[i]);
      // powder: every grain catches the light its own way; thin gold lets the brown through
      const grain = noise(x * 0.83, y * 0.83, seed + 9), fleck = noise(x * 0.47 + 31, y * 0.47, seed + 13) > 0.62 ? 0.22 * (0.3 + slop) : 0;
      const tone = 1 + grainy * grain + fleck - 0.12 * slop * smooth(0, 0.8, noise(X / 2.2, Y / 2.2, seed + 15));
      let c: Rgb = [gold[0] * tone, gold[1] * tone, gold[2] * tone * (1 - 0.06 * slop)];
      const bare = smooth(0.45, 0.85, thin[i] + 0.35 * thin[i] * grain + 0.25 * slop * smooth(0.82, 1, q[i]));
      if (bare > 0) c = mix(c, LACQUER, bare * 0.88);
      cv.put(i, cov, c, h, { gloss: 0.82, rough: 0.3 + 0.12 * slop, occ: 1 - 0.12 * smooth(0.7, 1, q[i]) });
      cv.top[i] = Math.max(cv.top[i], h);
      relief[i] = h + slop * 0.035 * grain;
    }
  for (let i = 0; i < cv.n; i++) if (!relief[i]) relief[i] = cv.top[i];
  cv.normals(1, 1.1, relief);
  return cv.sprite(true);
}
