/**
 * Which of the small stand-ins (shaders/pieceSmall.ts) are made at every start, which only for a card that needs it, and whether a card can be drawn with them alone while the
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
/** The card's own sheet, wrinkled or not, with nothing around it: only asked for by a card that has such a sheet (Kindergarten, Matisse, Victorian). */
export const WRINKLED_SHEET = of('wrinkled');

/** The stand-in that the card's sheet can be drawn with, null: only the whole program will do. */
export function sheetNeeds(p: Project): 'flat' | 'wrinkled' | null {
  const paper = cardPaperOf(p);
  if (layoutOf(p).surround !== 'none' || paper.clearFilm || paper.type === 'foil' || getPaperSurface(paper.type).crinkle) return null;
  return paper.wrinkle > 0 ? 'wrinkled' : 'flat';
}

/**
 * A card with nothing on it: its sheet (CARD_SHEET or WRINKLED_SHEET), the light, the camera and the mat it lies on are all there is to
 * draw, so of the programs of a start only those of Renderer's BARE are waited for. When in doubt: not bare. `S`: zoom x dpr (above 1 the
 * card is put on the screen another way).
 */
export function bareCard(p: Project, beside: readonly Layer[] = [], S = 0): boolean {
  return !p.layers.length && !beside.length && !(S > 1) && sheetNeeds(p) !== null && !p.background.imageAssetId && !p.background.shape && p.background.edge !== 'torn' &&
    !p.peels?.length && !p.burn && !p.spill && !p.pinches && !p.crease;
}

/** Pieces cut with a craft knife: only asked for by a card that has such pieces (Diorama, Silhouette). */
export const KNIFE_PIECE = smallPieces(TOOL_ID.knife).find((s) => s.name.startsWith('render-piece-extras'))!;
/** The cutting tools there is a stand-in for. */
export type SmallTool = 'scissors' | 'knife';

/** The stand-ins that the card's pieces are drawn with, by tool (none: it has no pieces), or 'whole': only the whole program will do. */
export function piecesNeed(p: Project, beside: readonly Layer[] = []): ReadonlySet<SmallTool> | 'whole' {
  const need = new Set<SmallTool>();
  const style = getStyle(p.styleId);
  for (const l of [...p.layers, ...beside]) {
    if (l.kind === 'tape' || l.kind === 'glue' || l.kind === 'glitter') continue;
    if (l.kind === 'craft') return 'whole';
    const look = resolveLook(p, l, style), { tool } = look.cut;
    if ((tool !== 'scissors' && tool !== 'knife') || look.paper.clearFilm) return 'whole';
    need.add(tool);
  }
  return need;
}
