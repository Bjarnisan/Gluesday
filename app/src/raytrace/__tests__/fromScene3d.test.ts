/** The card's 3D scene as the tracer gets it: right way up, right colours, right light. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import type { ShapeLayer } from '../../model/types';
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
