/**
 * A knot, and the bow tied with it (CraftLayer.knotV): where a strand is tied it goes round itself and not in a flat coil on top. The strand runs in, out into
 * two loops that start side by side at the knot and open, back through it and out again as two ends; and round all of it lie two tight turns, the second partly
 * over the first. A hand pulls it tight: what is in the knot is thinner than the strand, one loop comes out longer than the other, and the ends leave as they like.
 * From the knot everything comes down and lies on the card. The lines of its middle with their height, as for any strand, so that all three views make the same knot.
 * PURE; mm.
 */
import { rng } from './canvas';

/** Who ties: a sure hand ties each end of a strand long enough for it off in a small bow; a careless one ties the thread of a button on top of it. `slop`: 0..1, what its skill lacks; `mm`: how long the strand is. */
export const tiesBows = (slop: number, mm: number): boolean => slop <= 0.15 && mm > 25;
export const tiesOnTop = (slop: number): boolean => slop > 0.5;

type P3 = [number, number, number];
/** One strand of a knot: points every `step` mm along it as it rises and falls; `shut`: this end of it is inside the knot, and not cut. */
export interface KnotLine { pts: [number, number][]; lift: number[]; thin: number; wide: number[]; low: number[]; shut: [boolean, boolean]; /** (fromAbove) it goes down to the card all the way: no light comes under it. */ solid?: true }

/** In the knot and its loops the strand is pulled thin (the turns most), and lies so flat against itself. */
export const TIGHT = { wrap: 0.82, loop: 0.8, low: 0.9 } as const;
/** In widths of the strand: how far the turns reach to either side, how high what they go round lies, how high the first lies on it, how much higher the second, how far the two are apart, and their slant. */
const WRAP = { out: 0.84, core: 0.46, over: 1.16, second: 0.2, apart: 0.62, slant: [0.16, -0.3] } as const;
/** The loops, in widths: how long, how wide against that, how much of that one is longer than the other; the ends. */
const LOOP = { long: 3.6, wide: 0.33, uneven: 0.16 } as const, TAIL = { long: [2.9, 4], way: [0.12, 0.72] } as const;
/** No part of a bow reaches further from its knot than this, in widths of the strand. */
export const BOW_REACH = 5;

const smooth = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

/** Points every `step` mm along a line in space. */
export function evenly(line: readonly P3[], step: number): P3[] {
  const s = [0];
  for (let i = 1; i < line.length; i++) s.push(s[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1], line[i][2] - line[i - 1][2]));
  const long = s[s.length - 1], n = Math.max(4, Math.round(long / step)), out: P3[] = [];
  for (let k = 0, i = 1; k <= n; k++) {
    const at = (k * long) / n;
    while (i < line.length - 1 && s[i] < at) i++;
    const t = s[i] > s[i - 1] ? Math.min(1, Math.max(0, (at - s[i - 1]) / (s[i] - s[i - 1]))) : 0;
    out.push([0, 1, 2].map((c) => line[i - 1][c] + (line[i][c] - line[i - 1][c]) * t) as P3);
  }
  return out;
}

/** The turns round a knot, `turns` of them, about the axis `across`. `D`: how thick the strand is. The first point and the last are under it. */
function wound(D: number, out: number, over: number, rand: () => number): P3[] {
  const line: P3[] = [], N = 48, lean = 0.16 * (rand() - 0.5);
  for (let k = 0; k <= 2 * N; k++) {
    const f = (2 * Math.PI * k) / N, turn = k / N, second = smooth((turn - 0.85) / 0.35), up = (1 - Math.cos(f)) / 2, s = -Math.sin(f), side = Math.sign(s) * Math.abs(s) ** 0.8;
    const slant = WRAP.slant[0] + (WRAP.slant[1] - WRAP.slant[0]) * second + lean;
    line.push([side * (out + 0.06 * second) * D, (WRAP.apart * (second - 0.5) + slant * side * up) * D, up * (over + WRAP.second * second) * D]);
  }
  return line;
}

