/**
 * EXPERIMENT (crumple it): a thin sheet of card as a triangle mesh with nearly unstretchable edges, stiff bending that
 * yields (keeps a new rest angle) past a limit and gets softer where it has yielded, and self contact by vertex spheres.
 * The creases are whatever the squeeze produces; nothing draws them. Units: millimetres. Pure (runs in node).
 */
export interface Sheet {
  w: number;
  h: number;
  /** material coordinates (mm, origin at the card centre, +y towards the top of the card) */
  mat: Float32Array;
  tris: Uint32Array;
  /** per bend edge: the two opposite vertices and the two edge vertices */
  bend: Uint32Array;
  edges: Uint32Array;
}

export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Moves the inner points about and flips edges (Delaunay) until the lattice's three directions are gone. */
function irregular(mat: number[], tris: number[], w: number, h: number, step: number, rnd: () => number): void {
  const nv = mat.length / 2;
  const nt = tris.length / 3;
  const area = (a: number, b: number, c: number) => (mat[b * 2] - mat[a * 2]) * (mat[c * 2 + 1] - mat[a * 2 + 1]) - (mat[b * 2 + 1] - mat[a * 2 + 1]) * (mat[c * 2] - mat[a * 2]);
  const of: number[][] = Array.from({ length: nv }, () => []);
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) of[tris[t * 3 + e]].push(t);
  const inner = (i: number) => Math.abs(mat[i * 2]) < w / 2 - 0.01 && Math.abs(mat[i * 2 + 1]) < h / 2 - 0.01;
  for (let round = 0; round < 10; round++) {
    for (let i = 0; i < nv; i++) {
      if (!inner(i)) continue;
      const ox = mat[i * 2], oy = mat[i * 2 + 1];
      mat[i * 2] += (rnd() - 0.5) * step * 0.55;
      mat[i * 2 + 1] += (rnd() - 0.5) * step * 0.55;
      const ok = of[i].every((t) => {
        const [a, b, c] = [tris[t * 3], tris[t * 3 + 1], tris[t * 3 + 2]];
        if (area(a, b, c) < step * step * 0.35) return false;
        return [a, b, c].every((j) => j === i || Math.hypot(mat[j * 2] - mat[i * 2], mat[j * 2 + 1] - mat[i * 2 + 1]) > step * 0.62);
      });
      if (!ok) (mat[i * 2] = ox), (mat[i * 2 + 1] = oy);
    }
    // Lawson flips
    const owner = new Map<number, number>();
    const dirty = new Uint8Array(nt);
    for (let t = 0; t < nt; t++) {
      for (let e = 0; e < 3 && !dirty[t]; e++) {
        const a = tris[t * 3 + e], b = tris[t * 3 + ((e + 1) % 3)], c = tris[t * 3 + ((e + 2) % 3)];
        const u = owner.get(b * nv + a);
        if (u === undefined || dirty[u]) {
          owner.set(a * nv + b, t);
          continue;
        }
        const d = tris[u * 3] + tris[u * 3 + 1] + tris[u * 3 + 2] - a - b;
        const ang = (p: number) => {
          const ux = mat[a * 2] - mat[p * 2], uy = mat[a * 2 + 1] - mat[p * 2 + 1], vx = mat[b * 2] - mat[p * 2], vy = mat[b * 2 + 1] - mat[p * 2 + 1];
          return Math.acos((ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy)));
        };
        if (ang(c) + ang(d) <= Math.PI + 1e-3 || area(c, a, d) < step * step * 0.3 || area(c, d, b) < step * step * 0.3) continue;
        tris[t * 3] = c; tris[t * 3 + 1] = a; tris[t * 3 + 2] = d;
        tris[u * 3] = c; tris[u * 3 + 1] = d; tris[u * 3 + 2] = b;
        dirty[t] = dirty[u] = 1;
      }
    }
    for (const l of of) l.length = 0;
    for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) of[tris[t * 3 + e]].push(t);
  }
}

