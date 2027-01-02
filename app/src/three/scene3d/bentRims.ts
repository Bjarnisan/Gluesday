/**
 * The bent rims of poked holes in 3D paper (docs/HOLES.md, holes of version 2; cards with the mark Project.pokedAs). The sheets come here whole
 * (holes/whole.ts wholePaper), and every hole is laid into its sheet as the photo does it, by the very same code (raytrace/shape/poked.ts): the same dent, the
 * same tongues, the same torn side. Only coarser, without loose fibres, and the films on the sheet go down with it.
 *
 * What was laid is kept by sheet: it is made again only when that sheet, a film on it or its holes are others. A hand that drags a piece and an eye that goes
 * round the card (ThreeRenderer) ask for nothing here.
 */
import type { PlacedHole, PlacedHoles } from '../../holes/whole';
import type { HoleForm } from '../../holes/form';
import { formStamp } from '../../holes/lightForm';
import { punched, type PunchedLive } from '../../raytrace/shape/poked';
import type { RtMaterial, RtMesh, RtScene, RtTexture } from '../../raytrace/scene';
import { hashSeed } from '../../util/random';
import type { Ink3D, Mesh3D, Sheet3D, SheetPart } from './types';

/** Triangles for all holes of one sheet. A hole of 3 mm has some 1200 of them, and the light on them as many. */
const MOST = 160_000;
/** What one hole is made of, by the hole itself: a card with one hole more makes that one only. */
const holesMade = new WeakMap<object, Map<string, { key: string; of: unknown }>>();
const LIVE: PunchedLive = {
  most: MOST,
  detail: ({ poke: { d, t } }) => ({ cols: Math.round(Math.min(90, 22 + 12 * d)), rows: t === 'punch' ? 6 : Math.round(Math.min(9, 6 + 0.6 * d)) }),
  light: lightOn,
  kept: <T>(h: PlacedHole, what: string, key: string, make: () => T): T => {
    let all = holesMade.get(h.poke);
    if (!all) holesMade.set(h.poke, (all = new Map()));
    const had = all.get(what);
    if (had?.key === key) return had.of as T;
    const of = make();
    all.set(what, { key, of });
    return of;
  },
};
/** So far over the paper its light is laid, mm. */
const LIFT = 0.012;
const PARTS: readonly SheetPart[] = ['front', 'back', 'wall'];
const round = (v: number): number => Math.round(v * 1e4) / 1e4;

