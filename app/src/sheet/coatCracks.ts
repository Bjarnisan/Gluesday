/**
 * How a hard coat of print breaks over a fold (build/worn.ts, CUT-248): glossy photo paper, gift wrap, a thickly printed card. The coat can not bend, so along a sharp fold it splits
 * and shows the bare paper. Two things:
 *
 * - `sheetCracks`: a crumpled sheet. Laid beside a photo of a real one: cracks are everywhere, along every ridge (coatNet.ts), straight from knot to knot; most of them are hair-thin and
 *   half pale, some fade out on the way, few are full white; at the knots a small star of short cracks with crumbs between; and a fine dust of white all over, thicker by the ridges.
 * - `pressedCracks`: one fold that was pressed flat. A crisp line on the very fold, of uneven strength, near unbroken in a glossy coat and with more gaps in printed card, with very short
 *   cracks across it that stay close.
 *
 * Pure and seeded.
 */
import { valueNoise2D } from '../geometry/noise';
import { mulberry32 } from '../util/random';
import type { CoatNet } from './coatNet';

/** A fold as points STEP_MM apart (mm), and how hard the coat was bent at each, 0..1: below BREAKS it holds. */
export interface Bent { x: ArrayLike<number>; y: ArrayLike<number>; hard: ArrayLike<number>; /** 1 where another fold crosses it: there the cracks of both make a small net. */ meets?: ArrayLike<number> }
export const STEP_MM = 0.25;
/** One crack: its corners (mm), how wide it gapes at each, mm, and how white it is there, 0..1: a coat that has only just split is half pale. `side`: a short one, across a fold or out of a knot. */
export interface Crack { x: number[]; y: number[]; wide: number[]; white: number[]; side: boolean; /** A crumbly row of bits with gaps, not a line with two sides. */ ragged?: boolean }
/** A bit of the print that came off: its corners, mm. Never round: a coat breaks along straight lines. */
export interface Flake { x: number[]; y: number[] }
/** So much of the way from the ink to the core an open fold goes in printed card (the rest is what stays in the fibres). */
export const TO_THE_CORE = 0.95;
export interface Flake { x: number[]; y: number[]; /** Of a crumb of a crumpled coat: how large it is, mm2. Smaller than a dot of the picture it makes that only partly white. */ area?: number }
const BREAKS = 0.2, HAIR = 0.035, THIN = 0.03;

const flakeAt = (x: number, y: number, size: number, rnd: () => number): Flake => {
  const corners = 3 + Math.floor(2.6 * rnd()), turn = rnd() * 2 * Math.PI, flat = 0.5 + 0.5 * rnd(), c = Math.cos(turn), s = Math.sin(turn), f: Flake = { x: [], y: [] };
  for (let k = 0; k < corners; k++) { const a = ((k + 0.5 * (rnd() - 0.5)) / corners) * 2 * Math.PI, r = size * (0.7 + 0.5 * rnd()), u = r * Math.cos(a), v = flat * r * Math.sin(a); f.x.push(x + u * c - v * s); f.y.push(y + u * s + v * c); }
  return f;
};
/** A short crack from (x, y) that runs out to nothing. */
const shortOne = (x: number, y: number, way: number, far: number, wide: number, white: number, rnd: () => number): Crack => {
  const c: Crack = { x: [x], y: [y], wide: [wide], white: [white], side: true }, n = Math.max(1, Math.round(far / 0.45));
  for (let k = 1; k <= n; k++) { way += (rnd() - 0.5) * 0.35; x += (far / n) * Math.cos(way); y += (far / n) * Math.sin(way); c.x.push(x); c.y.push(y); c.wide.push(Math.max(Math.min(wide, HAIR), wide * (1 - (0.8 * k) / n))); c.white.push(white * (1 - (0.55 * k) / n)); }
  return c;
};

/**
 * The cracks of a crumpled coat: one net. A line leaves a knot, follows the ridge to the next one or fades out on the way; side hairs begin on a line. Most are hair-thin and half pale; the
 * white gathers in a few ridges that were used hard and in the knots on them, and the faces between are calm. `off`: gets the crumbs and the dust. `box`: where the sheet has paper, mm.
 */
