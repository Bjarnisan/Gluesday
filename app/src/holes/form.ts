/**
 * What a tool does to a sheet of paper (docs/HOLES.md, holes of version 2): the sheet itself round the hole, bent and torn, as points. Pure and seeded.
 * Every view draws from this one form: the photo lays it into the sheet as real paper (raytrace/shape/poked.ts), the others light it (holes/lightForm.ts).
 *
 * A POINT takes nothing away. The sheet gives way in a dent, bursts at a few corners, and the tongues between them bend down about lines that are nearly
 * straight, so an opening has sides and corners and no two are alike; how far a tongue folds is limited by what the sheet lies on. A PUNCH cuts: the front
 * edge is drawn down a little, the side is as high as the sheet is thick, the back has a small burr.
 *
 * Measured on real ones (six punched holes 1.8 and 1.2 mm wide in paper tape): the line of a cut is uneven by 6 to 14 thousandths of a mm (rms), nought to
 * three fibres stand into it, 0.02 to 0.15 mm long. Real pin, awl and pencil holes in films (no scale but the tool): 3 to 6 sides; the dent is about twice as
 * wide as the opening and lies to one side of it; fibres stand out by a tenth to a quarter of the tool; a collar at the back up to 0.5 to 0.8 of the tool high.
 *
 * mm, in the frame of the card as it lay when the hole was made: x right, y down, z up out of the face the tool came from, 0 = that face.
 */
import { fbm2D } from '../geometry/noise';
import { mulberry32 } from '../util/random';
import type { Poke } from '../model/pokes';
import { turnBetween, type SheetGrain } from './shape';

export interface Fibre { x: number; y: number; z: number; dx: number; dy: number; long: number; r: number; seed: number }

/** A net of `cols` by `rows` points; round: its last column joins its first. */
export interface Net {
  cols: number;
  rows: number;
  /** Where the paper lay before (x, y), and where it is (x, y, z), 2 and 3 numbers a point, row by row. */
  was: Float32Array;
  pos: Float32Array;
}

export interface HoleForm {
  /** Radius of the tool, mm; and of the round patch of paper this describes. */
  r: number;
  reach: number;
  /** The face the tool came from, the other one, and the torn or cut side between them (its first row on the front, its last on the back). */
  front: Net;
  back: Net;
  side: Net;
  /** 0..1 a point of `front` and `side`: how much graphite is on it. */
  frontDirt: Float32Array;
  sideDirt: Float32Array;
  /** The same, asked at a place on the front (where the paper lay); null: a tool that leaves nothing. */
  dirtAt: ((x: number, y: number) => number) | null;
  /** The punched dot where it still hangs: its two faces and its side, nets as above. */
  dot: { front: Net; back: Net; side: Net } | null;
  fibres: Fibre[];
  /** How far the sheet gives way at a place round the hole (0 or less), to be added to what a neighbour does there. */
  dent(x: number, y: number): number;
  /** In a direction from the middle: the line the paper bends down at, and where it ends (more than that: torn on past the line). */
  rimAt(a: number): readonly [number, number];
  /** Columns of the nets that are nothing: the paper there belongs to a neighbour, and the hole is open up to it. */
  gone: Uint8Array | null;
}

/** How far from its middle the paper is this hole's own, by angle: neighbours share the sheet. */
export type Limit = (a: number) => number;

export interface FormPaper {
  thickMm: number;
  /** Room between the front of the sheet and what it lies on, mm: a tongue cannot go deeper. */
  roomMm: number;
  grain: SheetGrain;
  /** How long the fibres are that a tear in it pulls out, mm, and how many (1 = plain paper). */
  fibreMm: number;
  fuzz: number;
  /** Plastic: it stretches, and has no fibres. */
  film?: boolean;
}

const TAU = 2 * Math.PI;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** How far a sheet is held up by what stands out of its back at a hole, mm: a tongue folded under it is as thick as the sheet. */
export function liftMm(q: Pick<Poke, 't' | 'd' | 's'>, thickMm: number): number {
  if (q.t === 'punch') return 0;
  return Math.min(0.95, 0.08 + 0.12 * q.d + 0.7 * thickMm) * (0.75 + 0.25 * (1 - q.s));
}

/** The way the fibres run, seen from the card as it lay (as shape.ts has it). */
function grainOnCard(q: Poke, angle: number): number {
  if (!q.m) return angle;
  const [a, b, c, d] = q.m, x = Math.cos(angle), y = Math.sin(angle), det = a * d - b * c;
  return Math.atan2((a * y - c * x) / det, (d * x - b * y) / det);
}

/** Depth `d` where there is only room for `most`: it meets the ground softly. */
const within = (d: number, most: number): number => (d < 0.55 * most ? d : most * (1 - 0.45 * Math.exp(-(d - 0.55 * most) / (0.45 * most))));

interface Corner { a: number; h: number; slit: number; w: number }
/** A tongue between two corners: the way it leans out, how far it bends over, over what length, and how blunt it is. */
interface Tongue { m: number; fold: number; over: number; curl: number; left: number; blunt: number; side: number }

export interface FormDetail { cols: number; rows: number }
export const FINE: FormDetail = { cols: 300, rows: 26 }, COARSE: FormDetail = { cols: 112, rows: 13 };

