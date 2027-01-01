/**
 * How paper gives way. Paper hardly stretches, so it cannot make a dome: it bends one way at a time and stays straight in the other. Up to a limit
 * it springs back; bent tighter, its fibres loosen and its layers part, and from there on it bends as if on a hinge: all that is still to be bent is
 * bent in that one line. So a sheet that has to go over something becomes flat faces with narrow ridges between them.
 *
 * As a sum to make small: the bending of the sheet, squared up to the limit and only in proportion beyond it (a plate that yields; proportion is what
 * gathers a bend into one line), taken along the two ways a spot of paper can bend (the eigenvalues of the second derivatives: one alone costs least).
 * It never dips below what it lies on, and is held where something holds it. Solved with a primal-dual method (Chambolle and Pock 2011), coarse
 * grid first. Pure number work, millimetres.
 */
import { fbmAt } from '../../geometry/noise';
import { GAP_MM, makeGrid, sampleGrid, smoothed, soften, type Grid } from '../../three/scene3d/heightfield';
import type { Beside } from '../../three/scene3d/photo';
import { settle } from './settle';
import { YIELD } from './yields';

export interface Plate {
  w: number;
  h: number;
  /** mm from one point to the next. */
  cell: number;
  /** Where the sheet starts, and in the end where it is. */
  z: Float32Array;
  /** It does not go below this; -1e9: nothing there. */
  low: Float32Array;
  /** Pulled to this height, so hard (per mm4 of the sheet's own stiffness). */
  to: Float32Array;
  hold: Float32Array;
  /** Pressed down so hard, where there is something to press it on. */
  press: number;
  /** Tightest bend that leaves no mark, 1/mm, at each point. */
  limit: Float32Array;
  /** How much further a step goes in height than in what pulls: about how many mm the sheet moves over the limit (it only settles sooner). */
  lean?: number;
}

const NONE = -5e8;
const LEAN = 3;
/**
 * A grid is halved while its long side has more points than this, and its short side more than that. It is the coarse grids that bring a sheet down as a
 * whole: narrow strips and small pieces went without them and stayed up in the air, level with the highest thing under them.
 */
const LONG = 8, SHORT = 3;
/** Where a small sheet runs out of points before it has had all its grids, it gets so many times the steps instead (they cost next to nothing there). */
const SMALL = 8;

/** One grid: `rounds` steps. `Y`: what the bends pull with (xx, yy, xy), kept between grids. */
function steps(p: Plate, Y: Float32Array, rounds: number): Generator<void, void> {
  const { w, h, cell, z, low, to, hold, press, limit } = p, n = w * h, c2 = 1 / (cell * cell), pressed = new Float64Array(n), held = new Float64Array(n), by = new Float64Array(n);
  // (the second derivatives and their transpose make nothing more than 32 / cell^4 times larger)
  const L = 5.8 * c2, lean = p.lean ?? LEAN, tau = lean / L, sig = 1 / (lean * L);
  for (let k = 0; k < n; k++) {
    pressed[k] = low[k] > NONE ? press : 0;
    held[k] = tau * hold[k] * to[k];
    by[k] = 1 + tau * hold[k];
  }
  return settle({ w, h, z, low, limit, Y, press: pressed, held, by, c2, tau, sig }, rounds);
}

/** Every second point. `most`: the highest near it (what one lies on must not get lost between the points), else the mean. */
function halved(a: Float32Array, w: number, h: number, W: number, H: number, most: boolean): Float32Array {
  const o = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let s = 0, n = 0, m = -1e9;
    for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const x = 2 * i + c, y = 2 * j + b;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const v = a[y * w + x], g = (2 - Math.abs(b)) * (2 - Math.abs(c));
      m = Math.max(m, v);
      s += g * v; n += g;
    }
    o[j * W + i] = most ? m : n ? s / n : 0;
  }
  return o;
}

