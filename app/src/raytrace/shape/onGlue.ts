/**
 * What lies on glue, for the final picture. A bead is laid with a flat top (that is where the scene puts whatever comes on it) and then
 * drawn up into a dome (matter/bead.ts). So the dome came up through what was on it: glitter poured into wet glue was drowned in it.
 * Paper presses the glue flat: under it the dome stays as low as the paper. A film (loose glitter) rides up on the dome.
 */
import { finish } from '../../util/steps';
import type { RtMesh } from '../scene';

const CELL_MM = 0.25;
/** So far a thing stays clear of the glue, mm. */
const CLEAR_MM = 0.02;
/** A film's mesh is wider than the dome is round: its straight edges would cut into it. */
const OVER_MM = 0.05;

interface Field { x0: number; y0: number; w: number; h: number; z: Float32Array }
/** What the dome added to a bead, over the card. NaN: no glue there. */
export interface Rise { field: Field; box: [number, number, number, number] }

const boxOf = (P: Float32Array, n = P.length): [number, number, number, number] => {
  const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = 0; k < n; k += 3) { b[0] = Math.min(b[0], P[k]); b[1] = Math.min(b[1], P[k + 1]); b[2] = Math.max(b[2], P[k]); b[3] = Math.max(b[3], P[k + 1]); }
  return b;
};
const field = (b: readonly number[]): Field => {
  const w = Math.ceil((b[2] - b[0]) / CELL_MM) + 2, h = Math.ceil((b[3] - b[1]) / CELL_MM) + 2;
  return { x0: b[0], y0: b[1], w, h, z: new Float32Array(w * h).fill(NaN) };
};

/** Writes a value of the mesh's points into the cells its triangles cover; where two meet, `pick` decides. */
function* paint(f: Field, P: Float32Array, I: Uint32Array, count: number, of: (i: number) => number, pick: (a: number, b: number) => number): Generator<void, void> {
  for (let t = 0; t < count; t += 3) {
    if (t % 30000 === 29997) yield;
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
    const ax = (P[3 * a] - f.x0) / CELL_MM, ay = (P[3 * a + 1] - f.y0) / CELL_MM, bx = (P[3 * b] - f.x0) / CELL_MM, by = (P[3 * b + 1] - f.y0) / CELL_MM, cx = (P[3 * c] - f.x0) / CELL_MM, cy = (P[3 * c + 1] - f.y0) / CELL_MM;
    const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(det) < 1e-9) continue;
    const i1 = Math.min(f.w - 1, Math.floor(Math.max(ax, bx, cx))), j1 = Math.min(f.h - 1, Math.floor(Math.max(ay, by, cy)));
    for (let j = Math.max(0, Math.ceil(Math.min(ay, by, cy))); j <= j1; j++) for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= i1; i++) {
      const u = ((bx - i) * (cy - j) - (by - j) * (cx - i)) / det, v = ((cx - i) * (ay - j) - (cy - j) * (ax - i)) / det;
      if (u < -1e-4 || v < -1e-4 || u + v > 1 + 1e-4) continue;
      const k = j * f.w + i, z = u * of(a) + v * of(b) + (1 - u - v) * of(c);
      f.z[k] = Number.isNaN(f.z[k]) ? z : pick(f.z[k], z);
    }
  }
}

/** Between the cells that have a value; `none` where there is none near. */
function read(f: Field, x: number, y: number, none: number, all = false): number {
  const fx = (x - f.x0) / CELL_MM, fy = (y - f.y0) / CELL_MM, i = Math.floor(fx), j = Math.floor(fy);
  let s = 0, n = 0;
  for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
    const p = i + a, q = j + b;
    if (p < 0 || q < 0 || p >= f.w || q >= f.h) continue;
    const v = f.z[q * f.w + p], k = (a ? fx - i : 1 - fx + i) * (b ? fy - j : 1 - fy + j) + 1e-6;
    if (!Number.isNaN(v)) { s += k * v; n += k; }
    else if (all) return none;
  }
  return n > 0 ? s / n : none;
}

