/**
 * Bounding volume hierarchy for the WebGPU tracer: binned surface-area heuristic, built on the CPU.
 *
 * GPU node = 16 x 32 bit, both children inline: [min0.xyz, ref0, max0.xyz, count0, min1.xyz, ref1, max1.xyz, count1].
 * count > 0: leaf, ref = first triangle (in `order`); count = 0: inner node, ref = node index.
 */
import { areaOf, Binned } from './binned';

export interface Bvh {
  nodes: ArrayBuffer;
  nodeCount: number;
  /** Triangle order: new position -> input triangle. */
  order: Uint32Array;
  depth: number;
}

const LEAF = 2;
const MAX_LEAF = 8;
/** The WGSL traversal stack holds 48 entries; past this depth ranges are simply halved, which bounds the rest. */
const SAH_DEPTH = 26;

/** `verts`: 9 floats per triangle. `bare`: only the order is wanted (pack.ts: which of two faces at the very same height counts), the nodes stay empty. */
export function buildBvh(verts: Float32Array, count: number, bare = false): Bvh {
  const tris = new Binned(count), { box } = tris;
  for (let i = 0; i < count; i++) tris.put(i, i, verts);
  const nodes = new ArrayBuffer((bare ? 1 : Math.max(1, count)) * 64);
  const f = new Float32Array(nodes);
  const u = new Uint32Array(nodes);
  let nodeCount = 1;
  let maxDepth = 0;

  /** Partitions [s, e); returns the middle, or -1 for a leaf. */
  const split = (s: number, e: number, depth: number): number => {
    const n = e - s;
    if (n <= LEAF) return -1;
    if (depth >= SAH_DEPTH) return n <= MAX_LEAF ? -1 : (s + e) >> 1;
    tris.look(s, e);
    tris.best(s, e);
    if (n <= MAX_LEAF && !(tris.cost + areaOf(box) < areaOf(box) * n)) return -1;
    return tris.axis < 0 ? (s + e) >> 1 : tris.part(s, e);
  };

  const writeChild = (node: number, side: number, s: number, e: number, ref: number, leaf: boolean): void => {
    if (bare) return;
    tris.look(s, e);
    const o = node * 16 + side * 8;
    // an empty child is a point far away: no ray enters it
    for (let c = 0; c < 3; c++) { f[o + c] = s < e ? box[c] : 1e30; f[o + 4 + c] = s < e ? box[3 + c] : 1e30; }
    u[o + 3] = ref;
    u[o + 7] = leaf ? e - s : 0;
  };

  const rootMid = split(0, count, 0);
  if (rootMid < 0) {
    writeChild(0, 0, 0, count, 0, true);
    writeChild(0, 1, 0, 0, 0, false);
    return { nodes: nodes.slice(0, 64), nodeCount: 1, order: tris.order(), depth: 1 };
  }
  const stack: { node: number; s: number; mid: number; e: number; depth: number }[] = [{ node: 0, s: 0, mid: rootMid, e: count, depth: 1 }];
  while (stack.length) {
    const { node, s, mid, e, depth } = stack.pop()!;
    maxDepth = Math.max(maxDepth, depth);
    for (let side = 0; side < 2; side++) {
      const a = side ? mid : s, b = side ? e : mid;
      const m = split(a, b, depth);
      if (m < 0) writeChild(node, side, a, b, a, true);
      else {
        const child = nodeCount++;
        writeChild(node, side, a, b, child, false);
        stack.push({ node: child, s: a, mid: m, e: b, depth: depth + 1 });
      }
    }
  }
  return { nodes: nodes.slice(0, nodeCount * 64), nodeCount, order: tris.order(), depth: maxDepth };
}
