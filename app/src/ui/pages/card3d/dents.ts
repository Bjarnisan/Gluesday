/**
 * Creases and puckers put on a folding card (CUT-227), for the card as it stands or lies half open: a panel is one board with a page on either
 * side, so a ridge on one page is a valley on the other. The page scenes are made on a flat card; the book gives panels, pieces and all that lies
 * on a page the same heights (book.ts liftOf), so nothing comes apart. Pure.
 */
import { OTHER_FACE, otherFaceAxis, PAGE_IDS, type FoldKind, type PageId } from '../../../model/pages';
import { SAME_WAY, sameSpot, type Folded } from '../../../model/foldCreases';
import { foldedAt } from '../../../model/foldShape';
import type { Project } from '../../../model/types';
import { cardPinches } from '../../../sheet/card';
import type { PinchShape } from '../../../sheet/pinch';
import { hashSeed } from '../../../util/random';

/** Heights of a page's face, mm, at a spot of it (mm, y up). `beside`: near the card's own fold, those of the leaf that the spot is on, carried on past the fold. */
export interface DentZ {
  (x: number, y: number): number;
  beside?(x: number, y: number): (x: number, y: number) => number;
}
/** Less than this beyond the fold is on it, mm (rounding). */
export const ON_FOLD_MM = 1e-4;

export interface PageDent {
  /** New for every change of what is on either side of the panel. */
  key: string;
  /** How far the page's face stands out of the flat panel, mm, at a spot of the page (mm, y up: 0..-H). */
  z: DentZ;
  /** Close enough to a ridge to need fine triangles. */
  near(x: number, y: number): boolean;
  /** The same without what the two leaves of the shut card have in common (model/foldCreases.ts): what keeps them apart. */
  apart(x: number, y: number): number;
  /**
   * Creases go over the fold here: how far out the face stands by those alone. `shut`: those of the shut card. Shut the leaves look the same way: what is out on
   * this face is in on the page across. `both` is what they have in common at the fold, the mean of the two, out along this face. `open`: those of the card
   * lying open, out on both pages.
   */
  atFold?: { shut(x: number, y: number): number; both(x: number, y: number): number; open(x: number, y: number): number };
}

/** A crease placed before they went through both leaves (Pinch.across): it has run out this far before it, mm. */
const FADES_MM = 6;

/** By page; undefined: no page has any. */
export function pageDents(of: Record<PageId, Project>, fold: FoldKind, W: number, H: number): Partial<Record<PageId, PageDent>> | undefined {
  const shapes = {} as Record<PageId, PinchShape | null>, goes = {} as Record<PageId, PinchShape | null>, runs = {} as Record<PageId, PinchShape | null>;
  // (those that run out before the fold, those that go through both leaves of the shut card, and those that run over the fold of the open one. Only the ridges: the valleys of a page are the ridges of its other face)
  for (const page of PAGE_IDS) (shapes[page] = cardPinches(of[page], (q) => !q.across)), (goes[page] = cardPinches(of[page], (q) => !!q.across && !q.seen?.dip && !q.seen?.open, true)), (runs[page] = cardPinches(of[page], (q) => !!q.seen?.open && !q.seen.dip));
  if (!PAGE_IDS.some((p) => shapes[p] ?? goes[p] ?? runs[p])) return undefined;
  const out: Partial<Record<PageId, PageDent>> = {};
  // (a spot of a page as the other face of its leaf has it; mm, y up)
  const behind = (page: PageId, x: number, y: number): [number, number] => (otherFaceAxis(fold, page) === 'y' ? [x, -H - y] : [W - x, y]);
  const sheet: Folded = { top: fold === 'top', W, H, ...foldedAt(of.front), over: (page, x, y) => { const [u, v] = behind(page, x, -y); return [u, -v]; } };
  const outBy = (of: typeof goes) => (page: PageId, x: number, y: number): number => { const other = OTHER_FACE[page], [ox, oy] = behind(page, x, y); return (of[page]?.z(x, -y) ?? 0) - (of[other]?.z(ox, -oy) ?? 0); };
  const leafOut = outBy(goes), openOut = outBy(runs);
  // (beyond the fold, where that runs through the page, the board is the other leaf's: what is out on the one is in on the other)
  const beyond = (page: PageId, x: number, y: number): [number, number] | null => {
    const [u, v] = sameSpot(sheet, page, 'inside-right', x, -y, false), s = fold === 'top' ? v - sheet.off - sheet.slope * (u - W / 2) : u - sheet.off - sheet.slope * (v - H / 2);
    if (page === 'inside-right' || page === 'back' ? s >= -ON_FOLD_MM : s <= ON_FOLD_MM) return null;
    const q = sameSpot(sheet, page, page, x, -y, true);
    return [q[0], -q[1]];
  };
  for (const page of PAGE_IDS) {
    const other = OTHER_FACE[page], own = shapes[page], its = shapes[other], ownOver = goes[page], itsOver = goes[other], ownRuns = runs[page], itsRuns = runs[other], turns = !!(ownOver ?? itsOver), straight = !!(ownRuns ?? itsRuns), cross = turns || straight;
    if (!own && !its && !cross) continue;
    // (the same spot of the board, as the other page has it)
    const over = (x: number, y: number): [number, number] => behind(page, x, y);
    const fromFold = fold === 'top' ? (page === 'inside-left' ? (_: number, y: number) => H + y : (_: number, y: number) => -y) : page === 'inside-left' || page === 'back' ? (x: number) => W - x : (x: number) => x;
    const twin = SAME_WAY[page], here = (x: number, y: number): number => leafOut(page, x, y), there = (x: number, y: number): number => { const q = sameSpot(sheet, page, page, x, -y, true); return -leafOut(page, q[0], -q[1]); };
    const apart = (x: number, y: number): number => {
      const k = Math.min(1, Math.max(0, fromFold(x, y) / FADES_MM)), z = straight ? openOut(page, x, y) : 0;
      if (!k || !(own ?? its)) return z;
      const [ox, oy] = over(x, y);
      return z + k * k * (3 - 2 * k) * ((own?.z(x, -y) ?? 0) - (its?.z(ox, -oy) ?? 0));
    };
    const at = (through: (x: number, y: number) => number) => (x: number, y: number): number => through(x, y) + apart(x, y);
    const onHere = at(here), onThere = at(there), z: DentZ = turns ? (x, y) => (beyond(page, x, y) ? onThere : onHere)(x, y) : apart;
    if (turns) z.beside = (x, y) => (beyond(page, x, y) ? onThere : onHere);
    const both = (x: number, y: number): number => (leafOut(page, x, y) + ((q) => leafOut(twin, q[0], -q[1]))(sameSpot(sheet, page, twin, x, -y))) / 2, none = (): number => 0;
    out[page] = {
      ...(cross ? { atFold: { shut: turns ? here : none, both: turns ? both : none, open: straight ? (x: number, y: number) => openOut(page, x, y) : none } } : {}),
      key: `dented ${hashSeed(JSON.stringify([of[page].pinches, of[other].pinches]))}`,
      z, apart,
      near(x, y) {
        const [ox, oy] = over(x, y), q = turns && beyond(page, x, y);
        if (q) { const [bx, by] = over(q[0], q[1]); if (ownOver?.near(q[0], -q[1]) || itsOver?.near(bx, -by)) return true; }
        return !!(own?.near(x, -y) || its?.near(ox, -oy) || ownOver?.near(x, -y) || itsOver?.near(ox, -oy) || ownRuns?.near(x, -y) || itsRuns?.near(ox, -oy));
      },
    };
  }
  return out;
}
