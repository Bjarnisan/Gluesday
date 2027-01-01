/**
 * Something put down near the burnt edge of a card in 3D paper: what holds that edge down is another then, and the edge, with the films of glue that lie on it,
 * is bent anew only where that is so (burntSheet.ts bentAnew). It is the same to the last bit as when all of it is, and it is a small part of the work.
 */
import { beforeAll, expect, it } from 'vitest';
import { engine } from '../../../engine/Engine';
import { createGlueLayer, createProject, createShapeLayer } from '../../../model/factory';
import type { GlueLayer, Layer, Project, ShapeLayer } from '../../../model/types';
import { counted } from '../../../util/__tests__/workOf';
import { setSeededRandom } from '../../../util/random';
import { distanceToSeeds } from '../../../geometry/edt';
import { SceneBuilder, type Scene3D } from '..';
import { edgeLift } from '../burntSheet';

(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame ??= () => 1;
beforeAll(() => engine.builder.setWorkers(false));

const K = 100 / 25.4;
/** A card of 70 x 80 mm cut with fire (at its lower left the free edge stands so steep that what the fire says of its slope is not asked), with glue from edge to edge and a piece at the edge, which stay, and a piece that is moved. */
const made = ((): Project => {
  setSeededRandom(1);
  const p = { ...createProject({ dpi: 100, sizeMm: { w: 70, h: 80 } }), id: 'held' };
  const piece = (id: string, x: number, y: number): Layer => { const l = createShapeLayer(p, 'rect', '#b03a2e') as ShapeLayer; return { ...l, id, seed: 31, width: 11 * K, height: 11 * K, transform: { ...l.transform, x: x * K, y: y * K, rotation: 0 } }; };
  const line: GlueLayer = { ...createGlueLayer(p), id: 'line', seed: 12, glue: 'glue-stick', strokes: [{ widthMm: 5, points: [[2 * K, 44 * K], [30 * K, 45 * K], [68 * K, 44 * K]] }] };
  const layers = [line, piece('stays', 62, 20), piece('it', 35, 30)];
  setSeededRandom(null);
  return { ...p, background: { ...p.background, edge: 'burned', overEdge: 'out' }, layers };
})();
/** That card with the middle of the piece at x, y (mm from the left and the top). */
const card = async (x: number, y: number) => {
  const p: Project = { ...made, layers: made.layers.map((l) => (l.id === 'it' ? { ...l, transform: { ...l.transform, x: x * K, y: y * K } } : l)) };
  for (const l of p.layers) await engine.builder.ensure(p, l);
  return engine.renderInput(p);
};
function differs(a: Scene3D, b: Scene3D): string[] {
  expect(a.sheets.map((s) => s.id)).toEqual(b.sheets.map((s) => s.id));
  return a.sheets.flatMap((s, n) => (['position', 'normal', 'index', 'uv'] as const).filter((k) => { const x = s.mesh[k], y = b.sheets[n].mesh[k]; return x.length !== y.length || x.some((v, i) => !Object.is(v, y[i])); }).map((k) => `${s.id} ${k}`));
}

it('along the edge, over the glue, round the corner and away again: what a builder makes that knows nothing', async () => {
  const one = new SceneBuilder(), edges = new Set<unknown>(), films = new Set<unknown>();
  for (const [x, y] of [[9, 30], [9, 30.2], [6, 44], [35, 30], [8, 73], [62, 20], [9, 30]]) {
    const input = await card(x, y), now = one.build(input);
    expect(differs(now, new SceneBuilder().build(input)), `${x} ${y}`).toEqual([]);
    edges.add(now.sheets[0].mesh);
    films.add(now.sheets.find((s) => s.layerId === 'line')!.mesh);
  }
  expect(edges.size).toBeGreaterThan(5);
  expect(films.size).toBeGreaterThan(2);
}, 60_000);

/** The lift of the edge of a sheet of 30 x 40 mm; square pieces with their lower left corners there hold it. */
const box = [0, 0, 30, 40] as const, edge = (x: number, y: number): number => Math.min(x, y, 30 - x, 40 - y);
const squares = (...at: [number, number][]): Float32Array[] => at.map(([x, y]) => Float32Array.from([x, y, x + 6, y, x + 6, y + 6, x, y, x + 6, y + 6, x, y + 6]));

it('what is glued on holds the edge flat next to it, and less and less up to 3.5 mm from it', () => {
  const free = edgeLift(edge, box, 2.6, '').lattice(), held = edgeLift(edge, box, 2.6, '', squares([1, 10], [20, 33])).lattice(), { w, h } = free;
  const on = Uint8Array.from({ length: w * h }, (_, k) => { const x = (k % w) / 2, y = Math.floor(k / w) / 2; return +((x >= 1 && x <= 7 && y >= 10 && y <= 16) || (x >= 20 && x <= 26 && y >= 33 && y <= 39)); }), far = distanceToSeeds(on, w, h);
  let less = 0;
  for (let k = 0; k < w * h; k++) {
    const t = Math.min(1, Math.max(0, (far[k] / 2 - 0.5) / 3)), share = t * t * (3 - 2 * t);
    expect(held.z[k]).toBeCloseTo(free.z[k] * share, 5);
    if (share > 0.9 && share < 1 && free.z[k] > 0.1) less++;
  }
  expect(less).toBeGreaterThan(3);
});

// (the last test of the file: util/__tests__/workOf.ts)
it('one piece moved near the edge is a small part of the work of the whole edge', async () => {
  const far = await card(35, 30), further = await card(36, 31), near = await card(9, 29), along = await card(9, 31);
  await counted(async () => ({ ...(await import('../index')), lift: (await import('../burntSheet')).edgeLift }), (m, workOf) => {
    const one = new m.SceneBuilder(), work = (i: typeof far): number => workOf(() => one.build(i));
    work(far);
    const clear = work(further);
    work(near);
    // (what it costs more than a piece moved where nothing burnt: 1.7 million when written, 9.1 when the whole edge was bent anew)
    expect(work(along) - clear).toBeLessThan(2.5e6);
    // (how it lifts where nothing holds it is found out once)
    const keep = {}, once = workOf(() => m.lift(edge, box, 2.6, '', squares([1, 10]), keep));
    expect(workOf(() => m.lift(edge, box, 2.6, '', squares([1, 11]), keep))).toBeLessThan(0.8 * once);
  });
}, 60_000);
