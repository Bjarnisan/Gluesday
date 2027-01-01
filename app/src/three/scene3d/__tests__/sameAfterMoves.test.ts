/**
 * The scene depends on the card alone, not on what was done before: pieces on hot glue are moved about and put back, and every mesh is
 * what a program just started makes of the same card, bit for bit. The hot glue is worked out as in the browser: asked for in workers,
 * quick first, slow after a quiet moment, the card built again whenever more has come. The workers' own code runs in this thread (inPage.ts).
 */
import { afterAll, describe, expect, it } from 'vitest';
import type { GlueLayer, Project, ShapeLayer } from '../../../model/types';
import type { Scene3D } from '..';
import { differs, ended, soon, started, waiting, work, type Program } from './inPage';

afterAll(ended);

type Place = { x: number; y: number; r?: number };
type Places = Record<string, Place>;
/** Shares of the card's size; under, low, on: a sheet the glue runs over the edge of, one between the two lines, and one on both. */
const HOME: Places = { under: { x: 0.35, y: 0.4 }, low: { x: 0.62, y: 0.5, r: 0.2 }, on: { x: 0.5, y: 0.46, r: 0.3015 } };
const ORDER = ['under', 'line', 'low', 'cross', 'on'];
const LINES: Record<string, [number, number][]> = { line: [[0.25, 0.42], [0.5, 0.44], [0.75, 0.42]], cross: [[0.44, 0.34], [0.5, 0.46], [0.47, 0.58]] };

function card(w: Program, places: Places, order: readonly string[]): Project {
  w.setSeededRandom(1);
  const p = w.createProject({ dpi: 100 });
  // (half as wide and high as a card is: whether it is the same again does not go by its size)
  p.canvas = { ...p.canvas, widthPx: Math.round(p.canvas.widthPx / 2), heightPx: Math.round(p.canvas.heightPx / 2) };
  const { widthPx: W, heightPx: H } = p.canvas;
  p.id = 'same';
  p.background = { ...p.background, overEdge: 'out' };
  p.layers = order.map((id) => {
    if (LINES[id]) {
      const l: GlueLayer = w.createGlueLayer(p);
      return { ...l, id, seed: id.length, glue: 'hot-glue', laid: w.glueLaid('hot-glue', 0.5), strokes: [{ widthMm: 4, points: LINES[id].map(([x, y]) => [x * W, y * H]) }] } as GlueLayer;
    }
    const l = w.createShapeLayer(p, 'rect', '#c03028') as ShapeLayer, at = places[id];
    return { ...l, id, seed: 10 + id.length, width: 0.2 * W, height: 0.15 * W, transform: { ...l.transform, x: at.x * W, y: at.y * H, scale: 1, rotation: at.r ?? 0 } };
  });
  w.setSeededRandom(null);
  return p;
}
/** The card with its pieces elsewhere, as the store changes it: what stays is the very same object. */
function moved(w: Program, was: Project, places: Places, order: readonly string[]): Project {
  const old = new Map(was.layers.map((l) => [l.id, l]));
  return { ...was, layers: card(w, places, order).layers.map((l) => {
    const o = old.get(l.id)!, t = o.transform;
    return t.x === l.transform.x && t.y === l.transform.y && t.rotation === l.transform.rotation ? o : { ...o, transform: l.transform };
  }) };
}

/** A hand rests there with the pieces and goes on (ThreeRenderer.restAt): the glue is asked for, nothing is built. */
async function rest(w: Program, p: Project): Promise<void> {
  work.held = true;
  w.builder.hotGlue(w.engine.renderInput(p));
  do await soon(); while (work.busy);
  work.held = false;
}
/** Let go there, and built again whenever more has come, until nothing is on its way (ThreeRenderer.heldScene, rebuilt). */
async function letGo(w: Program, p: Project) {
  for (const l of p.layers) await w.engine.builder.ensure(p, l);
  for (const go of waiting.splice(0)) go();
  const input = w.engine.renderInput(p), ids = p.layers.map((l) => l.id), fields = w.glueStats.fields;
  let later = false, gen = -1, builds = 0, scene: Scene3D;
  w.builder.hotGlue(input);
  do {
    if (gen !== w.cache.hotSimGeneration()) {
      gen = w.cache.hotSimGeneration();
      later = false;
      scene = w.builder.build(input, { later: () => (later = true) });
      builds++;
    }
    await soon();
  } while (later || work.busy || gen !== w.cache.hotSimGeneration() || w.cache.slowShapePending(ids));
  return { scene: scene!, builds, fields: w.glueStats.fields - fields };
}

/** What a program just started makes of the card as it is now. */
async function anew(p: Project): Promise<Scene3D> {
  return (await letGo(await started(), structuredClone(p))).scene;
}

describe('a card with hot glue after its pieces were moved', { timeout: 240000 }, () => {
  it('and put back after many places is the card just opened, mesh for mesh', async () => {
    const w = await started();
    let p = card(w, HOME, ORDER);
    const first = (await letGo(w, p)).scene;
    expect(first.solids.filter((s) => s.kind === 'glue').length, 'glue there').toBeGreaterThan(1);
    // (once, and straight back: all of it is still there, and nothing is made in the background)
    p = moved(w, p, { ...HOME, on: { x: 0.52, y: 0.46, r: 0.3 } }, ORDER);
    expect(differs((await letGo(w, p)).scene, first), 'moved, it is another').not.toBe('');
    p = moved(w, p, HOME, ORDER);
    const back = await letGo(w, p);
    expect(differs(back.scene, first), 'put back').toBe('');
    expect([back.builds, back.fields], 'one build, each line of glue once').toEqual([1, 2]);
    // (more places than pressed glue is kept for, over the edge of the card and in another order too)
    for (let n = 1; n <= 7; n++) (p = moved(w, p, { ...HOME, on: { x: 0.5 + 0.01 * n, y: 0.47, r: 0.3 } }, ORDER)), await letGo(w, p);
    p = moved(w, p, { ...HOME, low: { x: 1.02, y: 0.5 } }, ORDER);
    await letGo(w, p);
    p = moved(w, p, HOME, ['low', 'line', 'under', 'cross', 'on']);
    await letGo(w, p);
    p = moved(w, p, HOME, ORDER);
    expect(differs((await letGo(w, p)).scene, first), 'put back after many places').toBe('');
    expect(differs(first, await anew(p)), 'and as a program just started makes it').toBe('');
  });

  it('and turned a sixth of a degree is that card, not the one before', async () => {
    const w = await started();
    let p = card(w, HOME, ORDER);
    await letGo(w, p);
    p = moved(w, p, { ...HOME, on: { ...HOME.on, r: 0.3045 } }, ORDER);
    expect(differs((await letGo(w, p)).scene, await anew(p))).toBe('');
  });

  it('and let go where the hand had rested before is the card just opened with them there', async () => {
    const w = await started(), there: Places = { ...HOME, on: { x: 0.52, y: 0.46, r: 0.3 } };
    let p = card(w, HOME, ORDER);
    await letGo(w, p);
    for (let n = 1; n <= 4; n++) (p = moved(w, p, { ...HOME, on: { x: 0.5 + 0.01 * n, y: 0.47, r: 0.3 } }, ORDER)), await letGo(w, p);
    // (a rest there, one at home, whose glue has settled, and one there again)
    for (const at of [there, HOME, there]) await rest(w, moved(w, p, at, ORDER));
    p = moved(w, p, there, ORDER);
    expect(differs((await letGo(w, p)).scene, await anew(p))).toBe('');
  });
});
