/** A card with a shape in 3D and in a photo (CUT-190, CUT-192): the sheet, the pieces and the ground end at one and the same edge, and what may stick out does. */
import { beforeAll, describe, expect, it } from 'vitest';
import { cardOutline } from '../../../cut/cardOutline';
import { cutAway, distanceTo, keptInside, liesWithin } from '../../../geometry/cutAway';
import { signedArea, type Ring } from '../../../geometry/polygon';
import { reachOf, type CardShapeKind } from '../../../model/cardShapes';
import { encodeBurn } from '../../../model/burn';
import { createGlueLayer, createProject, createShapeLayer } from '../../../model/factory';
import type { Project, ShapeLayer } from '../../../model/types';
import { ANGLES, aim, shotSize } from '../../../raytrace/photo/camera';
import { fromScene3D } from '../../../raytrace/fromScene3d';
import { tearBand } from '../../../raytrace/shape/bare';
import { LIFE } from '../../../raytrace/shape/life';
import { setSeededRandom } from '../../../util/random';
import { SceneBuilder, type Scene3D } from '..';
import { rimOf } from '../rim';

let E: typeof import('../../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
}, 90000);

/** A card with one square of paper, its middle at x, y (shares of the card), a quarter of the card wide. */
async function card(shape: CardShapeKind | null, x: number, y: number, out = false): Promise<Project> {
  setSeededRandom(1);
  const p = createProject({ dpi: 100 }), { widthPx: W, heightPx: H } = p.canvas;
  p.id = 'rim';
  if (shape) p.background = { ...p.background, shape: { v: 1, kind: shape }, edge: 'scissors' };
  if (out) p.background = { ...p.background, overEdge: 'out' };
  const l = createShapeLayer(p, 'rect', '#c03028') as ShapeLayer;
  p.layers = [{ ...l, id: 'piece', seed: 7, width: 0.25 * W, height: 0.25 * W, transform: { ...l.transform, x: x * W, y: y * H, scale: 1, rotation: 0 }, look: { ...l.look, cut: { ...l.look.cut, skill: 1 } } }];
  setSeededRandom(null);
  for (const q of p.layers) await E.engine.builder.ensure(p, q);
  return p;
}
const scene = (p: Project, photo = false): Scene3D => new SceneBuilder().build(E.engine.renderInput(p), photo ? { photo: LIFE } : {});
const piece = (s: Scene3D) => s.sheets.find((q) => q.id.startsWith('piece/') && q.kind === 'paper');
const area = (rings: readonly Ring[]): number => Math.abs(rings.reduce((a, r) => a + signedArea(r), 0));
/** The size of a sheet's face, mm2, seen from above. */
function face(s: Scene3D['sheets'][number]): number {
  const { position: p, index, groups: [g] } = s.mesh;
  let a = 0;
  for (let t = g.start; t < g.start + g.count; t += 3) {
    const [i, j, k] = [3 * index[t], 3 * index[t + 1], 3 * index[t + 2]];
    a += ((p[j] - p[i]) * (p[k + 1] - p[i + 1]) - (p[k] - p[i]) * (p[j + 1] - p[i + 1])) / 2;
  }
  return Math.abs(a);
}

describe('outlines cut by outlines', () => {
  const square = (x: number, y: number, s: number): Ring => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
  it('what is left inside and what is left outside make up the whole', () => {
    const paper = [square(0, 0, 20)], other = [square(10, 10, 20)];
    expect(liesWithin([square(5, 5, 5)], paper)).toBe(true);
    expect(liesWithin(other, paper)).toBe(false);
    expect(area(keptInside(other, paper))).toBeCloseTo(100, 0);
    expect(area(cutAway(other, paper))).toBeCloseTo(300, 0);
  });
  it('distance: + outside, and no further than asked', () => {
    const d = distanceTo([square(0, 0, 20)], 15);
    expect(d(10, 10)).toBeLessThan(-9);
    expect(d(25, 10)).toBeCloseTo(5, 0);
    expect(d(200, 10)).toBe(15);
  });
});

