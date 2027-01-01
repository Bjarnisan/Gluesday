/**
 * Height fields of glue -> closed meshes standing on the paper: a top that follows the glue, a bottom that follows what it lies on, both
 * over the same triangles, meeting in the outline. Threads are thin tubes.
 */
import { finish } from '../../util/steps';
import type { HotStringPath } from '../../glue/hotStringMap';
import { layDown } from '../../glue/strings/fall';
import { endMm, footMm, STEP_MM } from '../../glue/strings/thread';
import { BODY_MM, fieldAt, type HeightField } from './glueField';
import type { Solid3D } from './types';

/** Air under the glue, mm: less than paper has (heightfield.ts GAP_MM), so glue reaching under a sheet stays below it. */
const LIFT_MM = 0.012;

/** What the renderer needs to know of a glue solid beyond its shape (render/solidLook.ts). */
export interface GlueMesh {
  position: Float32Array;
  normal: Float32Array;
  index: Uint32Array;
  /** milk: white glue that is still wet, opaque. */
  look: 'hot' | 'pva' | 'milk' | 'glitter' | 'thread';
  /** Glitter glue still wet: its flakes lie in milk. */
  wet?: boolean;
  /** Glitter glue squeezed since it is a clear gel (GlueLayer.laid.gel): dark shows between its flakes, wet or dry. */
  clear?: boolean;
  /** ... and since there are fewer of them, in clusters (laid.gel 2, render/markLook.ts GLITTER_GLUE.few). */
  sparse?: boolean;
  /** White glue laid since it dries to a thin clear film (GlueLayer.laid.film): its heights are the film's own. */
  film?: boolean;
  /** Such glue brushed out and still wet: it lies flat, not in a dome. */
  brushed?: boolean;
  /** Threads as the melt drew them (glue/strings/): clear where they are thick (aGlue.z), as the bead they grow out of, and unseen in it (aGlue.w). */
  drawn?: boolean;
  /** Indices of the part seen from above; the rest is the underside. */
  topCount: number;
  /** Hot glue whose height is the glue gun study's own shape (glue/hotSim): nothing is to round it again. */
  sim?: boolean;
  /** Glue on the paper it lies on (GlueLayer.laid.meet): drawn as one clear body over whatever paper it crosses. */
  set?: boolean;
  /** Its foot goes by that paper everywhere (GlueLayer.laid.foot), and it ends in a narrow rim: how much the card drinks, 0..1. */
  foot?: number;
  /** Photo only: it throws a soft shadow on the side away from the lamp (GlueLayer.laid.shade, raytrace/matter/table.ts glue-hot-shade). */
  shade?: boolean;
  /**
   * Photo only, hot glue of the study: ALL its threads (the study's own thin ones and today's long ones, each leaving the
   * glue at the glue's height and lying down on the card) as lists of points x, y, z, radius, and its air bubbles x, y, z,
   * radius, all in the scene's mm (z from the table up). The photo's glue material draws them (raytrace/matter); today's
   * hairs are also still in the scene as their own solid, for what does not read these lists. Pulled tips are not in the
   * list: they are part of the heights. Those of new glue have a fifth number, how milky (hairLines).
   */
  strands?: number[][][];
  bubbles?: number[][];
  /** Hot glue with pieces pressed on it: the height (world mm) at which a piece's underside came to rest, under that piece and within `reach` mm beside it; NaN elsewhere. */
  rest?: (X: number, Y: number, reach: number) => number;
  /** Per vertex: thickness mm, distance to the outline mm, haze or density of flakes 0..1, slope of the top (tangent). */
  glue: Float32Array;
  /** Opacity of the layer. */
  opacity: number;
  seed: number;
  /** World point the glue hangs on: its flakes move with it. */
  origin: [number, number];
}
export const isGlueMesh = (m: Solid3D['mesh']): m is GlueMesh => 'look' in m;

/** Layer units -> world: (x, y) -> (a x + c y + e, b x + d y + f). */
export type Affine = readonly [number, number, number, number, number, number];
export type Ground = (X: number, Y: number) => number;

