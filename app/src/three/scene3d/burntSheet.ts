/**
 * Paper at the rim of what fire took of it: thinner than the sheet, and bent. Char shrinks, so the last few mm of a burnt sheet curl, more where the
 * char is wider and by turns round the hole (burn/look.ts, burn/rag.ts: the same bend that Standard draws as light and shade). Both 3D views use it.
 */
import { CURL_MM, curlMm } from '../../burn/look';
import { ragAt, ragTileSteps } from '../../burn/rag';
import { distanceToSeeds } from '../../geometry/edt';
import { fbm2D } from '../../geometry/noise';
import { CHAR_FACE_MM } from '../material/charSide';
import { finish } from '../../util/steps';
import { smoothed } from './heightfield';
import type { Mesh3D, Scene3D } from './types';

/** How far a spot is from what the fire took, mm (sheet, y up); below 0 it is gone. */
export type Fire = ((x: number, y: number) => number) & { soon?: () => Generator<void, void> };
/** How far the rim is bent up at a spot, mm (sheet, y up). The same `key` = the same bend. */
export interface Curl {
  key: string;
  at(x: number, y: number): number;
  /** The heights it is read off. Given with one that changes a little at a time: a sheet then keeps its points wherever they are the same (bentAnew). */
  lattice?(): Lattice;
}
/** Heights every LATTICE_MM from x0, y0 on, row by row. */
interface Lattice { x0: number; y0: number; w: number; h: number; z: Float32Array }

/** Paper burns away in its thickness too: at the very rim this share of it is left, and as far in as this, mm, it is whole again (smoothstep between). */
export const RIM_SHARE = 0.25, THINS_MM = 1;
/** Triangles there are cut up until their sides are no longer than this, mm: a slope needs corners. */
const FINE_MM = 0.25, COARSE_MM = 0.35;
/** And at the very rim, so near to it, mm, no longer than this: what is char there ends in a line, not in a row of teeth. */
const RIM_MM = 0.3, FINEST_MM = 0.15;
/** The cut outline of a hole follows the fire map only so closely, mm: a point this near may lie on it. */
const OUTLINE_MM = 0.1;
/** How thick the paper is at `d` mm from what the fire took, as a share of the sheet. */
export const leftAt = (d: number): number => RIM_SHARE + (1 - RIM_SHARE) * smooth(0, THINS_MM, d);

const PARTS = ['position', 'normal', 'uv', 'paperMm', 'edgeMm', 'nearFire', 'inkXY', 'onLeaf'] as const, SIZE = { position: 3, normal: 3, uv: 2, paperMm: 2, edgeMm: 1, nearFire: 1, inkXY: 2, onLeaf: 4 } as const;
const thin = new WeakMap<Mesh3D, { name: string; mesh: Mesh3D }>();
const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** What a sheet thinned by thinSteps is known by; that sheet, if it was made before; and one that a worker made (raytrace/shape/sheetWork.ts). */
const thinName = (thick: number, coarse: number, was: number, curl?: string): string => `${thick} ${coarse} ${was} ${curl ?? ''}`;
export const thinKept = (m: Mesh3D, thick: number, curl?: string): Mesh3D | null => { const had = thin.get(m); return had?.name === thinName(thick, COARSE_MM, 0, curl) ? had.mesh : null; };
export const keepThin = (m: Mesh3D, thick: number, curl: string | undefined, mesh: Mesh3D): void => void thin.set(m, { name: thinName(thick, COARSE_MM, 0, curl), mesh });
/**
 * A sheet of `thick` mm, thinner towards what the fire took of it: both faces come in by the same, its cut side is lower, and a film on its front goes
 * down with it. Its own cut edge stays as thick as it is wherever no fire was. Nothing gapes: an edge that two faces share is cut up alike in both.
 * `curl`: how the rim bends, both faces and what lies on them alike; with a `thick` of 0 that is all that is done. `was`: the sheet is thin at the rim
 * already, of so many mm, and only its new points are told how thick it is where they are (half way along a side of 5 mm it is whole).
 */