/** `layer`: how many sheets the tool had gone through before this one. They tear each in their own way. */
export function holeForm(q: Poke, paper: FormPaper, detail: FormDetail = FINE, limit?: Limit): HoleForm {
  return q.t === 'punch' ? punched(q, paper, detail, limit) : poked(q, paper, detail, limit);
}

function net(cols: number, rows: number): Net {
  return { cols, rows, was: new Float32Array(2 * cols * rows), pos: new Float32Array(3 * cols * rows) };
}
/** The way out of a net at each of its points (up on the front). */
export function normalsOf(n: Net, round = true): Float32Array {
  const { cols, rows, pos } = n, out = new Float32Array(pos.length);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const l = round ? (i + cols - 1) % cols : Math.max(0, i - 1), r = round ? (i + 1) % cols : Math.min(cols - 1, i + 1), u = Math.max(0, j - 1), d = Math.min(rows - 1, j + 1);
    const a = 3 * (j * cols + l), b = 3 * (j * cols + r), c = 3 * (u * cols + i), e = 3 * (d * cols + i), k = 3 * (j * cols + i);
    const ax = pos[b] - pos[a], ay = pos[b + 1] - pos[a + 1], az = pos[b + 2] - pos[a + 2], bx = pos[e] - pos[c], by = pos[e + 1] - pos[c + 1], bz = pos[e + 2] - pos[c + 2];
    // (columns turn with the angle, rows go inwards: this way round it points up on flat paper)
    let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    const L = Math.hypot(x, y, z);
    if (L > 1e-12) { x /= L; y /= L; z /= L; } else { x = 0; y = 0; z = 1; }
    out[k] = x; out[k + 1] = y; out[k + 2] = z;
  }
  return out;
}

