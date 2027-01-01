/**
 * The desk for a tilted look at the card: what a 3D renderer lays on its table (ViewState.desk). Flat scraps and handmade sheets are ONE
 * painted picture lying on the table; what is crumpled has a body. Both renderers draw it with their own light, so the card hides what is
 * behind it and shades what is beside it. Pure: the painting is in ui/deskTop.ts.
 *
 * Card millimetres, y DOWN, as everything of the desk. The straight-down view does not use any of this (ui/paint2d.ts).
 */
import { hashSeed, mulberry32 } from '../util/random';
import { matSdf, type WorkSurface } from '../render/workSurface';
import { placedRings } from './scene';
import type { DeskScene, PlacedScrap } from './types';

export type V3 = [number, number, number];
export type Box = [number, number, number, number];

/** Crumpled paper of one colour: triangles with a normal each, y down, z up from the table. */
export interface DeskBody {
  position: Float32Array;
  normal: Float32Array;
  index: Uint32Array;
  /** Of each point: which of the feet it stands on. */
  foot: Uint16Array;
  /** Linear RGB. */
  color: V3;
}

export interface DeskTop {
  /** The same string = the same desk. */
  version: string;
  /** What lies flat: sRGB of colour x coverage, coverage; first row on top. Its shadows are in it. */
  flat: { width: number; height: number; data: Uint8Array; rect: Box } | null;
  bodies: DeskBody[];
  /** What the bodies stand on, for a contact shadow: middle, radius, height, mm; `z`: how high that is (beside the mat: under 0). */
  feet: { x: number; y: number; r: number; h: number; z?: number }[];
}

/** What has a body; all else lies flat. */
export const isCrumpled = (s: Pick<PlacedScrap, 'kind'>): boolean => s.kind === 'ball' || s.kind === 'wad';

const MARGIN_MM = 5;
/** Further out nothing is painted: a scrap there would cost the others their sharpness. */
const REACH_MM = 700;
export const FLAT_MOST_PX = 6e6;
export const FLAT_MOST_SIDE = 4000;
const FLAT_PX_PER_MM = 8;

/** The part of the desk that the flat things cover, and how sharp it is painted; null when there are none. */
export function flatArea(scene: DeskScene, more: readonly (readonly [number, number][])[] = []): { rect: Box; pxPerMm: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const take = (x: number, y: number, r = 0): void => {
    x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r);
  };
  for (const s of scene.scraps) {
    if (isCrumpled(s)) continue;
    for (const [x, y, r] of s.discs ?? []) take(x, y, r);
    if (!s.discs) for (const [x, y] of placedRings(s)[0] ?? []) take(x, y);
  }
  for (const c of more) for (const [x, y] of c) take(x, y);
  x0 = Math.max(x0 - MARGIN_MM, -REACH_MM); y0 = Math.max(y0 - MARGIN_MM, -REACH_MM);
  x1 = Math.min(x1 + MARGIN_MM, scene.card.w + REACH_MM); y1 = Math.min(y1 + MARGIN_MM, scene.card.h + REACH_MM);
  if (!(x1 > x0 && y1 > y0)) return null;
  const w = x1 - x0, h = y1 - y0;
  return { rect: [x0, y0, x1, y1], pxPerMm: Math.min(FLAT_PX_PER_MM, FLAT_MOST_SIDE / Math.max(w, h), Math.sqrt(FLAT_MOST_PX / (w * h))) };
}

// ---- crumpled paper --------------------------------------------------------------------------------------------------------

/** Points and faces of a round body: an icosahedron, each face in four, three times (1280 faces). */
let round: { points: V3[]; faces: [number, number, number][] } | null = null;
function roundBody(): NonNullable<typeof round> {
  if (round) return round;
  const g = (1 + Math.sqrt(5)) / 2;
  const unit = (v: V3): V3 => {
    const l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const points: V3[] = ([[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]] as V3[]).map(unit);
  let faces: [number, number, number][] = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  for (let k = 0; k < 3; k++) {
    const mid = new Map<number, number>();
    const half = (a: number, b: number): number => {
      const key = Math.min(a, b) * 100000 + Math.max(a, b);
      let i = mid.get(key);
      if (i === undefined) mid.set(key, (i = points.push(unit([points[a][0] + points[b][0], points[a][1] + points[b][1], points[a][2] + points[b][2]])) - 1));
      return i;
    };
    faces = faces.flatMap(([a, b, c]) => {
      const ab = half(a, b), bc = half(b, c), ca = half(c, a);
      return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]] as [number, number, number][];
    });
  }
  return (round = { points, faces });
}

