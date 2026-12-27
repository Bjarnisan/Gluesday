/**
 * Bounding volume hierarchy for the WebGPU tracer: binned surface-area heuristic, built on the CPU.
 *
 * GPU node = 16 x 32 bit, both children inline: [min0.xyz, ref0, max0.xyz, count0, min1.xyz, ref1, max1.xyz, count1].
 * count > 0: leaf, ref = first triangle (in `order`); count = 0: inner node, ref = node index.
 */
export interface Bvh {
  nodes: ArrayBuffer;
  nodeCount: number;
  /** Triangle order: new position -> input triangle. */
  order: Uint32Array;
  depth: number;
}

const BINS = 16;
const LEAF = 2;
const MAX_LEAF = 8;
/** The WGSL traversal stack holds 48 entries; past this depth ranges are simply halved, which bounds the rest. */
const SAH_DEPTH = 26;

/** `verts`: 9 floats per triangle. `bare`: only the order is wanted (pack.ts: which of two faces at the very same height counts), the nodes stay empty. */
export function buildBvh(verts: Float32Array, count: number, bare = false): Bvh {
  const order = new Uint32Array(count);
  const lo = new Float32Array(count * 3);
  const hi = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    order[i] = i;
    for (let c = 0; c < 3; c++) {
      const a = verts[i * 9 + c], b = verts[i * 9 + 3 + c], d = verts[i * 9 + 6 + c];
      lo[i * 3 + c] = a < b ? (a < d ? a : d) : b < d ? b : d;
      hi[i * 3 + c] = a > b ? (a > d ? a : d) : b > d ? b : d;
    }
  }
  const nodes = new ArrayBuffer((bare ? 1 : Math.max(1, count)) * 64);
  const f = new Float32Array(nodes);
  const u = new Uint32Array(nodes);
  let nodeCount = 1;
  let maxDepth = 0;

  const bounds = (s: number, e: number, out: Float64Array): void => {
    out[0] = out[1] = out[2] = Infinity;
    out[3] = out[4] = out[5] = -Infinity;
    for (let i = s; i < e; i++) {
      const t = order[i] * 3;
      for (let c = 0; c < 3; c++) {
        if (lo[t + c] < out[c]) out[c] = lo[t + c];
        if (hi[t + c] > out[3 + c]) out[3 + c] = hi[t + c];
      }
    }
  };
  const area = (b: Float64Array): number => {
    const x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2];
    return x * y + y * z + z * x;
  };
  const cen = (t: number, c: number): number => (lo[t * 3 + c] + hi[t * 3 + c]) / 2;

  const binB = new Float64Array(BINS * 6);
  const binN = new Uint32Array(BINS);
  const rightA = new Float64Array(BINS);
  const acc = new Float64Array(6);
  const box = new Float64Array(6);
  const cmin = new Float64Array(3);
  const cmax = new Float64Array(3);
  const resetAcc = (): void => { acc.fill(Infinity, 0, 3); acc.fill(-Infinity, 3, 6); };
  const grow = (b: number): void => {
    for (let c = 0; c < 3; c++) {
      if (binB[b * 6 + c] < acc[c]) acc[c] = binB[b * 6 + c];
      if (binB[b * 6 + 3 + c] > acc[3 + c]) acc[3 + c] = binB[b * 6 + 3 + c];
    }
  };

  /** Partitions [s, e); returns the middle, or -1 for a leaf. */
  const split = (s: number, e: number, depth: number): number => {
    const n = e - s;
    if (n <= LEAF) return -1;
    if (depth >= SAH_DEPTH) return n <= MAX_LEAF ? -1 : (s + e) >> 1;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = s; i < e; i++) {
      const t = order[i], x = cen(t, 0), y = cen(t, 1), z = cen(t, 2);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    (cmin[0] = x0), (cmin[1] = y0), (cmin[2] = z0), (cmax[0] = x1), (cmax[1] = y1), (cmax[2] = z1);
    let best = Infinity, bestAxis = -1, bestBin = 0;
    for (let ax = 0; ax < 3; ax++) {
      const ext = cmax[ax] - cmin[ax];
      if (!(ext > 0)) continue;
      const k = (BINS * 0.99999) / ext;
      binN.fill(0);
      const from = cmin[ax];
      for (let i = s; i < e; i++) {
        const q = order[i] * 3, b = Math.floor(((lo[q + ax] + hi[q + ax]) / 2 - from) * k), r = b * 6;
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
      resetAcc();
      let nr = 0, last = Infinity;
      // (a bin with nothing in it changes nothing)
      for (let b = BINS - 1; b > 0; b--) { if (binN[b]) { grow(b); nr += binN[b]; last = area(acc) * nr; } rightA[b] = last; }
      resetAcc();
      let nl = 0;
      for (let b = 0; b < BINS - 1; b++) {
        if (!binN[b]) continue;
        grow(b);
        nl += binN[b];
        if (nl === n) continue;
        const cost = area(acc) * nl + rightA[b + 1];
        if (cost < best) { best = cost; bestAxis = ax; bestBin = b; }
      }
    }
    if (n <= MAX_LEAF) {
      bounds(s, e, box);
      if (!(best + area(box) < area(box) * n)) return -1;
    }
    if (bestAxis < 0) return (s + e) >> 1;
    const k = (BINS * 0.99999) / (cmax[bestAxis] - cmin[bestAxis]);
    let i = s, j = e - 1;
    while (i <= j) {
      if (Math.floor((cen(order[i], bestAxis) - cmin[bestAxis]) * k) <= bestBin) i++;
      else { const t = order[i]; order[i] = order[j]; order[j] = t; j--; }
    }
    return i > s && i < e ? i : (s + e) >> 1;
  };

  const writeChild = (node: number, side: number, s: number, e: number, ref: number, leaf: boolean): void => {
    if (bare) return;
    bounds(s, e, box);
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
    return { nodes: nodes.slice(0, 64), nodeCount: 1, order, depth: 1 };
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
  return { nodes: nodes.slice(0, nodeCount * 64), nodeCount, order, depth: maxDepth };
}