function poked(q: Poke, paper: FormPaper, detail: FormDetail, limit?: Limit): HoleForm {
  const layer = q.o ?? 0, all = mulberry32(q.n), u = mulberry32((q.n ^ Math.imul(layer + 1, 0x9e3779b1)) >>> 0), c = 1 - q.s, t = paper.thickMm;
  const pencil = q.t === 'pencil', awl = q.t === 'awl';
  // (the push is one for all sheets: how hard and how it leaned; what tears is each sheet's own)
  const uHard = all(), aLean = all() * TAU, uLean = all(), uStuck = all(), twist = (all() - 0.5) * 2;
  const room = Math.max(1.35 * t + 0.05, paper.roomMm), film = !!paper.film;
  // a point that was not pushed right through leaves a small hole; one that was wrung about a wide one. A lower sheet is a little wider open: more of the tool was in it
  const half = c > 0.6 && uStuck < 0.3 * (c - 0.3), r0 = q.d / 2;
  const r = r0 * (half ? 0.45 + 0.2 * uHard : 1 + 0.32 * c ** 1.2 * (uHard - 0.35)) + Math.min(0.12, 0.25 * layer * t);
  const over = Math.min(0.16 * r + 0.32 * t, 0.7 * room), along = grainOnCard(q, paper.grain.angle);

  // how round the lines are that the tongues bend about: an awl is wrung about in its hole
  const sure = smooth(0.2, 1, q.s), round = film ? 1 : (awl ? 0.6 : pencil ? 0.25 : 0.35) + (awl ? 0.3 : 0.5) * sure;
  // the corners: 3 to 6, none opposite its like; the first follow the fibres
  let many = film ? 5 : (pencil ? 4 + Math.floor(2.4 * u()) : awl ? 5 + Math.floor(2.5 * u()) : 3 + Math.floor(2.5 * u())) + Math.round(2 * sure);
  const uneven = 0.18 + 0.5 * c, corners: Corner[] = [];
  const start = along + (u() - 0.5) * 0.5;
  for (let i = 0; i < many; i++) {
    const a = start + ((i + (i ? (u() - 0.5) * uneven * 1.3 : 0)) / many) * TAU;
    const withGrain = Math.abs(Math.cos(a - along)) ** 2;
    const h = (r * (1 + 0.3 * (1 - round)) + 0.5 * over) * (1 + (u() - 0.45) * (0.1 + 0.42 * c) + 0.1 * paper.grain.strength * withGrain * (0.3 + c));
    const tears = u() < (0.22 + 0.6 * withGrain * paper.grain.strength + 0.15 * c) * (1 - 0.5 * sure);
    const slit = film ? 0 : tears ? (0.03 + 0.07 * u() + c ** 1.5 * (0.06 + 0.5 * u() ** 1.8)) * Math.min(1.7, r) * (awl ? 0.6 : 1) * Math.min(1, 0.35 + 0.4 * r) : 0;
    corners.push({ a, h, slit, w: 0.07 + 0.1 * u() + 0.05 * c });
  }
  corners.sort((p, w) => p.a - w.a);
  const moon = moonOf(q, r, aLean + Math.PI);
  if (moon) { corners.splice(0, many, ...moon.corners); many = 2; }
  const tongues: Tongue[] = moon?.tongues ?? corners.map((p, i) => {
    const n = corners[(i + 1) % many], b = n.a + (i === many - 1 ? TAU : 0), m = (p.a + b) / 2, long = Math.min(p.h, n.h) * Math.cos((b - p.a) / 2);
    const leans = Math.cos(m - aLean) * uLean;
    // a tongue longer than there is room for lies folded under the sheet, or has sprung back into the opening
    const fits = long * (awl ? 0.6 : 0.85) < 0.9 * room, back = u() < (film ? 0 : awl ? 0.16 * c : 0.42 * c ** 1.3) || half;
    const worn = !back && !film && u() < (awl ? 0.72 : 0.6);
    const deg = worn ? 34 + 42 * u() : back ? 22 + 34 * u() : fits ? 84 + 28 * u() : 138 + 34 * u();
    return { m, fold: ((deg - 14 * leans * (0.4 + c)) * Math.PI) / 180, over: over * (0.75 + 0.5 * u()), curl: (awl ? 0.5 : 0.18) * u(), left: worn ? Math.min(0.34, (0.05 + 0.13 * u() + 0.3 * t) / Math.max(0.2, long)) * (1 - 0.6 * sure) : back ? 0.62 + 0.25 * u() : (awl ? 0.42 : pencil ? 0.75 : 0.46) + 0.2 * (u() - 0.5), blunt: 2.4 + 3 * u(), side: (u() - 0.5) * 0.5 };
  });

  // the dent: about as wide again as the hole, broader on the side the tool leaned to
  const soft = film ? 1.2 : 1, deep = Math.min(0.8 * (room - t), pencil ? 0.1 + 0.26 * r : 0.13 + 0.34 * r) * (0.75 + 0.35 * c) * soft, wide = moon ? 0.16 + 0.8 * r0 : (0.12 + (pencil ? 0.36 : 0.62) * r) * (0.85 + 0.3 * c);
  // (nobody holds a point quite upright: the dent lies to one side of the opening, less so in a sure hand. It runs out to nothing before the patch ends)
  const lean = moon ? 0.6 + 0.25 * uLean : (0.25 + 0.6 * c ** 0.7) * Math.sqrt(uLean), reach = Math.max(...corners.map((p) => p.h + p.slit)) + clamp(4.2 * wide * (1 + 0.7 * lean), 0.8, 4.5);
  const seed = (q.n ^ (layer * 7919)) % 99991, rough = 0.35 + 0.65 * c;
  // small wrinkles that run outwards: from the corners, and a few of their own
  const folds = [...corners.map((p) => ({ a: p.a + (u() - 0.5) * 0.12, h: (p.slit > 0 ? -1 : 0.6) * (0.35 + 0.65 * u()), w: 0.1 + 0.1 * u(), long: (0.5 + 0.9 * u()) * (0.4 + r), way: (u() - 0.5) * 0.5 })),
    ...Array.from({ length: 3 + Math.floor(4 * u()) }, () => ({ a: u() * TAU, h: (u() - 0.4) * 1.1, w: 0.07 + 0.12 * u(), long: (0.3 + 0.7 * u()) * (0.3 + r), way: (u() - 0.5) * 0.7 }))];
  const crease = Math.min(0.075, 0.016 + 0.03 * Math.min(1.4, r)) * (0.35 + 0.65 * c) * (film ? 0.6 : 1) * (moon ? 0.12 : 1);

  const TA = 0.0001, first = corners[0].a;
  const turn = (a: number): number => { let v = (a - first) % TAU; if (v < 0) v += TAU; return v; };
  const which = (a: number): number => { const v = turn(a); let k = 0; for (let i = 1; i < many; i++) if (v >= corners[i].a - first - 1e-9) k = i; return k; };
  /** The line a tongue bends about, seen from the middle. */
  const hinge = (a: number, k: number): number => {
    if (moon) return moon.line(a);
    const p = corners[k], n = corners[(k + 1) % many], b = n.a + (k === many - 1 ? TAU : 0), v = p.a + clamp(turn(a) - turn(p.a), 0, b - p.a), wide2 = b - p.a, s = (v - p.a) / wide2;
    const straight = (p.h * n.h * Math.sin(wide2)) / Math.max(1e-6, p.h * Math.sin(v - p.a) + n.h * Math.sin(b - v)), bow = p.h + (n.h - p.h) * s;
    return (wide2 < 2.9 ? straight * (1 - round) + bow * round : bow) + 0.07 * r * (0.3 + rough) * fbm2D(2.2 * Math.cos(a), 2.2 * Math.sin(a), seed + 3, 1, 3);
  };
  /** How far in from that line paper is left; below 0: torn on past it. */
  const leftOf = (a: number, k: number, h: number): number => {
    if (moon) return moon.left(a, h);
    const p = corners[k], n = corners[(k + 1) % many], span = turn(n.a) - turn(p.a) + (k === many - 1 ? TAU : 0), s = clamp((turn(a) - turn(p.a)) / Math.max(TA, span), 0, 1), g = tongues[k];
    const x = Math.abs(2 * s - 1 + g.side * 4 * s * (1 - s)), full = h * g.left * (1 - x ** g.blunt);
    // big bites, then small teeth (a tear goes from fibre to fibre)
    const X = h * Math.cos(a), Y = h * Math.sin(a), bite = 0.16 * Math.min(1, r) * rough * fbm2D(X + 9, Y, seed + 21, 0.42 + 0.3 * r, 2) + 0.05 * Math.min(1, 0.4 + r) * fbm2D(X, Y - 5, seed + 23, 0.11, 2);
    let slit = 0;
    for (const e of corners) {
      if (!e.slit) continue;
      const v = Math.abs(turnBetween(a, e.a + 0.35 * e.slit * (e.w - 0.12))) / e.w;
      if (v < 1) slit = Math.max(slit, e.slit * (1 - v) ** 1.35);
    }
    return Math.max(0, full + (film ? 0 : bite)) * (slit > 0 ? Math.max(0, 1 - slit / (e1(k) + 0.01)) : 1) - slit;
  };
  const e1 = (k: number): number => Math.max(corners[k].slit, corners[(k + 1) % many].slit);

  // a table of each tongue's bend: so far along the paper, so far in and so far down
  const STEPS = 64, tables = tongues.map((g, k) => {
    const most = 1.25 * Math.max(corners[k].h, corners[(k + 1) % many].h), ins = new Float32Array(STEPS + 1), down = new Float32Array(STEPS + 1), fold = new Float32Array(STEPS + 1).fill(1), begin = Math.atan2(deep, wide), ds = most / STEPS;
    for (let i = 1; i <= STEPS; i++) {
      const s = (i - 0.5) * ds, th = begin + (g.fold - begin) * smooth(0, 1, s / Math.max(1e-3, g.over * 1.7)) + g.curl * (s / Math.max(0.05, most)) * 1.4;
      ins[i] = ins[i - 1] + Math.cos(th) * ds;
      down[i] = down[i - 1] + Math.sin(th) * ds;
      fold[i] = Math.max(0, Math.cos(th));
    }
    return { most, ins, down, fold };
  });
  const look = (T: Float32Array, most: number, s: number): number => { const v = clamp((s / most) * STEPS, 0, STEPS - 1e-3), i = Math.floor(v); return T[i] + (T[i + 1] - T[i]) * (v - i); };
  const leanAt = (a: number): number => 1 + lean * Math.cos(a - aLean);

  /** Where a bit of paper goes that lay at `rho` in the direction `a`. */
  const put = (a: number, rho: number, h: number, k: number, out: Float32Array, o: number): void => {
    let fold = 1;
    const L = leanAt(a), D = deep * L * (1 + (moon ? 0.12 : 0.35) * rough * fbm2D(1.5 * Math.cos(a) + 20, 1.5 * Math.sin(a), seed + 5, 1, 2)), W = wide * (0.3 + 0.7 * L);
    let x = rho * Math.cos(a), y = rho * Math.sin(a), z = 0;
    // (a thin crescent has a round dent, not one with rays)
    const d = moon && rho > h ? (rho - h) + (h - 0.8 * r) * smooth(0, 0.8 * r, rho - h) : rho - h;
    if (d >= 0) {
      const f = 1 - smooth(0.2 * (reach - h), reach - h, d);
      z = -D * Math.exp(-d / W) * f;
      for (const e of folds) {
        const v = turnBetween(a, e.a + e.way * (d / (0.5 + r))) / (e.w * (1 + 0.5 / (0.4 + rho)));
        if (Math.abs(v) < 3) z += crease * e.h * (Math.exp(-Math.abs(v) * 1.8) - 0.3 * Math.exp(-((Math.abs(v) - 1.3) ** 2) * 3)) * Math.exp(-d / e.long) * f;
      }
      z += 0.018 * rough * fbm2D(x, y, seed + 9, 0.5, 2) * Math.exp(-d / (1.6 * W)) * f;
    } else {
      const g = tongues[k], T = tables[k], cos = Math.max(0.25, Math.cos(a - g.m)), s = Math.min(T.most, -d * cos), gone = s - look(T.ins, T.most, s);
      fold = look(T.fold, T.most, s); z = -D - look(T.down, T.most, s) + 0.05 * Math.min(1, r) * rough * fbm2D(x, y, seed + 13, 0.4 + 0.2 * r, 2) * smooth(0, 0.3, s);
      x += gone * Math.cos(g.m);
      y += gone * Math.sin(g.m);
      // (wrung about by the tool)
      const w = (awl ? 0.5 : 0.12) * twist * smooth(0, r, s), cw = Math.cos(w), sw = Math.sin(w), X = x * cw - y * sw;
      y = x * sw + y * cw;
      x = X;
    }
    out[o] = x; out[o + 1] = y; out[o + 2] = -within(Math.max(0, -z), room - t * Math.max(0.06, fold)) + Math.max(0, z);
  };

  // columns: even, and close together at the corners
  const cols = detail.cols, turns = new Float32Array(cols), share = (a: number): number => corners.reduce((v, p) => v + 2.2 * Math.exp(-((turnBetween(a, p.a) / 0.14) ** 2)), 1), N = 720;
  let sum = 0;
  const run = new Float32Array(N + 1);
  for (let i = 0; i < N; i++) run[i + 1] = sum += share(first + ((i + 0.5) / N) * TAU);
  for (let i = 0, j = 0; i < cols; i++) { const want = (i / cols) * sum; while (run[j + 1] < want) j++; turns[i] = first + ((j + (want - run[j]) / (run[j + 1] - run[j])) / N) * TAU; }

  // rows: from the round rim of the patch in to where the front ends
  const rows = detail.rows, outer = Math.round(rows * 0.55), front = net(cols, rows), back = net(cols, rows), frontDirt = new Float32Array(cols * rows);
  const SIDE = detail.rows > 16 ? 6 : 4, side = net(cols, SIDE), sideDirt = new Float32Array(cols * SIDE);
  const ends = new Float32Array(cols), hs = new Float32Array(cols), ks = new Uint8Array(cols), bare = new Float32Array(cols), upTo = new Float32Array(cols), gone = limit ? new Uint8Array(cols) : null;
  const bandMm = film ? 0.004 : ((awl ? 0.07 : 0.05) + 0.22 * t) * (0.45 + 0.4 * Math.min(1.6, r));
  for (let i = 0; i < cols; i++) {
    const a = turns[i], k = which(a), h = hinge(a, k), left = leftOf(a, k, h);
    hs[i] = h; ks[i] = k; ends[i] = Math.max(0.02 * r, h - left); upTo[i] = Math.min(reach, limit?.(a) ?? reach);
    if (gone && ends[i] >= upTo[i]) { gone[i] = 1; ends[i] = upTo[i]; }
    // the front comes off a little farther out than the back does, here wide, there not at all
    const X = h * Math.cos(a), Y = h * Math.sin(a);
    bare[i] = Math.min(0.6 * (reach - h), bandMm * clamp(0.55 + 1.3 * fbm2D(X, Y, seed + 31, 0.45 + 0.4 * r, 2) + 0.5 * fbm2D(X, Y, seed + 33, 0.1, 2), 0.06, 1.7));
  }
  // the point leaves graphite where it rubbed: on the slope and down the tongues, streaked along its way, caught by the high fibres, hardly any on the flat
  const dirty = (a: number, rho: number, h: number): number => {
    const x = rho * Math.cos(a), y = rho * Math.sin(a), d = h - rho, by = 0.6 + 0.55 * fbm2D(2.2 * Math.cos(a), 2.2 * Math.sin(a), seed + 41, 1, 2) + 0.3 * Math.cos(a - aLean);
    const streak = 0.85 + 0.3 * fbm2D(r * 3.5 * a, 0.5 * rho, seed + 43, 1, 2), grit = 0.9 + 0.38 * fbm2D(x, y, seed + 47, 0.16, 3);
    return clamp((0.8 * smooth(-0.7 * wide * by - 0.1, 0.16 * r, d) + 0.1 * smooth(-1.3 * wide, -0.2 * wide, d)) * streak * grit * clamp(by + 0.25, 0.3, 1.2), 0, 0.8);
  };
  for (let i = 0; i < cols; i++) {
    const a = turns[i], h = hs[i], k = ks[i], far = upTo[i], skin = Math.min(far, ends[i] + bare[i]), from = Math.min(far, Math.max(skin, h));
    for (const [n, end] of [[front, skin], [back, ends[i]]] as const) for (let j = 0; j < rows; j++) {
      // (out there in growing steps; a tongue in even ones)
      let rho: number;
      const at0 = n === front ? from : Math.min(far, Math.max(ends[i], h));
      if (j <= outer) { const v = 1 - j / outer; rho = at0 + (far - at0) * (0.25 * v + 0.75 * v * v * v); }
      else rho = at0 + (end - at0) * ((j - outer) / (rows - 1 - outer));
      const o = j * cols + i;
      n.was[2 * o] = rho * Math.cos(a); n.was[2 * o + 1] = rho * Math.sin(a);
      put(a, rho, h, k, n.pos, 3 * o);
      if (pencil && n === front) frontDirt[o] = dirty(a, rho, h);
    }
  }
  // the back lies a sheet's thickness under the front
  const up = normalsOf(back), floor = -room + 0.015;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const o = 3 * (j * cols + i), rho = Math.hypot(back.was[(2 * o) / 3], back.was[(2 * o) / 3 + 1]), end = ends[i];
    const T = t * (0.55 + 0.45 * smooth(0, 1.4 * bandMm, rho - end)) * (up[o + 2] < -0.2 ? 0.75 : 1);
    for (let e = 0; e < 3; e++) back.pos[o + e] -= up[o + e] * (j ? T : e === 2 ? t / Math.max(0.2, up[o + 2]) : 0);
    back.pos[o + 2] = Math.max(floor, back.pos[o + 2]);
  }
  // the torn side: a slope from where the front ends to where the back does, shaggy
  const L = 3 * (rows - 1) * cols;
  for (let i = 0; i < cols; i++) for (let j = 0; j < SIDE; j++) {
    const v = j / (SIDE - 1), o = j * cols + i, a = 3 * i + L, wasX = front.was[(2 * a) / 3], wasY = front.was[(2 * a) / 3 + 1], bx = back.was[(2 * a) / 3], by = back.was[(2 * a) / 3 + 1];
    side.was[2 * o] = wasX + (bx - wasX) * v; side.was[2 * o + 1] = wasY + (by - wasY) * v;
    const bulge = film ? 0 : Math.sin(Math.PI * v) * (0.02 + 0.22 * t) * (0.5 + 1.1 * fbm2D(side.was[2 * o] + v, side.was[2 * o + 1], seed + 51, 0.12, 2));
    // (outwards of the sheet: up, and into the opening)
    const x = front.pos[a] + (back.pos[a] - front.pos[a]) * v, y = front.pos[a + 1] + (back.pos[a + 1] - front.pos[a + 1]) * v, l = Math.hypot(x, y) || 1;
    side.pos[3 * o] = x - (bulge * x) / l; side.pos[3 * o + 1] = y - (bulge * y) / l; side.pos[3 * o + 2] = Math.max(floor, front.pos[a + 2] + (back.pos[a + 2] - front.pos[a + 2]) * v + 0.35 * bulge);
    if (pencil) sideDirt[o] = clamp((0.62 - 0.3 * v) * (0.7 + 0.9 * fbm2D(side.was[2 * o], side.was[2 * o + 1], seed + 47, 0.09, 2)), 0, 1);
  }
  const fibres = film ? [] : shag(side, { perMm: (awl ? 26 : 17) * paper.fuzz, mm: 0.03 + 0.03 * paper.fibreMm + 0.012 * Math.min(2, r), most: Math.min(0.2 + 0.4 * paper.fibreMm, 0.12 + 0.45 * r), r: 0.008 }, seed, u);
  const spot = new Float32Array(3), dent = (x: number, y: number): number => {
    const d = Math.hypot(x, y);
    if (d >= reach) return 0;
    const a = Math.atan2(y, x), k = which(a), h = hinge(a, k);
    put(a, Math.max(d, h), h, k, spot, 0);
    return spot[2];
  };
  const rimAt = (a: number): readonly [number, number] => { const k = which(a), h = hinge(a, k); return [h, Math.max(0.02 * r, h - leftOf(a, k, h))]; };
  return { r, reach, front, back, side, rimAt, frontDirt, sideDirt, dirtAt: pencil ? (x, y) => { const a = Math.atan2(y, x), k = which(a); return dirty(a, Math.hypot(x, y), hinge(a, k)); } : null, dot: null, fibres, dent, gone };
}

