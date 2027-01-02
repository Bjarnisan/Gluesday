/**
 * The bends a sheet kept (yields.ts): a dent is a small crescent or a short crooked line, steep on one side and long on the other, now and then two
 * that meet; a corner that was folded over and laid back is one line right across it. Real height, not paint, and the same list says where the
 * fibres broke (creasesOf), so that the pale line lies on the ridge.
 *
 * SIZES as measured on one white sheet that was crumpled softly and smoothed (reference 05-folds-creases, taken as 216 mm wide): half of the marks
 * shorter than 2.5 mm, a tenth longer than 7.8, the longest 61; more than half of all squares of 10 mm have none. HOW MANY a card made with care
 * has is an ESTIMATE: far fewer (there 62 to 100 cm2), and the smallest left out: those were pieces of longer lines.
 */
import { finish } from '../../util/steps';
import { hashSeed, mulberry32 } from '../../util/random';
import { YIELD } from './yields';

export interface Kink {
  /** The line, mm of the flat sheet (u right, v up), a point about every 0.35 mm. */
  at: [number, number][];
  long: number;
  /** Where along it it is highest, 0..1. */
  peak: number;
  /** mm at its highest; below 0: pressed in from the front. */
  high: number;
  /** How far it falls off to the left of the line and to its right, mm. */
  left: number;
  right: number;
  /** Half the width of the ridge itself. */
  wide: number;
  /** What lies to the left of the line stands at this slope ever since (a corner that was folded over), else 0. */
  rest: number;
  /** 0..1, for the look of the line. */
  broken: number;
  /** The stretches of the line where the surface is broken, and only those: from, to, mm along it, and how much of `broken`. They go over softly at their ends. */
  pale?: readonly (readonly [number, number, number])[];
  /** As high and as broken all along: a fold that was made on purpose, or by the hand that cut. */
  even?: true;
  /**
   * Where paper gave way in a hand (grips.ts): at the line it turns sharply, and from there both sides ease back to flat, so the tone is strongest beside the line and fades away from
   * it. So strong is it where the line begins (0..1); it is strongest at `peak` and runs out at the end.
   */
  eases?: number;
  /** Of one that eases: so high, mm, what lies to the left of it stays (a tip that was not pressed quite back). */
  stays?: number;
  /** Of one that eases: bent the other way. The line is the lowest place: to its right the sheet comes down to it at this slope, out of a low swell, and to its left it goes up to `stays`. */
  dips?: number;
  /** A short crease that starts at the fold before it in the list (grips.ts). */
  beside?: true;
  /** One of the thin creases of paper that was carried about (thin.ts): its two sides are lit for a mm, no further. */
  thin?: true;
  box: [number, number, number, number];
}
export interface Handled {
  /** x0, y0, x1, y1 of the sheet, mm, v up. */
  box: readonly [number, number, number, number];
  thicknessMm: number;
  /** 0 = by the best hands there are: only the creases that were meant. 1 = as usual. */
  wear: number;
  card: boolean;
  /** This corner is bent already (outline.ts bentTip): x + 2 y, y down. */
  skipCorner?: number;
}

/** On 100 cm2 of a card 0.3 mm thick; a piece is held less, and pressed flat. */
const MANY = 1.5, PIECE = 0.6;
/** How widely their lengths differ (log-normal), and how high one stands at most, mm: no card keeps to its one shape in all pictures with more. */
const BODY = 0.9, MOST_MM = 0.055;