/** The glue on a lattice of its own, flat: everything but what it lies on. */
export interface Plan {
  nx: number;
  ny: number;
  /** Node spacing, mm. */
  s: number;
  /** World position per node. */
  xy: Float32Array;
  /** As in HeightField, but ending where the glue is cut off too (at the paper it was squeezed out from, at the edge of the card). */
  d: Float32Array;
  z: Float32Array;
  /** The same before the cut. It is shaded as this, so a cut does not look like a rim. */
  d0: Float32Array;
  z0: Float32Array;
  extra: Float32Array;
  /** Nodes that matter: inside or next to the inside. */
  near: Uint8Array;
  /** World directions of the lattice axes. */
  ex: [number, number];
  ey: [number, number];
  /** Nodes inside. */
  cells: number;
  /** Made for a final picture (PlanOptions.fine). */
  fine?: boolean;
  /** As in HeightField. */
  over?: { top: Float32Array; base: Float32Array; ground: Float32Array };
}

export interface PlanOptions {
  at: Affine;
  /** The card, mm. */
  W: number;
  H: number;
  spacingMm: number;
  /** More cells than this: a wider lattice. */
  maxCells: number;
  /** Extra limit of the outline at a layer point, mm (+ = glue may be here). */
  limit?: (x: number, y: number) => number;
  /** Distance to the card's edge at world mm, + on it, where the card is not simply W x H. */
  on?: (X: number, Y: number) => number;
  /** For a final picture: levels out over the same width whatever the spacing, and its shading runs smoothly round the rim. */
  fine?: boolean;
}

export function planGlue(f: HeightField, o: PlanOptions): Plan | null {
  const [a, b, c, d, e, g] = o.at;
  const lx = Math.hypot(a, b), ly = Math.hypot(c, d);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, n = 0;
  for (let j = 0, k = 0; j < f.h; j++)
    for (let i = 0; i < f.w; i++, k++) {
      if (f.d[k] <= 0) continue;
      n++;
      x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j);
    }
  if (!n) return null;
  const s = Math.max(o.spacingMm, Math.sqrt((n * f.step * f.step * lx * ly) / o.maxCells));
  const du = s / lx, dv = s / ly;
  // (the lattice hangs on the layer's own origin: the same glue has the same mesh wherever its map begins)
  const i0 = Math.floor((f.x0 + x0 * f.step) / du) - 2, j0 = Math.floor((f.y0 + y0 * f.step) / dv) - 2;
  const nx = Math.ceil((f.x0 + x1 * f.step) / du) + 3 - i0, ny = Math.ceil((f.y0 + y1 * f.step) / dv) + 3 - j0;
  const N = nx * ny;
  const p: Plan = {
    nx, ny, s, xy: new Float32Array(2 * N), d: new Float32Array(N), z: new Float32Array(N), d0: new Float32Array(N), z0: new Float32Array(N), extra: new Float32Array(N), near: new Uint8Array(N),
    ex: [a / lx, b / lx], ey: [c / ly, d / ly], cells: 0, ...(o.fine ? { fine: true } : {}),
  };
  if (f.over) p.over = { top: new Float32Array(N), base: new Float32Array(N), ground: new Float32Array(N) };
  const tiny = 0.06 * s;
  for (let j = 0, k = 0; j < ny; j++)
    for (let i = 0; i < nx; i++, k++) {
      const x = (i0 + i) * du, y = (j0 + j) * dv;
      const X = a * x + c * y + e, Y = b * x + d * y + g;
      p.xy[2 * k] = X;
      p.xy[2 * k + 1] = Y;
      const own = fieldAt(f, f.d, x, y, -1);
      // the card's edge cuts what hangs over it
      let D = Math.min(own, X - 0.02, o.W - X - 0.02, -Y - 0.02, o.H + Y - 0.02);
      if (o.on && D > -s) D = Math.min(D, o.on(X, Y) - 0.02);
      if (o.limit && D > -s) D = Math.min(D, o.limit(x, y));
      const cut = D < own - 1e-6;
      // (never a crossing right at a node: no needles)
      if (Math.abs(D) < tiny) D = D < 0 ? -tiny : tiny;
      p.d[k] = D;
      let z = fieldAt(f, f.z, x, y, -1);
      // a rounded edge also where the glue was cut off, and never thinner than a film
      const round = (q: number) => Math.min(Math.max(z, 0.02 + 0.2 * Math.min(q, 0.1)), Math.sqrt(1.6 * q));
      p.d0[k] = cut ? own : D;
      // (true heights have their own foot: straight down to nothing at the outline)
      p.z0[k] = p.d0[k] > 0 ? (f.true_ && !cut ? Math.max(z, 0) : round(p.d0[k])) : Math.min(0, z);
      // (the wall at a cut is steep: 5 times the distance)
      p.z[k] = D > 0 ? Math.min(p.z0[k], cut ? 5 * D : Infinity) : 0;
      p.extra[k] = fieldAt(f, f.extra, x, y, 0);
      if (p.over && f.over) { p.over.top[k] = fieldAt(f, f.over.top, x, y, 0); p.over.base[k] = fieldAt(f, f.over.base, x, y, 0); p.over.ground[k] = fieldAt(f, f.over.ground, x, y, 0); }
      if (D > 0) p.cells++;
    }
  dropFilms(p);
  for (let j = 1; j < ny - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (p.d[k] <= 0) continue;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) p.near[k + v * nx + u] = 1;
    }
  return p.cells ? p : null;
}

