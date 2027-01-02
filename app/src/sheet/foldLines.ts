/**
 * Where ink breaks on a wrinkled sheet (build/worn.ts, CUT-245): along its sharpest folds, as lines. The folds are those of the relief that is drawn (sheet/folds.ts foldsUnder,
 * worked out here as the shaders do); only the sharpest tenth or so of their length, each followed as far as it stays sharp. Along most of a line the ink is half worn, here and
 * there and where two lines cross the paper is bare, and in between it is whole.
 *
 * (The large sheet's own picture of cracks, which the shaders still show on the paper's face, is not asked: its cracks are those of the ball it was, hundreds of short ones at all
 * angles, and as broken ink they read as snow.)
 */
import { smoothedPicture } from '../raytrace/smoothed';
import { MOMENT_RANGE, SLOPE_RANGE } from '../three/material/noise';
import { mulberry32 } from '../util/random';
import { valueNoise2D } from '../geometry/noise';
import { BROAD_GAIN, BROAD_MM, EVEN_LEAST, EVEN_MOST, EVEN_POWER, foldAmount, foldsAt, SLOW_APART_MM, SLOW_MM } from './folds';

const PX = 1024, clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** The large sheet in ever coarser pictures (slope x, slope y, mean square), as the graphics card keeps them. */
interface Level { n: number; d: Float32Array }
const levels = new WeakMap<Uint8Array, Level[]>();
function levelsOf(tex: Uint8Array): Level[] {
  let all = levels.get(tex);
  if (all) return all;
  const first = new Float32Array(3 * PX * PX), k = SLOPE_RANGE / 127;
  for (let i = 0; i < PX * PX; i++) { first[3 * i] = (tex[4 * i] - 128) * k; first[3 * i + 1] = (tex[4 * i + 1] - 128) * k; first[3 * i + 2] = (tex[4 * i + 2] * MOMENT_RANGE) / 255; }
  all = [{ n: PX, d: first }];
  for (let n = PX / 2; n >= 4; n /= 2) {
    const up = all[all.length - 1], d = new Float32Array(3 * n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
      const o = 3 * (2 * j * up.n + 2 * i) + c, q = 3 * up.n;
      d[3 * (j * n + i) + c] = 0.25 * (up.d[o] + up.d[o + 3] + up.d[o + q] + up.d[o + q + 3]);
    }
    all.push({ n, d });
  }
  levels.set(tex, all);
  return all;
}
function read({ n, d }: Level, u: number, v: number, c: number): number {
  const a = clamp(u * n - 0.5, 0, n - 1.001), b = clamp(v * n - 0.5, 0, n - 1.001), i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, o = 3 * (j * n + i) + c, q = 3 * n;
  return (d[o] * (1 - s) + d[o + 3] * s) * (1 - t) + (d[o + q] * (1 - s) + d[o + q + 3] * s) * t;
}

