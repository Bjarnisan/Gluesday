/** Cards the fixtures share: one piece of every kind, with nothing changed from the style. */
import { createGlueLayer, createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../../../model/factory';
import type { Layer } from '../../../../model/types';
import { useStore } from '../../../../state/store';

export type PieceKind = 'image' | 'text' | 'shape' | 'tape' | 'glue';

/** Puts a card with one piece of every kind in the store and picks the given kinds. */
export function setCard(pick: readonly PieceKind[] = [], styleId = 'cutglue', change?: (layers: Record<PieceKind, Layer>) => void): Record<PieceKind, Layer> {
  const p = createProject({ styleId });
  const layers: Record<PieceKind, Layer> = {
    image: createImageLayer(p, { sourceAssetId: 'a_src', maskAssetId: 'a_mask', crop: { x: 0, y: 0, w: 800, h: 600 }, name: 'Tree' }),
    text: createTextLayer(p, 'NOEL'),
    shape: createShapeLayer(p, 'star'),
    tape: createTapeLayer(p, 300, 300),
    glue: createGlueLayer(p),
  };
  // new pieces land a little crooked at random: straight ones, so two renders can be compared
  for (const l of Object.values(layers)) l.transform.rotation = 0;
  change?.(layers);
  useStore.getState().setProject({ ...p, layers: Object.values(layers) }, { resetHistory: true });
  useStore.getState().select(pick.map((k) => layers[k].id));
  return layers;
}