/** What one sees of the turns from straight above: of each the half on top, its points evenly apart as seen from there. At its sides it goes down past the other strands, outside them: for a picture, over them. */
export function fromAbove(l: KnotLine, step: number): KnotLine[] {
  const top = 0.55 * Math.max(...l.lift), out: KnotLine[] = [];
  for (let i = 0, a = -1; i <= l.pts.length; i++) {
    const on = i < l.pts.length && l.lift[i] > top;
    if (on && a < 0) a = i;
    if (on || a < 0) continue;
    const flat = evenly(l.pts.slice(a, i).map(([x, y]) => [x, y, 0]), step), part = l.pts.slice(a, i), high = l.lift.slice(a, i);
    // (the height of the point of the turn that lies nearest)
    const lift = flat.map(([x, y]) => { let near = 0, d = Infinity; part.forEach(([u, v], k) => { const q = Math.hypot(u - x, v - y); if (q < d) { d = q; near = k; } }); return high[near]; });
    out.push({ ...l, solid: true, pts: flat.map(([x, y]) => [x, y]), lift: lift.map((v) => Math.max(v, 0.76 * Math.max(...high))), wide: flat.map(() => l.wide[0]), low: flat.map(() => l.low[0]) });
    a = -1;
  }
  return out;
}

/**
 * A bow: `at` its knot, `way` the direction in which the strand runs into it, `D` how thick the strand is. `step` mm from point to point.
 * In the order in which they are laid: two strands (loop and end), and the turns round them.
 */
export function bow(at: readonly [number, number], way: readonly [number, number], D: number, seed: number, step: number): KnotLine[] {
  const rand = rng(seed), t = TIGHT.loop, [dx, dy] = way, first = rand() < 0.5 ? 1 : -1, out: KnotLine[] = [];
  const line = (pts: readonly P3[], thin: number, low: number, shut: [boolean, boolean]): void => {
    const even = evenly(pts, step);
    out.push({ pts: even.map(([x, y]) => [at[0] + dx * x - dy * y, at[1] + dy * x + dx * y]), lift: even.map((p) => Math.max(0, p[2])), thin, wide: even.map(() => 1 / low), low: even.map(() => low), shut });
  };
  for (const [n, side] of [first, -first].entries()) {
    const L = LOOP.long * D * (1 - (n ? LOOP.uneven : 0) + 0.12 * (rand() - 0.5)), W = LOOP.wide * L * (0.92 + 0.2 * rand()), lean = 0.16 * (rand() - 0.5), c = Math.cos(lean), s = Math.sin(lean), core = (WRAP.core + 0.2 * n) * D;
    // (it comes down within a width and a half, and lies; the far end of a loop stands off a little, as a stiff strand does)
    const high = (far: number, over = 0): number => core * (1 - smooth((far / D - 0.5) / 1.6)) + over;
    const pts: P3[] = [], N = 60;
    for (let k = 0; k <= N; k++) {
      const u = k / N, q = Math.sin(Math.PI * u), x = W * Math.sin(2 * Math.PI * u) * q + 0.42 * t * D * Math.cos(Math.PI * u), y = L * q;
      pts.push([c * x + s * y, side * (c * y - s * x * 0.5), high(Math.hypot(x, y), 0.1 * D * q * q * (1 - q * q) * 4)]);
    }
    // (through the knot, and out on the other side as an end)
    const from = pts[pts.length - 1], long = D * (TAIL.long[0] + (TAIL.long[1] - TAIL.long[0]) * rand()), a = TAIL.way[0] + (TAIL.way[1] - TAIL.way[0]) * (n ? 0.45 * rand() : 0.7 + 0.3 * rand()), bend = 0.5 * (rand() - 0.5), M = 30;
    const to: [number, number] = [long * Math.cos(a), -side * long * Math.sin(a)], p1: [number, number] = [from[0] + 0.1 * D, from[1] - side * 0.9 * D], p2: [number, number] = [to[0] - 0.4 * long * Math.cos(a + bend), to[1] + side * 0.4 * long * Math.sin(a + bend)];
    for (let k = 1; k <= M; k++) {
      const u = k / M, v = 1 - u, [x, y] = [0, 1].map((i) => v ** 3 * from[i] + 3 * v * v * u * p1[i] + 3 * v * u * u * p2[i] + u ** 3 * to[i]);
      pts.push([x, y, high(Math.hypot(x, y))]);
    }
    line(pts, t, 1, [true, false]);
  }
  line(wound(D, WRAP.out, WRAP.over, rand), TIGHT.wrap, TIGHT.low, [true, true]);
  return out;
}
