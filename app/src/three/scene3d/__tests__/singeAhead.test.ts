/** A burnt piece is browned by a worker as soon as it is built (ThreeRenderer.layerBuilt): the same bits as the scene makes itself, and the scene takes them and does not do it again. */
import { expect, it } from 'vitest';
import { InProcessWorker } from '../../../build/__tests__/fakeWorker';
import { LayerBuilder } from '../../../build/builder';
import { PieceWorkerPool } from '../../../build/worker/pool';
import { askFire } from '../../../burn/ask';
import { layerMatrix } from '../../../engine/Engine';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Layer, Project } from '../../../model/types';
import type { RenderInput } from '../../../render/contracts';
import { computeLight } from '../../../render/light';
import { mat3Mul, mat3Translate } from '../../../render/glkit';
import { singeAsk, SceneBuilder } from '..';

/** Nothing of one is known of the other: the pieces are built anew, with another seed in their name. */
async function card(seed: number, x = 0.5): Promise<{ input: RenderInput; ppm: number; asks: NonNullable<ReturnType<typeof singeAsk>>[] }> {
  const p = { ...createProject({ dpi: 60 }), id: 'one card', burnedAs: 3 } as Project, l = { ...createShapeLayer(p, 'rect', '#d8b070'), id: 'l', seed, width: 120, height: 90 } as Layer;
  l.look = { ...l.look, cut: { ...l.look.cut, tool: 'burned' } } as Layer['look'];
  l.transform = { ...l.transform, x: x * p.canvas.widthPx, rotation: 0.3 };
  p.layers = [l];
  const built = (await new LayerBuilder({ workers: false }).ensure(p, l))!, ppm = p.canvas.dpi / 25.4, m = layerMatrix(l, built);
  const input = { project: p, layers: [{ layer: l, built, baseHeightMm: 0, elevationMm: 0, layerMatrix: m }], style: undefined } as unknown as RenderInput;
  return { input, ppm, asks: built.pieces.flatMap((q) => singeAsk(q, mat3Mul(m, mat3Translate(q.x, q.y)), ppm) ?? []) };
}
const albedo = ({ input }: Awaited<ReturnType<typeof card>>): Uint8ClampedArray =>
  new SceneBuilder().build(input, { light: computeLight(input.project) }).sheets.find((s) => s.layerId === 'l' && s.kind === 'paper')!.material.albedo!.data as Uint8ClampedArray;

it('made by a worker it is the same, and is in the scene then', async () => {
  const own = await card(5), here = albedo(own);
  expect(own.asks).toHaveLength(1);
  // (the same card once more, as if it were another: only the name of the piece differs)
  const c = await card(5);
  for (const q of c.input.layers[0].built!.pieces) q.version += ' again';
  const q = singeAsk(c.input.layers[0].built!.pieces[0], mat3Mul(c.input.layers[0].layerMatrix, mat3Translate(c.input.layers[0].built!.pieces[0].x, c.input.layers[0].built!.pieces[0].y)), c.ppm)!;
  const pool = new PieceWorkerPool(1, () => new InProcessWorker() as unknown as Worker);
  const made = await askFire<'singe'>({ what: 'singe', piece: q.ask }, { signal: new AbortController().signal, pool });
  expect(made).toEqual(here);
  expect(made).not.toEqual(c.input.layers[0].built!.pieces[0].albedo.data);
  q.came(made);
  expect(albedo(c)).toBe(made);
  // (known now: nobody is asked again)
  expect(singeAsk(c.input.layers[0].built!.pieces[0], mat3Mul(c.input.layers[0].layerMatrix, mat3Translate(c.input.layers[0].built!.pieces[0].x, c.input.layers[0].built!.pieces[0].y)), c.ppm)).toBeNull();
});

it('of a piece that lies elsewhere by then it is not taken', async () => {
  const c = await card(6), marked = new Uint8ClampedArray(c.asks[0].ask.data.length);
  c.asks[0].came(marked);
  const m = (await card(6, 0.3)).input;
  expect(albedo({ ...c, input: m })).not.toBe(marked);
});