/** How high crumpled things are, times their radius. */
const HIGH = { ball: 1.6, wad: 0.9 } as const;
const COLOUR_STEPS = 24;

export interface Crumpled {
  scrap: PlacedScrap;
  /** Colours of the face, linear: one, or the middle of the print as a square picture (n x n, row by row). */
  face: readonly V3[];
  back: V3;
}

/**
 * Balls and wads as bodies, one per colour. The same scrap is the same ball. Flat facets (paper creases, it does not dent), with the back of
 * the sheet out in patches.
 */
export function crumpledBodies(list: readonly Crumpled[]): Pick<DeskTop, 'bodies' | 'feet'> {
  const { points, faces } = roundBody();
  const by = new Map<string, { color: V3; position: number[]; normal: number[]; foot: number[] }>();
  const feet: DeskTop['feet'] = [];
  for (const { scrap: s, face, back } of list) {
    const r = Math.max(0.5, ...(s.rings[0] ?? []).map(([x, y]) => Math.hypot(x, y)));
    const alpha = s.alpha ?? 1;
    if (alpha < 0.02) continue;
    const rnd = mulberry32(hashSeed(s.seed, 'crumpled'));
    const dir = (): V3 => {
      const z = 2 * rnd() - 1, a = 2 * Math.PI * rnd(), q = Math.sqrt(1 - z * z);
      return [q * Math.cos(a), q * Math.sin(a), z];
    };
    // the sheet is pressed flat in many places, and has a few deep folds
    const cuts = Array.from({ length: 22 }, () => ({ n: dir(), d: 0.68 + 0.27 * rnd() }));
    const folds = Array.from({ length: 6 }, () => ({ n: dir(), at: 1.1 * (rnd() - 0.5), deep: 0.06 + 0.16 * rnd() }));
    const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const high = (HIGH[s.kind as 'ball' | 'wad'] ?? 1) * r;
    const c = Math.cos(s.rot), n = Math.sin(s.rot);
    let least = 1, most = 0;
    const at = points.map((p): V3 => {
      let q = 1;
      for (const k of cuts) {
        const f = dot(p, k.n);
        if (f > 0.05) q = Math.min(q, k.d / f);
      }
      for (const k of folds) q -= k.deep * Math.max(0, 1 - Math.abs(dot(p, k.n) - k.at) / 0.2);
      const v: V3 = [p[0] * q, p[1] * q, p[2] * q];
      least = Math.min(least, v[2]);
      most = Math.max(most, v[2]);
      return v;
    }).map((v): V3 => {
      // (it stands on the few ridges that touch the desk, a little pressed)
      const z = Math.max(0, (v[2] - least) / (most - least) - 0.06) / 0.94;
      return [s.x + r * (v[0] * c - v[1] * n), s.y + r * (v[0] * n + v[1] * c), 0.05 + z * high];
    });
    const ph = [rnd() * 7, rnd() * 7, rnd() * 7];
    const side = Math.round(Math.sqrt(face.length)), pick = (v: number): number => Math.min(side - 1, Math.max(0, Math.floor((side * (v + 1)) / 2)));
    for (const [i, j, k] of faces) {
      const a = at[i], b = at[j], d = at[k];
      const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const m: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const l = Math.hypot(...m);
      if (l < 1e-9) continue;
      const p = points[i];
      const bare = Math.sin(p[0] * 2.3 + ph[0]) + Math.sin(p[1] * 2.7 + ph[1]) + 0.7 * Math.sin((p[2] - p[0]) * 3.1 + ph[2]) > 1.05;
      const own = bare ? back : face[pick(p[1] + 0.3 * p[2]) * side + pick(p[0] - 0.3 * p[2])];
      const color = own.map((v) => Math.round(Math.sqrt(v) * COLOUR_STEPS) / COLOUR_STEPS).map((v) => v * v) as V3;
      const key = color.join();
      let o = by.get(key);
      if (!o) by.set(key, (o = { color, position: [], normal: [], foot: [] }));
      o.position.push(...a, ...b, ...d);
      for (let q = 0; q < 3; q++) o.normal.push(m[0] / l, m[1] / l, m[2] / l);
      o.foot.push(feet.length, feet.length, feet.length);
    }
    feet.push({ x: s.x, y: s.y, r, h: high });
  }
  return {
    feet,
    bodies: [...by.values()].map((o) => ({ color: o.color, position: new Float32Array(o.position), normal: new Float32Array(o.normal), foot: Uint16Array.from(o.foot), index: Uint32Array.from({ length: o.position.length / 3 }, (_, i) => i) })),
  };
}

