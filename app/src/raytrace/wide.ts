/**
 * The search tree the graphics card walks: up to four children a node, 64 bytes for all of them, where the tree of bvh.ts takes 64 for two.
 * A ray has to fetch about a third as much memory on its way, and memory is what a graphics chip without a memory of its own waits for.
 *
 * WHICH WAY PAPER LOOKS. Faces are one-sided (shaders.ts STARTING RAYS): a ray on its way up meets only faces that look down. A card is
 * hundreds of sheets lying on each other whose tops all look up and whose undersides all look down, so tops, undersides and cut sides
 * are three trees under one root, and every child says how steep its faces are at most: light on its way up from a sheet passes by all
 * the tops at once, the sheet it comes from first of all.
 *
 * THE SAME PICTURE. The nearest face is the nearest one in any tree. Where two lie at the very same height the lower number counts, and which
 * of two films is met first hangs on it, so each triangle keeps the number it has in the tree of bvh.ts (`rank`), wherever it is stored here.
 *
 * NODE = 16 x 32 bit: lowest corner (3 floats), the steps of the boxes as powers of two (3 x 8 bit exponents); lowest x, y, z of the four children
 * in such steps (3 x 4 x 8 bit), 4 x 8 bit `lean`; highest x, y, z, one spare; 4 references.
 * A reference: highest bit set: a leaf, 3 bits for how many triangles less one, 28 for the first; else the number of a node. A place with no
 * child has a box turned inside out, which no ray is ever in, and a leaf behind it: never the root, or a search could go round for ever, and
 * Windows would restart the graphics driver.
 */

import { areaOf, Binned } from './binned';

export interface Wide {
  nodes: Uint32Array<ArrayBuffer>;
  nodeCount: number;
  /** Triangle order: new position -> input triangle. */
  order: Uint32Array;
  depth: number;
}

/** So many levels the walk in search.ts has room for: it remembers one number a level. (A tree of a card is 8 to 17 deep.) */
export const STACK = 24;
const LEAF = 2, MAX_LEAF = 8;
/** What a step down the tree costs against testing one triangle. */
const STEP = 1;
/** Boxes are this much larger than what is in them, mm: more than a sum of 32-bit floats is ever wrong by, on a table 2 m wide. */
const PAD = 1e-3;
/** Reference of a place with no child. */
export const EMPTY = 0x80000000;
/** Slope that `lean` = 127 stands for. */
export const LEAN = 2;
/** Faces steeper than this go with the cut sides. (Measured on five cards, triangles and nodes a ray fetches: at 1.5 a tenth to a third more, at 0.02 a tenth.) */
const SIDE = 0.1;

/** `verts`: 9 floats per triangle, turned so that cross(b - a, c - a) points outward. */
export function buildWide(verts: Float32Array, count: number): Wide {
  for (let depth = 40; ; depth--) {
    const w = attempt(verts, count, depth);
    if (w.depth <= STACK || depth < 4) return w;
  }
}