/** Texels a mm of the picture that says how the light falls on a hole, and how many on a side at most. */
const LIT = 14, LIT_SIDE = 96;
/** What lies so much lower than the paper over it, mm, gets this share of the light: the under side of a tongue. */
const UNDER_MM = 0.12, UNDER_SHARE = 0.5;
/** What is open of a hole, looking straight at it: as far in as the paper goes in every direction. */
function openOf(f: HoleForm): [number, number][] {
  const n = f.side.cols, near = new Float32Array(n).fill(Infinity);
  for (const { pos, cols } of [f.front, f.back, f.side]) for (let i = 0; i < pos.length / 3; i++) near[i % cols] = Math.min(near[i % cols], Math.hypot(pos[3 * i], pos[3 * i + 1]));
  return Array.from(near, (r, i) => { const a = Math.atan2(f.side.was[2 * i + 1], f.side.was[2 * i]); return [r * Math.cos(a), r * Math.sin(a)]; });
}
/** The light on a bent rim as Standard has it, where only it is drawn (holes/lightForm.ts): the lamps of this view are too soft to show a dent of half a mm. */
function lightOn(h: PlacedHole, form: HoleForm, roomMm: number): (x: number, y: number, z: number) => number {
  const [a, b, c, d] = h.m, big = Math.max(Math.hypot(a, b), Math.hypot(c, d)), far = form.reach * big, k = Math.min(LIT, LIT_SIDE / (2 * far)), n = Math.max(12, 2 * Math.ceil(far * k)), px = [a * k, b * k, c * k, d * k] as const;
  const s = formStamp(h.poke, form, openOf(form), roomMm, n, n, n / 2, n / 2, px), top = new Float32Array(n * n).fill(-1e9), way = h.poke.b === 1 ? -1 : 1;
  // (how high the paper is that one sees there: what is under it is in its shade)
  for (const q of [form.front, form.back, form.side]) for (let i = 0; i < q.pos.length; i += 3) {
    const x = Math.floor(n / 2 + px[0] * q.pos[i] + px[1] * q.pos[i + 1]), y = Math.floor(n / 2 + px[2] * q.pos[i] + px[3] * q.pos[i + 1]);
    if (x >= 0 && y >= 0 && x < n && y < n) top[y * n + x] = Math.max(top[y * n + x], way * q.pos[i + 2]);
  }
  return (x, y, z) => {
    const u = n / 2 + px[0] * x + px[1] * y - 0.5, v = n / 2 + px[2] * x + px[3] * y - 0.5, i = Math.floor(u), j = Math.floor(v);
    let sum = 0, of = 0;
    // (a texel that is open says nothing about paper)
    for (let q = 0; q < 2; q++) for (let p = 0; p < 2; p++) {
      const X = i + p, Y = j + q;
      if (X < 0 || Y < 0 || X >= n || Y >= n) { sum += 0.25; of += 0.25; continue; }
      const w = (p ? u - i : 1 - u + i) * (q ? v - j : 1 - v + j) * (1.001 - s.open[Y * n + X]);
      sum += w * s.lit[Y * n + X]; of += w;
    }
    const X = Math.round(u), Y = Math.round(v), low = X >= 0 && Y >= 0 && X < n && Y < n && top[Y * n + X] - (z < 1e3 ? way * z : 1e3) > UNDER_MM;
    return (of > 1e-4 ? sum / of : UNDER_SHARE) * (low ? UNDER_SHARE : 1);
  };
}

/** Graphite that a pencil left round a hole: a picture lying on the bent paper (world mm, y up). */
export interface Graphite { position: Float32Array; normal: Float32Array; uv: Float32Array; index: Uint32Array; picture: RtTexture }

/** How the light falls on the bent paper: laid over it, twice `half` times what is there. */
export interface RimLight { position: Float32Array; half: Float32Array; index: Uint32Array }
/** What lies on the bent rims beside the sheets themselves. The same object as long as they are the same. */
export interface RimsOn { light: RimLight; graphite: Graphite[]; /** The highest sheet it lies on (Sheet3D.id): what comes after that one lies over it. */ on: string; /** Whose paper it is: a layer, or 'card'. */ of: string }

interface Laid { key: string; meshes: Map<string, { mesh: Mesh3D; version: string }>; on: RimsOn }
/** What was laid by the last builds, by layer ('card': the card itself). */
export type LaidRims = Map<string, Laid>;

/** Which sheet a mesh is of, and which of its parts. */
interface Of { sheet: number; part: number }
type Tagged = RtMaterial & { of?: Of };

const filmy = (s: Sheet3D): boolean => s.kind === 'film' || s.kind === 'tape';
// (the card, and the films on it; what lies under its openings has no layer either)
const nameOf = (s: Sheet3D): string => s.layerId ?? (s.kind === 'card' || filmy(s) ? 'card' : s.id);

/** Farther than this from its middle a hole changes nothing, mm (poked.ts REACH). */
const farOf = (h: PlacedHole): number => (2 * h.poke.d + 3.2) * Math.max(Math.hypot(h.m[0], h.m[1]), Math.hypot(h.m[2], h.m[3]));

/** Does a mesh reach under one of these holes? By its box. */
function reaches(m: Mesh3D, holes: readonly PlacedHole[]): boolean {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0, p = m.position; i < p.length; i += 3) { if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i]; if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1]; }
  return holes.some((h) => { const r = farOf(h); return h.x + r > x0 && h.x - r < x1 && -h.y + r > y0 && -h.y - r < y1; });
}