/** A pin in an unsure hand: so little skill, and so thin (mm). */
const MOON_SKILL = 0.375, MOON_MM = 1.1;
/**
 * A thin pin pushed in askew hardly opens the paper: the sheet gives way in a dent beside it, runs on into the opening as one round tongue, and what is
 * left open is a small crescent on the far side (real pin rows from the front). `far`: the way to that side. Null: every other hole.
 */
function moonOf(q: Poke, r: number, far: number): { corners: Corner[]; tongues: Tongue[]; line(a: number): number; left(a: number, h: number): number } | null {
  if (q.t !== 'pin' || q.s >= MOON_SKILL || q.d > MOON_MM) return null;
  const u = mulberry32((q.n ^ 0x51ab3c97) >>> 0), seed = q.n % 99991, long = r * (0.82 + 0.22 * u()), slim = r * (0.6 + 0.2 * u()), turn = (u() - 0.5) * 0.7, tip = [1.25 + 0.25 * u(), 1.25 + 0.25 * u()], full = 0.8 + 0.25 * u(), bent = 0.75 + 0.45 * u(), sinks = 0.5 + 0.5 * u();
  const at = (a: number): number => turnBetween(a, far + turn);
  const tongue = (m: number, fold: number): Tongue => ({ m, fold, over: 0.12, curl: 0.1, left: 0, blunt: 3, side: 0 });
  // (corner k starts tongue k: the far lip first, then the big one)
  const corners: Corner[] = [{ a: far + turn - tip[0], h: r, slit: 0, w: 0.1 }, { a: far + turn + tip[1], h: r, slit: 0, w: 0.1 }];
  const tongues = [tongue(far + turn, 1.2 + 0.4 * bent), tongue(far + turn + Math.PI, 0.45 + 0.35 * sinks)];
  return {
    corners, tongues,
    line: (a) => { const v = at(a), c = Math.cos(v) / slim, s = Math.sin(v) / long; return (1 / Math.hypot(c, s)) * (1 + 0.1 * fbm2D(1.7 * Math.cos(a), 1.7 * Math.sin(a), seed + 3, 1, 3)); },
    left: (a, h) => {
      const v = Math.abs(at(a)), ragged = 0.035 * fbm2D(h * Math.cos(a), h * Math.sin(a), seed + 23, 0.12, 2);
      // the far lip: next to nothing; from the tips on the tongue, which reaches the middle and a little over it by its own slope
      return Math.max(0, 0.05 * h + ragged) + h * Math.min(0.97, full) * smooth(1.05, 1.75, v);
    },
  };
}

