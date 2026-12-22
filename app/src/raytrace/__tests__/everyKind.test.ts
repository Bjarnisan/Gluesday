/**
 * Nothing on the card may be missing in the traced picture: everything on the card with one of every kind (harness/scenes/everyKind.ts,
 * where a new kind of layer is a compile error until it has a place) reaches the tracer as a sheet, a film or a solid.
 * That it also shows in the picture: scripts/raytrace-kinds.mjs.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { KINDS, everyKind } from '../../harness/scenes/everyKind';
import { SceneBuilder, type Ink3D, type Scene3D } from '../../three/scene3d';
import { cutFilm, inkFilm } from '../films';
import { fromScene3D } from '../fromScene3d';

// (the grain of the paper under the pens is baked on a canvas, which node has none of)
vi.mock('../../build/marks/tooth', () => ({ toothSampler: () => (x: number, y: number, o: { tooth: number }) => void (o.tooth = Math.sin(40 * x) * Math.cos(40 * y)) }));

let scene: Scene3D;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const { engine } = await import('../../engine/Engine');
  engine.builder.setWorkers(false);
  const p = await everyKind(false);
  for (const l of p.layers) await engine.builder.ensure(p, l);
  scene = new SceneBuilder().build(engine.renderInput(p));
}, 120000);

// (the painters give a picture for every sheet that asks for one)
const paint = cutFilm(new Uint8Array(64).fill(200), 4, 4)!;
const triangles = (s: Scene3D): number =>
  fromScene3D(s, { ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: 10, height: 10 }, seed: 1, films: new Map(s.sheets.filter((q) => q.material.decal).map((q) => [q.id, paint])) })
    .meshes.reduce((n, m) => n + m.indices.length / 3, 0);

describe('everything on the card reaches the tracer', () => {
  it.each(Object.values(KINDS).flat().map((s) => s.id))('%s', (id) => {
    const not = (q: { layerId: string | null }): boolean => q.layerId !== id;
    const without = { ...scene, sheets: scene.sheets.filter(not), solids: scene.solids.filter(not), inks: scene.inks.filter(not) };
    expect(triangles(scene)).toBeGreaterThan(triangles(without));
  });
});

describe('ink as a film', () => {
  const ink = (data: number[], multiply: boolean): Ink3D => ({ opacity: 1, under: [0.6, 0.6, 0.6], piece: { width: 1, height: 1, albedo: { data: Uint8ClampedArray.from(data) }, ink: { multiply } } }) as unknown as Ink3D;
  const lin = (v: number): number => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  /** What shows over the paper of 0.6: the film's one painted texel (it has a clear one all round where there is room). */
  const over = (q: Ink3D, c: number): number => {
    const { data } = inkFilm(q)!.tex;
    let i = 0;
    while (data[i + 3] === 0) i += 4;
    return lin(data[i + c]) + 0.6 * (1 - data[i + 3] / 255);
  };
  it('felt-tip takes from the paper what it does not let through', () => {
    const q = ink([255, 128, 26, 255], true);
    [255, 128, 26].forEach((v, c) => expect(over(q, c)).toBeCloseTo(0.6 * (v / 255) ** 2.2, 2));
  });
  it('half a crayon mark over paper looks as the app mixes it', () => {
    const enc = (v: number): number => 1.055 * v ** (1 / 2.4) - 0.055;
    // a grey of 20 at half cover, premultiplied
    expect(enc(over(ink([10, 10, 10, 128], false), 1))).toBeCloseTo((0.5 * 20) / 255 + 0.5 * enc(0.6), 1);
  });
});
