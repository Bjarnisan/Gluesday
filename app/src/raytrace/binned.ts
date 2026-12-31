/**
 * The triangles of a search tree while it is made (bvh.ts, wide.ts): each with its box, cut into two parts again and again by the surface-area
 * rule. Both trees cut by the same rule, bit for bit the one they had when each had it for itself.
 *
 * What is known of a triangle moves with it, so that every part lies in one piece in memory: a card has millions of triangles, and looking each up
 * through a list of numbers, five times on every level of the tree, was mostly waiting for memory. All three axes are looked at in one go.
 */
export const BINS = 16;
/** Numbers kept of a triangle: lowest and highest corner, one more (`more`), and which triangle it is (as a whole number). */
const SIZE = 8;

/** Up to so many triangles are put in line instead of in bins. (At most BINS.) */
const FEW = 12;

/** One box more in bin `b`. */
function into(bins: Float64Array, counts: Uint32Array, b: number, p: number, q: number, r: number, P: number, Q: number, R: number): void {
  const g = b * 6;
  if (counts[b]++ === 0) {
    bins[g] = p; bins[g + 1] = q; bins[g + 2] = r; bins[g + 3] = P; bins[g + 4] = Q; bins[g + 5] = R;
    return;
  }
  if (p < bins[g]) bins[g] = p;
  if (q < bins[g + 1]) bins[g + 1] = q;
  if (r < bins[g + 2]) bins[g + 2] = r;
  if (P > bins[g + 3]) bins[g + 3] = P;
  if (Q > bins[g + 4]) bins[g + 4] = Q;
  if (R > bins[g + 5]) bins[g + 5] = R;
}

export class Binned {
  private readonly f: Float32Array;
  private readonly u: Uint32Array;
  /** The box of the last part looked at, and of the middles in it (lowest + highest corner, not halved). */
  readonly box = new Float64Array(6);
  readonly mid = new Float64Array(6);
  /** Least and most of `more` in the last part looked at. */
  least = 0;
  most = 0;
  /** The best cut of the last part (best()): what it costs, across which axis (-1: none), after which bin. */
  cost = Infinity;
  axis = -1;
  at = 0;
  private readonly bins = new Float64Array(3 * BINS * 6);
  private readonly counts = new Uint32Array(3 * BINS);
  /** The bins of one axis with something in them, and what lies beyond each. */
  private readonly full = new Int32Array(BINS);
  /** (few(): where each triangle of the line lies) */
  private readonly line = new Uint32Array(BINS);
  private readonly beyond = new Float64Array(BINS + 1);

  constructor(readonly count: number) {
    this.f = new Float32Array(count * SIZE);
    this.u = new Uint32Array(this.f.buffer);
  }

  /** Triangle `t` of `verts` (9 numbers each) at place `at`. */
  put(at: number, t: number, verts: Float32Array, more = 0): void {
    const { f } = this, o = at * SIZE, v = t * 9;
    for (let c = 0; c < 3; c++) {
      const a = verts[v + c], b = verts[v + 3 + c], d = verts[v + 6 + c];
      f[o + c] = a < b ? (a < d ? a : d) : b < d ? b : d;
      f[o + 3 + c] = a > b ? (a > d ? a : d) : b > d ? b : d;
    }
    f[o + 6] = more;
    this.u[o + 7] = t;
  }

  /** Which triangle lies at each place now. */
  order(): Uint32Array {
    const { u } = this, out = new Uint32Array(this.count);
    for (let i = 0, o = 7; i < out.length; i++, o += SIZE) out[i] = u[o];
    return out;
  }

