/**
 * Paper that was pressed down close beside a cord or a strand of wool (CraftLayer.underV 3). Before (underV 2, pressOver.ts) it came down in a wide, soft slope on both sides all along, and looked
 * "like a blanket laying over the thread". A hand that glues a sheet down runs a finger or a nail along the strand: the paper goes over its top as round as the strand is, falls steeply and meets the
 * card with a fairly sharp turn close beside it. Here and there the finger did not go: there it stands open, on one side more than on the other. How much of its length that is, is the hand: a sure one presses
 * it close all along, a small child leaves half of it. And where paper that cannot stretch had to go down steeply, fine creases run out from the foot. Pure; millimetres, y up.
 */
import { blur, drapeSteps, GAP_MM, NONE, type Grid } from '../three/scene3d/heightfield';
import { mulberry32 } from '../util/random';
import { mix, soft, STEP_MM, type Hand, type Knot, type Press } from './pressOver';

/** Felt and the like: soft, but thick. */
const THICK_MM = 0.6;
const thickness = (h: Hand): number => Math.min(1, h.thick / THICK_MM);
/** How far beside the strand paper meets the card where it was pressed, in halves of the strand's width: tissue lies against it, card stock needs room to turn; thick felt some. */
const nearOf = (h: Hand): number => (0.35 + 0.85 * h.stiff ** 1.3 + 0.45 * Math.max(0, h.thick - 0.3)) * h.half;
/** How much of its length a hand leaves open, and how long such a stretch and a pressed one are, mm. */
const openShare = (skill: number): number => 0.02 + 0.5 * Math.min(1, Math.max(0, 1 - skill)) ** 1.25;
const OPEN_MM = [6, 15] as const;

/** What happens along `long` mm of a strand under the sheet (pressOver.ts knots). */
export function closeKnots(long: number, h: Hand, cut: readonly [boolean, boolean]): { all: Knot[]; thumbs: { from: number; to: number; side: number }[] } {
  const rnd = mulberry32(h.seed ^ 0x2c97), poor = Math.min(1, Math.max(0, 1 - h.skill)), near = nearOf(h), share = openShare(h.skill), wide = mix(3.5, 9, Math.min(1, Math.max(h.stiff, 0.6 * thickness(h)))) * (0.55 + 0.45 * poor), all: Knot[] = [];
  const close = (s: number): Knot => ({ s, reach: [0, 1].map(() => h.half + near * (1 + (0.25 + 0.5 * poor) * (rnd() - 0.4))) as [number, number], loose: [0, 0], much: 1 + 0.15 * poor * (rnd() - 0.5) });
  const open = (s: number, how: number): Knot => { const side = rnd() < 0.5 ? 0 : 1, one = how * (0.6 + 0.4 * rnd()), other = how * 0.55 * rnd(); return { s, reach: [0, 1].map((e) => h.half + near + wide * (e === side ? one : other)) as [number, number], loose: [0, 1].map((e) => 0.9 * (e === side ? one : other)) as [number, number], much: 1 - 0.7 * how }; };
  // (at the sheet's edge it opens a little, as the strand comes out there at its full height; over a cut end inside hardly)
  const end = (s: number, at: 0 | 1): Knot => open(s, cut[at] ? 0.15 : Math.min(1, 0.25 + 0.9 * poor * rnd() + 0.2 * rnd()));
  all.push(end(0, 0));
  const from = Math.min(4 + 3 * rnd(), 0.3 * long), to = long - Math.min(4 + 3 * rnd(), 0.3 * long);
  for (let s = from, first = true; s < to; first = false) {
    const gap = mix(OPEN_MM[0], OPEN_MM[1], rnd()) * (0.7 + 0.5 * poor), run = (gap * (1 - share)) / share, on = Math.min(to - s, run * (first ? rnd() : 0.6 + 0.8 * rnd()));
    for (let q = 0; q <= on; q += 5 + 4 * rnd()) all.push(close(s + q));
    if (on > 2) all.push(close(s + on));
    s += on + 1.5;
    // (as long as there is room for; it opens over some mm and stays so)
    const wide = Math.min(gap, to - s);
    if (wide > 4) { const o = open(s + 0.3 * wide, 0.55 + 0.45 * rnd()), ease = 0.75 + 0.5 * rnd(); all.push(o, { ...o, s: s + 0.7 * wide, reach: [h.half + near + (o.reach[0] - h.half - near) * ease, h.half + near + (o.reach[1] - h.half - near) * ease] }); }
    s += wide + 1.5;
  }
  all.push(end(long, 1));
  all.sort((a, b) => a.s - b.s);
  // (a nail that ran along stiff paper: a straight face with a sharp foot)
  const thumbs: { from: number; to: number; side: number }[] = [];
  if (h.stiff > 0.4) for (let s = 6 + 10 * rnd(); s < long - 8; s += 18 + 22 * rnd()) if (rnd() < 0.6) { const on = 4 + 5 * rnd(); thumbs.push({ from: s - on, to: s + on, side: rnd() < 0.5 ? 0 : 1 }); }
  return { all, thumbs };
}