/** Crumbs of film (a trace of glue with no body, less than 40 mm2) are not worth a solid. */
function dropFilms(p: Plan): void {
  const seen = new Uint8Array(p.d.length);
  const few = 40 / (p.s * p.s);
  for (let k0 = 0; k0 < p.d.length; k0++) {
    if (seen[k0] || p.d[k0] <= 0) continue;
    const part = [k0];
    seen[k0] = 1;
    let top = 0;
    for (let q = 0; q < part.length; q++) {
      const k = part[q];
      top = Math.max(top, p.z[k]);
      for (const n of [k - 1, k + 1, k - p.nx, k + p.nx])
        if (!seen[n] && p.d[n] > 0) {
          seen[n] = 1;
          part.push(n);
        }
    }
    if (top >= BODY_MM || part.length > few) continue;
    p.cells -= part.length;
    for (const k of part) p.d[k] = -0.06 * p.s;
  }
}

/** Height of what lies under each node that matters: the highest within half a cell, so the glue never cuts into an edge of paper. */
export function groundUnder(p: Plan, ground: Ground): Float32Array {
  const g = new Float32Array(p.d.length);
  const r = 0.5 * p.s;
  for (let k = 0; k < g.length; k++) {
    if (!p.near[k]) continue;
    const X = p.xy[2 * k], Y = p.xy[2 * k + 1];
    g[k] = Math.max(ground(X, Y), ground(X - r, Y), ground(X + r, Y), ground(X, Y - r), ground(X, Y + r));
  }
  return g;
}

/** Rounds of soften() that reach as far as `n` do on the usual lattice. */
const passes = (p: Plan, n: number): number => (p.fine ? Math.min(120, Math.round(n * (0.45 / p.s) ** 2)) : n);

/** What the top of the glue follows: it was liquid, so it levels out over a step of paper instead of copying it. */
function* filled(p: Plan, g: Float32Array): Generator<void, Float32Array> {
  const a = g.slice();
  yield* soften(p, a, passes(p, 12), () => true);
  return a;
}

/** Means over the neighbours that matter, `times` times, at the nodes `which` says. */
function* soften(p: Plan, a: Float32Array, times: number, which: (k: number) => boolean): Generator<void, void> {
  const some = Math.max(1, Math.round(300000 / a.length));
  for (let n = 0; n < times; n++) {
    if (n % some === some - 1) yield;
    const b = a.slice();
    for (let k = p.nx; k < a.length - p.nx; k++) {
      if (!p.near[k] || !which(k)) continue;
      let s = 2 * a[k], w = 2;
      for (const q of [k - 1, k + 1, k - p.nx, k + p.nx])
        if (p.near[q]) {
          s += a[q];
          w++;
        }
      b[k] = s / w;
    }
    a.set(b);
  }
}

/** How far in from the outline the foot of new glue goes (mm). */
const FOOT_MM = 0.7;

/**
 * The level of white glue that was still running when it met a step of paper (GlueMesh.film): stretched over the higher side
 * as a skin would be, so it rises to it gently and has no crease along the edge, where the lamp would draw a bright bar.
 */
function* flowed(p: Plan, g: Float32Array): Generator<void, Float32Array> {
  const a = g.slice();
  for (let n = passes(p, 60); n > 0; n--) {
    if (n % 4 === 0) yield;
    yield* soften(p, a, 1, () => true);
    for (let k = 0; k < a.length; k++) if (a[k] < g[k]) a[k] = g[k];
  }
  yield* soften(p, a, passes(p, 10), () => true);
  return a;
}

