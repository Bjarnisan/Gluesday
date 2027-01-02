/**
 * Where print is rubbed on a wrinkled sheet (build/worn.ts, CUT-245): along its sharp folds. The folds are those of the relief that is drawn (sheet/folds.ts foldsUnder, worked out
 * here as the shaders do).
 *
 * Measured on a dark print on thin glossy paper that was wrinkled and laid flat, as the share between the ink (0) and the bare paper (1): it is pale, not white. Nearly all of a
 * line lies at 0.05 to 0.35, and only flecks under 1 mm where folds meet go over 0.5. It is soft, some 1.3 mm to either side and 3 at the most, with no hard side; it runs from
 * meeting point to meeting point like the veins of a leaf, branches there and gets weaker until it is gone; and there is much of it: 10 to 15 % of the sheet is lighter by 0.05 and
 * more. The sharper the fold, the paler. Close to, it is a fine speckle of paper between the ink, not a veil.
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

/** How sharply the sheet is folded, on a grid: for each spot how much its slope turns across the fold (1 / mm, FoldAmount.slope taken in), and the unit vector along the fold. */
export interface Folded { w: number; h: number; cell: number; much: Float32Array; alongX: Float32Array; alongY: Float32Array; /** So much only the sharpest tenth of the sheet is bent. */ sharp: number }
/** (a fold that is pressed together, not stretched, is rubbed a little less) */
const CELL = 0.15, MOST_CELLS = 260_000, SHARPEST = 0.1, VALLEY = 0.85;
/** Where the paper is in its picture, mm: x0, y0, x1, y1. A piece's picture is wider than the piece, by half and more. */
export type Box = readonly [number, number, number, number];
export function foldedAt(wrinkle: number, spot: readonly [number, number], picW: number, picH: number, [x0, y0, x1, y1]: Box): Folded {
  const wMm = x1 - x0, hMm = y1 - y0;
  const cell = Math.max(CELL, Math.sqrt((wMm * hMm) / MOST_CELLS)), w = Math.ceil(wMm / cell) + 1, h = Math.ceil(hMm / cell) + 1, n = w * h, sx = new Float32Array(n), sy = new Float32Array(n);
  const relief = foldRelief(wrinkle, spot, picW, picH), { slope } = foldAmount(wrinkle), s: [number, number] = [0, 0], much = new Float32Array(n), alongX = new Float32Array(n), alongY = new Float32Array(n);
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o++) { relief(x0 + i * cell, y0 + j * cell, s); sx[o] = s[0] * slope; sy[o] = s[1] * slope; }
  // (a little wider than a cell, or the picture's own dots are folds)
  const r = Math.max(1, Math.round(0.3 / cell)), by = 1 / (2 * r * cell);
  for (let j = r; j < h - r; j++) for (let i = r; i < w - r; i++) {
    const o = j * w + i, xx = (sx[o + r] - sx[o - r]) * by, yy = (sy[o + r * w] - sy[o - r * w]) * by, xy = 0.5 * by * (sx[o + r * w] - sx[o - r * w] + sy[o + r] - sy[o - r]);
    const mid = 0.5 * (xx + yy), q = Math.hypot(0.5 * (xx - yy), xy), ridge = q - mid, valley = VALLEY * (q + mid), a = 0.5 * Math.atan2(2 * xy, xx - yy) + (ridge >= valley ? 0 : Math.PI / 2);
    much[o] = Math.max(ridge, valley);
    // (the fold runs across the way it bends)
    alongX[o] = Math.cos(a); alongY[o] = Math.sin(a);
  }
  const sorted = much.slice().sort();
  return { w, h, cell, much, alongX, alongY, sharp: sorted[Math.floor((1 - SHARPEST) * n)] };
}

/** One fold along which the print is rubbed: points (mm) a STEP apart; at each how much (the share that shows of the paper, in the middle of the line), and how far to either side, mm. */
export interface FoldLine { x: Float32Array; y: Float32Array; rubbed: Float32Array; wide: Float32Array }
const STEP = 0.25;
/** A fold is followed from where it is so sharp (1: the sharpest tenth of the sheet) until it is no more than that, over a dip of so many mm; shorter than that it is none, longer it is two. */
const BEGINS = 1.35, GOES_ON = 0.6, DIP_MM = 0.75, SHORTEST = 3, LONGEST = 60;
/** How much of the sheet has rubbed folds, mm on a cm2, by Wrinkles: none at 30 %, a few faint ones at half. */
const DENSE = (wrinkle: number): number => 9.3 * smooth(0.34, 0.8, wrinkle) + 1.5 * smooth(0.8, 1, wrinkle);
/** What strays less from a straight line is straight, mm; and an end so near to another fold runs into it. */
const STRAIGHT = 0.22, MEETS = 1.2;
/** The least of a net that is drawn, mm: no line stands alone. */
const NET_MM = 14;

