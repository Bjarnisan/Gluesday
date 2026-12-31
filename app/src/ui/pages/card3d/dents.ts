/**
 * Creases and puckers put on a folding card (CUT-227), for the card as it stands or lies half open: a panel is one board with a page on either
 * side, so a ridge on one page is a valley on the other. The page scenes are made on a flat card; the book gives panels, pieces and all that lies
 * on a page the same heights (book.ts liftOf), so nothing comes apart. Pure.
 */
import { OTHER_FACE, otherFaceAxis, PAGE_IDS, type FoldKind, type PageId } from '../../../model/pages';
import type { Project } from '../../../model/types';
import { cardPinches } from '../../../sheet/card';
import type { PinchShape } from '../../../sheet/pinch';
import { hashSeed } from '../../../util/random';

export interface PageDent {
  /** New for every change of what is on either side of the panel. */
  key: string;
  /** How far the page's face stands out of the flat panel, mm, at a spot of the page (mm, y up: 0..-H). */
  z(x: number, y: number): number;
  /** Close enough to a ridge to need fine triangles. */
  near(x: number, y: number): boolean;
  /** Creases go over the fold here (model/foldCreases.ts): how far out the face stands by those alone. At the fold the page across says the same. */
  atFold?(x: number, y: number): number;
}

/** A crease placed before they went over the fold (Pinch.across): it has run out this far before it, mm. */
const FADES_MM = 6;

/** By page; undefined: no page has any. */
export function pageDents(of: Record<PageId, Project>, fold: FoldKind, W: number, H: number): Partial<Record<PageId, PageDent>> | undefined {
  const shapes = {} as Record<PageId, PinchShape | null>, goes = {} as Record<PageId, PinchShape | null>;
  // (those that run out before the fold, and those that go over it: the page across has the end of them among its own)
  for (const page of PAGE_IDS) (shapes[page] = cardPinches(of[page], (q) => !q.on)), (goes[page] = cardPinches(of[page], (q) => !!q.on));
  if (!PAGE_IDS.some((p) => shapes[p] ?? goes[p])) return undefined;
  const out: Partial<Record<PageId, PageDent>> = {};
  for (const page of PAGE_IDS) {
    const other = OTHER_FACE[page], own = shapes[page], its = shapes[other], ownOver = goes[page], itsOver = goes[other], cross = !!(ownOver ?? itsOver);
    if (!own && !its && !cross) continue;
    // (the same spot of the board, as the other page has it)
    const over = otherFaceAxis(fold, page) === 'y' ? (x: number, y: number): [number, number] => [x, -H - y] : (x: number, y: number): [number, number] => [W - x, y];
    const fromFold = fold === 'top' ? (page === 'inside-left' ? (_: number, y: number) => H + y : (_: number, y: number) => -y) : page === 'inside-left' || page === 'back' ? (x: number) => W - x : (x: number) => x;
    const whole = (x: number, y: number): number => { const [ox, oy] = over(x, y); return (ownOver?.z(x, -y) ?? 0) - (itsOver?.z(ox, -oy) ?? 0); };
    out[page] = {
      ...(cross ? { atFold: whole } : {}),
      key: `dented ${hashSeed(JSON.stringify([of[page].pinches, of[other].pinches]))}`,
      z(x, y) {
        const k = Math.min(1, Math.max(0, fromFold(x, y) / FADES_MM)), z = cross ? whole(x, y) : 0;
        if (!k || !(own ?? its)) return z;
        const [ox, oy] = over(x, y);
        return z + k * k * (3 - 2 * k) * ((own?.z(x, -y) ?? 0) - (its?.z(ox, -oy) ?? 0));
      },
      near(x, y) {
        const [ox, oy] = over(x, y);
        return !!(own?.near(x, -y) || its?.near(ox, -oy) || ownOver?.near(x, -y) || itsOver?.near(ox, -oy));
      },
    };
  }
  return out;
}