export const meshGlue = (...a: Parameters<typeof meshGlueSteps>): GlueMesh | null => finish(meshGlueSteps(...a));
/** meshGlue() in small parts. */
export function* meshGlueSteps(p: Plan, g: Float32Array, info: Pick<GlueMesh, 'look' | 'opacity' | 'seed' | 'origin' | 'wet' | 'set' | 'foot' | 'shade' | 'clear' | 'sparse' | 'film' | 'brushed'>): Generator<void, GlueMesh | null> {
  const { nx, ny, d } = p;
  const flows = !!info.film && !p.over, soft = flows ? yield* flowed(p, g) : yield* filled(p, g);
  yield;
  // top: where the glue ends above; face: the surface it is shaded as
  const top = new Float32Array(d.length), face = new Float32Array(d.length);
  for (let k = 0; k < top.length; k++) {
    if (!p.near[k]) continue;
    // (glue that flowed is a little thinner on top of the step, and its foot beside it is filled up to the outline)
    const level = flows ? soft[k] : g[k] + (soft[k] - g[k]) * Math.min(1, Math.max(0, p.d0[k] / 1.2));
    face[k] = Math.max(level + p.z0[k], g[k] + (flows ? 0.4 : 0.5) * p.z0[k]);
  }
  // the underside: what it lies on, and higher where it hangs over an edge
  let under = g;
  if (p.over) {
    // glue over edges knows its own surface. How much higher the scene has what lies there than the glue was told (a sheet
    // that waves, paper that stands off) changes slowly: that goes on top, evened out, and no edge of paper shows in the glue
    const { top: own, base, ground } = p.over, more = new Float32Array(d.length);
    for (let k = 0; k < d.length; k++) if (p.near[k]) more[k] = g[k] - ground[k];
    yield* soften(p, more, passes(p, 14), () => true);
    under = g.slice();
    for (let k = 0; k < d.length; k++) {
      if (!p.near[k]) continue;
      face[k] = Math.max(own[k] + more[k], g[k] + 0.4 * p.z0[k]);
      if (base[k] - ground[k] > 0.03) under[k] = Math.max(g[k], Math.min(base[k] + more[k], face[k] - 0.02));
    }
    if (info.set) {
      // its foot goes up a cut side as a stretched skin does, not from node to node: along a slanted edge that was a row of teeth
      const skin = under.slice();
      for (let n = passes(p, 2); n > 0; n--) { yield* soften(p, skin, 1, (k) => p.d0[k] < FOOT_MM + p.s); for (let k = 0; k < d.length; k++) skin[k] = Math.max(skin[k], under[k]); }
      for (let k = 0; k < d.length; k++) if (p.near[k]) under[k] += (skin[k] - under[k]) * Math.min(1, Math.max(0, 1 - p.d0[k] / FOOT_MM));
    }
  } else yield* soften(p, face, passes(p, 2), (k) => p.d0[k] > 1.5 * p.s);
  for (let k = 0; k < top.length; k++) if (p.near[k]) top[k] = Math.max(face[k] - p.z0[k] + p.z[k], under[k] + 0.25 * p.z[k] + 0.005);
  // slope of the top along the lattice
  yield;
  const gx = new Float32Array(d.length), gy = new Float32Array(d.length);
  for (let j = 1; j < ny - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (!p.near[k]) continue;
      const diff = (q: number) => {
        const l = p.near[k - q], r = p.near[k + q];
        return ((r ? face[k + q] : face[k]) - (l ? face[k - q] : face[k])) / (p.s * Math.max(1, l + r));
      };
      gx[k] = diff(1);
      gy[k] = diff(nx);
    }
  // (beside the rim there are neighbours on one side only: unsoftened, a highlight there is a row of steps)
  if (p.fine) for (const a of [gx, gy]) yield* soften(p, a, 4, () => true);
  yield;
  const pos: number[] = [], nor: number[] = [], glue: number[] = [], low: number[] = [], tri: number[] = [];
  const add = (X: number, Y: number, zt: number, zb: number, sx: number, sy: number, t: number, D: number, e: number): number => {
    const n = low.length;
    const u = sx * p.ex[0] + sy * p.ey[0], v = sx * p.ex[1] + sy * p.ey[1];
    const l = 1 / Math.hypot(u, v, 1);
    pos.push(X, Y, zt);
    nor.push(-u * l, -v * l, l);
    glue.push(t, D, e, Math.hypot(u, v));
    low.push(zb);
    return n;
  };
  const nodes = new Int32Array(d.length).fill(-1), across = new Int32Array(d.length).fill(-1), down = new Int32Array(d.length).fill(-1);
  const node = (k: number) => {
    if (nodes[k] < 0) nodes[k] = add(p.xy[2 * k], p.xy[2 * k + 1], top[k] + LIFT_MM, under[k] + LIFT_MM, gx[k], gy[k], top[k] - under[k], p.d0[k], p.extra[k]);
    return nodes[k];
  };
  /** The outline between node k and its neighbour k + q. */
  const cut = (k: number, q: number) => {
    const map = q === 1 ? across : down;
    if (map[k] >= 0) return map[k];
    const o = k + q, t = d[k] / (d[k] - d[o]);
    const mix = (a: Float32Array) => a[k] + (a[o] - a[k]) * t;
    const z = mix(under) + LIFT_MM;
    const X = p.xy[2 * k] + (p.xy[2 * o] - p.xy[2 * k]) * t, Y = p.xy[2 * k + 1] + (p.xy[2 * o + 1] - p.xy[2 * k + 1]) * t;
    return (map[k] = add(X, Y, z, z, mix(gx), mix(gy), Math.max(0, mix(p.z0)), Math.max(0, mix(p.d0)), mix(p.extra)));
  };
  const flip = p.ex[0] * p.ey[1] - p.ex[1] * p.ey[0] < 0;
  const poly: number[] = [];
  for (let j = 0; j < ny - 1; j++) {
    if (j % 64 === 63) yield;
    for (let i = 0; i < nx - 1; i++) {
      const k = j * nx + i;
      const c = [k, k + 1, k + nx + 1, k + nx];
      if (!c.some((q) => d[q] > 0)) continue;
      poly.length = 0;
      for (let q = 0; q < 4; q++) {
        const u = c[q], v = c[(q + 1) & 3];
        if (d[u] > 0) poly.push(node(u));
        if (d[u] > 0 !== d[v] > 0) poly.push(cut(Math.min(u, v), Math.abs(u - v)));
      }
      // (across the flatter diagonal, so a crest stays a crest)
      const turn = poly.length === 4 && Math.abs(top[c[0]] - top[c[2]]) > Math.abs(top[c[1]] - top[c[3]]) ? 1 : 0;
      const at = (q: number) => poly[(q + turn) % poly.length];
      for (let q = 1; q + 1 < poly.length; q++) tri.push(at(0), at(flip ? q + 1 : q), at(flip ? q : q + 1));
    }
  }
  yield;
  if (!tri.length) return null;
  const n = low.length, m = tri.length;
  const position = new Float32Array(6 * n), normal = new Float32Array(6 * n), attr = new Float32Array(8 * n), index = new Uint32Array(2 * m);
  position.set(pos);
  position.set(pos, 3 * n);
  normal.set(nor);
  attr.set(glue);
  attr.set(glue, 4 * n);
  for (let i = 0; i < n; i++) {
    position[3 * (n + i) + 2] = low[i];
    normal[3 * (n + i) + 2] = -1;
  }
  index.set(tri);
  for (let t = 0; t < m; t += 3) {
    index[m + t] = n + tri[t];
    index[m + t + 1] = n + tri[t + 2];
    index[m + t + 2] = n + tri[t + 1];
  }
  return { ...info, position, normal, index, topCount: m, glue: attr };
}

