/**
 * Poked and punched holes as real paper (docs/HOLES.md, holes of version 2). The card comes here whole (holes/whole.ts). Round every hole a round patch is
 * cut out of the sheet, and the form of the hole (holes/form.ts) is put in: the same paper with the same print, bent, torn and with loose fibres. What is
 * painted on the sheet (films: ink, tape, marks) goes down with it. Neighbours share the sheet: each has the paper up to a straight line between them, and
 * their dents add up there. Runs on the finished scene of a card that lies flat, before it is folded or stood up.
 */
import { COARSE, holeForm, normalsOf, type FormDetail, type HoleForm, type Limit, type Net } from '../../holes/form';
import type { ShadeSheet } from '../../holes/shadeSheet';
import type { PlacedHole, PlacedHoles } from '../../holes/whole';
import { mulberry32 } from '../../util/random';
import { paleFibres } from '../materials';
import type { RtMaterial, RtMesh, RtScene } from '../scene';
import { Soup } from './soup';
import { tapeDown } from './pokedTape';
import { feltColour } from './look';

/** Triangles for all holes together, and for one of the finest. */
const MOST = 1_600_000;
/** The patch goes on under the sheet round it by this share, and lies this much inside it there, mm. */
const UNDER = 0.03, SUNK = 0.0015;
/** Sides of the round hole that is cut out for a patch. */
const SIDES = 96;
/** So far from the edge of its sheet a dent runs out, mm. */
const EDGE_MM = 0.9;
const FIBRE_MM = 0.012;
/** So many shades of graphite. */
const GREYS = 24;
/** Texels for the graphite of all holes together. */
const GRAPHITE = 6_000_000;

/** Farther than this from its middle a hole does nothing, mm. */
const REACH = (h: PlacedHole): number => (2 * h.poke.d + 3.2) * Math.max(Math.hypot(h.m[0], h.m[1]), Math.hypot(h.m[2], h.m[3]));

/** Every mesh in two: what is far from all holes, as it was, and the rest as a small one of its own, which is what the holes work on. */
function* nearOf(meshes: readonly RtMesh[], spots: readonly (readonly [number, number, number])[], told = false): Generator<void, RtMesh[]> {
  const out: RtMesh[] = [], cell = 2, key = (i: number, j: number): number => i * 100003 + j, on = new Set<number>();
  for (const [x, y, r] of spots) for (let j = Math.floor((y - r) / cell); j <= Math.floor((y + r) / cell); j++) for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++) on.add(key(i, j));
  for (const m of meshes) {
    yield;
    // (what the card lies on stays whole, and the first: the table is laid in its place, photo/table.ts layTable. No hole goes into it. Parted, it lost a strip without width, which
    // the sizes of some cards leave at its edge, to that place; the rest of it lay over the boards, with their coarse picture on it)
    if (m.layerId === undefined && (!m.uvs || m.material === 0)) { out.push(m); continue; }
    const P = m.positions, I = m.indices, far: number[] = [], near: number[] = [], map = new Map<number, number>(), had: number[] = [];
    for (let i = 0; i < I.length; i += 3) {
      const a = 3 * I[i], b = 3 * I[i + 1], c = 3 * I[i + 2];
      const i0 = Math.floor(Math.min(P[a], P[b], P[c]) / cell), i1 = Math.floor(Math.max(P[a], P[b], P[c]) / cell), j0 = Math.floor(Math.min(P[a + 1], P[b + 1], P[c + 1]) / cell), j1 = Math.floor(Math.max(P[a + 1], P[b + 1], P[c + 1]) / cell);
      let hit = (i1 - i0) * (j1 - j0) > 400;
      for (let q = j0; q <= j1 && !hit; q++) for (let p = i0; p <= i1 && !hit; p++) hit = on.has(key(p, q));
      if (!hit) { far.push(I[i], I[i + 1], I[i + 2]); continue; }
      for (let k = 0; k < 3; k++) { const v = I[i + k]; let n = map.get(v); if (n === undefined) { map.set(v, (n = had.length)); had.push(v); } near.push(n); }
    }
    if (!near.length) { out.push(m); continue; }
    if (far.length) out.push({ ...m, indices: Uint32Array.from(far) });
    const pick = (A: Float32Array, by: number): Float32Array => { const o = new Float32Array(had.length * by); had.forEach((v, n) => { for (let k = 0; k < by; k++) o[by * n + k] = A[by * v + k]; }); return o; };
    out.push({ ...m, positions: pick(P, 3), normals: pick(m.normals, 3), ...(m.uvs ? { uvs: pick(m.uvs, 2) } : {}), indices: Uint32Array.from(near), ...(told ? { was: Uint32Array.from(had) } : {}) });
  }
  return out;
}