export function thinned(m: Mesh3D, fire: Fire, thick: number, curl: Curl | null = null, coarse = COARSE_MM, was = 0): Mesh3D {
  const steps = thinSteps(m, fire, thick, curl, coarse, was);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
/** A number for a side between two points, whichever of them comes first. (A Map by one number for both made a new object of each that it was asked for.) */
class Sides {
  private at = new Int32Array(3 * 1024).fill(-1);
  private mask = 1023;
  size = 0;
  /** Where the side is, or the free place for it. */
  private find(lo: number, hi: number): number {
    const { at, mask } = this;
    for (let k = (Math.imul(lo, 0x9e3779b1) ^ Math.imul(hi, 0x85ebca6b)) >>> 7; ; k++) {
      const q = 3 * (k & mask);
      if (at[q] === -1 || (at[q] === lo && at[q + 1] === hi)) return q;
    }
  }
  /** NONE where there is none. */
  get(i: number, j: number): number {
    const q = i < j ? this.find(i, j) : this.find(j, i);
    return this.at[q] === -1 ? NONE : this.at[q + 2];
  }
  set(i: number, j: number, v: number): void {
    const lo = Math.min(i, j), hi = Math.max(i, j), q = this.find(lo, hi);
    if (this.at[q] === -1) {
      this.at[q] = lo;
      this.at[q + 1] = hi;
      this.size++;
    }
    this.at[q + 2] = v;
    if (this.size * 2 <= this.mask) return;
    const was = this.at;
    this.mask = 2 * this.mask + 1;
    this.at = new Int32Array(3 * (this.mask + 1)).fill(-1);
    for (let k = 0; k < was.length; k += 3) if (was[k] !== -1) { const to = this.find(was[k], was[k + 1]); this.at[to] = was[k]; this.at[to + 1] = was[k + 1]; this.at[to + 2] = was[k + 2]; }
  }
}
const NONE = -2;

/** Every so many triangles or points thinSteps lets the caller go on. */
const STEP = 2048;
/**
 * How a sheet was cut up near the fire, for the same sheet at other heights: that hangs on its outline and the fire alone. Where something under it was moved it
 * is laid down anew and only its heights differ: its new points are made by the same list then, and the fire is not asked again.
 * `made` holds of each new point the two it lies between (the same twice: it is a copy); `near`, `from` and `slope` what the fire said at the points.
 */
export interface CutPlan {
  name: string;
  of: Pick<Mesh3D, 'index' | 'position' | 'nearFire'>;
  made: Int32Array;
  near: Float64Array | null;
  index: Uint32Array;
  groups: Mesh3D['groups'];
  /** Of each point: which way it goes where the sheet is thinner, -1 down, 1 up, 0 it stays. */
  way: Int8Array;
  from: Float64Array;
  slope: Float64Array;
}
/**
 * Where a sheet's plan is kept between builds; who keeps it says by its name that the fire is the same. `free`: how its edge lifts where nothing holds it.
 * `last`: as it was bent last (`called` by what plans are called by), from which mesh and by which lift.
 */
export interface PlanKept { plan?: CutPlan; free?: FreeLift; last?: { called: string; of: Mesh3D; mesh: Mesh3D; lift: Lattice } }
const sameList = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
};
/** The same points seen from above, in the same triangles, as near to the fire? */
function samePlace(a: CutPlan['of'], b: CutPlan['of']): boolean {
  const p = a.position, q = b.position;
  if (p.length !== q.length || !a.nearFire !== !b.nearFire) return false;
  for (let i = 0; i < p.length; i += 3) if (!Object.is(p[i], q[i]) || !Object.is(p[i + 1], q[i + 1])) return false;
  return sameList(a.index, b.index) && (!a.nearFire || sameList(a.nearFire, b.nearFire!));
}
/** Point `v` goes up with the rim, and its normal turns with it. `Q`, `N`: where the points are and their normals, three numbers each. */
function bend(Q: number[] | Float64Array, N: number[] | Float64Array, v: number, curl: Curl): void {
  const x = Q[3 * v], y = Q[3 * v + 1], up = N[3 * v + 2];
  Q[3 * v + 2] += curl.at(x, y);
  if (Math.abs(up) < 0.5) return;
  const D = 0.15, nx = N[3 * v] - (up * (curl.at(x + D, y) - curl.at(x - D, y))) / (2 * D), ny = N[3 * v + 1] - (up * (curl.at(x, y + D) - curl.at(x, y - D))) / (2 * D), l = Math.hypot(nx, ny, up);
  N[3 * v] = nx / l;
  N[3 * v + 1] = ny / l;
  N[3 * v + 2] = up / l;
}
/** ... and comes in as far as the paper is thinner there, `d` mm from the fire. `slopes`: what the fire said of this point before (`s`: its place in that list). */
function thinAt(Q: number[] | Float64Array, N: number[] | Float64Array, v: number, way: number, d: number, fire: Fire, thick: number, slopes: Float64Array | null, s = v): void {
  const E = 0.05, x = Q[3 * v], y = Q[3 * v + 1], up = N[3 * v + 2], slope = (dx: number, dy: number): number => (thick * (leftAt(fire(x + dx, y + dy)) - leftAt(fire(x - dx, y - dy)))) / (4 * E);
  Q[3 * v + 2] += (way * thick * (1 - leftAt(d))) / 2;
  if (Math.abs(up) < 0.5) return; // (a cut side)
  let sx = slopes ? slopes[2 * s] : NaN, sy = slopes ? slopes[2 * s + 1] : NaN;
  if (sx !== sx) (sx = slope(E, 0)), (sy = slope(0, E)), slopes && ((slopes[2 * s] = sx), (slopes[2 * s + 1] = sy));
  const nx = N[3 * v] - sx, ny = N[3 * v + 1] - sy, l = Math.hypot(nx, ny, up);
  N[3 * v] = nx / l;
  N[3 * v + 1] = ny / l;
  N[3 * v + 2] = up / l;
}
/**
 * The sheet `m`, that was bent by `old` into `was`, bent by `curl`: only the points near which the lift is another are worked out, from the very numbers
 * they were worked out from before, and the rest are copied. The same mesh, to the last bit, as if all of them were.
 */