type Six = [number, number, number, number, number, number];
/** From the picture's uv to two numbers that go evenly over the whole sheet: three of its points far from each other say how. */
function evenly(m: Mesh3D, of: Float32Array, by: number): Six {
  const back = m.groups.find((g) => g.part === 'back') ?? m.groups[0], U = m.uv;
  const at: number[] = [];
  for (let i = back.start; i < back.start + back.count; i++) at.push(m.index[i]);
  const first = at[0], far = (from: number): number => at.reduce((b, v) => (Math.hypot(U[2 * v] - U[2 * from], U[2 * v + 1] - U[2 * from + 1]) > Math.hypot(U[2 * b] - U[2 * from], U[2 * b + 1] - U[2 * from + 1]) ? v : b), from);
  const a = far(first), b = far(a), area = (v: number): number => (U[2 * b] - U[2 * a]) * (U[2 * v + 1] - U[2 * a + 1]) - (U[2 * v] - U[2 * a]) * (U[2 * b + 1] - U[2 * a + 1]);
  const c = at.reduce((q, v) => (Math.abs(area(v)) > Math.abs(area(q)) ? v : q), a), det = area(c);
  const line = (k: number): [number, number, number] => {
    const va = of[by * a + k], vb = of[by * b + k] - va, vc = of[by * c + k] - va, bu = U[2 * b] - U[2 * a], bv = U[2 * b + 1] - U[2 * a + 1], cu = U[2 * c] - U[2 * a], cv = U[2 * c + 1] - U[2 * a + 1];
    const p = (vb * cv - vc * bv) / det, q = (bu * vc - cu * vb) / det;
    return [p, q, va - p * U[2 * a] - q * U[2 * a + 1]];
  };
  return [...line(0), ...line(1)];
}

/** How far a spot of a sheet is from its edge, and which way it looks there (into `way`), as its own mesh says it: between the corners of the triangle it lies in. */
function asItWas(m: Mesh3D, way: Float32Array): (x: number, y: number) => number {
  const g = m.groups[0], P = m.position, CELL = 4, cells = new Map<number, number[]>(), name = (i: number, j: number): number => i * 100003 + j;
  for (let t = g.start; t < g.start + g.count; t += 3) {
    const a = 3 * m.index[t], b = 3 * m.index[t + 1], c = 3 * m.index[t + 2];
    for (let j = Math.floor(Math.min(P[a + 1], P[b + 1], P[c + 1]) / CELL); j <= Math.max(P[a + 1], P[b + 1], P[c + 1]) / CELL; j++) for (let i = Math.floor(Math.min(P[a], P[b], P[c]) / CELL); i <= Math.max(P[a], P[b], P[c]) / CELL; i++) {
      const q = cells.get(name(i, j));
      if (q) q.push(t);
      else cells.set(name(i, j), [t]);
    }
  }
  let last = -1;
  const inside = (t: number, x: number, y: number): number => {
    const a = m.index[t], b = m.index[t + 1], c = m.index[t + 2], ax = P[3 * a], ay = P[3 * a + 1], bx = P[3 * b] - ax, by = P[3 * b + 1] - ay, cx = P[3 * c] - ax, cy = P[3 * c + 1] - ay, det = bx * cy - cx * by;
    if (Math.abs(det) < 1e-12) return NaN;
    const v = ((x - ax) * cy - cx * (y - ay)) / det, w = (bx * (y - ay) - (x - ax) * by) / det;
    if (v < -1e-4 || w < -1e-4 || v + w > 1.0001) return NaN;
    const u = 1 - v - w, N = m.normal;
    for (let e = 0; e < 3; e++) way[e] = u * N[3 * a + e] + v * N[3 * b + e] + w * N[3 * c + e];
    return u * m.edgeMm[a] + v * m.edgeMm[b] + w * m.edgeMm[c];
  };
  return (x, y) => {
    let v = last < 0 ? NaN : inside(last, x, y);
    if (v === v) return v;
    for (const t of cells.get(name(Math.floor(x / CELL), Math.floor(y / CELL))) ?? []) if ((v = inside(t, x, y)) === v) return (last = t), v;
    way[0] = way[1] = 0; way[2] = 1;
    return 0;
  };
}