export const closeLook = (h: Hand): { straight: number; thin: number } => ({ straight: Math.min(0.7, 0.75 * h.stiff + 0.1 * thickness(h)), thin: 0.45 * Math.max(0, 1 - h.stiff / 0.35) * Math.max(0, 1 - h.thick / 0.25) });
/** Nothing falls in less than this, mm: thin paper pressed with a nail still makes a small round at its foot. */
const FALLS_MM = 0.65;
/** How high the sheet stands at `x` of the way from the top of the strand to its foot, 1..0: round over it and steep at the foot, or a straight face; loose, a bow that runs out. `long`: from there to the foot, mm. */
export const closeShape = (x: number, straight: number, loose: number, long: number): number => {
  const t = Math.min(1, Math.max(0, x)), q = 1 - t, tight = mix(Math.min(Math.sqrt(1 - t * t), (q * Math.max(long, FALLS_MM)) / FALLS_MM), 1 - t ** 1.15, straight);
  return mix(tight, q * (2 - q) * (0.72 + 0.28 * q), Math.min(1, 1.1 * loose));
};

/** Fine creases run out from the foot every so many mm, where it was pressed: so long, and so high in the stiffest paper, mm. Felt and tissue have none: one is soft, the other gives everywhere. */
const FAN_EVERY = [9, 24] as const, FAN_LONG = [2.5, 8] as const, FAN_MM = 0.2, FAN_HALF_MM = 0.55;
export function fansOf(p: Press, h: Hand): Float32Array {
  const out: number[] = [], rnd = mulberry32(h.seed ^ 0x4d13), n = p.much.length, much = FAN_MM * Math.min(1, Math.max(0, (h.stiff - 0.2) / 0.3)) * (1 - thickness(h) ** 4);
  if (much > 0.01) for (const side of [0, 1]) for (let s = mix(3, FAN_EVERY[1], rnd()); s < (n - 4) * STEP_MM; s += mix(FAN_EVERY[0], FAN_EVERY[1], rnd())) {
    const k = Math.min(n - 3, Math.max(2, Math.round(s / STEP_MM)));
    if (p.loose[side][k] > 0.25) continue;
    const dx = p.line[2 * k + 4] - p.line[2 * k - 4], dy = p.line[2 * k + 5] - p.line[2 * k - 3], l = Math.hypot(dx, dy) || 1, way = side ? -1 : 1, a = (rnd() - 0.5) * 1.5, nx = (-dy / l) * way, ny = (dx / l) * way;
    // (out from the strand, askew; most are short)
    const ux = nx * Math.cos(a) - ny * Math.sin(a), uy = nx * Math.sin(a) + ny * Math.cos(a), from = p.reach[side][k] - 0.4, long = mix(FAN_LONG[0], FAN_LONG[1], rnd() ** 1.7);
    out.push(p.line[2 * k] + nx * from, p.line[2 * k + 1] + ny * from, p.line[2 * k] + nx * from + ux * long, p.line[2 * k + 1] + ny * from + uy * long, much * (0.45 + 0.55 * rnd()));
  }
  return new Float32Array(out);
}
/** Adds them to what creases add to a sheet on this lattice. */
export function fanned({ x0, y0, w, h, cell, z }: Grid, fans: Float32Array, on: Float32Array): void {
  for (let n = 0; n < fans.length; n += 5) {
    const [ax, ay, bx, by, high] = fans.subarray(n, n + 5), dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9;
    for (let j = Math.max(0, Math.floor((Math.min(ay, by) - 1 - y0) / cell)); j < h && y0 + j * cell <= Math.max(ay, by) + 1; j++) for (let i = Math.max(0, Math.floor((Math.min(ax, bx) - 1 - x0) / cell)); i < w && x0 + i * cell <= Math.max(ax, bx) + 1; i++) {
      const k = j * w + i, X = x0 + i * cell - ax, Y = y0 + j * cell - ay, t = Math.min(1, Math.max(0, (X * dx + Y * dy) / l2)), d = Math.hypot(X - t * dx, Y - t * dy), up = high * (1 - d / FAN_HALF_MM) * (1 - t) ** 0.7 * soft(Math.min(1, 6 * t + 0.3));
      if (z[k] > -5e8 && up > on[k]) on[k] = up;
    }
  }
}

