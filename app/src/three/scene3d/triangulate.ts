/**
 * Triangulates a paper outline (even-odd rings with holes) and fills its inside with an even mesh, so a sheet can bend.
 *
 * Ear clipping gives a first triangulation of the bare outline; its long edges are then split and lattice points are inserted
 * inside, each followed by Lawson flips (a constrained Delaunay mesh: the outline edges have no neighbour, so they never flip).
 * Coordinates are snapped to a 1/10000 mm lattice: the orientation tests are then exact in doubles. Pure and deterministic.
 */
import { Earcut } from 'three/src/extras/Earcut.js';
import { finish } from '../../util/steps';
import { dedupe, nestingDepths, pointInRing, rdp, removeSelfIntersections, signedArea, type Ring } from '../../geometry/polygon';

const Q = 1e4;
const snap = (v: number) => Math.round(v * Q) / Q;

export interface Tri2D {
  /** x, y per vertex (the plane of the rings, y up). */
  xy: Float64Array;
  /** Counter-clockwise. */
  index: Uint32Array;
  /** Directed outline edges a, b (paper on the left), chained loop by loop. */
  boundary: Uint32Array;
}

/** Sutherland-Hodgman against an axis-aligned box. */
export function clipRing(r: Ring, x0: number, y0: number, x1: number, y1: number): Ring {
  let pts = r;
  const cut = (inside: (p: readonly number[]) => boolean, at: (a: readonly number[], b: readonly number[]) => [number, number]) => {
    const out: Ring = [];
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[j];
      const b = pts[i];
      const ia = inside(a);
      const ib = inside(b);
      if (ia !== ib) out.push(at(a, b));
      if (ib) out.push([b[0], b[1]]);
    }
    pts = out;
  };
  const atX = (x: number) => (a: readonly number[], b: readonly number[]): [number, number] => [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])];
  const atY = (y: number) => (a: readonly number[], b: readonly number[]): [number, number] => [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y];
  cut((p) => p[0] >= x0, atX(x0));
  if (pts.length) cut((p) => p[0] <= x1, atX(x1));
  if (pts.length) cut((p) => p[1] >= y0, atY(y0));
  if (pts.length) cut((p) => p[1] <= y1, atY(y1));
  return pts;
}

/**
 * Takes out needles and slits thinner than `wide` (mm): paper has none, and a picture of the outline never shows them. A needle runs out
 * and back to the same place (under 8 degrees). A blunter point is a real one, however thin its last bit: cut or torn sides have
 * corners close to the tip, and measured from there the tip of a star is thin too.
 */
export function dropNeedles(r: Ring, wide = 0.04): Ring {
  const p = r.slice();
  for (let i = 0, still = 0; p.length > 3 && still < p.length; ) {
    const n = p.length;
    const a = p[(i + n - 1) % n], t = p[i % n], b = p[(i + 1) % n];
    const ux = t[0] - a[0], uy = t[1] - a[1], vx = b[0] - t[0], vy = b[1] - t[1];
    const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    // it turns back on itself, and the shorter side ends close to the longer one
    const back = ux * vx + uy * vy < -0.99 * lu * lv && Math.abs(ux * vy - uy * vx) / Math.max(lu, lv, 1e-9) < wide;
    if (back) {
      p.splice(i % n, 1);
      i = (i + n - 1) % n % p.length;
      still = 0;
    } else {
      i = (i + 1) % n;
      still++;
    }
  }
  return p;
}

/** Cleans rings for meshing: simplified to `eps`, snapped, no repeats, no self-crossings, no crumbs. */
export function cleanRings(rings: readonly Ring[], eps: number, minArea = 0.02): Ring[] {
  const out: Ring[] = [];
  for (const r of rings) {
    if (r.length < 3) continue;
    let s = rdp(r, eps, true).map(([x, y]) => [snap(x), snap(y)] as [number, number]) as Ring;
    s = dedupe(s, 0.5 / Q, true);
    if (s.length < 3) continue;
    s = dropNeedles(s);
    s = dedupe(removeSelfIntersections(s).map(([x, y]) => [snap(x), snap(y)] as [number, number]) as Ring, 0.5 / Q, true);
    if (s.length >= 3 && Math.abs(signedArea(s)) >= minArea) out.push(s);
  }
  return out;
}