/** A thread of new glue in a photo: a point every so many mm, falling no steeper than this from what holds it up. */
const HAIR_STEP_MM = 0.4, HAIR_FALL = 0.45;
/** At least so thick (thinner is lost between the pixels), this much thicker where it leaves the glue, over so many mm, and this share of it at its end. */
const HAIR_MM = 0.2, HAIR_ROOT = 1.6, HAIR_ROOT_MM = 1.2, HAIR_END = 0.35;
/** How milky it is where it is drawn out thinnest (share, on top of what a photo gives every thread); clear where it leaves the glue. By eye, beside frames of real threads on cardboard. */
const HAIR_MILK = 0.6;
/** The same for one drawn out of the melt: hardly milkier than the bead. It is seen by the line of light along it; several over each other look milky. */
const DRAWN_MILK = 0.03;

/** How thick a thread is at a share `u` of its length, `way` mm from the glue: 1 in its middle. */
export const hairTaper = (u: number, way: number): number => (1 + HAIR_ROOT * Math.exp(-way / HAIR_ROOT_MM)) * (1 - (1 - HAIR_END) * Math.max(0, (u - 0.35) / 0.65) ** 1.4);

/** How far back in a bead a thread begins whose line starts at the bead's outline, mm; and how high the glue has to be at least for it to begin right there. */
const ROOT_MM = 1.5, DEEP_MM = 0.35;
/** One place of a thread: x, y, z of its middle and half its thickness, mm, and how much of it is out of the glue it grows from, 0..1. */
type ThreadPoint = [number, number, number, number, number];
/**
 * A thread as the melt drew it out (glue/strings/) where it comes to lie on `ground`, and over glue it meets again. `glueAt`: the height of the
 * glue there, over the ground. It begins under the skin of the glue; where it comes out it stands on a low cone that melts into the skin
 * (footMm): the cone goes down and to the sides, not up, so there is no stump.
 */