/** Below this share of its height a pressed ball is nothing but a stain: it is left out. */
const LEAST_ROOM = 0.15;

/**
 * How much of its height each body has left under the card, 0..1: a folding card that opens over a ball presses it, and does not go through
 * it. `card`: its sheets in the world (y up); `at`: where the desk's (0, 0) is there.
 */
export function roomUnder(feet: DeskTop['feet'], card: readonly { position: ArrayLike<number>; index: ArrayLike<number> }[], at: readonly [number, number]): number[] {
  // (most lie beside the card: a box round each sheet says so for all of its triangles)
  const boxes = card.map(({ position: p }) => {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity];
    for (let k = 0; k < p.length; k += 3) {
      if (p[k] < b[0]) b[0] = p[k];
      if (p[k] > b[3]) b[3] = p[k];
      if (p[k + 1] < b[1]) b[1] = p[k + 1];
      if (p[k + 1] > b[4]) b[4] = p[k + 1];
      if (p[k + 2] < b[2]) b[2] = p[k + 2];
    }
    return b;
  });
  return feet.map((f) => {
    const x = f.x + at[0], y = at[1] - f.y, r = 0.9 * f.r;
    let z = f.h;
    for (const [n, { position: p, index }] of card.entries()) for (let i = boxes[n][2] >= z || boxes[n][0] > x + r || boxes[n][3] < x - r || boxes[n][1] > y + r || boxes[n][4] < y - r ? index.length : 0; i < index.length; i += 3) {
      const a = 3 * index[i], b = 3 * index[i + 1], c = 3 * index[i + 2];
      if (Math.min(p[a + 2], p[b + 2], p[c + 2]) >= z) continue;
      if (Math.min(p[a], p[b], p[c]) > x + r || Math.max(p[a], p[b], p[c]) < x - r || Math.min(p[a + 1], p[b + 1], p[c + 1]) > y + r || Math.max(p[a + 1], p[b + 1], p[c + 1]) < y - r) continue;
      // over the middle of it, or an edge that comes near
      const t = [a, b, c];
      const det = (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[c] - p[a]) * (p[b + 1] - p[a + 1]);
      if (Math.abs(det) > 1e-9) {
        const s = ((x - p[a]) * (p[c + 1] - p[a + 1]) - (p[c] - p[a]) * (y - p[a + 1])) / det;
        const q = ((p[b] - p[a]) * (y - p[a + 1]) - (x - p[a]) * (p[b + 1] - p[a + 1])) / det;
        if (s >= 0 && q >= 0 && s + q <= 1) z = Math.min(z, p[a + 2] + s * (p[b + 2] - p[a + 2]) + q * (p[c + 2] - p[a + 2]));
      }
      for (let k = 0; k < 3; k++) {
        const u = t[k], v = t[(k + 1) % 3], dx = p[v] - p[u], dy = p[v + 1] - p[u + 1], l = dx * dx + dy * dy;
        const s = l ? Math.min(1, Math.max(0, ((x - p[u]) * dx + (y - p[u + 1]) * dy) / l)) : 0;
        if (Math.hypot(p[u] + s * dx - x, p[u + 1] + s * dy - y) < r) z = Math.min(z, l ? p[u + 2] + s * (p[v + 2] - p[u + 2]) : Math.min(p[u + 2], p[v + 2]));
      }
    }
    const k = Math.max(0, z) / f.h;
    return k < LEAST_ROOM ? 0 : k;
  });
}

