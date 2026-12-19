/** The scene the simulation is told about (sceneInput.ts) and the stub simulation's contract (sim/stub.ts). */
import { describe, expect, it } from 'vitest';
import { createGlueLayer, createProject } from '../../model/factory';
import { mat3Identity, mat3Translate } from '../../render/glkit';
import type { GlueLayer, Layer, Project } from '../../model/types';
import { buildSimScene, GLUE_GRAB, sceneHasGlue, type BuiltLike } from '../sceneInput';
import { depositIdOf, looseCountOf, runBlow, runPour, type PourAction, type SimScene } from '../sim/stub';
import { DEPOSIT_ID_RE } from '../model';

function glue(p: Project, type: GlueLayer['glue'], pts: [number, number][], widthMm = 8): GlueLayer {
  const g = createGlueLayer(p);
  g.glue = type;
  g.strokes = [{ points: pts, widthMm }];
  p.layers.push(g);
  return g;
}

const noBuilt = { latest: () => undefined, matrix: () => mat3Identity() };

describe('buildSimScene', () => {
  it('turns canvas px into card mm with the card dpi, and gives the card size in mm', () => {
    const p = createProject();
    const dpi = p.canvas.dpi;
    glue(p, 'pva', [[dpi, dpi], [2 * dpi, dpi]]);
    const s = buildSimScene(p, noBuilt);
    expect(s.widthMm).toBeCloseTo((p.canvas.widthPx * 25.4) / dpi, 6);
    expect(s.heightMm).toBeCloseTo((p.canvas.heightPx * 25.4) / dpi, 6);
    expect(s.glue).toHaveLength(1);
    expect(s.glue[0].grab).toBe(GLUE_GRAB.pva);
    expect(s.glue[0].strokes[0].points[0][0]).toBeCloseTo(25.4, 6);
    expect(s.glue[0].strokes[0].points[1][0]).toBeCloseTo(50.8, 6);
    expect(s.glue[0].strokes[0].widthMm).toBe(8);
  });

  it('applies the glue layer matrix and its scale to the width', () => {
    const p = createProject();
    const g = glue(p, 'pva', [[0, 0], [10, 0]], 6);
    g.transform = { ...g.transform, scale: 2 };
    const dpi = p.canvas.dpi;
    const s = buildSimScene(p, { latest: () => undefined, matrix: () => mat3Translate(dpi, 0) });
    expect(s.glue[0].strokes[0].points[0][0]).toBeCloseTo(25.4, 6);
    expect(s.glue[0].strokes[0].widthMm).toBe(12);
  });

  it('skips the gel glue, hot glue (it holds none), hidden glue and layers that are not glue', () => {
    const p = createProject();
    glue(p, 'glitter-glue', [[0, 0], [50, 0]]);
    glue(p, 'hot-glue', [[0, 0], [50, 0]]);
    const hidden = glue(p, 'pva', [[0, 0], [50, 0]]);
    hidden.visible = false;
    expect(sceneHasGlue(buildSimScene(p, noBuilt))).toBe(false);
    glue(p, 'glue-stick', [[0, 0], [50, 0]]);
    glue(p, 'spray', [[0, 0], [50, 0]]);
    const s = buildSimScene(p, noBuilt);
    expect(s.glue.map((g) => g.grab)).toEqual([GLUE_GRAB['glue-stick'], GLUE_GRAB.spray]);
    expect(sceneHasGlue(s)).toBe(true);
  });

  it('records the stack order, so a piece above the glue can cover it', () => {
    const p = createProject();
    glue(p, 'pva', [[0, 0], [50, 0]]); // order 0
    const star = { ...createGlueLayer(p), kind: 'shape' } as unknown as Layer;
    p.layers.push(star); // order 1
    const dpi = p.canvas.dpi;
    const built: BuiltLike = {
      pieces: [{ rings: [[[0, 0], [dpi, 0], [dpi, dpi], [0, dpi]]], paper: { id: 'card', thicknessMm: 0.3 }, elevationMm: 0.1 }],
    };
    const s = buildSimScene(p, { latest: (id) => (id === star.id ? built : undefined), matrix: () => mat3Identity() });
    expect(s.glue[0].order).toBe(0);
    expect(s.pieces).toHaveLength(1);
    expect(s.pieces[0].order).toBe(1);
    expect(s.pieces[0].stepMm).toBeCloseTo(0.4, 9);
    expect(s.pieces[0].paperId).toBe('card');
    expect(s.pieces[0].rings[0][2][0]).toBeCloseTo(25.4, 6);
  });

  it('a piece with no build yet is left out (the caller waits for the engine first)', () => {
    const p = createProject();
    p.layers.push({ ...(createGlueLayer(p) as unknown as Layer), kind: 'text' } as never);
    expect(buildSimScene(p, noBuilt).pieces).toEqual([]);
  });
});

