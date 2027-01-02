/**
 * Paper that was pressed down close beside a cord or a strand of wool (CraftLayer.underV 3). Before (underV 2, pressOver.ts) it came down in a wide, soft slope on both sides all along, and looked
 * "like a blanket laying over the thread". A hand that glues a sheet down runs a finger or a nail along the strand: the paper goes over its top as round as the strand is, falls steeply and meets the
 * card with a fairly sharp turn close beside it. Here and there the finger did not go: there it stands open, on one side more than on the other. How much of its length that is, is the hand: a sure one presses
 * it close all along, a small child leaves half of it. And where paper that cannot stretch had to go down steeply, fine creases run out from the foot. Pure; millimetres, y up.
 */
import { blur, drapeSteps, GAP_MM, maxFilter, NONE, type Grid } from '../three/scene3d/heightfield';
import { mulberry32 } from '../util/random';
import { mix, soft, STEP_MM, type Hand, type Knot, type Press } from './pressOver';

/** Felt and the like: soft, but thick. */
const THICK_MM = 0.6;
const thickness = (h: Hand): number => Math.min(1, h.thick / THICK_MM);
/** How far from the middle of the strand paper meets the card where it was pressed, in halves of the strand's width: tissue close beside it, card stock needs room to turn; thick felt some. */
const footOf = (h: Hand): number => 1.5 + 1.5 * h.stiff ** 1.15 + 0.6 * Math.max(0, h.thick - 0.3);
/** How much of its length a hand leaves open, and how long such a stretch is, mm. */
const openShare = (skill: number): number => 0.02 + 0.5 * Math.min(1, Math.max(0, 1 - skill)) ** 1.25;
const OPEN_MM = [7, 16] as const;

/** What happens along `long` mm of a strand under the sheet (pressOver.ts knots). Between two of them its foot runs straight. */
export function closeKnots(long: number, h: Hand, cut: readonly [boolean, boolean]): { all: Knot[]; thumbs: { from: number; to: number; side: number }[] } {
  const rnd = mulberry32(h.seed ^ 0x2c97), poor = Math.min(1, Math.max(0, 1 - h.skill)), foot = footOf(h) * h.half, share = openShare(h.skill), wide = mix(3, 7.5, Math.min(1, Math.max(h.stiff, 0.6 * thickness(h)))) * (0.55 + 0.45 * poor), all: Knot[] = [];
  const close = (s: number, by: readonly [number, number]): Knot => ({ s, reach: [foot * by[0], foot * by[1]], loose: [0, 0], much: 1 });
  const open = (s: number, how: number, side: number): Knot => { const one = how * (0.7 + 0.3 * rnd()), other = how * 0.45 * rnd(); return { s, reach: [0, 1].map((e) => foot + wide * (e === side ? one : other)) as [number, number], loose: [0, 1].map((e) => (e === side ? one : other)) as [number, number], much: 1 - 0.7 * how }; };
  // (a finger leans to one side for a whole stretch)
  const lean = (): [number, number] => [1 + 0.3 * poor * (rnd() - 0.3), 1 + 0.3 * poor * (rnd() - 0.3)];
  // (at the sheet's edge it opens a little, as the strand comes out there at its full height; over a cut end inside hardly)
  const end = (s: number, at: 0 | 1): Knot => open(s, cut[at] ? 0.1 : Math.min(1, 0.15 + 0.8 * poor * rnd() + 0.15 * rnd()), rnd() < 0.5 ? 0 : 1);
  all.push(end(0, 0));
  const from = Math.min(5 + 4 * rnd(), 0.3 * long), to = long - Math.min(5 + 4 * rnd(), 0.3 * long);
  for (let s = from, first = true; s < to; first = false) {
    const gap = mix(OPEN_MM[0], OPEN_MM[1], rnd()) * (0.7 + 0.5 * poor), run = (gap * (1 - share)) / share, on = Math.min(to - s, run * (first ? rnd() : 0.6 + 0.8 * rnd())), by = lean();
    all.push(close(s, by));
    if (on > 2) all.push(close(s + on, by));
    s += on + 2;
    // (as long as there is room for; it opens over some mm and stays so)
    const room = Math.min(gap, to - s);
    if (room > 5) { const o = open(s + 0.35 * room, 0.5 + 0.5 * rnd(), rnd() < 0.5 ? 0 : 1); all.push(o, { ...o, s: s + 0.65 * room }); }
    s += room + 2;
  }
  all.push(end(long, 1));
  all.sort((a, b) => a.s - b.s);
  return { all, thumbs: [] };
}