export function sheetCracks({ ridges, knots, much }: CoatNet, seed: number, [x0, y0, x1, y1]: readonly [number, number, number, number], off: Flake[]): Crack[] {
  const out: Crack[] = [], rnd0 = mulberry32(seed >>> 0), used = new Float32Array(knots.length), most = Math.max(1, ...ridges.map((r) => r.of + 1));
  // how hard each ridge was used, from end to end: one in some is, by far
  const own = Float32Array.from({ length: most }, () => 0.32 + 2.9 * rnd0() ** 3.8);
  const put = (c: Crack): void => { c.ragged = true; out.push(c); };
  for (const [n, r] of ridges.entries()) {
    const rnd = mulberry32((seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0), long = r.x.reduce((m, x, k) => (k ? m + Math.hypot(x - r.x[k - 1], r.y[k] - r.y[k - 1]) : 0), 0), hard = r.hard.reduce((a, b) => a + b, 0) / r.hard.length;
    if (long < 0.3) continue;
    const strong = Math.min(1, hard * own[r.of] * (0.75 + 0.5 * rnd())), loose = r.ends.indexOf(-1);
    for (const k of r.ends) if (k >= 0) used[k] = Math.max(used[k], strong);
    // (the weakest have not split at all; a weak one may fade out on its way, and one that hangs on one knot only always does)
    if (strong < 0.07) continue;
    const fades = loose >= 0 || rnd() < 0.5 * (1 - strong), from = loose >= 0 ? loose === 1 : rnd() < 0.5, upTo = long * (loose >= 0 ? 0.7 + 0.3 * rnd() : 0.35 + 0.55 * rnd());
    let c: Crack = { x: [], y: [], wide: [], white: [], side: false }, been = 0;
    for (let k = 0; k + 1 < r.x.length; k++) {
      const ax = r.x[k], ay = r.y[k], dx = r.x[k + 1] - ax, dy = r.y[k + 1] - ay, l = Math.hypot(dx, dy);
      if (l < 1e-3) continue;
      const ux = dx / l, uy = dy / l;
      for (let q = 0; q < l; q += 0.3 + 0.35 * rnd()) {
        const t = fades ? Math.max(0, 1 - (from ? been + q : long - been - q) / upTo) : 1, v = strong * t ** 0.6 * (0.6 + 0.8 * rnd()), aside = (been + q > 0 ? 1 : 0) * 0.07 * (rnd() - 0.5), x = ax + q * ux - aside * uy, y = ay + q * uy + aside * ux;
        if (t <= 0) { if (c.x.length > 1) put(c); c = { x: [], y: [], wide: [], white: [], side: false }; continue; }
        c.x.push(x); c.y.push(y); c.wide.push(THIN + 0.08 * Math.min(1, v) ** 1.1); c.white.push(Math.min(1, 0.6 + 1.1 * v) * Math.min(1, 1.6 * t));
        // (a hair off it, at a sharp angle)
        if (rnd() < 0.05 + 0.3 * strong) put(shortOne(x, y, Math.atan2(uy, ux) + (rnd() < 0.5 ? 1 : -1) * (0.3 + 0.9 * rnd()), 0.25 + 1.3 * rnd() ** 2, THIN + 0.03 * strong, 0.4 + 0.5 * strong, rnd));
        // (crumbs of the coat by a strong one, close to it)
        for (let m = 2.6 * strong ** 1.4 * t; m > rnd(); m--) { const d = (rnd() < 0.5 ? -1 : 1) * 0.32 * rnd() ** 1.5, e = 0.4 * rnd(); off.push(flakeAt(x + e * ux - d * uy, y + e * uy + d * ux, 0.02 + 0.05 * rnd() ** 1.5, rnd)); }
        // (and dust farther off)
        if (rnd() < 0.5 * (0.3 + strong)) { const d = (rnd() < 0.5 ? -1 : 1) * 1.4 * rnd() ** 1.6; off.push(flakeAt(x - d * uy, y + d * ux, 0.018 + 0.035 * rnd() ** 2, rnd)); }
      }
      been += l;
    }
    if (c.x.length) { c.x.push(r.x[r.x.length - 1]); c.y.push(r.y[r.y.length - 1]); c.wide.push(c.wide[c.wide.length - 1]); c.white.push(c.white[c.white.length - 1]); put(c); }
  }
  // the knots: where a hard-used ridge goes through, a dense crumbly star; at the others three or four hairs
  for (const [n, k] of knots.entries()) {
    const rnd = mulberry32((seed ^ Math.imul(n + 77, 0x85ebca6b)) >>> 0), strong = Math.min(1, used[n] * (0.55 + 0.9 * rnd()));
    if (strong < 0.12) continue;
    const arms = Math.round(2 + 11 * strong), turn = rnd() * 2 * Math.PI, far = 0.5 + 2 * strong;
    for (let a = 0; a < arms; a++) {
      const way = turn + ((a + 1.2 * (rnd() - 0.5)) / arms) * 2 * Math.PI, c = shortOne(k.x, k.y, way, far * (0.15 + 0.85 * rnd() ** 2), THIN + 0.075 * strong * rnd(), (0.45 + 0.55 * strong) * (0.6 + 0.5 * rnd()), rnd);
      put(c);
      for (let m = 1.6 * strong; m > rnd(); m--) { const e = Math.floor(rnd() * c.x.length); put(shortOne(c.x[e], c.y[e], way + (rnd() < 0.5 ? 1 : -1) * (0.4 + 0.9 * rnd()), 0.2 + 0.7 * strong * rnd(), THIN + 0.03 * strong, 0.4 + 0.4 * strong, rnd)); }
    }
    for (let m = 85 * strong ** 2; m > rnd(); m--) { const a = rnd() * 2 * Math.PI, d = far * 0.8 * rnd() ** 1.1; off.push(flakeAt(k.x + d * Math.cos(a), k.y + d * Math.sin(a), 0.025 + 0.1 * strong * rnd() ** 2.2 * (1 - 0.5 * d / far), rnd)); }
  }
  // and dust all over
  for (let m = ridges.length ? 0.22 * much * (x1 - x0) * (y1 - y0) : 0; m > 0; m--) off.push(flakeAt(x0 + rnd0() * (x1 - x0), y0 + rnd0() * (y1 - y0), 0.016 + 0.035 * rnd0() ** 2.5, rnd0));
  for (const f of off) f.area = 0.5 * Math.abs(f.x.reduce((v, x, k) => v + x * f.y[(k + 1) % f.x.length] - f.x[(k + 1) % f.x.length] * f.y[k], 0));
  return out;
}

/** How a pressed fold breaks: this share of it is open at the least and at the most (by how hard it was bent), its line so wide, and flakes off beside it. */
export interface Way { open: readonly [number, number]; thinnest: number; widest: number; flakes: number; /** All along it the print is rubbed a little, also where it holds. */ rub: boolean }
export const GLOSSY: Way = { open: [0.5, 0.92], thinnest: 0.09, widest: 0.27, flakes: 0.3, rub: true }, CARD: Way = { open: [0.12, 0.4], thinnest: 0.08, widest: 0.28, flakes: 0.6, rub: true };

/** The line of each of these folds. `off`: gets the flakes. */
export function pressedCracks(folds: readonly Bent[], seed: number, way: Way, off: Flake[]): Crack[] {
  const out: Crack[] = [], { thinnest, widest } = way;
  for (const [n, f] of folds.entries()) {
    const rnd = mulberry32((seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0), last = f.x.length - 1, long = last * STEP_MM;
    if (last < 2) continue;
    /** Where the fold is so many mm along it, which way it runs, how hard it bent. */
    const at = (mm: number): [number, number, number, number, number] => {
      const q = Math.min(last - 1e-3, Math.max(0, mm / STEP_MM)), i = Math.floor(q), t = q - i, a = Math.max(0, i - 1), b = Math.min(last, i + 2), dx = f.x[b] - f.x[a], dy = f.y[b] - f.y[a], l = Math.hypot(dx, dy) || 1;
      return [f.x[i] * (1 - t) + f.x[i + 1] * t, f.y[i] * (1 - t) + f.y[i + 1] * t, dx / l, dy / l, f.hard[i] * (1 - t) + f.hard[i + 1] * t];
    };
    // (a crack of no width: only what is beside it)
    if (way.rub) out.push({ x: Array.from(f.x), y: Array.from(f.y), wide: new Array(last + 1).fill(0), white: Array.from(f.hard, (v) => 0.35 + 0.65 * Math.min(1, v) * (0.7 + 0.3 * rnd())), side: false });
    const meets = (mm: number): number => f.meets?.[Math.min(last, Math.max(0, Math.round(mm / STEP_MM)))] ?? 0;
    for (let mm = rnd() * 0.6; mm < long; ) {
      const hard0 = at(mm)[4];
      if (hard0 < BREAKS) { mm += 0.3; continue; }
      const open = way.open[0] + (way.open[1] - way.open[0]) * Math.min(1, (hard0 - BREAKS) / 0.6), run = (0.8 + 4.4 * rnd() ** 1.4) * (0.6 + open), end = Math.min(long, mm + run), c: Crack = { x: [], y: [], wide: [], white: [], side: false };
      let fat = rnd();
      for (let s = mm; s <= end; s += 0.16 + 0.24 * rnd()) {
        const [x, y, dx, dy, hard] = at(s);
        if (hard < BREAKS) break;
        // (on the very fold, from grain to grain)
        const aside = 0.09 * (rnd() - 0.5), ends = Math.min(1, (s - mm) / 0.5, (end - s) / 0.5);
        fat += 0.45 * (rnd() - fat);
        c.x.push(x - aside * dy); c.y.push(y + aside * dx);
        c.wide.push(HAIR + (thinnest - HAIR + (widest - thinnest) * Math.min(1, hard * (0.25 + 1.1 * fat))) * (0.3 + 0.7 * ends)); c.white.push(Math.min(1, 0.45 + 0.35 * hard + 0.45 * fat));
        // (across it, very short, never far from it; where two folds meet a little longer and more)
        const m = meets(s);
        if (rnd() < 0.1 + 0.2 * hard + 0.3 * m) out.push(shortOne(x - aside * dy, y + aside * dx, Math.atan2(dy, dx) + (rnd() < 0.5 ? 1 : -1) * (0.9 + 0.7 * rnd()), (0.14 + 0.3 * rnd() ** 1.5) * (1 + 1.6 * m * rnd()), HAIR + 0.06 * hard, 0.55 + 0.4 * hard, rnd));
      }
      if (c.x.length > 1) out.push(c);
      mm = end + (meets(end) > 0.3 ? 0.1 + 0.3 * rnd() : run * (1 / open - 1) * (0.5 + rnd()));
    }
    for (let mm = rnd(); mm < long; mm += 0.3 - Math.log(1 - 0.98 * rnd()) * (1.8 - 1.2 * at(mm)[4])) {
      const [x, y, dx, dy, hard] = at(mm);
      if (hard < BREAKS || rnd() > way.flakes * (0.35 + 0.65 * hard)) continue;
      const aside = (rnd() < 0.5 ? -1 : 1) * 0.7 * rnd() ** 2;
      off.push(flakeAt(x - aside * dy, y + aside * dx, 0.035 + 0.13 * rnd() ** 2 * (0.5 + 0.5 * hard), rnd));
    }
  }
  return out;
}

/** Beside a crack the print is rubbed a little: so far to either side, mm, and so much at the most; where the coat has only just split hardly at all. */
const HAZE_MM = 0.75, HAZE = 0.16;
/** The print beside the cracks is rubbed as it says on a grid of so many mm: it is soft, and asked for every dot of a sheet. */
const HAZE_CELL = 0.2;
/** How much of a dot of `dotMm` is bare, asked spot by spot (mm), on a sheet of w x h mm. Null: nothing broke. */
export function crackedAt(cracks: readonly Crack[], w: number, h: number, flakes: readonly Flake[] = []): ((x: number, y: number, dotMm: number) => number) | null {
  if (!cracks.length && !flakes.length) return null;
  const NEAR = 0.5, W = Math.ceil(w / NEAR) + 1, H = Math.ceil(h / NEAR) + 1, cells: (number[] | undefined)[] = new Array(W * H), bits: (number[] | undefined)[] = new Array(W * H), all: number[] = [], PAD = 0.28;
  const gw = Math.ceil(w / HAZE_CELL) + 2, gh = Math.ceil(h / HAZE_CELL) + 2, haze = new Float32Array(gw * gh);
  /** Into every cell that this box of the sheet (mm) reaches, and a dot's width more. */
  const into = (to: (number[] | undefined)[], n: number, x0: number, y0: number, x1: number, y1: number): void => {
    for (let b = Math.max(0, Math.floor((y0 - PAD) / NEAR)); b <= Math.min(H - 1, Math.floor((y1 + PAD) / NEAR)); b++) for (let a = Math.max(0, Math.floor((x0 - PAD) / NEAR)); a <= Math.min(W - 1, Math.floor((x1 + PAD) / NEAR)); a++) (to[b * W + a] ??= []).push(n);
  };
  for (const c of cracks) for (let i = 0; i + 1 < c.x.length; i++) {
    const ax = c.x[i], ay = c.y[i], dx = c.x[i + 1] - ax, dy = c.y[i + 1] - ay, x0 = Math.min(ax, ax + dx), x1 = Math.max(ax, ax + dx), y0 = Math.min(ay, ay + dy), y1 = Math.max(ay, ay + dy);
    if (c.wide[i] + c.wide[i + 1] > 0) {
      into(cells, all.length, x0, y0, x1, y1);
      all.push(ax, ay, dx, dy, 1 / (dx * dx + dy * dy || 1), c.wide[i] / 2, (c.wide[i + 1] - c.wide[i]) / 2, c.white[i], c.white[i + 1] - c.white[i], c.ragged ? 1 : 0);
    }
    if (c.side || Math.max(c.white[i], c.white[i + 1]) <= 0.35) continue;
    for (let b = Math.max(0, Math.ceil((y0 - HAZE_MM) / HAZE_CELL)); b <= Math.min(gh - 1, (y1 + HAZE_MM) / HAZE_CELL); b++) for (let a = Math.max(0, Math.ceil((x0 - HAZE_MM) / HAZE_CELL)); a <= Math.min(gw - 1, (x1 + HAZE_MM) / HAZE_CELL); a++) {
      const px = a * HAZE_CELL - ax, py = b * HAZE_CELL - ay, t = Math.min(1, Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(px - t * dx, py - t * dy);
      if (d < HAZE_MM) haze[b * gw + a] = Math.max(haze[b * gw + a], Math.max(0, c.white[i] * (1 - t) + c.white[i + 1] * t - 0.35) * (1 - d / HAZE_MM) ** 2);
    }
  }
  for (const [n, f] of flakes.entries()) into(bits, n, Math.min(...f.x), Math.min(...f.y), Math.max(...f.x), Math.max(...f.y));
  return (x, y, dotMm) => {
    if (x < 0 || y < 0 || x > w || y > h) return 0;
    const cell = Math.floor(y / NEAR) * W + Math.floor(x / NEAR), list = cells[cell], near = bits[cell];
    let most = 0, rough = 0, torn = -1, pale = 1;
    if (near) for (const n of near) {
      const f = flakes[n], m = f.x.length;
      // (how far inside all of its sides: its corners turn with the sheet, y down)
      let inside = Infinity;
      for (let k = 0; k < m; k++) { const ax = f.x[k], ay = f.y[k], bx = f.x[(k + 1) % m] - ax, by = f.y[(k + 1) % m] - ay; inside = Math.min(inside, (bx * (y - ay) - by * (x - ax)) / (Math.sqrt(bx * bx + by * by) || 1)); }
      most = Math.max(most, Math.min(1, Math.max(0, inside / dotMm + 0.5)) * (f.area === undefined ? 1 : Math.min(1, 0.12 + (1.5 * f.area) / (dotMm * dotMm))));
    }
    if (list) for (const o of list) {
      const px = x - all[o], py = y - all[o + 1], dx = all[o + 2], dy = all[o + 3], t = Math.min(1, Math.max(0, (px * dx + py * dy) * all[o + 4])), qx = px - t * dx, qy = py - t * dy, d2 = qx * qx + qy * qy;
      if (d2 > (0.25 + 0.5 * dotMm) ** 2) continue;
      const ragged = all[o + 9];
      if (ragged) {
        // (bits of a third of a mm and less with gaps between, and no two as white)
        if (torn < 0) { torn = Math.max(0, 1 + 1.15 * valueNoise2D(x * 3.3, y * 3.3, 95) + 1.25 * valueNoise2D(x * 9.1, y * 9.1, 96)); pale = Math.min(1, Math.max(0.35, 0.85 + 0.7 * valueNoise2D(x * 2.3, y * 2.3, 97))); }
      // (its sides are eaten: no stroke of a pen)
      } else rough ||= 1 + 0.55 * valueNoise2D(x * 7, y * 7, 91);
      // (a dot is bare by as much of it as the gap takes: between its two sides, across)
      const d = Math.sqrt(d2), half = (all[o + 5] + t * all[o + 6]) * (ragged ? torn : rough), lo = Math.max(d - dotMm / 2, -half), hi = Math.min(d + dotMm / 2, half);
      if (hi > lo) most = Math.max(most, ((hi - lo) / dotMm) * (all[o + 7] + t * all[o + 8]) * (ragged ? pale : 1));
    }
    const a = x / HAZE_CELL, b = y / HAZE_CELL, i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, o = j * gw + i, soft = (haze[o] * (1 - s) + haze[o + 1] * s) * (1 - t) + (haze[o + gw] * (1 - s) + haze[o + gw + 1] * s) * t;
    // (the ink stays in the hollows of the paper: a fine speckle, no veil)
    if (soft > 0.01) most = Math.max(most, 1.5 * HAZE * soft * Math.max(0, 1 + 0.5 * valueNoise2D(x * 5.3, y * 5.3, 93) + 0.35 * valueNoise2D(x * 1.9, y * 1.9, 94)));
    return Math.min(1, most);
  };
}
