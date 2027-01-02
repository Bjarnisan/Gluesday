/**
 * Where ink breaks on a wrinkled sheet (build/worn.ts, CUT-245): along its sharpest folds. The folds are those of the relief that is drawn (sheet/folds.ts foldsUnder, worked out
 * here as the shaders do).
 *
 * A crumpled sheet is a net: folds run straight, or nearly so, from one crossing to the next and turn there with a corner. So the crests of the sharpest
 * folds are followed, laid straight between their corners, and what hangs on no other fold is left out. Ink cracks on the outside of a fold, where it is stretched, and
 * not in a valley (references/05-folds-creases, 1.4).
 *
 * Along a fold the print is rubbed: paler, not bare, in a soft zone to the side that stands higher, most at the crossings. In it runs a thin broken core of bare paper, torn flake
 * by flake, which thins out into single flakes.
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

/** How sharply the sheet is folded, on a grid: for each spot how much its slope turns across the fold (1 / mm, FoldAmount.slope taken in), 0 or less in a valley; the unit vector along the fold;
 *  and the slopes. */
export interface Folded { w: number; h: number; cell: number; much: Float32Array; alongX: Float32Array; alongY: Float32Array; slopeX: Float32Array; slopeY: Float32Array; /** So much only the sharpest tenth of the sheet is bent. */ sharp: number }
const CELL = 0.15, MOST_CELLS = 260_000, SHARPEST = 0.1;
export function foldedAt(wrinkle: number, spot: readonly [number, number], wMm: number, hMm: number): Folded {
  const cell = Math.max(CELL, Math.sqrt((wMm * hMm) / MOST_CELLS)), w = Math.ceil(wMm / cell) + 1, h = Math.ceil(hMm / cell) + 1, n = w * h, sx = new Float32Array(n), sy = new Float32Array(n);
  const relief = foldRelief(wrinkle, spot, wMm, hMm), { slope } = foldAmount(wrinkle), s: [number, number] = [0, 0], much = new Float32Array(n), alongX = new Float32Array(n), alongY = new Float32Array(n), all = new Float32Array(n);
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o++) { relief(i * cell, j * cell, s); sx[o] = s[0] * slope; sy[o] = s[1] * slope; }
  // (a little wider than a cell, or the picture's own dots are folds)
  const r = Math.max(1, Math.round(0.3 / cell)), by = 1 / (2 * r * cell);
  for (let j = r; j < h - r; j++) for (let i = r; i < w - r; i++) {
    const o = j * w + i, xx = (sx[o + r] - sx[o - r]) * by, yy = (sy[o + r * w] - sy[o - r * w]) * by, xy = 0.5 * by * (sx[o + r * w] - sx[o - r * w] + sy[o + r] - sy[o - r]);
    const mid = 0.5 * (xx + yy), q = Math.hypot(0.5 * (xx - yy), xy), a = 0.5 * Math.atan2(2 * xy, xx - yy);
    much[o] = q - mid;
    all[o] = q + Math.abs(mid);
    // (the fold runs across the way it bends)
    alongX[o] = Math.cos(a); alongY[o] = Math.sin(a);
  }
  const sorted = all.slice().sort();
  return { w, h, cell, much, alongX, alongY, slopeX: sx, slopeY: sy, sharp: sorted[Math.floor((1 - SHARPEST) * n)] };
}

/** One fold along which the ink is worn, from a crossing to the next: points (mm) a STEP apart; at each how much of the core is bare (0..1) and half its width, mm; how much the print
 *  beside it is rubbed, how far, mm, and on which side (1: to the right of the way, x right and y down). */
export interface FoldLine { x: Float32Array; y: Float32Array; bare: Float32Array; half: Float32Array; rubbed: Float32Array; wide: Float32Array; side: 1 | -1 }
const STEP = 0.25;
/** Shorter folds are left alone, mm; none is followed farther than that; and over a dip in its sharpness of so many mm. */
const SHORTEST = 2.5, LONGEST = 45, DIP_MM = 0.5;
/** How much of the sheet has worn folds, mm on a cm2 at the most, by Wrinkles: none at 30 %, a few faint ones at half. */
const DENSE = (wrinkle: number): number => 13 * smooth(0.34, 0.85, wrinkle) + 4 * smooth(0.8, 1, wrinkle);
/** What a hand calls straight, mm: a fold that strays less from a straight line is one. And so near to another an end runs into it. */
/** A fold is sharp from so many times what the sharpest tenth begins with: for it is measured on a grid. */
const SURE = 1.19;
/** So sharp, of that, is a fold that makes a crossing though its own ink holds. */
const LESSER = 0.42;
const STRAIGHT = 0.22, MEETS = 0.9;