/** A sheet's mesh as the photo's code takes it: y down, and a mesh for each part. */
function given(s: Sheet3D, sheet: number, materials: Tagged[]): RtMesh[] {
  const { mesh: m, material } = s, flip = (a: Float32Array): Float32Array => { const o = a.slice(); for (let i = 1; i < o.length; i += 3) o[i] = -o[i]; return o; };
  const positions = flip(m.position), normals = flip(m.normal);
  return m.groups.filter((g) => g.count).map((g): RtMesh => ({
    positions, normals, uvs: m.uv, indices: m.index.slice(g.start, g.start + g.count), layerId: nameOf(s), ...(g.part === 'wall' ? { part: 'side' as const } : {}),
    material: materials.push({ color: [1, 1, 1], transmit: 0, thicknessMm: material.thicknessMm, roughness: 1, f0: 0, ...(filmy(s) ? { film: {} } : {}), of: { sheet, part: PARTS.indexOf(g.part) } } as unknown as Tagged) - 1,
  }));
}

/** The parts put together again as one mesh of this view. */
function taken(s: Sheet3D, parts: readonly { m: RtMesh; part: number }[], inked: boolean): Mesh3D {
  const { mesh: o } = s, pos: number[] = [], nor: number[] = [], uv: number[] = [], mm: number[] = [], edge: number[] = [], fire: number[] = [], ink: number[] = [], index: number[] = [], groups: Mesh3D['groups'] = [], cast: number[] = [], castGroups: Mesh3D['groups'] = [];
  // (what is no rim of a hole goes into both)
  const put = (to: number[] | null, a: number, b: number, c: number): void => { if (to) to.push(a, b, c); else { index.push(a, b, c); cast.push(a, b, c); } };
  const toMm = evenly(o, o.paperMm, 2), toXY = evenly(o, o.position, 3), up = new Float32Array(3), toEdge = asItWas(o, up), true3: number[] = [], old = new Map<number, number>();
  const on = (k: Six, u: number, v: number): [number, number] => [k[0] * u + k[1] * v + k[2], k[3] * u + k[4] * v + k[5]];
  for (const [k, part] of PARTS.entries()) {
    const start = index.length, castFrom = cast.length;
    for (const { m, part: of } of parts) {
      if (of !== k) continue;
      const P = m.positions, N = m.normals, U = m.uvs!, known = m.was?.length ?? o.position.length / 3, seen = new Map<number, number>();
      let along: Float32Array | null = null;
      if (m.round) { along = new Float32Array(m.round + 1); for (let i = 0; i < m.round; i++) { const a = 3 * i, b = 3 * ((i + 1) % m.round); along[i + 1] = along[i] + Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1]); } }
      const vert = (i: number): number => {
        const own = i < known ? (m.was ? m.was[i] : i) : -1, had = own >= 0 ? old.get(own) : seen.get(i);
        if (had !== undefined) return had;
        const at = pos.length / 3, u = U[2 * i], v = U[2 * i + 1];
        if (own >= 0) old.set(own, at);
        else seen.set(i, at);
        pos.push(P[3 * i], -P[3 * i + 1], P[3 * i + 2]); uv.push(u, v);
        const rest = on(toXY, u, v), edgeMm = own >= 0 ? o.edgeMm[own] : toEdge(rest[0], rest[1]), side = k === 1 ? -1 : 1;
        true3.push(N[3 * i], -N[3 * i + 1], N[3 * i + 2]);
        // (how the light falls on bent paper is laid over it, so to the lamps it is flat as it was)
        if (m.lit && own < 0) nor.push(side * up[0], side * up[1], side * up[2]);
        else nor.push(N[3 * i], -N[3 * i + 1], N[3 * i + 2]);
        if (own >= 0) mm.push(o.paperMm[2 * own], o.paperMm[2 * own + 1]), edge.push(o.edgeMm[own]);
        else if (along) mm.push(along[i % m.round!], (s.material.thicknessMm * Math.floor(i / m.round!)) / Math.max(1, P.length / 3 / m.round! - 1)), edge.push(0);
        else mm.push(...on(toMm, u, v)), edge.push(k === 2 ? 0 : edgeMm);
        if (o.nearFire) fire.push(own >= 0 ? o.nearFire[own] : 0);
        if (inked) ink.push(...(own >= 0 ? (o.inkXY ? [o.inkXY[2 * own], o.inkXY[2 * own + 1]] : [o.position[3 * own], o.position[3 * own + 1]]) : rest));
        return at;
      };
      // (this view asks which way round a triangle is: the way its points look. A bent rim is one net, all of it the same way round: asked of each triangle
      //  for itself, those of a tongue that is bent over sharply would turn by turns, and every second one be missing)
      const looks = (a: number, b: number, c: number): number => {
        const ux = pos[3 * b] - pos[3 * a], uy = pos[3 * b + 1] - pos[3 * a + 1], uz = pos[3 * b + 2] - pos[3 * a + 2], wx = pos[3 * c] - pos[3 * a], wy = pos[3 * c + 1] - pos[3 * a + 1], wz = pos[3 * c + 2] - pos[3 * a + 2];
        const n = (e: number): number => true3[3 * a + e] + true3[3 * b + e] + true3[3 * c + e];
        return (uy * wz - uz * wy) * n(0) + (uz * wx - ux * wz) * n(1) + (ux * wy - uy * wx) * n(2);
      };
      let net = 0;
      if (m.was && !m.was.length) for (let i = 0; i < m.indices.length; i += 3) net += looks(vert(m.indices[i]), vert(m.indices[i + 1]), vert(m.indices[i + 2]));
      for (const [I, to] of m.few ? [[m.indices, index], [m.few, cast]] as const : [[m.indices, null]] as const) for (let i = 0; i < I.length; i += 3) {
        const a = vert(I[i]), b = vert(I[i + 1]), c = vert(I[i + 2]);
        if ((net || looks(a, b, c)) >= 0) put(to, a, b, c);
        else put(to, a, c, b);
      }
    }
    groups.push({ part, start, count: index.length - start });
    castGroups.push({ part, start: castFrom, count: cast.length - castFrom });
  }
  return {
    position: Float32Array.from(pos), normal: Float32Array.from(nor), uv: Float32Array.from(uv), paperMm: Float32Array.from(mm), edgeMm: Float32Array.from(edge),
    ...(o.nearFire ? { nearFire: Float32Array.from(fire) } : {}), ...(inked ? { inkXY: Float32Array.from(ink) } : {}), index: Uint32Array.from(index), groups, ...(cast.length < index.length ? { cast: { index: Uint32Array.from(cast), groups: castGroups } } : {}),
  };
}