function* bentAnew(m: Mesh3D, plan: CutPlan, was: Mesh3D, old: Lattice, curl: Curl, fire: Fire, thick: number): Generator<void, Mesh3D> {
  const now = curl.lattice!(), { w, h, x0, y0 } = now, other = new Uint8Array(w * h);
  yield;
  // (a point reads the heights of two cells before it to three after it: smoothed, and bend asks a little beside it)
  let any = false;
  for (let k = 0; k < other.length; k++) if (!Object.is(old.z[k], now.z[k])) {
    const i = k % w, j = (k - i) / w, a = Math.max(0, i - 3), b = Math.min(w, i + 3);
    for (let r = Math.max(0, j - 3); r <= Math.min(h - 1, j + 2); r++) other.fill(1, r * w + a, r * w + b);
    any = true;
  }
  if (!any) return was;
  const { made, from, way, slope } = plan, first = m.position.length / 3, n = was.position.length / 3, known = new Map<number, readonly number[]>();
  /** Where it is and its normal before anything was bent: of a new point from the two it lies between (a mesh holds them rounded, and its bend was asked for before that). */
  const before = (v: number): readonly number[] => {
    if (v < first) return [m.position[3 * v], m.position[3 * v + 1], m.position[3 * v + 2], m.normal[3 * v], m.normal[3 * v + 1], m.normal[3 * v + 2]];
    let q = known.get(v);
    if (!q) {
      const i = made[2 * (v - first)], j = made[2 * (v - first) + 1], t = i === j ? 0 : 0.5, a = before(i), b = before(j);
      known.set(v, (q = a.map((z, c) => z * (1 - t) + b[c] * t)));
    }
    return q;
  };
  const position = was.position.slice(), normal = was.normal.slice(), Q = new Float64Array(3), N = new Float64Array(3);
  yield;
  for (let v = 0, done = 0; v < n; v++) {
    if (v % (8 * STEP) === 8 * STEP - 1) yield;
    if (from[v] > CURL_MM + 1) continue;
    const i = Math.min(w - 1, Math.max(0, Math.floor((position[3 * v] - x0) / LATTICE_MM))), j = Math.min(h - 1, Math.max(0, Math.floor((position[3 * v + 1] - y0) / LATTICE_MM)));
    if (!other[j * w + i]) continue;
    if (++done % STEP === 0) yield;
    [Q[0], Q[1], Q[2], N[0], N[1], N[2]] = before(v);
    bend(Q, N, 0, curl);
    if (thick && way[v] && from[v] < THINS_MM) thinAt(Q, N, 0, way[v], from[v], fire, thick, slope, v);
    position[3 * v + 2] = Q[2];
    normal.set(N, 3 * v);
  }
  return { ...was, position, normal };
}
/** thinned, in steps (buildSteps): the same mesh, and the page is not held while a large sheet is cut up. */
export function* thinSteps(m: Mesh3D, fire: Fire, thick: number, curl: Curl | null = null, coarse = COARSE_MM, was = 0, keep?: PlanKept): Generator<void, Mesh3D> {
  const kept = thin.get(m), name = thinName(thick, coarse, was, curl?.key);
  if (kept?.name === name) return kept.mesh;
  // (`was`: what its new points are told hangs on more than the plan)
  const planned = was ? undefined : keep, called = `${thick} ${coarse} ${!!curl}`, old = planned?.plan, { last } = planned ?? {};
  if (old?.name === called && last?.called === called && last.of === m && curl?.lattice) {
    const mesh = yield* bentAnew(m, old, last.mesh, last.lift, curl, fire, thick);
    planned!.last = { called, of: m, mesh, lift: curl.lattice() };
    thin.set(m, { name, mesh });
    return mesh;
  }
  const plan = old?.name === called && samePlace(old.of, m) ? old : null;
  // (what the fire and the lift of the edge work out the first time they are asked, in parts: asked below, each of them was one long stop)
  if (!plan && fire.soon) yield* fire.soon();
  if (curl) yield* ragTileSteps();
  const src = PARTS.filter((k) => m[k]), a = Object.fromEntries(src.map((k) => [k, Array.from(m[k]!)])) as Record<(typeof PARTS)[number], number[]>, P = a.position;
  const lists = src.map((k) => a[k]), wides = src.map((k) => SIZE[k]);
  let n = P.length / 3;
  const fine = thick > 0 ? FINEST_MM : coarse;
  /** Of each point: the share of the sheet gone there, and how much of what its two neighbours gave it is too much. */
  const gone = was && a.nearFire ? a.nearFire.map((v) => 1 - leftAt(1 - v)) : null, spare = gone?.map(() => 0);
  const made: number[] = [], near: number[] = [], first = n, ways: number[] = plan ? [] : new Array(n).fill(0);
  /** A point a part of the way from i to j. */
  const between = (i: number, j: number, t: number): number => {
    for (let q = 0; q < lists.length; q++) { const l = lists[q], w = wides[q]; for (let c = 0; c < w; c++) l.push(l[w * i + c] * (1 - t) + l[w * j + c] * t); }
    // (asked anew: half way along a side of 5 mm it is not half as near)
    if (a.nearFire && t > 0) a.nearFire[n] = plan ? plan.near![n - first] : Math.min(a.nearFire[n], Math.max(0, 1 - fire(P[3 * n], P[3 * n + 1])));
    if (!plan) ways.push(0);
    if (planned && !plan) made.push(i, t > 0 ? j : i), a.nearFire && near.push(a.nearFire[n]);
    if (gone && spare) {
      const given = gone[i] * (1 - t) + gone[j] * t, real = t > 0 ? Math.min(given, 1 - leftAt((1 - a.nearFire[n] - OUTLINE_MM) / (THINS_MM - OUTLINE_MM))) : given;
      gone.push(real);
      spare.push(spare[i] * (1 - t) + spare[j] * t + given - real);
    }
    return n++;
  };
  const wide = (i: number, j: number): number => Math.hypot(P[3 * j] - P[3 * i], P[3 * j + 1] - P[3 * i + 1]);
  const asked = new Sides(), short = fine * fine * (1 - 1e-9);
  const long = (i: number, j: number): boolean => {
    const dx = P[3 * j] - P[3 * i], dy = P[3 * j + 1] - P[3 * i + 1];
    // (surely shorter: most are)
    if (dx * dx + dy * dy < short) return false;
    const l = Math.hypot(dx, dy);
    if (!(l > fine)) return false;
    let v = asked.get(i, j);
    if (v === NONE) {
      const d = fire((P[3 * i] + P[3 * j]) / 2, (P[3 * i + 1] + P[3 * j + 1]) / 2) - l / 2;
      asked.set(i, j, (v = (thick > 0 && (l > FINE_MM ? d < THINS_MM : d < RIM_MM)) || (!!curl && l > coarse && d < CURL_MM) ? 1 : 0));
    }
    return v === 1;
  };
  /** Sides of the faces that were halved, by where they lie: the cut side below them is halved alike. */
  const halved = new Map<number, Set<number>>(), HALF = 2 ** 24, spot = (i: number): number => (Math.round(P[3 * i] * 2e3) + HALF) * 2 * HALF + Math.round(P[3 * i + 1] * 2e3) + HALF;
  const halve = (i: number, j: number): void => { const x = spot(i), y = spot(j), a = Math.min(x, y), l = halved.get(a); if (l) l.add(Math.max(x, y)); else halved.set(a, new Set([Math.max(x, y)])); };
  const isHalved = (i: number, j: number): boolean => { const x = spot(i), y = spot(j); return halved.get(Math.min(x, y))?.has(Math.max(x, y)) ?? false; };
  /** Triangles cut up in rounds, the longest side of each always with the others: no slivers, no corner on a neighbour's side. */
  const refined = function* (t: number[]): Generator<void, number[]> {
    /** Of each triangle, for the rounds to come: 1 none of its sides is too long, 2 it begins at its longest side. Neither changes while it is whole. */
    let calm: number[] = new Array(t.length / 3).fill(0);
    for (let round = 0; round < 16; round++) {
      // (`ends`: the points where a side to be halved ends. A triangle with fewer than two of them has none)
      const cut = new Sides(), ends = new Uint8Array(n);
      for (let k = 0; k < t.length; k += 3) {
        if (k % (3 * STEP) === 3 * STEP - 3 || (!round && k % 768 === 765)) yield;
        if (calm[k / 3] & 1) continue;
        let any = false;
        for (let c = 0; c < 3; c++) { const i = t[k + c], j = t[k + ((c + 1) % 3)]; if (long(i, j)) cut.set(i, j, -1), (ends[i] = ends[j] = 1), (any = true); }
        if (!any) calm[k / 3] |= 1;
      }
      if (!cut.size) break;
      yield;
      // (each triangle begins at its longest side; of two alike the one farther right or up, so that both faces of the sheet are cut up the same)
      const over = (i: number, j: number, l: number, p: number, q: number, m: number): boolean => Math.abs(l - m) > 1e-7 ? l > m : (P[3 * i] + P[3 * j] - P[3 * p] - P[3 * q] || P[3 * i + 1] + P[3 * j + 1] - P[3 * p + 1] - P[3 * q + 1]) > 0;
      for (let k = 0; k < t.length; k += 3) {
        if (calm[k / 3] & 2) continue;
        calm[k / 3] |= 2;
        const x = t[k], y = t[k + 1], z = t[k + 2], xy = wide(x, y), yz = wide(y, z), zx = wide(z, x);
        if (over(y, z, yz, x, y, xy) && over(y, z, yz, z, x, zx)) { t[k] = y; t[k + 1] = z; t[k + 2] = x; } else if (over(z, x, zx, x, y, xy) && over(z, x, zx, y, z, yz)) { t[k] = z; t[k + 1] = x; t[k + 2] = y; }
      }
      for (let more = true; more; ) {
        more = false;
        for (let k = 0; k < t.length; k += 3) {
          const x = t[k], y = t[k + 1], z = t[k + 2];
          if (!ends[z] || !(ends[x] || ends[y])) continue;
          if (cut.get(x, y) === NONE && (cut.get(y, z) !== NONE || cut.get(z, x) !== NONE)) { cut.set(x, y, -1); ends[x] = ends[y] = 1; more = true; }
        }
      }
      const mid = (i: number, j: number): number => {
        const v = cut.get(i, j);
        if (v !== -1) return v === NONE ? -1 : v;
        halve(i, j);
        const at = between(Math.min(i, j), Math.max(i, j), 0.5);
        cut.set(i, j, at);
        return at;
      };
      yield;
      const next: number[] = [], still: number[] = [];
      for (let k = 0; k < t.length; k += 3) {
        if (k % (3 * STEP) === 3 * STEP - 3) yield;
        const x = t[k], y = t[k + 1], z = t[k + 2], m1 = ends[x] && ends[y] ? mid(x, y) : -1;
        if (m1 < 0) { next.push(x, y, z); still.push(calm[k / 3]); continue; }
        const m2 = mid(y, z), m3 = mid(z, x);
        if (m2 < 0) next.push(m1, y, z), still.push(0); else next.push(m1, y, m2, m1, m2, z), still.push(0, 0);
        if (m3 < 0) next.push(x, m1, z), still.push(0); else next.push(x, m1, m3, m3, m1, z), still.push(0, 0);
      }
      t = next;
      calm = still;
      yield;
    }
    return t;
  };
  const index: number[] = [], groups: Mesh3D['groups'] = plan?.groups ?? [];
  if (plan) for (let k = 0; k < plan.made.length; k += 2) {
    if (k % (2 * STEP) === 2 * STEP - 2) yield;
    const i = plan.made[k], j = plan.made[k + 1];
    between(i, j, i === j ? 0 : 0.5);
  } else for (const g of m.groups) {
    const start = index.length;
    if (g.part === 'wall') for (let k = g.start; k < g.start + g.count; k += 6) {
      // (four corners: top a, bottom a, bottom b, top b)
      const q = Math.min(m.index[k], m.index[k + 1], m.index[k + 2]), turn = [0, 1, 2, 3, 4, 5].map((c) => m.index[k + c] - q);
      const cut = (ta: number, ba: number, bb: number, tb: number): void => {
        if (isHalved(ta, tb)) {
          const top = between(ta, tb, 0.5), low = between(ba, bb, 0.5);
          cut(ta, ba, low, top);
          cut(top, low, bb, tb);
          return;
        }
        // (the edge builder asks for the four in a row)
        const at = n;
        for (const v of [ta, ba, bb, tb]) between(v, v, 0);
        for (const c of turn) index.push(at + c);
        ways[at] = ways[at + 3] = -1;
        ways[at + 1] = ways[at + 2] = 1;
      };
      cut(q, q + 1, q + 2, q + 3);
    } else for (const v of yield* refined([...m.index.subarray(g.start, g.start + g.count)])) {
      index.push(v);
      ways[v] = g.part === 'front' ? -1 : 1;
    }
    groups.push({ part: g.part, start, count: index.length - start });
  }
  const way = plan?.way ?? Int8Array.from(ways);
  if (spare) for (let v = 0; v < n; v++) if (way[v]) P[3 * v + 2] -= (way[v] * was * spare[v]) / 2;
  yield;
  /** How far each point is from the fire, asked once; NaN: not yet. */
  const from = plan?.from ?? new Float64Array(n).fill(NaN), dist = (v: number): number => { let d = from[v]; if (d !== d) from[v] = d = fire(P[3 * v], P[3 * v + 1]); return d; };
  if (curl) for (let v = 0; v < n; v++) {
    if (v % STEP === STEP - 1) yield;
    if (dist(v) <= CURL_MM + 1) bend(P, a.normal, v, curl);
  }
  // (a rim that is bent up shows its underside: that is char as far as it bends, or it was a white patch over the hole)
  if (was && curl && a.nearFire) for (let v = 0; v < n; v++) if (way[v]) {
    const d = way[v] > 0 ? fire(P[3 * v], P[3 * v + 1]) : Infinity;
    if (d < CURL_MM && Math.abs(a.normal[3 * v + 2]) > 0.5) a.nearFire[v] = Math.max(a.nearFire[v], 1 - (CHAR_FACE_MM * Math.max(0, d)) / CURL_MM);
  }
  yield;
  const slopes = plan?.slope ?? (planned ? new Float64Array(2 * n).fill(NaN) : null);
  for (let v = 0; v < n; v++) {
    if (v % STEP === STEP - 1) yield;
    if (!way[v]) continue;
    const d = thick ? dist(v) : Infinity;
    if (d < THINS_MM) thinAt(P, a.normal, v, way[v], d, fire, thick, slopes);
  }
  const list = plan?.index ?? Uint32Array.from(index), mesh: Mesh3D = { ...m, ...Object.fromEntries(src.map((k) => [k, Float32Array.from(a[k])])), index: list, groups };
  thin.set(m, { name, mesh });
  if (planned && !plan) planned.plan = { name: called, of: { index: m.index, position: m.position, ...(m.nearFire ? { nearFire: m.nearFire } : {}) }, made: Int32Array.from(made), near: a.nearFire ? Float64Array.from(near) : null, index: list, groups, way, from, slope: slopes! };
  if (planned) planned.last = curl?.lattice ? { called, of: m, mesh, lift: curl.lattice() } : undefined;
  return mesh;
}