/** An irregular triangle lattice (jittered, so that creases have no preferred direction). */
export function makeSheet(w: number, h: number, step: number, seed = 1): Sheet {
  const rnd = mulberry(seed);
  const rows = Math.round(h / (step * 0.866));
  const mat: number[] = [];
  const rowIds: number[][] = [];
  for (let j = 0; j <= rows; j++) {
    const y = -h / 2 + (h * j) / rows;
    const n = Math.round(w / step);
    const xs: number[] = [-w / 2];
    if (j % 2) for (let i = 0; i < n; i++) xs.push(-w / 2 + (w * (i + 0.5)) / n);
    else for (let i = 1; i < n; i++) xs.push(-w / 2 + (w * i) / n);
    xs.push(w / 2);
    const ids: number[] = [];
    xs.forEach((x, i) => {
      const inX = i > 0 && i < xs.length - 1;
      const inY = j > 0 && j < rows;
      ids.push(mat.length / 2);
      mat.push(x + (inX ? (rnd() - 0.5) * step * 0.4 : 0), y + (inY ? (rnd() - 0.5) * step * 0.35 : 0));
    });
    rowIds.push(ids);
  }
  const tris: number[] = [];
  for (let j = 0; j < rows; j++) {
    const a = rowIds[j];
    const b = rowIds[j + 1];
    let i = 0;
    let k = 0;
    while (i < a.length - 1 || k < b.length - 1) {
      const takeA = k >= b.length - 1 || (i < a.length - 1 && mat[a[i + 1] * 2] <= mat[b[k + 1] * 2]);
      if (takeA) tris.push(a[i], a[i + 1], b[k]), i++;
      else tris.push(a[i], b[k + 1], b[k]), k++;
    }
  }
  irregular(mat, tris, w, h, step, rnd);
  const seen = new Map<number, [number, number, number]>(); // key -> a, b, opposite
  const edges: number[] = [];
  const bend: number[] = [];
  const nv = mat.length / 2;
  for (let t = 0; t < tris.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = tris[t + e];
      const b = tris[t + ((e + 1) % 3)];
      const c = tris[t + ((e + 2) % 3)];
      const key = Math.min(a, b) * nv + Math.max(a, b);
      const o = seen.get(key);
      if (!o) {
        seen.set(key, [a, b, c]);
        edges.push(a, b);
      } else bend.push(o[2], c, o[0], o[1]);
    }
  }
  return { w, h, mat: new Float32Array(mat), tris: new Uint32Array(tris), bend: new Uint32Array(bend), edges: new Uint32Array(edges) };
}

export class Cloth {
  readonly n: number;
  x: Float64Array;
  private prev: Float64Array;
  private vel: Float64Array;
  private len: Float64Array;
  /** per bend edge */
  rest: Float64Array;
  peak: Float64Array;
  private stiff: Float32Array;
  private yieldAt: Float32Array;
  private head = new Int32Array(1 << 15);
  private next: Int32Array;
  private pairs: number[] = [];
  private tick = 0;
  readonly sheet: Sheet;
  private gap: number;

  /** `solid(u, v)`: 0 plain card .. 1 a glued piece on it (stiffer, yields later), u v in 0..1 from the top left. */
  constructor(sheet: Sheet, step: number, solid: (u: number, v: number) => number, seed = 2) {
    this.sheet = sheet;
    this.gap = step * 0.92;
    const n = (this.n = sheet.mat.length / 2);
    this.x = new Float64Array(n * 3);
    this.prev = new Float64Array(n * 3);
    this.vel = new Float64Array(n * 3);
    this.next = new Int32Array(n);
    const rnd = mulberry(seed);
    const waves = Array.from({ length: 5 }, () => ({ a: rnd() * Math.PI, k: (Math.PI * 2) / (45 + rnd() * 70), p: rnd() * 7, amp: 2 + rnd() * 2.6 }));
    for (let i = 0; i < n; i++) {
      const mx = sheet.mat[i * 2];
      const my = sheet.mat[i * 2 + 1];
      this.x[i * 3] = mx;
      this.x[i * 3 + 1] = my;
      let z = 0;
      for (const q of waves) z += q.amp * Math.sin((mx * Math.cos(q.a) + my * Math.sin(q.a)) * q.k + q.p);
      // a slight dome: the fist closes around the back, so the printed side ends up outside
      this.x[i * 3 + 2] = z - (mx * mx + my * my) * 0.0022;
    }
    const ne = sheet.edges.length / 2;
    this.len = new Float64Array(ne);
    for (let e = 0; e < ne; e++) {
      const a = sheet.edges[e * 2];
      const b = sheet.edges[e * 2 + 1];
      this.len[e] = Math.hypot(sheet.mat[a * 2] - sheet.mat[b * 2], sheet.mat[a * 2 + 1] - sheet.mat[b * 2 + 1]);
    }
    const nb = sheet.bend.length / 4;
    this.rest = new Float64Array(nb);
    this.peak = new Float64Array(nb);
    this.stiff = new Float32Array(nb);
    this.yieldAt = new Float32Array(nb);
    for (let k = 0; k < nb; k++) {
      const a = sheet.bend[k * 4 + 2];
      const b = sheet.bend[k * 4 + 3];
      const s = solid((sheet.mat[a * 2] + sheet.mat[b * 2]) / 2 / sheet.w + 0.5, 0.5 - (sheet.mat[a * 2 + 1] + sheet.mat[b * 2 + 1]) / 2 / sheet.h);
      this.stiff[k] = 0.62 * (1 + 0.55 * s) * (0.8 + 0.4 * rnd());
      this.yieldAt[k] = (0.2 + 0.1 * s) * (0.75 + 0.5 * rnd());
    }
  }

