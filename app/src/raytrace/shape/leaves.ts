/**
 * Doors that are cut INTO a card (an advent calendar), in a final picture. The knife went through everything at once: the card, its print and
 * every piece glued over the line. So the card is made first, whole and flat, as any card (fromScene3d); then all its bodies are cut along the
 * lines here, what lies inside a door is bent up at its hinge (doors.ts), and the cut paper gets its side.
 */
import type { RtMesh, RtScene } from '../scene';
import { sliced } from './doors';

export type P2 = [number, number];

/** Half the width of the cut a knife leaves, mm. */
export const KNIFE_MM = 0.06;
const ON = 2e-4;

/** A convex outline as half planes: inside where all of them are >= 0. Canvas axes, either way round. */
interface Side { a: P2; b: P2; at(x: number, y: number): number }
export function sidesOf(poly: readonly P2[]): Side[] {
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  return poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    if ((cx - a[0]) * nx + (cy - a[1]) * ny < 0) { nx = -nx; ny = -ny; }
    return { a, b, at: (x, y) => (x - a[0]) * nx + (y - a[1]) * ny };
  });
}

/** An outline with each side moved out by its number of mm (in: < 0). */
export function moved(poly: readonly P2[], by: readonly number[]): P2[] {
  const n = poly.length, lines = sidesOf(poly).map((s, i) => {
    const e = 1e-3, nx = (s.at(s.a[0] + e, s.a[1]) - s.at(s.a[0], s.a[1])) / e, ny = (s.at(s.a[0], s.a[1] + e) - s.at(s.a[0], s.a[1])) / e;
    return { nx, ny, c: nx * s.a[0] + ny * s.a[1] - by[i] };
  });
  return poly.map((_, i): P2 => {
    const p = lines[(i + n - 1) % n], q = lines[i], det = p.nx * q.ny - p.ny * q.nx;
    return [(p.c * q.ny - q.c * p.ny) / det, (p.nx * q.c - q.nx * p.c) / det];
  });
}

/** Only the points its triangles use. */
function compact(m: RtMesh, indices: readonly number[]): RtMesh {
  const to = new Map<number, number>(), index = new Uint32Array(indices.length);
  indices.forEach((v, i) => { let n = to.get(v); if (n === undefined) to.set(v, (n = to.size)); index[i] = n; });
  const pick = (a: Float32Array, k: number): Float32Array => { const o = new Float32Array(to.size * k); for (const [v, n] of to) for (let i = 0; i < k; i++) o[n * k + i] = a[v * k + i]; return o; };
  return { ...m, positions: pick(m.positions, 3), normals: pick(m.normals, 3), ...(m.uvs ? { uvs: pick(m.uvs, 2) } : {}), indices: index };
}

/** A mesh in two: what lies inside an outline, and the rest. */
export function parted(m: RtMesh, sides: readonly Side[]): { inside: RtMesh | null; rest: RtMesh | null } {
  const { positions: P, indices: I } = m, near: number[] = [], rest: number[] = [];
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of sides) { x0 = Math.min(x0, s.a[0]); x1 = Math.max(x1, s.a[0]); y0 = Math.min(y0, s.a[1]); y1 = Math.max(y1, s.a[1]); }
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [3 * I[t], 3 * I[t + 1], 3 * I[t + 2]];
    const off = Math.max(P[a], P[b], P[c]) <= x0 || Math.min(P[a], P[b], P[c]) >= x1 || Math.max(P[a + 1], P[b + 1], P[c + 1]) <= y0 || Math.min(P[a + 1], P[b + 1], P[c + 1]) >= y1;
    (off ? rest : near).push(I[t], I[t + 1], I[t + 2]);
  }
  if (!near.length) return { inside: null, rest: m };
  let cur: RtMesh = { ...m, indices: Uint32Array.from(near) };
  for (const s of sides) {
    // (points were only added at the end: the numbers in `rest` still hold)
    cur = sliced(cur, s.at, [0]);
    const { positions: Q, indices: J } = cur, keep: number[] = [];
    for (let t = 0; t < J.length; t += 3) {
      const [a, b, c] = [J[t], J[t + 1], J[t + 2]], x = (Q[3 * a] + Q[3 * b] + Q[3 * c]) / 3, y = (Q[3 * a + 1] + Q[3 * b + 1] + Q[3 * c + 1]) / 3;
      (s.at(x, y) >= 0 ? keep : rest).push(a, b, c);
    }
    cur = { ...cur, indices: Uint32Array.from(keep) };
  }
  return { inside: cur.indices.length ? compact(cur, [...cur.indices]) : null, rest: rest.length ? compact(cur, rest) : null };
}

