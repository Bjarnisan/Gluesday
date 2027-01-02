/**
 * How an unpractised hand cuts round a curve (CUT-246; pieces made from now on, drawV 13, scissors below Weekend crafter; from there up cut/steered.ts,
 * which the owner approved). cut/handSnips.ts laid straight snips round it, all about as long and with about the same turn between them: a circle was a polygon of
 * thirteen sides. A child does not cut corners into a circle. It turns the sheet in the scissors, too slowly, and then all at once:
 *
 *   sweep    a long soft curve with too little bend in it: it starts on the line, falls behind...
 *   turn     ... and a tighter turn, a few mm long, brings it back. Seldom a real corner
 *   flat     once or twice round the piece the blades were closed to their tips without turning the sheet
 *   end      where the cut comes round to its beginning it has missed it by a mm: it lies further out and comes in aslant
 *   lean     more paper is left on one side of the piece than on the other
 *
 * That is Daycare. At Kindergarten the same hand makes short snips, hardly bent, with a small blunt corner after each, ten to twelve round a circle of 44 mm, and keeps close to the
 * line: as on three real circles cut by a child (__tests__/roundMeasure.ts). From one to the other, and on to Weekend crafter, it goes over little by little.
 *
 * Straight sides between drawn corners keep their straight snips and the marks where those meet (cut/clumsyJoins.ts), and a piece that has nothing else is cut as
 * before, to the last bit. (Above Kindergarten a piece with both is left to cut/steered.ts.) What the blades do by mistake (a cut that runs on past a turn, a nick with a slit) happens at the turns, as often as there.
 */