/** Lays the holes into these sheets: each that is changed gets another mesh and another name for it. Returns what is laid over them. */
/** The light of all bent paper in these, as one mesh. */
function lightOf(all: readonly RtMesh[]): RimLight {
  const points = all.reduce((n, m) => n + m.positions.length / 3, 0), position = new Float32Array(3 * points), half = new Float32Array(3 * points), index = new Uint32Array(all.reduce((n, m) => n + m.indices.length, 0));
  let at = 0, to = 0;
  for (const m of all) {
    const P = m.positions, N = m.normals;
    for (let i = 0; i < P.length; i += 3) {
      // (a hair over the paper, and over what is painted on it)
      position[3 * at + i] = P[i] + LIFT * N[i]; position[3 * at + i + 1] = -P[i + 1] - LIFT * N[i + 1]; position[3 * at + i + 2] = P[i + 2] + LIFT * N[i + 2];
      half[3 * at + i] = half[3 * at + i + 1] = half[3 * at + i + 2] = 0.5 * Math.min(1.6, m.lit![i / 3]);
    }
    for (const v of m.indices) index[to++] = at + v;
    at += P.length / 3;
  }
  return { position, half, index };
}

export function* bentRims(sheets: readonly Sheet3D[], inks: readonly Ink3D[], holes: PlacedHoles, kept: LaidRims): Generator<void, RimsOn[]> {
  const out: RimsOn[] = [], used = new Set<string>();
  for (const [id, list] of holes) {
    if (!list.length || list[0].tape) continue;
    const own = sheets.filter((s) => nameOf(s) === id && s.mesh.index.length);
    if (!own.some((s) => !filmy(s))) continue;
    const near = sheets.filter((s) => (nameOf(s) === id || (filmy(s) && !holes.has(nameOf(s)))) && s.mesh.index.length && reaches(s.mesh, list)), inked = new Set(inks.map((q) => q.sheet));
    const key = [...near.map((s) => `${s.id} ${s.meshVersion} ${inked.has(s.id) ? 1 : 0}`), ...list.map((h) => [h.poke.t, h.poke.d, h.poke.s, h.poke.n, h.poke.o ?? 0, h.poke.b ?? 0, round(h.x), round(h.y), ...h.m.map(round), round(h.grain.angle), h.grain.strength].join(' '))].join('|');
    used.add(id);
    let laid = kept.get(id);
    if (laid?.key !== key) {
      const materials: Tagged[] = [], rt = { meshes: near.flatMap((s, i) => given(s, i, materials)), materials, textures: [] } as unknown as RtScene;
      const r = yield* punched(rt, new Map([[id, list]]), LIVE), of = new Map<number, { m: RtMesh; part: number }[]>();
      const graphite: Graphite[] = [], light: RtMesh[] = [], by = `~h${hashSeed(key)}`;
      for (const m of r.meshes) {
        const mat = r.materials[m.material] as Tagged;
        if (!mat.of) {
          if (mat.texture !== undefined) graphite.push({ position: m.positions.map((v, i) => (i % 3 === 1 ? -v : v)), normal: m.normals.map((v, i) => (i % 3 === 1 ? -v : v)), uv: m.uvs!, index: m.indices.slice().reverse(), picture: r.textures[mat.texture] });
          continue;
        }
        // (where the light is as on the flat sheet, or falls on what lies on the table, nothing is laid over it)
        if (m.lit) light.push({ ...m, indices: m.indices.filter((_, i) => { const t = i - (i % 3); return [0, 1, 2].some((k) => Math.abs(m.lit![m.indices[t + k]] - 1) > 0.01); }) });
        const q = of.get(mat.of.sheet) ?? [];
        of.set(mat.of.sheet, q);
        q.push({ m, part: m.part === 'side' ? 2 : mat.of.part });
      }
      const meshes: Laid['meshes'] = new Map();
      for (const [i, s] of near.entries()) {
        yield;
        meshes.set(s.id, { mesh: taken(s, of.get(i) ?? [], inked.has(s.id)), version: s.meshVersion + by });
      }
      kept.set(id, (laid = { key, meshes, on: { light: lightOf(light), graphite, on: near[near.length - 1].id, of: id } }));
    }
    for (const s of near) {
      const q = laid.meshes.get(s.id)!;
      s.mesh = q.mesh;
      s.meshVersion = q.version;
    }
    out.push(laid.on);
  }
  for (const k of [...kept.keys()]) if (!used.has(k)) kept.delete(k);
  return out;
}
