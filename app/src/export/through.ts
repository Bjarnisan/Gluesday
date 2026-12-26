/**
 * A saved picture of the front or the back of a card that opens shows, through a hole, the next page: as the Standard view does
 * (burn/underPage.ts). Such a page is exported as a card of its own, which no longer knows the others; so the export notes on it where
 * it came from, and the render is given the picture of what lies behind.
 */
import type { PageId } from '../model/pages';
import type { Project } from '../model/types';
import type { RenderInput } from '../render/contracts';

/** (a symbol: copies of the page keep it, a saved file never has it) */
const THROUGH = Symbol('through');
type Through = Project & { [THROUGH]?: { whole: Project; page: PageId } };

/** `one`: a page of `whole` on its own (pageProject). The same object when nothing can be seen through it. */
export function throughHoles(one: Project, whole: Project, page: PageId): Project {
  if ((page !== 'front' && page !== 'back') || !(one.burn || one.pokes)) return one;
  return { ...one, [THROUGH]: { whole, page } } as Through;
}

/** What to add to the render of such a page, `widthPx` wide in the file; undefined: nothing. */
export async function behindEdit(p: Project, widthPx: number): Promise<((input: RenderInput) => RenderInput) | undefined> {
  const through = (p as Through)[THROUGH];
  if (!through) return undefined;
  const image = await (await import('../burn/underPage')).pictureBehind(through.whole, through.page, widthPx);
  return image ? (input) => ({ ...input, underImage: image }) : undefined;
}
