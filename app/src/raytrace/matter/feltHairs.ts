/**
 * The loose fibres of felt (the paper 'felt') in photo quality. The mat itself is a material (pile.ts); these are the ones that stand clear of it: round
 * the whole outline a haze of very fine short ones, fewer and fewer further out, so that felt ends in no line; some on its face; and here and there one
 * that is long, thin and curled. Thin ribbons, a fifth of a dot wide in a photo: one sees their sum, hardly ever one by itself.
 */
import { mulberry32 } from '../../util/random';
import type { RtMesh, V3 as Colour } from '../scene';

type V3 = [number, number, number];

/** Along a mm of the outline, and on a square mm of the face; `LONG`: on a square mm as well. */
const ROUND = 140, ON_FACE = 2.5, LONG = 0.01;
/** Of those round the outline so many belong to the close haze; the others reach further. */
const CLOSE = 0.88;
/** Mean and greatest length of the short ones, mm: many very short, few long (exponential). */
const HAZE_MM = [0.11, 0.45] as const, EDGE_MM = [0.26, 1.3] as const, FACE_MM = [0.3, 1.2] as const, LONG_MM = [2.5, 7] as const;
/** Wool and acrylic fibres are 0.02 to 0.03 mm thick. */
const WIDE = [0.015, 0.029] as const;
/** The most on one piece: a larger one has fewer, each as much wider. */
const MOST = 30000;
/** The shape of the rim (three/scene3d/feltRim.ts, shape/look.ts): how far down the side they come out, how far it stands out there, how far in and up its
 *  shoulder goes, mm. */
const DEEP = 0.56, OUT = 0.2, SHOULDER = 0.4, RISE = 0.34;
/** None reaches further past the outline than this, mm. */
const REACH = 1.6;

const add = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The colour of one fibre by itself: less dye in the way of the light than in the mat, so a little paler, in the same hue. */
export const hairColour = (c: Colour): Colour => c.map((v) => Math.max(v, 1e-4) ** 0.8) as Colour;

