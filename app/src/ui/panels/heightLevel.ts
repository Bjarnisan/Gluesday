/**
 * Where the Height section of a piece shows (owner answer interface-height-simple): in the Simple view on DEPTH styles (the
 * 2.5D paper diorama and the other styles where a raised piece changes the picture), and only under All settings on flat
 * styles. It depends on the style, never on the skill. The same threshold folds the section on flat styles
 * (`defaultCollapsed`), so a style is either "depth" (open, in Simple) or "flat" (folded, All settings only).
 */
import type { ProjectStyle } from '../../model/types';
import type { SectionLevel } from '../level/levels';

/** A style with a depth scale below this is flat: raising a piece hardly shows. */
export const FLAT_DEPTH_BELOW = 0.5;

export function isDepthStyle(style: Pick<ProjectStyle, 'depthScale'>): boolean {
  return style.depthScale >= FLAT_DEPTH_BELOW;
}

/** The level of the Height section for a style: `simple` on depth styles, `all` on flat ones. */
export function heightSectionLevel(style: Pick<ProjectStyle, 'depthScale'>): SectionLevel {
  return isDepthStyle(style) ? 'simple' : 'all';
}
