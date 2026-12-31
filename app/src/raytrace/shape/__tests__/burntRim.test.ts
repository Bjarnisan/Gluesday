/** Fire leaves no white: in a photo the paper at a burnt hole is char at its very rim, its face and its cut side, also where a fold drew the paper along. */
import { describe, expect, it } from 'vitest';
import { emptyGrid, encodeBurn, mirrorBurn } from '../../../model/burn';
import { createProject, createShapeLayer } from '../../../model/factory';
import { OPENING_VERSION, PAGE_IDS, pageProject, type FoldKind, type PageId } from '../../../model/pages';
import type { Project } from '../../../model/types';
import type { Mesh3D, Scene3D, Sheet3D } from '../../../three/scene3d';
import { SceneBuilder } from '../../../three/scene3d';
import { charredBy, firedBy } from '../../../three/scene3d/build';
import type { Book } from '../../../ui/pages/card3d/book';
import { bookFrom } from '../../../ui/pages/card3d/folded';
import { FILM_CELLS, type RtFilm } from '../../films';
import { fromScene3D } from '../../fromScene3d';
import type { RtMesh } from '../../scene';
import { LIFE } from '../life';
import { CHAR, byFire, charredFilm, colourOn, edgeMarks, FACE_MM, leftAt, offWhite, overSide, RIM_SHARE, singed, thinBurnt, thinned, toEdges, unmarked, WALL_MM } from '../charred';
import { fireOn, marksOn, panel, type Pages } from '../standing';