export const closeLook = (h: Hand): { thin: number; thick: number } => ({ thin: 0.45 * Math.max(0, 1 - h.stiff / 0.35) * Math.max(0, 1 - h.thick / 0.25), thick: h.thick });
/**
 * How high a taut sheet stands `r` from the middle of a strand, 0..1 of its height: round over it, and from where it leaves it straight down to its foot `reach`, the tangent to the strand. So it
 * has no second swelling beside the strand and no groove (a bow in its place had both: "like plastic film sucked tight"), and its faces are flat. `half`: of the strand's width; it is as high as 2.
 */
const ROUND = 1.2, TURN_MM = 0.5;
export const tautAt = (r: number, half: number, reach: number): number => {
  const a0 = half * ROUND, end = Math.max(1.02, reach / a0), t = Math.min(TURN_MM / a0, 0.25 * (end - 0.6)), R = Math.max(1.02, end - t), x = r / a0, a = 2 * Math.atan(R) - Math.PI / 2, c = Math.cos(a), slope = (0.5 * (1 + Math.sin(a))) / (R - c), d = Math.min(t, R - c);
  // (at its foot it turns within a mm)
  return x >= R + d ? 0 : x > Math.max(c, R - d) ? (slope * (R + d - x) ** 2) / (4 * d) : x <= c ? 0.5 * (1 + Math.sqrt(Math.max(0, 1 - x * x))) : slope * (R - x);
};

/** Where the strand bends tightly the paper cannot go with it and stands off as a wider tent: by so many mm for each 1/mm of its bend, at most so far. */
const OFF = 26, OFF_MM = 3.5, LOOKS = 5;
export function offInBends(p: Press): void {
  const n = p.much.length, off = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const a = Math.max(0, k - LOOKS), b = Math.min(n - 1, k + LOOKS), at = (i: number, j: number): number => Math.atan2(p.line[2 * j + 1] - p.line[2 * i + 1], p.line[2 * j] - p.line[2 * i]);
    if (b - k < 2 || k - a < 2) continue;
    const t = at(k, b) - at(a, k), turn = Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) / (((b - a) / 2) * STEP_MM);
    off[k] = Math.min(OFF_MM, OFF * Math.max(0, turn - 0.012));
  }
  // (and comes in again over some mm)
  const wide = off.map((_, k) => Math.max(...off.subarray(Math.max(0, k - 3), k + 4)));
  for (let k = 0; k < n; k++) { const near = wide.subarray(Math.max(0, k - 4), k + 5), v = near.reduce((a, q) => a + q, 0) / near.length; p.reach[0][k] += v; p.reach[1][k] += v; }
}

