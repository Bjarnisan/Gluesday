/**
 * Worn corners (CUT-211) of pieces made with the newer marks of handling (layer.handV 2 and 3): now and then a corner is crushed (blunt, a little turned
 * up, a short crease behind it) or bent up along a line. Put into the piece's own picture, so every view has the same corner of the same piece:
 * the outline in the distance field, the raised paper in the lift field (Standard lights and shadows it, the 3D views bend the paper), and the
 * light the two faces of a bend catch. 3D paper and Ray traced bend the paper themselves; photos take the picture without the painted light
 * (BuiltPiece.plain); 3D paper, whose light is soft, takes that with the corners' light on it (BuiltPiece.soft). Sizes from real cut paper: a child's card (two bent tips in some thirty corners, 9 and 15 mm to the fold, the turned face a
 * fifth darker) and old card photographs (corners rounded 0.7 to 3 mm).
 */
import { pointInRing, type Ring } from '../geometry/polygon';
import { along, cornersOf, relay, toLine } from '../three/scene3d/corners';
import { hashSeed, mulberry32 } from '../util/random';
import { finish } from '../util/steps';
import type { BuiltPiece } from './types';

type P = [number, number];

const MOST = 2;

/** One worn corner, mm from the piece's top left, y down. `in`: into the paper; a bend's fold line lies `long` from the tip, square to it. */
export interface Worn {
  kind: 'crush' | 'bent' | 'press';
  at: P;
  in: P;
  long: number;
  /** How high the tip stands, mm. */
  high: number;
}

export interface Wear {
  corners: Worn[];
  rings: Ring[];
  /** What was crushed off: the new line along it and the area that is gone. */
  cuts: { at: P; reach: number; line: P[]; gone: Ring }[];
}

/** Whether a corner is one that can be folded over: two edges that run on straight for as far as the fold takes, not too wide apart. */
function flapAt(at: (s: number) => P, s: number, tip: P, long: number): boolean {
  if (long < 4) return false;
  const dirs = [-1, 1].map((side) => [2, long].map((d): P => {
    const p = at(s + side * d), x = p[0] - tip[0], y = p[1] - tip[1], l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  }));
  const along = (a: P, b: P) => a[0] * b[0] + a[1] * b[1];
  return along(dirs[0][0], dirs[0][1]) > 0.95 && along(dirs[1][0], dirs[1][1]) > 0.95 && along(dirs[0][1], dirs[1][1]) > -0.25;
}

/**
 * How far along its two edges a pressed corner is blunt, mm: a knock drives the paper into itself. Nothing comes off, so only its very tip is rounded (a
 * quarter of this at the most), and what had no room there stands up in a low soft fold behind it.
 */
const PRESSED_MM = [0.9, 0.9] as const;
/** Which corners of one piece are worn, or null. `rings` in mm, `short`: the shorter side of the piece, mm. `pressed`: a knocked one is pressed blunt (layer.handV 3);
 *  before, its tip was gone, with a ragged edge in its place. */
