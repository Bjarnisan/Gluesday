/**
 * A pom-pom for the tracer (its shape: craftbox/pompom.ts, three/scene3d/pom.ts). A ray meets a face from one side only, so every fibre
 * and strip gets a second face behind the first. Light goes through the fur and comes out as its own deep colour: that is the glow of a
 * real one on the side of the lamp. The film mirrors in its dye. All in a few shades, for no two fibres are quite alike.
 */
import { toneOf } from '../../craftbox/pompom';
import { finish } from '../../util/steps';
import type { Solid3D } from '../../three/scene3d';
import type { RtMaterial, RtMesh, V3 } from '../scene';

/** From the middle of a strip to each of its faces, mm. */
const HALF = { fur: 0.004, film: 0.008 } as const;
const SHADES = 6;
/** Fibres that fire was at, by how black they are: the top of each shade as it is kept (craftbox/pompom.ts toneOf). */
const SINGED = [0.53, 0.64, 0.75, 0.84];

/** `m` with a face on each side. Positions and normals as the tracer has them (y down). */
export function bothSides(positions: Float32Array, index: Uint32Array, half: number): Pick<RtMesh, 'positions' | 'normals' | 'indices'> {
  const n = positions.length, face = new Float32Array(n), p = new Float32Array(2 * n), q = new Float32Array(2 * n), out = new Uint32Array(2 * index.length);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [3 * index[t], 3 * index[t + 1], 3 * index[t + 2]];
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
    // (the two halves of a twisted strip share their corners: their mean)
    for (const k of [a, b, c]) { face[k] += x / l; face[k + 1] += y / l; face[k + 2] += z / l; }
  }
  for (let k = 0; k < n; k += 3) {
    const l = Math.hypot(face[k], face[k + 1], face[k + 2]) || 1;
    for (let o = 0; o < 3; o++) {
      const v = face[k + o] / l;
      q[k + o] = v;
      q[n + k + o] = -v;
      p[k + o] = positions[k + o] + v * half;
      p[n + k + o] = positions[k + o] - v * half;
    }
  }
  out.set(index);
  for (let t = 0; t < index.length; t += 3) out.set([index[t] + n / 3, index[t + 2] + n / 3, index[t + 1] + n / 3], index.length + t);
  return { positions: p, normals: q, indices: out };
}

/** One fibre is lighter than the pile it makes: light goes from fibre to fibre and loses some at each. */
export const pileOf = (c: V3, up = 1.9): V3 => { const most = Math.max(c[0], c[1], c[2], 0.01), k = Math.min(up, (0.93 / most) ** 0.85); return c.map((v) => v * k) as V3; };

/** The dye of the film, linear: what it mirrors is its own colour, a very little of it white. */
function dyeOf(c: V3): V3 {
  const most = Math.max(c[0], c[1], c[2], 0.02), full = 0.35 + 0.65 * Math.min(1, most * 1.6);
  return c.map((v) => Math.min(0.95, full * (0.96 * (v / most) + 0.022))) as V3;
}

/** Cotton wool: white fibres that take next to nothing of the light. What falls on the wad goes from fibre to fibre and comes out beside it, so it has no hard shade. */
function woolLooks(part: 'inside' | 'fur' | 'film', color: V3, tone: number): RtMaterial {
  const c = color.map((v) => Math.min(0.9, 0.91 * v * tone)) as V3;
  return part === 'inside' ? { color: c, transmit: 0, thicknessMm: 1, roughness: 1, f0: 0, tooth: 0 } : { color: c, transmit: 0.5, thicknessMm: 2 * HALF.fur, roughness: 1, f0: 0, tooth: 0 };
}

export function pomLooks(part: 'inside' | 'fur' | 'film', color: V3, tone: number): RtMaterial {
  // (a few fibres lie alone, light goes through them once: fine specks of a paler shade of the dye all over the ball)
  const pile = pileOf(color), c = (tone > 1.4 ? pile.map((v) => Math.min(0.95, 1.05 * v ** 0.6)) : pile.map((v) => Math.min(0.95, v * tone))) as V3;
  if (part === 'inside') return { color: pileOf(color), transmit: 0, thicknessMm: 1, roughness: 0.9, f0: 0, tooth: 0 };
  if (part === 'fur') return { color: c, transmit: 0.58, thicknessMm: 2 * HALF.fur, roughness: 0.7, f0: 0, tooth: 0 };
  return { color: dyeOf(color).map((v) => Math.min(0.97, 0.62 * v * tone)) as V3, transmit: 0, thicknessMm: 2 * HALF.film, roughness: 0.015 + 0.03 * tone, f0: 0.04, tooth: 0, metal: 0.94 };
}

/** The part as meshes, one for each shade; `positions` and `normals` as the tracer has them. */
export const pomMeshes = (...a: Parameters<typeof pomMeshesSteps>): RtMesh[] => finish(pomMeshesSteps(...a));
export function* pomMeshesSteps(s: Solid3D, positions: Float32Array, normals: Float32Array, add: (m: RtMaterial) => number): Generator<void, RtMesh[]> {
  const { part, shade, wool, burnt } = s.pom!, color = [...s.color] as V3, index = s.mesh.index, looks = wool ? woolLooks : pomLooks, whole = wool ? 3 : SHADES, low = burnt ? SINGED : [], shades = whole + low.length;
  if (part === 'inside' && !burnt) return [{ positions, normals, indices: index, material: add(looks(part, color, 1)) }];
  let least = Infinity, most = -Infinity;
  for (let i = 0; i < shade.length; i += 2) { if (shade[i] >= (low.at(-1) ?? 0)) { least = Math.min(least, shade[i]); most = Math.max(most, shade[i]); } }
  // (singed fibres first, in shades of their own)
  const of = (v: number): number => { const k = low.findIndex((top) => v < top); return k >= 0 ? k : low.length + Math.min(whole - 1, Math.floor((whole * (v - least)) / (most - least || 1))); };
  const toneIn = (k: number): number => (k < low.length ? toneOf(low[k] - 0.07) : least + ((k - low.length + 0.5) / whole) * (most - least));
  const lists: number[][] = Array.from({ length: shades }, () => []);
  for (let t = 0; t < index.length; t += 3) lists[of(shade[2 * index[t]])].push(index[t], index[t + 1], index[t + 2]);
  const out: RtMesh[] = [];
  for (const [k, list] of lists.entries()) {
    if (!list.length) continue;
    yield;
    if (part === 'inside') {
      const look = looks(part, color, 1);
      out.push({ positions, normals, indices: Uint32Array.from(list), material: add({ ...look, color: look.color.map((v) => v * Math.min(1, toneIn(k))) as V3 }) });
      continue;
    }
    // (only the corners this shade uses)
    const at = new Map<number, number>(), p: number[] = [], ix = new Uint32Array(list.length);
    list.forEach((v, i) => {
      let j = at.get(v);
      if (j === undefined) { at.set(v, (j = at.size)); p.push(positions[3 * v], positions[3 * v + 1], positions[3 * v + 2]); }
      ix[i] = j;
    });
    yield;
    out.push({ ...bothSides(Float32Array.from(p), ix, HALF[part]), material: add(looks(part, color, toneIn(k))) });
  }
  return out;
}
