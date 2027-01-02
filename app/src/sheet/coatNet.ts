/**
 * The ridges of a wrinkled sheet along which its coat cracks (coatCracks.ts, CUT-248): every face of the drawn relief has its edges, and those run straight from one meeting point to the
 * next, long ones right across several faces. Found in the relief itself (foldLines.ts foldedAt), the sharpest first. The soft rubbed veins of foldLines are a few of the same ridges.
 *
 * Pure and seeded; places are mm in the picture of the sheet.
 */
import { foldedAt, type Box } from './foldLines';

/** One piece of a ridge, from knot to knot: its corners (mm), straight between them, how sharp it is at each, 0..1; the ridge it is of; and the knots it runs between (-1: it ends by itself). */
export interface Ridge { x: number[]; y: number[]; hard: number[]; of: number; ends: [number, number] }
/** Where ridges meet: how many run out of it, and how sharp they are. */
export interface Knot { x: number; y: number; ways: number; hard: number }
/** `much`: how crumpled the sheet is, 0..1 (up to Wrinkles 42 % and from 92 % on). */
export interface CoatNet { ridges: Ridge[]; knots: Knot[]; much: number }

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Ridges that crack, mm on a cm2: none at Wrinkles 30 %, a few at 60 %, nearly every one from 85 % on. */
const DENSE = (wrinkle: number): number => 84 * smooth(0.42, 0.9, wrinkle) ** 1.6;
const STEP = 0.25;
/** A ridge is followed from where it is so sharp (1: the sharpest tenth of the sheet) until it is no more than that over so many mm; a shorter one is none. */
const BEGINS = 0.3, GOES_ON = 0.2, DIP_MM = 0.5, SHORTEST = 1.2, LONGEST = 70;
/** A part of the sheet that is bent less, over so many mm, still has its ridges: this much of the difference is taken out. */
const EVEN_MM = 5, EVEN = 0.6;
/** What strays less from a straight line is straight; ends so near to another ridge run into it; knots so near are one. mm */
const STRAIGHT = 0.3, MEETS = 0.9, ONE_KNOT = 0.7;
/** Beside a ridge that was followed no other runs the same way for so far, mm. */
const APART = 0.55;

const KEPT = 12, kept = new Map<string, CoatNet>();
/** (the print on a sheet and every word written on it ask for the same) */
export function coatNet(wrinkle: number, spot: readonly [number, number], picW: number, picH: number, box: Box = [0, 0, picW, picH]): CoatNet {
  const key = [wrinkle, ...spot, picW, picH, ...box].join();
  let had = kept.get(key);
  if (!had) kept.set(key, (had = netOf(wrinkle, spot, picW, picH, box)));
  if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
  return had;
}

function straight(x: readonly number[], y: readonly number[]): number[] {
  const keep = new Set([0, x.length - 1]), todo: [number, number][] = [[0, x.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!, dx = x[b] - x[a], dy = y[b] - y[a], l = Math.hypot(dx, dy) || 1;
    let most = STRAIGHT, at = -1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((x[i] - x[a]) * dy - (y[i] - y[a]) * dx) / l; if (d > most) { most = d; at = i; } }
    if (at > 0) { keep.add(at); todo.push([a, at], [at, b]); }
  }
  return [...keep].sort((a, b) => a - b);
}

/** The same with its slow changes partly taken out. */
function evened(a: Float32Array, w: number, h: number, r: number): Float32Array {
  const sum = new Float64Array((w + 1) * (h + 1)), out = new Float32Array(a.length);
  for (let j = 0; j < h; j++) for (let i = 0, row = 0; i < w; i++) { row += a[j * w + i]; sum[(j + 1) * (w + 1) + i + 1] = sum[j * (w + 1) + i + 1] + row; }
  const mean = sum[sum.length - 1] / a.length || 1;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const i0 = Math.max(0, i - r), i1 = Math.min(w, i + r + 1), j0 = Math.max(0, j - r), j1 = Math.min(h, j + r + 1), here = (sum[j1 * (w + 1) + i1] - sum[j0 * (w + 1) + i1] - sum[j1 * (w + 1) + i0] + sum[j0 * (w + 1) + i0]) / ((i1 - i0) * (j1 - j0));
    out[j * w + i] = a[j * w + i] * Math.min(3, (mean / Math.max(1e-9, here)) ** EVEN);
  }
  return out;
}