export function laidThread(path: HotStringPath, at: Affine, W: number, H: number, ground: Ground, glueAt: (x: number, y: number) => number, on?: PlanOptions['on']): ThreadPoint[] {
  const [a, b, c, d, e, f] = at, t = path.thread!, back = path.drop || glueAt(...path.pts[0]) >= DEEP_MM ? 0 : Math.round(ROOT_MM / STEP_MM), unit = STEP_MM / Math.sqrt(Math.abs(a * d - b * c));
  // (from where it leaves the glue back into it, the way it goes)
  const [p0, p1] = [path.pts[0], path.pts[Math.min(3, path.pts.length - 1)]], l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
  const more = Array.from({ length: back }, (_, i): [number, number] => { const k = ((back - i) * unit) / l; return [p0[0] - k * (p1[0] - p0[0]), p0[1] - k * (p1[1] - p0[1])]; });
  // (only as far back as there is glue)
  while (more.length && glueAt(...more[0]) < DEEP_MM) more.shift();
  const pts = [...more, ...path.pts], front = <T>(v: readonly T[]): T[] => [...more.map(() => v[0]), ...v];
  const X = pts.map(([x, y]) => a * x + c * y + e), Y = pts.map(([x, y]) => b * x + d * y + f);
  // (what is past the edge of the card is not there)
  const past = X.findIndex((_, i) => !(X[i] > 0.4 && Y[i] < -0.4 && X[i] < W - 0.4 && Y[i] > 0.4 - H && (!on || on(X[i], Y[i]) > 0.4))), n = past < 0 ? X.length : past;
  if (n < more.length + 6) return [];
  // (one that ends at the edge of the card ends in a point too)
  const r = front(t.r).slice(0, n).map((v, i) => (past < 0 ? v : v * endMm(n - 1 - i))), high = pts.slice(0, n).map(([x, y]) => glueAt(x, y)), floor = high.map((_, i) => ground(X[i], Y[i]));
  // (it does not sink in its own glue, but goes along under its skin)
  let own = 0;
  while (own < n && high[own] > 0) own++;
  const z = layDown(STEP_MM, r, front(t.bent), front(t.firm), floor.map((v, i) => v + (i < own ? Math.max(0, high[i] - 2.3 * r[i]) : high[i])), floor[0] + Math.max(r[0], high[0] - 1.3 * r[0]), own ? Math.min(t.rise, 0.35) : 0);
  // (as broad as the glue has room for it)
  const room = Math.min(1, high.slice(0, own).reduce((m, v) => Math.max(m, v), 0) / 0.5);
  let out = 0;
  while (out < own && z[out] + r[out] <= floor[out] + high[out] + 0.01) out++;
  return Array.from({ length: n }, (_, i): ThreadPoint => {
    // (where it leaves no glue it has no foot either: it begins in a point, as it ends)
    const cone = room * footMm((i - out) * STEP_MM), thin = own ? 1 : Math.min(1, 0.2 + i / 8);
    return [X[i], Y[i], z[i] - 0.9 * cone, thin * r[i] + cone, own ? Math.min(1, Math.max(0, (i - out + 1) / 3)) : 1];
  });
}