/** The bend is worked out on a lattice of this, mm. */
const LATTICE_MM = 0.5;
/** Something glued on holds the paper flat: as near as this, mm, it does not bend, and from there on more and more. */
const HELD_MM = [0.5, 3.5] as const;
/** A sheet that lies on something cannot bend down into it: where it would, it comes up this share of it. */
const PUSHED_UP = 0.3;
/**
 * The bend of a `W` x `H` mm sheet round what the fire took. `on`: triangles (x, y, x, y, x, y; mm, y up) of what is glued to it. `lies`: on a table.
 * Null: nothing bends.
 */
export function curlOf(fire: Fire, W: number, H: number, on: Iterable<ArrayLike<number>>, lies: boolean, key: string): Curl | null {
  return finish(curlSteps(fire, W, H, on, lies, key));
}
/** Rows of the lattice that curlSteps does between two rests. */
const ROWS = 48;
/** The same in steps: a card with ten pieces took a tenth of a second for it. */
export function* curlSteps(fire: Fire, W: number, H: number, on: Iterable<ArrayLike<number>>, lies: boolean, key: string): Generator<void, Curl | null> {
  const S = LATTICE_MM, w = Math.ceil(W / S) + 1, h = Math.ceil(H / S) + 1, d = new Float32Array(w * h), out = new Float32Array(w * h);
  let any = false;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!i && j % ROWS === ROWS - 1) yield;
    const v = Math.min(CURL_MM + 1, Math.max(0, fire(i * S, -j * S)));
    d[j * w + i] = v;
    if (v < CURL_MM) any = true;
  }
  if (!any) return null;
  // (a stiff sheet does not follow every tooth of the edge)
  for (let n = 0; n < 3; n++) for (const [step, len, lines, next] of [[1, w, h, w], [w, h, w, 1]]) for (let l = 0; l < lines; l++) {
    let was = d[l * next];
    for (let i = 0; i < len; i++) { const k = l * next + i * step, v = d[k]; d[k] = (was + 2 * v + (i < len - 1 ? d[k + step] : v)) / 4; was = v; }
  }
  yield;
  const held = new Uint8Array(w * h);
  let holds = false, things = 0;
  for (const t of on) for (let q = 0; q < t.length; q += 6) {
    if (!q && ++things % 4 === 0) yield;
    const [ax, ay, bx, by, cx, cy] = [t[q] / S, -t[q + 1] / S, t[q + 2] / S, -t[q + 3] / S, t[q + 4] / S, -t[q + 5] / S], area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), i1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx))), j0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), j1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)));
    if (!area) continue;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const u = ((i - ax) * (cy - ay) - (j - ay) * (cx - ax)) / area, v = ((bx - ax) * (j - ay) - (by - ay) * (i - ax)) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) { held[j * w + i] = 1; holds = true; }
    }
  }
  yield;
  const far = holds ? distanceToSeeds(held, w, h) : null, rag = [0, 0, 0, 0];
  yield;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i;
    if (!i && j % ROWS === ROWS - 1) yield;
    if (d[k] >= CURL_MM) continue;
    ragAt(i * S, j * S, rag);
    const v = curlMm(d[k], rag[3], rag[2]) * (far ? smooth(HELD_MM[0], HELD_MM[1], far[k] * S) : 1);
    out[k] = lies && v < 0 ? -PUSHED_UP * v : v;
  }
  const at = smoothed((x, y) => out[Math.min(h - 1, Math.max(0, Math.round(-y / S))) * w + Math.min(w - 1, Math.max(0, Math.round(x / S)))], 0, -(h - 1) * S, (w - 1) * S, 0, S);
  return { key, at };
}
/** How high a burnt edge stands where it stands highest, mm: the card's own on the table, a piece's past its glue. */
export const RIM_LIFT = { card: 2.6, piece: 1.6 } as const;
const some = (x: number, y: number, seed: number, mm: number): number => Math.min(1, Math.max(0, 0.5 + 0.65 * fbm2D(x, y, seed, mm, 2)));
/** How a burnt edge lifts where nothing holds it down: at which cells of its lattice, and how far. `of`: the sheet's box, and how high it stands at most. */
interface FreeLift { of: string; cells: Int32Array; up: Float64Array }
/**
 * A burnt edge lifts (the side the flame was on shrinks): in long stretches and hardly in others, in short waves along those, the more and the
 * farther in the wider the char. `fire`: mm in from the edge; `box`: the sheet (mm, y up).
 */
