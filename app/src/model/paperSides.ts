/**
 * What a sheet shows at its cut edge and from behind: one rule for every view (Standard, 3D, ray traced, photo) and for whatever is folded,
 * hinged or lifted. Pure.
 *
 *   one plain colour, nothing printed on it   dyed all through: front, edge and back in that colour, tinted card too
 *   printed with a picture or a pattern       the paper type's own inside and back, white or cream; dyed paper: the sheet under the print
 *   foil, glitter, glossy photo, gift wrap,   a skin on a pale sheet: always the paper type's own inside and back
 *   magazine page (its colour is ink)
 *
 * The one exception: the cut edge of a piece of foil on a card with Project.foiledAs is metal, not pale (RND-231, three/scene3d/build.ts, render/Renderer.ts).
 */
import { getPaperType } from './papers';
import type { Background, PaperType, RGB } from './types';

export interface Sides<C> {
  /** The cut edge, and where the paper is torn open. */
  core: C;
  back: C;
}

const SKIN: ReadonlySet<string> = new Set(['foil', 'glitter', 'glossy-photo', 'wrapping', 'magazine']);
/** The colour is a skin on a sheet of another colour. */
export const hasSkin = (paper: PaperType): boolean => (paper.metallic ?? 0) > 0 || SKIN.has(paper.id);

/** Is it the colour of its front all through? `printed`: there is a picture or a pattern on it. */
export const colouredThrough = (paper: PaperType, printed: boolean): boolean => !hasSkin(paper) && (paper.dyedThrough || !printed);

/** `sheet`: the colour of the sheet itself, without what is printed on it. `of`: a paper type's colour in the caller's own numbers. */
export const sidesOf = <C>(paper: PaperType, sheet: C, printed: boolean, of: (hex: RGB) => C): Sides<C> =>
  colouredThrough(paper, printed) ? { core: sheet, back: sheet } : { core: of(paper.coreColor), back: of(paper.backColor) };

/** Edge and back of the card's own sheet. */
export function cardSides(bg: Pick<Background, 'paper' | 'color' | 'imageAssetId'>): Sides<RGB> {
  const paper = getPaperType(bg.paper.type), printed = !!bg.imageAssetId;
  return sidesOf(paper, printed ? bg.paper.tint ?? paper.baseColor : bg.color, printed, (hex) => hex);
}