/** Loose fibres along a torn side: tufts and bare places, most of them short. */
export function shag(side: Net, o: { perMm: number; mm: number; most: number; r: number }, seed: number, u: () => number): Fibre[] {
  const out: Fibre[] = [], { cols, rows, pos } = side;
  let owed = u();
  for (let i = 0; i < cols; i++) {
    const n = (i + 1) % cols, j = Math.min(rows - 1, 1 + Math.floor(u() * (rows - 1))), a = 3 * (j * cols + i), b = 3 * (j * cols + n), x = pos[a], y = pos[a + 1];
    const tx = pos[b] - x, ty = pos[b + 1] - y, len = Math.hypot(tx, ty, pos[b + 2] - pos[a + 2]);
    if (!(len > 1e-6)) continue;
    const tuft = Math.max(0.1, 1 + 1.9 * fbm2D(x, y, seed + 61, 0.7, 2));
    for (owed += len * o.perMm * tuft; owed >= 1; owed--) {
      const f = u(), l = Math.hypot(tx, ty) || 1, side2 = Math.sign(ty * -x + -tx * -y) || 1, spread = (u() + u() - 1) * 1.9;
      // into the opening, square to the edge or thereabouts
      const nx = (side2 * ty) / l, ny = (side2 * -tx) / l, c = Math.cos(spread), s = Math.sin(spread), long = Math.min(o.most, 0.025 - Math.log(1 - 0.999 * u()) * o.mm * (u() < 0.06 ? 2.6 : 1));
      out.push({ x: x + tx * f, y: y + ty * f, z: pos[a + 2] + (pos[b + 2] - pos[a + 2]) * f, dx: nx * c - ny * s, dy: nx * s + ny * c, long, r: o.r * (0.4 + 0.75 * u() ** 1.5), seed: Math.floor(u() * 4294967296) >>> 0 });
    }
  }
  return out;
}