function attempt(verts: Float32Array, count: number, sahDepth: number): Wide {
  // (each triangle with its slope; those that look up first, then those that look down, then the cut sides)
  const slope = new Float32Array(count), kind = new Uint8Array(count), tris = new Binned(count);
  let used = 0;
  for (let i = 0; i < count; i++) {
    const o = i * 9;
    const ax = verts[o + 3] - verts[o], ay = verts[o + 4] - verts[o + 1], az = verts[o + 5] - verts[o + 2];
    const bx = verts[o + 6] - verts[o], by = verts[o + 7] - verts[o + 1], bz = verts[o + 8] - verts[o + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, flat = Math.hypot(nx, ny);
    // (a sliver has a direction that is mostly rounding: it counts as one that may look any way)
    const long = Math.max(ax * ax + ay * ay + az * az, bx * bx + by * by + bz * bz), s = Math.hypot(flat, nz) > 1e-4 * long ? flat / Math.abs(nz) : Infinity;
    slope[i] = nz < 0 ? -Math.max(s, 1e-9) : s; // (never -0: a flat underside would count as a top)
    kind[i] = s < SIDE ? (nz > 0 ? 0 : 1) : 2;
  }
  const ends = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < count; i++) if (kind[i] === k) tris.put(used++, i, verts, slope[i]);
    ends[k] = used;
  }

  // ---- a tree of two, by the surface-area rule
  const most = Math.max(1, 2 * count + 8), box = new Float32Array(most * 6), left = new Int32Array(most), right = new Int32Array(most), first = new Uint32Array(most), many = new Uint32Array(most), up = new Float32Array(most), down = new Float32Array(most);
  let made = 0;

  /** Makes the node for places s to e; returns the middle if it is to be cut, or -1. */
  const cut = (node: number, s: number, e: number, depth: number): number => {
    const n = e - s, o = node * 6;
    tris.look(s, e);
    for (let c = 0; c < 6; c++) box[o + c] = tris.box[c];
    // (how steep they are at most, if all look up, or all down; Infinity: some do and some do not)
    up[node] = tris.least >= 0 ? tris.most : Infinity;
    down[node] = tris.most < 0 ? -tris.least : Infinity;
    first[node] = s;
    many[node] = n;
    left[node] = right[node] = -1;
    if (n <= LEAF) return -1;
    if (depth >= sahDepth) return n <= MAX_LEAF ? -1 : (s + e) >> 1;
    tris.best(s, e);
    if (n <= MAX_LEAF && !(tris.cost + STEP * areaOf(box, o) < areaOf(box, o) * n)) return -1;
    return tris.axis < 0 ? (s + e) >> 1 : tris.part(s, e);
  };
  const tree = (s0: number, e0: number): number => {
    const root = made++, todo: number[] = [];
    const m = cut(root, s0, e0, 0);
    if (m >= 0) todo.push(root, m, 1);
    while (todo.length) {
      const depth = todo.pop()!, mid = todo.pop()!, node = todo.pop()!, s = first[node], e = s + many[node];
      left[node] = made++;
      right[node] = made++;
      const a = cut(left[node], s, mid, depth), b = cut(right[node], mid, e, depth);
      if (a >= 0) todo.push(left[node], a, depth + 1);
      if (b >= 0) todo.push(right[node], b, depth + 1);
    }
    return root;
  };
  const roots = ends.map((e, k) => [k ? ends[k - 1] : 0, e]).filter(([s, e]) => e > s).map(([s, e]) => tree(s, e));

  // ---- four children a node: the largest is opened until there are four
  let nodes = new Uint32Array(Math.max(16, 16 * count)), nodeCount = 1, deepest = 1;
  let f = new Float32Array(nodes.buffer);
  const level: { node: number; of: number[]; depth: number }[] = [{ node: 0, of: roots, depth: 1 }];
  while (level.length) {
    const { node, of, depth } = level.pop()!;
    deepest = Math.max(deepest, depth);
    while (of.length < 4) {
      let k = -1, big = -1;
      of.forEach((n, i) => { if (left[n] >= 0 && areaOf(box, n * 6) > big) (big = areaOf(box, n * 6)), (k = i); });
      if (k < 0) break;
      const n = of[k];
      of.splice(k, 1, left[n], right[n]);
    }
    if (16 * (node + 1) > nodes.length) {
      const more = new Uint32Array(nodes.length * 2);
      more.set(nodes);
      nodes = more;
      f = new Float32Array(nodes.buffer);
    }
    const o = node * 16;
    let steps = 0;
    for (let c = 0; c < 3; c++) {
      let from = Infinity, to = -Infinity;
      for (const n of of) (from = Math.min(from, box[n * 6 + c])), (to = Math.max(to, box[n * 6 + 3 + c]));
      if (!of.length) from = to = 0;
      f[o + c] = from - 2 * PAD;
      const start = f[o + c], step = Math.max(-20, Math.ceil(Math.log2((to + 2 * PAD - start) / 255))), size = 2 ** step;
      steps |= (step + 127) << (8 * c);
      let low = 0, high = 0;
      for (let k = of.length; k < 4; k++) low |= 255 << (8 * k);
      of.forEach((n, k) => {
        low |= Math.max(0, Math.floor((box[n * 6 + c] - PAD - start) / size)) << (8 * k);
        high |= Math.min(255, Math.ceil((box[n * 6 + 3 + c] + PAD - start) / size)) << (8 * k);
      });
      nodes[o + 4 + c] = low;
      nodes[o + 8 + c] = high;
    }
    nodes[o + 3] = steps;
    nodes.fill(EMPTY, o + 12 + of.length, o + 16);
    let lean = 0;
    of.forEach((n, k) => {
      if (left[n] < 0) nodes[o + 12 + k] = (0x80000000 | ((many[n] - 1) << 28) | first[n]) >>> 0;
      else {
        const child = nodeCount++;
        nodes[o + 12 + k] = child;
        level.push({ node: child, of: [left[n], right[n]], depth: depth + 1 });
      }
      // (up to this slope all of them look up, or down; 0: some do and some do not)
      const s = Math.min(up[n], down[n]), q = Math.ceil((s * 127) / LEAN + 0.5);
      if (q <= 127) lean |= ((up[n] <= down[n] ? q : -q) & 255) << (8 * k);
    });
    nodes[o + 7] = lean;
  }
  return { nodes: nodes.slice(0, nodeCount * 16), nodeCount, order: tris.order(), depth: deepest };
}