export function wornCorners(rings: readonly Ring[], seed: number, chance: number, short: number, pressed = false): Wear | null {
  if (!(chance > 0) || short < 7) return null;
  const all = cornersOf(rings), each = chance * Math.min(1, 5 / Math.max(1, all.length));
  const hit = all.flatMap((c, i) => {
    const r = mulberry32(hashSeed(seed, 'worn', i));
    return r() < each ? [{ c, r, crush: r() < 0.5, order: r() }] : [];
  }).sort((a, b) => a.order - b.order).slice(0, MOST);
  if (!hit.length) return null;
  const corners: Worn[] = [], cuts: Wear['cuts'] = [], laid: { ring: number; s0: number; s1: number; line: P[] }[] = [];
  for (const { c, r, crush } of hit) {
    const at = along(rings[c.ring]), long = Math.min(4.8 + 5.2 * r(), 0.36 * short);
    if (pressed && (crush || !flapAt(at, c.s, c.at, long))) {
      const a = Math.min(PRESSED_MM[0] + PRESSED_MM[1] * r(), 0.11 * short), pa = at(c.s - a), pb = at(c.s + a), lean = 0.08 * (r() - 0.5);
      // (drawn far towards the tip from either side, a little more from one: round, but no compass made it)
      const k = [0.88 + lean, 0.88 - lean], one: P = [pa[0] + (c.at[0] - pa[0]) * k[0], pa[1] + (c.at[1] - pa[1]) * k[0]], two: P = [pb[0] + (c.at[0] - pb[0]) * k[1], pb[1] + (c.at[1] - pb[1]) * k[1]];
      const line = Array.from({ length: 11 }, (_, i): P => { const t = i / 10, u = 1 - t, q = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [0, 1].map((e) => q[0] * pa[e] + q[1] * one[e] + q[2] * two[e] + q[3] * pb[e]) as P; });
      const past = (p: P, d: number): P => [p[0] - c.in[0] * d, p[1] - c.in[1] * d];
      laid.push({ ring: c.ring, s0: c.s - a, s1: c.s + a, line });
      cuts.push({ at: c.at, reach: a, line, gone: [pa, past(pa, 0.4), past(c.at, 1), past(pb, 0.4), pb, ...line.slice(1, -1).reverse()] as Ring });
      const turn = (r() - 0.5) * 0.5, [ix, iy] = c.in;
      corners.push({ kind: 'press', at: c.at, in: [ix * Math.cos(turn) - iy * Math.sin(turn), ix * Math.sin(turn) + iy * Math.cos(turn)], long: Math.min(0.3 * short, 1.6 + 1.7 * a), high: 0.35 + 0.35 * r() });
    } else if (crush || !flapAt(at, c.s, c.at, long)) {
      const a = Math.min(1.1 + 1.6 * r(), 0.14 * short), pa = at(c.s - a), pb = at(c.s + a);
      // (blunted by knocks: short bits, each pushed in as far as it happened to be, neither a rounded corner nor one more clean cut)
      const line: P[] = [pa];
      for (let i = 1; i < 7; i++) {
        const t = (i + 0.6 * (r() - 0.5)) / 7, w = Math.min(1, 2 * t), v = Math.max(0, 2 * t - 1);
        // (on the chord, and on the old edges by way of the tip)
        const x = pa[0] + (pb[0] - pa[0]) * t, y = pa[1] + (pb[1] - pa[1]) * t;
        const ux = t < 0.5 ? pa[0] + (c.at[0] - pa[0]) * w : c.at[0] + (pb[0] - c.at[0]) * v, uy = t < 0.5 ? pa[1] + (c.at[1] - pa[1]) * w : c.at[1] + (pb[1] - c.at[1]) * v;
        const out = 0.25 + 0.4 * r();
        line.push([x + (ux - x) * out, y + (uy - y) * out]);
      }
      line.push(pb);
      laid.push({ ring: c.ring, s0: c.s - a, s1: c.s + a, line });
      // (well past the old edge, which wanders: a sliver of it stayed standing)
      const past = (p: P, d: number): P => [p[0] - c.in[0] * d, p[1] - c.in[1] * d];
      cuts.push({ at: c.at, reach: a, line, gone: [pa, past(pa, 0.8), past(c.at, 1.2), past(pb, 0.8), pb, ...line.slice(1, -1).reverse()] as Ring });
      corners.push({ kind: 'crush', at: c.at, in: c.in, long: 2.4 * a, high: 0.5 + 0.6 * r() });
    } else {
      // (the fold is never quite square to the corner)
      const turn = (r() - 0.5) * 0.4, [ix, iy] = c.in;
      corners.push({ kind: 'bent', at: c.at, in: [ix * Math.cos(turn) - iy * Math.sin(turn), ix * Math.sin(turn) + iy * Math.cos(turn)], long, high: Math.min(2.5, long * (0.2 + 0.11 * r())) });
    }
  }
  const out = rings.map((r) => r.slice() as Ring);
  relay(out, laid);
  return { corners, rings: out, cuts };
}

/** How high the paper of a worn corner stands at (x, y), mm. */
export function wornHeight(c: Worn, x: number, y: number): number {
  const dx = x - c.at[0], dy = y - c.at[1], t = 1 - (dx * c.in[0] + dy * c.in[1]) / c.long;
  // (a flat face out to the tip, a tight round at the fold)
  const round = c.kind === 'bent' ? 0.07 : c.kind === 'press' ? 0.4 : 0.3;
  if (t <= -round) return 0;
  const far = Math.max(0, Math.min(1, c.kind === 'bent' ? (Math.hypot(dx, dy) / c.long - 1.8) / 0.5 : (Math.hypot(dx, dy) / c.long - 0.8) / 0.8));
  // (a real face is not quite flat: steepest at the fold)
  const up = t >= round ? Math.min(t, 1.05) : (t + round) ** 2 / (4 * round);
  const high = c.high * up * (1.25 - 0.25 * up) * (1 - far * far * (3 - 2 * far));
  if (c.kind !== 'press') return high;
  // (highest at the fold that took up the paper, pressed down again at the tip itself)
  const tip = Math.max(0, Math.min(1, (t - 0.55) / 0.45));
  return high * (1 - 0.55 * tip * tip * (3 - 2 * tip));
}