describe('stub simulation', () => {
  const scene: SimScene = {
    widthMm: 105,
    heightMm: 148,
    glue: [{ order: 0, grab: 0.95, strokes: [{ points: [[20, 20], [60, 20]], widthMm: 8 }] }],
    pieces: [],
  };
  const pour = (over: Partial<PourAction> = {}): PourAction => ({ k: 'pour', seed: 9, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: [[20, 20], [60, 20]], skill: 0.5, ...over });

  it('ids are gd plus 16 hex, the same bytes the same id', async () => {
    const o = await runPour({ scene, deposit: null, inks: [], action: pour() });
    expect(depositIdOf(o.bytes)).toMatch(DEPOSIT_ID_RE);
    expect(depositIdOf(o.bytes)).toBe(depositIdOf(o.bytes.slice()));
    const o2 = await runPour({ scene, deposit: null, inks: [], action: pour({ amount: 3 }) });
    expect(depositIdOf(o2.bytes)).not.toBe(depositIdOf(o.bytes));
  });

  it('a pour along the glue sticks flakes and leaves loose ones; more Amount, more loose', async () => {
    const a = await runPour({ scene, deposit: null, inks: [], action: pour({ amount: 1 }) });
    const b = await runPour({ scene, deposit: null, inks: [], action: pour({ amount: 5 }) });
    expect(a.stats.held).toBeGreaterThan(0);
    expect(a.inks).toEqual(['gold']);
    expect(b.stats.stray).toBeGreaterThan(a.stats.stray);
    expect(looseCountOf(b.bytes)).toBe(b.stats.stray);
  });

  it('a pour far from the glue holds nothing, and Cover all glue reaches it all', async () => {
    const far = await runPour({ scene, deposit: null, inks: [], action: pour({ path: [[90, 130], [100, 140]] }) });
    expect(far.stats.held).toBe(0);
    expect(far.stats.stray).toBeGreaterThan(0);
    const all = await runPour({ scene, deposit: null, inks: [], action: pour({ path: null }) });
    expect(all.stats.held).toBeGreaterThan(0);
  });

  it('a second pour adds to the first; a second colour joins the order, at most eight', async () => {
    const a = await runPour({ scene, deposit: null, inks: [], action: pour() });
    const b = await runPour({ scene, deposit: a.bytes, inks: a.inks, action: pour({ ink: 'red' }) });
    expect(b.stats.held).toBeGreaterThan(a.stats.held);
    expect(b.inks).toEqual(['gold', 'red']);
  });

  it('a blow sends most loose flakes off the card, a harder one more, and the same input gives the same bytes', async () => {
    const a = await runPour({ scene, deposit: null, inks: [], action: pour({ amount: 4 }) });
    const gentle = await runBlow({ scene, deposit: a.bytes, inks: a.inks, action: { k: 'blow', seed: 3, strength: 'gentle', dirDeg: 0, skill: 0.5 } });
    const hard = await runBlow({ scene, deposit: a.bytes, inks: a.inks, action: { k: 'blow', seed: 3, strength: 'hard', dirDeg: 0, skill: 0.5 } });
    expect(gentle.stats.held).toBe(a.stats.held);
    expect(gentle.stats.stray).toBeLessThan(a.stats.stray);
    expect(hard.stats.stray).toBeLessThan(gentle.stats.stray);
    expect(gentle.stats.offCard).toBeGreaterThan(0);
    const again = await runBlow({ scene, deposit: a.bytes, inks: a.inks, action: { k: 'blow', seed: 3, strength: 'gentle', dirDeg: 0, skill: 0.5 } });
    expect(Array.from(again.bytes)).toEqual(Array.from(gentle.bytes));
  });

  it('looseCountOf is zero for no deposit and for bytes that are not one', () => {
    expect(looseCountOf(null)).toBe(0);
    expect(looseCountOf(new Uint8Array([1, 2, 3]))).toBe(0);
  });
});