export function kinksOf(seed: number, o: Handled): Kink[] {
  const [x0, y0, x1, y1] = o.box, w = x1 - x0, h = y1 - y0, out: Kink[] = [];
  if (!(o.wear > 0.05) || Math.min(w, h) < 8) return out;
  const r = mulberry32(hashSeed(seed, 'kinks')), t = o.thicknessMm, wide = YIELD.wide(o), bell = (): number => r() + r() + r() + r() + r() + r() - 3;
  const add = (at: [number, number][], q: { soft: number; far: number; near: number; side: number; up: number; rest?: number; peak?: number; turn?: number }): void => {
    const high = Math.min(MOST_MM, 0.5 * q.soft * q.far), turn = q.turn ?? q.soft + (1.5 * high) / q.near;
    // (a bend gentler than this over the width of a crease springs back)
    if (turn < 2 * wide * YIELD.limit(o)) return;
    let long = 0, a = [1e9, 1e9, -1e9, -1e9];
    at.forEach(([x, y], i) => { if (i) long += Math.hypot(x - at[i - 1][0], y - at[i - 1][1]); a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)]; });
    // (a line across a corner runs on beyond both edges: its box holds the whole corner)
    const e = Math.max(q.far, q.near) + 2;
    out.push({ at, long, peak: q.peak ?? 0.25 + 0.5 * r(), high: q.up * high, left: q.side > 0 ? q.near : q.far, right: q.side > 0 ? q.far : q.near, wide, rest: q.rest ?? 0, broken: YIELD.broken(turn), box: [a[0] - e, a[1] - e, a[2] + e, a[3] + e] });
  };
  // hands take hold of a sheet in a few places, mostly near its edges: there most of the dents are
  const holds = Array.from({ length: 2 + Math.floor(3 * r()) }, () => { const k = Math.floor(4 * r()), s = r(), d = 0.03 + 0.14 * r(); return [x0 + w * (k === 0 ? d : k === 1 ? 1 - d : s), y0 + h * (k === 2 ? d : k === 3 ? 1 - d : s)]; });
  const want = ((MANY * w * h) / 1e4) * (0.3 / Math.max(0.08, t)) ** 0.8 * o.wear * (o.card ? 1 : PIECE), n = Math.min(90, Math.floor(want + r()));
  for (let k = 0; k < n; k++) {
    const long = Math.min(0.5 * Math.min(w, h), 60, Math.max(3.5, 5.5 * Math.exp(BODY * bell()) * (0.8 + 0.7 * t))), hold = r() < 0.65 ? holds[Math.floor(holds.length * r())] : null;
    let x = hold ? hold[0] + 9 * bell() : x0 + w * r(), y = hold ? hold[1] + 9 * bell() : y0 + h * r(), a = 2 * Math.PI * r();
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    const side = r() < 0.5 ? 1 : -1, far = Math.min(8, (0.9 + 0.55 * long ** 0.75) * (0.7 + 0.6 * r())), near = Math.max(1.2 * wide, far * (0.22 + 0.25 * r())), up = r() < (o.card ? 0.6 : 1) ? 1 : -1, soft = (0.016 + 0.034 * r() ** 1.5) * Math.min(1.25, 0.6 + 0.4 * o.wear);
    // (its hollow side is the steep one)
    const line = (from: [number, number], dir: number, mm: number): [number, number][] => {
      const steps = Math.max(4, Math.round(mm / 0.35)), step = mm / steps, bow = mm < 9 ? (side * (0.5 + 1.3 * r())) / mm : (0.12 * bell()) / mm, at = [from];
      let next = 2 + 5 * r(), run = 0, d = dir, [px, py] = from;
      for (let i = 0; i < steps; i++) {
        d += bow * step + 0.035 * bell(); run += step;
        if (run > next && mm > 5) { d += 0.28 * bell(); run = 0; next = 2 + 8 * r(); }
        px += step * Math.cos(d); py += step * Math.sin(d);
        at.push([px, py]);
      }
      return at;
    };
    const one = line([x, y], a, long);
    add(one, { soft, far, near, side, up });
    if (r() < 0.22) {
      // a second one runs from the same point, at an angle
      [x, y] = one[one.length - 1]; const [bx, by] = one[one.length - 2];
      a = Math.atan2(y - by, x - bx) + side * (0.8 + 1.2 * r());
      const l2 = long * (0.4 + 0.5 * r());
      add(line([x, y], a, l2), { soft: 0.9 * soft, far: 0.8 * far, near: 0.8 * near, side, up, peak: 0.12 });
    }
  }
  if (o.card && r() < 0.2 * Math.min(1.4, o.wear)) {
    // a corner that was folded over once and laid back: one line across it, and it never lies quite flat again
    const c = Math.floor(4 * r()), d = 7 + 9 * r(), right = c & 1, low = c >> 1, lean = Math.PI / 4 + 0.4 * (r() - 0.5), some = 0.4 + 0.6 * r();
    if (c !== o.skipCorner) {
      const nx = (right ? 1 : -1) * Math.cos(lean), ny = (low ? -1 : 1) * Math.sin(lean), cx = (right ? x1 : x0) - nx * d, cy = (low ? y0 : y1) - ny * d, at: [number, number][] = [];
      let off = 0, tilt = 0;
      for (let s = -3 * d; s <= 3 * d; s += 0.7) { tilt = 0.85 * tilt + 0.05 * bell(); off = 0.96 * off + 0.7 * tilt; at.push([cx - ny * s + nx * off, cy + nx * s + ny * off]); }
      // (left of the line is the corner: the line runs so that its left is n turned back)
      const left = -ny * -ny + nx * nx > 0 ? -1 : 1;
      add(left < 0 ? at.reverse() : at, { soft: 0.1 * some, far: 0.9, near: 0.9, side: 1, up: 1, rest: 0.05 * some, peak: 0.5, turn: 2.6 });
    }
  }
  return out;
}

