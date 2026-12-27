/** The card's 3D scene as the tracer gets it: right way up, right colours, right light. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createGlueLayer, createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import type { GlueTypeId, ShapeLayer, Vec2 } from '../../model/types';
import { SceneBuilder, ambientAt, type Scene3D } from '../../three/scene3d';
import { fromScene3D, roomRadiance } from '../fromScene3d';
import { doubled, mipChain } from '../paper';
import { envRadiance, flatten, type RtScene, type V3 } from '../scene';

let sc: Scene3D;
let rt: RtScene;

beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const { engine } = await import('../../engine/Engine');
  engine.builder.setWorkers(false);
  const p = createProject({ dpi: 100 });
  p.id = 'ray-test';
  const l = createShapeLayer(p, 'star', '#c03028') as ShapeLayer;
  l.id = 'star';
  // near the TOP LEFT corner: a mirrored axis cannot hide
  l.transform = { ...l.transform, x: 0.25 * p.canvas.widthPx, y: 0.2 * p.canvas.heightPx, scale: 0.4 };
  const t = { ...createTapeLayer(p, 0.6 * p.canvas.widthPx, 0.6 * p.canvas.heightPx), tape: 'masking' as const };
  t.id = 'tape';
  p.layers = [l, t];
  await engine.builder.ensure(p, l);
  sc = new SceneBuilder().build(engine.renderInput(p));
  rt = fromScene3D(sc, { ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: sc.widthMm, height: sc.heightMm }, seed: 1, tape: new Map([['tape', 'masking']]) });
}, 90000);

describe('fromScene3D', () => {
  it('puts a piece near the top left of the card near the top left of the picture', () => {
    const i = sc.sheets.findIndex((s) => s.layerId === 'star');
    const front = sc.sheets[i].mesh;
    let x = 0, y = 0;
    for (let k = 0; k < front.position.length; k += 3) { x += front.position[k]; y -= front.position[k + 1]; }
    const n = front.position.length / 3;
    expect(x / n / sc.widthMm).toBeCloseTo(0.25, 1);
    expect(y / n / sc.heightMm).toBeCloseTo(0.2, 1);
    const flat = flatten(rt);
    let lo = Infinity;
    for (let k = 1; k < flat.verts.length; k += 3) lo = Math.min(lo, flat.verts[k]);
    expect(lo).toBeLessThan(0); // the table reaches past the card on every side
    expect(rt.meshes.every((m) => m.material < rt.materials.length)).toBe(true);
  });

  it('gives tape a see-through sheet and paper its own numbers', () => {
    const tape = rt.materials.filter((m) => m.transmit === 0.4);
    expect(tape).toHaveLength(3); // front, back, wall
    expect(rt.materials.filter((m) => m.paper).length).toBeGreaterThan(2);
    // everything but the table is a colour as it looks, sheen included
    expect(rt.materials.slice(1).every((m) => m.netColor)).toBe(true);
  });

  it('tells each side of a see-through sheet what is on the other', () => {
    const seen = rt.meshes.filter((m) => rt.materials[m.material].behind);
    expect(seen.length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < seen.length; i += 2) {
      const [front, back] = [seen[i], seen[i + 1]], a = rt.materials[front.material], b = rt.materials[back.material];
      expect(a.behind).toEqual({ color: b.color, texture: b.texture });
      expect(b.behind).toEqual({ color: a.color, texture: a.texture });
      expect(back.uvs).toBe(front.uvs); // looked up at the same place
    }
    // opaque things have no need of it
    expect(rt.materials.filter((m) => m.transmit === 0).every((m) => !m.behind)).toBe(true);
  });

  it('lets no light through opaque paper on foam pads (the pads would show on its face)', async () => {
    const { engine } = await import('../../engine/Engine');
    const through = async (type: 'printer' | 'newspaper', glue: GlueTypeId) => {
      const p = createProject({ dpi: 100 });
      const l = createShapeLayer(p, 'star', '#c03028') as ShapeLayer;
      l.look = { ...l.look, paper: { ...l.look.paper, type }, glue: { ...l.look.glue, type: glue } };
      p.layers = [l];
      await engine.builder.ensure(p, l);
      const scene = new SceneBuilder().build(engine.renderInput(p));
      expect(scene.solids.some((s) => s.kind === 'foam')).toBe(glue === 'foam-pads');
      const t = fromScene3D(scene, { ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: 10, height: 10 }, seed: 1 });
      return Math.max(...t.materials.filter((m) => m.paper).slice(-2).map((m) => m.transmit));
    };
    expect(await through('printer', 'foam-pads')).toBe(0);
    expect(await through('printer', 'glue-stick')).toBeGreaterThan(0.1);
    expect(await through('newspaper', 'foam-pads')).toBeGreaterThan(0.18);
  }, 60000);

  it('keeps glue with a body see-through', async () => {
    const { engine } = await import('../../engine/Engine');
    const at = (glue: GlueTypeId, y: number) => ({ ...createGlueLayer(p), id: glue, glue, strokes: [{ points: [[60, y], [120, y + 8], [200, y]] as Vec2[], widthMm: 4 }] });
    const p = createProject({ dpi: 100 });
    p.layers = [at('hot-glue', 100), at('pva', 200), at('glitter-glue', 300)];
    const scene = new SceneBuilder().build(engine.renderInput(p));
    const t = fromScene3D(scene, { ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: 10, height: 10 }, seed: 1 });
    const of = (id: string) => t.meshes[t.meshes.length - scene.solids.length + scene.solids.findIndex((x) => x.layerId === id && !x.id.endsWith('hair'))];
    for (const id of ['hot-glue', 'pva']) {
      expect(t.materials[of(id).material].body!.veil[1]).toBeLessThan(0.2);
      expect(Math.max(...of(id).uvs!)).toBeGreaterThan(0.2); // the thickness, mm
    }
    expect(t.materials[of('glitter-glue').material]).toMatchObject({ opacity: 1, flakeMm: 0.2, gel: { wet: false } });
    expect(t.materials[of('pva').material].body!.rim).toBeGreaterThan(0); // dried white glue shows by its rim
  });

  it('draws glitter glue squeezed since as a clear gel, wet or dry, and saved glue as before', async () => {
    const { engine } = await import('../../engine/Engine');
    const gel = async (wet: boolean, gel1: boolean, v: 1 | 2 = 1) => {
      const p = createProject({ dpi: 100 });
      p.layers = [{ ...createGlueLayer(p), id: 'g', seed: 5, glue: 'glitter-glue' as GlueTypeId, wet, strokes: [{ points: [[60, 100], [200, 100]] as Vec2[], widthMm: 4 }], ...(gel1 ? { laid: { v: 1 as const, skill: 0.5, gel: v } } : {}) }];
      const scene = new SceneBuilder().build(engine.renderInput(p));
      const t = fromScene3D(scene, { ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: 10, height: 10 }, seed: 1 });
      return t.materials.find((m) => m.gel)!;
    };
    const [wetOld, wetNew, dryOld, dryNew] = [await gel(true, false), await gel(true, true), await gel(false, false), await gel(false, true)];
    expect([wetOld.gel!.clear, dryOld.gel!.clear]).toEqual([undefined, undefined]);
    expect([wetNew.gel!.clear, dryNew.gel!.clear]).toEqual([true, true]);
    // (gel 2 has fewer flakes; gel 1 keeps all of them)
    expect([dryNew.gel!.sparse, (await gel(false, true, 2)).gel!.sparse]).toEqual([undefined, true]);
    // (saved wet glue was milk: its colour is paler than dried; a clear gel keeps the flakes' colour)
    expect(wetOld.color).not.toEqual(dryOld.color);
    expect(wetNew.color).toEqual(dryNew.color);
  }, 60000);

  it('sends from the room what a flat sheet receives in the app', () => {
    const env = roomRadiance(sc.ambientSh);
    const got: V3 = [0, 0, 0];
    const N = 48;
    for (let i = 0; i < N; i++) for (let j = 0; j < 2 * N; j++) {
      const s2 = (i + 0.5) / N, ph = ((j + 0.5) / N) * Math.PI;
      const L = envRadiance(env, [Math.sqrt(s2) * Math.cos(ph), Math.sqrt(s2) * Math.sin(ph), Math.sqrt(1 - s2)]);
      for (let c = 0; c < 3; c++) got[c] += L[c] / (2 * N * N);
    }
    const want = ambientAt({ ambientSh: sc.ambientSh }, [0, 0, 1]);
    for (let c = 0; c < 3; c++) expect(got[c]).toBeCloseTo(want[c], 2);
  });
});

describe('paper textures', () => {
  it('halves down to one texel and keeps the mean', () => {
    const n = 8, top = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) top[i * 4] = i % 2 ? 200 : 100;
    const l = mipChain(top, n);
    expect(l.map((x) => x.length)).toEqual([256, 64, 16, 4]);
    expect(l[3][0]).toBe(150);
    expect(doubled(l[2], 2).length).toBe(64);
  });
});