import { centroid, rdp, removeSelfIntersections, resample, signedArea, type Ring } from '../geometry/polygon';
import type { Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';
import { cornersOf, cutOn, joinSnips, noSteps, type Snip } from './clumsyJoins';
import { evened, STEP_MM } from './evened';
import type { Slit } from './path';

/** Below this ladder value (Weekend crafter) a hand does so. */
export const TURNS_BELOW = 0.5;
export const turnsSheet = (cut: { tool: string; skill: number }): boolean => cut.tool === 'scissors' && cut.skill < TURNS_BELOW;
/** Shapes with nothing round on them: cut as before. */
export const STRAIGHT_SHAPES: readonly string[] = ['rect', 'star'];

export interface RoundOptions {
  pxPerMm: number;
  ladder: number;
  seed: number;
  slits: Slit[];
  /** The corners of the intended line (clumsyJoins.ts cornersOf). */
  drawn: () => readonly number[];
  /** The intended line itself: what is round on it is round, however much the hand that followed it wavered. */
  line: readonly Ring[];
}

type Spans = readonly (readonly [number, number])[];
/** All tables: at Daycare, at Kindergarten, and where Weekend crafter begins. How long a sweep (at Kindergarten: a snip) may be (mm), how much of the curve it follows, and how far it may be off in its middle (mm). */
const LONG_MM = [44, 14.5, 24], FOLLOW: Spans = [[0.25, 0.75], [0.3, 0.55], [0.3, 0.9]], BEHIND_MM = [2.3, 1.3, 1];
/** How much of a turn one sweep makes, degrees: of very uneven size. */
const SWEEP_DEG: Spans = [[34, 118], [23, 34], [34, 118]];
/** A flat: how long (mm), and at most so much of a turn. */
const FLAT_MM = [6, 13] as const, FLAT_DEG = 42, FLAT_P = [1, 0, 0.6];
/** How far off the line a turn lies (mm, one standard deviation), and how long it is (mm): most are soft, some not. */
const OFF_MM = [0.65, 0.13, 0.25], TURN_MM: Spans = [[2.2, 5.5], [0.5, 1.1], [2.2, 5.5]], SOFT = [0.72, 0.4, 0.3], HARD_MM = 0.6;
/** More paper on one side than on the other (mm), and the unsteadiness within a sweep (mm). */
const LEAN_MM = [2.4, 0.8, 0.6], UNSTEADY_MM = [0.18, 0.12, 0.08];
/** How far the end of the cut misses its beginning (mm), and the angle at which it comes in (degrees). */
const MISS_MM: Spans = [[0.8, 1.8], [0.1, 0.35], [0.15, 0.45]], COMES_IN = [34, 46] as const;
/** At a turn: how often the cut runs on past it, and how often it goes into the paper; how far; and the line between two such marks (mm). */
const PAST_P = [0.16, 0.03, 0.05], NICK_P = [0.1, 0.02, 0.02], PAST_MM: Spans = [[1.5, 4], [1.2, 3.2], [0.6, 1.6]], NICK_MM: Spans = [[0.4, 1], [0.3, 0.8], [0.15, 0.4]], SLIT_MM: Spans = [[1, 4], [0.8, 3], [0.4, 1.2]], APART_MM = 16;

/** Straight snips on straight sides: as cut/handSnips.ts. */
const SNIP_TOL_MM = [1.3, 1, 1], SNIP_LONG_MM = [16, 18, 18];
/** The facets and pixel steps of the line that comes in are evened out over this length (mm). */
const EVEN_MM = 2.4;
/** ... and at Kindergarten, where short snips follow the line closely, what the first hand wavered as well, over this length; but not where that takes it further from the line than this (mm): a tight bend. */
const CALM_MM = [0, 7, 0], TIGHT_MM = 1.3;
/** Smaller things are snipped as before: a hole, a piece (mm across). */
const LEAST_HOLE_MM = 14, LEAST_MM = 8;
/** A drawn side that stands off its chord by less than this share of its length, or less than this (mm), is a straight one. */
const BENT = 0.045, BENT_MM = 0.8;
/** A drawn corner is looked for this near (mm). */
const NEAR_MM = 4;
/** With less edge than this to each corner (mm) a thing is snipped as before. */
const CROWDED_MM = 11;

const DEG = Math.PI / 180;
const unit = (x: number, y: number): Vec2 => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

/** Is what was drawn bent between two corners (or, where there is none, all the way round)? `at`: the corners, as they were cut. */
function isBent(line: readonly Ring[], at: readonly Vec2[], mm: number): boolean {
  let ring: Ring = [], found: number[] = [], least = Infinity;
  for (const r of line) {
    if (r.length < 3) continue;
    let far = 0;
    const near = at.map((p) => {
      let best = 0, d = Infinity;
      for (let i = 0; i < r.length; i++) { const e = Math.hypot(r[i][0] - p[0], r[i][1] - p[1]); if (e < d) (d = e), (best = i); }
      far += d;
      return best;
    });
    if (far < least) (least = far), (ring = r), (found = near);
  }
  const n = ring.length;
  if (!n) return false;
  const corners = cornersOf([ring], mm), isCorner = (q: Vec2): boolean => { for (let i = 0; i < corners.length; i += 3) if (corners[i] === q[0] && corners[i + 1] === q[1]) return true; return false; };
  // (from corner to corner: one that the hand missed altogether does not make two straight sides a bent one)
  const first = at.length > 1 ? found[0] : Math.max(0, ring.findIndex(isCorner)), steps = at.length > 1 ? (found[1] - found[0] + n) % n || n : n;
  for (let k = 0; k < steps; ) {
    let e = k + 1;
    while (e < steps && !isCorner(ring[(first + e) % n])) e++;
    const a = ring[(first + k) % n], b = ring[(first + e) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    let most = 0, len = 0;
    for (let i = k + 1; i <= e; i++) {
      const q = ring[(first + i) % n], r = ring[(first + i - 1) % n];
      len += Math.hypot(q[0] - r[0], q[1] - r[1]);
      most = Math.max(most, L > 0.5 * mm ? Math.abs((q[0] - a[0]) * dy - (q[1] - a[1]) * dx) / L : Math.hypot(q[0] - a[0], q[1] - a[1]));
    }
    if (most > Math.max(BENT_MM * mm, BENT * len)) return true;
    k = e;
  }
  return false;
}

/** The ring as a clumsy hand cuts it that turns the sheet. Null: nothing on it is round. 'steer': some of it is, and the hand is one for cut/steered.ts. */
export function turnedByHand(ring: Ring, o: RoundOptions): Ring | 'steer' | null {
  const mm = o.pxPerMm, level = Math.min(2, Math.max(0, o.ladder / 0.25)), low = level < 1 ? 0 : 1, part = level - low;
  const by = (v: readonly number[]): number => v[low] + (v[low + 1] - v[low]) * part;
  const area = signedArea(ring), hole = area < 0, across = Math.sqrt((4 * Math.abs(area)) / Math.PI);
  if (ring.length < 8 || across < (hole ? LEAST_HOLE_MM : LEAST_MM) * mm) return null;
  const raw = resample(ring, STEP_MM * mm, true, 25), n = raw.length;
  if (n < 24) return null;
  const rng = new Rng(hashSeed(o.seed, 'turned-by-hand')), size = (v: Spans): number => rng.range(by(v.map((q) => q[0])), by(v.map((q) => q[1])));

  // ---- corners: only those that were drawn (the first hand's own are what its snips left)
  const sharp = new Uint8Array(n), drawn = o.drawn(), W = 3;
  const turnAt = (i: number): number => {
    const a = raw[(i - W + n) % n], b = raw[i], c = raw[(i + W) % n], ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
    return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  };
  let near = 0, last: Vec2 = [Infinity, Infinity];
  for (let q = 0; q < drawn.length; q += 3) {
    let best = -1, most = 0.5, nearest = -1, d = NEAR_MM * mm;
    for (let i = 0; i < n; i++) {
      if (Math.abs(raw[i][0] - drawn[q]) > NEAR_MM * mm || Math.abs(raw[i][1] - drawn[q + 1]) > NEAR_MM * mm) continue;
      const t = turnAt(i) * Math.sign(drawn[q + 2]), e = Math.hypot(raw[i][0] - drawn[q], raw[i][1] - drawn[q + 1]);
      if (t > most) (most = t), (best = i);
      if (e < d) (d = e), (nearest = i);
    }
    // (the hand may have cut it blunt: then it is where the line comes nearest to it)
    if (best < 0) best = nearest;
    if (best < 0) continue;
    sharp[best] = 1;
    // (several points of the line in one corner are one corner)
    if (Math.hypot(drawn[q] - last[0], drawn[q + 1] - last[1]) > 2 * mm) near++;
    last = [drawn[q], drawn[q + 1]];
  }
  // (a bow, a crown: more corners than curves, and so near to each other that they would be taken for one another)
  if (near > 2 && n * STEP_MM < CROWDED_MM * near) return null;
  const pts = evened(raw, sharp, mm, EVEN_MM), calm = by(CALM_MM);
  if (calm > EVEN_MM) {
    const wide = evened(raw, sharp, mm, calm);
    for (let i = 0; i < n; i++) { const dx = wide[i][0] - pts[i][0], dy = wide[i][1] - pts[i][1], k = 1 / (1 + (Math.hypot(dx, dy) / (TIGHT_MM * mm)) ** 4); pts[i] = [pts[i][0] + k * dx, pts[i][1] + k * dy]; }
  }
  const corners = sharp.includes(1), start = corners ? sharp.indexOf(1) : Math.floor(rng.float() * n);
  const P = (i: number): Vec2 => pts[(start + i) % n], isSharp = (i: number): boolean => !!sharp[(start + i) % n];

  // ---- along the line from `start`: its length, how much it has turned (either way), and the direction out of the paper
  const arc = new Float64Array(n + 1), bend = new Float64Array(n + 1), out1: Vec2[] = [];
  for (let i = 0, was = 0; i <= n; i++) {
    const a = P(i), b = P(i + 1), c = P(i + n - 1), dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (i > 0) {
      arc[i] = arc[i - 1] + Math.hypot(a[0] - c[0], a[1] - c[1]);
      let t = dir - was;
      t -= 2 * Math.PI * Math.round(t / (2 * Math.PI));
      bend[i] = bend[i - 1] + (isSharp(i) ? 0 : Math.abs(t));
    }
    was = dir;
    const [x, y] = unit(b[0] - c[0], b[1] - c[1]);
    out1.push([y, -x]);
  }
  const around = arc[n], wide = (2 * Math.abs(area)) / around; // (how wide the paper is, on the whole: a strip is not cut through)
  /** The furthest the line between i and j lies from its chord, and the mean (out of the paper is positive). */
  const offChord = (i: number, j: number): { most: number; mean: number } => {
    const a = P(i), b = P(j), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    let most = 0, mean = 0;
    for (let k = i + 1; k < j; k++) {
      const d = ((P(k)[0] - a[0]) * dy - (P(k)[1] - a[1]) * dx) / L;
      mean += d;
      if (Math.abs(d) > most) most = Math.abs(d);
    }
    return { most, mean: j - i > 1 ? mean / (j - i - 1) : 0 };
  };

  const sides: { i: number; j: number; round: boolean }[] = [];
  for (let i = 0; i < n; ) {
    let j = i + 1;
    while (j < n && !isSharp(j)) j++;
    sides.push({ i, j, round: isBent(o.line, corners ? [P(i), P(j)] : [P(0)], mm) });
    i = j;
  }
  if (!sides.some((s) => s.round)) return null;
  if (level > 1 && !sides.every((s) => s.round)) return 'steer';

  // ---- more paper on one side (not where straight sides would no longer meet the round ones)
  if (sides.every((s) => s.round)) {
    const c = centroid(pts), to = rng.range(0, 2 * Math.PI), lean = Math.min(by(LEAN_MM) * mm, 0.05 * across) * rng.range(0.5, 1.15);
    const moved = Array.from({ length: n }, (_, i): Vec2 => { const p = P(i), d = lean * (0.1 + 0.55 * Math.cos(Math.atan2(p[1] - c[1], p[0] - c[0]) - to)); return [p[0] + out1[i][0] * d, p[1] + out1[i][1] * d]; });
    for (let i = 0; i < n; i++) pts[(start + i) % n] = moved[i];
  }

  const own = new Rng(hashSeed(o.seed, 'flats')), flats = [rng.range(0.04, 0.5) * around, rng.chance(0.55) ? rng.range(0.5, 0.94) * around : Infinity].filter(() => own.chance(by(FLAT_P)));
  const snips: Snip[] = [];
  let since = Infinity;
  for (const side of sides) {
    if (!side.round) {
      straight(side);
      since = Infinity;
      continue;
    }
    // ---- the sweeps: where each ends and how much of the curve it follows
    const sweeps: { i: number; j: number; follow: number; lift: number }[] = [];
    for (let i = side.i; i < side.j; ) {
      const flat = arc[i] >= flats[0];
      if (flat) flats.shift();
      const turn = (flat ? FLAT_DEG : size(SWEEP_DEG)) * DEG, most = flat ? rng.range(...FLAT_MM) * mm : by(LONG_MM) * mm * rng.range(0.45, 1.2);
      const follow = flat ? rng.range(0, 0.12) : size(FOLLOW), behind = Math.min(by(BEHIND_MM) * mm, 0.28 * wide) * rng.range(0.7, 1.25), least = Math.min(5 * mm, 0.14 * across);
      let j = i + 1;
      while (j < side.j) {
        const len = arc[j + 1] - arc[i];
        if (len > most || (len > least && (bend[j + 1] - bend[i] > turn || (1 - follow) * offChord(i, j + 1).most > behind))) break;
        j++;
      }
      // (no sliver of a sweep before the end)
      if (arc[side.j] - arc[j] < 0.4 * (arc[j] - arc[i])) j = side.j;
      sweeps.push({ i, j, follow, lift: 0.6 * offChord(i, j).mean * (1 - follow) });
      i = j;
    }
    // ---- where the turns between them lie: one place for the end of one and the beginning of the next
    const m = sweeps.length, closes = !corners, miss = closes && m > 2 ? Math.min(size(MISS_MM) * mm, 0.05 * across) : 0, aslant = rng.range(...COMES_IN) * DEG;
    const offs = Array.from({ length: m + 1 }, (_, q) => {
      const g = Math.max(-1.8, Math.min(1.8, rng.gauss())) * Math.min(by(OFF_MM) * mm, 0.025 * across, 0.08 * wide);
      return q === m || isSharp(sweeps[q].i) ? 0 : 0.5 * (sweeps[q].lift + (sweeps[q - 1] ?? sweeps[m - 1]).lift) + g;
    });
    if (closes) offs[m] = offs[0] + miss;
    const lines: Ring[] = sweeps.map((s, q) => {
      const a = P(s.i), b = P(s.j), len = arc[s.j] - arc[s.i] || 1, A = offs[q], B = offs[q + 1], waves = Math.max(1, Math.round(len / (rng.range(7, 12) * mm))), high = rng.range(-1, 1) * Math.min(by(UNSTEADY_MM) * mm, 0.01 * across);
      // (the cut that misses its beginning stops short of it, and comes in from there)
      const end = q === m - 1 && miss ? Math.max(0.5 * len, len - miss / Math.tan(aslant)) : len, line: Ring = [];
      for (let k = s.i; k <= s.j; k++) {
        const u = arc[k] - arc[s.i], t = u / len, e = t * t * (3 - 2 * t), p = P(k), cx = a[0] + (b[0] - a[0]) * t, cy = a[1] + (b[1] - a[1]) * t;
        if (u > end) break;
        const d = A + (B - A) * e + high * Math.sin(Math.PI * t) * Math.sin(2 * Math.PI * waves * t);
        line.push([cx + (p[0] - cx) * s.follow + out1[k][0] * d, cy + (p[1] - cy) * s.follow + out1[k][1] * d]);
      }
      return line;
    });
    const edge = turns(lines, sweeps.map((s) => arc[s.j] - arc[s.i]), closes && !miss);
    const from = snips.length;
    for (let k = 0; k + 1 < edge.length; k++) snips.push({ a: edge[k], b: edge[k + 1], cornerA: false, cornerB: false });
    if (closes) snips.push({ a: edge[edge.length - 1], b: edge[0], cornerA: false, cornerB: false });
    else if (snips.length > from) (snips[from].cornerA = isSharp(side.i)), (snips[snips.length - 1].cornerB = isSharp(side.j));
  }

  const joins = new Rng(hashSeed(o.seed, 'clumsy-joins')), edge = level > 1 ? snips.map((s) => s.a) : joinSnips(snips, { mm, level, rng: joins, slits: o.slits }), made = noSteps(edge, { mm, rng: joins, drawn: o.drawn });
  const clean = removeSelfIntersections(made, 200);
  return clean.length >= 3 && signedArea(clean) < 0 === hole ? clean : ring;

  /** A straight side in straight snips, as cut/handSnips.ts lays them. */
  function straight({ i: from, j: to }: { i: number; j: number }): void {
    for (let i = from; i < to; ) {
      const most = Math.min(by(SNIP_LONG_MM) * mm, around / 5) * rng.range(0.65, 1.25), may = by(SNIP_TOL_MM) * mm * rng.range(0.6, 1.4);
      let j = i + 1;
      while (j < to && arc[j + 1] - arc[i] <= most && !(arc[j + 1] - arc[i] > 1.6 * mm && offChord(i, j + 1).most > may)) j++;
      const a = P(i), b = P(j), [x, y] = unit(b[0] - a[0], b[1] - a[1]), lift = 0.7 * offChord(i, j).mean;
      snips.push({ a: [a[0] + y * lift, a[1] - x * lift], b: [b[0] + y * lift, b[1] - x * lift], cornerA: isSharp(i), cornerB: isSharp(j) });
      i = j;
    }
  }

  /** The sweeps with the turns between them, and what goes wrong there. */
  function turns(lines: Ring[], lengths: readonly number[], round: boolean): Ring {
    const m = lines.length, rest = lines.map((l) => l.slice()), links: Ring[] = lines.map(() => []);
    /** Takes `d` px off an end of a line and gives the point where it ends now. */
    const trim = (l: Ring, d: number, head: boolean): void => {
      if (head) l.reverse();
      while (l.length > 2 && d > 0) {
        const a = l[l.length - 1], b = l[l.length - 2], s = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (s > d) { l[l.length - 1] = [a[0] + ((b[0] - a[0]) * d) / s, a[1] + ((b[1] - a[1]) * d) / s]; break; }
        l.pop();
        d -= s;
      }
      if (head) l.reverse();
    };
    for (let q = 0; q < (round ? m : m - 1); q++) {
      const a = rest[q], b = rest[(q + 1) % m], J = a[a.length - 1], room = Math.min(lengths[q], lengths[(q + 1) % m]);
      since += lengths[q];
      const near = (l: Ring, k: number): Vec2 => l[Math.min(l.length - 1, Math.max(0, k))], p = near(a, a.length - 4), r = near(b, 3), dIn = unit(J[0] - p[0], J[1] - p[1]), dOut = unit(r[0] - J[0], r[1] - J[1]), turn = dIn[0] * dOut[1] - dIn[1] * dOut[0];
      const roll = rng.float(), past = Math.min(size(PAST_MM) * mm, 0.16 * room), deep = Math.min(size(NICK_MM) * mm, 0.05 * room), slit = Math.min(size(SLIT_MM) * mm, 0.3 * room), soft = (rng.chance(by(SOFT)) ? size(TURN_MM) : HARD_MM) * mm, w = Math.min(soft, 0.33 * room);
      const free = since > APART_MM * mm && room > 6 * mm;
      if (free && turn > 0.12 && roll < by(PAST_P)) {
        // the blades closed once more the way they were going, and the sheet was turned late: the next sweep comes back from there
        links[q].push([J[0] + dIn[0] * past, J[1] + dIn[1] * past]);
        trim(b, 2.2 * past, true);
        since = 0;
        continue;
      }
      if (free && roll > 1 - by(NICK_P)) {
        // they went into the paper, were backed out and set on again: a shallow dent, and the cut they made
        const N = unit(dIn[1] + dOut[1], -dIn[0] - dOut[0]), V: Vec2 = [J[0] - N[0] * deep, J[1] - N[1] * deep];
        trim(a, 2.5 * mm + deep, false);
        trim(b, 2.5 * mm + deep, true);
        links[q].push(V);
        o.slits.push(cutOn(V, unit(dIn[0] - 0.12 * N[0], dIn[1] - 0.12 * N[1]), slit, mm, rng));
        since = 0;
        continue;
      }
      trim(a, w, false);
      trim(b, w, true);
      const A = a[a.length - 1], B = b[0];
      for (let k = 1; k < 8; k++) { const t = k / 8, s = 1 - t; links[q].push([s * s * A[0] + 2 * s * t * J[0] + t * t * B[0], s * s * A[1] + 2 * s * t * J[1] + t * t * B[1]]); }
    }
    const all: Ring = [];
    for (let q = 0; q < m; q++) all.push(...(rest[q].length > 3 ? rdp(rest[q], 0.015 * mm, false) : rest[q]), ...links[q]);
    return all.filter((p, i) => i === 0 || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 1e-6);
  }
}
