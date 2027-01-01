/**
 * How likely a corner of a glued piece is worn (CUT-211), for pieces with layer.handV 2 or 3; the shapes are in build/cornerPiece.ts.
 * A child's cut-paper card: about two bent tips in some thirty corners, so a corner is worn now and then, never every piece.
 */
import { handSkill } from './tasks';
import type { Layer, PieceLook, Project } from './types';

/** How often one corner is worn, per skill level (Daycare to God-like), on a card handled as usual. */
const OFTEN = [0.1, 0.08, 0.06, 0.02, 0];

/** `wear`: how much the piece was handled, 1 = as usual. */
export const wornChance = (skill: number, wear: number): number => {
  if (skill > 0.97 || !(wear > 0.05)) return 0;
  const t = 4 * Math.max(0, Math.min(1, skill)), i = Math.min(3, Math.floor(t));
  return (OFTEN[i] + (OFTEN[i + 1] - OFTEN[i]) * (t - i)) * Math.min(2, wear);
};

/** The chance for one corner of this layer's pieces; 0: none (every piece made before the mark, torn, sticker, snowflake). */
export function layerWornChance(project: Project, layer: Layer, look: PieceLook): number {
  if (layer.kind !== 'image' && layer.kind !== 'text' && layer.kind !== 'shape') return 0;
  if ((layer.handV !== 2 && layer.handV !== 3) || ('sticker' in layer && layer.sticker) || (layer.kind === 'shape' && layer.snow) || (layer.kind === 'text' && layer.written) || layer.fromDesk) return 0;
  // (of the card's Handling only whether it was handled at all: how much must not cut every piece anew while its slider is dragged)
  if (!((project.finish.handling ?? 0) > 0.01)) return 0;
  const wear = 1 + 2 * Math.min(1, Math.max(0, look.paper.wrinkle ?? 0));
  return Math.round(wornChance(handSkill(look, 'tidiness'), wear) * 200) / 200;
}

/** A knocked corner of this layer is pressed blunt; before, its tip was gone (build/cornerPiece.ts). */
export const pressedCorners = (layer: Layer): boolean => layer.handV === 3;