const orient = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);

class Mesher {
  xy: number[] = [];
  v: number[] = [];
  /** Neighbour across the edge opposite corner i of a triangle; -1 = outline. */
  n: number[] = [];
  private last = 0;

  constructor(xy: number[], tris: number[]) {
    this.xy = xy;
    const edge = new Map<number, number>();
    const N = xy.length / 2;
    for (let k = 0; k < tris.length; k += 3) {
      let [a, b, c] = [tris[k], tris[k + 1], tris[k + 2]];
      const o = orient(xy[2 * a], xy[2 * a + 1], xy[2 * b], xy[2 * b + 1], xy[2 * c], xy[2 * c + 1]);
      if (Math.abs(o) < 1e-9) continue;
      if (o < 0) [b, c] = [c, b];
      const keys = [b * N + c, c * N + a, a * N + b];
      // (a bad outline can make ear clipping overlap itself: such a triangle is left out, its rim becomes outline)
      if (keys.some((q) => edge.has(q))) continue;
      const t = this.v.length / 3;
      this.v.push(a, b, c);
      this.n.push(-1, -1, -1);
      const rev = [c * N + b, a * N + c, b * N + a];
      for (let i = 0; i < 3; i++) {
        edge.set(keys[i], 3 * t + i);
        const o2 = edge.get(rev[i]);
        if (o2 !== undefined) {
          this.n[3 * t + i] = Math.floor(o2 / 3);
          this.n[o2] = t;
        }
      }
    }
    const all: number[] = [];
    for (let e = 0; e < this.v.length; e++) all.push(e);
    this.legalize(all);
  }

  private link(t: number, from: number, to: number): void {
    if (t < 0) return;
    for (let i = 0; i < 3; i++) if (this.n[3 * t + i] === from) {
      this.n[3 * t + i] = to;
      return;
    }
  }

  /** Lawson flips over a stack of half-edges (3 t + corner). */
  private legalize(stack: number[]): void {
    const { xy, v, n } = this;
    let guard = 60 * v.length + 1000;
    while (stack.length && guard-- > 0) {
      const e = stack.pop()!;
      const t = Math.floor(e / 3);
      const i = e % 3;
      const u = n[e];
      if (u < 0) continue;
      let j = 0;
      while (j < 3 && n[3 * u + j] !== t) j++;
      if (j === 3) continue;
      const p = v[3 * t + i];
      const a = v[3 * t + ((i + 1) % 3)];
      const b = v[3 * t + ((i + 2) % 3)];
      const q = v[3 * u + j];
      const px = xy[2 * p], py = xy[2 * p + 1], qx = xy[2 * q], qy = xy[2 * q + 1];
      const ax = xy[2 * a] - qx, ay = xy[2 * a + 1] - qy, bx = xy[2 * b] - qx, by = xy[2 * b + 1] - qy, cx = px - qx, cy = py - qy;
      // q inside the circle of (p, a, b)
      const det = (cx * cx + cy * cy) * (ax * by - bx * ay) - (ax * ax + ay * ay) * (cx * by - bx * cy) + (bx * bx + by * by) * (cx * ay - ax * cy);
      if (det <= 1e-7) continue;
      // both new triangles must be proper
      if (orient(px, py, xy[2 * a], xy[2 * a + 1], qx, qy) <= 1e-9 || orient(px, py, qx, qy, xy[2 * b], xy[2 * b + 1]) <= 1e-9) continue;
      const tB = n[3 * t + ((i + 1) % 3)]; // across (b, p)
      const tA = n[3 * t + ((i + 2) % 3)]; // across (p, a)
      const uA = n[3 * u + ((j + 1) % 3)]; // u = (q, b, a): across (a, q)
      const uB = n[3 * u + ((j + 2) % 3)]; // across (q, b)
      v[3 * t] = p; v[3 * t + 1] = a; v[3 * t + 2] = q;
      n[3 * t] = uA; n[3 * t + 1] = u; n[3 * t + 2] = tA;
      v[3 * u] = p; v[3 * u + 1] = q; v[3 * u + 2] = b;
      n[3 * u] = uB; n[3 * u + 1] = tB; n[3 * u + 2] = t;
      this.link(uA, u, t);
      this.link(tB, t, u);
      stack.push(3 * t, 3 * t + 2, 3 * u, 3 * u + 1);
    }
  }

