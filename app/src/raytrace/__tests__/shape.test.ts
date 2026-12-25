/** The bodies of a final picture (shape/): the same every time, never through each other, closed at the rims, neater with skill. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createGlueLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../model/factory';
import type { ShapeLayer } from '../../model/types';
import type { RenderInput } from '../../render/contracts';
import { SceneBuilder, type Scene3D, type Sheet3D } from '../../three/scene3d';
import { fromScene3D, fromScene3DSteps } from '../fromScene3d';
import type { RtMesh, RtScene } from '../scene';
import { setSeededRandom } from '../../util/random';
import { edgeBody } from '../shape/edges';
import type { RtFilm } from '../films';
import { heightsOf, withoutPaintedHairs } from '../shape/film';
import { bandAt, tearOf } from '../shape/tear';
import { TORN_LINE_BIAS } from '../../build/rasterize';
import { edgeLookOf } from '../shape/look';
import { LIFE, lies, restsUp } from '../shape/life';
import { cardOutline, wearOf } from '../shape/outline';

let E: typeof import('../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../engine/Engine');
  E.engine.builder.setWorkers(false);
}, 90000);

/** Two overlapping stars, tape over both. */
async function input(skill: number, tool: 'scissors' | 'torn' = 'scissors', seed = 1): Promise<RenderInput> {
  setSeededRandom(seed);
  const p = createProject({ dpi: 100 });
  p.id = 'shape-test';
  const star = (id: string, x: number, seed: number): ShapeLayer => {
    const l = createShapeLayer(p, 'star', '#c03028') as ShapeLayer;
    return { ...l, id, seed, transform: { ...l.transform, x: x * p.canvas.widthPx, y: 0.4 * p.canvas.heightPx, scale: 0.5 }, look: { ...l.look, cut: { ...l.look.cut, seed, skill, tool } } };
  };
  const tape = { ...createTapeLayer(p, 0.5 * p.canvas.widthPx, 0.4 * p.canvas.heightPx), id: 'tape', seed: 5, tape: 'masking' as const };
  p.layers = [star('a', 0.4, 11), star('b', 0.6, 12), tape];
  setSeededRandom(null);
  for (const l of p.layers) await E.engine.builder.ensure(p, l);
  return E.engine.renderInput(p);
}
const photo = (i: RenderInput): Scene3D => new SceneBuilder().build(i, { photo: LIFE });
const traced = (sc: Scene3D, quality: 'live' | 'photo'): RtScene => fromScene3D(sc, { quality, ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: sc.widthMm, height: sc.heightMm }, seed: 1 });
const part = (s: Sheet3D, n: number): Pick<RtMesh, 'positions' | 'indices'> => {
  const g = s.mesh.groups[n];
  return { positions: s.mesh.position, indices: s.mesh.index.subarray(g.start, g.start + g.count) };
};
/** (A coarser lattice guesses past a cut edge, where there is no sheet.) */
const LATTICE_MM = 0.1;
/** Gap (mm) between a sheet and the highest of `below`, where there is any. */
function gaps(sc: Scene3D, s: Sheet3D, below: Sheet3D[]): number[] {
  const box = [0, -sc.heightMm, sc.widthMm, 0] as const, up = heightsOf(part(s, 1), box, LATTICE_MM), low = below.map((b) => heightsOf(part(b, 0), box, LATTICE_MM)), out: number[] = [];
  for (let x = 0.5; x < sc.widthMm; x += 1) for (let y = -0.5; y > -sc.heightMm; y -= 1) {
    const a = up(x, y), b = Math.max(...low.map((f) => { const v = f(x, y); return v === v ? v : -Infinity; }));
    if (a === a && b > -Infinity) out.push(a - b);
  }
  return out;
}
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe('the bodies of a final picture', { timeout: 90000 }, () => {
  it('leave the live scene as it was, and are the same every time', async () => {
    const i = await input(0.5);
    const plain = new SceneBuilder().build(i), a = photo(i), b = photo(i), again = new SceneBuilder().build(i);
    for (let k = 0; k < plain.sheets.length; k++) expect(again.sheets[k].mesh.position).toEqual(plain.sheets[k].mesh.position);
    for (let k = 0; k < a.sheets.length; k++) expect(b.sheets[k].mesh.position).toEqual(a.sheets[k].mesh.position);
    const p = traced(a, 'photo'), q = traced(b, 'photo');
    expect(p.meshes.length).toBe(q.meshes.length);
    p.meshes.forEach((m, k) => expect(q.meshes[k].positions).toEqual(m.positions));
    // (absent = live)
    expect(traced(plain, 'live').meshes.length).toBeLessThan(p.meshes.length);
  });

  it('come out the same in small steps, with other cards built in between', async () => {
    const i = await input(0.5), j = await input(1, 'torn', 2), whole = photo(i), other = photo(j), b = new SceneBuilder();
    const one = b.buildSteps(i, { photo: LIFE }), two = b.buildSteps(j, { photo: LIFE });
    let x = one.next(), y = two.next(), n = 0;
    while (!x.done || !y.done) {
      if (!x.done) x = one.next();
      if (!y.done) y = two.next();
      if (n++ === 9) b.build(i); // (a live scene, without any of it)
    }
    expect(n).toBeGreaterThan(20);
    for (const [got, want] of [[x.value, whole], [y.value, other]]) {
      expect(got.sheets.map((s) => s.id)).toEqual(want.sheets.map((s) => s.id));
      got.sheets.forEach((s, k) => expect(s.mesh.position).toEqual(want.sheets[k].mesh.position));
    }
    const o = { quality: 'photo' as const, ground: { color: [0.3, 0.3, 0.3] as [number, number, number] }, view: { x: 0, y: 0, width: whole.widthMm, height: whole.heightMm }, seed: 1 };
    const steps = fromScene3DSteps(whole, o), all = fromScene3D(whole, o);
    let z = steps.next();
    while (!z.done) z = steps.next();
    expect(z.value.meshes.map((m) => m.positions)).toEqual(all.meshes.map((m) => m.positions));
  });

  it('lie on each other and never in each other; a better hand lays them flatter, yet not flat', async () => {
    const rise: number[] = [];
    // (10: a card whose tape end once seemed to dip into the paper)
    for (const [skill, seed] of [[0, 1], [0.5, 1], [1, 1], [0, 10]]) {
      const sc = photo(await input(skill, 'scissors', seed)), solid = sc.sheets.filter((s) => s.kind !== 'film');
      let first = 0;
      for (let k = 1; k < solid.length; k++) {
        const g = gaps(sc, solid[k], solid.slice(0, k));
        expect(g.length).toBeGreaterThan(50);
        expect(Math.min(...g)).toBeGreaterThan(-0.05);
        // (a guard against absurd shapes, not a measured limit)
        expect(Math.max(...g)).toBeLessThan(3.5);
        if (k === 1) first = mean(g);
      }
      rise.push(first);
    }
    expect(rise[0]).toBeGreaterThan(rise[1]);
    expect(rise[1]).toBeGreaterThan(rise[2]);
    expect(rise[2]).toBeGreaterThan(0.02);
    expect(rise[1]).toBeLessThan(0.7);
  });

  it('come up in one place on some pieces, more of them the clumsier the hand, and never when the slider or a perfect hand says so', async () => {
    const i = await input(0.5), p = i.layers[0].built!.pieces[0], edge = (u: number, v: number): number => Math.min(u, 60 - u, -v, 40 + v);
    const share = (skill: number, lift: number): { n: number; tops: number[] } => {
      const tops: number[] = [];
      for (let seed = 0; seed < 300; seed++) {
        const q = { ...p, seed: seed * 7919 + 3, look: { ...p.look, glue: { ...p.look.glue, type: 'glue-stick' as const, lift } } };
        const up = LIFE.comesUp(q, { mm: 60 / p.width, skill, peak: 0.1, at: [0.2, -0.2], edge });
        if (!up) continue;
        tops.push(up(0.2, -0.2));
        // (one corner, not the piece)
        expect(up(30, -20)).toBe(0);
        expect(up(59, -39)).toBe(0);
      }
      return { n: tops.length / 300, tops };
    };
    const [daycare, weekend, master, perfect] = [0, 0.5, 0.75, 1].map((s) => share(s, 0.06));
    expect(daycare.n).toBeGreaterThan(1.5 * weekend.n);
    expect(weekend.n).toBeGreaterThan(0.17);
    expect(weekend.n).toBeLessThan(0.4);
    expect(master.n).toBeLessThan(0.6 * weekend.n);
    expect(perfect.n).toBe(0);
    expect(share(0, 0).n).toBe(0);
    expect(Math.min(...weekend.tops)).toBeGreaterThan(0.6);
    expect(Math.max(...weekend.tops)).toBeGreaterThan(1.8);
    expect(Math.max(...weekend.tops)).toBeLessThan(3.1);
    expect(mean(master.tops)).toBeLessThan(mean(weekend.tops));
  });

  it('bend the card as life.ts says it lies in a photo, once, and again when the hand changes', async () => {
    const p = createProject({ dpi: 100 });
    p.id = 'bare';
    const b = new SceneBuilder(), of = (skill: number): Scene3D => ((p.pieceDefaults = { skill }), b.build(E.engine.renderInput({ ...p }), { photo: LIFE }));
    const tops: number[] = [];
    for (const skill of [0.5, 1]) {
      const sc = of(skill), s = lies({ ...p })!, up = restsUp(wearOf(p)), g = sc.sheets[0].mesh.groups[0], v = sc.sheets[0].mesh.position;
      let off = 0, top = 0;
      for (const k of sc.sheets[0].mesh.index.subarray(g.start, g.start + g.count)) {
        // (but for the one bent tip)
        const x = v[3 * k], y = -v[3 * k + 1];
        if (Math.min(x, sc.widthMm - x) + Math.min(y, sc.heightMm - y) > 14) off = Math.max(off, Math.abs(v[3 * k + 2] - sc.cardThicknessMm - s.z(x, y) - up));
        top = Math.max(top, v[3 * k + 2]);
      }
      expect(off).toBeLessThan(0.1);
      tops.push(top);
    }
    expect(tops[1]).toBeLessThan(tops[0]);
  });

  it('wear the outline of a handled card a little, never outside its size, and not at all in a perfect hand', () => {
    expect(cardOutline('a', 127, 178, 0)).toHaveLength(4);
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) for (const wear of [0.5, 1, 1.9]) {
      const r = cardOutline(id, 127, 178, wear);
      expect(r).toEqual(cardOutline(id, 127, 178, wear));
      let most = 0;
      for (const [x, y] of r) {
        const d = Math.min(x, 127 - x, -y, 178 + y);
        expect(d).toBeGreaterThanOrEqual(-1e-9);
        most = Math.max(most, d);
      }
      // (a guard: worn, not nibbled)
      expect(most).toBeGreaterThan(0.03);
      expect(most).toBeLessThan(0.7);
    }
    // some corners of handled cards are crushed: much more paper is gone there than at a blunt one
    const gone = (id: string, wear: number): number[] => [[0, 0], [127, 0], [127, -178], [0, -178]].map(([cx, cy]) => Math.min(...cardOutline(id, 127, 178, wear).map(([x, y]) => Math.hypot(x - cx, y - cy))));
    const all = Array.from({ length: 40 }, (_, i) => gone(`card-${i}`, 1)).flat(), crushed = all.filter((d) => d > 0.3).length / all.length;
    expect(crushed).toBeGreaterThan(0.15);
    expect(crushed).toBeLessThan(0.45);
    const p = createProject({ dpi: 100 });
    p.finish = { ...p.finish, handling: 0.25 };
    expect(wearOf({ ...p, pieceDefaults: { skill: 0 } })).toBeGreaterThan(wearOf({ ...p, pieceDefaults: { skill: 0.75 } }));
    expect(wearOf({ ...p, pieceDefaults: { skill: 1 } })).toBe(0);
  });

  it('lay a piece on a bent card as closely as on a flat one', async () => {
    const i = await input(0.5), rises: number[][] = [];
    for (const bend of [0, 0.0012]) {
      // (paper without a life of its own: what is left is how the piece is laid down)
      const sc = new SceneBuilder().build(i, { photo: { ...LIFE, piece: () => () => 0, bow: (p, W, H) => ({ ...LIFE.bow(p, W, H), key: `bend${bend}`, z: (x) => bend * x * x }) } });
      rises.push(gaps(sc, sc.sheets.find((s) => s.layerId === 'a' && s.kind === 'paper')!, [sc.sheets[0]]).sort((a, b) => b - a));
    }
    // (the highest twentieth: its tips)
    const tips = rises.map((g) => mean(g.slice(0, Math.ceil(g.length / 20))));
    expect(tips[1]).toBeLessThan(tips[0] + 0.03);
  });

  it('glue letters down: each touches the card, no two alike, flatter with skill', async () => {
    const mids: number[] = [];
    for (const skill of [0, 0.5, 1]) {
      setSeededRandom(3);
      const p = createProject({ dpi: 150 });
      p.id = 'letters';
      p.pieceDefaults = { skill };
      p.layers = [createTextLayer(p, 'MERRY\nXMAS')];
      setSeededRandom(null);
      await E.engine.builder.ensure(p, p.layers[0]);
      const sc = photo(E.engine.renderInput(p)), letters = sc.sheets.slice(1).filter((s) => s.kind === 'paper');
      expect(letters.length).toBe(9);
      const tops: number[] = [], here: number[] = [];
      for (const s of letters) {
        const g = gaps(sc, s, [sc.sheets[0]]).sort((a, b) => a - b);
        expect(g[0]).toBeGreaterThan(-0.05);
        expect(g[0]).toBeLessThan(0.1);
        here.push(g[g.length >> 1]);
        tops.push(g[g.length - 1]);
      }
      mids.push(mean(here));
      if (skill === 0.5) expect(Math.max(...tops)).toBeGreaterThan(1.5 * Math.min(...tops));
    }
    expect(mids[0]).toBeGreaterThan(mids[1]);
    expect(mids[1]).toBeGreaterThan(mids[2]);
    // (they stood at 0.4 mm once, and looked like tiles)
    expect(mids[1]).toBeLessThan(0.15);
  });

  it('make a smear of white glue a thin body, which live keeps as the painted film', async () => {
    for (const glue of ['pva', 'glue-stick'] as const) {
      const body = glue === 'pva' ? 1 : 0; // (a stick leaves too little to have a height)
      setSeededRandom(4);
      const p = createProject({ dpi: 150 }), k = 150 / 25.4;
      p.layers = [{ ...createGlueLayer(p), glue, strokes: [{ widthMm: 9, points: [[30 * k, 60 * k], [45 * k, 62 * k], [62 * k, 58 * k]] }] }];
      setSeededRandom(null);
      await E.engine.builder.ensure(p, p.layers[0]);
      const i = E.engine.renderInput(p), live = new SceneBuilder().build(i), sc = photo(i);
      expect(live.solids.length).toBe(0);
      expect(live.sheets.filter((s) => s.kind === 'film').length).toBe(1);
      expect(sc.solids.length).toBe(body);
      expect(sc.sheets.filter((s) => s.kind === 'film').length).toBe(1 - body);
      if (!body) continue;
      // thin, and dull: it was rubbed in, not squeezed out as a bead
      const g = sc.solids[0].mesh as { glue?: Float32Array };
      let top = 0;
      for (let v = 0; v < g.glue!.length; v += 4) top = Math.max(top, g.glue![v]);
      expect(top).toBeGreaterThan(0.05);
      expect(top).toBeLessThan(0.7);
      expect(sc.solids[0].roughness).toBeGreaterThan(0.5);
    }
  });

  it('close the cut edge from rim to rim, outwards only', async () => {
    const sc = photo(await input(0.5)), s = sc.sheets.find((x) => x.layerId === 'a')!, g = s.mesh.groups[2];
    const wall: RtMesh = { positions: s.mesh.position, normals: s.mesh.normal, indices: s.mesh.index.subarray(g.start, g.start + g.count), material: 0 };
    const { side } = edgeBody(wall, { ...edgeLookOf(s), hairs: 0 }), P = side.positions;
    // every corner of the old wall is still there
    const key = (a: ArrayLike<number>, v: number): string => [0, 1, 2].map((c) => a[3 * v + c].toFixed(4)).join();
    const have = new Set(Array.from({ length: P.length / 3 }, (_, v) => key(P, v)));
    for (const v of wall.indices) expect(have.has(key(wall.positions, v))).toBe(true);
    // the triangles face the way their normals say (a face turned round is a hole for the tracer) and point out of the sheet
    let wrong = 0;
    for (const v of side.normals) expect(Number.isFinite(v)).toBe(true);
    for (let k = 0; k < P.length / 3; k += 6) {
      // middle of each column against its two rims: never further in than both
      const d = side.normals[3 * (k + 3)] * (P[3 * (k + 3)] - P[3 * (k + 5)]) + side.normals[3 * (k + 3) + 1] * (P[3 * (k + 3) + 1] - P[3 * (k + 5) + 1]);
      if (d < -0.11) wrong++;
    }
    expect(wrong).toBeLessThan(P.length / 18 / 50);
  });

  it('have many more loose fibres where they were torn, and few in number of triangles all the same', async () => {
    const count = async (tool: 'scissors' | 'torn'): Promise<[number, number]> => {
      const sc = photo(await input(0.5, tool)), t = traced(sc, 'photo');
      const fibres = t.meshes.filter((m) => t.materials[m.material].thicknessMm === 0.012).reduce((n, m) => n + m.indices.length / 3, 0);
      return [fibres, t.meshes.reduce((n, m) => n + m.indices.length / 3, 0)];
    };
    const [cut] = await count('scissors'), [torn, all] = await count('torn');
    expect(cut).toBeGreaterThan(100);
    expect(torn).toBeGreaterThan(5 * cut);
    expect(all).toBeLessThan(1.5e6);
  });

  it('slope at a tear between the two lines Standard draws its band from: thin at the outline, whole where the skin begins', async () => {
    const i = await input(0.5, 'torn'), sc = photo(i), live = new SceneBuilder().build(i);
    let open = 0, shut = 0;
    for (const id of ['a', 'b']) {
      const s = sc.sheets.find((x) => x.layerId === id && x.kind === 'paper')!, q = s.piece!, mm = s.material.mmPerTexel, thick = s.material.thicknessMm, n = s.mesh.groups[0].count;
      const height = new Map<string, number>();
      // (front and back vertex of a spot have the same uv)
      for (let k = s.mesh.groups[1].start; k < s.mesh.groups[1].start + s.mesh.groups[1].count; k++) { const v = s.mesh.index[k]; height.set(`${s.mesh.uv[2 * v]},${s.mesh.uv[2 * v + 1]}`, s.mesh.position[3 * v + 2]); }
      const band: number[] = [], skin: number[] = [];
      for (const v of new Set(s.mesh.index.subarray(0, n))) {
        const x = s.mesh.uv[2 * v] * q.width, y = s.mesh.uv[2 * v + 1] * q.height, k = 4 * (Math.min(q.height - 1, Math.floor(y)) * q.width + Math.min(q.width - 1, Math.floor(x)));
        const b = bandAt(q.fields[k], q.fields[k + 1], q.fields[k + 2], mm), left = (s.mesh.position[3 * v + 2] - height.get(`${s.mesh.uv[2 * v]},${s.mesh.uv[2 * v + 1]}`)!) / thick;
        if (b.back > 0) continue;
        if (b.front > 0.5) skin.push(left);
        else if (b.gap > 0.25 && b.front < -0.2) band.push(left);
        if (q.fields[k] * mm < 0.1) { if (b.gap > 0.25) open++; else if (b.gap < 0.08) shut++; }
      }
      expect(Math.min(...skin)).toBeGreaterThan(0.99);
      if (band.length > 20) { expect(mean(band)).toBeLessThan(0.8); expect(Math.min(...band)).toBeGreaterThan(0.05); expect(Math.max(...band)).toBeLessThan(0.99); }
    }
    // wide on one side, nearly gone on another
    expect(open).toBeGreaterThan(10);
    expect(shut).toBeGreaterThan(10);
    // the live scene keeps its own, coarser edge
    expect(live.sheets.find((x) => x.layerId === 'a' && x.kind === 'paper')!.mesh.index.length).toBeLessThan(0.5 * sc.sheets.find((x) => x.layerId === 'a' && x.kind === 'paper')!.mesh.index.length);
  });

  it('are hollow below where the back skin came away: the face stays up, the sheet is thin', () => {
    // a straight tear at u = 0, the skin on the other side ends at u = 0.5 mm; texels of 0.1 mm
    const lines = (back: number, gap = 0.5) => (ch: number, u: number): number => [u * 10, (u - gap) * 10 - TORN_LINE_BIAS, -back, 0][ch];
    const gone = tearOf(lines(1), 0.1, 7), front = tearOf(lines(0), 0.1, 7), wide = tearOf(lines(0, 1.5), 0.1, 7);
    for (let v = 0; v < 20; v += 0.7) {
      expect(gone.share(0, v)).toBeGreaterThan(0.6); // (its face hardly sinks)
      expect(gone.share(0, v) - gone.hollow(0, v)).toBeLessThan(0.45);
      expect(gone.share(2.5, v) - gone.hollow(2.5, v)).toBe(1);
      expect(gone.fine(0.2, v)).toBe(false);
      expect(front.hollow(0, v)).toBe(0);
      // (a narrow band lies high and runs out as a small wall, else it reads as a bevel; a wide one runs out thin)
      expect(front.share(0.1, v)).toBeGreaterThan(0.45);
      expect(front.share(0.1, v)).toBeLessThan(0.8);
      expect(wide.share(0.1, v)).toBeLessThan(0.45);
      // felt, not lumps: from one 0.6 mm to the next the band hardly changes
      let a = 0, b = 0;
      for (let k = 0; k < 24; k++) { a += wide.share(0.7, v + k * 0.025) / 24; b += wide.share(0.7, v + 0.6 + k * 0.025) / 24; }
      expect(Math.abs(a - b)).toBeLessThan(0.08);
      expect(front.fine(0.2, v)).toBe(true);
    }
  });

  it('drop the fibres painted along a strip of tape, and nothing else of it', () => {
    const W = 80, H = 40, data = new Uint8Array(W * H * 4), skin = new Uint8Array(W * H * 4).fill(130);
    const dot = (x: number, y: number, c: number): void => { data.set([c, c, c, 255], 4 * (y * W + x)); };
    for (let y = 10; y < 30; y++) for (let x = 5; x < 75; x++) dot(x, y, y === 29 ? 250 : 100); // (its rim is painted pale)
    for (let y = 30; y < 35; y++) { dot(20, y, 250); dot(21, y, 250); }
    const film = { tex: { width: W, height: H, data }, skin: { width: W, height: H, data: skin }, crop: [0, 0, 1, 1] } as unknown as RtFilm;
    const out = withoutPaintedHairs(film, 80 * 0.045), a = (x: number, y: number): number => out.tex.data[4 * (y * W + x) + 3];
    expect([a(20, 31), a(21, 34), out.skin!.data[4 * (31 * W + 20) + 2]]).toEqual([0, 0, 0]);
    for (let y = 10; y < 30; y++) for (let x = 5; x < 75; x++) expect(a(x, y)).toBe(255);
    expect(out.tex.data[4 * (29 * W + 40)]).toBe(100);
    // a strip that lies askew keeps a straight side: no steps of a texel
    const lean = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = Math.min(1, Math.max(0, y - 6 - 0.28 * x + 0.5)) * Math.min(1, Math.max(0, 0.28 * x + 15 - y + 0.5)); lean.set([100, 100, 100, Math.round(255 * c)], 4 * (y * W + x)); }
    const cut = withoutPaintedHairs({ tex: { width: W, height: H, data: lean }, crop: [0, 0, 1, 1] } as unknown as RtFilm, 80 * 0.045).tex.data;
    for (let x = 20; x < 60; x++) {
      let y = Math.floor(6 + 0.28 * x) - 3;
      while (cut[4 * ((y + 1) * W + x) + 3] < 127.5) y++;
      const p = cut[4 * (y * W + x) + 3], q = cut[4 * ((y + 1) * W + x) + 3];
      expect(Math.abs(y + (127.5 - p) / (q - p) - (6 + 0.28 * x))).toBeLessThan(0.2);
    }
    // clear tape: a faint strip with one bubble far more opaque than the rest is still a strip
    const faint = new Uint8Array(W * H * 4);
    for (let y = 10; y < 30; y++) for (let x = 5; x < 75; x++) faint.set([200, 200, 200, x > 30 && x < 36 && y > 15 && y < 21 ? 220 : 24], 4 * (y * W + x));
    const clear = withoutPaintedHairs({ tex: { width: W, height: H, data: faint }, crop: [0, 0, 1, 1] } as unknown as RtFilm, 80 * 0.045).tex.data;
    expect([clear[4 * (20 * W + 50) + 3], clear[4 * (12 * W + 8) + 3], clear[4 * (18 * W + 33) + 3]]).toEqual([24, 24, 220]);
    // duct tape: the thick place of a painted thread, torn off from the strip, is no crumb left lying there
    const cloth = new Uint8Array(W * H * 4);
    for (let y = 5; y < 35; y++) for (let x = 5; x < 60; x++) cloth.set([150, 150, 150, 255], 4 * (y * W + x));
    for (let y = 16; y < 24; y++) for (let x = 66; x < 75; x++) cloth.set([220, 220, 220, 255], 4 * (y * W + x));
    for (let y = 19; y < 21; y++) for (let x = 60; x < 66; x++) cloth.set([220, 220, 220, 255], 4 * (y * W + x));
    const duct = withoutPaintedHairs({ tex: { width: W, height: H, data: cloth }, crop: [0, 0, 1, 1] } as unknown as RtFilm, 80 * 0.045).tex.data;
    expect([duct[4 * (20 * W + 70) + 3], duct[4 * (20 * W + 40) + 3]]).toEqual([0, 255]);
    // (the picture other modes use is left alone)
    expect(data[4 * (31 * W + 20) + 3]).toBe(255);
  });
});