/** A fold from the cutting, `strength` as in CutResult.creases; mm of the sheet, v up. */
export interface CutFold { a: readonly [number, number]; b: readonly [number, number]; strength: number }
/**
 * Paper that slipped in the blades, was bent over at a tip or folded under at an edge: really folded, so far more broken than a dent. No ruler was
 * laid along it: it wanders a little, and it stands up along most of its length by a few hundredths.
 */
export function cutKinks(seed: number, folds: readonly CutFold[], o: Omit<Handled, 'box'>): Kink[] {
  if (!(o.wear > 0.05)) return [];
  const out: Kink[] = [], r = mulberry32(hashSeed(seed, 'cut-folds')), wide = YIELD.wide(o), bell = (): number => r() + r() + r() + r() + r() + r() - 3;
  for (const { a, b, strength } of folds) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (long < 1.5) continue;
    const ux = (b[0] - a[0]) / long, uy = (b[1] - a[1]) / long, steps = Math.max(3, Math.round(long / 0.5)), at: [number, number][] = [], most = Math.min(0.45, 0.03 * long);
    let off = 0, tilt = 0;
    for (let i = 0; i <= steps; i++) {
      tilt = 0.8 * tilt + 0.05 * bell(); off = Math.min(most, Math.max(-most, 0.95 * off + (long / steps) * tilt));
      at.push([a[0] + (ux * long * i) / steps - uy * off, a[1] + (uy * long * i) / steps + ux * off]);
    }
    const high = Math.min(MOST_MM, 0.015 + 0.09 * strength) * (0.8 + 0.4 * r()) * (r() < 0.7 ? 1 : -1), far = Math.min(6, 1.5 + 0.12 * long) * (0.8 + 0.4 * r()), near = Math.max(1.2 * wide, 0.4 * far), side = r() < 0.5, e = far + 2;
    out.push({
      at, long, peak: 0.5, high, left: side ? near : far, right: side ? far : near, wide, rest: 0, broken: Math.min(1, Math.max(0, 0.5 + (strength - 0.3) / 1.3)), even: true,
      box: [Math.min(a[0], b[0]) - e, Math.min(a[1], b[1]) - e, Math.max(a[0], b[0]) + e, Math.max(a[1], b[1]) + e],
    });
  }
  return out;
}

