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
 * NODE = 16 x 32 bit: lowest corner (3 floats), the steps of the boxes as powers of two (3 x 8 bit exponents), lowest x, y, z and highest x, y, z
 * of the four children in such steps (6 x 4 x 8 bit), 4 references, 4 x 8 bit `lean`, one spare.
 * A reference: 0 = no child; highest bit set: a leaf, 3 bits for how many triangles less one, 28 for the first; else the number of a node.
 */

export interface Wide {
  nodes: Uint32Array<ArrayBuffer>;
  nodeCount: number;
  /** Triangle order: new position -> input triangle. */
  order: Uint32Array;
  depth: number;
  /** So many entries the walk may have to remember. */
  stack: number;
}

/** Entries the walk in shaders.ts has room for. */
export const STACK = 48;
const BINS = 16, LEAF = 2, MAX_LEAF = 8;
/** What a step down the tree costs against testing one triangle. */
const STEP = 1;
/** Boxes are this much larger than what is in them, mm: more than a sum of 32-bit floats is ever wrong by, on a table 2 m wide. */
const PAD = 1e-3;
/** Slope that `lean` = 127 stands for. */
export const LEAN = 2;
/** Faces steeper than this go with the cut sides. (Measured on five cards, triangles and nodes a ray fetches: at 1.5 a tenth to a third more, at 0.02 a tenth.) */
const SIDE = 0.1;

/** `verts`: 9 floats per triangle, turned so that cross(b - a, c - a) points outward. */
export function buildWide(verts: Float32Array, count: number): Wide {
  for (let depth = 40; ; depth--) {
    const w = attempt(verts, count, depth);
    if (w.stack <= STACK || depth < 4) return w;
  }
}

