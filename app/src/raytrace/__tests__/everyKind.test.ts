/**
 * Nothing on the card may be missing in the traced picture: everything on the card with one of every kind (harness/scenes/everyKind.ts,
 * where a new kind of layer is a compile error until it has a place) reaches the tracer as a sheet, a film or a solid.
 * That it also shows in the picture: scripts/raytrace-kinds.mjs.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { KINDS, everyKind } from '../../harness/scenes/everyKind';
import { INK } from '../../three/render/markLook';
import { SceneBuilder, type Ink3D, type Scene3D } from '../../three/scene3d';
import { cutFilm, inkFilm } from '../films';
import { fromScene3D } from '../fromScene3d';

// (the grain of the paper under the pens is baked on a canvas, which node has none of)
vi.mock('../../build/marks/tooth', () => ({ paperData: () => ({ tile: Uint8Array.from({ length: 4 << 20 }, (_, i) => 128 + 90 * Math.sin(i / 23) * Math.cos(i / 9001)), warp: new Uint8Array(1024).fill(128) }), toothSampler: () => (x: number, y: number, o: { tooth: number }) => void (o.tooth = Math.sin(40 * x) * Math.cos(40 * y)) }));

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
  let all: number | undefined;
  it.each(Object.values(KINDS).flat().map((s) => s.id))('%s', (id) => {
    const not = (q: { layerId: string | null }): boolean => q.layerId !== id;
    const without = { ...scene, sheets: scene.sheets.filter(not), solids: scene.solids.filter(not), inks: scene.inks.filter(not) };
    expect((all ??= triangles(scene))).toBeGreaterThan(triangles(without));
  });
});

describe('many strokes in one place', () => {
  it.each([true, false])('no two that cross share a height, or a ray would meet only one of them (felt-tip: %s)', (felt) => {
    const one = scene.inks.find((q) => q.piece.ink!.multiply === felt)!, name = felt ? 'ink-felt' : 'ink-wax';
    const rt = fromScene3D({ ...scene, inks: Array.from({ length: 40 }, () => one) }, { ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: 10, height: 10 }, seed: 1, films: new Map(), quality: 'photo' });
    const up = rt.meshes.filter((m) => rt.materials[m.material].matter === name).map((m) => m.positions[3 * m.indices[0] + 2]).sort((a, b) => a - b);
    expect(up).toHaveLength(40);
    for (let k = 1; k < up.length; k++) expect(up[k] - up[k - 1]).toBeGreaterThan(0.001);
    expect(up[39] - up[0]).toBeLessThan(0.15);
  });
});

describe('ink as a film', () => {
  const ink = (data: number[], multiply: boolean): Ink3D => ({ opacity: 1, under: [0.6, 0.6, 0.6], toUv: [1, 0, 0, -1, 0, 1], piece: { width: 1, height: 1, albedo: { data: Uint8ClampedArray.from(data) }, ink: { multiply, map: new Uint8ClampedArray(4) } } }) as unknown as Ink3D;
  const lin = (v: number): number => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  /** What shows over the paper of 0.6: the film's one painted texel (it has a clear one all round where there is room). */
  const over = (q: Ink3D, c: number): number => {
    const { data } = inkFilm(q)!.tex;
    let i = 0;
    while (data[i + 3] === 0) i += 4;
    return lin(data[i + c]) / (q.piece.ink!.multiply ? 1 : INK.gain) + 0.6 * (1 - data[i + 3] / 255);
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
  it('thick ink leans away from where it rises and shines where its map says; felt-tip is flat', () => {
    // 3 x 3 texels, all crayon, rising to the right (or downwards), as glossy as ink gets
    const ramp = (down: boolean, multiply = false): Ink3D => {
      const map = new Uint8ClampedArray(36), data = new Uint8ClampedArray(36).fill(200);
      for (let i = 0; i < 9; i++) map.set([60 * (down ? Math.floor(i / 3) : i % 3), 255, 0, 255], 4 * i);
      return { opacity: 1, under: [0.6, 0.6, 0.6], toUv: [1, 0, 0, -1, 0, 1], piece: { width: 3, height: 3, albedo: { data }, ink: { multiply, map } } } as unknown as Ink3D;
    };
    const mid = (q: Ink3D): number[] => [...inkFilm(q)!.skin!.data.slice(16, 20)];
    const right = mid(ramp(false)), down = mid(ramp(true));
    expect(right[0]).toBeLessThan(180);
    expect(right[1]).toBe(188);
    expect(down[0]).toBe(188);
    expect(down[1]).toBeLessThan(180); // (canvas axes: y down)
    expect(right[2]).toBeGreaterThan(0);
    expect(right[3] / 255).toBeCloseTo(INK.rough[1] ** 2, 2);
    expect(inkFilm(ramp(false, true))!.skin).toBeUndefined();
    // crayon and coloured pencil are a film: the same map leans them far less than a body of paint
    const dry = ramp(false);
    dry.piece.ink!.dry = true;
    expect(188 - mid(dry)[0]).toBeLessThan(0.4 * (188 - right[0]));
  });
});