/**
 * The same hairs as meshThreads, as a photo sees those of new glue: lists of points x, y, z, radius (world mm) and how milky
 * (0..1). Each comes out of the glue's surface (`glueAt`: the glue's height over the ground at a layer point), thick and clear
 * there, is drawn out to a fine pale end, and hangs down from an edge of paper where meshThreads takes a step.
 */
export function hairLines(paths: readonly HotStringPath[], at: Affine, W: number, H: number, ground: Ground, glueAt: (x: number, y: number) => number, on?: PlanOptions['on']): number[][][] {
  const [a, b, c, d, e, f] = at, mmPer = Math.sqrt(Math.abs(a * d - b * c));
  return paths.flatMap((path, pi) => {
    if (path.thread) {
      const all = laidThread(path, at, W, H, ground, glueAt, on), t = all.slice(Math.max(0, all.findIndex((q) => q[4] > 0) - 1));
      return t.length ? [t.map(([x, y, z, r]) => [x, y, z, r, DRAWN_MILK])] : [];
    }
    const full = 0.5 * Math.max(HAIR_MM, path.widthMm), pts: [number, number][] = [];
    path.pts.forEach(([x, y], i) => {
      if (i) {
        const [px, py] = path.pts[i - 1], n = Math.ceil((Math.hypot(x - px, y - py) * mmPer) / HAIR_STEP_MM);
        for (let k = 1; k < n; k++) pts.push([px + ((x - px) * k) / n, py + ((y - py) * k) / n]);
      }
      pts.push([x, y]);
    });
    const X = pts.map(([x, y]) => a * x + c * y + e), Y = pts.map(([x, y]) => b * x + d * y + f);
    // (what is past the edge of the card is not there)
    const out = X.findIndex((_, i) => !(X[i] > 2 * full && Y[i] < -2 * full && X[i] < W - 2 * full && Y[i] > 2 * full - H && (!on || on(X[i], Y[i]) > 2 * full))), N = out < 0 ? pts.length : out;
    if (N < 3) return [];
    const way = new Float64Array(N);
    for (let i = 1; i < N; i++) way[i] = way[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]);
    const r = Array.from(way, (w) => full * hairTaper(w / way[N - 1], w));
    // (its middle in the glue's skin where it starts, so no blunt end stands on the glue)
    const z = Array.from(way, (w, i) => ground(X[i], Y[i]) + glueAt(...pts[i]) + r[i] * (1 - 1.5 * Math.exp(-w / 0.5)));
    for (let i = 1; i < N; i++) z[i] = Math.max(z[i], z[i - 1] - HAIR_FALL * (way[i] - way[i - 1]));
    for (let i = N - 2; i > 0; i--) z[i] = Math.max(z[i], z[i + 1] - HAIR_FALL * (way[i + 1] - way[i]));
    // (stiff: no corner where it leaves an edge; and off the paper by turns)
    for (let k = 0; k < 3; k++) for (let i = 1, was = z[0]; i < N - 1; i++) { const v = Math.max(z[i], (was + 2 * z[i] + z[i + 1]) / 4); was = z[i]; z[i] = v; }
    return [Array.from(way, (w, i) => {
      const u = w / way[N - 1], lift = 0.2 * Math.min(1, way[N - 1] / 14) * Math.sin(Math.PI * u) ** 2 * (0.5 + 0.5 * Math.sin(9 * u + 2.4 * pi));
      return [X[i], Y[i], z[i] + lift, r[i], HAIR_MILK * (1 - Math.exp(-w / 1.5))];
    })];
  });
}
const SIDES = 4;