/**
 * The domed bead, kept under `over` (the undersides of the paper and the things on it), and what the dome added. `flat`: the bead before
 * the dome; `top`: indices of its upper side, first in the mesh. `true_`: the bead has its true heights (the glue gun study's): only what
 * is quite under the paper is kept down, so that the roll beside a pressed piece stands against the paper's side.
 */
export const pressed = (...a: Parameters<typeof pressedSteps>): { bead: RtMesh; rise: Rise } => finish(pressedSteps(...a));
/** pressed() in small parts. */
export function* pressedSteps(flat: RtMesh, bead: RtMesh, top: number, over: readonly RtMesh[], true_ = false): Generator<void, { bead: RtMesh; rise: Rise }> {
  const box = boxOf(bead.positions), F = flat.positions, n = F.length / 3;
  let P = bead.positions, uvs = bead.uvs;
  const on = over.filter((m) => { const b = boxOf(m.positions); return b[0] < box[2] && box[0] < b[2] && b[1] < box[3] && box[1] < b[3]; });
  if (on.length) {
    const lid = field(box);
    for (const m of on) yield* paint(lid, m.positions, m.indices, m.indices.length, (i) => m.positions[3 * i + 2], Math.min);
    P = P.slice();
    uvs = uvs?.slice();
    for (let i = 0; i < n; i++) {
      const up = P[3 * i + 2] - F[3 * i + 2];
      if (!(up > 0)) continue;
      const low = Math.max(0, Math.min(up, read(lid, P[3 * i], P[3 * i + 1], Infinity, true_) - CLEAR_MM - F[3 * i + 2]));
      P[3 * i + 2] = F[3 * i + 2] + low;
      if (uvs) uvs[2 * i] -= up - low;
    }
  }
  const f = field(box);
  yield;
  yield* paint(f, P, bead.indices, top, (i) => P[3 * i + 2] - F[3 * i + 2], Math.max);
  return { bead: on.length ? { ...bead, positions: P, uvs } : bead, rise: { field: f, box } };
}

/** How high the tops of `things` are over a part of the card (`P`: points in it, and `pad` mm round them); the table (0) where there are none. */
export const topOf = (...a: Parameters<typeof topOfSteps>): ((x: number, y: number) => number) => finish(topOfSteps(...a));
/** topOf() in small parts. */
export function* topOfSteps(things: readonly RtMesh[], P: Float32Array, pad: number): Generator<void, (x: number, y: number) => number> {
  const b = boxOf(P), box = [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad], f = field(box);
  for (const m of things) yield* paint(f, m.positions, m.indices, m.indices.length, (i) => m.positions[3 * i + 2], Math.max);
  return (x, y) => read(f, x, y, 0);
}

/** A film laid on glue, up on its domes. The same mesh when it touches none. */
export function lifted(film: RtMesh, rises: readonly Rise[]): RtMesh {
  const b = boxOf(film.positions), here = rises.filter((r) => b[0] < r.box[2] && r.box[0] < b[2] && b[1] < r.box[3] && r.box[1] < b[3]);
  if (!here.length) return film;
  const up = (x: number, y: number): number => { let z = 0; for (const r of here) z = Math.max(z, read(r.field, x, y, 0)); return z; };
  const positions = film.positions.slice(), normals = film.normals.slice(), e = 2 * CELL_MM;
  for (let k = 0; k < positions.length; k += 3) {
    const x = positions[k], y = positions[k + 1], z = up(x, y);
    if (!(z > 0)) continue;
    positions[k + 2] += z + OVER_MM;
    const nz = Math.max(0.05, normals[k + 2]), sx = -normals[k] / nz + (up(x + e, y) - up(x - e, y)) / (2 * e), sy = -normals[k + 1] / nz + (up(x, y + e) - up(x, y - e)) / (2 * e), l = 1 / Math.hypot(sx, sy, 1);
    if (normals[k + 2] > 0) { normals[k] = -sx * l; normals[k + 1] = -sy * l; normals[k + 2] = l; }
  }
  return { ...film, positions, normals };
}
