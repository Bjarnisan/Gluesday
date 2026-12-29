/**
 * Which of the small stand-ins (shaders/pieceSmall.ts) are made at every start, and whether a card can be drawn with them alone while the
 * whole piece program is still being made (Renderer.stillFor). The draw itself looks at the values (PieceBridge.settle); this says it
 * beforehand, so that a card is shown whole or not yet. When in doubt: not yet.
 */
import { cardPaperOf, resolveLook } from '../model/look';
import { getPaperSurface } from '../model/papers';
import { getStyle } from '../model/styles';
import type { Layer, Project } from '../model/types';
import { layoutOf } from './capture/caps';
import { smallPieces, type SmallPiece } from './shaders/pieceSmall';
import { TOOL_ID } from './util';

const of = (kind: string): SmallPiece => smallPieces(TOOL_ID.scissors).find((s) => s.name.startsWith(`render-piece-${kind}`))!;
/** The card's own flat sheet with nothing around it, and a piece cut with scissors (nearly all are). */
export const CARD_SHEET = of('card'), CUT_PIECE = of('extras');

/** The card's sheet needs nothing that CARD_SHEET leaves out. */
export function plainSheet(p: Project): boolean {
  const paper = cardPaperOf(p);
  return layoutOf(p).surround === 'none' && !(paper.wrinkle > 0) && !paper.clearFilm && paper.type !== 'foil' && !getPaperSurface(paper.type).crinkle;
}

/** What the card's pieces are drawn with: nothing (it has none), the stand-in, or only the whole program. */
export function piecesNeed(p: Project, beside: readonly Layer[] = []): 'nothing' | 'cut' | 'whole' {
  let need: 'nothing' | 'cut' = 'nothing';
  const style = getStyle(p.styleId);
  for (const l of [...p.layers, ...beside]) {
    if (l.kind === 'tape' || l.kind === 'glue' || l.kind === 'glitter') continue;
    if (l.kind === 'craft') return 'whole';
    const look = resolveLook(p, l, style);
    if (look.cut.tool !== 'scissors' || look.paper.clearFilm) return 'whole';
    need = 'cut';
  }
  return need;
}