/** Smooth random values 0..1 with a feature each unit. */
function noise(x: number, y: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const v = (a: number, b: number) => hashSeed(seed, a, b) / 4294967296;
  return (v(i, j) * (1 - sx) + v(i + 1, j) * sx) * (1 - sy) + (v(i, j + 1) * (1 - sx) + v(i + 1, j + 1) * sx) * sy;
}

/** How much the two faces of a bend differ: change of light per slope towards the lamp up to the left, in the views that paint it. */
const LIGHT = 0.4, ENCLOSED = 0.18;
/** Fields A = 1 is this high, mm (rasterize.ts, the renderers' LIFT_MM times their stiffness term). */
const unitMm = (stiffness: number): number => 3 * (0.7 + 0.3 * (1 - Math.max(0, Math.min(1, stiffness))));

export interface WornOpts {
  /** Build px per mm. */
  pxPerMm: number;
  chance: number;
  /** layer.handV 3. */
  pressed?: boolean;
}

/** The worn corners put on a layer's built pieces. */
export const cornerPieces = (pieces: readonly BuiltPiece[], o: WornOpts): BuiltPiece[] => finish(cornerSteps(pieces, o));

/** The same in steps (util/stepRunner.ts): the corner of a large photo takes a tenth of a second and more. */
export function* cornerSteps(pieces: readonly BuiltPiece[], o: WornOpts): Generator<void, BuiltPiece[]> {
  const out: BuiltPiece[] = [];
  for (const p of pieces) {
    out.push(withCorners(p, yield* wornSteps(p, o)));
    yield;
  }
  return out;
}

/** What worn corners change of a piece (`plain` is its picture without them: the piece's own). */
export type WornParts = Pick<BuiltPiece, 'fields' | 'albedo' | 'version'> & Required<Pick<BuiltPiece, 'worn' | 'soft'>> & Pick<BuiltPiece, 'rings' | 'shade'>;

export const withCorners = (p: BuiltPiece, parts: WornParts | null): BuiltPiece => (parts ? { ...p, plain: p.plain ?? p.albedo, ...parts } : p);

/** The corners of one piece, or null: none of them is worn. */
export const wornParts = (p: BuiltPiece, o: WornOpts): WornParts | null => finish(wornSteps(p, o));

/** A piece whose corners are being worn: its pictures and fields, w px wide, k px per mm. */
interface Sheet { k: number; w: number; pad: number; unit: number; F: Float32Array; worn: Float32Array; albedo: Uint8ClampedArray; soft: Uint8ClampedArray }

/** One row of what a knock took off. (The rows are functions of their own: the generator that calls them runs its own loops much slower.) */
function cutRow({ k, w, pad, F }: Sheet, cut: Wear['cuts'][number], y: number, x0: number, x1: number): void {
  const v = (y + 0.5) / k;
  for (let x = x0; x < x1; x++) {
    const u = (x + 0.5) / k, q = 4 * (y * w + x), gone = pointInRing(u, v, cut.gone);
    // (outside the paper already, and not in what is gone: nothing to measure)
    if (!gone && F[q] <= 0) continue;
    const to = toLine(cut.line, u, v) * k, d = gone ? -to : to;
    if (d < F[q]) F[q] = Math.max(-pad, d);
  }
}