/** (where it lies open it goes down gently, and the sheet's own mesh will do) */
const h0 = (p: Press): number => p.top / 0.55 + 2.2;
/** Where the mesh of the sheet has to be finer, mm of the card: along the strand to its foot, and along those creases. Null: nowhere. */
export function nearClose(presses: readonly Press[] | undefined): ((X: number, Y: number) => boolean) | null {
  const all = presses?.filter((p) => p.close) ?? [];
  if (!all.length) return null;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const spot = (f: (x: number, y: number, r: number) => void): void => {
    for (const p of all) {
      for (let k = 0; k < p.much.length; k++) f(p.line[2 * k], p.line[2 * k + 1], Math.min(h0(p), Math.max(p.reach[0][k], p.reach[1][k])) + 0.5);
      const g = p.close!.fans;
      for (let n = 0; n < g.length; n += 5) for (let t = 0; t <= 1; t += 0.1) f(mix(g[n], g[n + 2], t), mix(g[n + 1], g[n + 3], t), 0.7);
    }
  };
  spot((x, y, r) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); });
  const C = 0.5, w = Math.ceil((x1 - x0) / C) + 1, h = Math.ceil((y1 - y0) / C) + 1, on = new Uint8Array(w * h);
  spot((x, y, r) => { for (let j = Math.max(0, Math.floor((y - r - y0) / C)); j < h && y0 + j * C <= y + r; j++) for (let i = Math.max(0, Math.floor((x - r - x0) / C)); i < w && x0 + i * C <= x + r; i++) if ((x0 + i * C - x) ** 2 + (y0 + j * C - y) ** 2 <= r * r) on[j * w + i] = 1; });
  return (X, Y) => { const i = Math.round((X - x0) / C), j = Math.round((Y - y0) / C); return i >= 0 && j >= 0 && i < w && j < h && on[j * w + i] === 1; };
}
/** ... so fine, mm, in 3D paper and in a photo. */
export const CLOSE_MM = { live: 0.7, photo: 0.4 } as const;

/**
 * Lays a sheet that was pressed close: `on` is what it lies on with the tents in it (pressOver.ts tentsOn), which it follows as they are; beside the strand it lies as a glued sheet does, bent no
 * tighter than `radius`. (Laid as every other sheet it was widened by half a mesh and rounded on top: the ridge was never less than twice as wide as the strand.) `floor`: the bare card in the
 * same heights, `lies`: all that lies there, without the tents. `clear`: that, as broad as the strand is pressed: its plies are spread in the picture (underPaper.ts `wide`), the heights it is laid by are not. `near`: 1 on and beside the strand, going out from its foot: there its shape is this and nothing else bends it.
 */
export function* layClose(on: Grid, floor: (k: number) => number, lies: (k: number) => number, presses: readonly Press[], radius: number, reachMm: number): Generator<void, { b: Grid; near: Float32Array; clear: Float32Array }> {
  const { x0, y0, w, h, cell, z } = on, near = new Float32Array(w * h), rest = { ...on, z: z.slice() };
  for (const p of presses) for (let k = 0; k < p.much.length; k++) {
    const x = (p.line[2 * k] - x0) / cell, y = (p.line[2 * k + 1] - y0) / cell, own = (1.25 * p.top) / 0.55 + 1, out = Math.max(p.reach[0][k], p.reach[1][k]) + 0.5, r = (out + NEAR_OUT_MM) / cell;
    for (let j = Math.max(0, Math.ceil(y - r)); j < h && j <= y + r; j++) for (let i = Math.max(0, Math.ceil(x - r)); i < w && i <= x + r; i++) {
      const q = j * w + i, d = cell * Math.hypot(i - x, j - y), t = Math.min(1, (out + NEAR_OUT_MM - d) / NEAR_OUT_MM);
      if (t > near[q]) near[q] = t;
      if (d < own && z[q] > NONE / 2) rest.z[q] = floor(q);
    }
  }
  yield;
  const b = yield* drapeSteps(rest, radius, reachMm), paper = (k: number): boolean => z[k] > NONE / 2;
  const up = new Float32Array(w * h), there = new Float32Array(w * h);
  for (let k = 0; k < up.length; k++) { up[k] = Math.max(b.z[k], paper(k) ? z[k] + GAP_MM : b.z[k]); there[k] = up[k]; near[k] = soft(near[k]); }
  yield;
  // (the steps of its lattice are taken off; held up by what lies there and not by the tents, whose steep faces were a row of teeth)
  blur(up, w, h, Math.max(1, Math.round(0.3 / cell)), 1);
  const clear = Float32Array.from(up, (_, k) => (paper(k) ? lies(k) : NONE)), was = clear.slice(), spread = Math.max(...presses.map((p) => (SPREAD * p.top) / 0.55)) + 0.15, r = Math.max(1, Math.round(spread / cell)), disc: number[] = [];
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + 0.5) disc.push(i, j);
  yield;
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) if (near[k] > 0.3 && paper(k)) for (let n = 0; n < disc.length; n += 2) { const x = i + disc[n], y = j + disc[n + 1]; if (x >= 0 && y >= 0 && x < w && y < h && was[y * w + x] > clear[k]) clear[k] = was[y * w + x]; }
  for (let k = 0; k < up.length; k++) b.z[k] = Math.max(b.z[k], mix(there[k], up[k], near[k]), clear[k] + CLEAR_MM * near[k]);
  return { b, near, clear };
}
const NEAR_OUT_MM = 2;
/** The plies of a photo stand a hair higher in places than the relief they are laid by: so much more room over them. */
const CLEAR_MM = 0.1;
/** So much broader than it lies there (of half its width) it is when it is pressed. */
const SPREAD = 0.16;
