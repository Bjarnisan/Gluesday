/**
 * The small things that are left over: offcuts of the card's own papers, the curls a pencil sharpener makes, a bit of thread.
 * Each lies on z = 0 round its own middle.
 */
import type { RtMaterial, V3 } from '../../scene';
import { Body, stuff, unit, upOf } from './mesh';

export interface Bit {
  body: Body;
  /** Circles that cover it, as it lies: x, y, radius. */
  cover: [number, number, number][];
  /** How high it stands, mm. */
  high: number;
}

/** The edge a shape of the card left behind in the sheet it was cut from: a stretch of its outline, mm, and the way away from the shape. */
export interface CutEdge {
  kind: string;
  /** How wide the shape is, mm. */
  size: number;
}

function edgeOf(rnd: () => number, cut: CutEdge): { at: (u: number) => [number, number]; mid: [number, number] } {
  const size = Math.max(18, cut.size);
  if (cut.kind === 'heart') {
    // one lobe and down the side, or the other one
    const long = Math.min(2.1, 75 / size), from = 0.25 + 0.5 * rnd(), way = rnd() < 0.5 ? 1 : -1;
    return {
      at: (u) => {
        const t = way * (from + long * u);
        return [(16 * Math.sin(t) ** 3 * size) / 34, (-(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * size) / 34];
      },
      mid: [0, 0],
    };
  }
  if (cut.kind === 'star') {
    // two sides of one hollow between two points
    const turn = rnd() * 6.3, p = (k: number, r: number): [number, number] => [r * Math.cos(turn + (k * Math.PI) / 5), r * Math.sin(turn + (k * Math.PI) / 5)];
    const r = Math.min(size / 2, 30), [a, b, c] = [p(0, r), p(1, r * 0.45), p(2, r)];
    return { at: (u) => (u < 0.5 ? [a[0] + (b[0] - a[0]) * 2 * u, a[1] + (b[1] - a[1]) * 2 * u] : [b[0] + (c[0] - b[0]) * (2 * u - 1), b[1] + (c[1] - b[1]) * (2 * u - 1)]), mid: [0, 0] };
  }
  // round things give their arc; anything else was snipped round in a gentle one
  const r = cut.kind === 'circle' || cut.kind === 'ornament' ? size / 2 : 30 + 30 * rnd();
  const long = Math.min(1.6, (26 + 18 * rnd()) / r), from = rnd() * 6.3;
  return { at: (u) => [r * Math.cos(from + long * u), r * Math.sin(from + long * u)], mid: [0, 0] };
}

/**
 * An offcut: the hollow edge where a shape of this card was cut out, two straight snips on the other side, a point at one end.
 * `lift`: how far its wide corner stands up (0 for one that others lie on). `paper` is made like the card's own materials.
 */
export function scrap(rnd: () => number, paper: RtMaterial, cut: CutEdge, lift: number): Bit {
  const edge = edgeOf(rnd, cut);
  const out = (u: number): [number, number] => {
    const a = edge.at(Math.max(0, u - 0.01)), b = edge.at(Math.min(1, u + 0.01)), p = edge.at(u), n = unit([b[1] - a[1], a[0] - b[0], 0]);
    const way = n[0] * (p[0] - edge.mid[0]) + n[1] * (p[1] - edge.mid[1]) < 0 ? -1 : 1;
    return [n[0] * way, n[1] * way];
  };
  const pushed = (u: number, d: number): [number, number] => [edge.at(u)[0] + out(u)[0] * d, edge.at(u)[1] + out(u)[1] * d];
  const far = [pushed(0, 0.3), pushed(0.35 + 0.3 * rnd(), 7 + 8 * rnd()), pushed(1, 2 + 9 * rnd())];
  const raw = (u: number, v: number): [number, number] => {
    const i = u < 0.5 ? 0 : 1, k = u * 2 - i, q = edge.at(u);
    return [0, 1].map((j) => q[j] + v * (far[i][j] + (far[i + 1][j] - far[i][j]) * k - q[j])) as [number, number];
  };
  const all = Array.from({ length: 21 }, (_, i) => [raw(i / 20, 0), raw(i / 20, 1)]).flat();
  const mid = [0, 1].map((k) => (Math.min(...all.map((p) => p[k])) + Math.max(...all.map((p) => p[k]))) / 2);
  const flat = (u: number, v: number): [number, number] => [raw(u, v)[0] - mid[0], raw(u, v)[1] - mid[1]];
  const t = Math.max(0.08, paper.thicknessMm);
  const at = (u: number, v: number, z: number): V3 => [...flat(u, v), (lift * Math.max(0, u - 0.6) ** 2 * (0.3 + 0.7 * v)) / 0.16 + z];
  const body = new Body();
  for (const [z, way] of [[t, 1], [0, -1]]) body.grid(48, 6, (u, v) => ({ p: at(u, v, z), n: upOf((a, b) => at(a, b, 0), u, v).map((x) => x * way) as V3, t: [u, v] }), () => paper);
  // the cut edges
  for (const [v, way] of [[0, -1], [1, 1]]) body.grid(48, 1, (u, h) => {
    const n = out(u);
    return { p: at(u, v, h * t), n: [n[0] * way, n[1] * way, 0] };
  }, () => paper);
  body.grid(6, 1, (v, h) => ({ p: at(1, v, h * t), n: unit([flat(1, 1)[1] - flat(1, 0)[1], flat(1, 0)[0] - flat(1, 1)[0], 0]) }), () => paper);
  const cover = [0.08, 0.3, 0.5, 0.7, 0.92].map((u): [number, number, number] => {
    const a = flat(u, 0), b = flat(u, 1);
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1]) / 2 + 1.5];
  });
  return { body, cover, high: t + lift };
}