const tap = (a: Float32Array, W: number, H: number, x: number, y: number, k = 1, c = 0): number => {
  const fx = Math.min(W - 1.001, Math.max(0, x)), fy = Math.min(H - 1.001, Math.max(0, y)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, o = k * (j * W + i) + c;
  return (a[o] * (1 - u) + a[o + k] * u) * (1 - v) + (a[o + k * W] * (1 - u) + a[o + k * W + k] * u) * v;
};

const ROUNDS = [160, 260, 420, 600] as const;
/** Lets the sheet come to rest. `rounds`: per grid, the finest first. */
export function* rest(p: Plate, rounds: readonly number[] = ROUNDS): Generator<void, void> {
  const run = function* (q: Plate, level: number): Generator<void, Float32Array> {
    const Y = new Float32Array(3 * q.w * q.h);
    const more = level + 1 < rounds.length, small = more && !(Math.max(q.w, q.h) > LONG && Math.min(q.w, q.h) > SHORT);
    if (more && !small) {
      const W = (q.w >> 1) + 1, H = (q.h >> 1) + 1, down = (a: Float32Array, most = false): Float32Array => halved(a, q.w, q.h, W, H, most);
      const held = down(q.hold), to = down(q.hold.map((v, k) => v * q.to[k])).map((v, k) => (held[k] > 0 ? v / held[k] : 0));
      const c: Plate = { ...q, w: W, h: H, cell: 2 * q.cell, z: down(q.z), low: down(q.low, true), to, hold: held, limit: down(q.limit) }, from = c.z.slice(), y = yield* run(c, level + 1);
      yield;
      // (only what changed comes up, so that what was fine stays fine)
      const by = c.z.map((v, k) => v - from[k]);
      for (let j = 0; j < q.h; j++) for (let i = 0; i < q.w; i++) {
        const k = j * q.w + i;
        q.z[k] = Math.max(q.low[k], q.z[k] + tap(by, W, H, i / 2, j / 2));
        for (let e = 0; e < 3; e++) Y[3 * k + e] = tap(y, W, H, i / 2, j / 2, 3, e);
      }
    }
    yield* steps(q, Y, small ? SMALL * rounds[level] : rounds[level]);
    return Y;
  };
  yield* run(p, 0);
}

/** rest(), by a worker where there is one to ask; the same numbers either way. */
function* settled(p: Plate, beside: Beside | undefined, rounds: readonly number[] = ROUNDS): Generator<void, void> {
  if (!beside) return yield* rest(p, rounds);
  const ask = beside.rest(p, rounds);
  while (!ask.done) { beside.waits = ask; yield; }
  if (ask.got) return p.z.set(ask.got);
  yield* rest(p, rounds);
  beside.keep(ask, p.z);
}

/**
 * A sheet laid over `low` and pressed on by a hand. It spans from one high spot to the next, comes down as far off as its stiffness says, and is then
 * held where the glue reached what is below: over a gap wider than the film of glue there is nothing to hold it.
 */
export function* laid(o: { w: number; h: number; cell: number; low: Float32Array; thicknessMm: number; limit: Float32Array; /** 0..1: is there glue. */ glue: (k: number) => number; filmMm: number; rubbed?: number; beside?: Beside }): Generator<void, Float32Array> {
  const { w, h, cell, low, limit } = o, n = w * h;
  let top = -1e9, base = 1e9;
  for (const v of low) if (v > NONE) { top = Math.max(top, v); base = Math.min(base, v); }
  if (top < NONE) return new Float32Array(n);
  if (top - base < 1e-4) return new Float32Array(n).fill(top);
  const hold = new Float32Array(n), to = new Float32Array(n), floor = low.map((v) => (v > NONE ? v : -1e9));
  const p: Plate = { w, h, cell, z: new Float32Array(n).fill(top), low: floor, to, hold, press: YIELD.press(o.thicknessMm) * (o.rubbed ?? 1), limit };
  // (nothing pulls on what is not paper: it only goes on where the paper does)
  yield* settled(p, o.beside);
  for (let k = 0; k < n; k++) if (floor[k] > NONE && p.z[k] - floor[k] < o.filmMm) { hold[k] = YIELD.grip * o.glue(k); to[k] = floor[k]; }
  p.press = 0;
  yield* settled(p, o.beside, [120, 200, 300]);
  return p.z;
}

/** Sheets are solved on this lattice, mm: a crease is a line of about its width. */
const STEP_MM = 0.4;
/** What a hand lays down is not as even as a sum: the sheet is weaker here and stronger there (clumps of fibre), by this share, over so many mm. */
const UNEVEN = 0.35, CLUMP_MM = 3.5;

/** The same place on a lattice of STEP_MM: the highest of what lies there, or its height just there. */
function coarse(g: Grid, most: boolean): Grid {
  const o = makeGrid(g.x0, g.y0, g.x0 + (g.w - 1) * g.cell, g.y0 + (g.h - 1) * g.cell, 0, STEP_MM), r = Math.max(1, Math.round((0.5 * STEP_MM) / g.cell));
  for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) {
    const X = o.x0 + i * STEP_MM, Y = o.y0 + j * STEP_MM;
    if (!most) { o.z[j * o.w + i] = sampleGrid(g, X, Y); continue; }
    const a = Math.round((X - g.x0) / g.cell), b = Math.round((Y - g.y0) / g.cell);
    let m = -1e9;
    for (let y = Math.max(0, b - r); y <= Math.min(g.h - 1, b + r); y++) for (let x = Math.max(0, a - r); x <= Math.min(g.w - 1, a + r); x++) m = Math.max(m, g.z[y * g.w + x]);
    o.z[j * o.w + i] = m;
  }
  return o;
}
const fine = (c: Grid, g: Grid): ((x: number, y: number) => number) => smoothed((x, y) => sampleGrid(c, x, y), g.x0, g.y0, g.x0 + (g.w - 1) * g.cell, g.y0 + (g.h - 1) * g.cell, STEP_MM);
const uneven = (c: Grid, l: number, seed: number): Float32Array => {
  const o = new Float32Array(c.w * c.h), clumps = fbmAt(seed, CLUMP_MM, 2);
  for (let j = 0; j < c.h; j++) for (let i = 0; i < c.w; i++) o[j * c.w + i] = l * (1 + UNEVEN * Math.max(-1.6, Math.min(1.6, 1.8 * clumps(c.x0 + i * c.cell, c.y0 + j * c.cell))));
  return o;
};