  private buildPairs(): void {
    const { x, head, next, n } = this;
    const mat = this.sheet.mat;
    const cell = this.gap * 1.5;
    const reach2 = cell * cell;
    const near2 = (this.gap * 2.3) ** 2;
    const hash = (i: number, j: number, k: number) => ((i * 92837111) ^ (j * 689287499) ^ (k * 283923481)) & 32767;
    head.fill(-1);
    for (let i = 0; i < n; i++) {
      const h = hash(Math.floor(x[i * 3] / cell), Math.floor(x[i * 3 + 1] / cell), Math.floor(x[i * 3 + 2] / cell));
      next[i] = head[h];
      head[h] = i;
    }
    const p = this.pairs;
    p.length = 0;
    const seen: number[] = [];
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(x[i * 3] / cell);
      const cy = Math.floor(x[i * 3 + 1] / cell);
      const cz = Math.floor(x[i * 3 + 2] / cell);
      seen.length = 0;
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const h = hash(cx + dx, cy + dy, cz + dz);
            if (seen.includes(h)) continue;
            seen.push(h);
            for (let j = head[h]; j > i; j = next[j]) {
              const ax = x[i * 3] - x[j * 3];
              const ay = x[i * 3 + 1] - x[j * 3 + 1];
              const az = x[i * 3 + 2] - x[j * 3 + 2];
              if (ax * ax + ay * ay + az * az > reach2) continue;
              const mx = mat[i * 2] - mat[j * 2];
              const my = mat[i * 2 + 1] - mat[j * 2 + 1];
              if (mx * mx + my * my > near2) p.push(i, j);
            }
          }
    }
  }

  private solveEdges(): void {
    const { x, len } = this;
    const edges = this.sheet.edges;
    for (let e = 0; e < len.length; e++) {
      const a = edges[e * 2] * 3;
      const b = edges[e * 2 + 1] * 3;
      const dx = x[b] - x[a];
      const dy = x[b + 1] - x[a + 1];
      const dz = x[b + 2] - x[a + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
      const s = (0.5 * (d - len[e])) / d;
      x[a] += dx * s;
      x[a + 1] += dy * s;
      x[a + 2] += dz * s;
      x[b] -= dx * s;
      x[b + 1] -= dy * s;
      x[b + 2] -= dz * s;
    }
  }

  private solveContacts(k: number): void {
    const { x, pairs, gap } = this;
    const g2 = gap * gap;
    for (let q = 0; q < pairs.length; q += 2) {
      const a = pairs[q] * 3;
      const b = pairs[q + 1] * 3;
      const dx = x[b] - x[a];
      const dy = x[b + 1] - x[a + 1];
      const dz = x[b + 2] - x[a + 2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= g2 || d2 < 1e-12) continue;
      const d = Math.sqrt(d2);
      const s = (k * 0.5 * (d - gap)) / d;
      x[a] += dx * s;
      x[a + 1] += dy * s;
      x[a + 2] += dz * s;
      x[b] -= dx * s;
      x[b + 1] -= dy * s;
      x[b + 2] -= dz * s;
    }
  }

  /** Dihedral springs towards the rest angle; `plastic` > 0 lets the rest angle follow past the yield angle. */
  private solveBend(plastic: number): void {
    const { x, rest, peak, stiff, yieldAt } = this;
    const bend = this.sheet.bend;
    for (let k = 0; k < rest.length; k++) {
      const p1 = bend[k * 4] * 3;
      const p2 = bend[k * 4 + 1] * 3;
      const p3 = bend[k * 4 + 2] * 3;
      const p4 = bend[k * 4 + 3] * 3;
      const ex = x[p4] - x[p3], ey = x[p4 + 1] - x[p3 + 1], ez = x[p4 + 2] - x[p3 + 2];
      const el = Math.sqrt(ex * ex + ey * ey + ez * ez);
      if (el < 1e-6) continue;
      const ax = x[p1] - x[p3], ay = x[p1 + 1] - x[p3 + 1], az = x[p1 + 2] - x[p3 + 2];
      const bx = x[p1] - x[p4], by = x[p1 + 1] - x[p4 + 1], bz = x[p1 + 2] - x[p4 + 2];
      let n1x = ay * bz - az * by, n1y = az * bx - ax * bz, n1z = ax * by - ay * bx;
      const cx = x[p2] - x[p4], cy = x[p2 + 1] - x[p4 + 1], cz = x[p2 + 2] - x[p4 + 2];
      const dx = x[p2] - x[p3], dy = x[p2 + 1] - x[p3 + 1], dz = x[p2 + 2] - x[p3 + 2];
      let n2x = cy * dz - cz * dy, n2y = cz * dx - cx * dz, n2z = cx * dy - cy * dx;
      const l1 = n1x * n1x + n1y * n1y + n1z * n1z;
      const l2 = n2x * n2x + n2y * n2y + n2z * n2z;
      if (l1 < 1e-8 || l2 < 1e-8) continue;
      n1x /= l1; n1y /= l1; n1z /= l1;
      n2x /= l2; n2y /= l2; n2z /= l2;
      const q1x = el * n1x, q1y = el * n1y, q1z = el * n1z;
      const q2x = el * n2x, q2y = el * n2y, q2z = el * n2z;
      const a3 = -(ax * ex + ay * ey + az * ez) / el; // -(p1-p3).e
      const b3 = (bx * ex + by * ey + bz * ez) / el; // (p1-p4).e
      const c3 = -(dx * ex + dy * ey + dz * ez) / el;
      const d3 = (cx * ex + cy * ey + cz * ez) / el;
      // gradients of the dihedral angle (Bridson et al. 2003)
      const q3x = b3 * n1x + d3 * n2x, q3y = b3 * n1y + d3 * n2y, q3z = b3 * n1z + d3 * n2z;
      const q4x = a3 * n1x + c3 * n2x, q4y = a3 * n1y + c3 * n2y, q4z = a3 * n1z + c3 * n2z;
      const s1 = Math.sqrt(l1), s2 = Math.sqrt(l2);
      const cos = (n1x * n2x + n1y * n2y + n1z * n2z) * s1 * s2;
      const sin = ((n1y * n2z - n1z * n2y) * ex + (n1z * n2x - n1x * n2z) * ey + (n1x * n2y - n1y * n2x) * ez) * ((s1 * s2) / el);
      const th = Math.atan2(sin, cos);
      let d = th - rest[k];
      if (d > Math.PI) d -= 2 * Math.PI;
      else if (d < -Math.PI) d += 2 * Math.PI;
      if (plastic > 0) {
        const over = Math.abs(d) - yieldAt[k];
        if (over > 0) {
          rest[k] = Math.max(-2.7, Math.min(2.7, rest[k] + Math.sign(d) * over * plastic));
          if (Math.abs(rest[k]) > Math.abs(peak[k])) peak[k] = rest[k];
        }
      }
      const sum = q1x * q1x + q1y * q1y + q1z * q1z + q2x * q2x + q2y * q2y + q2z * q2z + q3x * q3x + q3y * q3y + q3z * q3z + q4x * q4x + q4y * q4y + q4z * q4z;
      if (sum < 1e-9) continue;
      // a creased edge is a weak hinge, so the bending gathers there and the facets between stay flat
      const soft = 1 / (1 + 4 * Math.abs(peak[k]));
      const lam = (d / sum) * stiff[k] * soft;
      x[p1] += lam * q1x; x[p1 + 1] += lam * q1y; x[p1 + 2] += lam * q1z;
      x[p2] += lam * q2x; x[p2 + 1] += lam * q2y; x[p2 + 2] += lam * q2z;
      x[p3] += lam * q3x; x[p3 + 1] += lam * q3y; x[p3 + 2] += lam * q3z;
      x[p4] += lam * q4x; x[p4 + 1] += lam * q4y; x[p4 + 2] += lam * q4z;
    }
  }

  /** One small time step. `force` moves vertices (the hand, the table) before the constraints are solved. */
  step(force: (x: Float64Array, i: number) => void, o: { plastic: number; contact: number; keep: number; iters: number }): void {
    const { x, prev, vel, n } = this;
    for (let i = 0; i < n * 3; i++) {
      prev[i] = x[i];
      x[i] += vel[i];
    }
    for (let i = 0; i < n; i++) force(x, i);
    if (o.contact > 0 && this.tick++ % 3 === 0) this.buildPairs();
    this.solveBend(o.plastic);
    for (let it = 0; it < o.iters; it++) {
      if (it === 3 || it === 6) this.solveBend(0);
      this.solveEdges();
      if (o.contact > 0 && it % 3 === 1) this.solveContacts(o.contact);
    }
    for (let i = 0; i < n * 3; i++) {
      let v = (x[i] - prev[i]) * o.keep;
      if (v > 0.5) v = 0.5;
      else if (v < -0.5) v = -0.5;
      vel[i] = v;
    }
  }

  /** Largest yielded angle at each vertex now (0..~2.7 rad), for the shading of creases while they form. */
  vertexCrease(): Float32Array {
    const out = new Float32Array(this.n);
    const bend = this.sheet.bend;
    for (let k = 0; k < this.rest.length; k++) {
      const a = Math.abs(this.peak[k]);
      for (let e = 2; e < 4; e++) if (a > out[bend[k * 4 + e]]) out[bend[k * 4 + e]] = a;
    }
    return out;
  }
}
