/**
 * The shape of one crease or pucker (model/pinches.ts), the same for every view. Pure; mm, x to the right, y down.
 *
 * A crease looks like this because the sheet was bent past what its fibres stand: two faces that now meet at an angle, a narrow round ridge
 * between them, and along the ridge the top fibres broken in short stretches. The faces come back to flat some 10-20 mm away, one sooner than the
 * other. A pucker is paper that was pulled or poked at one spot: a low bump with a few short folds running out of it.
 *
 * A perfect hand knocks it exactly where it was drawn: straight, one ridge. A clumsy one bends it as it goes, and a very clumsy one leaves a
 * second short fold beside it.
 */
import type { Pinch } from '../model/pinches';
import { fbm2D } from '../geometry/noise';
import { hashSeed, mulberry32 } from '../util/random';

export interface PinchShape {
  /** How far the paper stands up there, mm; below the sheet where a crease of its back is seen (Pinch.seen). */
  z(x: number, y: number): number;
  /** Broken fibres on the ridge, 0..1. */
  line(x: number, y: number): number;
  /** Close enough to the ridge to need fine detail. */
  near(x: number, y: number): boolean;
  /** Where it turns at the card's own fold (Pinch.seen cut): `z` of the side that the spot is on, carried on past the fold. What the light is worked out by: the turn itself is a sharp one. */
  beside?(x: number, y: number): (x: number, y: number) => number;
  /** How far below the sheet it goes at most, mm. */
  deep: number;
  /** Everything it touches: x0, y0, x1, y1. */
  box: [number, number, number, number];
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** The slope of a face beside the ridge, mm per mm. */
export const creaseSlope = (much: number): number => 0.06 + 0.32 * clamp01(much);
/** How far from the ridge a face has come back to flat, mm. */
export const creaseReach = (much: number): number => 8 + 6 * clamp01(much);
/** Half the width of the round of the ridge, mm. */
const ROUND_MM = 0.25;
/**
 * A crease through a shut card, on the leaf that the hand did not press: its ridge is rounder, and fewer of its fibres broke. `high`: how high it stands
 * against the one it comes from: in the hollow of the other leaf it is pressed a little less deep.
 */
export const SOFT = { roundMm: 0.5, fibres: 0.8, held: 0.07, high: 0.88 } as const;
/** In a valley the fibres are pressed together, not broken: so much of the line is seen there. */
const DIP_LINE = 0.3;

interface Fold {
  ax: number; ay: number; ux: number; uy: number; len: number;
  /** It goes on so far past its two ends, mm. */
  on: readonly [number, number];
  /** Where it runs beside the straight line from end to end, mm. */
  off(u: number): number;
  slope: number;
  /** Reach of the two faces. */
  left: number; right: number;
  seed: number;
  much: number;
  mess: number;
  /** A second, lesser one. */
  faint: number;
  /** Of the round of its ridge, mm; how much of its broken fibres is seen; how many more of them held than in the leaf that was pressed. */
  round: number; fibres: number; held: number;
  /** -1: seen from the back, left for right. */
  way: number;
}

function folds(p: Pinch, ax: number, ay: number, bx: number, by: number): Fold[] {
  const len = Math.hypot(bx - ax, by - ay);
  if (!(len > 0.5)) return [];
  const mess = 1 - clamp01(p.skill), seed = hashSeed(p.n, 'crease'), r = mulberry32(seed);
  const amp = mess ** 1.3 * Math.min(2.6, 0.4 + 0.02 * len), fine = 0.3 * mess ** 1.5;
  const phase = 40 * r();
  // (seen from the back of the sheet all of it is the other way round: what was left of it is right)
  const way = p.seen?.flip ? -1 : 1, soft = p.seen?.soft;
  const main: Fold = {
    ax, ay, ux: (bx - ax) / len, uy: (by - ay) / len, len, on: p.seen?.on ?? [0, 0],
    off: mess > 0 ? (u) => way * (amp * 3.5 * fbm2D(u / 26 + phase, 0.5, seed, 1, 1) + fine * 2 * fbm2D(u / 5 + phase, 7.5, seed ^ 5, 1, 1)) : () => 0,
    slope: creaseSlope(p.much) * (soft ? SOFT.high : 1),
    // (no sheet gives the same to both sides)
    left: creaseReach(p.much) * (0.8 + 0.15 * r()), right: creaseReach(p.much) * (1.1 + 0.25 * r()),
    seed, much: clamp01(p.much), mess, faint: 1, round: soft ? SOFT.roundMm : ROUND_MM, fibres: (soft ? SOFT.fibres : 1) * (p.seen?.dip ? DIP_LINE : 1), held: soft ? SOFT.held : 0, way,
  };
  if (way < 0) [main.left, main.right] = [main.right, main.left];
  if (mess < 0.7) return [main];
  // (a very clumsy hand: a second short fold that leaves the first at a slant)
  const t = 0.25 + 0.4 * r(), turn = way * (r() < 0.5 ? -1 : 1) * (0.3 + 0.35 * r()), l2 = len * (0.2 + 0.2 * r());
  const sx = ax + main.ux * len * t, sy = ay + main.uy * len * t, c = Math.cos(turn), s = Math.sin(turn);
  return [main, { ...main, ax: sx, ay: sy, ux: main.ux * c - main.uy * s, uy: main.ux * s + main.uy * c, len: l2, on: [0, 0], off: (u) => way * amp * fbm2D(u / 9, 3.5, seed ^ 9, 1, 1), slope: 0.55 * main.slope, left: 0.6 * main.left, right: 0.6 * main.right, seed: seed ^ 0x77, faint: 0.7 }];
}

/** Where a spot lies against a fold: along it, and how far to the side of its ridge. */
const place = (f: Fold, x: number, y: number): [number, number] => {
  const dx = x - f.ax, dy = y - f.ay, u = dx * f.ux + dy * f.uy;
  return [u, dy * f.ux - dx * f.uy - f.off(u)];
};

/** How high its ridge is, mm. */
const highOf = (f: Fold): number => (f.slope * 0.5 * (f.left + f.right)) / 2;

function foldZ(f: Fold, x: number, y: number): number {
  const [u, v] = place(f, x, y);
  // (the bend goes on a little past the drawn ends, and dies there)
  const from = u + f.on[0], left = f.len + f.on[1] - u;
  if (from < -7 || left < -7) return 0;
  const reach = v < 0 ? f.left : f.right, d = Math.sqrt(v * v + f.round * f.round) - f.round;
  if (d >= reach) return 0;
  const high = highOf(f);
  const taper = smooth(-7, Math.min(9, 0.45 * f.len), Math.min(from, left));
  return high * taper * (1 - d / reach) ** 2;
}

function foldLine(f: Fold, x: number, y: number): number {
  const [u, v] = place(f, x, y);
  const from = u + f.on[0], left = f.len + f.on[1] - u;
  if (from < 0 || left < 0 || v < -1.2 || v > 1.2) return 0;
  // where the fibres gave way: stretches of a few mm, fewer of them after a light knock; its width comes and goes
  const open = smooth(-0.12, 0.12, fbm2D(u / 3.4, 1.5, f.seed ^ 0x2b, 1, 2) + 0.24 * f.much - 0.1 - f.held);
  if (!open) return 0;
  const half = (0.09 + 0.14 * f.much) * (0.6 + 0.9 * clamp01(0.5 + 1.5 * fbm2D(u / 1.3, 4.5, f.seed ^ 0x3d, 1, 1))) * f.faint;
  const wander = f.way * (0.025 + 0.12 * f.mess) * 2 * fbm2D(u / 2.2, 9.5, f.seed ^ 0x4f, 1, 1);
  // (a fibre more or less: the edge of the line is ragged)
  const tooth = 0.07 * fbm2D(x / 0.35, y / 0.35, f.seed ^ 0x61, 1, 1);
  const ends = smooth(0, Math.min(7, 0.3 * f.len), Math.min(from, left));
  const deep = 0.45 + 0.55 * clamp01(0.5 + 1.6 * fbm2D(u / 2.1, 6.5, f.seed ^ 0x67, 1, 1));
  return clamp01((half + tooth - Math.abs(v - wander)) / 0.16 + 0.5) * open * deep * ends * f.fibres;
}

function creaseShape(p: Pinch, ax: number, ay: number, bx: number, by: number): PinchShape | null {
  const all = folds(p, ax, ay, bx, by);
  if (!all.length) return null;
  const far = Math.max(...all.map((f) => Math.max(f.left, f.right))) + 8;
  // (the second fold of a clumsy hand runs off to the side: cut off there, the sheet had a step in it, and a crack)
  const xs = all.flatMap((f) => [f.ax - f.ux * f.on[0], f.ax + f.ux * (f.len + f.on[1])]), ys = all.flatMap((f) => [f.ay - f.uy * f.on[0], f.ay + f.uy * (f.len + f.on[1])]);
  const up = (x: number, y: number): number => all.reduce((z, f) => Math.max(z, foldZ(f, x, y)), 0), dip = !!p.seen?.dip;
  return {
    z: dip ? (x, y) => -up(x, y) : up,
    deep: dip ? Math.max(...all.map(highOf)) : 0,
    line: (x, y) => all.reduce((n, f) => Math.max(n, foldLine(f, x, y) * f.faint), 0),
    near: (x, y) => all.some((f) => { const [u, v] = place(f, x, y); return u > -5 - f.on[0] && u < f.len + f.on[1] + 5 && Math.abs(v) < 1.6; }),
    box: [Math.min(...xs) - far, Math.min(...ys) - far, Math.max(...xs) + far, Math.max(...ys) + far],
  };
}

/** Lying flat the card's own fold stays straight: a crease that turns there comes down to it over so many mm. */
const TURN_MM = 6, NOTHING = (): number => 0;
/** The part of it on one side of the line a-b, mm. */
function oneSide(s: PinchShape, [ax, ay]: readonly [number, number], [bx, by]: readonly [number, number]): PinchShape {
  const len = Math.hypot(bx - ax, by - ay), side = (x: number, y: number): number => ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / len;
  return {
    ...s,
    z: (x, y) => { const d = side(x, y); return d > 0 ? s.z(x, y) * smooth(0, TURN_MM, d) : 0; },
    beside: (x, y) => (side(x, y) > 0 ? s.z : NOTHING),
    line: (x, y) => (side(x, y) > 0 ? s.line(x, y) : 0),
    near: (x, y) => side(x, y) > -1 && s.near(x, y),
  };
}

function puckerShape(p: Pinch, cx: number, cy: number): PinchShape {
  const much = clamp01(p.much), mess = 1 - clamp01(p.skill), seed = hashSeed(p.n, 'pucker'), r = mulberry32(seed);
  // the swelling round it, and the ridge the paper was pinched up into
  const R = 3.5 + 2.5 * much, high = 0.15 + 0.5 * much;
  const half = 3 + 3 * much, slope = 1.15 * creaseSlope(much), reach = 3 + 2 * much;
  // (it runs from lower left to upper right or near that, so that one face is turned to the window and one away)
  const a = -0.785 + 1.2 * (r() - 0.5), c = Math.cos(a), s = Math.sin(a), bend = (r() - 0.5) * (0.12 + 0.3 * mess);
  const at = (x: number, y: number): [number, number] => {
    const t = (x - cx) * c + (y - cy) * s;
    return [t, (y - cy) * c - (x - cx) * s - (bend * t * t) / half - 0.6 * mess * fbm2D(t / 2.4, 0.5, seed ^ 0x19, 1, 1)];
  };
  const far = 3 * R;
  return {
    deep: 0,
    z(x, y) {
      const dx = x - cx, dy = y - cy;
      if (Math.abs(dx) > far || Math.abs(dy) > far) return 0;
      const lump = 1 + 0.35 * mess * fbm2D(x / 2.6, y / 2.6, seed ^ 0x33, 1, 2);
      const dome = high * Math.exp(-1.3 * ((dx * dx + dy * dy) / (R * R)) * lump * lump);
      const [t, v] = at(x, y), d = Math.sqrt(v * v + ROUND_MM * ROUND_MM) - ROUND_MM;
      const ridge = d < reach ? ((slope * reach) / 2) * Math.exp(-((t / half) ** 4)) * (1 - d / reach) ** 2 : 0;
      return dome + ridge;
    },
    line(x, y) {
      const [t, v] = at(x, y);
      if (Math.abs(t) > 0.8 * half || Math.abs(v) > 0.6) return 0;
      const open = smooth(-0.1, 0.15, fbm2D(t / 1.7, 3.5, seed ^ 0x55, 1, 2) + 0.2 * much - 0.14);
      return 0.6 * open * clamp01((0.06 + 0.09 * much - Math.abs(v)) / 0.14 + 0.5) * (1 - (t / (0.8 * half)) ** 2);
    },
    near: (x, y) => Math.hypot(x - cx, y - cy) < 2 * R,
    box: [cx - far, cy - far, cx + far, cy + far],
  };
}

/** All of a sheet's, in the frame `to` gives: it takes the sheet's own coordinates (model/pinches.ts) to mm with y down. Null: none. */
/** The ridges of creases made by hand, for a coat that splits over them (coatCracks.ts): points a `step` apart, mm, and how hard the sheet was bent there, 0..1. */
export function pinchRidges(list: readonly Pinch[] | undefined, to: (x: number, y: number) => readonly [number, number], step: number): { x: number[]; y: number[]; hard: number[] }[] {
  const out: { x: number[]; y: number[]; hard: number[] }[] = [];
  for (const p of list ?? []) {
    if (p.kind === 'pucker') continue;
    const [ax, ay] = to(p.x, p.y), [bx, by] = to(p.x2!, p.y2!);
    for (const f of folds(p, ax, ay, bx, by)) {
      const from = -f.on[0], long = f.len + f.on[1] - from, line = { x: [] as number[], y: [] as number[], hard: [] as number[] };
      for (let s = 0; s <= long; s += step) {
        const u = from + s, v = f.off(u);
        line.x.push(f.ax + f.ux * u - f.uy * v); line.y.push(f.ay + f.uy * u + f.ux * v);
        // (pressed together, in a valley, a coat holds better than stretched)
        line.hard.push((0.3 + 0.6 * f.much) * f.faint * (f.fibres < 0.5 ? 0.45 : 1) * smooth(0, Math.min(4, 0.3 * long), Math.min(s, long - s)));
      }
      out.push(line);
    }
  }
  return out;
}

export function pinchShape(list: readonly Pinch[] | undefined, to: (x: number, y: number) => readonly [number, number]): PinchShape | null {
  const all: PinchShape[] = [];
  for (const p of list ?? []) {
    const [ax, ay] = to(p.x, p.y);
    if (p.kind === 'pucker') all.push(puckerShape(p, ax, ay));
    else {
      const [bx, by] = to(p.x2!, p.y2!), one = creaseShape(p, ax, ay, bx, by);
      if (one) all.push(p.seen?.cut ? oneSide(one, to(p.seen.cut[0], p.seen.cut[1]), to(p.seen.cut[2], p.seen.cut[3])) : one);
    }
  }
  if (!all.length) return null;
  const inside = (s: PinchShape, x: number, y: number): boolean => x >= s.box[0] && x <= s.box[2] && y >= s.box[1] && y <= s.box[3];
  const deep = Math.max(...all.map((s) => s.deep));
  const most = (f: (s: PinchShape) => (x: number, y: number) => number) => (x: number, y: number): number => all.reduce((n, s) => (inside(s, x, y) ? Math.max(n, f(s)(x, y)) : n), 0);
  // (the highest ridge there and the deepest valley, together)
  const height = (z: (s: PinchShape) => (x: number, y: number) => number): ((x: number, y: number) => number) =>
    deep ? (x, y) => { let up = 0, down = 0; for (const s of all) if (inside(s, x, y)) { const h = z(s)(x, y); if (h > up) up = h; else if (h < down) down = h; } return up + down; } : most(z);
  return {
    z: height((s) => s.z),
    ...(all.some((s) => s.beside) ? { beside: (x: number, y: number) => { const of = new Map(all.map((s) => [s, s.beside?.(x, y) ?? s.z])); return height((s) => of.get(s)!); } } : {}),
    deep,
    line: most((s) => s.line),
    near: (x, y) => all.some((s) => inside(s, x, y) && s.near(x, y)),
    box: all.reduce<[number, number, number, number]>((b, s) => [Math.min(b[0], s.box[0]), Math.min(b[1], s.box[1]), Math.max(b[2], s.box[2]), Math.max(b[3], s.box[3])], [Infinity, Infinity, -Infinity, -Infinity]),
  };
}

/**
 * Broken fibres on a paper of this colour (sRGB 0..255): paler than the paper, of its own hue, on colour and print. On near white there is
 * nothing paler to show, and what one sees is the grain of the break, a trace darker. Never a white line.
 */
export function fibreColour(r: number, g: number, b: number): [number, number, number] {
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const white = smooth(190, 232, lum), up = (v: number): number => v + (232 - v) * 0.3 + 6;
  const mix = (v: number): number => Math.min(255, up(v) * (1 - white) + v * 0.93 * white);
  return [mix(r), mix(g), mix(b)];
}