/** The holes of one sheet that are so near that they share its paper: where the line between two of them runs (n · p <= c, from the middle of the first), mm. */
interface Side { of: number; nx: number; ny: number; c: number }
function sidesOf(all: readonly { id: string; h: PlacedHole }[], i: number): Side[] | null {
  const { id, h } = all[i], out: Side[] = [];
  for (const [k, o] of all.entries()) {
    if (k === i || o.id !== id) continue;
    const x = o.h.x - h.x, y = o.h.y - h.y, D = Math.hypot(x, y);
    if (D > REACH(h) + REACH(o.h)) continue;
    // (two on one spot: the wider one, or the first)
    if (D < 0.05) { if (o.h.poke.d > h.poke.d || (o.h.poke.d === h.poke.d && k < i)) return null; continue; }
    const c = D / 2 + (h.poke.d ** 2 - o.h.poke.d ** 2) / (8 * D);
    if (c <= 0) return null;
    out.push({ of: k, nx: x / D, ny: y / D, c });
  }
  return out;
}

const smoothly = (v: number): number => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };

/** Where the sheet ends near a hole, as straight lines (n · p <= c from its middle, mm): so many that all that is left within them is sheet. `open`: nearer than this it is the hole's own business. */
function edgesNear(is: (x: number, y: number) => boolean, h: PlacedHole, wide: number, open: number): { nx: number; ny: number; c: number }[] {
  const N = 144, out: { nx: number; ny: number; c: number }[] = [], ends = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 2 * Math.PI, nx = Math.cos(a), ny = Math.sin(a);
    let r = open;
    if (!is(h.x + r * nx, h.y + r * ny)) { ends[i] = Infinity; continue; }
    while (r < wide && is(h.x + (r + 0.12) * nx, h.y + (r + 0.12) * ny)) r += 0.12;
    ends[i] = r < wide ? r - 0.2 : Infinity;
  }
  for (let n = 0; n < 12; n++) {
    let best = -1, c = Infinity;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 2 * Math.PI, held = out.reduce((v, e) => { const d = e.nx * Math.cos(a) + e.ny * Math.sin(a); return d > 1e-6 ? Math.min(v, e.c / d) : v; }, Infinity);
      if (ends[i] < held - 0.02 && ends[i] < c) { best = i; c = ends[i]; }
    }
    if (best < 0) break;
    const a = (best / N) * 2 * Math.PI;
    out.push({ nx: Math.cos(a), ny: Math.sin(a), c });
  }
  return out;
}

type M2 = readonly [number, number, number, number];
interface Spot { x: number; y: number; z: number; u: number; v: number; from: number }
/** The triangles of some meshes near a hole, to ask what lies at a place. */
class Ground {
  private tris: { m: RtMesh; ix: number; i: number }[] = [];
  constructor(private readonly meshes: readonly RtMesh[]) {}
  add(ix: number, i: number): void { this.tris.push({ m: this.meshes[ix], ix, i }); }
  get empty(): boolean { return !this.tris.length; }
  private last = 0;
  at(x: number, y: number): Spot | null {
    for (let n = 0; n < this.tris.length; n++) {
      const k = (this.last + n) % this.tris.length, { m, ix, i } = this.tris[k], P = m.positions, a = m.indices[i], b = m.indices[i + 1], c = m.indices[i + 2];
      const ax = P[3 * a], ay = P[3 * a + 1], bx = P[3 * b] - ax, by = P[3 * b + 1] - ay, cx = P[3 * c] - ax, cy = P[3 * c + 1] - ay, det = bx * cy - cx * by;
      if (Math.abs(det) < 1e-12) continue;
      const v = ((x - ax) * cy - cx * (y - ay)) / det, w = (bx * (y - ay) - (x - ax) * by) / det, u = 1 - v - w;
      if (u < -1e-5 || v < -1e-5 || w < -1e-5) continue;
      this.last = k;
      const U = m.uvs;
      return { x, y, z: u * P[3 * a + 2] + v * P[3 * b + 2] + w * P[3 * c + 2], u: U ? u * U[2 * a] + v * U[2 * b] + w * U[2 * c] : 0, v: U ? u * U[2 * a + 1] + v * U[2 * b + 1] + w * U[2 * c + 1] : 0, from: ix };
    }
    return null;
  }
}