interface Fold { x: number[]; y: number[]; /** Places in it where it turns with a corner. */ corners: number[] }

/** The few points that say where a line runs, a straight piece from each to the next. */
function corners(x: readonly number[], y: readonly number[]): number[] {
  const keep = new Set([0, x.length - 1]), todo: [number, number][] = [[0, x.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!, dx = x[b] - x[a], dy = y[b] - y[a], l = Math.hypot(dx, dy) || 1;
    let most = STRAIGHT, at = -1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((x[i] - x[a]) * dy - (y[i] - y[a]) * dx) / l; if (d > most) { most = d; at = i; } }
    if (at > 0) { keep.add(at); todo.push([a, at], [at, b]); }
  }
  return [...keep].sort((a, b) => a - b);
}

export function foldLines(wrinkle: number, spot: readonly [number, number], wMm: number, hMm: number): FoldLine[] {
  const dense = DENSE(wrinkle);
  if (dense <= 0.1) return [];
  const f = foldedAt(wrinkle, spot, wMm, hMm), { w, h, cell, much, alongX, alongY, slopeX, slopeY } = f, sharp = SURE * f.sharp, seed = Math.round(spot[0] * 977 + spot[1] * 3571) >>> 0;
  const at = (A: Float32Array, x: number, y: number): number => { const a = clamp(x / cell, 0, w - 1.001), b = clamp(y / cell, 0, h - 1.001), i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, o = j * w + i; return (A[o] * (1 - s) + A[o + 1] * s) * (1 - t) + (A[o + w] * (1 - s) + A[o + w + 1] * s) * t; };
  const place = (x: number, y: number): number => clamp(Math.round(y / cell), 0, h - 1) * w + clamp(Math.round(x / cell), 0, w - 1);
  // the crests of the sharpest folds, the sharpest spot first
  const crests: number[] = [], lesser = new Uint8Array(w * h);
  for (let j = 2; j < h - 2; j++) for (let i = 2; i < w - 2; i++) { const o = j * w + i, x = i * cell, y = j * cell, ax = -alongY[o] * cell, ay = alongX[o] * cell; if (much[o] > LESSER * sharp && much[o] >= at(much, x + ax, y + ay) && much[o] > at(much, x - ax, y - ay)) { lesser[o] = 1; if (much[o] > sharp) crests.push(o); } }
  crests.sort((a, b) => much[b] - much[a]);
  /** Which way a fold that was followed runs through a spot (1 + sixteenths of half a turn); 0: none does. */
  const taken = new Uint8Array(w * h), wayOf = (dx: number, dy: number): number => 1 + (Math.round((16 * Math.atan2(dy, dx)) / Math.PI + 32) % 16), alike = (a: number, b: number): boolean => { const d = Math.abs(a - b); return Math.min(d, 16 - d) <= 3; };
  const follow = (x: number, y: number, dx: number, dy: number, far: number): [number, number][] => {
    const out: [number, number][] = [];
    let weak = 0;
    for (let n = 0; n < far / STEP; n++) {
      x += dx * STEP; y += dy * STEP;
      if (x < 0 || y < 0 || x > wMm || y > hMm) break;
      // (to the crest again: where it is sharpest beside the way)
      let best = 0, top = -Infinity;
      for (let q = -3; q <= 3; q++) { const v = at(much, x - 0.07 * q * dy, y + 0.07 * q * dx) - 0.01 * sharp * Math.abs(q); if (v > top) { top = v; best = q; } }
      x -= 0.06 * best * dy; y += 0.06 * best * dx;
      const o = place(x, y);
      if (taken[o] && alike(taken[o], wayOf(dx, dy))) break;
      weak = top < sharp ? weak + STEP : 0;
      if (weak > DIP_MM) break;
      out.push([x, y]);
      let ax = alongX[o], ay = alongY[o], c = ax * dx + ay * dy;
      if (c < 0) { ax = -ax; ay = -ay; c = -c; }
      if (c > 0.7 && top >= sharp) { dx += 0.5 * ax; dy += 0.5 * ay; const l = Math.hypot(dx, dy); dx /= l; dy /= l; }
    }
    out.length = Math.max(0, out.length - Math.round(weak / STEP));
    return out;
  };
  /** Each point to the crest beside it, and that evened out again between the corners: on the fold, and still as good as straight. */
  const onCrest = (l: Fold): void => {
    const n = l.x.length, off = new Float32Array(n), ends = [0, ...l.corners, n - 1];
    for (let k = 0; k + 1 < ends.length; k++) {
      const a = ends[k], b = ends[k + 1], dx = l.x[b] - l.x[a], dy = l.y[b] - l.y[a], long = Math.hypot(dx, dy) || 1, nx = -dy / long, ny = dx / long;
      for (let m = a; m <= b; m++) { let top = -Infinity; for (let q = -4; q <= 4; q++) { const v = at(much, l.x[m] + 0.06 * q * nx, l.y[m] + 0.06 * q * ny); if (v > top) { top = v; off[m] = 0.06 * q; } } }
      for (let m = a + (k ? 1 : 0); m <= b; m++) { let v = 0, c = 0; for (let g = Math.max(a, m - 5); g <= Math.min(b, m + 5); g++) { v += off[g]; c++; } l.x[m] += (v / c) * nx; l.y[m] += (v / c) * ny; }
    }
  };
  const some: Fold[] = [], most = (dense * wMm * hMm) / 100, r = Math.max(1, Math.round(0.5 / cell));
  let length = 0;
  for (const o of crests) {
    if (length >= most) break;
    if (taken[o]) continue;
    const x = (o % w) * cell, y = Math.floor(o / w) * cell, on = follow(x, y, alongX[o], alongY[o], LONGEST / 2), all = [...follow(x, y, -alongX[o], -alongY[o], LONGEST / 2).reverse(), [x, y] as [number, number], ...on];
    if ((all.length - 1) * STEP < SHORTEST) { taken[o] = 255; continue; }
    const px = all.map((p) => p[0]), py = all.map((p) => p[1]), turns = corners(px, py), line: Fold = { x: [], y: [], corners: [] };
    for (let k = 0; k + 1 < turns.length; k++) {
      const a = turns[k], b = turns[k + 1], n = Math.max(1, Math.round(Math.hypot(px[b] - px[a], py[b] - py[a]) / STEP));
      if (k) line.corners.push(line.x.length);
      // (straight, with a little of its own way left in it)
      for (let m = 0; m < n; m++) { const t = m / n, q = a + t * (b - a), i = Math.floor(q), u = q - i, own = 0.2, j = Math.min(b, i + 1); line.x.push((1 - own) * (px[a] + t * (px[b] - px[a])) + own * (px[i] + u * (px[j] - px[i]))); line.y.push((1 - own) * (py[a] + t * (py[b] - py[a])) + own * (py[i] + u * (py[j] - py[i]))); }
    }
    line.x.push(px[px.length - 1]); line.y.push(py[py.length - 1]);
    onCrest(line);
    // (where the straight way leaves the fold it is no fold of this sharpness: what is left on either side is one each)
    const parts: Fold[] = [];
    let from = 0, weak = 0;
    for (let m = 0; m <= line.x.length; m++) {
      const on = m < line.x.length && at(much, line.x[m], line.y[m]) >= sharp;
      if (on) { weak = 0; continue; }
      weak++;
      if (m < line.x.length && weak < 2) continue;
      const to = m - weak + 1;
      if ((to - from) * STEP >= SHORTEST) parts.push({ x: line.x.slice(from, to), y: line.y.slice(from, to), corners: line.corners.filter((c) => c > from && c < to - 1).map((c) => c - from) });
      from = m + 1;
    }
    for (let m = 0; m < line.x.length; m++) {
      const a = Math.max(0, m - 2), b = Math.min(line.x.length - 1, m + 2), way = wayOf(line.x[b] - line.x[a], line.y[b] - line.y[a]), i = Math.round(line.x[m] / cell), j = Math.round(line.y[m] / cell);
      for (let v = Math.max(0, j - r); v <= Math.min(h - 1, j + r); v++) for (let u = Math.max(0, i - r); u <= Math.min(w - 1, i + r); u++) taken[v * w + u] ||= way;
    }
    some.push(...parts);
    for (const q of parts) length += q.x.length * STEP;
  }
  /** Where the end of a fold runs into another: the spot; true: over the edge of the sheet; null: it ends in nothing. */
  const into = (l: Fold, end: number, all: readonly Fold[]): [number, number] | true | null => {
    const x = l.x[end ? l.x.length - 1 : 0], y = l.y[end ? l.y.length - 1 : 0];
    if (Math.min(x, y, wMm - x, hMm - y) < 0.9) return true;
    let near = MEETS, at: [number, number] | null = null;
    for (const q of all) if (q !== l) for (let i = 0; i < q.x.length; i++) { const d = Math.hypot(q.x[i] - x, q.y[i] - y); if (d < near) { near = d; at = [q.x[i], q.y[i]]; } }
    if (at) return at;
    // (one that is not as sharp, but is one: some of its crest beside the end, running another way)
    const i = l.x.length < 8 ? l.x.length - 1 : 7, dx = end ? x - l.x[l.x.length - 1 - i] : x - l.x[i], dy = end ? y - l.y[l.y.length - 1 - i] : y - l.y[i], long = Math.hypot(dx, dy) || 1, r = Math.ceil(MEETS / cell), a = Math.round(x / cell), b = Math.round(y / cell);
    let more = 0;
    for (let v = Math.max(1, b - r); v <= Math.min(h - 2, b + r); v++) for (let u = Math.max(1, a - r); u <= Math.min(w - 2, a + r); u++) if (lesser[v * w + u] && Math.hypot(u * cell - x, v * cell - y) < MEETS && Math.abs(alongX[v * w + u] * dx + alongY[v * w + u] * dy) < 0.8 * long) more++;
    return more * cell > 0.6 ? [x, y] : null;
  };
  // (what hangs on no other fold and does not run over the edge either goes, and then what hung on that)
  let left = some;
  for (;;) { const now = left.filter((l) => into(l, 0, left) || into(l, 1, left)); if (now.length === left.length) break; left = now; }
  const crossed: [number, number][] = [], ends = left.map((l) => [into(l, 0, left), into(l, 1, left)] as const);
  for (const [i, l] of left.entries()) {
    for (const k of l.corners) crossed.push([l.x[k], l.y[k]]);
    for (const end of [0, 1]) {
      const to = ends[i][end];
      if (!to || to === true) continue;
      crossed.push(to);
    }
  }
  return left.map((l, i): FoldLine => {
    const n = l.x.length, line: FoldLine = { x: Float32Array.from(l.x), y: Float32Array.from(l.y), bare: new Float32Array(n), half: new Float32Array(n), rubbed: new Float32Array(n), wide: new Float32Array(n), side: 1 }, own = 31 * i + 7, hard = smooth(0.4, 0.8, wrinkle);
    const dx = (l.x[n - 1] - l.x[0]) / (n * STEP), dy = (l.y[n - 1] - l.y[0]) / (n * STEP);
    let up = 0;
    for (let m = 0; m < n; m++) for (const q of [-0.9, 0.9]) up += -dy * at(slopeX, l.x[m] - q * dy, l.y[m] + q * dx) + dx * at(slopeY, l.x[m] - q * dy, l.y[m] + q * dx);
    line.side = up >= 0 ? 1 : -1;
    for (let m = 0; m < n; m++) {
      const s = m * STEP, crossing = Math.exp(-crossed.reduce((v, [x, y]) => Math.min(v, Math.hypot(x - l.x[m], y - l.y[m])), 99) / 1.5), thin = Math.min(...[0, 1].map((k) => (ends[i][k] ? 1 : smooth(0, 2, k ? (n - 1) * STEP - s : s)))), bent = clamp(at(much, l.x[m], l.y[m]) / sharp, 0, 2.5) / 2.5;
      const wave = 0.5 + 0.5 * valueNoise2D(s * 0.4, own, seed), small = 0.5 + 0.5 * valueNoise2D(s * 1.5, own + 3, seed);
      line.bare[m] = hard * thin * clamp(0.72 * smooth(0.45, 0.8, 0.62 * wave + 0.25 * small + 0.3 * bent) * (0.35 + 0.65 * bent) + 0.55 * crossing, 0, 1);
      line.half[m] = 0.055 + 0.06 * clamp(0.6 * bent + 0.5 * crossing + 0.3 * small, 0, 1);
      line.rubbed[m] = (0.2 + 0.8 * hard) * thin * clamp(0.75 * smooth(0.42, 0.7, 0.5 + 0.5 * valueNoise2D(s * 0.27, own + 11, seed)) + 0.85 * crossing, 0, 1);
      line.wide[m] = 0.5 + 0.75 * (0.5 + 0.5 * valueNoise2D(s * 0.5, own + 17, seed)) + 0.35 * crossing;
    }
    return line;
  });
}