interface Fold { x: number[]; y: number[]; corners: number[] }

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

/** The rubbed folds of a sheet whose picture is picW x picH mm; `box`: where in it there is paper. Places are mm in the picture. */
export function foldLines(wrinkle: number, spot: readonly [number, number], picW: number, picH: number, box: Box = [0, 0, picW, picH]): FoldLine[] {
  const key = [wrinkle, ...spot, picW, picH, ...box].join();
  let had = nets.get(key);
  if (!had) nets.set(key, (had = netOf(wrinkle, spot, picW, picH, box)));
  if (nets.size > KEPT) nets.delete(nets.keys().next().value!);
  return had;
}
/** (the rubbed print and the cracks in its coat go by the same folds) */
const nets = new Map<string, FoldLine[]>();
/** How hard the sheet is bent along a fold, 0..1, for a coat that splits there (coatCracks.ts). */
export const hardOf = (l: FoldLine): Float32Array => l.rubbed.map((v) => Math.min(1, v / PALE));
function netOf(wrinkle: number, spot: readonly [number, number], picW: number, picH: number, box: Box): FoldLine[] {
  const [x0, y0] = box, wMm = box[2] - x0, hMm = box[3] - y0;
  const dense = DENSE(wrinkle);
  if (dense <= 0.1) return [];
  const f = foldedAt(wrinkle, spot, picW, picH, box), { w, h, cell, much, alongX, alongY, sharp } = f, seed = Math.round(spot[0] * 977 + spot[1] * 3571) >>> 0;
  const at = (A: Float32Array, x: number, y: number): number => { const a = clamp(x / cell, 0, w - 1.001), b = clamp(y / cell, 0, h - 1.001), i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, o = j * w + i; return (A[o] * (1 - s) + A[o + 1] * s) * (1 - t) + (A[o + w] * (1 - s) + A[o + w + 1] * s) * t; };
  const place = (x: number, y: number): number => clamp(Math.round(y / cell), 0, h - 1) * w + clamp(Math.round(x / cell), 0, w - 1);
  // the crests of the sharpest folds, the sharpest spot first
  const crests: number[] = [];
  for (let j = 2; j < h - 2; j++) for (let i = 2; i < w - 2; i++) { const o = j * w + i, x = i * cell, y = j * cell, ax = -alongY[o] * cell, ay = alongX[o] * cell; if (much[o] > BEGINS * sharp && much[o] >= at(much, x + ax, y + ay) && much[o] > at(much, x - ax, y - ay)) crests.push(o); }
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
      if (taken[o] && alike(taken[o], wayOf(dx, dy))) { out.push([x, y]); weak = 0; break; }
      weak = top < GOES_ON * sharp ? weak + STEP : 0;
      if (weak > DIP_MM) break;
      out.push([x, y]);
      let ax = alongX[o], ay = alongY[o], c = ax * dx + ay * dy;
      if (c < 0) { ax = -ax; ay = -ay; c = -c; }
      if (c > 0.7 && top >= GOES_ON * sharp) { dx += 0.5 * ax; dy += 0.5 * ay; const l = Math.hypot(dx, dy); dx /= l; dy /= l; }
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
  // (more than is drawn: of these the nets that hang together best are taken)
  const some: Fold[] = [], most = (dense * wMm * hMm) / 100, r = Math.max(1, Math.round(0.5 / cell));
  let length = 0;
  for (const o of crests) {
    if (length >= 1.25 * most) break;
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
    for (let m = 0; m < line.x.length; m++) {
      const a = Math.max(0, m - 2), b = Math.min(line.x.length - 1, m + 2), way = wayOf(line.x[b] - line.x[a], line.y[b] - line.y[a]), i = Math.round(line.x[m] / cell), j = Math.round(line.y[m] / cell);
      for (let v = Math.max(0, j - r); v <= Math.min(h - 1, j + r); v++) for (let u = Math.max(0, i - r); u <= Math.min(w - 1, i + r); u++) taken[v * w + u] ||= way;
    }
    some.push(line);
    length += line.x.length * STEP;
  }
  // where they meet: an end beside another fold is drawn up to it; and folds that cross
  const net = some.map((_, i) => i), root = (i: number): number => { while (net[i] !== i) i = net[i] = net[net[i]]; return i; }, meets: [number, number][] = [], held = some.map(() => [false, false]);
  for (const [i, l] of some.entries()) for (const end of [0, 1]) {
    const x = l.x[end ? l.x.length - 1 : 0], y = l.y[end ? l.y.length - 1 : 0];
    if (Math.min(x, y, wMm - x, hMm - y) < 0.6) { held[i][end] = true; continue; }
    let near = MEETS, to: [number, number, number] | null = null;
    for (const [k, q] of some.entries()) if (k !== i) for (let m = 0; m < q.x.length; m++) { const d = Math.hypot(q.x[m] - x, q.y[m] - y); if (d < near) { near = d; to = [q.x[m], q.y[m], k]; } }
    if (!to) continue;
    held[i][end] = true;
    net[root(i)] = root(to[2]);
    meets.push([to[0], to[1]]);
    for (let m = 1, n = Math.round(near / STEP); m <= n; m++) { const X = x + (m / n) * (to[0] - x), Y = y + (m / n) * (to[1] - y); if (end) l.x.push(X), l.y.push(Y); else l.x.unshift(X), l.y.unshift(Y); }
  }
  const boxes = some.map((l) => [Math.min(...l.x), Math.min(...l.y), Math.max(...l.x), Math.max(...l.y)]);
  for (let i = 0; i < some.length; i++) for (let k = 0; k < i; k++) {
    if (boxes[i][0] > boxes[k][2] + 0.3 || boxes[k][0] > boxes[i][2] + 0.3 || boxes[i][1] > boxes[k][3] + 0.3 || boxes[k][1] > boxes[i][3] + 0.3) continue;
    let near = 0.3, spot: [number, number] | null = null;
    for (let m = 0; m < some[i].x.length; m++) for (let q = 0; q < some[k].x.length; q++) { const d = Math.hypot(some[i].x[m] - some[k].x[q], some[i].y[m] - some[k].y[q]); if (d < near) { near = d; spot = [some[i].x[m], some[i].y[m]]; } }
    if (spot) { net[root(i)] = root(k); meets.push(spot); }
  }
  // the nets that are worth most, whole
  const whole = new Map<number, { all: number[]; long: number; worth: number }>();
  for (const [i, l] of some.entries()) { const k = root(i), q = whole.get(k) ?? { all: [], long: 0, worth: 0 }; whole.set(k, q); q.all.push(i); q.long += l.x.length * STEP; for (let m = 0; m < l.x.length; m++) q.worth += Math.min(3, at(much, l.x[m], l.y[m]) / sharp); }
  const left: number[] = [], least = Math.min(NET_MM, 0.5 * Math.max(wMm, hMm));
  let drawn = 0;
  for (const q of [...whole.values()].sort((a, b) => b.worth - a.worth)) { if (drawn >= most) break; if (q.all.length < 2 || q.long < least || (drawn && drawn + q.long > 1.15 * most)) continue; left.push(...q.all); drawn += q.long; }
  // (a few short nets: each fold is rubbed a little wider, many long ones: less wide. As much of every sheet is rubbed)
  const even = clamp(most / Math.max(1, drawn), 0.85, 1.35);
  const hard = 0.3 + 0.7 * smooth(0.4, 0.8, wrinkle);
  return left.map((i): FoldLine => {
    const l = some[i], n = l.x.length, line: FoldLine = { x: Float32Array.from(l.x, (v) => v + x0), y: Float32Array.from(l.y, (v) => v + y0), rubbed: new Float32Array(n), wide: new Float32Array(n) }, own = 31 * i + 7, bent = l.x.map((x, m) => clamp(at(much, x, l.y[m]) / sharp, 0, 3));
    for (let m = 0; m < n; m++) {
      let v = 0, c = 0;
      for (let g = Math.max(0, m - 2); g <= Math.min(n - 1, m + 2); g++) { v += bent[g]; c++; }
      const s = m * STEP, meeting = Math.exp(-(meets.reduce((d, [x, y]) => Math.min(d, Math.hypot(x - l.x[m], y - l.y[m])), 99) ** 2) / 0.7), run = Math.min(6, 0.45 * n * STEP);
      // (a free end gets weaker until nothing is left)
      const thin = Math.min(...[0, 1].map((k) => (held[i][k] ? 1 : smooth(0, run, k ? (n - 1) * STEP - s : s))));
      const sharpness = smooth(0.35, 2.3, v / c), wave = 0.5 + 0.5 * valueNoise2D(s * 0.3, own, seed);
      line.rubbed[m] = hard * thin * clamp(PALE * (0.3 + 0.7 * sharpness) * (0.75 + 0.45 * wave) + 0.1 * meeting, 0, 1);
      line.wide[m] = Math.min(3, even * (0.7 + 1.1 * sharpness * (0.5 + 0.5 * valueNoise2D(s * 0.22, own + 17, seed)) + 0.45 * wave + 0.3 * meeting));
    }
    return line;
  });
}