function attempt(verts: Float32Array, count: number, sahDepth: number): Wide {
  // lowest, highest corner and slope of every triangle, and later of every node of a tree of two
  const lo = new Float32Array(count * 3), hi = new Float32Array(count * 3), slope = new Float32Array(count), kind = new Uint8Array(count);
  const order = new Uint32Array(count);
  let used = 0;
  for (let i = 0; i < count; i++) {
    const o = i * 9;
    for (let c = 0; c < 3; c++) {
      const a = verts[o + c], b = verts[o + 3 + c], d = verts[o + 6 + c];
      lo[i * 3 + c] = a < b ? (a < d ? a : d) : b < d ? b : d;
      hi[i * 3 + c] = a > b ? (a > d ? a : d) : b > d ? b : d;
    }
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
    for (let i = 0; i < count; i++) if (kind[i] === k) order[used++] = i;
    ends[k] = used;
  }

  // ---- a tree of two, by the surface-area rule
  const most = Math.max(1, 2 * count + 8), box = new Float32Array(most * 6), left = new Int32Array(most), right = new Int32Array(most), first = new Uint32Array(most), many = new Uint32Array(most), up = new Float32Array(most), down = new Float32Array(most);
  let made = 0;
  const binB = new Float64Array(BINS * 6), binN = new Uint32Array(BINS), rightA = new Float64Array(BINS), acc = new Float64Array(6);
  const clear = (): void => { acc[0] = acc[1] = acc[2] = Infinity; acc[3] = acc[4] = acc[5] = -Infinity; };
  const grow = (b: number): void => { for (let c = 0; c < 3; c++) { if (binB[b * 6 + c] < acc[c]) acc[c] = binB[b * 6 + c]; if (binB[b * 6 + 3 + c] > acc[3 + c]) acc[3 + c] = binB[b * 6 + 3 + c]; } };
  const areaOf = (b: ArrayLike<number>, o: number): number => { const x = b[o + 3] - b[o], y = b[o + 4] - b[o + 1], z = b[o + 5] - b[o + 2]; return x * y + y * z + z * x; };
  const centre = new Float64Array(6);

  /** Makes the node for order[s, e); returns the middle if it is to be cut, or -1. */
  const cut = (node: number, s: number, e: number, depth: number): number => {
    const n = e - s, o = node * 6;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, u = 0, d = 0;
    centre[0] = centre[1] = centre[2] = Infinity;
    centre[3] = centre[4] = centre[5] = -Infinity;
    for (let i = s; i < e; i++) {
      const t = order[i], q = t * 3;
      if (lo[q] < x0) x0 = lo[q];
      if (lo[q + 1] < y0) y0 = lo[q + 1];
      if (lo[q + 2] < z0) z0 = lo[q + 2];
      if (hi[q] > x1) x1 = hi[q];
      if (hi[q + 1] > y1) y1 = hi[q + 1];
      if (hi[q + 2] > z1) z1 = hi[q + 2];
      for (let c = 0; c < 3; c++) { const m = lo[q + c] + hi[q + c]; if (m < centre[c]) centre[c] = m; if (m > centre[3 + c]) centre[3 + c] = m; }
      if (slope[t] >= 0) (u = Math.max(u, slope[t])), (d = Infinity);
      else (d = Math.max(d, -slope[t])), (u = Infinity);
    }
    box[o] = x0; box[o + 1] = y0; box[o + 2] = z0; box[o + 3] = x1; box[o + 4] = y1; box[o + 5] = z1;
    up[node] = u; down[node] = d;
    first[node] = s;
    many[node] = n;
    left[node] = right[node] = -1;
    if (n <= LEAF) return -1;
    if (depth >= sahDepth) return n <= MAX_LEAF ? -1 : (s + e) >> 1;
    let best = Infinity, axis = -1, at = 0;
    for (let ax = 0; ax < 3; ax++) {
      const from = centre[ax], ext = centre[3 + ax] - from;
      if (!(ext > 0)) continue;
      const k = (BINS * 0.99999) / ext;
      binN.fill(0);
      for (let i = s; i < e; i++) {
        const q = order[i] * 3, b = Math.floor((lo[q + ax] + hi[q + ax] - from) * k), r = b * 6;
        if (binN[b]++ === 0) {
          (binB[r] = lo[q]), (binB[r + 1] = lo[q + 1]), (binB[r + 2] = lo[q + 2]), (binB[r + 3] = hi[q]), (binB[r + 4] = hi[q + 1]), (binB[r + 5] = hi[q + 2]);
          continue;
        }
        if (lo[q] < binB[r]) binB[r] = lo[q];
        if (lo[q + 1] < binB[r + 1]) binB[r + 1] = lo[q + 1];
        if (lo[q + 2] < binB[r + 2]) binB[r + 2] = lo[q + 2];
        if (hi[q] > binB[r + 3]) binB[r + 3] = hi[q];
        if (hi[q + 1] > binB[r + 4]) binB[r + 4] = hi[q + 1];
        if (hi[q + 2] > binB[r + 5]) binB[r + 5] = hi[q + 2];
      }
      clear();
      let nr = 0, last = Infinity;
      // (a bin with nothing in it changes nothing)
      for (let b = BINS - 1; b > 0; b--) { if (binN[b]) { grow(b); nr += binN[b]; last = areaOf(acc, 0) * nr; } rightA[b] = last; }
      clear();
      let nl = 0;
      for (let b = 0; b < BINS - 1; b++) {
        if (!binN[b]) continue;
        grow(b);
        nl += binN[b];
        if (nl === n) continue;
        const cost = areaOf(acc, 0) * nl + rightA[b + 1];
        if (cost < best) (best = cost), (axis = ax), (at = b);
      }
    }
    if (n <= MAX_LEAF && !(best + STEP * areaOf(box, o) < areaOf(box, o) * n)) return -1;
    if (axis < 0) return (s + e) >> 1;
    const from = centre[axis], k = (BINS * 0.99999) / (centre[3 + axis] - from);
    let i = s, j = e - 1;
    while (i <= j) {
      const t = order[i];
      if (Math.floor((lo[t * 3 + axis] + hi[t * 3 + axis] - from) * k) <= at) i++;
      else { order[i] = order[j]; order[j] = t; j--; }
    }
    return i > s && i < e ? i : (s + e) >> 1;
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
  const parent: number[] = [-1], kids: number[] = [0];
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
    kids[node] = of.length;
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
      of.forEach((n, k) => {
        low |= Math.max(0, Math.floor((box[n * 6 + c] - PAD - start) / size)) << (8 * k);
        high |= Math.min(255, Math.ceil((box[n * 6 + 3 + c] + PAD - start) / size)) << (8 * k);
      });
      nodes[o + 4 + c] = low;
      nodes[o + 7 + c] = high;
    }
    nodes[o + 3] = steps;
    let lean = 0;
    of.forEach((n, k) => {
      if (left[n] < 0) nodes[o + 10 + k] = (0x80000000 | ((many[n] - 1) << 28) | first[n]) >>> 0;
      else {
        const child = nodeCount++;
        nodes[o + 10 + k] = child;
        parent[child] = node;
        level.push({ node: child, of: [left[n], right[n]], depth: depth + 1 });
      }
      // (up to this slope all of them look up, or down; 0: some do and some do not)
      const s = Math.min(up[n], down[n]), q = Math.ceil((s * 127) / LEAN + 0.5);
      if (q <= 127) lean |= ((up[n] <= down[n] ? q : -q) & 255) << (8 * k);
    });
    nodes[o + 14] = lean;
  }
  // (children come after their parents: from the back, what is remembered at most below each)
  const below = new Uint32Array(nodeCount);
  for (let n = nodeCount - 1; n >= 0; n--) {
    below[n] += Math.max(0, kids[n] - 1);
    if (n) below[parent[n]] = Math.max(below[parent[n]], below[n]);
  }
  return { nodes: nodes.slice(0, nodeCount * 16), nodeCount, order, depth: deepest, stack: below[0] };
}