/** A mesh without what lies within a convex polygon (turning with growing angle, xy). `take`: only those triangles are looked at; the others stay. */
function cutOut(m: RtMesh, poly: readonly (readonly [number, number])[], box: readonly [number, number, number, number], take: (i: number) => 'cut' | 'drop' | 'keep'): RtMesh {
  const P = m.positions, N = m.normals, U = m.uvs, I = m.indices, kept: number[] = [];
  const p: number[] = [], n: number[] = [], t: number[] = [], first = P.length / 3;
  let changed = false;
  type V = number[];
  const vert = (i: number): V => [P[3 * i], P[3 * i + 1], P[3 * i + 2], N[3 * i], N[3 * i + 1], N[3 * i + 2], U ? U[2 * i] : 0, U ? U[2 * i + 1] : 0];
  const emit = (r: readonly V[]): void => {
    const at = first + p.length / 3;
    for (const v of r) { p.push(v[0], v[1], v[2]); n.push(v[3], v[4], v[5]); t.push(v[6], v[7]); }
    for (let k = 1; k + 1 < r.length; k++) kept.push(at, at + k, at + k + 1);
  };
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2];
    const x0 = Math.min(P[3 * a], P[3 * b], P[3 * c]), x1 = Math.max(P[3 * a], P[3 * b], P[3 * c]), y0 = Math.min(P[3 * a + 1], P[3 * b + 1], P[3 * c + 1]), y1 = Math.max(P[3 * a + 1], P[3 * b + 1], P[3 * c + 1]);
    const how = x1 < box[0] || x0 > box[2] || y1 < box[1] || y0 > box[3] ? 'keep' : take(i);
    if (how === 'keep') { kept.push(a, b, c); continue; }
    let rest: V[] = [vert(a), vert(b), vert(c)];
    const out: V[][] = [];
    for (let k = 0; k < poly.length && rest.length > 2; k++) {
      const [px, py] = poly[k], [qx, qy] = poly[(k + 1) % poly.length], side = (v: V): number => (qx - px) * (v[1] - py) - (qy - py) * (v[0] - px);
      const inn: V[] = [], off: V[] = [];
      for (let e = 0; e < rest.length; e++) {
        const v = rest[e], w = rest[(e + 1) % rest.length], s = side(v), r = side(w);
        (s >= 0 ? inn : off).push(v);
        if ((s >= 0) !== (r >= 0)) { const f = s / (s - r), x = v.map((q, h) => q + (w[h] - q) * f); inn.push(x); off.push(x); }
      }
      if (off.length > 2) out.push(off);
      rest = inn;
    }
    if (rest.length < 3) { kept.push(a, b, c); continue; }
    changed = true;
    if (how === 'drop') continue;
    for (const r of out) emit(r);
  }
  if (!changed) return m;
  const join = (a: Float32Array, b: number[]): Float32Array => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  return { ...m, positions: join(P, p), normals: join(N, n), ...(U ? { uvs: join(U, t) } : {}), indices: Uint32Array.from(kept) };
}

const detailOf = (h: PlacedHole, share: number): FormDetail => {
  const r = h.poke.d / 2, cols = Math.round(Math.min(360, 130 + 85 * r) * Math.sqrt(share)), rows = Math.round(Math.min(28, 17 + 4 * r) * Math.sqrt(share));
  return { cols: Math.max(48, cols), rows: Math.max(9, rows) };
};

const NONE = new Uint32Array(0);

/** Every point of a net on the card: `lies` gives where its paper lay. */
interface Laid { pos: Float32Array; nor: Float32Array; spots: (Spot | null)[] }

/** For a view that draws again and again: so many triangles at most, how fine one hole is; no loose fibres and no papers of its own; and told which point was which. */
export interface PunchedLive {
  most: number;
  detail(h: PlacedHole): FormDetail;
  /** What is slow to make and is the same again when another hole is poked: the form of a hole, its graphite. `key`: all it goes by. */
  kept<T>(h: PlacedHole, what: 'form' | 'dent' | 'grey' | 'light', key: string, make: () => T): T;
  /** The light on the bent paper, at a place of the hole's own frame and a height over its front. */
  light(h: PlacedHole, form: HoleForm, roomMm: number): (x: number, y: number, z: number) => number;
}