/** The foot of a sheet runs straight as far as it can, off the line beside the strand by no more than this, mm: where the strand curves it turns in corners, and has its creases there. */
const STRAIGHT_MM = 0.7, TURNS = (12 * Math.PI) / 180;
/** Makes it so: `p.reach` of that side goes to straight pieces. Returns at which points it turns. */
export function straightFoot(p: Press, side: 0 | 1, half: number): number[] {
  const n = p.much.length, way = side ? -1 : 1, nx: number[] = [], ny: number[] = [], F: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const a = Math.max(0, k - 3), b = Math.min(n - 1, k + 3), dx = p.line[2 * b] - p.line[2 * a], dy = p.line[2 * b + 1] - p.line[2 * a + 1], l = Math.hypot(dx, dy) || 1;
    nx.push((-dy / l) * way); ny.push((dx / l) * way);
    F.push([p.line[2 * k] + nx[k] * p.reach[side][k], p.line[2 * k + 1] + ny[k] * p.reach[side][k]]);
  }
  const keep = [0], cutAt = (i: number, j: number): void => {
    let most = 0, at = -1;
    const [ax, ay] = F[i], dx = F[j][0] - ax, dy = F[j][1] - ay, l = Math.hypot(dx, dy) || 1e-9;
    for (let k = i + 1; k < j; k++) { const d = Math.abs((F[k][0] - ax) * dy - (F[k][1] - ay) * dx) / l; if (d > most) most = d, at = k; }
    if (most > STRAIGHT_MM) cutAt(i, at), keep.push(at), cutAt(at, j);
  };
  if (n > 2) cutAt(0, n - 1);
  keep.push(n - 1);
  for (let q = 0; q + 1 < keep.length; q++) {
    const [i, j] = [keep[q], keep[q + 1]], [ax, ay] = F[i], dx = F[j][0] - ax, dy = F[j][1] - ay;
    for (let k = i + 1; k < j; k++) {
      // (where the way out from the strand meets that straight piece)
      const det = nx[k] * dy - ny[k] * dx, t = det ? ((ax - p.line[2 * k]) * dy - (ay - p.line[2 * k + 1]) * dx) / det : 0;
      if (t > 1.1 * half && t < p.reach[side][k] + 3) p.reach[side][k] = t;
    }
  }
  // (only where it really turns, and on the inside of the turn: there is too much paper)
  return keep.slice(1, -1).filter((k, q) => {
    const [a, b, c] = [F[keep[q]], F[k], F[keep[q + 2]]], u = Math.atan2(b[1] - a[1], b[0] - a[0]), v = Math.atan2(c[1] - b[1], c[0] - b[0]), turn = Math.atan2(Math.sin(v - u), Math.cos(v - u));
    return turn * way > TURNS;
  });
}

