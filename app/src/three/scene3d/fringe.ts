/**
 * The long fibres that stand out of a torn edge of washi: thin strips of the sheet's own paper, rooted a little inside the tear, that sink down on
 * what lies beside it. They are part of the sheet's front, so they have its colour and its light. Pure, seeded.
 */
import type { PaperTypeId } from '../../model/types';
import { mulberry32 } from '../material/noise';
import type { Tri2D } from './triangulate';
import type { Mesh3D } from './types';

export interface Fringe {
  /** Fibres per mm of tear, how long half of them get and how long any gets, how wide, mm. */
  perMm: number;
  midMm: number;
  mostMm: number;
  widthMm: number;
}
/** By eye beside torn washi; the other papers' fibres are too short to be a shape of their own. */
const FRINGE: Partial<Record<PaperTypeId, Fringe>> = { washi: { perMm: 2.6, midMm: 0.9, mostMm: 5, widthMm: 0.06 } };
export const fringeOf = (id: PaperTypeId): Fringe | undefined => FRINGE[id];

const STEPS = 7;

/**
 * `m` with the fibres on its front. `ground`: how high what it lies on is, at world x, y. `strength`: the piece's Edge fibres setting.
 * `only`: roots at world x, y that are torn (a fetched half is torn along one run of its outline only); without it the whole outline is.
 */
export function addFringe(m: Mesh3D, tri: Tri2D, q: Fringe, seed: number, strength: number, ground: (x: number, y: number) => number, only?: (x: number, y: number) => boolean): Mesh3D {
  const nb = tri.boundary.length / 2, r = mulberry32(seed), root = 0.35, P = m.position;
  // walk the outline; the paper lies on its left (a mirrored sheet: on its right)
  const pos: number[] = [], uv: number[] = [], mm: number[] = [], index: number[] = [];
  const first = P.length / 3;
  const a2 = (k: number): number => 2 * k;
  let turn = 0;
  for (let k = 0; k < nb; k++) turn += P[3 * tri.boundary[2 * k]] * P[3 * tri.boundary[2 * k + 1] + 1] - P[3 * tri.boundary[2 * k + 1]] * P[3 * tri.boundary[2 * k] + 1];
  const side = turn >= 0 ? 1 : -1;
  let due = -Math.log(1 - r());
  for (let k = 0; k < nb; k++) {
    const a = tri.boundary[2 * k], b = tri.boundary[2 * k + 1];
    const dx = P[3 * b] - P[3 * a], dy = P[3 * b + 1] - P[3 * a + 1], len = Math.hypot(dx, dy);
    if (!(len > 1e-6)) continue;
    let at = 0;
    while (at + due / (q.perMm * strength) < len) {
      at += due / (q.perMm * strength);
      due = -Math.log(1 - r());
      const t = at / len;
      if (only && !only(P[3 * a] + dx * t, P[3 * a + 1] + dy * t)) continue;
      const L = Math.min(q.mostMm, q.midMm * Math.exp(0.85 * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185307 * r()))), w = q.widthMm * (0.6 + 0.8 * r()) * 0.5;
      let dir = Math.atan2(-dx * side, dy * side) + (r() + r() + r() - 1.5) * 1.2, bend = ((r() + r() - 1) * 2.6) / STEPS;
      const step = (L + root) / STEPS;
      let x = P[3 * a] + dx * t - root * Math.cos(dir), y = P[3 * a + 1] + dy * t - root * Math.sin(dir);
      const z0 = P[3 * a + 2] + (P[3 * b + 2] - P[3 * a + 2]) * t + 0.01;
      const u = m.uv[a2(a)] + (m.uv[a2(b)] - m.uv[a2(a)]) * t, v = m.uv[a2(a) + 1] + (m.uv[a2(b) + 1] - m.uv[a2(a) + 1]) * t;
      const pu = m.paperMm[a2(a)] + (m.paperMm[a2(b)] - m.paperMm[a2(a)]) * t, pv = m.paperMm[a2(a) + 1] + (m.paperMm[a2(b) + 1] - m.paperMm[a2(a) + 1]) * t;
      const base = first + pos.length / 3;
      for (let s = 0; s <= STEPS; s++) {
        const f = s / STEPS, h = w * (1 - 0.7 * f), nx = -Math.sin(dir), ny = Math.cos(dir), out = Math.max(0, s * step - root) / Math.max(L, 1e-6);
        // (it comes out of the middle of the sheet and lies down)
        const z = Math.max(z0 * (1 - out) + (ground(x, y) + 0.03) * out, ground(x, y) + 0.02);
        pos.push(x + nx * h, y + ny * h, z, x - nx * h, y - ny * h, z);
        uv.push(u, v, u, v);
        mm.push(pu + s * step, pv + h, pu + s * step, pv - h);
        if (s < STEPS) {
          const o = base + 2 * s;
          index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
        }
        x += Math.cos(dir) * step;
        y += Math.sin(dir) * step;
        dir += bend;
        if (r() < 0.3) bend = -bend * 0.6;
      }
    }
    due -= (len - at) * q.perMm * strength;
  }
  const up = new Float32Array(pos.length);
  for (let i = 2; i < up.length; i += 3) up[i] = 1;
  return withFront(m, pos, up, uv, mm, index);
}

/** `m` with more on its front: positions, normals, uv, paper mm, and triangles that count on from its own vertices. */
export function withFront(m: Mesh3D, pos: readonly number[], up: ArrayLike<number>, uv: readonly number[], mm: readonly number[], index: readonly number[]): Mesh3D {
  if (!index.length) return m;
  const nv = pos.length / 3, front = m.groups[0];
  const join = (x: Float32Array, y: ArrayLike<number>): Float32Array => {
    const o = new Float32Array(x.length + y.length);
    o.set(x);
    o.set(y, x.length);
    return o;
  };
  const all = new Uint32Array(m.index.length + index.length), cut = front.start + front.count;
  all.set(m.index.subarray(0, cut));
  all.set(index, cut);
  all.set(m.index.subarray(cut), cut + index.length);
  return {
    ...m,
    position: join(m.position, pos), normal: join(m.normal, up), uv: join(m.uv, uv), paperMm: join(m.paperMm, mm), edgeMm: join(m.edgeMm, new Float32Array(nv)),
    index: all,
    groups: m.groups.map((g) => (g === front ? { ...g, count: g.count + index.length } : { ...g, start: g.start + index.length })),
  };
}
