/**
 * A broken card mended with gold as Japanese masters mend bowls (kintsugi, docs/GOLD_AND_POST.md 1): lacquer is laid along every crack
 * with a fine brush, fills it and laps a little over both sides, draws together where cracks meet, and is dusted with gold powder that
 * is then burnished. So it is a small round swell that runs out to nothing at its sides, never a cord, and nothing lies under its edge; satin, never a mirror; and red-brown lacquer shows, if at all, as a
 * hair beside it. The maker's skill says how even it is; a small child has gold paint and white glue instead. Pure; runs in a piece worker.
 */
import { inside, near } from './gold';
import { resample, sideways, wave } from './goldTear';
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

/**
 * Gold powder is much darker and browner than gold leaf or paint of the same name (measured on eleven old bowls: a sixth to two fifths
 * as light as the white beside it, hue 33 to 40 degrees); what makes it gold is where it catches the lamp.
 */
const calm = (c: Rgb): Rgb => {
  const warm = 1 - 0.035 * clamp(1.4 * (c[0] - c[2])); // (silver stays grey)
  return [c[0] * 0.76, c[1] * 0.76 * warm, c[2] * 0.72];
};

/** Red lacquer under the gold; the crack in the card; white glue that dried. */
const LACQUER: Rgb = [0.5, 0.17, 0.1], CRACK: Rgb = [0.2, 0.15, 0.11], GLUE: Rgb = [0.93, 0.91, 0.85];
/** Worked in squares of so many px, with a margin: the gold touches few of them, and a whole card at once would take a lot of memory. */
const TILE = 256, PAD = 4;
/** Points along a brush stroke, mm. */
const STEP = 0.35;
/** Shiny enough for a body in 3D (three/scene3d/craft.ts), not for plastic's sharp glint. */
export const GOLD_GLOSS = 0.6;

/** One stroke of the brush: its middle, and to both sides how wide (px); the edges wander each on their own. */
interface Stroke {
  line: Pt[];
  left: number[];
  right: number[];
  /** Along it, mm (from another start for each stroke). */
  s0: number;
  /** The crack below, exactly. */
  crack: Pt[];
}
interface Disc {
  x: number;
  y: number;
  r: number;
}

/** Inside (+) and outside (-) of a ring, px. */
function ringField(cv: Canvas, ring: readonly Pt[], reach: number, out: Float32Array): void {
  near(cv, [...ring, ring[0]], reach, (i, d) => void (d < -out[i] && (out[i] = -d)));
  const xs = ring.map((p) => p[0] - cv.x0), ys = ring.map((p) => p[1] - cv.y0), n = ring.length;
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(cv.h - 1, Math.max(...ys)); y++)
    for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(cv.w - 1, Math.max(...xs)); x++) {
      const X = x + 0.5, Y = y + 0.5;
      let odd = false;
      for (let i = 0, j = n - 1; i < n; j = i++) if (ys[i] > Y !== ys[j] > Y && X < xs[i] + ((Y - ys[i]) * (xs[j] - xs[i])) / (ys[j] - ys[i])) odd = !odd;
      const k = y * cv.w + x;
      if (odd) out[k] = Math.min(99, Math.abs(out[k]));
    }
}