describe('the edge of the card in the scene', { timeout: 90000 }, () => {
  it('a plain rectangle has none: build.ts goes its old way', async () => {
    const p = await card(null, 0.5, 0.5);
    expect(rimOf(p)).toBeNull();
    expect(scene(p).roomMm).toBeUndefined();
  });

  for (const photo of [false, true]) it(`${photo ? 'photo' : 'live'}: the sheet is the outline that is cut in Standard`, async () => {
    for (const kind of ['heart', 'stamp', 'tag'] as const) {
      const p = await card(kind, 0.5, 0.4), o = cardOutline(p)!, s = scene(p, photo).sheets[0];
      // (a blade slants the wall by a tenth of a millimetre)
      const want = area(o.rings) / o.pxPerMm ** 2;
      expect(Math.abs(face(s) / want - 1), kind).toBeLessThan(0.02);
      expect(s.mesh.position.every(Number.isFinite)).toBe(true);
    }
  });

  it('glue goes with the paper that burnt away, over a table too, unless a piece lies there', async () => {
    const film = async (burnt: boolean, table: boolean, piece = false): Promise<number> => {
      const p = await card('heart', 0.5, 0.4), { widthPx: W, heightPx: H } = p.canvas, w = 80, h = Math.ceil((w * H) / W), n = w * h;
      // (the right half is gone)
      if (burnt) p.burn = encodeBurn({ x0: 0, y0: 0, cell: W / w, w, h, scorch: new Uint8Array(n), melt: new Uint8Array(n), gone: Uint8Array.from({ length: n }, (_, i) => (i % w >= w / 2 ? 255 : 0)) });
      p.finish = { ...p.finish, showSurface: table };
      const glue = { ...createGlueLayer(p), id: 'glue', strokes: [{ widthMm: 6, points: [[-0.2 * W, 0], [0.2 * W, 0]] }], transform: { ...p.layers[0].transform } } as (typeof p.layers)[number];
      p.layers = piece ? [p.layers[0], glue] : [glue];
      return face(scene(p).sheets.find((s) => s.layerId === 'glue')!);
    };
    const whole = await film(false, false);
    expect((await film(true, true)) / whole).toBeCloseTo(0.5, 1);
    expect((await film(true, false)) / whole).toBeCloseTo(0.5, 1);
    // (the piece lies across the middle, on the half that is gone too)
    expect((await film(true, true, true)) / whole).toBeGreaterThan(0.55);
  });

  it('glue beside a piece ends at a hole that fire made, also over a table and on a rectangle', async () => {
    for (const shape of [null, 'heart'] as const) {
      const under = async (burnt: boolean): Promise<number> => {
        const p = await card(shape, 0.5, 0.4), { widthPx: W, heightPx: H } = p.canvas, w = 80, h = Math.ceil((w * H) / W), n = w * h;
        if (burnt) p.burn = encodeBurn({ x0: 0, y0: 0, cell: W / w, w, h, scorch: new Uint8Array(n), melt: new Uint8Array(n), gone: Uint8Array.from({ length: n }, (_, i) => (i % w >= w / 2 ? 255 : 0)) });
        p.finish = { ...p.finish, showSurface: true };
        return scene(p).sheets.filter((s) => s.id.endsWith('#under')).reduce((sum, s) => sum + face(s), 0);
      };
      const whole = await under(false);
      expect(whole).toBeGreaterThan(0);
      expect((await under(true)) / whole).toBeCloseTo(0.5, 1);
    }
  });

  it('a piece ends at the edge, is not there beside it, or sticks out', async () => {
    // (low on the left of a heart there is no card)
    const whole = face(piece(scene(await card(null, 0.5, 0.5)))!);
    const cut = await card('heart', 0.25, 0.62), rim = rimOf(cut)!, there = piece(scene(cut))!;
    expect(face(there)).toBeGreaterThan(0.1 * whole);
    expect(face(there)).toBeLessThan(0.9 * whole);
    for (let k = 0; k < there.mesh.position.length; k += 3) expect(rim.inside(there.mesh.position[k], there.mesh.position[k + 1])).toBeGreaterThan(-0.3);
    expect(piece(scene(await card('heart', 0.13, 0.87)))).toBeUndefined();
    expect(face(piece(scene(await card('heart', 0.25, 0.62, true)))!) / whole).toBeCloseTo(1, 1);
  });

  for (const photo of [false, true]) it(`${photo ? 'photo' : 'live'}: what sticks out goes straight on over the table; what lies beside the card lies on it`, async () => {
    const s = scene(await card(null, 1, 0.5, true), photo), { position: p } = piece(s)!.mesh, W = s.widthMm;
    let low = Infinity, high = -Infinity;
    for (let k = 0; k < p.length; k += 3) if (p[k] > W + 2) { low = Math.min(low, p[k + 2]); high = Math.max(high, p[k + 2]); }
    expect(low).toBeGreaterThan(0.05);
    expect(high).toBeLessThan(s.cardThicknessMm + 3);
    expect(s.roomMm).toBeGreaterThan(0.12 * W);
    const beside = piece(scene(await card(null, 1.2, 0.5, true), photo))!.mesh.position;
    let foot = Infinity;
    for (let k = 2; k < beside.length; k += 3) foot = Math.min(foot, beside[k]);
    expect(foot).toBeLessThan(0.1);
  });
});