  /** The box of places s to e, and of the middles. */
  look(s: number, e: number): void {
    const { f, box, mid } = this;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, a0 = Infinity, b0 = Infinity, c0 = Infinity, a1 = -Infinity, b1 = -Infinity, c1 = -Infinity, least = Infinity, most = -Infinity;
    for (let o = s * SIZE, end = e * SIZE; o < end; o += SIZE) {
      const p = f[o], q = f[o + 1], r = f[o + 2], P = f[o + 3], Q = f[o + 4], R = f[o + 5], m = f[o + 6], a = p + P, b = q + Q, c = r + R;
      if (m < least) least = m;
      if (m > most) most = m;
      if (p < x0) x0 = p;
      if (q < y0) y0 = q;
      if (r < z0) z0 = r;
      if (P > x1) x1 = P;
      if (Q > y1) y1 = Q;
      if (R > z1) z1 = R;
      if (a < a0) a0 = a;
      if (b < b0) b0 = b;
      if (c < c0) c0 = c;
      if (a > a1) a1 = a;
      if (b > b1) b1 = b;
      if (c > c1) c1 = c;
    }
    box[0] = x0; box[1] = y0; box[2] = z0; box[3] = x1; box[4] = y1; box[5] = z1;
    mid[0] = a0; mid[1] = b0; mid[2] = c0; mid[3] = a1; mid[4] = b1; mid[5] = c1;
    this.least = least;
    this.most = most;
  }

  /** The best cut of places s to e (looked at before): the boxes of both parts times what is in them. */
  best(s: number, e: number): void {
    const { f, mid, bins, counts } = this, n = e - s;
    this.cost = Infinity;
    this.axis = -1;
    this.at = 0;
    const fx = mid[0], fy = mid[1], fz = mid[2], ex = mid[3] - fx, ey = mid[4] - fy, ez = mid[5] - fz;
    // (an axis along which nothing differs: all in one bin, and no cut)
    const kx = ex > 0 ? (BINS * 0.99999) / ex : 0, ky = ey > 0 ? (BINS * 0.99999) / ey : 0, kz = ez > 0 ? (BINS * 0.99999) / ez : 0;
    if (n <= FEW) {
      if (ex > 0) this.few(s, n, 0, kx);
      if (ey > 0) this.few(s, n, 1, ky);
      if (ez > 0) this.few(s, n, 2, kz);
      return;
    }
    counts.fill(0);
    for (let o = s * SIZE, end = e * SIZE; o < end; o += SIZE) {
      const p = f[o], q = f[o + 1], r = f[o + 2], P = f[o + 3], Q = f[o + 4], R = f[o + 5];
      into(bins, counts, ((p + P - fx) * kx) | 0, p, q, r, P, Q, R);
      into(bins, counts, BINS + (((q + Q - fy) * ky) | 0), p, q, r, P, Q, R);
      into(bins, counts, 2 * BINS + (((r + R - fz) * kz) | 0), p, q, r, P, Q, R);
    }
    if (ex > 0) this.sweep(0, n);
    if (ey > 0) this.sweep(1, n);
    if (ez > 0) this.sweep(2, n);
  }