/** The front edge of a punched hole is drawn down over so many mm, and so far. */
const DRAWN_MM = 0.075, DOWN_MM = 0.022;

function punched(q: Poke, paper: FormPaper, detail: FormDetail, limit?: Limit): HoleForm {
  const layer = q.o ?? 0, all = mulberry32(q.n), u = mulberry32((q.n ^ Math.imul(layer + 1, 0x9e3779b1)) >>> 0), c = 1 - q.s, t = paper.thickMm, r = q.d / 2, room = Math.max(1.35 * t + 0.05, paper.roomMm), film = !!paper.film;
  const aSide = all() * TAU, uFate = all(), uHang = all(), uDull = all(), seed = (q.n ^ (layer * 7919)) % 99991;
  // a dot that still hangs by a bit of paper; or one that was pulled off, which left a stub and a small tear
  const hangs = !film && c > 0.4 && uFate < 0.42 * c ** 1.6, pulled = !hangs && !film && c > 0.35 && uFate < 0.75 * c, dull = 0.25 + 0.75 * c * (0.4 + 0.6 * uDull);
  const stub = pulled ? { a: aSide, w: (0.35 + 0.5 * uHang) * Math.min(1, 1.6 / r + 0.3), by: Math.min(0.55, 0.12 * r + 0.1) * (0.5 + 0.5 * uHang) } : null;
  const cols = detail.cols, rows = Math.max(9, Math.round(0.6 * detail.rows)), reach = r + 0.75, SIDE = detail.rows > 16 ? 7 : 4;
  const front = net(cols, rows), back = net(cols, rows), side = net(cols, SIDE), frontDirt = new Float32Array(cols * rows), sideDirt = new Float32Array(cols * SIDE);
  // a die is never quite round, nor is the paper held quite still
  const oval = (0.004 + 0.012 * c) * r, aOval = u() * TAU, hung = Math.min(0.9, 0.9 / r + 0.16);
  const line = (a: number): number => {
    const x = r * Math.cos(a), y = r * Math.sin(a);
    let v = r + oval * Math.cos(2 * (a - aOval)) + 0.012 * dull * fbm2D(x, y, seed + 1, 0.8, 2) * 1.6 + 0.018 * (0.45 + dull) * fbm2D(x, y, seed + 2, 0.09, 2);
    if (stub) {
      const s = turnBetween(a, stub.a) / stub.w;
      if (Math.abs(s) < 1) v += stub.by * (1 - s * s) * (0.7 * Math.sin(2.6 * s + 0.6) + 1.1 * fbm2D(x, y, seed + 3, 0.75, 2) + 0.4 * fbm2D(x, y, seed + 8, 0.2, 2)) - 0.5 * stub.by * (1 - s * s) ** 2;
    }
    return v;
  };
  const gone = limit ? new Uint8Array(cols) : null;
  for (let i = 0; i < cols; i++) {
    const a = (i / cols) * TAU, far = Math.min(reach, limit?.(a) ?? reach), R = Math.min(line(a), far), cos = Math.cos(a), sin = Math.sin(a), x = R * cos, y = R * sin;
    const down = DOWN_MM * (0.7 + 1.2 * t) * (0.55 + 0.6 * dull) * (1 + 0.9 * fbm2D(x, y, seed + 4, 0.9, 2)), torn = stub ? Math.max(0, 1 - (turnBetween(a, stub.a) / stub.w) ** 2) : 0;
    if (gone && R >= far) gone[i] = 1;
    const bare = R >= far ? 0 : 0.35 * stub0(torn) * t + 0.12 * torn * Math.max(0, 0.5 + fbm2D(x, y, seed + 5, 0.3, 2)), burr = (0.012 + 0.05 * dull * t) * Math.max(0.1, 0.8 + 1.4 * fbm2D(x, y, seed + 6, 0.5, 2));
    for (let j = 0; j < rows; j++) {
      const v = 1 - j / (rows - 1), o = j * cols + i, d = (0.12 * v + 0.88 * v * v * v) * Math.max(0, far - R - bare), rho = R + bare + d, fade = 1 - smooth(0.4, 0.7, d);
      front.was[2 * o] = rho * cos; front.was[2 * o + 1] = rho * sin;
      front.pos[3 * o] = rho * cos; front.pos[3 * o + 1] = rho * sin; front.pos[3 * o + 2] = -down * (Math.exp(-d / (0.35 * DRAWN_MM)) + 0.35 * Math.exp(-d / (2.4 * DRAWN_MM))) * fade;
      const e = (0.12 * v + 0.88 * v * v * v) * (far - R), back2 = R + e;
      back.was[2 * o] = back2 * cos; back.was[2 * o + 1] = back2 * sin;
      back.pos[3 * o] = back2 * cos; back.pos[3 * o + 1] = back2 * sin; back.pos[3 * o + 2] = Math.max(-room + 0.012, -t - burr * Math.exp(-e / 0.05));
    }
    const f = 3 * ((rows - 1) * cols + i), top = front.pos[f + 2], low = back.pos[f + 2];
    for (let j = 0; j < SIDE; j++) {
      const v = j / (SIDE - 1), o = j * cols + i;
      // (sheared smooth above, broken off below: the lower part stands back and is rougher)
      const out2 = (1 - v) * bare + Math.sin(Math.PI * v) * ((0.03 + 0.05 * dull) * t * (v > 0.45 ? 1 : 0.35) + 0.012 * fbm2D(x + 3 * v, y, seed + 7, 0.13, 2)), rho = R + out2 * (torn ? 1 : 0.8);
      side.was[2 * o] = rho * cos; side.was[2 * o + 1] = rho * sin;
      side.pos[3 * o] = rho * cos; side.pos[3 * o + 1] = rho * sin; side.pos[3 * o + 2] = top + (low - top) * v;
    }
  }
  const fibres = film ? [] : shag(side, { perMm: (0.5 + 1.3 * dull) * paper.fuzz, mm: 0.045, most: 0.32, r: 0.007 }, seed, u);
  if (stub) for (const e of shag(side, { perMm: 16 * paper.fuzz, mm: 0.09, most: 0.55, r: 0.0085 }, seed + 5, u)) if (Math.abs(turnBetween(Math.atan2(e.y, e.x), stub.a)) < stub.w) fibres.push(e);
  // (where the dot hangs it was not cut: no fibre stands there)
  const held = hangs ? dotOf({ r, t, a: aSide, hung, fold: ((18 + 60 * uHang) * Math.PI) / 180, room, seed, cols: Math.round(0.4 * cols) }) : null;
  return { r, reach, front, back, side, rimAt: (a) => { const v = line(a); return [v, v]; }, frontDirt, sideDirt, dirtAt: null, dot: held, fibres: held ? fibres.filter((e) => Math.abs(turnBetween(Math.atan2(e.y, e.x), aSide)) > hung) : fibres, dent: () => 0, gone };
}
const stub0 = (v: number): number => Math.sqrt(v);