describe('a torn card in a photo (CUT-197)', { timeout: 90000 }, () => {
  const torn = async (shape: CardShapeKind | null): Promise<Project> => {
    const p = await card(shape, 0.5, 0.5);
    p.background = { ...p.background, edge: 'torn', color: '#b3202a', paper: { ...p.background.paper, type: 'construction' } };
    return p;
  };
  for (const kind of [null, 'heart'] as const) it(`${kind ?? 'rectangle'}: thin where its skin came away, whole everywhere else, and bare there`, async () => {
    const s = scene(await torn(kind), true), c = s.sheets[0], { position: p, uv, index, groups } = c.mesh, t = c.tear!;
    // (front and back of a spot have the same uv)
    const below = new Map<string, number>(), spot = (v: number): string => `${uv[2 * v]},${uv[2 * v + 1]}`, of = (g: number): Set<number> => new Set(index.subarray(groups[g].start, groups[g].start + groups[g].count));
    for (const v of of(1)) below.set(spot(v), p[3 * v + 2]);
    const band: number[] = [], skin: number[] = [];
    for (const v of of(0)) {
      const b = tearBand(t, uv[2 * v] * s.widthMm, -uv[2 * v + 1] * s.heightMm), left = (p[3 * v + 2] - below.get(spot(v))!) / s.cardThicknessMm;
      if (b.back > 0) continue;
      if (b.front > 0.5) skin.push(left);
      else if (b.gap > 0.25 && b.front < -0.2) band.push(left);
    }
    expect(band.length).toBeGreaterThan(200);
    expect(band.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(0.99);
    expect(band.reduce((a, b) => a + b, 0) / band.length).toBeLessThan(0.75);
    expect(skin.reduce((a, b) => Math.min(a, b), 9)).toBeGreaterThan(0.99);
    // what the tracer gets: the band has a paler colour of its own, and front and band together are the face
    const rt = fromScene3D(s, { quality: 'photo', ground: { color: [0.5, 0.5, 0.5] }, view: { x: 0, y: 0, width: s.widthMm, height: s.heightMm } as never, seed: 1 });
    const [front, , bare] = rt.meshes.slice(1), was = rt.materials[front.material], is = rt.materials[bare.material];
    expect(front.indices.length + bare.indices.length).toBe(groups[0].count);
    expect(bare.indices.length).toBeGreaterThan(300);
    expect(is.color[1]).toBeGreaterThan(was.color[1]);
    expect(is.color[0]).toBeGreaterThan(2 * is.color[1]); // (still red)
  });

  it('the live view and a card that was cut have none of it', async () => {
    const p = await torn(null), live = scene(p).sheets[0];
    expect([live.tear, live.material.tornBandMm]).toEqual([undefined, 0]);
    p.background = { ...p.background, edge: 'scissors' };
    const cut = scene(p, true).sheets[0];
    expect([cut.tear, cut.material.tornBandMm]).toEqual([undefined, 0]);
  });
});

describe('the camera of a photo', { timeout: 90000 }, () => {
  it('stands where it stood when nothing sticks out, a card with a shape too', async () => {
    for (const p of [await card(null, 0.5, 0.5), await card(null, 1, 0.5), await card('heart', 1, 0.5)]) {
      const mm = 25.4 / p.canvas.dpi, w = p.canvas.widthPx * mm, h = p.canvas.heightPx * mm;
      expect(reachOf(p)).toBeUndefined();
      expect(shotSize(p, null)).toEqual([w, h]);
      for (const a of ANGLES) expect(aim(a, w, h, 0.3, 0.75, -0.6, undefined, reachOf(p))).toEqual(aim(a, w, h, 0.3, 0.75, -0.6));
    }
  });
  it('has all of what sticks out in the picture', async () => {
    const p = await card(null, 1, 0.5, true), mm = 25.4 / p.canvas.dpi, w = p.canvas.widthPx * mm, h = p.canvas.heightPx * mm, reach = reachOf(p)!;
    expect(reach[2]).toBeCloseTo(1.125 * w, 1);
    expect(shotSize(p, null)[0]).toBeCloseTo(1.125 * w, 1);
    for (const a of ANGLES.filter((q) => !q.at)) {
      const c = aim(a, w, h, 0.3, 0.75, -0.6, undefined, reach), dot = (u: readonly number[], v: readonly number[]) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
      for (const [x, y] of [[reach[0], reach[1]], [reach[2], reach[1]], [reach[0], reach[3]], [reach[2], reach[3]]]) {
        const q = [x - c.eye[0], y - c.eye[1], 0.3 - c.eye[2]], f = dot(q, c.forward);
        expect(Math.abs(dot(q, c.right) / f / dot(c.right, c.right)), a.id).toBeLessThan(1.02);
        expect(Math.abs(dot(q, c.down) / f / dot(c.down, c.down)), a.id).toBeLessThan(1.02);
      }
    }
    // (close up is held over a point of the card: what sticks out does not move it. So casual.ts may look for cut words without it)
    const near = ANGLES.find((q) => q.at)!, { lens: _a, ...with_ } = aim(near, w, h, 0.3, 0.75, -0.6, undefined, reach), { lens: _b, ...without } = aim(near, w, h, 0.3, 0.75, -0.6);
    expect(with_).toEqual(without);
  });
});