function netOf(wrinkle: number, spot: readonly [number, number], picW: number, picH: number, box: Box): CoatNet {
  const [x0, y0] = box, wMm = box[2] - x0, hMm = box[3] - y0, dense = DENSE(wrinkle), ridges: Ridge[] = [];
  if (dense < 0.1) return { ridges, knots: [], much: 0 };
  const { w, h, cell, much: bent, alongX, alongY, sharp } = foldedAt(wrinkle, spot, picW, picH, box), much = evened(bent, w, h, Math.round(EVEN_MM / 2 / cell));
  const at = (x: number, y: number, of = much): number => { const a = clamp(x / cell, 0, w - 1.001), b = clamp(y / cell, 0, h - 1.001), i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, o = j * w + i; return (of[o] * (1 - s) + of[o + 1] * s) * (1 - t) + (of[o + w] * (1 - s) + of[o + w + 1] * s) * t; };
  const place = (x: number, y: number): number => clamp(Math.round(y / cell), 0, h - 1) * w + clamp(Math.round(x / cell), 0, w - 1);
  const crests: number[] = [];
  // (at its very border the relief ends: no ridge of the paper)
  const rim = Math.ceil(0.7 / cell);
  for (let j = rim; j < h - rim; j++) for (let i = rim; i < w - rim; i++) { const o = j * w + i, x = i * cell, y = j * cell, ax = -alongY[o] * cell, ay = alongX[o] * cell; if (much[o] > BEGINS * sharp && much[o] >= at(x + ax, y + ay) && much[o] > at(x - ax, y - ay)) crests.push(o); }
  crests.sort((a, b) => much[b] - much[a]);
  /** Which way the ridge runs that was followed through a spot (1 + sixteenths of half a turn). */
  const taken = new Uint8Array(w * h), wayOf = (dx: number, dy: number): number => 1 + (Math.round((16 * Math.atan2(dy, dx)) / Math.PI + 32) % 16), alike = (a: number, b: number): boolean => { const d = Math.abs(a - b); return Math.min(d, 16 - d) <= 3; };
  const follow = (x: number, y: number, dx: number, dy: number): [number, number][] => {
    const out: [number, number][] = [];
    let weak = 0;
    for (let n = 0; n < LONGEST / 2 / STEP; n++) {
      x += dx * STEP; y += dy * STEP;
      if (x < 0 || y < 0 || x > wMm || y > hMm) break;
      let best = 0, top = -Infinity;
      for (let q = -3; q <= 3; q++) { const v = at(x - 0.07 * q * dy, y + 0.07 * q * dx) - 0.01 * sharp * Math.abs(q); if (v > top) { top = v; best = q; } }
      x -= 0.06 * best * dy; y += 0.06 * best * dx;
      const o = place(x, y);
      if (taken[o] && alike(taken[o], wayOf(dx, dy))) { out.push([x, y]); weak = 0; break; }
      weak = top < GOES_ON * sharp ? weak + STEP : 0;
      if (weak > DIP_MM) break;
      out.push([x, y]);
      let ax = alongX[o], ay = alongY[o], c = ax * dx + ay * dy;
      if (c < 0) { ax = -ax; ay = -ay; c = -c; }
      if (c > 0.8 && top >= GOES_ON * sharp) { dx += 0.35 * ax; dy += 0.35 * ay; const l = Math.hypot(dx, dy); dx /= l; dy /= l; }
    }
    out.length = Math.max(0, out.length - Math.round(weak / STEP));
    return out;
  };
  const most = (dense * wMm * hMm) / 100, r = Math.max(1, Math.round(APART / cell)), fine: [number, number][][] = [];
  let length = 0;
  for (const o of crests) {
    if (length >= most) break;
    if (taken[o]) continue;
    const x = (o % w) * cell, y = Math.floor(o / w) * cell, all = [...follow(x, y, -alongX[o], -alongY[o]).reverse(), [x, y] as [number, number], ...follow(x, y, alongX[o], alongY[o])];
    if ((all.length - 1) * STEP < SHORTEST) { taken[o] = 255; continue; }
    const px = all.map((p) => p[0]), py = all.map((p) => p[1]), turns = straight(px, py), line: [number, number][] = [];
    for (let k = 0; k + 1 < turns.length; k++) { const a = turns[k], b = turns[k + 1], n = Math.max(1, Math.round(Math.hypot(px[b] - px[a], py[b] - py[a]) / STEP)), way = wayOf(px[b] - px[a], py[b] - py[a]); for (let m = 0; m <= n; m++) {
      const X = px[a] + (m / n) * (px[b] - px[a]), Y = py[a] + (m / n) * (py[b] - py[a]), i = Math.round(X / cell), j = Math.round(Y / cell);
      if (m < n || k + 2 === turns.length) line.push([X, Y]);
      for (let v = Math.max(0, j - r); v <= Math.min(h - 1, j + r); v++) for (let u = Math.max(0, i - r); u <= Math.min(w - 1, i + r); u++) if (!taken[v * w + u]) { taken[v * w + u] = way; }
    } }
    const hard = turns.map((i) => smooth(0.15, 2.3, near(px, py, i)));
    fine.push(line);
    ridges.push({ x: turns.map((i) => px[i]), y: turns.map((i) => py[i]), hard, of: ridges.length, ends: [-1, -1] });
    length += line.length * STEP;
  }
  /** How sharp it is round one of its points: as it is, where the sheet is bent most it is full of cracks. */
  function near(px: readonly number[], py: readonly number[], i: number): number { let v = 0, c = 0; for (let g = Math.max(0, i - 6); g <= Math.min(px.length - 1, i + 6); g++) { v += Math.min(4, at(px[g], py[g], bent) / sharp); c++; } return v / c; }
  // where they meet: every end that comes near another one goes into it; and where two cross
  const CELL = 1, wide = Math.ceil(wMm / CELL) + 3, cells = new Map<number, [number, number, number][]>(), name = (x: number, y: number): number => (Math.floor(y / CELL) + 1) * wide + Math.floor(x / CELL) + 1;
  for (const [n, l] of fine.entries()) for (const [X, Y] of l) { const q = cells.get(name(X, Y)); if (q) q.push([X, Y, n]); else cells.set(name(X, Y), [[X, Y, n]]); }
  const beside = (x: number, y: number, far: number, not: number): [number, number, number] | null => {
    let best: [number, number, number] | null = null;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const p of cells.get(name(x, y) + b * wide + a) ?? []) { const d = Math.hypot(p[0] - x, p[1] - y); if (p[2] !== not && d < far) { far = d; best = p; } }
    return best;
  };
  const knots: Knot[] = [];
  const all: [number, number, number, number][] = [];
  for (const [n, l] of ridges.entries()) {
    for (const end of [0, l.x.length - 1]) { const to = beside(l.x[end], l.y[end], MEETS, n); if (to) { l.x[end] = to[0]; l.y[end] = to[1]; all.push([to[0], to[1], 3, Math.max(l.hard[end], 0.6 * Math.max(...ridges[to[2]].hard))]); } }
    for (const [X, Y] of fine[n]) { const o = beside(X, Y, 0.2, n); if (o && o[2] < n) all.push([X, Y, 4, 0.5 * (Math.max(...l.hard) + Math.max(...ridges[o[2]].hard))]); }
  }
  for (const [x, y, ways, hard] of all) { const q = knots.find((k) => Math.hypot(k.x - x0 - x, k.y - y0 - y) < ONE_KNOT); if (q) { q.ways = Math.max(q.ways, ways); q.hard = Math.max(q.hard, hard); } else knots.push({ x: x + x0, y: y + y0, ways, hard }); }
  // every ridge in pieces, from knot to knot; what hangs on no knot at all is no part of the net
  const pieces: Ridge[] = [], near2 = new Map<number, number[]>(), ON = 0.45;
  for (const [n, k] of knots.entries()) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const c = name(k.x - x0, k.y - y0) + b * wide + a, q = near2.get(c); if (q) q.push(n); else near2.set(c, [n]); }
  for (const l of ridges) {
    let piece: Ridge = { x: [], y: [], hard: [], of: l.of, ends: [-1, -1] }, last = -1, been = 0;
    const put = (x: number, y: number, hard: number): void => { piece.x.push(x + x0); piece.y.push(y + y0); piece.hard.push(hard); };
    for (let k = 0; k + 1 < l.x.length; k++) {
      const dx = l.x[k + 1] - l.x[k], dy = l.y[k + 1] - l.y[k], long = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(long / 0.2));
      for (let m = 0; m <= n; m++) {
        const t = m / n, x = l.x[k] + t * dx, y = l.y[k] + t * dy, hard = l.hard[k] * (1 - t) + l.hard[k + 1] * t, end = (!k && !m) || (k + 2 === l.x.length && m === n);
        let knot = -1, far = end ? MEETS : ON;
        for (const q of near2.get(name(x, y)) ?? []) { const d = Math.hypot(knots[q].x - x0 - x, knots[q].y - y0 - y); if (d < far) { far = d; knot = q; } }
        been += long / n;
        if (knot >= 0 && (knot !== last || been > 2)) {
          put(knots[knot].x - x0, knots[knot].y - y0, hard);
          piece.ends[1] = knot;
          if (piece.x.length > 1) pieces.push(piece);
          piece = { x: [], y: [], hard: [], of: l.of, ends: [knot, -1] };
          put(knots[knot].x - x0, knots[knot].y - y0, hard);
          last = knot; been = 0;
        } else if (end || (m === n && knot < 0)) put(x, y, hard);
      }
    }
    if (piece.x.length > 1 && piece.ends[0] >= 0) pieces.push(piece);
  }
  return { ridges: pieces, knots, much: smooth(0.42, 0.92, wrinkle) };
}