function freeLift(fire: Fire, [x0, y0]: readonly number[], w: number, h: number, high: number, of: string): FreeLift {
  const S = LATTICE_MM, rag = [0, 0, 0, 0], cells: number[] = [], up: number[] = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + i * S, y = y0 + j * S, d = Math.max(0, fire(x, y));
    if (d >= CURL_MM) continue;
    ragAt(x, -y, rag);
    const reach = Math.min(CURL_MM, 3.2 + 3 * rag[2]), near = Math.max(0, 1 - d / reach);
    const stretch = smooth(0.34, 0.66, some(x, y, 81, 16)), wave = 0.55 + 0.9 * some(x, y, 83, 4.5);
    cells.push(j * w + i);
    up.push(high * Math.min(1, (0.14 + stretch * (0.55 + rag[2])) * wave) * near * near);
  }
  return { of, cells: Int32Array.from(cells), up: Float64Array.from(up) };
}
/**
 * The same with what is glued on it, which holds it down (`on`). `keep`: where the free lift is kept: it goes by the fire and the sheet alone, and only
 * next to what holds it is it another.
 */
export function edgeLift(fire: Fire, box: readonly [number, number, number, number], high: number, key: string, on: Iterable<ArrayLike<number>> = [], keep?: PlanKept): Required<Curl> {
  const [x0, y0, x1, y1] = box, S = LATTICE_MM, w = Math.ceil((x1 - x0) / S) + 1, h = Math.ceil((y1 - y0) / S) + 1, out = new Float32Array(w * h), of = `${box.join()} ${high}`;
  const free = keep?.free?.of === of ? keep.free : freeLift(fire, box, w, h, high, of), { cells, up } = free;
  if (keep) keep.free = free;
  const held = new Uint8Array(w * h), far = Math.ceil(HELD_MM[1] / S), round: number[][] = [];
  for (const t of on) {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (let q = 0; q < t.length; q += 6) {
      const [ax, ay, bx, by, cx, cy] = [(t[q] - x0) / S, (t[q + 1] - y0) / S, (t[q + 2] - x0) / S, (t[q + 3] - y0) / S, (t[q + 4] - x0) / S, (t[q + 5] - y0) / S], area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (!area) continue;
      for (let j = Math.max(0, Math.ceil(Math.min(ay, by, cy))); j <= Math.min(h - 1, Math.floor(Math.max(ay, by, cy))); j++)
        for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= Math.min(w - 1, Math.floor(Math.max(ax, bx, cx))); i++) {
          const u = ((i - ax) * (cy - ay) - (j - ay) * (cx - ax)) / area, v = ((bx - ax) * (j - ay) - (by - ay) * (i - ax)) / area;
          if (u >= 0 && v >= 0 && u + v <= 1) { held[j * w + i] = 1; b[0] = Math.min(b[0], i); b[1] = Math.min(b[1], j); b[2] = Math.max(b[2], i); b[3] = Math.max(b[3], j); }
        }
    }
    if (b[2] >= b[0]) round.push([b[0] - far, b[1] - far, b[2] + far, b[3] + far]);
  }
  /** How free it is at a cell: 1 as if nothing was there. */
  const freeAt = (i: number, j: number): number => {
    let d2 = Infinity;
    for (let q = Math.max(0, j - far); q <= Math.min(h - 1, j + far); q++) for (let p = Math.max(0, i - far), d = (q - j) ** 2; p <= Math.min(w - 1, i + far); p++) if (held[q * w + p]) d2 = Math.min(d2, d + (p - i) ** 2);
    return d2 < Infinity ? smooth(HELD_MM[0], HELD_MM[1], Math.fround(Math.sqrt(d2)) * S) : 1;
  };
  for (let n = 0; n < cells.length; n++) {
    const k = cells[n], i = k % w, j = (k - i) / w;
    out[k] = up[n] * (up[n] && round.some((b) => i >= b[0] && i <= b[2] && j >= b[1] && j <= b[3]) ? freeAt(i, j) : 1);
  }
  const lattice: Lattice = { x0, y0, w, h, z: out };
  return { key, lattice: () => lattice, at: smoothed((x, y) => out[Math.min(h - 1, Math.max(0, Math.round((y - y0) / S))) * w + Math.min(w - 1, Math.max(0, Math.round((x - x0) / S)))], x0, y0, x1, y1, S) };
}
/**
 * Of what is glued on a sheet, that which comes near enough to its burnt edge to hold it down (edgeLift), and its names. What lies further in is not
 * named: it can be moved about, and the edge stays as it was made.
 */