/** Creases where its foot turns, as the paper cannot follow the strand there: two or three, short and straight, out into the sheet at a slant; so high in the stiffest paper, mm. Felt and tissue have none: one is soft, the other gives everywhere. */
const FAN_LONG = [4, 11] as const, FAN_MM = 0.3, FAN_HALF_MM = 0.9;
export function fansOf(p: Press, h: Hand, turns: readonly [readonly number[], readonly number[]]): Float32Array {
  const out: number[] = [], rnd = mulberry32(h.seed ^ 0x4d13), n = p.much.length, much = FAN_MM * Math.min(1, Math.max(0, (h.stiff - 0.2) / 0.3)) * (1 - thickness(h) ** 4);
  if (much > 0.01) for (const side of [0, 1] as const) for (const at of turns[side]) for (let q = 0, many = 1 + Math.floor(2.2 * rnd()); q < many; q++) {
    const k = Math.min(n - 3, Math.max(2, at + Math.round((q - (many - 1) / 2) * (2.5 + 2 * rnd())))), dx = p.line[2 * k + 4] - p.line[2 * k - 4], dy = p.line[2 * k + 5] - p.line[2 * k - 3], l = Math.hypot(dx, dy) || 1, way = side ? -1 : 1, nx = (-dy / l) * way, ny = (dx / l) * way;
    const a = (q - (many - 1) / 2) * 0.5 + (rnd() - 0.5) * 0.7, ux = nx * Math.cos(a) - ny * Math.sin(a), uy = nx * Math.sin(a) + ny * Math.cos(a), from = p.reach[side][k] - 0.5, long = mix(FAN_LONG[0], FAN_LONG[1], rnd() ** 1.4);
    out.push(p.line[2 * k] + nx * from, p.line[2 * k + 1] + ny * from, p.line[2 * k] + nx * from + ux * long, p.line[2 * k + 1] + ny * from + uy * long, much * (0.5 + 0.5 * rnd()));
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
/** Beside a strand a sheet may bend two ways at once by so much more than elsewhere, 1/mm (three/scene3d/lieDown.ts oneWay): held to the same as there it lay over the strand as a wide, flat tent, whatever the hand did. */
export const TWO_WAYS_CLOSE = 0.06;
export const STRETCHES: ReadonlySet<string> = new Set(['felt', 'crepe']);
/** ... so fine, mm, in 3D paper and in a photo. */
export const CLOSE_MM = { live: 0.7, photo: 0.4 } as const;

/**
 * Lays a sheet that was pressed close: `on` is what it lies on with the tents in it (pressOver.ts tentsOn), which it follows as they are; beside the strand it lies as a glued sheet does, bent no
 * tighter than `radius`. (Laid as every other sheet it was widened by half a mesh and rounded on top: the ridge was never less than twice as wide as the strand.) `floor`: the bare card in the
 * same heights, `lies`: all that lies there, without the tents. `clear`: that, as broad as the strand is pressed: its plies are spread in the picture (underPaper.ts `wide`), the heights it is laid by are not. `near`: 1 on and beside the strand, going out from its foot: there its shape is this and nothing else bends it.
 */
export function* layClose(on: Grid, floor: (k: number) => number, lies: (k: number) => number, presses: readonly Press[], radius: number, reachMm: number): Generator<void, { b: Grid; near: Float32Array; clear: Float32Array }> {
  const { x0, y0, w, h, cell, z } = on, near = new Float32Array(w * h), 
    // (over what really lies there: laid over the outer end of a tent it had a second swelling beside the foot)
    rest = { ...on, z: z.map((v, k) => (v > NONE / 2 ? lies(k) : v)) };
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
  // (a thick sheet has no groove narrower than it is thick)
  const thick = Math.max(...presses.map((p) => p.close?.thick ?? 0));
  if (thick > 0.5) { const q = Math.round((0.9 * thick) / cell); maxFilter(up, w, h, q); for (let k = 0; k < up.length; k++) up[k] = -up[k]; maxFilter(up, w, h, q); for (let k = 0; k < up.length; k++) there[k] = up[k] = -up[k]; yield; }
  // (the steps of its lattice are taken off; held up by what lies there and not by the tents, whose steep faces were a row of teeth)
  blur(up, w, h, Math.max(1, Math.round((0.3 + 0.35 * Math.max(0, thick - 0.3)) / cell)), 1);
  const clear = Float32Array.from(up, (_, k) => (paper(k) ? lies(k) : NONE)), was = clear.slice(), spread = Math.max(...presses.map((p) => (SPREAD * p.top) / 0.55)) + 0.15, r = Math.max(1, Math.round(spread / cell)), disc: number[] = [];
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + 0.5) disc.push(i, j);
  yield;
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) if (near[k] > 0.3 && paper(k)) for (let n = 0; n < disc.length; n += 2) { const x = i + disc[n], y = j + disc[n + 1]; if (x >= 0 && y >= 0 && x < w && y < h && was[y * w + x] > clear[k]) clear[k] = was[y * w + x]; }
  // (where a ply stands higher than the tent, the sheet goes over it in a low swell and not in a pimple)
  // (not by what stands just beyond its edge, where the strand comes out at its full height)
  const over = new Float32Array(w * h), swell = Math.round(1.6 / cell), e = Math.max(1, Math.round(0.5 / cell)), within = (k: number): boolean => { const i = k % w, j = (k - i) / w; return i >= e && j >= e && i < w - e && j < h - e && paper(k - e) && paper(k + e) && paper(k - e * w) && paper(k + e * w); };
  for (let k = 0; k < up.length; k++) { b.z[k] = Math.max(b.z[k], mix(there[k], up[k], near[k])); if (near[k] > 0 && paper(k) && within(k)) over[k] = Math.max(0, clear[k] + CLEAR_MM * near[k] - b.z[k]); }
  maxFilter(over, w, h, swell);
  blur(over, w, h, Math.max(1, swell >> 1), 2);
  for (let k = 0; k < up.length; k++) b.z[k] = Math.max(b.z[k] + over[k], clear[k] + CLEAR_MM * near[k]);
  return { b, near, clear };
}
const NEAR_OUT_MM = 2;
/** The plies of a photo stand a hair higher in places than the relief they are laid by: so much more room over them. */
const CLEAR_MM = 0.1;
/** So much broader than it lies there (of half its width) it is when it is pressed. */
const SPREAD = 0.16;