  /** Splits outline edges longer than `max` (flips can move an edge into a slot already passed: pass by pass until none is left). */
  splitOutline(max: number): void {
    for (let pass = 0; pass < 20 && this.splitPass(max); pass++);
  }

  private splitPass(max: number): number {
    const { xy, v, n } = this;
    let done = 0;
    for (let e = 0; e < v.length; e++) {
      for (;;) {
        if (n[e] !== -1) break;
        const t = Math.floor(e / 3);
        const i = e % 3;
        const p = v[3 * t + i];
        const a = v[3 * t + ((i + 1) % 3)];
        const b = v[3 * t + ((i + 2) % 3)];
        const dx = xy[2 * b] - xy[2 * a], dy = xy[2 * b + 1] - xy[2 * a + 1];
        const parts = Math.ceil(Math.hypot(dx, dy) / max);
        if (parts < 2) break;
        const f = Math.ceil(parts / 2) / parts;
        const mx = snap(xy[2 * a] + dx * f), my = snap(xy[2 * a + 1] + dy * f);
        if (orient(xy[2 * p], xy[2 * p + 1], xy[2 * a], xy[2 * a + 1], mx, my) <= 1e-7 || orient(xy[2 * p], xy[2 * p + 1], mx, my, xy[2 * b], xy[2 * b + 1]) <= 1e-7) break;
        const m = xy.length / 2;
        xy.push(mx, my);
        const nb = n[3 * t + ((i + 1) % 3)]; // across (b, p)
        const na = n[3 * t + ((i + 2) % 3)]; // across (p, a)
        const u = v.length / 3;
        v[3 * t] = p; v[3 * t + 1] = a; v[3 * t + 2] = m;
        n[3 * t] = -1; n[3 * t + 1] = u; n[3 * t + 2] = na;
        v.push(p, m, b);
        n.push(-1, nb, t);
        this.link(nb, t, u);
        this.legalize([3 * t + 2, 3 * u + 1]);
        done++;
        // (this slot may hold another edge after the flips: look at it again)
      }
    }
    return done;
  }

  private locate(x: number, y: number): number {
    const { xy, v, n } = this;
    let t = this.last;
    for (let s = 0; s < 400; s++) {
      let next = -2;
      for (let i = 0; i < 3; i++) {
        const a = v[3 * t + ((i + 1) % 3)];
        const b = v[3 * t + ((i + 2) % 3)];
        if (orient(xy[2 * a], xy[2 * a + 1], xy[2 * b], xy[2 * b + 1], x, y) < 0) {
          next = n[3 * t + i];
          if (next >= 0) break;
        }
      }
      if (next === -2) return t;
      if (next === -1) break;
      t = next;
    }
    // (the way led over the outline: all of them, one after the other. On a torn card that is thousands for each of the first points, so no list is made for it)
    for (let k = 0; k < v.length; k += 3) {
      const a = 2 * v[k], b = 2 * v[k + 1], c = 2 * v[k + 2], ax = xy[a], ay = xy[a + 1], bx = xy[b], by = xy[b + 1];
      if (!(orient(ax, ay, bx, by, x, y) >= 0)) continue;
      const cx = xy[c], cy = xy[c + 1];
      if (orient(bx, by, cx, cy, x, y) >= 0 && orient(cx, cy, ax, ay, x, y) >= 0) return k / 3;
    }
    return -1;
  }