/** What shows of the paper in the middle of the sharpest folds, as a share of the way from the ink to the paper, as one sees it. */
const PALE = 0.37;
type Wear = ((x: number, y: number) => number) | null;
/** (the print on a sheet and each word written on it ask for the same) */
const KEPT = 16, kept = new Map<string, Wear>();
/** How much of the paper shows through the print, asked spot by spot (mm): 0 the ink, 1 the bare paper, as the eye has it. `grainMm`: how large its speckle is. Null: nothing is rubbed. */
export function foldWear(wrinkle: number, spot: readonly [number, number], wMm: number, hMm: number, grainMm = 0.13, box: Box = [0, 0, wMm, hMm]): Wear {
  const key = [wrinkle, ...spot, wMm, hMm, grainMm, ...box].join();
  let had = kept.get(key);
  if (had === undefined) had = wearOf(wrinkle, spot, wMm, hMm, grainMm, box);
  kept.delete(key);
  kept.set(key, had);
  if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
  return had;
}
const NEAR = 1;
function wearOf(wrinkle: number, spot: readonly [number, number], wMm: number, hMm: number, grainMm: number, box: Box): Wear {
  const lines = foldLines(wrinkle, spot, wMm, hMm, box), W = Math.ceil(wMm / NEAR) + 1, H = Math.ceil(hMm / NEAR) + 1, seed = Math.round(spot[0] * 977 + spot[1] * 3571) >>> 0, fine = 1 / clamp(grainMm, 0.1, 0.2);
  if (!lines.length) return null;
  const cells: (number[] | undefined)[] = new Array(W * H);
  for (const [n, l] of lines.entries()) for (let i = 0; i + 1 < l.x.length; i++) {
    if (Math.max(l.rubbed[i], l.rubbed[i + 1]) < 0.004) continue;
    const pad = Math.max(l.wide[i], l.wide[i + 1]), x0 = Math.floor((Math.min(l.x[i], l.x[i + 1]) - pad) / NEAR), x1 = Math.floor((Math.max(l.x[i], l.x[i + 1]) + pad) / NEAR), y0 = Math.floor((Math.min(l.y[i], l.y[i + 1]) - pad) / NEAR), y1 = Math.floor((Math.max(l.y[i], l.y[i + 1]) + pad) / NEAR);
    for (let b = Math.max(0, y0); b <= Math.min(H - 1, y1); b++) for (let a = Math.max(0, x0); a <= Math.min(W - 1, x1); a++) (cells[b * W + a] ??= []).push(n, i);
  }
  return (x, y) => {
    const list = x >= 0 && y >= 0 ? cells[Math.floor(y / NEAR) * W + Math.floor(x / NEAR)] : undefined;
    if (!list) return 0;
    let rubbed = 0;
    for (let k = 0; k < list.length; k += 2) {
      const l = lines[list[k]], i = list[k + 1], ax = l.x[i], ay = l.y[i], bx = l.x[i + 1] - ax, by = l.y[i + 1] - ay, t = clamp(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1), 0, 1), px = x - ax - t * bx, py = y - ay - t * by;
      // (brightest in the middle, and running out to both sides)
      const d = Math.hypot(px, py) / (l.wide[i] * (1 - t) + l.wide[i + 1] * t);
      if (d < 1) rubbed = Math.max(rubbed, (l.rubbed[i] * (1 - t) + l.rubbed[i + 1] * t) * (1 - d) ** 1.7 * (1 + 0.7 * d));
    }
    if (rubbed < 0.002) return 0;
    // (the ink stays in the hollows of the paper and is off its heights)
    const g = clamp(0.5 + 0.5 * (0.7 * valueNoise2D(x * fine, y * fine, seed) + 0.5 * valueNoise2D(x * fine * 2.1, y * fine * 2.1, seed + 5)), 0, 1);
    return clamp(rubbed * (0.35 + 1.3 * g) + 0.5 * smooth(0.27, 0.45, rubbed) * smooth(0.72, 0.9, g), 0, 1);
  };
}