/**
 * A curl from the sharpener: a thin fan of wood, creased unevenly and torn at its ends, with the pencil's paint
 * round its ragged, scalloped rim.
 */
export function shaving(rnd: () => number, wood: number, paint: RtMaterial): Bit {
  const bare = stuff([1, 1, 1], 0.6, 0.03, { texture: wood });
  const span = Math.PI * (0.35 + 0.8 * rnd()), inner = 1 + 1.5 * rnd(), outer = 7.5 + 3 * rnd(), cup = 0.02 + 0.08 * rnd(), tear = rnd() * 6.3;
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
    // creased so that it touches the table along its two ends and across its middle
    const rise = (0.5 - 0.5 * Math.cos(s * 4 * Math.PI)) * (v * (0.7 + 1.8 * fold(s)) + (r - inner) * cup);
    return [r * Math.cos(a) - outer * 0.55, r * Math.sin(a), 0.02 + rise + z];
  };
  const body = new Body(), look = (_: number, v: number): RtMaterial => (v > 0.9 ? paint : bare);
  for (const [z, way] of [[0.1, 1], [0, -1]]) body.grid(70, 12, (s, v) => ({ p: at(s, v, z), n: upOf((a, b) => at(a, b, 0), s, v).map((x) => x * way) as V3, t: [s * 0.8, v * 0.2] }), look);
  return { body, cover: [[-outer * 0.2, 0, outer * 0.55], [outer * 0.2, 0, outer * 0.5]], high: 3 };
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

/** An end of thread that was snipped off, lying in loose curves. `eye` = [x, z] of a needle it starts from, going +x. */
export function thread(rnd: () => number, color: V3, eye?: [number, number]): Bit {
  const look = stuff(color, 0.45, 0.04), long = 55 + 60 * rnd(), R = 0.28;
  const path: [number, number][] = [[0, 0]];
  let a = eye ? (rnd() - 0.5) * 0.6 : rnd() * 6.3, turn = 0;
  for (let i = 1; i <= 120; i++) {
    turn = Math.max(-0.16, Math.min(0.16, turn * 0.93 + (rnd() - 0.5) * 0.09));
    a += turn;
    path.push([path[i - 1][0] + (Math.cos(a) * long) / 120, path[i - 1][1] + (Math.sin(a) * long) / 120]);
  }
  const mid = [0, 1].map((k) => (Math.min(...path.map((p) => p[k])) + Math.max(...path.map((p) => p[k]))) / 2);
  const from = eye ? [eye[0], 0] : [-mid[0], -mid[1]];
  const at = (i: number): [number, number] => [path[i][0] + from[0], path[i][1] + from[1]];
  const body = new Body();
  body.grid(8, 120, (u, v) => {
    const i = Math.round(v * 120), p = at(i), q = at(Math.min(120, i + 1)), o = at(Math.max(0, i - 1)), d = unit([q[0] - o[0], q[1] - o[1], 0]);
    const b = u * 2 * Math.PI, n: V3 = [-d[1] * Math.cos(b), d[0] * Math.cos(b), Math.sin(b)];
    // (from a needle it comes down from the eye to the table)
    const z = eye ? R + eye[1] * Math.max(0, 1 - i / 8) : R;
    return { p: [p[0] + n[0] * R, p[1] + n[1] * R, z + n[2] * R], n };
  }, () => look);
  return { body, cover: Array.from({ length: 13 }, (_, i): [number, number, number] => [...at(i * 10), 2]), high: 2 * R };
}
