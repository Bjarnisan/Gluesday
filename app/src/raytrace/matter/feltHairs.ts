/**
 * The hairs of felt (the paper 'felt') in photo quality: it is a mat of fibres, so its face is rough with loose ends that catch the lamp, and its
 * cut edge is no line but a fuzz. Thin ribbons laid over the face of the piece and out from round its outline; the piece itself is a sheet as any.
 */
import { mulberry32 } from '../../util/random';
import type { RtMesh } from '../scene';

type V3 = [number, number, number];

/** The loose hairs only: the mat they come out of is the material (matter/table.ts 'felted'). On a square mm of the face, and along a mm of the outline;
 *  how long, mm (most are the short end of it, a few along the outline much longer); how wide at the root. */
const ON_FACE = 1.6, ROUND = 45, FACE_MM = [0.25, 1.5] as const, EDGE_MM = [0.25, 0.8] as const, LONG_MM = [0.9, 1.5] as const, LONG_SHARE = 0.025, WIDE = 0.08;
/** The cut side is the same mat as the face: short fibres lying flat on it, this many along a mm of the outline, and how long. */
const SIDE = 40, SIDE_MM = [0.25, 0.8] as const;
/** How deep below the face the outline's hairs come out, mm. */
const DEEP = 0.7;
const add = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** `face`: the upper face of the piece as it is traced. The same every time for a seed. */
export function feltHairs(face: Pick<RtMesh, 'positions' | 'normals' | 'indices'>, seed: number): RtMesh {
  const { positions: P, normals: N, indices: I } = face, rnd = mulberry32(seed), p: number[] = [], n: number[] = [], index: number[] = [];
  const at = (i: number): V3 => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
  // (no two places have alike many: slow waves over the piece, 0..2)
  const turn = [rnd(), rnd(), rnd(), rnd()].map((v) => v * 2 * Math.PI);
  const thick = (q: V3): number => 1 + Math.sin(q[0] * 1.9 + turn[0]) * Math.sin(q[1] * 1.6 + turn[1]) * 0.6 + Math.sin((q[0] + q[1]) * 0.8 + turn[2]) * Math.sin((q[0] - q[1]) * 1.1 + turn[3]) * 0.4;
  const hair = (from: V3, way: V3, up: V3, long: number): void => {
    // (bent a little on its way, and turned about its own length however it happens to lie)
    const bend: V3 = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], mid = add(from, way, long / 2), tip = add(mid, unit(add(way, bend, 0.9)), long / 2);
    const side = unit(add(cross(way, up), bend, 0.6)), turned = unit(cross(side, way)), first = p.length / 3;
    // (lit as the mat is: a ribbon seen edge on to the lamp was a dark stroke on it)
    const lit = unit(add(up, turned, 0.25));
    for (const [q, w] of [[from, WIDE], [mid, WIDE * 0.7], [tip, WIDE * 0.25]] as const) {
      for (const k of [-0.5, 0.5]) { p.push(...add(q, side, k * w)); n.push(...lit); }
    }
    for (const j of [first, first + 2]) index.push(j, j + 1, j + 3, j, j + 3, j + 2);
  };
  const key = (i: number): string => `${Math.round(P[3 * i] * 500)},${Math.round(P[3 * i + 1] * 500)}`;
  const edges = new Map<string, { a: number; b: number; c: number; times: number }>();
  let owed = rnd();
  for (let t = 0; t + 2 < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]], A = at(v[0]), e = add(at(v[1]), A, -1), f = add(at(v[2]), A, -1), up = unit([N[3 * v[0]], N[3 * v[0] + 1], N[3 * v[0] + 2]]);
    for (owed += 0.5 * Math.hypot(...cross(e, f)) * ON_FACE; owed >= 1; owed--) {
      let u = rnd(), w = rnd();
      if (u + w > 1) { u = 1 - u; w = 1 - w; }
      const from = add(add(add(A, e, u), f, w), up, -0.02), flat = unit(cross(up, [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]));
      if (rnd() * 2 > thick(from)) continue;
      hair(from, unit(add(flat, up, 0.03 + 0.4 * rnd() ** 3)), up, FACE_MM[0] + (FACE_MM[1] - FACE_MM[0]) * rnd() ** 2);
    }
    for (let k = 0; k < 3; k++) {
      const a = v[k], b = v[(k + 1) % 3], x = key(a), y = key(b), id = x < y ? `${x};${y}` : `${y};${x}`, was = edges.get(id);
      if (was) was.times++;
      else edges.set(id, { a, b, c: v[(k + 2) % 3], times: 1 });
    }
  }
  owed = rnd();
  for (const { a, b, c, times } of edges.values()) {
    if (times !== 1) continue;
    const A = at(a), along = add(at(b), A, -1), up = unit([N[3 * a], N[3 * a + 1], N[3 * a + 2]]);
    let out = unit(cross(along, up));
    const back = add(at(c), A, -1);
    if (out[0] * back[0] + out[1] * back[1] + out[2] * back[2] > 0) out = [-out[0], -out[1], -out[2]];
    for (owed += Math.hypot(...along) * ROUND; owed >= 1; owed--) {
      const from = add(add(add(A, along, rnd()), up, -DEEP * rnd()), out, -0.06), much = thick(from), [lo, hi] = rnd() < LONG_SHARE ? LONG_MM : EDGE_MM;
      if (rnd() * 1.4 > much) continue;
      hair(from, unit(add(add(out, [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], 2.2), up, 0.1)), up, (lo + (hi - lo) * rnd() ** 2) * (0.6 + 0.4 * much));
    }
  }
  // (the side: fibres that lie on it every way, a little proud of it, lit as it is)
  owed = rnd();
  for (const { a, b, c, times } of edges.values()) {
    if (times !== 1) continue;
    const A = at(a), along = add(at(b), A, -1), up = unit([N[3 * a], N[3 * a + 1], N[3 * a + 2]]), back = add(at(c), A, -1);
    let out = unit(cross(along, up));
    if (out[0] * back[0] + out[1] * back[1] + out[2] * back[2] > 0) out = [-out[0], -out[1], -out[2]];
    for (owed += Math.hypot(...along) * SIDE; owed >= 1; owed--) {
      const from = add(add(add(A, along, rnd()), up, -DEEP * rnd()), out, 0.01 + 0.05 * rnd()), turn = rnd() * 2 * Math.PI;
      const way = unit(add(add(add([0, 0, 0], unit(along), Math.cos(turn)), up, 0.6 * Math.sin(turn)), out, 0.25 * rnd()));
      hair(from, way, out, SIDE_MM[0] + (SIDE_MM[1] - SIDE_MM[0]) * rnd() ** 2);
    }
  }
  return { positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array((p.length / 3) * 2), indices: new Uint32Array(index), material: 0 };
}