/** The bodies with `room` left for each (roomUnder). */
export function pressed({ bodies, feet }: Pick<DeskTop, 'bodies' | 'feet'>, room: readonly number[]): Pick<DeskTop, 'bodies' | 'feet'> {
  if (room.every((k) => k >= 1)) return { bodies, feet };
  return {
    feet: feet.map((f, i) => ({ ...f, h: f.h * room[i] })).filter((f) => f.h > 0),
    bodies: bodies.map((b) => {
      const position = b.position.slice(), normal = b.normal.slice();
      b.foot.forEach((f, i) => {
        const k = room[f], j = 3 * i, x = normal[j] * k, y = normal[j + 1] * k, z = normal[j + 2], l = Math.hypot(x, y, z) || 1;
        position[j + 2] *= k;
        normal.set([x / l, y / l, z / l], j);
      });
      return { ...b, position, normal, index: b.index.filter((v) => room[b.foot[v]] > 0) };
    }).filter((b) => b.index.length),
  };
}

// ---- on the mat and beside it ---------------------------------------------------------------------------------------------------

type Mat = Pick<WorkSurface, 'mat'>;

/** What lies beside the mat lies on the table, the thickness of the mat lower. */
export function besideMat(desk: DeskTop, mat: Mat | null | undefined): DeskTop {
  if (!mat) return desk;
  const low = desk.feet.map((f) => matSdf(mat, f) > 0);
  if (!low.includes(true)) return desk;
  return {
    ...desk,
    feet: desk.feet.map((f, i) => (low[i] ? { ...f, z: -mat.mat.thick } : f)),
    bodies: desk.bodies.map((b) => ({ ...b, position: b.position.map((v, i) => (i % 3 === 2 && low[b.foot[(i - 2) / 3]] ? v - mat.mat.thick : v)) })),
  };
}

/** The lines (x or y) at which a flat picture steps down from the mat, between `a` and `b`. */
export const matLines = (mat: Mat | null | undefined, axis: 'x' | 'y', a: number, b: number): number[] => {
  if (!mat) return [];
  const m = mat.mat, at = axis === 'x' ? [m.x, m.x + m.w] : [m.y, m.y + m.h];
  return at.filter((v) => v > a && v < b);
};
/** How high the desk is at a point: 0 on the mat. */
export const deskHeight = (mat: Mat | null | undefined, x: number, y: number): number => (mat && matSdf(mat, { x, y }) > 0 ? -mat.mat.thick : 0);

// ---- a sheet of handmade paper ----------------------------------------------------------------------------------------------

/** A sheet as it lies: its corner before it was turned about its middle, size, turn (radians, clockwise on the screen); card mm. */
export interface Lying {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  turn: number;
}

export function cornersOf(s: Lying): [number, number][] {
  const c = Math.cos(s.turn), n = Math.sin(s.turn), mx = s.x + s.w / 2, my = s.y + s.h / 2;
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => {
    const x = (a * s.w) / 2, y = (b * s.h) / 2;
    return [mx + x * c - y * n, my + x * n + y * c];
  });
}

/** Which sheet lies at a point of the desk: the topmost. */
export function sheetUnder(list: readonly Lying[], [x, y]: readonly [number, number]): string | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i], dx = x - s.x - s.w / 2, dy = y - s.y - s.h / 2, c = Math.cos(s.turn), n = Math.sin(s.turn);
    if (Math.abs(dx * c + dy * n) <= s.w / 2 && Math.abs(dy * c - dx * n) <= s.h / 2) return s.id;
  }
  return null;
}