/** One row of a corner that stands up: its height, and the light on it. */
function standRow({ k, w, unit, F, worn, albedo, soft }: Sheet, c: Worn, y: number, x0: number, x1: number): void {
  const step = 0.5 / k, v = (y + 0.5) / k, crush = c.kind !== 'bent', press = c.kind === 'press', { long } = c, [ax, ay] = c.at, [ix, iy] = c.in;
  // Where the paper surely lies level at a spot and `step` to every side of it, by wornHeight's own two limits (past the fold, and too far from
  // the tip), each taken a hair further out than it is, for the rounding. Elsewhere wornHeight is asked.
  const spare = step * 1.001 + 1e-6, past = (press ? 1.4 : crush ? 1.3 : 1.07) * long + spare * Math.hypot(ix, iy), out = ((crush ? 1.6 : 2.3) * long + spare) ** 2;
  for (let x = x0; x < x1; x++) {
    const u = (x + 0.5) / k, q = 4 * (y * w + x), dx = u - ax, dy = v - ay;
    const lies = dx * ix + dy * iy > past || dx * dx + dy * dy > out;
    const high = lies ? 0 : wornHeight(c, u, v);
    const up = Math.min(1, high / unit);
    if (up > F[q + 3]) F[q + 3] = up;
    if (high > worn[q + 1]) worn[q + 1] = high;
    if (crush) {
      // the short crease behind a crushed tip
      const a = dx * ix + dy * iy, b = dy * ix - dx * iy;
      const line = Math.max(0, 1 - Math.abs(a - 0.55 * long - 0.12 * b) / 0.3) * Math.max(0, 1 - Math.abs(b) / (0.6 * long));
      if (line > 0.01) F[q + 2] = Math.max(F[q + 2], (press ? 0.1 : 0.2) * line);
    } else if (lies) continue; // (level all round: the light on it is the same)
    // (no paper there: nothing to light)
    if (!albedo[q + 3] && F[q] < -1) continue;
    const sx = lies ? 0 : (wornHeight(c, u + step, v) - wornHeight(c, u - step, v)) / (2 * step), sy = lies ? 0 : (wornHeight(c, u, v + step) - wornHeight(c, u, v - step)) / (2 * step);
    // (a face that rises away from the lamp, towards lower right, is turned to it; a turned away one darkens more than the other brightens)
    const towards = (sx + sy) * Math.SQRT1_2;
    // (and any face that stands up sees less of the room, also one that lies along the lamp)
    let light = 1 + LIGHT * towards * (towards > 0 ? 0.6 : 1) - ENCLOSED * Math.hypot(sx, sy);
    // (the crushed tip itself is crinkled: small faces, some toward the lamp and some not)
    if (crush) {
      const near = 1 - Math.hypot(dx, dy) / (0.8 * long);
      if (near > 0) light *= 1 + (press ? 0.08 : 0.14) * Math.min(1, 2 * near) * (noise(u / (press ? 0.9 : 0.55), v / (press ? 0.9 : 0.55), Math.round(c.high * 1e4)) - 0.55);
    }
    if (Math.abs(light - 1) < 0.004) continue;
    light = Math.max(0.8, Math.min(1.08, light));
    for (let ch = 0; ch < 3; ch++) (albedo[q + ch] *= light), (soft[q + ch] *= light);
  }
}

function* wornSteps(p: BuiltPiece, o: WornOpts): Generator<void, WornParts | null> {
  const { look } = p, k = o.pxPerMm, w = p.width, h = p.height;
  // a torn edge has no such corner, a sticker is not handled paper, a pad holds the piece as a whole
  if (p.ink || look.cut.tool === 'torn' || look.glue.type === 'foam-pads' || look.paper.clearFilm || look.paper.vinyl !== undefined) return null;
  const rings = p.rings.filter((r) => r.length > 2).map((r) => r.map(([x, y]) => [(x - p.x) / k, (y - p.y) / k] as P) as Ring);
  const wear = wornCorners(rings, hashSeed(p.seed, p.key), o.chance, (Math.min(w, h) - 2 * p.pad) / k, o.pressed);
  if (!wear) return null;
  const F = new Float32Array(p.fields), worn = new Float32Array(F.length);
  yield;
  const albedo = new Uint8ClampedArray(p.albedo.data), soft = new Uint8ClampedArray(p.plain?.data ?? p.albedo.data);
  yield;
  const unit = unitMm(p.paper.stiffness);
  const box = (at: P, reach: number): [number, number, number, number] => [
    Math.max(0, Math.floor((at[0] - reach) * k)), Math.max(0, Math.floor((at[1] - reach) * k)),
    Math.min(w, Math.ceil((at[0] + reach) * k)), Math.min(h, Math.ceil((at[1] + reach) * k)),
  ];
  for (let y = 0; y < h; y++) {
    for (let i = y * w; i < (y + 1) * w; i++) worn[4 * i] = F[4 * i + 3];
    if (y % 64 === 63) yield;
  }
  const sheet: Sheet = { k, w, pad: p.pad, unit, F, worn, albedo, soft };
  for (const cut of wear.cuts) {
    const [x0, y0, x1, y1] = box(cut.at, 2.2 * cut.reach);
    for (let y = y0; y < y1; y++) {
      cutRow(sheet, cut, y, x0, x1);
      yield;
    }
  }
  for (const c of wear.corners) {
    const [x0, y0, x1, y1] = box(c.at, 2 * c.long);
    for (let y = y0; y < y1; y++) {
      standRow(sheet, c, y, x0, x1);
      yield;
    }
  }
  const out = wear.rings.map((r) => r.map(([x, y]) => [x * k + p.x, y * k + p.y] as [number, number]) as Ring);
  return {
    fields: F, worn, rings: wear.cuts.length ? out : p.rings,
    albedo: { width: w, height: h, data: albedo }, soft: { width: w, height: h, data: soft },
    version: `${p.version}:worn:${wear.corners.map((c) => `${c.kind[0]}${c.at[0].toFixed(1)},${c.at[1].toFixed(1)}`).join(';')}`,
  };
}
