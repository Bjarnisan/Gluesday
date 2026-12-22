/**
 * The small things that are left over: offcuts of the card's own papers, the curls a pencil sharpener makes, a bit of thread.
 * Each lies on z = 0 round its own middle.
 */
import type { RtMaterial, V3 } from '../../scene';
import { Body, stuff, unit } from './mesh';

export interface Bit {
  body: Body;
  /** Circles that cover it, as it lies: x, y, radius. */
  cover: [number, number, number][];
  /** How high it stands, mm. */
  high: number;
}

/** The way up of a sheet given as at(u, v). */
function upOf(at: (u: number, v: number) => V3, u: number, v: number): V3 {
  const e = 0.01, a = at(Math.min(1, u + e), v), b = at(Math.max(0, u - e), v), p = at(u, Math.min(1, v + e)), q = at(u, Math.max(0, v - e));
  const x = [0, 1, 2].map((k) => a[k] - b[k]), y = [0, 1, 2].map((k) => p[k] - q[k]);
  const n = unit([x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]);
  return n[2] < 0 ? [-n[0], -n[1], -n[2]] : n;
}

/**
 * An offcut: four straight cuts, long and narrow or nearly a triangle, one end lifted a little. `paper` is made like the card's own
 * materials, so it has that paper's grain and its thickness.
 */
export function scrap(rnd: () => number, paper: RtMaterial): Bit {
  const long = 16 + 30 * rnd(), wide = 4 + 12 * rnd(), point = rnd() < 0.3;
  const jag = (): number => (rnd() - 0.5) * 0.35;
  const c: [number, number][] = [
    [-long / 2 + long * jag() * 0.5, -wide / 2], [long / 2 + long * jag() * 0.5, -wide / 2 + wide * jag()],
    [long / 2 + long * jag() * 0.5, point ? -wide / 2 + wide * (0.05 + 0.2 * rnd()) : wide / 2 + wide * jag()], [-long / 2 + long * jag() * 0.5, wide / 2],
  ];
  const t = Math.max(0.08, paper.thicknessMm), lift = 0.5 + 3.5 * rnd() * rnd(), twist = rnd() - 0.5, from = rnd() < 0.5 ? 0 : 1;
  const flat = (u: number, v: number): [number, number] => [0, 1].map((k) => (1 - v) * ((1 - u) * c[0][k] + u * c[1][k]) + v * ((1 - u) * c[3][k] + u * c[2][k])) as [number, number];
  const bend = (u: number, v: number): number => (lift * Math.max(0, Math.abs(u - from) - 0.35) ** 2 * (1 + twist * (2 * v - 1))) / 0.42;
  const at = (u: number, v: number, z: number): V3 => [...flat(u, v), bend(u, v) + z];
  const body = new Body();
  for (const [z, way] of [[t, 1], [0, -1]]) body.grid(20, 6, (u, v) => ({ p: at(u, v, z), n: upOf((a, b) => at(a, b, 0), u, v).map((x) => x * way) as V3, t: [u, v] }), () => paper);
  // the cut edges
  const side = (from: [number, number], to: [number, number]): void => {
    const along = (s: number): [number, number] => [from[0] + (to[0] - from[0]) * s, from[1] + (to[1] - from[1]) * s];
    const [a, b] = [flat(...from), flat(...to)], out = unit([b[1] - a[1], a[0] - b[0], 0]);
    body.grid(20, 1, (s, h) => ({ p: at(...along(s), h * t), n: out }), () => paper);
  };
  side([0, 0], [1, 0]);
  side([1, 0], [1, 1]);
  side([1, 1], [0, 1]);
  side([0, 1], [0, 0]);
  const cover = [0.1, 0.3, 0.5, 0.7, 0.9].map((u): [number, number, number] => [...flat(u, 0.5), wide * 0.65]);
  return { body, cover, high: t + lift };
}

/**
 * A curl from the sharpener: a thin fan of wood, creased unevenly and torn at its ends, one side lifted, with the pencil's paint
 * round its ragged, scalloped rim.
 */