export function* punched(rt: RtScene, holes: PlacedHoles, live?: PunchedLive): Generator<void, RtScene> {
  const materials = rt.materials.slice(), textures = rt.textures?.slice() ?? [], all = [...holes].flatMap(([id, list]) => list.map((h) => ({ id, h })));
  if (!all.length) return rt;
  const meshes = yield* nearOf(rt.meshes, all.map(({ h }) => [h.x, h.y, REACH(h)] as const), !!live);
  const fine = live ? (h: PlacedHole, share: number): FormDetail => { const d = live.detail(h), k = Math.sqrt(share); return { cols: Math.max(24, Math.round(d.cols * k)), rows: Math.max(6, Math.round(d.rows * k)) }; } : detailOf;
  const need = all.reduce((n, { h }) => { const d = fine(h, 1); return n + d.cols * (4 * d.rows + 16) * 1.3; }, 0), all1 = Math.min(1, (live?.most ?? MOST) / need);
  // (in steps of a half: one hole more must not make all the others anew)
  const share = live ? 2 ** (Math.floor(2 * Math.log2(all1)) / 2) : all1;
  const tones = new Map<string, number>();
  const tone = (of: number, key: string, make: (m: RtMaterial) => Partial<RtMaterial>): number => {
    const k = `${of}|${key}`;
    let i = tones.get(k);
    if (i === undefined) tones.set(k, (i = materials.push({ ...materials[of], ...make(materials[of]) }) - 1));
    return i;
  };
  const pencils = Math.max(1, all.filter(({ h }) => h.poke.t === 'pencil').length);
  // (from the top down: a film has to know which sheet it lies on)
  const first = meshes.slice(), dents = new Map<number, HoleForm>(), lights = new Map<number, ReturnType<PunchedLive['light']>>();
  for (const [index, { id, h }] of all.entries()) {
    // (tape goes down with what it lies on, when all of that is done)
    if (h.tape) continue;
    yield;
    const sides = sidesOf(all, index);
    const M = h.m, det = M[0] * M[3] - M[1] * M[2], size = Math.sqrt(Math.abs(det));
    const near = (m: RtMesh, i: number, by: number): boolean => { const a = 3 * m.indices[i], b = 3 * m.indices[i + 1], c = 3 * m.indices[i + 2], P = m.positions; return Math.max(P[a], P[b], P[c]) > h.x - by && Math.min(P[a], P[b], P[c]) < h.x + by && Math.max(P[a + 1], P[b + 1], P[c + 1]) > h.y - by && Math.min(P[a + 1], P[b + 1], P[c + 1]) < h.y + by; };
    const face = (m: RtMesh, i: number): number => (m.normals[3 * m.indices[i] + 2] + m.normals[3 * m.indices[i + 1] + 2] + m.normals[3 * m.indices[i + 2] + 2]) / 3;
    const top = new Ground(first), low = new Ground(first), wide = REACH(h);
    let wall = -1;
    const paper = first.some((m) => m.layerId === id && m.part !== 'side' && !materials[m.material].film);
    const mine = (m: RtMesh): boolean => m.layerId === id, filmy = (m: RtMesh): boolean => !!materials[m.material].film;
    for (const [ix, m] of first.entries()) {
      if (!mine(m) || (filmy(m) && paper) || materials[m.material].thicknessMm === FIBRE_MM || m.part === 'side') { if (mine(m) && m.part === 'side' && wall < 0) wall = m.material; continue; }
      if (id === 'card' && filmy(m)) continue;
      for (let i = 0; i < m.indices.length; i += 3) if (near(m, i, wide)) { const f = face(m, i); if (f > 0.5) top.add(ix, i); else if (f < -0.5) low.add(ix, i); }
    }
    const mid = top.at(h.x, h.y) ?? low.at(h.x, h.y);
    if (!mid || !sides) continue;
    const under = low.at(h.x, h.y), taped = filmy(meshes[mid.from]), thick = taped ? 0.06 : Math.max(0.05, under ? mid.z - under.z : materials[meshes[mid.from].material].thicknessMm);
    const back = h.poke.b === 1, paperOf = (o: PlacedHole) => ({ thickMm: thick, roomMm: Math.max(0, mid.z) * (o.poke.b === 1 ? 3 : 1), grain: o.grain, fibreMm: o.fibreMm, fuzz: o.fuzz, film: o.film });
    // (lines between neighbours, in the frame of this hole; a hair too far, so that the two patches surely meet)
    const cell = sides.map((s) => [M[0] * s.nx + M[2] * s.ny, M[1] * s.nx + M[3] * s.ny, s.c + 0.035] as [number, number, number]);
    // the patch ends where the sheet does: straight lines just inside its edge, the nearest first. (A hole that goes over the edge takes the edge with it)
    const edges = edgesNear((x, y) => !!(top.at(x, y) ?? low.at(x, y)), h, wide, 0.8 * h.poke.d * size + 0.15);
    for (const e of edges) cell.push([M[0] * e.nx + M[2] * e.ny, M[1] * e.nx + M[3] * e.ny, e.c]);
    /** The dent runs out before the edge. */
    const inside1 = (x: number, y: number): number => { let v = 1; for (const e of edges) v = Math.min(v, smoothly((e.c - (x - h.x) * e.nx - (y - h.y) * e.ny) / EDGE_MM)); return v; };
    const limit: Limit | undefined = cell.length ? (a) => { let v = 1e9; for (const [x, y, c] of cell) { const d = x * Math.cos(a) + y * Math.sin(a); if (d > 1e-6) v = Math.min(v, c / d); } return v; } : undefined;
    const asked = (o: PlacedHole): string => { const q = paperOf(o); return [q.thickMm, q.roomMm.toFixed(4), q.grain.angle, q.grain.strength, q.fibreMm, q.fuzz, q.film].join(); }, lines = live ? cell.map((c) => c.map((v) => v.toFixed(4))).join() : '';
    const keep = <T>(o: PlacedHole, what: 'form' | 'dent' | 'grey' | 'light', key: () => string, make: () => T): T => (live ? live.kept(o, what, `${asked(o)}|${key()}`, make) : make());
    const form = keep(h, 'form', () => `${share}|${lines}`, () => holeForm(h.poke, paperOf(h), fine(h, share), limit));
    const dentOf = (k: number): HoleForm => {
      let f = dents.get(k);
      if (!f) dents.set(k, (f = keep(all[k].h, 'dent', () => '', () => holeForm(all[k].h.poke, paperOf(all[k].h), COARSE))));
      return f;
    };
    const near2 = sides.map((s) => {
      const o = all[s.of].h, det2 = o.m[0] * o.m[3] - o.m[1] * o.m[2];
      const { dent } = dentOf(s.of), way = o.poke.b === 1 ? -1 : 1;
      return (x: number, y: number): number => { const X = x - o.x, Y = y - o.y; return way * dent((o.m[3] * X - o.m[1] * Y) / det2, (o.m[0] * Y - o.m[2] * X) / det2); };
    });
    // (where two dents run into each other each takes its share of the light)
    const shades = live ? [index, ...sides.map((q) => q.of)].map((k) => {
      const o = all[k].h, det2 = o.m[0] * o.m[3] - o.m[1] * o.m[2], f = dentOf(k);
      let at = lights.get(k);
      if (!at) lights.set(k, (at = keep(o, 'light', () => '', () => live.light(o, f, paperOf(o).roomMm))));
      return (x: number, y: number, z: number): number => { const X = x - o.x, Y = y - o.y, u = (o.m[3] * X - o.m[1] * Y) / det2, w = (o.m[0] * Y - o.m[2] * X) / det2; return Math.hypot(u, w) < f.reach ? at(u, w, k === index ? z : 1e3) : 1; };
    }) : [];
    const litOf = (n: Net): Float32Array | undefined => live && Float32Array.from({ length: n.cols * n.rows }, (_, i) => {
      const x = n.pos[3 * i], y = n.pos[3 * i + 1], X = h.x + M[0] * x + M[1] * y, Y = h.y + M[2] * x + M[3] * y;
      return shades.reduce((v, l) => v * l(X, Y, n.pos[3 * i + 2]), 1);
    });
    const others = (x: number, y: number): number => { let z = 0; for (const f of near2) z += f(x, y); return z; };
    const world = (x: number, y: number): [number, number] => [h.x + M[0] * x + M[1] * y, h.y + M[2] * x + M[3] * y];
    /** Heights of the form over the face of this sheet that is up. */
    const up = (z: number): number => (back ? -z - thick : z);
    const lay = (n: Net, on: Ground, other: Ground, dz: number, sunk: number): Laid => {
      const count = n.cols * n.rows, w: Net = { ...n, pos: new Float32Array(3 * count) }, spots: (Spot | null)[] = [];
      for (let i = 0; i < count; i++) {
        const [sx, sy] = world(n.was[2 * i], n.was[2 * i + 1]), s = on.at(sx, sy) ?? other.at(sx, sy), [x, y] = world(n.pos[3 * i], n.pos[3 * i + 1]);
        spots.push(s);
        w.pos[3 * i] = x; w.pos[3 * i + 1] = y;
        const flat = (s?.z ?? mid.z + dz), calm = edges.length ? inside1(sx, sy) : 1, way = calm * others(sx, sy), less = calm < 1 ? (calm - 1) * (back ? -1 : 1) * form.dent(n.was[2 * i], n.was[2 * i + 1]) : 0;
        w.pos[3 * i + 2] = Math.max(way ? Math.min(0.01, flat) : -1e9, flat + up(n.pos[3 * i + 2]) + less - dz + way + (i < n.cols ? sunk : 0));
      }
      const nor = normalsOf(w);
      if (det < 0) for (let i = 0; i < nor.length; i++) nor[i] = -nor[i];
      return { pos: w.pos, nor, spots };
    };
    // the round hole for the patch
    // (its corners are corners of the patch, or a hair within them: so nothing is cut away that the patch does not cover)
    const rim = form.front, sides2 = live ? SIDES / 2 : SIDES, poly = Array.from({ length: sides2 }, (_, i) => {
      const k = Math.floor(((det < 0 ? sides2 - 1 - i : i) * rim.cols) / sides2), x = rim.was[2 * k], y = rim.was[2 * k + 1], by = Math.min(1, (form.reach * (1 - UNDER)) / Math.hypot(x, y));
      return world(by * x, by * y);
    });
    const box: [number, number, number, number] = [Math.min(...poly.map((p) => p[0])), Math.min(...poly.map((p) => p[1])), Math.max(...poly.map((p) => p[0])), Math.max(...poly.map((p) => p[1]))];
    /** Only paper: what of a sheet has no way through stays. */
    const put = (l: Laid, n: Net, facing: 1 | -1, materialOf: (tri: readonly [number, number, number]) => number, part?: RtMesh['part'], whole = true, films?: { lift: (x: number, y: number) => Spot | null; mesh: RtMesh; under: boolean }, straightTo = 0): void => {
      const lit = films ? undefined : litOf(n), byMat = new Map<number, number[]>(), uv = new Float32Array(2 * l.spots.length), nor = facing > 0 ? l.nor : l.nor.map((v) => -v);
      let pos = l.pos;
      l.spots.forEach((s, i) => { if (s) { uv[2 * i] = s.u; uv[2 * i + 1] = s.v; } });
      if (films) {
        pos = l.pos.slice();
        l.spots.forEach((s, i) => {
          if (!s) return;
          const f = films.lift(s.x, s.y);
          if (!f) { uv[2 * i] = NaN; return; }
          uv[2 * i] = f.u; uv[2 * i + 1] = f.v; pos[3 * i + 2] += f.z - s.z;
        });
      }
      const tri = (a: number, b: number, c: number): void => {
        if (whole && (!l.spots[a] || !l.spots[b] || !l.spots[c])) return;
        if (films && !(uv[2 * a] + uv[2 * b] + uv[2 * c] > -1e9)) return;
        const k = materialOf([a, b, c]);
        let list = byMat.get(k);
        if (!list) byMat.set(k, (list = []));
        list.push(a, b, c);
      };
      // (`straightTo`: from the outer rim to that row in one go)
      for (let j = 0; j + 1 < n.rows; j++) if (!j || j >= straightTo) for (let i = 0; i < n.cols; i++) { const i1 = (i + 1) % n.cols; if (form.gone && n.cols === form.gone.length && (form.gone[i] || form.gone[i1])) continue; const a = j * n.cols + i, b = j * n.cols + i1, on = (j ? 1 : Math.max(1, straightTo)) * n.cols; tri(a, a + on, b); tri(b, a + on, b + on); }
      // (for shadows every third column will do, and the row the paper bends at; the outer rim keeps all its points, so that no light comes through beside it)
      const few: number[] = [], rows = n.rows < 5 ? [0, n.rows - 1] : [0, Math.max(1, straightTo, Math.round(n.rows * 0.55)), n.rows - 1];
      if (live && !films) for (let q = 0; q + 1 < rows.length; q++) for (let i = 0; i < n.cols; i += 3) {
        const at = (r: number, c: number): number => r * n.cols + (c % n.cols), end = Math.min(n.cols, i + 3), cols = Array.from({ length: end - i + 1 }, (_, k) => i + k), U = rows[q], L = rows[q + 1];
        if (cols.some((c) => (form.gone && n.cols === form.gone.length && form.gone[c % n.cols]) || (whole && (!l.spots[at(U, c)] || !l.spots[at(L, c)])))) {
          // (at the edge of its share of the paper as it is)
          for (const c of cols.slice(0, -1)) { const k = [at(U, c), at(L, c), at(U, c + 1), at(L, c + 1)]; if (!(form.gone && n.cols === form.gone.length && (form.gone[c] || form.gone[(c + 1) % n.cols])) && !(whole && k.some((v) => !l.spots[v]))) few.push(k[0], k[1], k[2], k[2], k[1], k[3]); }
          continue;
        }
        if (q) few.push(at(U, i), at(L, i), at(U, end), at(U, end), at(L, i), at(L, end));
        else { for (const c of cols.slice(0, -1)) few.push(at(U, c), at(L, i), at(U, c + 1)); few.push(at(U, end), at(L, i), at(L, end)); }
      }
      let first = true;
      for (const [material, list] of byMat) { meshes.push({ positions: pos, normals: nor, uvs: uv, indices: Uint32Array.from(list), material, layerId: films ? films.mesh.layerId : id, ...(part ? { part } : {}), ...(live ? { was: NONE, ...(part ? { round: n.cols } : {}), ...(films ? {} : { lit, few: Uint32Array.from(first ? few : []) }) } : {}) }); first = false; }
    };
    // which face is where: seen from behind, the back of the form is up
    const upper = back ? form.back : form.front, lower = back ? form.front : form.back;
    const T = lay(upper, top, low, back ? -thick : 0, -SUNK), B = taped ? null : lay(lower, low, top, back ? 0 : -thick, SUNK);
    const S = lay(form.side, top, low, back ? -thick : 0, 0);
    void S;
    // films over this sheet, and what else hangs together with it, before it is cut
    const count = first.length, over: { mesh: RtMesh; at: Ground; under: boolean }[] = [];
    for (let ix = 0; ix < count; ix++) {
      const m = first[ix], film = filmy(m);
      if (!film || (mine(m) && taped)) continue;
      if (!mine(m) && holes.has(m.layerId ?? '') && m.layerId !== 'card') continue;
      const g = new Ground(first), under2 = !!materials[m.material].film!.under;
      let zs = 0, n = 0;
      for (let i = 0; i < m.indices.length; i += 3) if (near(m, i, wide)) { g.add(ix, i); zs += m.positions[3 * m.indices[i] + 2]; n++; }
      // (it lies on this very sheet, not on one above or below it)
      if (g.empty) continue;
      const f = g.at(h.x, h.y), z = f?.z ?? zs / n;
      if (Math.abs(z - mid.z) > 0.09 && !mine(m)) continue;
      over.push({ mesh: m, at: g, under: under2 });
    }
    const cuts = new Set<number>([...over.map((o) => first.indexOf(o.mesh))]);
    for (let ix = 0; ix < count; ix++) {
      const m = meshes[ix];
      if (!mine(m) && !cuts.has(ix)) continue;
      const fibre = materials[m.material].thicknessMm === FIBRE_MM || m.part === 'side';
      const P = m.positions, I = m.indices, inside = (0.85 * form.r) ** 2;
      // (what an earlier hole left standing goes where this one opens the paper)
      meshes[ix] = cutOut(m, poly, box, (i) => (!fibre ? 'cut' : (P[3 * I[i]] - h.x) ** 2 + (P[3 * I[i] + 1] - h.y) ** 2 < inside ? 'drop' : 'keep'));
    }
    const dirtOf = (d: Float32Array | null, n: Net) => (at: number) => (tri: readonly [number, number, number]): number => {
      if (!d || back || live) return at;
      const v = (d[tri[0]] + d[tri[1]] + d[tri[2]]) / 3, g = Math.round(GREYS * v);
      void n;
      return g <= 0 ? at : tone(at, `grey${g}`, (m) => ({ color: m.color.map((c) => c * (1 - (0.78 * g) / GREYS)) as RtMaterial['color'], roughness: 0.4, f0: 0.05 }));
    };
    const matOf = (l: Laid) => (tri: readonly [number, number, number]): number => meshes[(l.spots[tri[0]] ?? l.spots[tri[1]] ?? l.spots[tri[2]])!.from].material;
    put(T, upper, 1, matOf(T));
    if (form.dirtAt && !back && !taped) {
      // graphite, drawn finer than the net is: a film on the front
      const far = Math.min(form.reach, form.r * 1.35 + 1.5), k = Math.min(live ? 20 : 80, 1024 / far / 2, Math.sqrt((live ? GRAPHITE / 6 : GRAPHITE) / pencils) / (2 * far)), size = Math.ceil(2 * far * k);
      const data = keep(h, 'grey', () => `${share}|${lines}|${size}`, () => {
        const data = new Uint8Array(4 * size * size);
        for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
          const v = form.dirtAt!((i + 0.5) / k - far, (j + 0.5) / k - far), o = 4 * (j * size + i);
          data[o] = 58 * v; data[o + 1] = 58 * v; data[o + 2] = 60 * v; data[o + 3] = 255 * v;
        }
        return data;
      });
      const material = materials.push({ color: [1, 1, 1], texture: textures.push({ width: size, height: size, data }) - 1, transmit: 0, thicknessMm: 0.01, roughness: 0.6, f0: 0, tooth: 0, film: { crop: [0, 0, 1, 1], shadow: false } }) - 1; // (no shine: a film shines at full strength where it is nearly clear)
      const n = upper.cols * upper.rows, uvs = new Float32Array(2 * n), positions = new Float32Array(3 * n), indices: number[] = [];
      for (let i = 0; i < n; i++) {
        uvs[2 * i] = (upper.was[2 * i] + far) / (2 * far); uvs[2 * i + 1] = (upper.was[2 * i + 1] + far) / (2 * far);
        for (let e = 0; e < 3; e++) positions[3 * i + e] = T.pos[3 * i + e] + 0.004 * T.nor[3 * i + e];
      }
      const inside = (i: number): boolean => !!T.spots[i] && Math.abs(uvs[2 * i] - 0.5) < 0.5 && Math.abs(uvs[2 * i + 1] - 0.5) < 0.5;
      for (let j = 0; j + 1 < upper.rows; j++) for (let i = 0; i < upper.cols; i++) {
        const i1 = (i + 1) % upper.cols, a = j * upper.cols + i, b = j * upper.cols + i1, c = a + upper.cols, d = b + upper.cols;
        if (form.gone && (form.gone[i] || form.gone[i1])) continue;
        if (inside(a) && inside(b) && inside(c) && inside(d)) indices.push(a, c, b, b, c, d);
      }
      if (indices.length) meshes.push({ positions, normals: T.nor, uvs, indices: Uint32Array.from(indices), material, layerId: id, ...(live ? { was: NONE } : {}) });
    }
    // (who only looks from above sees of the under side what is bent round or hangs in the opening; of the rest only the shadow)
    const flatTo = !live ? 0 : Math.max(...Array.from({ length: lower.cols }, (_, i) => {
      const rim = form.rimAt(Math.atan2(lower.was[2 * i + 1], lower.was[2 * i]))[0] + 0.1;
      let j = 0;
      while (j + 2 < lower.rows && Math.hypot(lower.was[2 * (j * lower.cols + i)], lower.was[2 * (j * lower.cols + i) + 1]) > rim) j++;
      return j;
    }));
    if (B) put(B, lower, -1, matOf(B), undefined, true, undefined, flatTo);
    for (const o of over) put(T, upper, o.under ? -1 : 1, () => o.mesh.material, undefined, true, { lift: (x, y) => o.at.at(x, y), mesh: o.mesh, under: o.under });
    // the middle of the sheet, torn or cut
    const core = wall >= 0 ? wall : meshes[mid.from].material, punch = h.poke.t === 'punch';
    const torn = h.film || punch || live ? core : tone(core, 'torn', (m) => ({ color: feltColour(paleFibres(m.color)) }));
    if (!taped) {
      const side = dirtOf(form.sideDirt, form.side)(torn);
      const flip = back ? -1 : 1;
      put({ ...S, spots: S.spots.map((s) => s ?? null) }, form.side, flip as 1 | -1, side, 'side');
      if (form.dot) {
        const { dot } = form;
        for (const [n, facing, on, other] of [[dot.front, 1, back ? low : top, back ? top : low], [dot.back, -1, back ? top : low, back ? low : top]] as const) {
          const l = lay(n, on, other, (back ? facing > 0 : facing < 0) ? -thick : 0, 0);
          put(l, n, (back ? -facing : facing) as 1 | -1, matOf(l));
        }
        put(lay(dot.side, top, low, back ? -thick : 0, 0), dot.side, flip as 1 | -1, () => core, 'side');
      }
      const loose = !live && hairsOf(form, (x, y, z) => { const [X, Y] = world(x, y), s = top.at(X, Y) ?? low.at(X, Y); return [X, Y, (s ? s.z : mid.z) + up(z) + others(X, Y)]; }, M, limit);
      if (loose) meshes.push({ ...loose, material: tone(torn, 'fibre', () => ({ thicknessMm: FIBRE_MM })), layerId: id });
    }
  }
  yield* tapeDown([...holes].filter(([, list]) => list.some((h) => h.tape)).map(([id, list]) => ({ id, holes: list })), first, meshes, materials, (m) => materials[m.material].thicknessMm === FIBRE_MM);
  return { ...rt, meshes: meshes.filter((m) => m.indices.length), materials, textures };
}

