/**
 * The sheets of a scene as the graphics card reads them: triangles in the order of their search tree. Nothing of the page or the graphics
 * card in here: a photo has it done by a worker (photo/heavy.ts), the live view does it on the spot.
 */
import { buildBvh } from './bvh';
import type { Way } from './search';
import { buildWide } from './wide';
import { flatten, type FlatScene, type RtMesh, type RtScene } from './scene';

export interface PackedSheets {
  nodes: ArrayBuffer;
  tris: Float32Array<ArrayBuffer>;
  attrs: Float32Array<ArrayBuffer>;
  count: number;
  nodeCount: number;
  depth: number;
  /** The highest point, at least 1 mm. */
  topMm: number;
  flattenMs: number;
  bvhMs: number;
}

/** Turns every triangle so that cross(b - a, c - a) points the way its vertex normals do: faces are one-sided. */
export function turnOutward(f: FlatScene): void {
  const swap = (a: Float32Array, i: number, j: number, n: number): void => { for (let c = 0; c < n; c++) { const t = a[i + c]; a[i + c] = a[j + c]; a[j + c] = t; } };
  const v = f.verts, n = f.normals;
  for (let t = 0; t < f.count; t++) {
    const o = t * 9;
    const ax = v[o + 3] - v[o], ay = v[o + 4] - v[o + 1], az = v[o + 5] - v[o + 2];
    const bx = v[o + 6] - v[o], by = v[o + 7] - v[o + 1], bz = v[o + 8] - v[o + 2];
    const d = (ay * bz - az * by) * (n[o] + n[o + 3] + n[o + 6]) + (az * bx - ax * bz) * (n[o + 1] + n[o + 4] + n[o + 7]) + (ax * by - ay * bx) * (n[o + 2] + n[o + 5] + n[o + 8]);
    if (d >= 0) continue;
    swap(v, o + 3, o + 6, 3);
    swap(n, o + 3, o + 6, 3);
    swap(f.uvs, t * 6 + 2, t * 6 + 4, 2);
  }
}

/** `flags`: what is added to the material number of every triangle, by material. */
export function packSheets(meshes: RtMesh[], flags: ArrayLike<number>, way: Way = 'new'): PackedSheets {
  const t0 = performance.now();
  const flat = flatten({ meshes } as RtScene); // (it reads nothing else)
  const t1 = performance.now();
  // (which of two faces at the very same height counts goes by the order of the older tree, so that every card looks as it did)
  const two = buildBvh(flat.verts, flat.count, way === 'new'), rank = new Uint32Array(flat.count);
  for (let i = 0; i < flat.count; i++) rank[two.order[i]] = i;
  turnOutward(flat);
  const bvh = way === 'new' ? buildWide(flat.verts, flat.count) : two;
  const t2 = performance.now();

  const tris = new Float32Array(Math.max(1, flat.count) * 12);
  const triU = new Uint32Array(tris.buffer);
  const attrs = new Float32Array(Math.max(1, flat.count) * 16);
  for (let i = 0; i < flat.count; i++) {
    const s = bvh.order[i];
    const v = s * 9, o = i * 12, a = i * 16, q = s * 6;
    for (let c = 0; c < 3; c++) {
      tris[o + c] = flat.verts[v + c];
      tris[o + 4 + c] = flat.verts[v + 3 + c] - flat.verts[v + c];
      tris[o + 8 + c] = flat.verts[v + 6 + c] - flat.verts[v + c];
      attrs[a + c] = flat.normals[v + c];
      attrs[a + 4 + c] = flat.normals[v + 3 + c];
      attrs[a + 8 + c] = flat.normals[v + 6 + c];
    }
    triU[o + 3] = flat.material[s] + flags[flat.material[s]];
    triU[o + 7] = rank[s];
    attrs[a + 3] = flat.uvs[q];
    attrs[a + 7] = flat.uvs[q + 1];
    attrs[a + 11] = flat.uvs[q + 2];
    attrs[a + 12] = flat.uvs[q + 3];
    attrs[a + 13] = flat.uvs[q + 4];
    attrs[a + 14] = flat.uvs[q + 5];
  }
  let topMm = 1;
  for (let i = 2; i < flat.verts.length; i += 3) if (flat.verts[i] > topMm) topMm = flat.verts[i];
  return { nodes: bvh.nodes instanceof ArrayBuffer ? bvh.nodes : bvh.nodes.buffer, tris, attrs, count: flat.count, nodeCount: bvh.nodeCount, depth: bvh.depth, topMm, flattenMs: t1 - t0, bvhMs: t2 - t1 };
}