/** The punched dot, hanging by one side: a round of paper bent down about a line across it. */
function dotOf(o: { r: number; t: number; a: number; hung: number; fold: number; room: number; seed: number; cols: number }): HoleForm['dot'] {
  const { r, t, cols } = o, rows = 9, front = net(cols, rows), back = net(cols, rows), side = net(cols, 3), R = 0.985 * r, line = R * Math.cos(o.hung), over = Math.min(0.35 * r, 0.9 * o.room), cx = Math.cos(o.a), cy = Math.sin(o.a);
  const bend = (x: number, y: number, z: number, out: Float32Array, k: number): void => {
    // along: from the line inwards; beyond it the paper is still the sheet
    const s = line - (x * cx + y * cy), across = -x * cy + y * cx;
    let ins = Math.min(0, s), down = 0, th = 0;
    if (s > 0) for (let i = 0, n = 16; i < n; i++) { const at = ((i + 0.5) / n) * s; th = o.fold * smooth(0, over * 1.6, at); ins += (Math.cos(th) * s) / n; down += (Math.sin(th) * s) / n; }
    const along = line - ins, deep = within(down, o.room - 1.05 * t) + 0.02 * smooth(0, 0.4, s) - z;
    out[k] = along * cx - across * cy; out[k + 1] = along * cy + across * cx; out[k + 2] = -deep;
  };
  for (let i = 0; i < cols; i++) {
    const a = (i / cols) * TAU;
    for (let j = 0; j < rows; j++) {
      const rho = R * Math.max(0.002, 1 - (j / (rows - 1)) ** 1.0) * (1 + 0.006 * fbm2D(4 * Math.cos(a), 4 * Math.sin(a), o.seed + 71, 0.6, 2)), x = rho * Math.cos(a), y = rho * Math.sin(a), k = j * cols + i;
      for (const [n, z] of [[front, -0.02 * Math.exp(-(R - rho) / 0.05)], [back, -t]] as const) { n.was[2 * k] = x; n.was[2 * k + 1] = y; bend(x, y, z, n.pos, 3 * k); }
    }
    for (let j = 0; j < 3; j++) for (let e = 0; e < 3; e++) { const k = 3 * (j * cols + i); side.pos[k + e] = front.pos[3 * i + e] + (back.pos[3 * i + e] - front.pos[3 * i + e]) * (j / 2); if (e < 2) side.was[2 * (j * cols + i) + e] = front.was[2 * i + e]; }
  }
  return { front, back, side };
}
