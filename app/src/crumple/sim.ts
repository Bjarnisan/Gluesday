/**
 * Crumple it: a thin sheet of card as a triangle mesh with nearly unstretchable edges, stiff bending that yields (keeps a
 * new rest angle) past a limit and gets softer where it has yielded, and self contact by vertex spheres. The creases are
 * whatever the squeeze produces; nothing draws them. Units: millimetres. Pure (runs in node and in the worker).
 */
export interface Sheet {
  w: number;
  h: number;
  /** Typical length of a triangle's side (mm). */
  step: number;
  /** material coordinates (mm, origin at the card centre, +y towards the top of the card) */
  mat: Float32Array;
  tris: Uint32Array;
  /** per hinge: the two opposite vertices and the two vertices of the edge it turns about */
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
  const ang = (p: number, a: number, b: number) => {
    const ux = mat[a * 2] - mat[p * 2], uy = mat[a * 2 + 1] - mat[p * 2 + 1], vx = mat[b * 2] - mat[p * 2], vy = mat[b * 2 + 1] - mat[p * 2 + 1];
    return Math.atan2(Math.abs(ux * vy - uy * vx), ux * vx + uy * vy);
  };
  for (let round = 0; round < 8; round++) {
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
        if (ang(c, a, b) + ang(d, a, b) <= Math.PI + 1e-3 || area(c, a, d) < step * step * 0.3 || area(c, d, b) < step * step * 0.3) continue;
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
export function makeSheet(w: number, h: number, step: number, seed = 1, folds: readonly Fold[] = []): Sheet {
  const rnd = mulberry(seed);
  const rows = Math.max(2, Math.round(h / (step * 0.866)));
  const mat: number[] = [];
  const rowIds: number[][] = [];
  for (let j = 0; j <= rows; j++) {
    const y = -h / 2 + (h * j) / rows;
    const n = Math.max(2, Math.round(w / step));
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
  for (const f of folds) along(mat, tris, w, h, step, f, folds);
  return { w, h, step, mat: new Float32Array(mat), tris: new Uint32Array(tris), ...hingesOf(tris, mat.length / 2) };
}

/** A long fold, nearly straight: a point of it (mm), which way it runs there, how much it bows (1 / mm), and how far it goes to either side of that point. */
export interface Fold { x: number; y: number; dx: number; dy: number; bow: number; from: number; to: number }
/** How far a point lies beside a fold; Infinity beyond its ends. */
function beside(f: Fold, x: number, y: number): number {
  const s = (x - f.x) * f.dx + (y - f.y) * f.dy;
  return s < f.from || s > f.to ? Infinity : (y - f.y) * f.dx - (x - f.x) * f.dy - f.bow * s * s;
}
const ON = 0.06;
/** Is this point of the mesh on the fold? */
export const onFold = (f: Fold, x: number, y: number): boolean => Math.abs(beside(f, x, y)) < ON;
/** Lets the sides of triangles run along a fold: points beside it move onto it, and sides that still cross it are flipped. */
function along(mat: number[], tris: number[], w: number, h: number, step: number, f: Fold, all: readonly Fold[]): void {
  const nv = mat.length / 2, nt = tris.length / 3;
  const area = (a: number, b: number, c: number) => (mat[b * 2] - mat[a * 2]) * (mat[c * 2 + 1] - mat[a * 2 + 1]) - (mat[b * 2 + 1] - mat[a * 2 + 1]) * (mat[c * 2] - mat[a * 2]);
  const off = (i: number) => beside(f, mat[i * 2], mat[i * 2 + 1]);
  const bound = (i: number) => all.some((g) => g !== f && Math.abs(beside(g, mat[i * 2], mat[i * 2 + 1])) < ON);
  const of: number[][] = Array.from({ length: nv }, () => []);
  for (let t = 0; t < tris.length; t++) of[tris[t]].push(Math.floor(t / 3));
  const near = Array.from({ length: nv }, (_, i) => i).filter((i) => Math.abs(off(i)) < step * 0.62).sort((a, b) => Math.abs(off(a)) - Math.abs(off(b)));
  for (const i of near) {
    const d = off(i), ox = mat[i * 2], oy = mat[i * 2 + 1];
    if (Math.abs(d) < ON || bound(i)) continue;
    const onX = Math.abs(ox) > w / 2 - 0.01, onY = Math.abs(oy) > h / 2 - 0.01;
    if (onX && onY) continue;
    // (a point on the rim of the sheet stays on it)
    if (onY) mat[i * 2] += d / f.dy;
    else if (onX) mat[i * 2 + 1] -= d / f.dx;
    else (mat[i * 2] += d * f.dy), (mat[i * 2 + 1] -= d * f.dx);
    if (Math.hypot(mat[i * 2] - ox, mat[i * 2 + 1] - oy) > step * 0.62 || of[i].some((t) => area(tris[t * 3], tris[t * 3 + 1], tris[t * 3 + 2]) < step * step * 0.16)) (mat[i * 2] = ox), (mat[i * 2 + 1] = oy);
  }
  const crosses = (a: number, b: number) => { const p = off(a), q = off(b); return Math.abs(p) > ON && Math.abs(q) > ON && Number.isFinite(p) && Number.isFinite(q) && p * q < 0; };
  for (let round = 0; round < 4; round++) {
    const owner = new Map<number, number>(), dirty = new Uint8Array(nt);
    for (let t = 0; t < nt; t++)
      for (let e = 0; e < 3 && !dirty[t]; e++) {
        const a = tris[t * 3 + e], b = tris[t * 3 + ((e + 1) % 3)], c = tris[t * 3 + ((e + 2) % 3)];
        const u = owner.get(b * nv + a);
        if (u === undefined || dirty[u]) { owner.set(a * nv + b, t); continue; }
        if (!crosses(a, b)) continue;
        const d = tris[u * 3] + tris[u * 3 + 1] + tris[u * 3 + 2] - a - b;
        if (area(c, a, d) < step * step * 0.12 || area(c, d, b) < step * step * 0.12) continue;
        tris[t * 3] = c; tris[t * 3 + 1] = a; tris[t * 3 + 2] = d;
        tris[u * 3] = c; tris[u * 3 + 1] = d; tris[u * 3 + 2] = b;
        dirty[t] = dirty[u] = 1;
      }
  }
}

/** The edges of a triangle mesh, and its hinges (an edge with a triangle on both sides), always in the same order. */
export function hingesOf(tris: ArrayLike<number>, nv: number): { bend: Uint32Array; edges: Uint32Array } {
  const seen = new Map<number, [number, number, number]>(); // key -> a, b, opposite
  const edges: number[] = [];
  const bend: number[] = [];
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
  return { bend: new Uint32Array(bend), edges: new Uint32Array(edges) };
}

/** atan2 to about 0.001 rad: the hinges ask for some ten thousand of them a step. */
function angle(y: number, x: number): number {
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  if (ax + ay < 1e-12) return 0;
  const swap = ay > ax;
  const r = swap ? ax / ay : ay / ax;
  const s = r * r;
  let a = r * (0.99997726 + s * (-0.33262347 + s * (0.19354346 + s * (-0.11643287 + s * (0.05265332 - s * 0.01172120)))));
  if (swap) a = 1.5707963267948966 - a;
  if (x < 0) a = Math.PI - a;
  return y < 0 ? -a : a;
}

export interface StepOptions {
  /** > 0: past its yield angle a hinge keeps this share of what is over. */
  plastic: number;
  /** Self contact 0..1. */
  contact: number;
  /** Share of the speed kept (air, friction). */
  keep: number;
  /** Rounds over the edges. */
  iters: number;
  /** Fastest a point may move, mm a step. */
  max: number;
}

export class Cloth {
  readonly n: number;
  readonly x: Float64Array;
  private readonly prev: Float64Array;
  private readonly vel: Float64Array;
  private readonly len: Float64Array;
  /** per hinge: the angle it wants, the sharpest it was ever left with */
  readonly rest: Float64Array;
  readonly peak: Float64Array;
  private readonly stiff: Float64Array;
  /** (worked paper gives sooner: story.ts lowers it at the corners the fingers bend) */
  readonly yieldAt: Float64Array;
  private readonly head = new Int32Array(1 << 14);
  private readonly next: Int32Array;
  private pairs = new Int32Array(1 << 16);
  private nPairs = 0;
  private tick = 0;
  readonly sheet: Sheet;
  private readonly gap: number;

  /** `solid(x, y)`: 0 plain card .. 1 a glued piece on it (stiffer, yields later) at card mm. */
  constructor(sheet: Sheet, solid: (x: number, y: number) => number, seed = 2) {
    this.sheet = sheet;
    this.gap = sheet.step * 0.8;
    const { mat, edges, bend } = sheet;
    const n = (this.n = mat.length / 2);
    this.x = new Float64Array(n * 3);
    this.prev = new Float64Array(n * 3);
    this.vel = new Float64Array(n * 3);
    this.next = new Int32Array(n);
    const rnd = mulberry(seed);
    for (let i = 0; i < n; i++) {
      this.x[i * 3] = mat[i * 2];
      this.x[i * 3 + 1] = mat[i * 2 + 1];
    }
    const ne = edges.length / 2;
    this.len = new Float64Array(ne);
    for (let e = 0; e < ne; e++) {
      const a = edges[e * 2], b = edges[e * 2 + 1];
      this.len[e] = Math.hypot(mat[a * 2] - mat[b * 2], mat[a * 2 + 1] - mat[b * 2 + 1]);
    }
    const nb = bend.length / 4;
    this.rest = new Float64Array(nb);
    this.peak = new Float64Array(nb);
    this.stiff = new Float64Array(nb);
    this.yieldAt = new Float64Array(nb);
    for (let k = 0; k < nb; k++) {
      const a = bend[k * 4 + 2], b = bend[k * 4 + 3];
      const s = solid((mat[a * 2] + mat[b * 2]) / 2, (mat[a * 2 + 1] + mat[b * 2 + 1]) / 2);
      this.stiff[k] = Math.min(1.1, 0.62 * (1 + 0.55 * s) * (0.8 + 0.4 * rnd()));
      this.yieldAt[k] = (0.24 + 0.12 * s) * (0.7 + 0.6 * rnd());
    }
  }

  private buildPairs(): void {
    const { x, head, next, n } = this;
    const mat = this.sheet.mat;
    const cell = this.gap * 1.55;
    const reach2 = cell * cell;
    const near2 = (this.sheet.step * 2.1) ** 2;
    const inv = 1 / cell;
    const mask = head.length - 1;
    const size = head.length;
    head.fill(-1);
    // (a plain walk over the cells of a box around the sheet: cheaper than hashing three numbers)
    for (let i = 0; i < n; i++) {
      const h = ((Math.floor(x[i * 3] * inv) + 4096) * 73 + (Math.floor(x[i * 3 + 1] * inv) + 4096) * 5417 + (Math.floor(x[i * 3 + 2] * inv) + 4096) * 1021) & mask;
      next[i] = head[h];
      head[h] = i;
    }
    let p = this.pairs;
    let m = 0;
    for (let i = 0; i < n; i++) {
      const xi = x[i * 3], yi = x[i * 3 + 1], zi = x[i * 3 + 2];
      const ui = mat[i * 2], vi = mat[i * 2 + 1];
      const base = ((Math.floor(xi * inv) + 4096) * 73 + (Math.floor(yi * inv) + 4096) * 5417 + (Math.floor(zi * inv) + 4096) * 1021);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const h = (base + dx * 73 + dy * 5417 + dz * 1021 + size) & mask;
            for (let j = head[h]; j > i; j = next[j]) {
              const ax = xi - x[j * 3], ay = yi - x[j * 3 + 1], az = zi - x[j * 3 + 2];
              if (ax * ax + ay * ay + az * az > reach2) continue;
              const mx = ui - mat[j * 2], my = vi - mat[j * 2 + 1];
              if (mx * mx + my * my <= near2) continue;
              if (m + 2 > p.length) {
                const more = new Int32Array(p.length * 2);
                more.set(p);
                p = this.pairs = more;
              }
              p[m++] = i;
              p[m++] = j;
            }
          }
    }
    this.nPairs = m;
  }

  private solveEdges(): void {
    const { x, len } = this;
    const edges = this.sheet.edges;
    const ne = len.length;
    for (let e = 0; e < ne; e++) {
      const a = edges[e * 2] * 3;
      const b = edges[e * 2 + 1] * 3;
      const dx = x[b] - x[a];
      const dy = x[b + 1] - x[a + 1];
      const dz = x[b + 2] - x[a + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9;
      const s = 0.62 - (0.62 * len[e]) / d; // (a little over-relaxed: straightens in fewer rounds)
      x[a] += dx * s;
      x[a + 1] += dy * s;
      x[a + 2] += dz * s;
      x[b] -= dx * s;
      x[b + 1] -= dy * s;
      x[b + 2] -= dz * s;
    }
  }

  private solveContacts(k: number): void {
    const { x, pairs, gap, nPairs } = this;
    const g2 = gap * gap;
    for (let q = 0; q < nPairs; q += 2) {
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
    const nb = rest.length;
    for (let k = 0; k < nb; k++) {
      const p1 = bend[k * 4] * 3;
      const p2 = bend[k * 4 + 1] * 3;
      const p3 = bend[k * 4 + 2] * 3;
      const p4 = bend[k * 4 + 3] * 3;
      const x3 = x[p3], y3 = x[p3 + 1], z3 = x[p3 + 2];
      const ex = x[p4] - x3, ey = x[p4 + 1] - y3, ez = x[p4 + 2] - z3;
      const e2 = ex * ex + ey * ey + ez * ez;
      if (e2 < 1e-10) continue;
      const el = Math.sqrt(e2);
      const ax = x[p1] - x3, ay = x[p1 + 1] - y3, az = x[p1 + 2] - z3;
      const dx = x[p2] - x3, dy = x[p2 + 1] - y3, dz = x[p2 + 2] - z3;
      // n1 = a x (a - e) = e x a ; n2 = (d - e) x d = d x e (both along the face normals)
      let n1x = ey * az - ez * ay, n1y = ez * ax - ex * az, n1z = ex * ay - ey * ax;
      let n2x = dy * ez - dz * ey, n2y = dz * ex - dx * ez, n2z = dx * ey - dy * ex;
      const l1 = n1x * n1x + n1y * n1y + n1z * n1z;
      const l2 = n2x * n2x + n2y * n2y + n2z * n2z;
      if (l1 < 1e-8 || l2 < 1e-8) continue;
      const i1 = 1 / l1, i2 = 1 / l2;
      const is = Math.sqrt(i1 * i2);
      const cos = (n1x * n2x + n1y * n2y + n1z * n2z) * is;
      const sin = (((n1y * n2z - n1z * n2y) * ex + (n1z * n2x - n1x * n2z) * ey + (n1x * n2y - n1y * n2x) * ez) * is) / el;
      let d = angle(sin, cos) - rest[k];
      if (d > Math.PI) d -= 2 * Math.PI;
      else if (d < -Math.PI) d += 2 * Math.PI;
      if (plastic > 0) {
        const over = (d < 0 ? -d : d) - yieldAt[k];
        if (over > 0) {
          let r = rest[k] + (d < 0 ? -over : over) * plastic;
          if (r > 2.7) r = 2.7;
          else if (r < -2.7) r = -2.7;
          rest[k] = r;
          if (r * r > peak[k] * peak[k]) peak[k] = r;
        }
      }
      n1x *= i1; n1y *= i1; n1z *= i1;
      n2x *= i2; n2y *= i2; n2z *= i2;
      // gradients of the dihedral angle (Bridson et al. 2003)
      const a3 = -(ax * ex + ay * ey + az * ez) / el, b3 = el + a3;
      const c3 = -(dx * ex + dy * ey + dz * ez) / el, d3 = el + c3;
      const q3x = -b3 * n1x - d3 * n2x, q3y = -b3 * n1y - d3 * n2y, q3z = -b3 * n1z - d3 * n2z;
      const q4x = a3 * n1x + c3 * n2x, q4y = a3 * n1y + c3 * n2y, q4z = a3 * n1z + c3 * n2z;
      const sum = e2 * (i1 + i2) + q3x * q3x + q3y * q3y + q3z * q3z + q4x * q4x + q4y * q4y + q4z * q4z;
      // a creased edge is a weak hinge, so the bending gathers there and the facets between stay flat
      const pk = peak[k];
      const lam = (d * stiff[k]) / (sum * (1 + 4 * (pk < 0 ? -pk : pk)));
      const le = lam * el;
      x[p1] += le * n1x; x[p1 + 1] += le * n1y; x[p1 + 2] += le * n1z;
      x[p2] += le * n2x; x[p2 + 1] += le * n2y; x[p2 + 2] += le * n2z;
      x[p3] += lam * q3x; x[p3 + 1] += lam * q3y; x[p3 + 2] += lam * q3z;
      x[p4] += lam * q4x; x[p4 + 1] += lam * q4y; x[p4 + 2] += lam * q4z;
    }
  }

  /** One small time step. `force` moves the points (the hand, the table) before the constraints are solved. */
  step(force: (x: Float64Array) => void, o: StepOptions): void {
    const { x, prev, vel } = this;
    const m = x.length;
    for (let i = 0; i < m; i++) {
      prev[i] = x[i];
      x[i] += vel[i];
    }
    force(x);
    if (o.contact > 0 && this.tick++ % 2 === 0) this.buildPairs();
    this.solveBend(o.plastic);
    for (let it = 0; it < o.iters; it++) {
      if (it % 6 === 3) this.solveBend(0); // (many rounds over the edges alone would leave small sharp crumbs)
      this.solveEdges();
      if (o.contact > 0 && it % 3 === 1) this.solveContacts(o.contact);
    }
    const { keep, max } = o;
    for (let i = 0; i < m; i++) {
      let v = (x[i] - prev[i]) * keep;
      if (v > max) v = max;
      else if (v < -max) v = -max;
      vel[i] = v;
    }
  }

  /** Moves the whole sheet as it is: turned by `m` (row by row) about `from`, which comes to lie at `to`. */
  carry(m: readonly number[], from: readonly number[], to: readonly number[]): void {
    const { x, vel } = this;
    for (let i = 0; i < x.length; i += 3) {
      const a = x[i] - from[0], b = x[i + 1] - from[1], c = x[i + 2] - from[2];
      const u = vel[i], v = vel[i + 1], w = vel[i + 2];
      for (let k = 0; k < 3; k++) {
        x[i + k] = m[k * 3] * a + m[k * 3 + 1] * b + m[k * 3 + 2] * c + to[k];
        vel[i + k] = m[k * 3] * u + m[k * 3 + 1] * v + m[k * 3 + 2] * w;
      }
    }
  }

  /** Stops every point where it is. */
  still(): void {
    this.vel.fill(0);
  }

  /** How far edges are from their length, as a share (root mean square). For tests: paper does not stretch. */
  strain(): number {
    const { x, len } = this;
    const edges = this.sheet.edges;
    let s = 0;
    for (let e = 0; e < len.length; e++) {
      const a = edges[e * 2] * 3, b = edges[e * 2 + 1] * 3;
      s += (Math.hypot(x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]) / len[e] - 1) ** 2;
    }
    return Math.sqrt(s / len.length);
  }

  /** Largest yielded angle at each vertex (0..~2.7 rad), for the shading of creases while they form. */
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