/** The line of a kink as plain numbers: of each part where it begins, which way it goes and how long it is. */
const lines = new WeakMap<Kink, Float64Array>();
function lineOf(k: Kink): Float64Array {
  let L = lines.get(k);
  if (!L) {
    L = new Float64Array(5 * (k.at.length - 1));
    for (let i = 1, o = 0; i < k.at.length; i++, o += 5) { const [ax, ay] = k.at[i - 1], dx = k.at[i][0] - ax, dy = k.at[i][1] - ay; L[o] = ax; L[o + 1] = ay; L[o + 2] = dx; L[o + 3] = dy; L[o + 4] = Math.hypot(dx, dy) || 1e-6; }
    lines.set(k, L);
  }
  return L;
}
/** Nearest place on a line: how far off (+ to its left), and in `along` how far along, mm. (Asked some millions of times for a card: no pair is made for it.) */
let along = 0;
/** A line that eases, seen from the straight way between its ends: where that begins, which way it goes, and how far the line is to its left after each so many mm. */
interface Straight { x: number; y: number; ux: number; uy: number; step: number; off: Float64Array }
const straights = new WeakMap<Kink, Straight>();
function straightOf(k: Kink): Straight {
  let q = straights.get(k);
  if (!q) {
    const [x, y] = k.at[0], [bx, by] = k.at[k.at.length - 1], l = Math.hypot(bx - x, by - y) || 1e-6, ux = (bx - x) / l, uy = (by - y) / l;
    straights.set(k, (q = { x, y, ux, uy, step: l / (k.at.length - 1), off: Float64Array.from(k.at, ([px, py]) => ux * (py - y) - uy * (px - x)) }));
  }
  return q;
}
function near(k: Kink, x: number, y: number): number {
  if (k.eases !== undefined) {
    // (not to the nearest place of the crooked line: on its hollow side that jumps from bend to bend, and the sheet had rays there. The line's wander moves the whole slope instead)
    const q = straightOf(k), s = (x - q.x) * q.ux + (y - q.y) * q.uy, n = q.off.length - 1, t = Math.min(n, Math.max(0, s / q.step)), i = Math.min(n - 1, Math.floor(t));
    along = Math.min(k.long, Math.max(0, s));
    return q.ux * (y - q.y) - q.uy * (x - q.x) - (q.off[i] + (q.off[i + 1] - q.off[i]) * (t - i));
  }
  const L = lineOf(k);
  let best = 1e9, d = 0, run = 0;
  along = 0;
  for (let o = 0; o < L.length; o += 5) {
    const ax = L[o], ay = L[o + 1], dx = L[o + 2], dy = L[o + 3], l = L[o + 4], t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (l * l))), px = x - ax - t * dx, py = y - ay - t * dy, m = px * px + py * py;
    if (m < best) { best = m; d = Math.sqrt(m) * (dx * py - dy * px >= 0 ? 1 : -1); along = run + t * l; }
    run += l;
  }
  return d;
}
const inBox = (k: Kink, x: number, y: number): boolean => x > k.box[0] && x < k.box[2] && y > k.box[1] && y < k.box[3];
/** How much of its height it has here: from nothing at its ends straight up to its peak, and level there for a while, so that the faces beside it are flat. */
const share = (k: Kink, s: number): number => { if (k.even && k.eases !== undefined) return 1; if (k.eases !== undefined) { const p = k.peak * k.long, t = Math.min(1, Math.max(0, s < p ? 1 - s / p : (s - p) / (k.long - p))), e = t * t * (3 - 2 * t); return 1 - (s < p ? 1 - k.eases : 1) * e; } if (k.even) return Math.min(1, Math.max(0, Math.min(s, k.long - s) / Math.min(2, 0.3 * k.long))); const p = k.peak * k.long; return Math.min(1, Math.max(0, 1.5 * (s < p ? s / p : (k.long - s) / (k.long - p)))); };

/**
 * One that eases, `d` mm beside its line (+ left): at the line it is steepest, and from there its slope fades evenly to nothing at the end of its reach, so that light and shade are strongest at the
 * fold and the paper has its own tone again some mm on. `e`: how much of it there is at this place along the line.
 */
function easedHeight(k: Kink, d: number, e: number): number {
  const a = Math.sqrt(d * d + 0.25 * k.wide * k.wide) - 0.5 * k.wide, stays = k.stays ?? 0, t = a / (d > 0 ? k.left : k.right), f = t < 1 ? (1 - t) * (1 - t) : 0;
  return e * (k.dips !== undefined ? (d > 0 ? stays * (1 - f) : k.dips * a * f) : d > 0 ? stays + (k.high - stays) * f : k.high * f);
}

