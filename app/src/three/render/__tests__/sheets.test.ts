import { describe, expect, it } from 'vitest';
import { getPaperType } from '../../../model/papers';
import { createPaperMaterials } from '../../material';
import { facesDown, throughOf } from '../sheets';

const front = (id: string, sheetColor?: string, thicknessMm?: number) => createPaperMaterials({ paper: getPaperType(id as never), seed: 1, sheetColor, thicknessMm }).front;

describe('light through thin paper', () => {
  it('thick paper lets nothing through', () => {
    for (const id of ['cardboard', 'foil', 'glitter']) expect(throughOf(front(id)), id).toBeUndefined();
  });

  it('white tissue lets a good part through, evenly; yellow tissue lets yellow through', () => {
    const [r, , b] = throughOf(front('tissue', '#ffffff'))!.toArray();
    expect(r).toBeGreaterThan(0.3);
    expect(r).toBeLessThan(0.8);
    expect(b).toBeCloseTo(r, 3);
    const y = throughOf(front('tissue', '#f2d648'))!.toArray();
    expect(y[0]).toBeGreaterThan(0.8 * r);
    expect(y[2]).toBeLessThan(0.3 * y[0]);
  });

  it('two sheets thick lets less through', () => {
    const one = getPaperType('tissue' as never).thicknessMm;
    expect(throughOf(front('tissue', '#ffffff', 2 * one))!.r).toBeLessThan(0.8 * throughOf(front('tissue', '#ffffff', one))!.r);
  });
});

describe('the card goes to the graphics card on its own (docs/research/stray-texture)', () => {
  it('its draw is flushed before the pieces on it are drawn; a piece is not', async () => {
    const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
    if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
    const [E, { SheetSet }, { SampledLights }, { buildScene3D }, { createProject, createShapeLayer }] = await Promise.all([
      import('../../../engine/Engine'), import('../sheets'), import('../lighting'), import('../../scene3d'), import('../../../model/factory'),
    ]);
    E.engine.builder.setWorkers(false);
    const p = createProject({ dpi: 100 }), l = createShapeLayer(p, 'rect', '#b48c64');
    p.layers = [l];
    await E.engine.builder.ensure(p, l);
    const set = new SheetSet(new SampledLights().u);
    set.sync(buildScene3D(E.engine.renderInput(p)), new Map(), p);
    const meshes = set.group.children as import('three').Mesh[];
    let flushes = 0;
    const r = { getContext: () => ({ flush: () => flushes++ }) } as unknown as import('three').WebGLRenderer;
    const draw = (m: import('three').Mesh) => m.onAfterRender(r, null as never, null as never, m.geometry, m.material as never, null as never);
    const [card, ...pieces] = meshes;
    expect(pieces.length).toBeGreaterThan(0);
    draw(card);
    expect(flushes).toBe(1);
    for (const m of pieces) draw(m);
    expect(flushes).toBe(1);
    set.dispose();
  }, 60000);
});

describe('what faces down gives no pixel from above (SheetSet.hideDown)', () => {
  // two triangles of a unit square at z = 0: counter-clockwise from above (facing up), and the same turned over
  const pos = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0];
  const up = [0, 1, 2, 0, 2, 3], down = [0, 2, 1, 0, 3, 2];
  it('a part all turned over faces down; one triangle facing up keeps the part', () => {
    expect(facesDown(pos, down, 0, 6)).toBe(true);
    expect(facesDown(pos, up, 0, 6)).toBe(false);
    expect(facesDown(pos, [...down.slice(0, 3), ...up.slice(3)], 0, 6)).toBe(false);
    // (only its own range counts)
    expect(facesDown(pos, [...up, ...down], 6, 6)).toBe(true);
  });
  it('edge-on, or so nearly that the chip may round it the other way, keeps the part', () => {
    expect(facesDown([0, 0, 0, 1, 0, 0, 2, 0, 1], [0, 2, 1], 0, 3)).toBe(false);
    expect(facesDown([0, 0, 0, 1, 0, 0, 1, 1e-9, 0], [0, 2, 1], 0, 3)).toBe(false);
  });
});