  insert(x0: number, y0: number): void {
    const { xy, v, n } = this;
    const x = snap(x0), y = snap(y0);
    const t = this.locate(x, y);
    if (t < 0) return;
    this.last = t;
    const [a, b, c] = [v[3 * t], v[3 * t + 1], v[3 * t + 2]];
    const eps = 1e-6;
    // on an edge or a corner: leave it (the lattice is slanted, so this is rare)
    if (
      orient(xy[2 * a], xy[2 * a + 1], xy[2 * b], xy[2 * b + 1], x, y) <= eps ||
      orient(xy[2 * b], xy[2 * b + 1], xy[2 * c], xy[2 * c + 1], x, y) <= eps ||
      orient(xy[2 * c], xy[2 * c + 1], xy[2 * a], xy[2 * a + 1], x, y) <= eps
    )
      return;
    const p = xy.length / 2;
    xy.push(x, y);
    const [na, nb, nc] = [n[3 * t], n[3 * t + 1], n[3 * t + 2]];
    const u = v.length / 3;
    const w = u + 1;
    v[3 * t] = p; v[3 * t + 1] = b; v[3 * t + 2] = c;
    n[3 * t] = na; n[3 * t + 1] = u; n[3 * t + 2] = w;
    v.push(p, c, a, p, a, b);
    n.push(nb, w, t, nc, t, u);
    this.link(nb, t, u);
    this.link(nc, t, w);
    this.legalize([3 * t, 3 * u, 3 * w]);
  }

  finish(): Tri2D {
    const { v, n } = this;
    const from = new Map<number, number[]>();
    let edges = 0;
    for (let e = 0; e < v.length; e++) {
      if (n[e] !== -1) continue;
      const t = Math.floor(e / 3);
      const a = v[3 * t + ((e + 1) % 3)];
      const b = v[3 * t + ((e + 2) % 3)];
      const l = from.get(a);
      if (l) l.push(b);
      else from.set(a, [b]);
      edges++;
    }
    const boundary = new Uint32Array(edges * 2);
    let k = 0;
    for (const start of from.keys()) {
      let a = start;
      for (let l = from.get(a); l && l.length; l = from.get(a)) {
        const b = l.pop()!;
        boundary[k++] = a;
        boundary[k++] = b;
        a = b;
      }
    }
    return { xy: Float64Array.from(this.xy), index: Uint32Array.from(v), boundary };
  }
}

/**
 * Meshes `rings` (even-odd, cleaned by cleanRings, y up) with edges of about `spacing` mm. `inner(x, y)`: distance to the outline
 * in mm (+ inside); `rim`: a row of points this far in from the outline; lattice points closer than 0.45 spacing to it are left out. `fine`: where the lattice is that much finer; `nearer`: a second row between the first and the outline, this far in. null when nothing is left to mesh.
 */
export const triangulateSheet = (...a: Parameters<typeof triangulateSteps>): Tri2D | null => finish(triangulateSteps(...a));