/** Hairs of glue as thin closed tubes lying on the card; the long ones bow up a little between the points where they stick. */
export function meshThreads(paths: readonly HotStringPath[], at: Affine, W: number, H: number, ground: Ground, info: Pick<GlueMesh, 'opacity' | 'seed' | 'origin'>, on?: PlanOptions['on'], glueAt: (x: number, y: number) => number = () => 0.4): GlueMesh | null {
  const [a, b, c, d, e, f] = at;
  const position: number[] = [], normal: number[] = [], index: number[] = [], glue: number[] = [];
  const lay = (run: [number, number][], r: number, phase: number) => {
    const n = run.length;
    if (n < 3) return;
    const base = position.length / 3;
    const bow = 0.35 * Math.min(1, n / 14);
    run.forEach(([X, Y], i) => {
      const p = run[Math.max(0, i - 1)], q = run[Math.min(n - 1, i + 1)];
      // on top of the highest thing within a step, so no segment dips into the paper between its ends
      let low = ground(X, Y);
      for (const o of [p, q]) for (const t of [0.33, 0.66, 1]) low = Math.max(low, ground(X + (o[0] - X) * t, Y + (o[1] - Y) * t));
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const nx = -(q[1] - p[1]) / l, ny = (q[0] - p[0]) / l;
      const u = i / (n - 1);
      const z = low + LIFT_MM + r * 1.05 + bow * Math.sin(Math.PI * u) ** 2 * (0.55 + 0.45 * Math.sin(9 * u + phase));
      for (let k = 0; k < SIDES; k++) {
        const w = (2 * Math.PI * k) / SIDES, cs = Math.cos(w), sn = Math.sin(w);
        position.push(X + r * cs * nx, Y + r * cs * ny, z + r * sn);
        normal.push(cs * nx, cs * ny, sn);
        glue.push(2 * r, r, 1, 0);
      }
      if (!i) return;
      const A = base + (i - 1) * SIDES;
      for (let k = 0; k < SIDES; k++) {
        const k2 = (k + 1) % SIDES;
        index.push(A + k, A + SIDES + k2, A + SIDES + k, A + k, A + k2, A + SIDES + k2);
      }
    });
    const E = base + (n - 1) * SIDES;
    for (let k = 1; k + 1 < SIDES; k++) index.push(base, base + k + 1, base + k, E, E + k, E + k + 1);
  };
  /** A round thread through these points, as thick as each says. */
  const tube = (t: ThreadPoint[]): void => {
    const n = t.length, ROUND = 8;
    if (n < 3) return;
    const base = position.length / 3;
    t.forEach(([x, y, z, r, out], i) => {
      const p = t[Math.max(0, i - 1)], q = t[Math.min(n - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) || 1, T = [(q[0] - p[0]) / l, (q[1] - p[1]) / l, (q[2] - p[2]) / l];
      // (side: level and square to it; up: square to both)
      const s = Math.hypot(T[0], T[1]) || 1, side = [-T[1] / s, T[0] / s, 0], up = [T[1] * side[2] - T[2] * side[1], T[2] * side[0] - T[0] * side[2], T[0] * side[1] - T[1] * side[0]];
      for (let k = 0; k < ROUND; k++) {
        const w = (2 * Math.PI * k) / ROUND, cs = Math.cos(w), sn = Math.sin(w), nx = cs * side[0] + sn * up[0], ny = cs * side[1] + sn * up[1], nz = cs * side[2] + sn * up[2];
        position.push(x + r * nx, y + r * ny, z + r * nz);
        normal.push(nx, ny, nz);
        // (clear in its thick foot, pale where it froze thin; what is still in the glue is not seen)
        glue.push(2 * r, r, Math.min(1, Math.max(0, (0.35 - r) / 0.25)), out);
      }
      if (!i) return;
      const A = base + (i - 1) * ROUND;
      for (let k = 0; k < ROUND; k++) { const k2 = (k + 1) % ROUND; index.push(A + k, A + ROUND + k2, A + ROUND + k, A + k, A + k2, A + ROUND + k2); }
    });
    const E = base + (n - 1) * ROUND;
    for (let k = 1; k + 1 < ROUND; k++) index.push(base, base + k + 1, base + k, E, E + k, E + k + 1);
  };
  paths.forEach((path, pi) => {
    if (path.thread) return tube(laidThread(path, at, W, H, ground, glueAt, on));
    // (a hair thinner than this is lost between the pixels)
    const r = 0.5 * Math.max(0.13, path.widthMm);
    let run: [number, number][] = [];
    for (const [x, y] of path.pts) {
      const X = a * x + c * y + e, Y = b * x + d * y + f;
      if (X > 2 * r && Y < -2 * r && X < W - 2 * r && Y > 2 * r - H && (!on || on(X, Y) > 2 * r)) run.push([X, Y]);
      else {
        lay(run, r, 2.4 * pi);
        run = [];
      }
    }
    lay(run, r, 2.4 * pi);
  });
  if (!index.length) return null;
  return { ...info, look: 'thread', ...(paths.some((p) => p.thread) ? { drawn: true } : {}), position: Float32Array.from(position), normal: Float32Array.from(normal), index: Uint32Array.from(index), topCount: index.length, glue: Float32Array.from(glue) };
}
