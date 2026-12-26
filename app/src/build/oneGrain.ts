/**
 * One grain angle per piece (PAP-35; pieces made from now on, drawV 6: PaperParams.oneGrain). The cut takes the grain from the
 * sheet's seed, but the views took it from the layer id, so shapes and lettering tore along one way and showed their paper's
 * grain another. Here the source is given the angle the cut would take anyway (the cut does not change), and the built piece
 * carries it to every view (render/paperGrainAngle.ts). Pictures and a layer's own grain angle already join the two.
 */
import { seedGrainAngle } from '../model/grain';
import type { PieceSource } from './types';

/** Sets each source's grain and returns it by piece key, for the pieces built from them. */
export function joinGrain(sources: PieceSource[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of sources) out.set(s.key, (s.grainAngle ??= seedGrainAngle(s.paperSeed ?? s.seed)));
  return out;
}