/** The slope of a wrinkled sheet of w x h mm at mm from its top left, y down, as it is drawn (foldsUnder), in units of FoldAmount.slope. What is broad is asked every BROAD_STEP mm. */
const BROAD_STEP = 1.5;
export function foldRelief(wrinkle: number, spot: readonly [number, number], w: number, h: number): (x: number, y: number, out: [number, number]) => void {
  const all = levelsOf(smoothedPicture()), [px, py, turn, k] = foldsAt(spot, w, h), { fine } = foldAmount(wrinkle), again = Math.max(0, fine - 1), sharp = Math.min(fine, 1), top = all[0];
  const deep = (u: number, v: number, lod: number, c: number): number => { const l = clamp(lod, 0, all.length - 1), i = Math.min(all.length - 2, Math.floor(l)), t = l - i; return read(all[i], u, v, c) * (1 - t) + read(all[i + 1], u, v, c) * t; };
  const four = (u: number, v: number, o: number, lod: number, c: number): number => 0.25 * (deep(u + o, v + 0.4 * o, lod, c) + deep(u - o, v - 0.4 * o, lod, c) + deep(u - 0.4 * o, v + o, lod, c) + deep(u + 0.4 * o, v - o, lod, c));
  const broad = Math.log2(BROAD_MM * PX * k), slow = Math.log2(SLOW_MM * PX * k), ob = (BROAD_MM / 2.6) * k, os = SLOW_APART_MM * k;
  /** Place on the large sheet, and whether it is mirrored there. */
  const at = (x: number, y: number): [number, number, boolean, boolean] => {
    let a = x - w / 2, b = y - h / 2;
    if (turn & 1) [a, b] = [b, a];
    if (turn & 2) a = -a;
    if (turn & 4) b = -b;
    a = a * k + px; b = b * k + py;
    const i = Math.floor(a), j = Math.floor(b), m = (i & 1) !== 0, n = (j & 1) !== 0;
    a -= i; b -= j;
    return [m ? 1 - a : a, n ? 1 - b : b, m, n];
  };
  const W = Math.ceil(w / BROAD_STEP) + 2, H = Math.ceil(h / BROAD_STEP) + 2, wide = new Float32Array(3 * W * H);
  for (let j = 0, o = 0; j < H; j++) for (let i = 0; i < W; i++, o += 3) {
    const [u, v] = at(i * BROAD_STEP, j * BROAD_STEP);
    for (const c of [0, 1]) wide[o + c] = (BROAD_GAIN - sharp) * four(u, v, ob, broad, c) - BROAD_GAIN * four(u, v, os, slow, c);
    let much = deep(u, v, slow, 2);
    if (again > 0) {
      const a = 1 - v, b = u;
      wide[o] += again * -four(a, b, os, slow, 1);
      wide[o + 1] += again * four(a, b, os, slow, 0);
      much = (much + again * deep(a, b, slow, 2)) / (1 + again);
    }
    wide[o + 2] = clamp(Math.max(much, 0.01) ** -EVEN_POWER, EVEN_LEAST, EVEN_MOST);
  }
  return (x, y, out) => {
    const [u, v, m, n] = at(x, y), a = clamp(x / BROAD_STEP, 0, W - 1.001), b = clamp(y / BROAD_STEP, 0, H - 1.001), i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, o = 3 * (j * W + i), q = 3 * W;
    const mean = (c: number): number => (wide[o + c] * (1 - s) + wide[o + 3 + c] * s) * (1 - t) + (wide[o + q + c] * (1 - s) + wide[o + q + 3 + c] * s) * t;
    let sx = mean(0) + sharp * read(top, u, v, 0), sy = mean(1) + sharp * read(top, u, v, 1);
    if (again > 0) { sx += again * read(top, 1 - v, u, 1); sy -= again * read(top, 1 - v, u, 0); }
    const even = mean(2);
    sx *= even; sy *= even;
    if (m) sx = -sx;
    if (n) sy = -sy;
    if (turn & 2) sx = -sx;
    if (turn & 4) sy = -sy;
    out[0] = turn & 1 ? sy : sx;
    out[1] = turn & 1 ? sx : sy;
  };
}