/** The cut side of a sheet of paper: down from the edges of its face that lie on the outline. `out`: 1 for the piece inside it, -1 for the hole. */
export function cutSide(face: RtMesh, sides: readonly Side[], thick: number, out: 1 | -1, material: number): RtMesh | null {
  const { positions: P, indices: I } = face, pos: number[] = [], nor: number[] = [], index: number[] = [];
  for (const s of sides) {
    const long = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), dx = (s.b[0] - s.a[0]) / long, dy = (s.b[1] - s.a[1]) / long, e = 1e-3;
    const nx = -((s.at(s.a[0] + e, s.a[1]) - s.at(s.a[0], s.a[1])) / e) * out, ny = -((s.at(s.a[0], s.a[1] + e) - s.at(s.a[0], s.a[1])) / e) * out;
    const on = (v: number): boolean => Math.abs(s.at(P[3 * v], P[3 * v + 1])) < ON, far = (v: number): number => (P[3 * v] - s.a[0]) * dx + (P[3 * v + 1] - s.a[1]) * dy;
    for (let t = 0; t < I.length; t += 3) for (let c = 0; c < 3; c++) {
      const a = I[t + c], b = I[t + ((c + 1) % 3)];
      if (!on(a) || !on(b)) continue;
      // (a triangle outside a corner goes on along the line of the cut: only so far as the cut goes)
      const u = far(a), w = far(b), part = (q: number): number => (Math.min(long, Math.max(0, q)) - u) / (w - u), f = part(u), g = part(w), k = pos.length / 3;
      if (!(Math.abs((g - f) * (w - u)) > ON)) continue;
      for (const [h, z] of [[f, 0], [f, thick], [g, thick], [g, 0]]) { for (let i = 0; i < 3; i++) pos.push(P[3 * a + i] + (P[3 * b + i] - P[3 * a + i]) * h - (i === 2 ? z : 0)); nor.push(nx, ny, 0); }
      index.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  }
  return index.length ? { positions: Float32Array.from(pos), normals: Float32Array.from(nor), uvs: new Float32Array((pos.length / 3) * 2), indices: Uint32Array.from(index), material } : null;
}

/** The faces of paper in a finished scene, by their material: each has the back and the cut side of its sheet right after it (fromScene3d). */
function facesOf(rt: RtScene): Set<number> {
  const out = new Set<number>();
  for (let i = 1; i + 1 < rt.meshes.length; i++) {
    const { material: m, positions } = rt.meshes[i], next = rt.meshes[i + 1];
    if (next.material === m + 1 && next.positions === positions && !rt.materials[m].film) out.add(m);
  }
  return out;
}

export interface Leaf {
  /** The piece that swings, as the knife left it; its hinge side is not cut. */
  poly: readonly P2[];
  /** Which side of it (from corner i to the next) is the hinge. */
  hinge: number;
}

/**
 * Cuts the doors out of a finished flat scene. `rt` keeps the rest of the card; each leaf comes back as a scene of its own with the same
 * materials, still lying where it was.
 */
export function* cutOut(rt: RtScene, leaves: readonly Leaf[]): Generator<void, RtScene[]> {
  const out: RtScene[] = [], faces = facesOf(rt);
  for (const { poly, hinge } of leaves) {
    const wide = (by: number): number[] => poly.map((_, i) => (i === hinge ? 0 : by)), hole = sidesOf(moved(poly, wide(KNIFE_MM))), own = sidesOf(moved(poly, wide(-KNIFE_MM)));
    const cut = (s: readonly Side[]): Side[] => s.filter((_, i) => i !== hinge);
    const inside: RtMesh[] = [rt.meshes[0]], rest: RtMesh[] = [rt.meshes[0]];
    for (let i = 1; i < rt.meshes.length; i++) {
      const m = rt.meshes[i], mat = rt.materials[m.material];
      // (a cloud of wool is known by its box: it stays whole, on the side its middle is)
      if (mat.matter === 'wool') {
        let x = 0, y = 0;
        for (let k = 0; k < m.positions.length; k += 3) { x += m.positions[k]; y += m.positions[k + 1]; }
        (own.every((s) => s.at((3 * x) / m.positions.length, (3 * y) / m.positions.length) > 0) ? inside : rest).push(m);
        continue;
      }
      const a = parted(m, hole);
      if (a.rest) rest.push(a.rest);
      if (!a.inside) continue;
      const b = parted(a.inside, own).inside;
      if (b) inside.push(b);
      if (!faces.has(m.material)) continue;
      const side = a.rest && cutSide(a.rest, cut(hole), mat.thicknessMm, -1, m.material + 2), edge = b && cutSide(b, cut(own), mat.thicknessMm, 1, m.material + 2);
      if (side) rest.push(side);
      if (edge) inside.push(edge);
    }
    rt.meshes = rest;
    out.push({ ...rt, meshes: inside, materials: [...rt.materials] });
    yield;
  }
  return out;
}