/** The same without a break. */
export function punchedNow(rt: RtScene, holes: PlacedHoles): RtScene {
  const run = punched(rt, holes);
  for (;;) { const r = run.next(); if (r.done) return r.value; }
}

/** For the view one works in, whose light is too soft to show a dent: its rim is painted (holes/lightForm.ts), and this is the shade in the opening. */
export function withShade(rt: RtScene, s: ShadeSheet | null): RtScene {
  if (!s) return rt;
  const material: RtMaterial = { color: [1, 1, 1], texture: rt.textures.length, transmit: 0, thicknessMm: 0.01, roughness: 1, f0: 0, tooth: 0, film: { crop: [0, 0, 1, 1], shadow: false } };
  const mesh: RtMesh = { positions: s.positions, normals: s.positions.map((_v, i) => (i % 3 === 2 ? 1 : 0)), uvs: s.uvs, indices: s.indices, material: rt.materials.length };
  return { ...rt, meshes: [...rt.meshes, mesh], materials: [...rt.materials, material], textures: [...rt.textures, s] };
}

/** One loose fibre: bent all along, however short it is (edges.ts draws short ones straight, which shows this near). */
function strand(s: Soup, x: number, y: number, z: number, dx: number, dy: number, long: number, r: number, rnd: () => number): void {
  const parts = Math.max(4, Math.min(9, Math.ceil(long / 0.05))), step = long / parts, bend = ((rnd() + rnd() - 1) * 2.6) / parts;
  let rise = (rnd() - 0.5) * 0.9, wob = 0, last = -1;
  const lift = ((rnd() - 0.5) * 1.6) / parts;
  for (let i = 0; i <= parts; i++) {
    const w = r * (1 - 0.65 * (i / parts) ** 2), first = s.points;
    for (let k = 0; k < 3; k++) { const a = (k * 2 * Math.PI) / 3 + 0.5, side = Math.cos(a), up = Math.sin(a); s.vert(x - dy * side * w, y + dx * side * w, z + up * w, -dy * side, dx * side, up); }
    if (last >= 0) for (let k = 0; k < 3; k++) { const n = (k + 1) % 3; s.tri(last + k, last + n, first + n); s.tri(last + k, first + n, first + k); }
    last = first;
    wob = 0.5 * wob + (rnd() - 0.5) * 0.5;
    const t = bend + wob, c = Math.cos(t), q = Math.sin(t), ex = dx * c - dy * q;
    dy = dx * q + dy * c; dx = ex;
    x += dx * step; y += dy * step; z = Math.max(0.01, z + rise * step);
    rise += lift;
  }
}

function hairsOf(form: HoleForm, to: (x: number, y: number, z: number) => [number, number, number], m: M2, limit?: Limit): RtMesh | null {
  if (!form.fibres.length) return null;
  const s = new Soup();
  for (const f of form.fibres) {
    const rnd = mulberry32(f.seed), [x, y, z] = to(f.x, f.y, f.z), dx = m[0] * f.dx + m[1] * f.dy, dy = m[2] * f.dx + m[3] * f.dy, l = Math.hypot(dx, dy) || 1;
    if (limit && Math.hypot(f.x, f.y) > limit(Math.atan2(f.y, f.x))) continue;
    strand(s, x, y, Math.max(0.01, z), dx / l, dy / l, f.long, f.r, rnd);
  }
  return s.mesh();
}