/** What the kinks add to the height of the sheet, mm. */
export function kinkHeight(kinks: readonly Kink[]): (u: number, v: number) => number {
  return (u, v) => {
    let z = 0;
    for (const k of kinks) {
      if (!inBox(k, u, v)) continue;
      if (k.eases !== undefined) { z += easedHeight(k, near(k, u, v), share(k, along)); continue; }
      const d = near(k, u, v), s = along, e = k.rest ? 0.6 + 0.4 * share(k, s) : share(k, s), run = (d > 0 ? k.left : k.right) * (0.25 + 0.75 * e), a = Math.sqrt(d * d + 0.25 * k.wide * k.wide) - 0.5 * k.wide;
      if (a < run) { const f = 1 - a / run; z += k.high * e * f * (d > 0 === k.left < k.right ? Math.sqrt(f) : f); }
      if (k.rest && d > 0) z += k.rest * (d - 0.5 * k.wide * (1 - Math.exp(-d / (0.5 * k.wide))));
    }
    return z;
  };
}
/** Where a mesh has to be fine to show them. */
export function kinkNear(kinks: readonly Kink[], mm: number): (u: number, v: number) => boolean {
  // (asked for every triangle there is: most are ruled out by the box close round the line)
  const close = kinks.map((k) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of k.at) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a - mm, b - mm, c + mm, d + mm]; });
  return (u, v) => kinks.some((k, i) => { const q = close[i]; return u >= q[0] && u <= q[2] && v >= q[1] && v <= q[3] && inBox(k, u, v) && Math.abs(near(k, u, v)) < mm; });
}

/** A stretch of `pale` fades in and out over so much, mm. */
const FADES_MM = 0.7;
/** How much of it is broken `s` mm along the line. */
export const paleAt = (k: Kink, s: number): number => (k.pale ?? []).reduce((m, [a, b, by]) => Math.max(m, by * Math.min(1, Math.max(0, Math.min(s - a, b - s) / Math.min(FADES_MM, 0.5 * (b - a))))), 0);
/** Of a kink that eases the fibres are broken only where the fingers were: so far along the line on either side, mm. */
const PINCHED_MM = 3;

export interface Creases { width: number; height: number; data: Uint8Array }
/** Red is whole up to the first and gone at the second, mm: halfway between two lines the sign of the distance jumps, and there must be nothing to see. */
export const TEXEL_MM = 0.4, FAR_MM = 2, RED_MM = [0.7, 1.1] as const;
/**
 * Where the fibres broke, over a sheet W x H mm that lies flat with its top left corner at 0, 0 (v up): red how broken, green 1 where the front is
 * the outside of the bend, blue 1 where it is settled which stretches are broken (Kink.pale; elsewhere the line comes and goes by a noise, matter/crease.ts), alpha the distance to the line, -2..2 mm as 0..255, + on the steep side. Plain numbers, no colours. Null: no crease.
 */
export const creasesOf = (...a: Parameters<typeof creasesOfSteps>): Creases | null => finish(creasesOfSteps(...a));
/** creasesOf() in small parts. */
export function* creasesOfSteps(kinks: readonly Kink[], W: number, H: number): Generator<void, Creases | null> {
  if (!kinks.length) return null;
  const width = Math.max(2, Math.ceil(W / TEXEL_MM)), height = Math.max(2, Math.ceil(H / TEXEL_MM)), data = new Uint8Array(4 * width * height), best = new Float32Array(width * height).fill(FAR_MM);
  for (const k of kinks) {
    // (a thin crease leaves no line, only a speck where three meet)
    if (k.thin && !k.pale?.length) continue;
    yield;
    const [x0, y0, x1, y1] = k.box, steep = k.left <= k.right ? 1 : -1;
    for (let j = Math.max(0, Math.floor((-y1 / H) * height)); j < Math.min(height, Math.ceil((-y0 / H) * height)); j++) for (let i = Math.max(0, Math.floor((x0 / W) * width)); i < Math.min(width, Math.ceil((x1 / W) * width)); i++) {
      const d = near(k, ((i + 0.5) * W) / width, (-(j + 0.5) * H) / height), s = along, o = j * width + i;
      if (Math.abs(d) >= best[o]) continue;
      best[o] = Math.abs(d);
      data.set([Math.round(255 * k.broken * (k.pale ? paleAt(k, s) : k.eases !== undefined ? Math.max(0, 1 - Math.abs(s - k.peak * k.long) / PINCHED_MM) : k.rest ? 1 : Math.sqrt(share(k, s))) * Math.min(1, Math.max(0, (RED_MM[1] - Math.abs(d)) / (RED_MM[1] - RED_MM[0])))), k.high >= 0 ? 255 : 0, k.pale ? 255 : 0, Math.min(255, Math.max(0, Math.round(127.5 + (127.5 * d * steep) / FAR_MM)))], 4 * o);
    }
  }
  return { width, height, data };
}