/** How sharply the sheet is folded, on a grid: for each spot how much (1 / mm, FoldAmount.slope taken in), and which way the fold runs (a unit vector). */
export interface Folded { w: number; h: number; cell: number; much: Float32Array; alongX: Float32Array; alongY: Float32Array }
const CELL = 0.2, MOST_CELLS = 260_000, VALLEY = 0.75;
export function foldedAt(wrinkle: number, spot: readonly [number, number], wMm: number, hMm: number): Folded {
  const cell = Math.max(CELL, Math.sqrt((wMm * hMm) / MOST_CELLS)), w = Math.ceil(wMm / cell) + 1, h = Math.ceil(hMm / cell) + 1, sx = new Float32Array(w * h), sy = new Float32Array(w * h);
  const relief = foldRelief(wrinkle, spot, wMm, hMm), { slope } = foldAmount(wrinkle), s: [number, number] = [0, 0], much = new Float32Array(w * h), alongX = new Float32Array(w * h), alongY = new Float32Array(w * h);
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o++) { relief(i * cell, j * cell, s); sx[o] = s[0] * slope; sy[o] = s[1] * slope; }
  // (a little wider than a cell, or the picture's own dots are folds)
  const r = Math.max(1, Math.round(0.3 / cell)), by = 1 / (2 * r * cell);
  for (let j = r; j < h - r; j++) for (let i = r; i < w - r; i++) {
    const o = j * w + i, xx = (sx[o + r] - sx[o - r]) * by, yy = (sy[o + r * w] - sy[o - r * w]) * by, xy = 0.5 * by * (sx[o + r * w] - sx[o - r * w] + sy[o + r] - sy[o - r]);
    const mid = 0.5 * (xx + yy), q = Math.hypot(0.5 * (xx - yy), xy), ridge = -(mid - q), valley = VALLEY * (mid + q), top = ridge >= valley;
    much[o] = Math.max(0, ridge, valley);
    // (the fold runs across the way it bends)
    const a = 0.5 * Math.atan2(2 * xy, xx - yy) + (top ? 0 : Math.PI / 2);
    alongX[o] = Math.cos(a); alongY[o] = Math.sin(a);
  }
  return { w, h, cell, much, alongX, alongY };
}
/** The crests of the folds: spots that are bent more than those beside them, as places in the grid, the sharpest first. */
export function crestsOf({ w, h, much, alongX, alongY }: Folded): Int32Array {
  const out: number[] = [];
  for (let j = 2; j < h - 2; j++) for (let i = 2; i < w - 2; i++) {
    const o = j * w + i, v = much[o];
    if (!v) continue;
    const ax = -alongY[o], ay = alongX[o], side = (q: number): number => { const x = i + q * ax, y = j + q * ay, a = Math.floor(x), b = Math.floor(y), s = x - a, t = y - b, k = b * w + a; return (much[k] * (1 - s) + much[k + 1] * s) * (1 - t) + (much[k + w] * (1 - s) + much[k + w + 1] * s) * t; };
    if (v >= side(1) && v > side(-1)) out.push(o);
  }
  return Int32Array.from(out).sort((a, b) => much[b] - much[a]);
}

/** One line of worn ink: points (mm) a STEP apart; at each how much of the ink is gone (0..1, of the light it lets through), and half its width, mm. */
export interface FoldLine { x: Float32Array; y: Float32Array; gone: Float32Array; half: Float32Array }
const STEP = 0.25;
/** Lines are so long, mm; shorter ones are none. */
const SHORTEST = 8, LONGEST = 40;
/** This share of the length of all folds breaks, by Wrinkles: none at 30 %, some faint lines at half. */
const SHARE = (wrinkle: number): number => 0.125 * smooth(0.34, 0.85, wrinkle) + 0.035 * smooth(0.8, 1, wrinkle);
/** A line goes on while the fold is at least so sharp, as a share of the sharpness that begins one; and over a dip of so many mm. */
const GOES_ON = 0.42, DIP_MM = 1.5;