/** A card of 60 x 70 mm, burnt through at `at` (mm), about 4 mm round, with a wavy edge; the burn has no marks at all: the worst case. */
const W = 60, H = 70, R = 4, PX = 10;
function project(id: string, at: readonly [number, number], fold: FoldKind | null, heart = false): Project {
  const made = createProject({ styleId: 'cutglue' }), k = made.canvas.dpi / 25.4, w = Math.round(W * k), h = Math.round(H * k), cell = Math.max(1, Math.round(0.4 * k));
  made.id = id;
  made.canvas = { ...made.canvas, widthPx: w, heightPx: h };
  if (heart) made.background = { ...made.background, shape: { v: 1, kind: 'heart' } };
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell), g = emptyGrid(0, 0, cell, gw, gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const x = ((i + 0.5) * cell) / k - at[0], y = ((j + 0.5) * cell) / k - at[1]; g.gone[j * gw + i] = Math.hypot(x, y) < R * (1 + 0.15 * Math.sin(7 * Math.atan2(y, x))) ? 255 : 0; }
  const burn = encodeBurn(g), face = { color: made.background.color, imageAssetId: null };
  return { ...made, burn, ...(fold ? { opening: { v: OPENING_VERSION, fold, open: 'front', parked: { 'inside-left': { face, layers: [], burn: mirrorBurn(burn, fold === 'side' ? w : h, fold === 'side' ? 'x' : 'y') } } } } : {}) } as Project;
}
function folded(p: Project, fold: FoldKind): { book: Book; of: Record<PageId, Project> } {
  const of = Object.fromEntries(PAGE_IDS.map((q) => [q, pageProject(p, q)])) as Record<PageId, Project>;
  const scenes = Object.fromEntries(PAGE_IDS.map((q) => [q, { sheets: [], solids: [] }])) as unknown as Pages<Scene3D>;
  return { book: { ...bookFrom(of, fold, scenes, null), fine: true }, of };
}
const clear = (): RtFilm => ({ tex: { width: W * PX, height: H * PX, data: new Uint8Array(4 * W * PX * H * PX) }, crop: [0, 0, 1, 1], cells: new Uint8Array(FILM_CELLS ** 2) });
const film = (fire: ((x: number, y: number) => number) | undefined): Sheet3D => ({ id: 'card#peels', kind: 'film', layerId: null, material: { decal: { rect: [0, 0, W, H] }, charred: fire } }) as unknown as Sheet3D;
/** What a film's colour byte `v` and cover `a` (0..255) make of white paper, sRGB 0..1: mixed in light, as the tracer does it. */
const onWhite = (v: number, a: number): number => { const x = v / 255, l = (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4) + 1 - a / 255; return l <= 0.0031308 ? 12.92 * l : 1.055 * Math.min(1, l) ** (1 / 2.4) - 0.055; };
/** How light white paper is under the film at a spot of its uv, sRGB 0..1. */
const seen = (f: RtFilm, u: number, v: number): number => {
  const i = Math.floor(((u - f.crop[0]) / f.crop[2]) * f.tex.width), j = Math.floor(((v - f.crop[1]) / f.crop[3]) * f.tex.height);
  if (i < 0 || j < 0 || i >= f.tex.width || j >= f.tex.height) return 1;
  const o = 4 * (j * f.tex.width + i), d = f.tex.data;
  return onWhite(Math.max(d[o], d[o + 1], d[o + 2]), d[o + 3]);
};
/** How much more red than blue white paper is under the film there, sRGB 0..1 (mixed in light, as the tracer does). */
const warm = (f: RtFilm, u: number, v: number): number => {
  const i = Math.floor(((u - f.crop[0]) / f.crop[2]) * f.tex.width), j = Math.floor(((v - f.crop[1]) / f.crop[3]) * f.tex.height), o = 4 * (j * f.tex.width + i);
  return onWhite(f.tex.data[o], f.tex.data[o + 3]) - onWhite(f.tex.data[o + 2], f.tex.data[o + 3]);
};
const walls = (m: Mesh3D): RtMesh => ({ positions: m.position.map((v, i) => (i % 3 === 1 ? -v : v)), normals: m.normal, indices: m.index.subarray(m.groups[2].start, m.groups[2].start + m.groups[2].count), material: 0 });
/** Every spot of the face of `m` near one of the `holes` (rim points, y up): how far from it, and where in the film's picture. */
function* spots(m: Mesh3D, holes: readonly [number, number][], within: number): Generator<[number, number, number]> {
  const P = m.position, U = m.uv!, cell = new Map<number, [number, number][]>(), key = (x: number, y: number): number => Math.floor(y) * 100003 + Math.floor(x);
  for (const p of holes) { const k = key(...p), had = cell.get(k); if (had) had.push(p); else cell.set(k, [p]); }
  for (let t = 0; t < m.groups[0].count; t += 3) {
    const [a, b, c] = [m.index[t], m.index[t + 1], m.index[t + 2]];
    for (let i = 0; i <= 6; i++) for (let j = 0; i + j <= 6; j++) {
      const s = i / 6, r = j / 6, q = 1 - s - r, on = (A: Float32Array, n: number, k: number): number => q * A[n * a + k] + s * A[n * b + k] + r * A[n * c + k], x = on(P, 3, 0), y = on(P, 3, 1);
      let far = Infinity;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const p of cell.get(key(x + dx, y + dy)) ?? []) far = Math.min(far, (p[0] - x) ** 2 + (p[1] - y) ** 2);
      far = Math.sqrt(far);
      if (far <= within) yield [far, on(U, 2, 0), on(U, 2, 1)];
    }
  }
}
/** The rim of the hole on a panel: points on its cut sides that belong to it, close together. */
function rimOf(m: Mesh3D, at: readonly [number, number], reach: number): [number, number][] {
  const out: [number, number][] = [], { index: I, position: P } = m;
  for (let i = m.groups[2].start; i < m.groups[2].start + m.groups[2].count; i += 3) {
    const [a, , c] = [I[i], I[i + 1], I[i + 2]];
    if (Math.hypot(P[3 * a] - at[0], P[3 * a + 1] + at[1]) > reach) continue;
    for (let k = 0; k <= 8; k++) out.push([P[3 * a] + ((P[3 * c] - P[3 * a]) * k) / 8, P[3 * a + 1] + ((P[3 * c + 1] - P[3 * a + 1]) * k) / 8]);
  }
  return out;
}
/** sRGB: lighter than this is not char. */
const CHARRED = 0.2;