/** triangulateSheet() in small parts. */
export function* triangulateSteps(rings: readonly Ring[], spacing: number, inner: (x: number, y: number) => number, rim = 0, fine?: { mm: number; at: (x: number, y: number) => boolean }, nearer = 0): Generator<void, Tri2D | null> {
  if (!rings.length) return null;
  const depth = nestingDepths(rings);
  const xy: number[] = [];
  const tris: number[] = [];
  for (let i = 0; i < rings.length; i++) {
    if (depth[i] % 2) continue;
    const flat: number[] = [];
    const holes: number[] = [];
    const push = (r: Ring) => r.forEach(([x, y]) => flat.push(x, y));
    push(rings[i]);
    for (let j = 0; j < rings.length; j++)
      if (depth[j] === depth[i] + 1 && pointInRing(rings[j][0][0], rings[j][0][1], rings[i])) {
        holes.push(flat.length / 2);
        push(rings[j]);
      }
    const base = xy.length / 2;
    for (const t of Earcut.triangulate(flat, holes, 2)) tris.push(base + t);
    for (const c of flat) xy.push(c);
  }
  yield;
  const m = new Mesher(xy, tris);
  if (!m.v.length) return null;
  m.splitOutline(Math.min(spacing, rim ? 2.5 * rim : Infinity, fine ? 2 * fine.mm : Infinity));
  if (rim) {
    // a row of points just inside the outline, for a rim that is not as thick as the sheet
    const { boundary: b, xy: q } = m.finish(), nx = new Float64Array(q.length / 2), ny = new Float64Array(q.length / 2);
    for (let k = 0; k < b.length; k += 2) {
      const dx = q[2 * b[k + 1]] - q[2 * b[k]], dy = q[2 * b[k + 1] + 1] - q[2 * b[k] + 1], l = Math.hypot(dx, dy) || 1;
      for (const i of [b[k], b[k + 1]]) { nx[i] -= dy / l; ny[i] += dx / l; }
    }
    for (let k = 0; k < b.length; k += 2) {
      const i = b[k], l = Math.hypot(nx[i], ny[i]), x = q[2 * i] + (nx[i] / l) * rim, y = q[2 * i + 1] + (ny[i] / l) * rim;
      if (l > 0.3 && inner(x, y) > 0.55 * rim) m.insert(x, y);
    }
    // (between the points of the first row: behind them they would lie on its very edges, and be left out)
    if (nearer) for (let k = 0; k < b.length; k += 2) {
      const i = 2 * b[k], j = 2 * b[k + 1], dx = q[j] - q[i], dy = q[j + 1] - q[i + 1], l = Math.hypot(dx, dy);
      if (!(l > 0.5 * nearer)) continue;
      for (const at of l > 2 * nearer ? [0.25, 0.75] : [0.5]) {
        const x = q[i] + dx * at - (dy / l) * nearer, y = q[i + 1] + dy * at + (dx / l) * nearer;
        if (inner(x, y) > 0.55 * nearer) m.insert(x, y);
      }
    }
  }
  yield;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const [x, y] of r) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  if (fine) {
    // (before the wide lattice, while the walk from point to point is short; to and fro for the same reason)
    const step = fine.mm, n = Math.ceil((x1 - x0) / step);
    yield;
    for (let y = y0 + step * 0.4, r = 0, seen = 0, laid = 0; y < y1; y += step * 0.866, r++) for (let i = 0; i < n; i++) {
      if (++seen % 6000 === 0) yield;
      const k = r % 2 ? n - 1 - i : i, x = x0 + step * (k + (r % 2 ? 0.27 : 0.77)), yy = y + (x - x0) * 0.013;
      if (!(fine.at(x, yy) && inner(x, yy) > 0.4 * step)) continue;
      m.insert(x, yy);
      // (the first ones are looked for among the long thin triangles of the outline, and take longest)
      if (++laid % (laid < 200 ? 10 : 100) === 0) yield;
    }
  }
  if (fine) yield;
  const dy = spacing * 0.866;
  let row = 0;
  for (let y = y0 + dy * 0.5; y < y1; y += dy, row++) {
    if (row % 12 === 11) yield;
    // (slanted a little, so no lattice point falls on a straight horizontal or vertical cut's diagonal)
    for (let x = x0 + spacing * (row % 2 ? 0.27 : 0.77); x < x1; x += spacing) {
      const yy = y + (x - x0) * 0.013;
      if (inner(x, yy) > 0.45 * spacing && !fine?.at(x, yy)) m.insert(x, yy);
    }
  }
  return m.finish();
}