/** The light rubbed print lets through more than whole one (linear; black is then up to two fifths lighter to the eye), at the most. */
const RUBBED = 0.17;
type Wear = ((x: number, y: number) => number) | null;
/** (the print on a sheet and each word written on it ask for the same) */
const KEPT = 16, kept = new Map<string, Wear>();
/** How much of the ink is gone, asked spot by spot (mm). `grainMm`: how large the paper's fibres are, for the flakes go by them. Null: nothing is worn. */
export function foldWear(wrinkle: number, spot: readonly [number, number], wMm: number, hMm: number, grainMm = 0.1): Wear {
  const key = [wrinkle, ...spot, wMm, hMm, grainMm].join();
  let had = kept.get(key);
  if (had === undefined) had = wearOf(wrinkle, spot, wMm, hMm, grainMm);
  kept.delete(key);
  kept.set(key, had);
  if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
  return had;
}
const NEAR = 1;
function wearOf(wrinkle: number, spot: readonly [number, number], wMm: number, hMm: number, grainMm: number): Wear {
  const lines = foldLines(wrinkle, spot, wMm, hMm), W = Math.ceil(wMm / NEAR) + 1, H = Math.ceil(hMm / NEAR) + 1, seed = Math.round(spot[0] * 977 + spot[1] * 3571) >>> 0, fine = 1 / clamp(grainMm, 0.06, 0.16);
  if (!lines.length) return null;
  const cells: (number[] | undefined)[] = new Array(W * H);
  for (const [n, l] of lines.entries()) for (let i = 0; i + 1 < l.x.length; i++) {
    const pad = Math.max(0.4, l.rubbed[i] > 0.01 || l.rubbed[i + 1] > 0.01 ? 1.2 * Math.max(l.wide[i], l.wide[i + 1]) : 0), x0 = Math.floor((Math.min(l.x[i], l.x[i + 1]) - pad) / NEAR), x1 = Math.floor((Math.max(l.x[i], l.x[i + 1]) + pad) / NEAR), y0 = Math.floor((Math.min(l.y[i], l.y[i + 1]) - pad) / NEAR), y1 = Math.floor((Math.max(l.y[i], l.y[i + 1]) + pad) / NEAR);
    for (let b = Math.max(0, y0); b <= Math.min(H - 1, y1); b++) for (let a = Math.max(0, x0); a <= Math.min(W - 1, x1); a++) (cells[b * W + a] ??= []).push(n, i);
  }
  return (x, y) => {
    const list = x >= 0 && y >= 0 ? cells[Math.floor(y / NEAR) * W + Math.floor(x / NEAR)] : undefined;
    if (!list) return 0;
    let bare = 0, rubbed = 0;
    for (let k = 0; k < list.length; k += 2) {
      const l = lines[list[k]], i = list[k + 1], ax = l.x[i], ay = l.y[i], bx = l.x[i + 1] - ax, by = l.y[i + 1] - ay, long = bx * bx + by * by || 1, t = clamp(((x - ax) * bx + (y - ay) * by) / long, 0, 1), px = x - ax - t * bx, py = y - ay - t * by, d = Math.hypot(px, py);
      const mix = (A: Float32Array): number => A[i] * (1 - t) + A[i + 1] * t, half = mix(l.half), right = (bx * py - by * px) * l.side > 0;
      // (flakes: the nearer to the fold, the more of them are off)
      if (d < 3.2 * half) bare = Math.max(bare, mix(l.bare) * (1.25 - 0.55 * (d / half) ** 1.15));
      const wide = mix(l.wide) * (right ? 1 : 0.22);
      if (d < wide) rubbed = Math.max(rubbed, mix(l.rubbed) * (1 - d / wide) ** 1.4);
    }
    if (bare <= 0 && rubbed <= 0) return 0;
    const flake = 0.5 + 0.5 * (0.62 * valueNoise2D(x * fine * 0.8, y * fine * 0.8, seed) + 0.45 * valueNoise2D(x * fine * 1.9, y * fine * 1.9, seed + 5)), tooth = 0.5 + 0.5 * valueNoise2D(x * fine * 1.3, y * fine * 1.3, seed + 9);
    const off = smooth(0.94 - 0.08, 0.94 + 0.08, flake + 0.62 * bare - 0.0), soft = RUBBED * rubbed * (0.35 + 1.1 * tooth * tooth + 0.35 * (0.5 + 0.5 * valueNoise2D(x * 1.1, y * 1.1, seed + 13)));
    return Math.max(bare > 0 ? off * (0.72 + 0.28 * tooth) : 0, soft);
  };
}