describe('the rim of a hole burnt through a card, in a photo', () => {
  for (const fold of ['side', 'top'] as const) for (const heart of [false, true]) it(`${fold} fold, ${heart ? 'a heart' : 'a plain card'}: no white on the face or the cut side, whatever way the crease ran`, () => {
    const at: [number, number] = heart ? [22, 26] : fold === 'side' ? [8, 30] : [26, 8];
    for (let id = 0; id < 10; id++) {
      const { book: b, of } = folded(project(`rim-${id}`, at, fold, heart), fold), front = panel(b, 'front', 3), fire = charredBy(of.front, W, H).charred!, rim = rimOf(front, at, R + 5);
      expect(rim.length, `${id}`).toBeGreaterThan(200);
      for (const page of ['front', 'inside-left'] as const) {
        const own = charredBy(of[page], W, H).charred!, face = page === 'front' ? front : panel(b, page, 3), marks = marksOn(b, page, film(own), face), pic = charredFilm(clear(), [0, 0, W, H], own);
        const there: [number, number][] = page === 'front' ? rim : rim.map(([x, y]) => (fold === 'side' ? [W - x, y] : [x, -H - y]));
        let asked = 0, white = 0;
        for (const [, u, v] of spots(marks.mesh, there, 0.3)) { asked++; if (seen(pic, u, v) > CHARRED) white++; }
        expect(asked, `${id} ${page}`).toBeGreaterThan(300);
        expect(white, `${id} ${page}: spots lighter than char within 0.3 mm of the hole`).toBe(0);
      }
      // the cut side: all round the hole, and nowhere else
      const [plain, burnt] = byFire(walls(front), fireOn(b, 'front', fire), WALL_MM), far = (m: RtMesh, t: number): number => { const X = m.positions[3 * m.indices[t]], Y = m.positions[3 * m.indices[t] + 1]; let least = Infinity; for (const [x, y] of rim) least = Math.min(least, (x - X) ** 2 + (y + Y) ** 2); return Math.sqrt(least); };
      for (let t = 0; t < plain.indices.length; t += 3) expect(far(plain, t), `${id}: a pale cut side at the hole`).toBeGreaterThan(0.2);
      let round = 0;
      for (let t = 0; t < burnt.indices.length; t += 3) for (let c = 0; c < 3; c++) { const [i, j] = [burnt.indices[t + c], burnt.indices[t + ((c + 1) % 3)]], P = burnt.positions; if (Math.abs(P[3 * i + 2] - P[3 * j + 2]) < 0.02) round += Math.hypot(P[3 * i] - P[3 * j], P[3 * i + 1] - P[3 * j + 1]) / 2; }
      expect(round, `${id}: mm of charred side round the hole`).toBeGreaterThan(2 * Math.PI * R * 0.95);
      for (let t = 0; t < burnt.indices.length; t += 30) expect(far(burnt, t), `${id}: char where no fire was`).toBeLessThan(1.5);
    }
  }, 120_000);

  it('gets thin at the rim on both sides, meets its other half there, leaves no slit, and is a whole sheet everywhere else', () => {
    for (const fold of ['side', 'top'] as const) {
      const at: [number, number] = fold === 'side' ? [8, 30] : [26, 8], { book: b, of } = folded(project('thin', at, fold), fold), t = b.t;
      const sheet = (page: PageId): { flat: Mesh3D; now: Mesh3D; fire: (x: number, y: number) => number } => { const fire = fireOn(b, page, charredBy(of[page], W, H).charred!), flat = panel(b, page, 3); return { flat, now: thinned(flat, fire, t), fire }; };
      const { flat, now, fire } = sheet('front'), other = sheet('inside-left'), P = now.position, wall = now.groups[2];
      let rim = 0, whole = 0;
      for (let k = wall.start; k < wall.start + wall.count; k += 6) {
        const q = Math.min(now.index[k], now.index[k + 1], now.index[k + 2]), high = P[3 * q + 2] - P[3 * (q + 1) + 2], d = fire(P[3 * q], P[3 * q + 1]);
        expect(high).toBeCloseTo(t * leftAt(d), 4);
        if (d < 0.2) { rim++; expect(high / t).toBeLessThan(RIM_SHARE + 0.1); }
        if (d > 1) { whole++; expect(high / t).toBeCloseTo(1, 3); }
      }
      expect(rim).toBeGreaterThan(80);
      expect(whole).toBeGreaterThan(20);
      // no slit between the face and the cut side: near the hole every open side of the face is a side of the wall
      const name = (v: number): string => `${Math.round(P[3 * v] * 2000)},${Math.round(P[3 * v + 1] * 2000)},${Math.round(P[3 * v + 2] * 2000)}`, open = new Map<string, number>(), tops = new Set<string>(), both = (i: number, j: number): string => [name(i), name(j)].sort().join(' ');
      for (let k = 0; k < now.groups[0].count; k += 3) for (let c = 0; c < 3; c++) { const i = now.index[k + c], j = now.index[k + ((c + 1) % 3)], e = both(i, j); if (Math.max(fire(P[3 * i], P[3 * i + 1]), fire(P[3 * j], P[3 * j + 1])) < 1.5) open.set(e, (open.get(e) ?? 0) + 1); }
      for (let k = wall.start; k < wall.start + wall.count; k += 6) { const q = Math.min(now.index[k], now.index[k + 1], now.index[k + 2]); tops.add(both(q, q + 3)); }
      const gaps = [...open].filter(([e, times]) => times === 1 && !tops.has(e));
      expect(gaps.map(([e]) => e)).toEqual([]);
      // the other page's face comes to meet it: both went in by the same
      const low = (m: Mesh3D, was: Mesh3D): number => { let z = Infinity; for (let i = 2; i < m.position.length; i += 3) z = Math.min(z, m.position[i]); let w = Infinity; for (let i = 2; i < was.position.length; i += 3) w = Math.min(w, was.position[i]); return w - z; };
      expect(low(other.now, other.flat)).toBeCloseTo((t * (1 - RIM_SHARE)) / 2, 2);
      // the marks lie on it everywhere
      const own = charredBy(of.front, W, H).charred!, card = { id: 'card', kind: 'card', mesh: flat, material: { charred: fire, thicknessMm: t } } as unknown as Sheet3D;
      const [paper, { mesh: marks }] = thinBurnt({ sheets: [card, marksOn(b, 'front', film(own), flat)] } as unknown as Scene3D).sheets;
      expect(paper.mesh.position).toEqual(P);
      expect(marks.index.length).toBe(marks.groups[0].count);
      expect(marks.groups[0].count).toBe(now.groups[0].count);
      for (let k = 0; k < marks.groups[0].count; k++) for (let c = 0; c < 3; c++) if (Math.abs(marks.position[3 * marks.index[k] + c] - P[3 * now.index[k] + c] - (c === 2 ? 0.02 : 0)) > 1e-4) throw new Error(`the marks leave the paper at ${k}`);
    }
  });

  it('the paper itself is char at the rim, on both faces, under its marks: they lie a hair above it', async () => {
    const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
    if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
    const { engine } = await import('../../../engine/Engine');
    const p = project('under', [20, 30], null), sc = new SceneBuilder().build(engine.renderInput(p)), fire = charredBy(p, W, H).charred!;
    const rt = (quality: 'live' | 'photo') => fromScene3D(sc, { quality, ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: W, height: H }, seed: 1 });
    /** Triangles of the card's faces within 0.2 mm of the fire: how many, and how many of them are pale. */
    const near = (of: ReturnType<typeof rt>): [number, number] => {
      let all = 0, pale = 0;
      for (const q of of.meshes) if (q.layerId === 'card' && !of.materials[q.material].film) for (let t = 0; t < q.indices.length; t += 3) {
        const at = (c: number): number => [0, 1, 2].reduce((s, k) => s + q.positions[3 * q.indices[t + k] + c] / 3, 0);
        if (Math.abs(q.normals[3 * q.indices[t] + 2]) < 0.5 || fire(at(0), -at(1)) > 0.2) continue;
        all++;
        if (Math.max(...of.materials[q.material].color) > Math.max(...CHAR)) pale++;
      }
      return [all, pale];
    };
    const [all, pale] = near(rt('photo'));
    expect(all).toBeGreaterThan(200);
    expect(pale).toBe(0);
    // (the live view is as it was)
    expect(rt('live').materials.some((m) => m.color[0] === CHAR[0])).toBe(false);
  });

  it('a flat card is thinned once, by the photo: a share of the sheet is left at the rim, never a face through the other', async () => {
    const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
    if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
    const { engine } = await import('../../../engine/Engine');
    const p = project('once', [20, 30], null), fire = charredBy(p, W, H).charred!;
    const card = thinBurnt(new SceneBuilder().build(engine.renderInput(p), { photo: LIFE })).sheets.find((q) => q.kind === 'card')!, { position: P, index: I, groups } = card.mesh;
    const wall = groups.find((q) => q.part === 'wall')!, tall: number[] = [];
    for (let k = wall.start; k < wall.start + wall.count; k += 6) {
      const q = Math.min(I[k], I[k + 1], I[k + 2]);
      if (Math.abs(fire(P[3 * q], P[3 * q + 1])) < 0.2) tall.push((P[3 * q + 2] - P[3 * q + 5]) / card.material.thicknessMm);
    }
    expect(tall.length).toBeGreaterThan(20);
    expect(Math.min(...tall)).toBeGreaterThan(0.5 * RIM_SHARE);
    expect(Math.max(...tall)).toBeLessThan(2 * RIM_SHARE);
  });

  it('an edge that was burnt is as black and as thin as the rim of a hole, on a card, a heart and a piece', async () => {
    const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
    if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
    const { engine } = await import('../../../engine/Engine');
    engine.builder.setWorkers(false);
    const flat = project('edge', [30, 30], null), burnt: Project = { ...flat, burn: undefined, background: { ...flat.background, edge: 'burned' } }, l = createShapeLayer(flat, 'star', '#c03028');
    const star: Project = { ...flat, burn: undefined, layers: [{ ...l, id: 'star', seed: 5, transform: { ...l.transform, scale: 3.2, x: flat.canvas.widthPx / 2, y: flat.canvas.heightPx / 2 }, look: { ...l.look, cut: { ...l.look.cut, tool: 'burned', seed: 5, skill: 0.75 } } }] };
    for (const [p, kind] of [[burnt, 'card'], [{ ...burnt, id: 'edge-heart', background: { ...burnt.background, shape: { v: 1, kind: 'heart' } } }, 'card'], [star, 'paper']] as [Project, string][]) {
      for (const q of p.layers) await engine.builder.ensure(p, q);
      const sc = new SceneBuilder().build(engine.renderInput(p), { photo: LIFE }), was = sc.sheets.find((s) => s.kind === kind)!, now = thinBurnt(sc).sheets.find((s) => s.kind === kind)!, fire = now.material.burntEdge!, t = was.material.thicknessMm;
      const { position: P, index: I, groups } = now.mesh, wall = groups.find((q) => q.part === 'wall')!;
      for (let k = wall.start; k < wall.start + wall.count; k += 6) { const q = Math.min(I[k], I[k + 1], I[k + 2]); expect(Math.abs(fire(P[3 * q], P[3 * q + 1])), `${p.id} ${kind}`).toBeLessThan(WALL_MM); expect((P[3 * q + 2] - P[3 * q + 5]) / t).toBeLessThan(0.4); }
      const face = groups[0], down: RtMesh = { positions: P.map((v, i) => (i % 3 === 1 ? -v : v)), normals: now.mesh.normal, indices: I.subarray(face.start, face.start + face.count), material: 0 }, { mesh, film: f } = edgeMarks(down, fire, () => [1, 1, 1])!;
      let black = 0, deep = 0, brown = 0, between = 0;
      for (let i = 0; i < down.positions.length / 3; i++) {
        const d = fire(P[3 * i], P[3 * i + 1]), light = seen(f, mesh.uvs![2 * i], mesh.uvs![2 * i + 1]);
        if (d > 0.02 && d < 0.35) { black++; expect(light, `${p.id} ${kind} ${d}`).toBeLessThan(CHARRED); }
        if (d > 7) { deep++; expect(light).toBeCloseTo(1, 9); }
        // (brown between the two, not grey: much more red than blue in it)
        if (d > 1.8 && d < 2.6) { between++; if (warm(f, mesh.uvs![2 * i], mesh.uvs![2 * i + 1]) > 0.15) brown++; }
      }
      expect(black).toBeGreaterThan(100);
      expect(brown / between).toBeGreaterThan(0.8);
      expect(deep).toBeGreaterThan(kind === 'card' ? 100 : 0);
      if (kind === 'card') expect(thinBurnt(new SceneBuilder().build(engine.renderInput({ ...p, background: { ...p.background, edge: 'clean' } }), { photo: LIFE })).sheets[0].material.charred).toBeUndefined();
    }
  }, 120_000);

  it('the colour under a burnt edge is that of the picture at that spot', () => {
    // a picture of two colours, upper half red and lower half blue, laid turned and larger than the sheet
    const data = new Uint8Array(4 * 8 * 8);
    for (let k = 0; k < 64; k++) data.set(k < 32 ? [200, 0, 0, 255] : [0, 0, 200, 255], 4 * k);
    const P = [10, 10, 0, 50, 10, 0, 50, 70, 0, 10, 70, 0], face: RtMesh = { positions: Float32Array.from(P), normals: new Float32Array(12), uvs: Float32Array.from([0, 1, 0, 0, 1, 0, 1, 1]), indices: Uint32Array.from([0, 1, 2, 0, 2, 3]), material: 0 }, at = colourOn(face, { width: 8, height: 8, data }, [0.2, 0.2, 0.2]);
    expect(at(15, 40)).toEqual([0, 0, 200 / 255]);
    expect(at(45, 40)).toEqual([200 / 255, 0, 0]);
    expect(colourOn(face, null, [1, 1, 1])(15, 40).map((v) => Math.round(v * 100))).toEqual([100, 100, 100]);
  });

  it('a folded card with a burnt edge: every edge of every page but the fold', () => {
    for (const fold of ['side', 'top'] as const) {
      const p = project('burnt-fold', [30, 30], fold), { of } = folded({ ...p, burn: undefined, background: { ...p.background, edge: 'burned' }, opening: { ...p.opening!, parked: {} } } as Project, fold);
      for (const page of PAGE_IDS) {
        const fire = firedBy(of[page], W, H).burntEdge!, sides = [fire(0.1, -H / 2), fire(W - 0.1, -H / 2), fire(W / 2, -0.1), fire(W / 2, 0.1 - H)].map((d) => d < 0.3);
        const at = fold === 'side' ? (page === 'inside-left' || page === 'back' ? 1 : 0) : page === 'inside-left' ? 3 : 2;
        expect(sides, `${fold} ${page}`).toEqual([0, 1, 2, 3].map((k) => k !== at));
        // (right to the corner at the fold)
        const [x, y] = at === 0 ? [0.05, -0.1] : at === 1 ? [W - 0.05, -0.1] : at === 2 ? [0.1, -0.05] : [0.1, 0.05 - H];
        expect(fire(x, y)).toBeLessThan(0.3);
      }
    }
  });

  it('a hole burnt in from the edge of a folded card leaves no strip standing where the edge was', () => {
    // (from just over the edge to well past it: the lattice the hole is traced on falls another way each time)
    for (const fold of ['side', 'top'] as const) for (const over of [0.4, 0.7, 1, 1.4, 1.9, 2.5, 3.2]) {
      const at: [number, number] = fold === 'side' ? [W + over - R, 30] : [26, H + over - R], { book: b } = folded(project('strip', at, fold), fold);
      for (const page of ['front', 'inside-left'] as const) {
        const { position: P, index: I, groups: [face] } = panel(b, page, 3), x = page === 'inside-left' && fold === 'side' ? W - at[0] : at[0], y = page === 'inside-left' && fold === 'top' ? at[1] - H : -at[1];
        // (a line across the gap, from the middle of the hole out over the edge)
        const out: [number, number] = fold === 'side' ? [Math.sign(x - W / 2), 0] : [0, Math.sign(y + H / 2)];
        for (let s = 0; s < R + 1; s += 0.02) {
          const X = x + s * out[0], Y = y + s * out[1];
          for (let t = face.start; t < face.start + face.count; t += 3) {
            const [a, c, e] = [3 * I[t], 3 * I[t + 1], 3 * I[t + 2]], side = (p: number, q: number): number => (P[q] - P[p]) * (Y - P[p + 1]) - (P[q + 1] - P[p + 1]) * (X - P[p]), u = side(a, c), v = side(c, e), w = side(e, a);
            if ((u > 0 && v > 0 && w > 0) || (u < 0 && v < 0 && w < 0)) throw new Error(`${fold} fold, ${page}, ${over} mm over the edge: paper ${s.toFixed(2)} mm from the middle of the hole`);
          }
        }
      }
    }
  });

  it('no triangle of the face that touches the rim keeps its paper colour, though the outline follows the fire map only roughly', async () => {
    const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
    if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
    const { engine } = await import('../../../engine/Engine');
    let touch = 0, pale = 0;
    for (const [x, y] of [[20, 30], [30.3, 25.7], [24.1, 40.2]] as const) {
      const p = project(`rim-${x}`, [x, y], null), fire = charredBy(p, W, H).charred!, { position: P, index: I, groups } = thinBurnt(new SceneBuilder().build(engine.renderInput(p), { photo: LIFE })).sheets.find((q) => q.kind === 'card')!.mesh;
      const wall = groups.find((q) => q.part === 'wall')!, rim = new Set<string>(), key = (i: number): string => `${Math.round(P[3 * i] * 500)} ${Math.round(P[3 * i + 1] * 500)}`;
      for (let k = wall.start; k < wall.start + wall.count; k++) if (Math.abs(fire(P[3 * I[k]], P[3 * I[k] + 1])) < 1) rim.add(key(I[k]));
      const down: RtMesh = { positions: P.map((v, i) => (i % 3 === 1 ? -v : v)), normals: P, indices: I.subarray(groups[0].start, groups[0].start + groups[0].count), material: 0 };
      byFire(down, fire, FACE_MM).forEach((m, burnt) => { for (let t = 0; t < m.indices.length; t += 3) if ([0, 1, 2].some((c) => rim.has(key(m.indices[t + c])))) burnt ? touch++ : pale++; });
    }
    expect(touch).toBeGreaterThan(1000);
    expect(pale).toBe(0);
  });

  it('a hole burnt in from the edge: the cut edge beside it keeps its colour, the burnt one is char', () => {
    const fire = charredBy(project('from-the-edge', [W - 1, 30], null), W, H).charred!;
    const side = (pts: [number, number][]): RtMesh => ({ positions: Float32Array.from(pts.flatMap(([x, y]) => [x, y, 0, x, y, 0.3, x, y, 0.15])), normals: new Float32Array(9 * pts.length), indices: Uint32Array.from({ length: 3 * pts.length }, (_, i) => i), material: 0 });
    // (canvas mm, y down) at the very corner where the hole meets the edge, along the hole, and far along the edge
    const [plain, burnt] = byFire(side([[W - 0.1, 26.2], [W - 5, 30], [W - 3.5, 27.2], [W, 5], [W, 60], [0, 30]]), fire, WALL_MM);
    expect([burnt.indices.length / 3, plain.indices.length / 3]).toEqual([3, 3]);
  });

  it('a whole card, and one only singed, ask nothing; loose fibres go where the fire was', () => {
    const p = project('singed', [20, 30], null), g = emptyGrid(0, 0, 20, 10, 10);
    g.scorch.fill(200);
    expect(charredBy({ ...p, burn: undefined }, W, H)).toEqual({});
    expect(charredBy({ ...p, burn: encodeBurn(g) }, W, H)).toEqual({});
    const fire = charredBy(p, W, H).charred!, hair = (x: number, y: number): number[] => [x, y, 0.3, x + 0.1, y, 0.3, x, y + 0.1, 0.4];
    const m: RtMesh = { positions: Float32Array.from([...hair(20 + R + 0.6, 30), ...hair(50, 30)]), normals: new Float32Array(18), indices: Uint32Array.of(0, 1, 2, 3, 4, 5), material: 0 };
    expect([...singed(m, fire).indices]).toEqual([3, 4, 5]);
  });

  it('on white card the paper itself is seen where nothing is marked, and marks reach the very edge', () => {
    const w = 60, h = 70, D = new Uint8Array(4 * w * h).fill(255), at = (f: RtFilm, x: number, y: number): number[] => [...f.tex.data.subarray(4 * (y * w + x), 4 * (y * w + x) + 4)];
    // a brown mark from x = 1 on, half as strong at its end
    for (let y = 20; y < 40; y++) for (let x = 1; x < 12; x++) D.set(x < 10 ? [120, 70, 30, 255] : [188, 163, 143, 255], 4 * (y * w + x));
    const f = offWhite({ tex: { width: w, height: h, data: D }, crop: [0, 0, 1, 1], cells: new Uint8Array(FILM_CELLS ** 2) }), g = toEdges(f, [W, H]);
    expect(at(f, 40, 50)).toEqual([0, 0, 0, 0]);
    for (const [x, want] of [[5, [120, 70, 30]], [11, [188, 163, 143]]] as const) { const q = at(f, x, 30); for (let c = 0; c < 3; c++) expect(Math.abs(255 * onWhite(q[c], q[3]) - want[c])).toBeLessThan(2); }
    expect(at(f, 0, 30)).toEqual([0, 0, 0, 0]);
    expect(at(g, 0, 30)).toEqual(at(f, 5, 30));
    // on a card of a colour the marks are see-through already
    const red = new Uint8Array(4 * w * h);
    red.set([10, 5, 5, 90], 400);
    const on: RtFilm = { tex: { width: w, height: h, data: red }, crop: [0, 0, 1, 1], cells: new Uint8Array(FILM_CELLS ** 2) };
    expect(offWhite(on)).toBe(on);
  });

  it('marks cut close out of their picture reach the edge too, and only the edge they are near', () => {
    const w = 80, h = 100, data = new Uint8Array(4 * w * h), X = 4, Y = 300, full = [W * PX, H * PX];
    for (let k = 0; k < w * h; k++) if (k % w > 1) data.set([90, 50, 20, 200], 4 * k);
    const cells = new Uint8Array(FILM_CELLS ** 2).fill(1), small: RtFilm = { tex: { width: w, height: h, data }, crop: [X / full[0], Y / full[1], w / full[0], h / full[1]], cells }, f = toEdges(small, [W, H]);
    expect([f.tex.width, f.tex.height, f.crop[0]]).toEqual([w + X, h, 0]);
    for (let j = 0; j < h; j++) for (let i = 0; i < 12; i++) expect(f.tex.data[4 * (j * f.tex.width + i) + 3]).toBe(200);
    const middle: RtFilm = { ...small, crop: [0.4, 0.4, small.crop[2], small.crop[3]] };
    expect(toEdges(middle, [W, H])).toBe(middle);
  });

  it('scorch goes on over the cut side beside it, and leaves no pale fibre there', () => {
    // the left edge of the card, scorched between 30 and 40 mm down
    const data = new Uint8Array(4 * 60 * 100).fill(0), y0 = 30;
    for (let k = 0; k < 60 * 100; k++) data.set([90, 50, 20, 230], 4 * k);
    const cells = new Uint8Array(FILM_CELLS ** 2);
    for (let b = Math.floor((30 / H) * FILM_CELLS); b <= Math.floor((40 / H) * FILM_CELLS); b++) for (let a = 0; a < 14; a++) cells[b * FILM_CELLS + a] = 1;
    const f: RtFilm = { tex: { width: 60, height: 100, data }, crop: [0, y0 / H, 6 / W, 10 / H], cells }, at = (x: number, y: number): [number, number] => [x / W, -y / H];
    const P: number[] = [], I: number[] = [];
    for (let y = 0; y < H; y++) { const k = P.length / 3; P.push(-0.02, y, 0, -0.02, y + 1, 0, -0.02, y + 1, 0.3, -0.02, y, 0.3); I.push(k, k + 1, k + 2, k, k + 2, k + 3); }
    const side: RtMesh = { positions: Float32Array.from(P), normals: Float32Array.from(P, (_, i) => (i % 3 ? 0 : -1)), indices: Uint32Array.from(I), material: 0 };
    const over = overSide(side, f, at)!, ys = [...over.indices].map((i) => over.positions[3 * i + 1]);
    expect(Math.min(...ys)).toBeLessThanOrEqual(30);
    expect(Math.max(...ys)).toBeGreaterThanOrEqual(40);
    expect(Math.min(...ys)).toBeGreaterThan(27);
    expect(Math.max(...ys)).toBeLessThan(43);
    for (const i of over.indices) { expect(over.positions[3 * i]).toBeLessThan(-0.02); expect(over.uvs![2 * i]).toBe(0); }
    // (fibres: the ones at the scorch go, all others stay)
    const left = unmarked({ ...side, positions: side.positions.map((v, i) => (i % 3 ? v : 0.05)) }, f, at), rows = new Set([...left.indices].map((i) => i >> 2));
    expect([rows.has(35), rows.has(10), rows.has(60)]).toEqual([false, true, true]);
    expect(rows.size).toBe(H - 10);
  });

  it('marks that end short of a hole grow to its rim, and stay as they were away from it', () => {
    const fire = charredBy(project('short', [20, 30], null), W, H).charred!, w = 100, small: RtFilm = { tex: { width: w, height: w, data: new Uint8Array(4 * w * w).fill(90) }, crop: [40 / W, 40 / H, 10 / W, 10 / H], cells: new Uint8Array(FILM_CELLS ** 2) };
    const f = charredFilm(small, [0, 0, W, H], fire);
    expect(seen(f, (20 + R + 0.5) / W, 30 / H)).toBeLessThan(0.75);
    expect(seen(f, 45 / W, 45 / H)).toBeCloseTo(seen(small, 45 / W, 45 / H), 6);
    expect(f.tex.width).toBeGreaterThan(w);
  });
});