export function foldLines(wrinkle: number, spot: readonly [number, number], wMm: number, hMm: number): FoldLine[] {
  const share = SHARE(wrinkle);
  if (share <= 0.001) return [];
  const f = foldedAt(wrinkle, spot, wMm, hMm), crests = crestsOf(f), { w, h, cell, much, alongX, alongY } = f, lines: FoldLine[] = [];
  if (!crests.length) return lines;
  const seed = Math.round(spot[0] * 977 + spot[1] * 3571) >>> 0, rnd = mulberry32(seed ^ 0x6f1d), least = Math.min(SHORTEST, 0.5 * Math.max(wMm, hMm));
  const begins = much[crests[Math.min(crests.length - 1, Math.floor(share * crests.length))]], goesOn = GOES_ON * begins, most = share * crests.length * cell;
  const at = (A: Float32Array, x: number, y: number): number => { const a = clamp(x / cell, 0, w - 1.001), b = clamp(y / cell, 0, h - 1.001), i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, o = j * w + i; return (A[o] * (1 - s) + A[o + 1] * s) * (1 - t) + (A[o + w] * (1 - s) + A[o + w + 1] * s) * t; };
  /** Which way a line runs through a spot (1 + sixteenths of half a turn); 0: none does. */
  const taken = new Uint8Array(w * h), wayOf = (dx: number, dy: number): number => 1 + (Math.round((16 * Math.atan2(dy, dx)) / Math.PI + 32) % 16);
  const alike = (a: number, b: number): boolean => { const d = Math.abs(a - b); return Math.min(d, 16 - d) <= 3; };
  const place = (x: number, y: number): number => clamp(Math.round(y / cell), 0, h - 1) * w + clamp(Math.round(x / cell), 0, w - 1);
  /** From a spot on along the fold: every STEP a point, as far as it is sharp. */
  const follow = (x: number, y: number, dx: number, dy: number, far: number): [number, number][] => {
    const out: [number, number][] = [];
    let weak = 0;
    for (let n = 0; n < far / STEP; n++) {
      x += dx * STEP; y += dy * STEP;
      if (x < 0 || y < 0 || x > wMm || y > hMm) break;
      // (to the crest again: where it is sharpest beside the way)
      let best = 0, top = -1;
      for (let q = -2; q <= 2; q++) { const v = at(much, x - 0.09 * q * dy, y + 0.09 * q * dx) * (1 - 0.04 * Math.abs(q)); if (v > top) { top = v; best = q; } }
      x -= 0.06 * best * dy; y += 0.06 * best * dx;
      const o = place(x, y);
      if (taken[o] && alike(taken[o], wayOf(dx, dy))) break;
      weak = top < goesOn ? weak + STEP : 0;
      if (weak > DIP_MM) break;
      out.push([x, y]);
      let ax = alongX[o], ay = alongY[o], c = ax * dx + ay * dy;
      if (c < 0) { ax = -ax; ay = -ay; c = -c; }
      // (a fold that runs across does not turn the line; and no line turns on the spot)
      if (c > 0.75 && top >= goesOn) { dx += 0.35 * ax; dy += 0.35 * ay; const l = Math.hypot(dx, dy); dx /= l; dy /= l; }
    }
    out.length = Math.max(0, out.length - Math.round(weak / STEP));
    return out;
  };
  let length = 0;
  for (const o of crests) {
    if (much[o] < begins || length >= most) break;
    if (taken[o]) continue;
    const x = (o % w) * cell, y = Math.floor(o / w) * cell, far = LONGEST * (0.3 + 0.7 * rnd()), on = follow(x, y, alongX[o], alongY[o], far), back = follow(x, y, -alongX[o], -alongY[o], far - on.length * STEP), all = [...back.reverse(), [x, y] as [number, number], ...on];
    if ((all.length - 1) * STEP < least) { taken[o] = 255; continue; }
    length += all.length * STEP;
    const n = all.length, line: FoldLine = { x: new Float32Array(n), y: new Float32Array(n), gone: new Float32Array(n), half: new Float32Array(n) }, own = Math.floor(rnd() * 1e6);
    for (let i = 0; i < n; i++) {
      const [X, Y] = all[i], a = all[Math.max(0, i - 2)], b = all[Math.min(n - 1, i + 2)], way = wayOf(b[0] - a[0], b[1] - a[1]), r = Math.round(0.45 / cell), p = Math.round(X / cell), q = Math.round(Y / cell);
      line.x[i] = X; line.y[i] = Y;
      const s = i * STEP, ends = smooth(0, 2.5, Math.min(s, (n - 1) * STEP - s)), sharp = clamp(at(much, X, Y) / begins, 0, 2);
      const wave = valueNoise2D(s * 0.33, own, seed), small = valueNoise2D(s * 1.3, own + 7, seed), here = 0.5 + 0.5 * wave + 0.18 * small;
      let crossed = 0;
      for (let v = Math.max(0, q - r); v <= Math.min(h - 1, q + r); v++) for (let u = Math.max(0, p - r); u <= Math.min(w - 1, p + r); u++) { const k = v * w + u; if (taken[k] && taken[k] < 200 && !alike(taken[k], way)) crossed = 1; }
      // gaps, then half worn, then bare in short bits
      const there = smooth(0.2, 0.34, here) * (0.25 + 0.75 * ends), bits = 0.5 + 0.5 * valueNoise2D(s * 0.62, own + 19, seed), bare = Math.max(smooth(0.74, 0.9, bits + 0.08 * (sharp - 1)) * ends, 0.95 * crossed) * smooth(0.45, 0.8, wrinkle) * smooth(0.4, 0.75, sharp);
      line.gone[i] = there * (HALF[0] + (HALF[1] - HALF[0]) * clamp(0.5 * (here + 0.6 * sharp) - 0.1, 0, 1)) * (0.5 + 0.5 * smooth(0.4, 0.75, wrinkle)) * (1 - bare) + bare * Math.max(there, 0.9 * crossed);
      line.half[i] = 0.5 * (WIDE[0] + (WIDE[1] - WIDE[0]) * clamp(0.3 * sharp + 0.35 * here + 0.25 * bare, 0, 1)) * (0.6 + 0.4 * ends);
    }
    for (let i = 0; i < n; i++) {
      const a = all[Math.max(0, i - 2)], b = all[Math.min(n - 1, i + 2)], way = wayOf(b[0] - a[0], b[1] - a[1]), r = Math.round(0.45 / cell), p = Math.round(all[i][0] / cell), q = Math.round(all[i][1] / cell);
      for (let v = Math.max(0, q - r); v <= Math.min(h - 1, q + r); v++) for (let u = Math.max(0, p - r); u <= Math.min(w - 1, p + r); u++) taken[v * w + u] ||= way;
    }
    lines.push(line);
  }
  return lines;
}
/** How much light half worn ink lets through (linear: to the eye black is then a third to just over a half lighter), and how wide a line is, mm. */
const HALF = [0.07, 0.26] as const, WIDE = [0.1, 0.25] as const;

