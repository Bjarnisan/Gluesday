/**
 * The folded card as one description: what its book is made of (book.ts), how far it springs back, how wide it stands. The 3D card on
 * screen (cardView.ts) and a photo of it (raytrace/shape/standing.ts) both read it here.
 */
import { creaseEdge } from '../../../crumple/edge';
import { creaseHeights, type CreaseHeights } from '../../../crumple/heights';
import { PAGE_IDS, type FoldKind, type PageId } from '../../../model/pages';
import { getPaperType } from '../../../model/papers';
import { styleDefaultOf } from '../../../model/pieceDefaults';
import type { Project } from '../../../model/types';
import type { SheetAtRest } from '../../../sheet/sheet';
import type { Scene3D } from '../../../three/scene3d';
import { smoothed } from '../../../three/scene3d/heightfield';
import { rimOf, type Rim } from '../../../three/scene3d/rim';
import { burntRings, pokedEdge } from '../../../three/scene3d/build';
import type { Ring } from '../../../geometry/polygon';
import { foldShape } from '../foldLine';
import { pageDents } from './dents';
import { leafBend } from './leafBend';
import { bentOf, crumpleOf, restAngle, type Book, type Crease } from './book';

export type CardPose = 'closed' | 'open' | 'standing';

const SPRING = [0.11, 0.035] as const; // the crease's spring back, Daycare to God-like
/** How far a standing card can be drawn together and apart and still stand (nominal angle). */
export const STANDS = { side: [0.55, 2.6], top: [0.5, 2.3] } as const;
/** The nominal angle of a pose: 0 = shut, PI = lying open; the card's own rest angles come on top (opened). */
export const nominalTarget = (pose: CardPose, fold: FoldKind): number => (pose === 'closed' ? 0 : pose === 'open' ? Math.PI : fold === 'side' ? 1.75 : 1.3);

/** The creases of the four pages; undefined for a smooth card, and while they are being read. */
function crumpled(of: Record<PageId, Project>, fold: FoldKind, W: number, H: number, read: (p: Project) => CreaseHeights | null, close?: { runMm: number; crease: Crease }): Book['crumple'] {
  const heights = PAGE_IDS.map((page) => read(of[page]));
  if (!heights.some((h) => h)) return undefined;
  const by = <T>(f: (page: PageId, i: number) => T) => Object.fromEntries(PAGE_IDS.map((page, i) => [page, f(page, i)])) as Record<PageId, T>;
  return crumpleOf(
    { fold, W, H },
    by((_, i) => {
      const h = heights[i];
      return h ? (x: number, y: number) => h.at(x, -y) : () => 0;
    }),
    by((page) => {
      const e = creaseEdge(of[page]);
      return (x: number, y: number): [number, number] => {
        const [dx, dy] = e ? e.shift(x, -y) : [0, 0];
        return [dx, -dy];
      };
    }),
    close?.runMm,
    close?.crease,
  );
}

/** The card's size as one page, mm, and the thickness of its board. */
export function pageSize(front: Project): { W: number; H: number; t: number } {
  const { paper } = front.background;
  return { W: (front.canvas.widthPx / front.canvas.dpi) * 25.4, H: (front.canvas.heightPx / front.canvas.dpi) * 25.4, t: paper.thicknessMm ?? getPaperType(paper.type).thicknessMm };
}

/** `of`: the pages as single cards (pageProject); `pages`: their scenes, made on a flat card; `sheet`: how one panel bends (panelSheet of the front). `read`: the creases of a page; `runMm`: how close to the crease they come (absent: as on screen). */
export function bookFrom(of: Record<PageId, Project>, fold: FoldKind, pages: Record<PageId, Scene3D>, sheet: SheetAtRest | null, read: (p: Project) => CreaseHeights | null = creaseHeights, runMm?: number): Book {
  const { W, H, t } = pageSize(of.front);
  // the same crease the flat spread draws; `at` is measured across the middle of the sheet, towards the resting page
  const line = foldShape(of.front);
  const slope = (line.at(60) - line.at(-60)) / 120;
  const crease = { off: line.at(0), skew: Math.atan(fold === 'side' ? -slope : slope) };
  const rims = of.front.background.shape || of.front.background.edge === 'torn' || of.front.background.edge === 'burned' ? PAGE_IDS.map((page) => rimOf(of[page])) : [];
  const cut = rims.length && rims.every((r) => r) ? { rims: Object.fromEntries(PAGE_IDS.map((page, i) => [page, rims[i]])) as Record<PageId, Rim> } : {};
  const burnt = burntOf(of, fold, W, H), shape = of.front.background.shape, rests = !!cut.rims && !!shape && (!!shape.foot || shape.kind === 'star');
  const poked = PAGE_IDS.flatMap((page) => { const d = pokedEdge(of[page]); return d ? [[page, d] as const] : []; });
  const dents = pageDents(of, fold, W, H);
  const bend = of.front.curledAs ? leafBend(of.front, { fold, W, H, t }, pages.front) : undefined;
  return { ...cut, ...(bend ? { bend } : {}), ...(dents ? { dents } : {}), ...(rests ? { rests } : {}), ...(burnt ? { burnt } : {}), ...(poked.length ? { poked: Object.fromEntries(poked) } : {}), fold, W, H, t, pages, crease, crumple: sheet ? bentOf({ fold, W, H }, smoothed((x, y) => sheet.height(x, -y), 0, -H, W, 0, 2)) : crumpled(of, fold, W, H, read, runMm ? { runMm, crease } : undefined) };
}

/** Within this of the fold, mm, a burnt outline traced anew lies on it: the two panels meet there, without a wall between them. */
const ON_FOLD_MM = 0.3;

/** The outline of each page that fire went through (three/scene3d/build.ts burntRings). */
function burntOf(of: Record<PageId, Project>, fold: FoldKind, W: number, H: number): Partial<Record<PageId, Ring[]>> | null {
  const out: Partial<Record<PageId, Ring[]>> = {};
  for (const page of PAGE_IDS) {
    const rings = burntRings(of[page], W, H);
    if (!rings) continue;
    // (the fold: the top edge of a page that lifts open, the bottom of the inside top; the left edge of a page that opens like a book, the right of the other two)
    const far = fold === 'top' ? page === 'inside-left' : page === 'inside-left' || page === 'back';
    out[page] = rings.map((r) => r.map(([x, y]): [number, number] => {
      const s = fold === 'top' ? (far ? H + y : -y) : far ? W - x : x;
      if (s <= 0 || s >= ON_FOLD_MM) return [x, y];
      return fold === 'top' ? [x, far ? -H : 0] : [far ? W : 0, y];
    }));
  }
  return Object.keys(out).length ? out : null;
}

/** The angles between which this card can move: shut (what is glued inside keeps it open, the crease springs back) and wide open. */
export function reachOf(project: Project, book: Book): { shut: number; wide: number } {
  const skill = project.pieceDefaults?.skill ?? styleDefaultOf(project.styleId, 'skill');
  const spring = SPRING[0] + (SPRING[1] - SPRING[0]) * skill;
  return { shut: restAngle(book, spring), wide: Math.PI - spring * 0.8 };
}
/** The card's real angle at a nominal one. */
export const opened = (r: { shut: number; wide: number }, nominal: number): number => r.shut + ((r.wide - r.shut) * nominal) / Math.PI;