export function holdingEdge(fire: Fire, sc: Pick<Scene3D, 'sheets' | 'solids'>): Pick<Scene3D, 'sheets' | 'solids'> & { names: string[] } {
  const far = CURL_MM + HELD_MM[1] + 1, comesNear = ({ mesh }: { mesh: Pick<Mesh3D, 'position'> }): boolean => {
    const [x0, y0, x1, y1] = boxOf(mesh), n = Math.max(1, Math.ceil(x1 - x0)), m = Math.max(1, Math.ceil(y1 - y0));
    let near = false;
    for (let i = 0; i <= n && !near; i++) near = Math.min(fire(x0 + ((x1 - x0) * i) / n, y0), fire(x0 + ((x1 - x0) * i) / n, y1)) < far;
    for (let j = 0; j <= m && !near; j++) near = Math.min(fire(x0, y0 + ((y1 - y0) * j) / m), fire(x1, y0 + ((y1 - y0) * j) / m)) < far;
    return near;
  };
  const sheets = sc.sheets.filter((s) => s.kind !== 'card' && s.kind !== 'film' && comesNear(s)), solids = sc.solids.filter(comesNear);
  return { sheets, solids, names: [...sheets, ...solids].map((s) => s.meshVersion) };
}
/** The box of a mesh, mm (x0, y0, x1, y1). */
export function boxOf(m: Pick<Mesh3D, 'position'>): [number, number, number, number] {
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = 0; k < m.position.length; k += 3) {
    box[0] = Math.min(box[0], m.position[k]); box[1] = Math.min(box[1], m.position[k + 1]);
    box[2] = Math.max(box[2], m.position[k]); box[3] = Math.max(box[3], m.position[k + 1]);
  }
  return box;
}

