/**
 * The thread of a sewn piece as a layer of its own, laid right after the piece in the render input: every renderer, the
 * export and the candle then treat it as they treat any craft box thing. It exists nowhere in the project.
 * (Its own small file, so the engine does not load the sewing code for a card without thread.)
 */
import type { RenderLayer } from '../render/contracts';
import type { BuiltLayer } from '../build/types';
import type { CraftLayer } from '../model/types';

export const SEAM_ID = '~seam';

const made = new WeakMap<BuiltLayer, { layer: object; out: Pick<RenderLayer, 'layer' | 'built'> }>();

export function seamLayer(rl: RenderLayer): RenderLayer {
  const built = rl.built!;
  let m = made.get(built);
  if (!m || m.layer !== rl.layer) {
    const { id, name, visible, locked, transform, elevationMm, opacity, seed } = rl.layer;
    const layer: CraftLayer = { id: id + SEAM_ID, kind: 'craft', v: 1, craft: 'thread', name, visible, locked, transform, elevationMm, opacity, look: {}, seed, sizeMm: 0.85, color: '#b3262c' };
    m = { layer: rl.layer, out: { layer, built: { layerId: layer.id, buildScale: built.buildScale, pieces: [], craft: built.seam, version: `${built.version}${SEAM_ID}`, preview: built.preview } } };
    made.set(built, m);
  }
  return { ...rl, ...m.out };
}