/** The same lines, asked spot by spot: how much of the ink is gone. Null: there are none. */
const NEAR = 1, SOFT = 0.05;
type Wear = ((x: number, y: number) => number) | null;
/** (the print on a sheet and each word written on it ask for the same) */
const KEPT = 16, kept = new Map<string, Wear>();
export function foldWear(wrinkle: number, spot: readonly [number, number], wMm: number, hMm: number): Wear {
  const key = [wrinkle, ...spot, wMm, hMm].join();
  let had = kept.get(key);
  if (had === undefined) had = wearOf(wrinkle, spot, wMm, hMm);
  kept.delete(key);
  kept.set(key, had);
  if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
  return had;
}
function wearOf(wrinkle: number, spot: readonly [number, number], wMm: number, hMm: number): Wear {
  const lines = foldLines(wrinkle, spot, wMm, hMm), W = Math.ceil(wMm / NEAR) + 1, H = Math.ceil(hMm / NEAR) + 1, seed = Math.round(spot[0] * 977 + spot[1] * 3571) >>> 0;
  if (!lines.length) return null;
  const cells: (number[] | undefined)[] = new Array(W * H);
  for (const [n, l] of lines.entries()) for (let i = 0; i + 1 < l.x.length; i++) {
    if (!l.gone[i] && !l.gone[i + 1]) continue;
    const pad = 0.3, x0 = Math.floor((Math.min(l.x[i], l.x[i + 1]) - pad) / NEAR), x1 = Math.floor((Math.max(l.x[i], l.x[i + 1]) + pad) / NEAR), y0 = Math.floor((Math.min(l.y[i], l.y[i + 1]) - pad) / NEAR), y1 = Math.floor((Math.max(l.y[i], l.y[i + 1]) + pad) / NEAR);
    for (let b = Math.max(0, y0); b <= Math.min(H - 1, y1); b++) for (let a = Math.max(0, x0); a <= Math.min(W - 1, x1); a++) (cells[b * W + a] ??= []).push(n, i);
  }
  return (x, y) => {
    const list = x >= 0 && y >= 0 ? cells[Math.floor(y / NEAR) * W + Math.floor(x / NEAR)] : undefined;
    if (!list) return 0;
    let most = 0;
    // (its sides are torn: uneven by some hundredths of a mm)
    const rag = 0.035 * valueNoise2D(x * 7, y * 7, seed);
    for (let k = 0; k < list.length; k += 2) {
      const l = lines[list[k]], i = list[k + 1], ax = l.x[i], ay = l.y[i], bx = l.x[i + 1] - ax, by = l.y[i + 1] - ay, t = clamp(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1), 0, 1);
      const d = Math.hypot(x - ax - t * bx, y - ay - t * by) + rag, half = l.half[i] * (1 - t) + l.half[i + 1] * t;
      if (d < half + SOFT) most = Math.max(most, (l.gone[i] * (1 - t) + l.gone[i + 1] * t) * (1 - smooth(half - SOFT, half + SOFT, d)));
    }
    return most;
  };
}