  /** sweep() for a handful of triangles, most of a tree: put in line by their bins, and no bins filled (they would mostly be empty). */
  private few(s: number, n: number, ax: number, by: number): void {
    const { f, full, line, beyond } = this, from = this.mid[ax];
    for (let i = 0; i < n; i++) {
      const o = (s + i) * SIZE, b = ((f[o + ax] + f[o + 3 + ax] - from) * by) | 0;
      let j = i;
      for (; j > 0 && full[j - 1] > b; j--) { full[j] = full[j - 1]; line[j] = line[j - 1]; }
      full[j] = b;
      line[j] = o;
    }
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = n - 1; i > 0; i--) {
      const o = line[i], p = f[o], q = f[o + 1], r = f[o + 2], P = f[o + 3], Q = f[o + 4], R = f[o + 5];
      if (p < x0) x0 = p;
      if (q < y0) y0 = q;
      if (r < z0) z0 = r;
      if (P > x1) x1 = P;
      if (Q > y1) y1 = Q;
      if (R > z1) z1 = R;
      if (full[i - 1] === full[i]) continue;
      const x = x1 - x0, y = y1 - y0, z = z1 - z0;
      beyond[i] = (x * y + y * z + z * x) * (n - i);
    }
    x0 = y0 = z0 = Infinity;
    x1 = y1 = z1 = -Infinity;
    for (let i = 0; i < n - 1; i++) {
      const o = line[i], p = f[o], q = f[o + 1], r = f[o + 2], P = f[o + 3], Q = f[o + 4], R = f[o + 5];
      if (p < x0) x0 = p;
      if (q < y0) y0 = q;
      if (r < z0) z0 = r;
      if (P > x1) x1 = P;
      if (Q > y1) y1 = Q;
      if (R > z1) z1 = R;
      if (full[i + 1] === full[i]) continue;
      const x = x1 - x0, y = y1 - y0, z = z1 - z0, cost = (x * y + y * z + z * x) * (i + 1) + beyond[i + 1];
      if (cost < this.cost) (this.cost = cost), (this.axis = ax), (this.at = full[i]);
    }
  }

  /** The best cut across one axis, if it is better than what there is. (A bin with nothing in it is no place of its own to cut.) */
  private sweep(ax: number, n: number): void {
    const { bins, counts, full, beyond } = this, from = ax * BINS;
    let many = 0;
    for (let b = 0; b < BINS; b++) if (counts[from + b]) full[many++] = b;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, k = 0;
    for (let i = many - 1; i > 0; i--) {
      const g = (from + full[i]) * 6;
      if (bins[g] < x0) x0 = bins[g];
      if (bins[g + 1] < y0) y0 = bins[g + 1];
      if (bins[g + 2] < z0) z0 = bins[g + 2];
      if (bins[g + 3] > x1) x1 = bins[g + 3];
      if (bins[g + 4] > y1) y1 = bins[g + 4];
      if (bins[g + 5] > z1) z1 = bins[g + 5];
      k += counts[from + full[i]];
      const x = x1 - x0, y = y1 - y0, z = z1 - z0;
      beyond[i] = (x * y + y * z + z * x) * k;
    }
    x0 = y0 = z0 = Infinity;
    x1 = y1 = z1 = -Infinity;
    k = 0;
    for (let i = 0; i < many; i++) {
      const g = (from + full[i]) * 6;
      if (bins[g] < x0) x0 = bins[g];
      if (bins[g + 1] < y0) y0 = bins[g + 1];
      if (bins[g + 2] < z0) z0 = bins[g + 2];
      if (bins[g + 3] > x1) x1 = bins[g + 3];
      if (bins[g + 4] > y1) y1 = bins[g + 4];
      if (bins[g + 5] > z1) z1 = bins[g + 5];
      k += counts[from + full[i]];
      if (k === n) break;
      const x = x1 - x0, y = y1 - y0, z = z1 - z0, cost = (x * y + y * z + z * x) * k + beyond[i + 1];
      if (cost < this.cost) (this.cost = cost), (this.axis = ax), (this.at = full[i]);
    }
  }

  /** Puts what lies in the bins up to the best cut first; returns where the second part begins (the middle, if one part would be empty). */
  part(s: number, e: number): number {
    const { f, u, axis, at, mid } = this, from = mid[axis], k = (BINS * 0.99999) / (mid[3 + axis] - from);
    let i = s, j = e - 1;
    while (i <= j) {
      const o = i * SIZE;
      if ((((f[o + axis] + f[o + 3 + axis] - from) * k) | 0) <= at) i++;
      else {
        // (as whole numbers: a number may be any bits, and stays them)
        const q = j * SIZE;
        for (let c = 0; c < SIZE; c++) { const t = u[o + c]; u[o + c] = u[q + c]; u[q + c] = t; }
        j--;
      }
    }
    return i > s && i < e ? i : (s + e) >> 1;
  }
}

/** Half the surface of a box (6 numbers from `o` on: lowest, highest corner). */
export const areaOf = (b: ArrayLike<number>, o = 0): number => { const x = b[o + 3] - b[o], y = b[o + 4] - b[o + 1], z = b[o + 5] - b[o + 2]; return x * y + y * z + z * x; };