export function mendSprite(it: CraftSpec, ppm: number): Sprite {
  const mend = it.mend!, seed = it.seed | 0, slop = 1 - clamp(it.skill), half = (it.sizeMm / 2) * ppm;
  const child = smooth(0.5, 1, slop), gold = calm(hexRgb(it.color)), core = hexRgb(it.core ?? '#f1ede4');
  const rand = rng(seed + 11);

  // --- the brush strokes: God-like follows the crack; below that the hand shakes, pools and lifts
  const joints = mend.cracks.flatMap((c, n) => (n ? [c.line[0], c.line[c.line.length - 1]] : [])).filter((p, i) => i % 2 === 0 || mend.cracks.some((q, n) => n !== (i >> 1) + 1 && q.line.some((o) => Math.hypot(o[0] - p[0], o[1] - p[1]) < 0.9 * ppm)));
  const strokes = mend.cracks.map((c, n): Stroke => {
    const s0 = n * 500, crack = c.line as Pt[], even = resample(crack, STEP * ppm) as Pt[], shake = 2 * slop ** 1.9, total = Math.max(1, even.length - 1);
    const line = sideways(even, ppm, (s) => shake * (0.85 * wave(seed, 'hand', (s + s0) / 13) + 0.3 * wave(seed, 'shake', (s + s0) / 3.6))) as Pt[];
    const loose = 0.3 + 0.42 * slop;
    // (where the brush rested too long: a pool a few mm long, more to one side)
    const pools = Array.from({ length: Math.round(((total * STEP) / 24) * smooth(0.12, 0.8, slop) * (0.6 + 0.8 * rand())) }, () => ({ at: rand() * total * STEP, long: 0.9 + 2.1 * rand(), l: rand(), r: rand() }));
    // (into a joint it widens: there the splinters fell out, and there the lacquer gathers)
    const flare = line.map((p) => 0.6 * Math.exp(-Math.min(...joints.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])), 99 * ppm) / (2.6 * ppm)));
    const wide = (side: 'l' | 'r', i: number): number => {
      const s = i * STEP + s0, t = i / total;
      // (long swells first, then middle ones, then the small unevenness of a hair brush; no two sides alike)
      const swell = 1 + loose * (0.75 * wave(seed, `long${n}`, s / 17) + 0.55 * wave(seed, `w${side}`, s / 6.5) + 0.22 * wave(seed, `v${side}`, s / 2.1)) + (0.09 + 0.05 * slop) * wave(seed, `u${side}`, s / 0.8);
      // a hair crack thins out to nothing; the others are a little finer far from the blow
      const end = c.hair ? 1 - smooth(0.25, 1, t) * 0.82 : 1;
      // (thin where the crack is clean, wider where it splintered; a child's brush is too big)
      const pool = pools.reduce((m, q) => m + (0.15 + 1.1 * q[side]) * slop ** 0.8 * Math.exp(-(((i * STEP - q.at) / q.long) ** 2)), 0);
      return half * c.w * (0.68 + 0.54 * child) * Math.max(0.42, swell + pool + flare[i]) * end;
    };
    return { line, left: line.map((_, i) => wide('l', i)), right: line.map((_, i) => wide('r', i)), s0, crack };
  });

  // --- drops beside it (low skills)
  const discs: Disc[] = [];
  for (const q of strokes) {
    const mm = q.line.length * STEP;
    for (let k = 0, most = Math.round((mm / 30) * child * rand() * 2); k < most; k++) {
      const p = q.line[Math.floor(rand() * q.line.length)], a = rand() * 6.283, off = half + (0.6 + 3.5 * rand()) * ppm;
      discs.push({ x: p[0] + Math.cos(a) * off, y: p[1] + Math.sin(a) * off, r: (0.2 + 0.6 * rand() ** 2) * ppm });
    }
  }
  // --- a finger went through the wet paint: thin gold dragged off the line
  const smears: { a: Pt; b: Pt; r: number; k: number }[] = [];
  for (let k = 0, most = Math.round(5 * child * (0.5 + rand())); k < most; k++) {
    const q = strokes[Math.floor(rand() * Math.min(3, strokes.length))].line, p = q[Math.floor((0.1 + 0.8 * rand()) * q.length)], a = rand() * 6.283, far = (4 + 9 * rand()) * ppm;
    smears.push({ a: p, b: [p[0] + Math.cos(a) * far, p[1] + Math.sin(a) * far], r: (1.2 + 1.8 * rand()) * ppm, k });
  }
  // --- powder that fell beside the line and stayed there
  const dust: { x: number; y: number; r: number; v: number; solid: number }[] = [];
  for (const q of strokes)
    for (let k = 0, most = Math.round(q.line.length * STEP * 1.9 * smooth(0.22, 1, slop) ** 1.3); k < most; k++) {
      const p = q.line[Math.floor(rand() * q.line.length)], far = half + rand() ** 2.2 * (1.5 + 7 * slop) * ppm, a = rand() * 6.283;
      dust.push({ x: p[0] + Math.cos(a) * far, y: p[1] + Math.sin(a) * far, r: (0.05 + 0.07 * rand()) * ppm, v: 0.7 + 0.5 * rand(), solid: 0.6 + 0.4 * rand() });
    }

  const chips = mend.chips as Pt[][];
  const clip = (it.clip ?? []) as Pt[][], H = (0.048 + 0.03 * slop) * (1 - 0.45 * child) * Math.min(it.sizeMm, 2.4), web = (0.85 + 0.3 * slop) * it.sizeMm * ppm;
  // (how far from its middle anything of the gold is felt)
  const most = Math.max(half, ...strokes.flatMap((q) => [...q.left, ...q.right]), ...discs.map((q) => q.r));
  const reach = Math.ceil(most + web + 2 * ppm);
  const shoulder = Math.min(0.62 * ppm, half);

  const all: Pt[] = [...strokes.flatMap((q) => [...q.line, ...q.crack]), ...chips.flat(), ...smears.map((q) => q.b)];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of all) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y));
  // (no farther than the card: what is beyond it is cut off)
  const cx = clip.flat().map((p) => p[0]), cy = clip.flat().map((p) => p[1]), m = 6 * ppm;
  x0 = Math.floor(cx.length ? Math.max(x0 - m, Math.min(...cx) - 2) : x0 - m), y0 = Math.floor(cy.length ? Math.max(y0 - m, Math.min(...cy) - 2) : y0 - m);
  x1 = Math.ceil(cx.length ? Math.min(x1 + m, Math.max(...cx) + 2) : x1 + m), y1 = Math.ceil(cy.length ? Math.min(y1 + m, Math.max(...cy) + 2) : y1 + m);
  const W = Math.max(1, x1 - x0), HH = Math.max(1, y1 - y0), n = W * HH;
  const out: Sprite = { x0, y0, w: W, h: HH, alb: new Uint8Array(4 * n), nrm: new Uint8Array(4 * n), geo: new Float32Array(4 * n), ext: new Uint8Array(4 * n), drape: true };
  for (let i = 0; i < n; i++) (out.nrm[4 * i] = out.nrm[4 * i + 1] = out.ext[4 * i] = out.ext[4 * i + 1] = 128), (out.nrm[4 * i + 2] = out.nrm[4 * i + 3] = 255), (out.geo[4 * i + 3] = 0.6), (out.ext[4 * i + 3] = 38);

  /** Anything of the mend within reach of this square? */
  const touched = (tx: number, ty: number): boolean => all.some(([x, y]) => x > tx - reach - ppm && y > ty - reach - ppm && x < tx + TILE + reach + ppm && y < ty + TILE + reach + ppm);

  const square = (tx: number, ty: number): void => {
    const cv = new Canvas(tx - PAD, ty - PAD, TILE + 2 * PAD, TILE + 2 * PAD, ppm), N = cv.n, on = inside(cv, clip);
    /** How deep inside the gold (px; - = outside), where along, how far across (-1..1), and which stroke. */
    const f = new Float32Array(N).fill(-99), S = new Float32Array(N), across = new Float32Array(N), one = new Float32Array(N);
    const join = (g: Float32Array): void => {
      // (two that come near each other draw together: a small web in every joint)
      for (let i = 0; i < N; i++) {
        if (g[i] <= -99) continue;
        const h = Math.max(0, web - Math.abs(f[i] - g[i])) / web;
        f[i] = f[i] <= -99 ? g[i] : Math.max(f[i], g[i]) + (h * h * web) / 4;
      }
    };
    for (const q of strokes) {
      one.fill(-99);
      near(cv, q.line, reach, (i, d, k, t, side) => {
        const w = side > 0 ? q.left : q.right, own = w[k] + (w[k + 1] - w[k]) * t, v = own - d;
        if (v <= one[i]) return;
        one[i] = v;
        if (v > f[i]) (S[i] = q.s0 + (k + t) * STEP), (across[i] = (side * d) / Math.max(own, 1));
      });
      join(one);
    }
    for (const c of chips) {
      one.fill(-99);
      ringField(cv, c, reach, one);
      for (let i = 0; i < N; i++) if (one[i] > -99) one[i] += 0.22 * ppm * noise((cv.x0 + (i % cv.w)) / (1.1 * ppm), (cv.y0 + Math.floor(i / cv.w)) / (1.1 * ppm), seed + 21);
      join(one);
    }
    for (const c of discs) {
      const X = c.x - cv.x0, Y = c.y - cv.y0, R = c.r + web;
      for (let y = Math.max(0, Math.floor(Y - R)); y <= Math.min(cv.h - 1, Y + R); y++)
        for (let x = Math.max(0, Math.floor(X - R)); x <= Math.min(cv.w - 1, X + R); x++) {
          const i = y * cv.w + x, v = c.r * (1 + 0.16 * slop * noise((x + cv.x0) / (0.9 * ppm), (y + cv.y0) / (0.9 * ppm), seed + 23)) - Math.hypot(x + 0.5 - X, y + 0.5 - Y);
          const h = Math.max(0, web - Math.abs(f[i] - v)) / web;
          f[i] = Math.max(f[i], v) + (h * h * web) / 4;
        }
    }

    // --- the tear itself: pale torn lips and the crack between them. A good hand's gold covers all of it
    if (slop > 0.3)
      for (const q of strokes)
        near(cv, q.crack, 1.4 * ppm, (i, d, k, t, side) => {
          if (!on[i]) return;
          const s = q.s0 + k + t, a = smooth(-0.35, 0.35, wave(seed, 'lean', s / 23)), lean = a * side - (1 - a) * side;
          const wide = Math.max(0.07, (lean > 0 ? 0.42 + 0.3 * wave(seed, 'lipw', s / 4) : 0.12 + 0.08 * wave(seed, 'lipn', s / 3)) + 0.18 * noise(((i % cv.w) + cv.x0) / (0.35 * ppm), (Math.floor(i / cv.w) + cv.y0) / (0.35 * ppm), seed)), dm = d / ppm;
          const cov = clamp((wide - dm) * ppm * 0.8 + 0.5) * 0.94;
          if (cov > cv.a[i]) cv.a[i] < 0.01 ? cv.put(i, cov, core, 0.03 * (1 - dm / wide) + 0.01, { gloss: 0.03, rough: 0.9, op: 0.2 }) : (cv.a[i] = cov);
        });
    if (slop > 0.3)
      for (const q of strokes)
        near(cv, q.crack, 0.4 * ppm, (i, d, k) => {
          const gap = on[i] ? clamp((0.07 * (1 + 0.5 * wave(seed, 'gap', (q.s0 + k) / 2)) - d / ppm) * ppm + 0.5) * 0.85 : 0;
          if (gap > 0) for (let c = 0; c < 3; c++) cv.col[3 * i + c] += (Math.min(CRACK[c], cv.col[3 * i + c]) - cv.col[3 * i + c]) * gap;
        });

    const relief = new Float32Array(N);
    for (let y = 0; y < cv.h; y++)
      for (let x = 0; x < cv.w; x++) {
        const i = y * cv.w + x;
        if (!on[i] || (f[i] < -2.5 * ppm)) continue;
        const X = (x + cv.x0) / ppm, Y = (y + cv.y0) / ppm, s = S[i], in_ = f[i];
        // a child sticks it with white glue: a clear skin that shows by its shine
        if (child > 0 && in_ < 1) {
          const out_ = -in_ / ppm, wide = 1.1 * child * (0.5 + 0.9 * wave(seed, 'glue', s / 7) + 0.3 * noise(X / 0.8, Y / 0.8, seed + 31));
          const a = clamp((wide - out_) * ppm * 0.4) * 0.26;
          if (a > 0) cv.put(i, a, GLUE, 0.06 * smooth(0, 0.6, wide - out_) + 0.01, { gloss: 0.88, rough: 0.14, op: 0.1 });
        }
        // the red lacquer it lies on, where the powder did not reach the very edge: a hair, here and there, on one side at a time
        if (slop > 0.1 && child < 1) {
          const rim = (1 - child) ** 3 * ppm * Math.max(0, (0.19 * slop - 0.03) * smooth(0.2, 0.75, wave(seed, across[i] > 0 ? 'riml' : 'rimr', s / 5.5)) * (1 + 0.5 * wave(seed, 'rimf', s / 1.3)));
          const lac = rim > 0.15 ? clamp(in_ + rim + 0.5) * Math.min(1, rim) : 0;
          if (lac > 0) cv.put(i, lac, LACQUER, 0.004, { gloss: 0.6, rough: 0.35, op: 0 });
        }
        let cov = clamp(in_ + 0.5);
        if (cov <= 0) continue;
        // a child's brush runs dry: the paint breaks up in streaks, and nobody goes back
        if (child > 0) {
          const dry = child * smooth(0.05, 0.75, wave(seed, 'dry', s / 10)), streak = 0.5 + 0.38 * noise(across[i] * 4.2, s / 4, seed + 15) + 0.22 * noise(X / 0.28, Y / 0.28, seed + 16);
          cov *= smooth(dry * 1.35 - 0.22, dry * 1.35, streak);
          if (cov <= 0.02) continue;
        }
        // a small round swell: level with the paper at its sides, roundest over the crack, and wide places are flat on top
        const t = clamp(Math.max(0, in_) / shoulder), dome = (1 - (1 - t) ** 2) * (0.35 + 0.65 * smooth(0, 0.6, t));
        // lacquer never dries quite level; the brush leaves long marks; and one part of the card sits a hair higher than the other
        const swim = 0.016 * noise(X / 3.1, Y / 3.1, seed + 5) + 0.007 * noise(X / 1.2, Y / 1.2, seed + 6);
        const brush = slop * 0.02 * noise(across[i] * 3.1, s / 5, seed + 7), lump = slop ** 1.5 * (0.05 * noise(X / 1.5, Y / 1.5, seed + 8) + 0.022 * noise(X / 0.55, Y / 0.55, seed + 9));
        const step = 0.02 * wave(seed, 'level', s / 60) * clamp(across[i], -1, 1);
        const h = Math.max(0.001, dome * (H + swim + brush + lump + step));
        // powder: every grain lies its own way
        const g1 = noise(X / 0.085, Y / 0.085, seed + 12), g2 = noise(X / 0.19 + 7, Y / 0.19, seed + 13), grit = 0.006 + 0.0035 * slop;
        const tone = 1 + (0.035 + 0.05 * slop) * g1 + 0.03 * g2 + 0.04 * noise(X / 4.5, Y / 4.5, seed + 14) + (g1 > 0.62 ? 0.09 : 0);
        // (rubbed bright in places with a tooth or a pebble, left dull in others)
        const rough = clamp(0.4 + 0.15 * slop + 0.11 * noise(X / 2.7, Y / 2.7, seed + 17) + 0.05 * g2, 0.26, 0.75);
        let c: Rgb = [gold[0] * tone, gold[1] * tone, gold[2] * tone];
        // (thin powder: the red shines through a little)
        const thin = slop * (1 - child) * smooth(0.3, 0.8, wave(seed, 'thin', s / 6) + 0.3 * g2) * 0.4;
        if (thin > 0) c = mix(c, LACQUER, thin * (0.6 + 0.4 * g1));
        // (op: it lies in the crack, so it throws no shadow beside itself)
        cv.put(i, cov, c, h, { gloss: GOLD_GLOSS, rough, op: 0 });
        // (written over what lay below: glue and lacquer do not shine through gold)
        if (cov > 0.6) (cv.gloss[i] = GOLD_GLOSS), (cv.rough[i] = rough), (cv.top[i] = h);
        relief[i] = h + grit * (g1 + 0.6 * g2);
      }
    // dragged gold: a thin torn film, no body
    for (const q of smears)
      near(cv, [q.a, q.b], q.r, (i, d, _k, t, side) => {
        if (!on[i] || f[i] > 0) return;
        const X = ((i % cv.w) + cv.x0) / ppm, Y = (Math.floor(i / cv.w) + cv.y0) / ppm, a = Math.atan2(q.b[1] - q.a[1], q.b[0] - q.a[0]), u = X * Math.cos(a) + Y * Math.sin(a), v = -X * Math.sin(a) + Y * Math.cos(a);
        const streak = 0.5 + 0.5 * noise(u / 5, v / 0.35, seed + 40 + q.k) + 0.25 * noise(u / 1.2, v / 0.2, seed + 41), rim = 1 - smooth(0.5, 1, d / q.r + 0.2 * wave(seed, `sm${q.k}${side}`, t * 6));
        const cov = child * 0.75 * smooth(0.35, 0.95, streak) * rim * (1 - t) ** 0.8;
        if (cov > 0.02) cv.put(i, cov, [gold[0] * 0.95, gold[1] * 0.95, gold[2] * 0.95], 0.012, { gloss: 0.4, rough: 0.5, op: 0 });
      });
    for (const p of dust) {
      const X = p.x - cv.x0, Y = p.y - cv.y0, R = Math.max(1, Math.ceil(p.r + 0.5));
      if (X < -R || Y < -R || X > cv.w + R || Y > cv.h + R) continue;
      for (let y = Math.max(0, Math.floor(Y - R)); y <= Math.min(cv.h - 1, Y + R); y++)
        for (let x = Math.max(0, Math.floor(X - R)); x <= Math.min(cv.w - 1, X + R); x++) {
          const i = y * cv.w + x, d = Math.hypot(x + 0.5 - X, y + 0.5 - Y), cov = p.r < 0.7 ? clamp(1.1 - d) * Math.min(1, Math.PI * p.r * p.r) : clamp(p.r - d + 0.5);
          if (cov > 0 && on[i] && f[i] < 0) cv.put(i, p.solid * cov, [gold[0] * p.v, gold[1] * p.v, gold[2] * p.v], 0.03, { gloss: 0.45, rough: 0.4, op: 0 });
        }
    }
    for (let i = 0; i < N; i++) if (!relief[i]) relief[i] = cv.top[i];
    cv.normals(0, 1, relief);
    const t = cv.sprite(true);
    for (let y = Math.max(0, y0 - ty); y < Math.min(TILE, y1 - ty); y++) {
      const a = Math.max(0, x0 - tx), b = Math.min(TILE, x1 - tx), from = 4 * ((y + PAD) * cv.w + PAD + a), to = 4 * ((y + ty - y0) * W + a + tx - x0), len = 4 * (b - a);
      for (const k of ['alb', 'nrm', 'geo', 'ext'] as const) out[k].set(t[k].subarray(from, from + len), to);
    }
  };
  for (let ty = y0; ty < y1; ty += TILE) for (let tx = x0; tx < x1; tx += TILE) if (touched(tx, ty)) square(tx, ty);
  return out;
}