export interface Laid { thicknessMm: number; seed: number; /** 0..1: does glue hold it at this place of the world. */ held(X: number, Y: number): number; /** Pressed down so many times harder than a hand usually does (1). */ rubbed?: number; /** Workers to do the settling. */ beside?: Beside }

/** The underside of a piece that was laid on `support` and pressed on (the place of drape() in a final picture). */
export function* layOn(support: Grid, o: Laid): Generator<void, Grid> {
  const low = coarse(support, true), { w, h } = low;
  const z = yield* laid({ w, h, cell: STEP_MM, low: low.z, thicknessMm: o.thicknessMm, limit: uneven(low, YIELD.limit(o), o.seed), glue: (k) => o.held(low.x0 + (k % w) * STEP_MM, low.y0 + Math.floor(k / w) * STEP_MM), filmMm: 0.05, rubbed: o.rubbed, beside: o.beside });
  const at = fine({ ...low, z }, support), out = new Float32Array(support.z.length);
  for (let j = 0, k = 0; j < support.h; j++) for (let i = 0; i < support.w; i++, k++) out[k] = Math.max(at(support.x0 + i * support.cell, support.y0 + j * support.cell), support.z[k]) + GAP_MM;
  return { ...support, z: out };
}

/**
 * A sheet asked to take a shape it did not choose: swells, puckers, a wave. A round hill needs it to stretch as well as to bend, which paper hardly
 * does and which is not in the sum above. What stands for it: here EVERY bend is gathered, also those it would spring back from (GATHER: from this
 * bend on, 1/mm). What is left are flat faces, straight ridges and points where they meet. With a limit 30 times higher the hills stayed round.
 * KEEP: how closely it keeps to the shape, against the bending, where the shape bends by KEEP_AT (1/mm); more where it bends more, by the square root.
 * Tried on waves of 6, 15 and 34 mm: so 50 to 90 % of their height is left, in flat faces. One number for all left 5 % of the ripples wet glue makes.
 * Thin paper keeps closer, in more and smaller faces (by eye).
 */
const GATHER = 1e-4, KEEP = 1.5e-3, KEEP_AT = 0.0105, AROUND_MM = 8, QUICK = 300;
/** A bend that does not break the sheet is this wide, mm (measured on two folds in real sheets: 1 to 2). Lines closer together than that are one round bend. */
const TURN_MM = 1.6;
function keeps(want: Grid, thicknessMm: number): Float32Array {
  const { w, h, cell, z } = want, o = new Float32Array(w * h), by = KEEP * Math.sqrt(Math.min(4, 0.3 / Math.max(0.05, thicknessMm)));
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; o[k] = Math.abs(z[k - 1] + z[k + 1] + z[k - w] + z[k + w] - 4 * z[k]) / (cell * cell); }
  soften(o, want, AROUND_MM);
  for (let k = 0; k < o.length; k++) o[k] = by * Math.sqrt(Math.min(0.25, Math.max(5e-4, o[k])) / KEEP_AT);
  return o;
}

/** `b`: a sheet with all its swells and puckers on it, drawn as round hills: as paper would have them, flat faces and ridges. In place. */
export function* asPaper(b: Grid, support: Grid, o: Laid): Generator<void, void> {
  const want = coarse(b, false), low = coarse(support, true), n = want.z.length, z = want.z.slice(), hold = keeps(want, o.thicknessMm);
  // (beside its outline as closely: what drifts there takes the rim along)
  for (let k = 0; k < n; k++) if (low.z[k] <= NONE) low.z[k] = -1e9;
  yield* settled({ w: want.w, h: want.h, cell: STEP_MM, z, low: low.z, to: want.z, hold, press: 0, limit: uneven(want, GATHER, o.seed ^ 0x2b7), lean: QUICK }, o.beside, [240, 320, 400]);
  soften(z, want, TURN_MM);
  const by = fine({ ...want, z: z.map((v, k) => v - want.z[k]) }, b);
  for (let j = 0, k = 0; j < b.h; j++) for (let i = 0; i < b.w; i++, k++) b.z[k] = Math.max(b.z[k] + by(b.x0 + i * b.cell, b.y0 + j * b.cell), support.z[k]);
}

/** A loose sheet asked to take the shape `want` (heights, mm), as paper takes it. In place. */
export function* gathered(want: Grid, thicknessMm: number, seed: number): Generator<void, void> {
  const { w, h, cell } = want, n = w * h, hold = keeps(want, thicknessMm);
  yield;
  const limit = uneven(want, GATHER, seed);
  yield;
  yield* rest({ w, h, cell, z: want.z, low: new Float32Array(n).fill(-1e9), to: want.z.slice(), hold, press: 0, limit, lean: QUICK }, [240, 320, 400]);
}