/** Air between a sheet and the marks on it, mm. */
const OVER_MM = 0.012;
const laid = new WeakMap<Mesh3D, { name: string; mesh: Mesh3D }>();
/**
 * The marks on a flat card, on the card's own face: a film with triangles of its own cuts through the paper where that bends. `rect`: the film's picture
 * on the card, mm, y down.
 */
export function marksOver(face: Mesh3D, rect: readonly [number, number, number, number]): Mesh3D {
  const name = rect.join(), kept = laid.get(face);
  if (kept?.name === name) return kept.mesh;
  const { start, count } = face.groups[0], n = face.position.length / 3, position = face.position.slice(), uv = new Float32Array(2 * n);
  for (let i = 0; i < n; i++) {
    uv[2 * i] = (position[3 * i] - rect[0]) / (rect[2] - rect[0]);
    uv[2 * i + 1] = (-position[3 * i + 1] - rect[1]) / (rect[3] - rect[1]);
    for (let c = 0; c < 3; c++) position[3 * i + c] += OVER_MM * face.normal[3 * i + c];
  }
  const mesh: Mesh3D = { ...face, position, uv, index: face.index.slice(start, start + count), groups: [{ part: 'front', start: 0, count }, { part: 'back', start: count, count: 0 }, { part: 'wall', start: count, count: 0 }] };
  laid.set(face, { name, mesh });
  return mesh;
}
/** The triangles of a mesh's front as they lie on the sheet. */
function footOf(m: Pick<Mesh3D, 'position' | 'index'>, end = m.index.length, to: (x: number, y: number) => readonly [number, number] = (x, y) => [x, y]): Float32Array {
  const out = new Float32Array(2 * end);
  for (let k = 0; k < end; k++) { const [x, y] = to(m.position[3 * m.index[k]], m.position[3 * m.index[k] + 1]); out[2 * k] = x; out[2 * k + 1] = y; }
  return out;
}
/** What holds a card flat: every sheet and every body glued on it. */
export function* gluedOn(sc: Pick<Scene3D, 'sheets' | 'solids'>, to?: (x: number, y: number) => readonly [number, number]): Generator<Float32Array> {
  for (const s of sc.sheets) if (s.kind !== 'card' && s.kind !== 'film') yield footOf(s.mesh, s.mesh.groups[0].count, to);
  for (const s of sc.solids ?? []) yield footOf(s.mesh, undefined, to);
}