export function shaving(rnd: () => number, wood: number, paint: RtMaterial): Bit {
  const bare = stuff([1, 1, 1], 0.6, 0.03, { texture: wood });
  const span = Math.PI * (0.35 + 0.8 * rnd()), inner = 1 + 1.5 * rnd(), outer = 8 + 3 * rnd(), cup = 0.1 + 0.3 * rnd(), lift = 4 * rnd() * rnd(), tear = rnd() * 6.3;
  // unevenness: a few values along the curl, taken softly
  const jag = (n: number): ((s: number) => number) => {
    const k = Array.from({ length: n + 1 }, () => rnd());
    return (s) => {
      const x = Math.min(n - 1e-6, Math.max(0, s * n)), i = Math.floor(x);
      return k[i] + (k[i + 1] - k[i]) * (x - i);
    };
  };
  const rough = jag(10), fold = jag(11), end = jag(6);
  const rim = (s: number): number => (outer - 1.2 * Math.abs(Math.sin(s * span * 3 + tear)) - 1.7 * rough(s)) * (0.55 + 0.45 * Math.min(1, 6 * s, 6 * (1 - s)));
  const at = (s: number, v: number, z: number): V3 => {
    const a = (s - 0.5) * span + 0.12 * (end(v) - 0.5), r = inner + (rim(s) - inner) * v;
    return [r * Math.cos(a) - outer * 0.55, r * Math.sin(a), 0.1 + (r - inner) * cup + v * (1.3 * fold(s) + lift * s * s) + z];
  };
  const body = new Body(), look = (_: number, v: number): RtMaterial => (v > 0.9 ? paint : bare);
  for (const [z, way] of [[0.1, 1], [0, -1]]) body.grid(70, 12, (s, v) => ({ p: at(s, v, z), n: upOf((a, b) => at(a, b, 0), s, v).map((x) => x * way) as V3, t: [s * 0.8, v * 0.2] }), look);
  return { body, cover: [[-outer * 0.2, 0, outer * 0.55], [outer * 0.2, 0, outer * 0.5]], high: (outer - inner) * cup + 1.3 + lift };
}

/** Crumbs of wood and lead that fell beside the curls: each no more than a millimetre. */
export function crumbs(rnd: () => number, wood: number): Bit {
  const bare = stuff([1, 1, 1], 0.6, 0.03, { texture: wood }), dark = stuff([0.05, 0.05, 0.055], 0.4, 0.04, { metal: 0.4 });
  const body = new Body();
  for (let i = 0; i < 14; i++) {
    const x = (rnd() - 0.5) * 26 * rnd(), y = (rnd() - 0.5) * 18, a = rnd() * 6.3, long = 0.2 + 0.9 * rnd() * rnd(), look = rnd() < 0.15 ? dark : bare, t = rnd() * 0.9;
    body.grid(8, 4, (u, v) => {
      const p = u * 2 * Math.PI, q = (v - 0.5) * Math.PI, d: V3 = [Math.cos(p) * Math.cos(q), Math.sin(p) * Math.cos(q), Math.sin(q)];
      const lx = d[0] * long, ly = d[1] * long * (0.3 + 0.4 * t);
      return { p: [x + lx * Math.cos(a) - ly * Math.sin(a), y + lx * Math.sin(a) + ly * Math.cos(a), 0.12 + d[2] * 0.12], n: [d[0] * Math.cos(a) - d[1] * Math.sin(a), d[0] * Math.sin(a) + d[1] * Math.cos(a), d[2] * 2], t: [t, u * 0.1] };
    }, () => look);
  }
  return { body, cover: [[-6, 0, 7], [6, 0, 7]], high: 0.3 };
}

/** An end of thread that was snipped off, lying in loose curves. */
export function thread(rnd: () => number, color: V3): Bit {
  const look = stuff(color, 0.45, 0.04), long = 55 + 60 * rnd(), R = 0.28;
  const path: [number, number][] = [[0, 0]];
  let a = rnd() * 6.3, turn = 0;
  for (let i = 1; i <= 120; i++) {
    turn = Math.max(-0.16, Math.min(0.16, turn * 0.93 + (rnd() - 0.5) * 0.09));
    a += turn;
    path.push([path[i - 1][0] + (Math.cos(a) * long) / 120, path[i - 1][1] + (Math.sin(a) * long) / 120]);
  }
  const mid = [0, 1].map((k) => (Math.min(...path.map((p) => p[k])) + Math.max(...path.map((p) => p[k]))) / 2);
  const at = (i: number): [number, number] => [path[i][0] - mid[0], path[i][1] - mid[1]];
  const body = new Body();
  body.grid(8, 120, (u, v) => {
    const i = Math.round(v * 120), p = at(i), q = at(Math.min(120, i + 1)), o = at(Math.max(0, i - 1)), d = unit([q[0] - o[0], q[1] - o[1], 0]);
    const b = u * 2 * Math.PI, n: V3 = [-d[1] * Math.cos(b), d[0] * Math.cos(b), Math.sin(b)];
    return { p: [p[0] + n[0] * R, p[1] + n[1] * R, R + n[2] * R], n };
  }, () => look);
  return { body, cover: Array.from({ length: 13 }, (_, i): [number, number, number] => [...at(i * 10), 2]), high: 2 * R };
}