/** `face`: the upper face of the piece as it is traced. The same every time for a seed. */
export function feltHairs(face: Pick<RtMesh, 'positions' | 'normals' | 'indices'>, seed: number): RtMesh {
  const { positions: P, normals: N, indices: I } = face, rnd = mulberry32(seed), p: number[] = [], n: number[] = [], index: number[] = [];
  const at = (i: number): V3 => [P[3 * i], P[3 * i + 1], P[3 * i + 2]], any = (): V3 => [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5];
  const long = (q: readonly [number, number]): number => Math.min(q[1], 0.04 - q[0] * Math.log(1 - rnd()));
  // (no two places have alike many: slow waves over the piece, 0..2)
  const turn = [rnd(), rnd(), rnd(), rnd()].map((v) => v * 2 * Math.PI);
  const thick = (q: V3): number => 1 + Math.sin(q[0] * 1.9 + turn[0]) * Math.sin(q[1] * 1.6 + turn[1]) * 0.5 + Math.sin((q[0] + q[1]) * 0.8 + turn[2]) * Math.sin((q[0] - q[1]) * 1.1 + turn[3]) * 0.4;
  let wider = 1;
  /** From a root, first along `way`; `curl`: how far it turns on a mm, rad; `floor`: it does not go below this (mm along `up`, from the root); `free`: it ends so far from its root. */
  const hair = (from: V3, way: V3, up: V3, mm: number, curl: number, floor: number, free: number): void => {
    const steps = Math.max(mm < 0.12 ? 1 : 2, Math.min(24, Math.ceil(mm / 0.17))), step = mm / steps, w = wider * (WIDE[0] + (WIDE[1] - WIDE[0]) * rnd());
    let q = from, d = unit(way), bend = unit(cross(d, any())), last = -1;
    for (let s = 0; s <= steps; s++) {
      const side = unit(cross(d, up)), half = 0.5 * w * (s === steps ? 0.3 : 1), lit = unit(add(up, side, 0.5 * Math.sin(3 * s + w * 1e3))), first = p.length / 3;
      p.push(...add(q, side, -half), ...add(q, side, half));
      n.push(...lit, ...lit);
      if (last >= 0) index.push(last, last + 1, first + 1, last, first + 1, first);
      last = first;
      const to = add(q, d, step), moved = add(to, from, -1);
      if (Math.hypot(...moved) > free) break;
      const low = floor - dot(moved, up);
      q = low > 0 ? add(to, up, low) : to;
      bend = unit(add(bend, any(), 0.9));
      d = unit(add(d, bend, curl * step));
      // (a long one cannot stand: it sinks back on the mat)
      if (s * step > 0.5) d = unit(add(d, up, -0.4 * step * s * step));
    }
  };
  const key = (i: number): string => `${Math.round(P[3 * i] * 500)},${Math.round(P[3 * i + 1] * 500)}`;
  const edges = new Map<string, { a: number; b: number; c: number; times: number }>();
  let area = 0;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]], A = at(v[0]);
    area += 0.5 * Math.hypot(...cross(add(at(v[1]), A, -1), add(at(v[2]), A, -1)));
    for (let k = 0; k < 3; k++) {
      const a = v[k], b = v[(k + 1) % 3], x = key(a), y = key(b), id = x < y ? `${x};${y}` : `${y};${x}`, was = edges.get(id);
      if (was) was.times++;
      else edges.set(id, { a, b, c: v[(k + 2) % 3], times: 1 });
    }
  }
  const rim = [...edges.values()].filter((e) => e.times === 1), round = rim.reduce((s, { a, b }) => s + Math.hypot(...add(at(b), at(a), -1)), 0);
  const share = Math.min(1, MOST / Math.max(1, round * ROUND + area * ON_FACE));
  wider = 1 / share;
  /** How far a place is from the outline, mm. */
  const inside = (q: V3): number => {
    let least = Infinity;
    for (const { a, b } of rim) {
      const A = at(a), e = add(at(b), A, -1), f = add(q, A, -1), k = Math.min(1, Math.max(0, dot(e, f) / Math.max(1e-9, dot(e, e))));
      least = Math.min(least, Math.hypot(...add(f, e, -k)));
    }
    return least;
  };
  let owed = rnd(), few = rnd();
  for (let t = 0; t + 2 < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]], A = at(v[0]), e = add(at(v[1]), A, -1), f = add(at(v[2]), A, -1), big = 0.5 * Math.hypot(...cross(e, f));
    const up = unit([0, 1, 2].map((c) => N[3 * v[0] + c] + N[3 * v[1] + c] + N[3 * v[2] + c]) as V3);
    const spot = (): V3 => { let u = rnd(), w = rnd(); if (u + w > 1) { u = 1 - u; w = 1 - w; } return add(add(add(A, e, u), f, w), up, -0.01); };
    for (owed += big * ON_FACE * share; owed >= 1; owed--) {
      const from = spot();
      if (rnd() * 2 > thick(from)) continue;
      hair(from, add(unit(cross(up, any())), up, 0.05 + 0.5 * rnd() ** 2), up, long(FACE_MM), 2.2, 0.01, REACH);
    }
    for (few += big * LONG; few >= 1; few--) {
      const from = spot();
      hair(from, add(unit(cross(up, any())), up, 0.15), up, LONG_MM[0] + (LONG_MM[1] - LONG_MM[0]) * rnd() ** 2, 1.3, 0.03, inside(from) + REACH);
    }
  }
  // (the rim is round: the way up is that of the sheet farther in, past its shoulder)
  const beside = new Map<number, Set<number>>();
  for (const { c } of rim) beside.set(c, new Set());
  const inwards = (i: number, from: V3, along: V3): number => {
    const a = unit(along);
    let best = i, far = 0;
    for (const k of beside.get(i) ?? []) { const d = Math.hypot(...cross(add(at(k), from, -1), a)); if (d > far) { far = d; best = k; } }
    return best;
  };
  for (let t = 0; t + 2 < I.length; t += 3) for (let k = 0; k < 3; k++) {
    const set = beside.get(I[t + k]);
    if (set) set.add(I[t + ((k + 1) % 3)]).add(I[t + ((k + 2) % 3)]);
  }
  owed = rnd();
  for (const { a, b, c } of rim) {
    const A = at(a), along = add(at(b), A, -1), deep = inwards(c, A, along), up = unit([N[3 * deep], N[3 * deep + 1], N[3 * deep + 2]]), back = add(at(c), A, -1);
    let out = unit(cross(along, up));
    if (dot(out, back) > 0) out = [-out[0], -out[1], -out[2]];
    for (owed += Math.hypot(...along) * ROUND * share; owed >= 1; owed--) {
      // (a third out of the shoulder, the rest out of the side)
      const root = add(A, along, rnd()), much = thick(root), s = rnd() * 1.5 - 0.5;
      const from = s < 0 ? add(add(root, out, 2 * s * SHOULDER), up, RISE * Math.sqrt(Math.max(0, 1 - (1 + 2 * s) ** 2))) : add(add(root, up, -DEEP * s), out, OUT * Math.sqrt(Math.sin(Math.PI * s)) + 0.06 * rnd());
      if (rnd() * 1.4 > much) continue;
      // (the haze stands every way, even along the outline: a row of them side by side looks like eyelashes)
      const near = rnd() < CLOSE;
      hair(from, add(add(out, any(), near ? 2.6 : 1.9), up, s < 0 ? 0.45 : 0.1), up, long(near ? HAZE_MM : EDGE_MM) * (0.7 + 0.3 * much), near ? 7 : 3.5, -0.9, REACH - 0.2);
    }
  }
  return { positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array((p.length / 3) * 2), indices: new Uint32Array(index), material: 0 };
}
