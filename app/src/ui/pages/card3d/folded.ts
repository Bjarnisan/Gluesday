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
import { foldedAt } from '../../../model/foldShape';
import { pageDents } from './dents';
import { leafBend } from './leafBend';
import { alongFold, bentOf, CLOSE_MM, crumpleOf, fromFold, placedPages, putDown, restAngle, type Book, type Crease, type V3 } from './book';
import { byTheFold, type Foot } from './legs';
import { bridgesOf } from './overFold';
import { snippedFold } from '../../../cut/cardOutline';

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

/**
 * How unequal the legs of a tent are (Book.legs): so much that, with it given way, its four feet, one at either end of either leg, are level.
 * Asked of the card as it stands usually; the give grows and shrinks with the opening by itself.
 */
function legsOf(b: Book): number {
  const first = byTheFold(b), now = b.crumple && !b.crumple.gentle ? b.crumple.at : null;
  if (!b.rims && !now) return first;
  // (the foot of a crumpled leg is where its creases have put it: up, down and along the leg)
  const footOf = (page: 'front' | 'back'): readonly (readonly [number, number])[] => b.rims?.[page].rings[0] ?? Array.from({ length: 129 }, (_, i) => [(b.W * i) / 128, -b.H] as const);
  // (a foot: the lowest spot of the outline of that half of the leg)
  const uneven = (legs: number): number => {
    const posed = placedPages({ ...b, legs }, { theta: nominalTarget('standing', 'top'), lag: 0, stand: 1, flip: 0 }), n: V3 = [0, 0, 0], spots: { p: V3; at: number }[] = [];
    for (const page of ['front', 'back'] as const) {
      const place = posed(page);
      for (const [x, y] of footOf(page)) {
        const p: V3 = [0, 0, 0], [h, dx, dy] = now ? now[page](x, y) : [0, 0, 0];
        place(x + dx, y + dy, h, 0, 0, 1, p, n);
        spots.push({ p, at: (page === 'front' ? 0 : 2) + (alongFold(b, page, x, y) < -b.W / 2 ? 1 : 0) });
      }
    }
    const up = putDown(spots.map((s) => s.p))[2], low = [Infinity, Infinity, Infinity, Infinity];
    for (const { p, at } of spots) low[at] = Math.min(low[at], up[0] * p[0] + up[1] * p[1] + up[2] * p[2]);
    return low[0] + low[3] - low[1] - low[2];
  };
  let [a, c] = [0, first || 0.5], fa = uneven(a), fc = uneven(c);
  for (let i = 0; i < 6 && Math.abs(fc) > 0.02 && Math.abs(fc - fa) > 1e-6; i++) {
    const next = Math.max(-30, Math.min(30, c - (fc * (c - a)) / (fc - fa)));
    [a, fa, c] = [c, fc, next];
    fc = uneven(c);
  }
  return Math.abs(fc) <= Math.abs(uneven(first)) ? c : first;
}

/** What is within this of the far end of a leg is its foot, mm. */
const FOOT_MM = 4;
/** The foot of a tent cut to a shape. Undefined: as wide as the card. */
function narrowFoot(b: Book): Foot | undefined {
  if (!b.rims) return undefined;
  let reach = 0, lo = Infinity, hi = -Infinity;
  const spots = (['front', 'back'] as const).flatMap((page) => b.rims![page].rings[0].map(([x, y]): [number, number] => [fromFold(b, page, x, y), -alongFold(b, page, x, y)]));
  for (const [far] of spots) reach = Math.max(reach, far);
  for (const [far, along] of spots) if (far > reach - FOOT_MM) (lo = Math.min(lo, along)), (hi = Math.max(hi, along));
  const wide = (hi - lo) / b.W;
  return wide < 0.9 && wide > 0.05 ? { reach: Math.min(1, reach / b.H), wide } : undefined;
}

/** `of`: the pages as single cards (pageProject); `pages`: their scenes, made on a flat card; `sheet`: how one panel bends (panelSheet of the front). `read`: the creases of a page; `runMm`: how close to the crease they come (absent: as on screen). */
export function bookFrom(of: Record<PageId, Project>, fold: FoldKind, pages: Record<PageId, Scene3D>, sheet: SheetAtRest | null, read: (p: Project) => CreaseHeights | null = creaseHeights, runMm?: number): Book {
  const { W, H, t } = pageSize(of.front);
  // the same crease the flat spread draws; `at` is measured across the middle of the sheet, towards the resting page
  const { off, slope } = foldedAt(of.front);
  const crease = { off, skew: Math.atan(fold === 'side' ? -slope : slope) };
  const rims = of.front.background.shape || of.front.background.edge === 'torn' || of.front.background.edge === 'burned' || snippedFold(of.front) ? PAGE_IDS.map((page) => rimOf(of[page])) : [];
  const cut = rims.length && rims.every((r) => r) ? { rims: Object.fromEntries(PAGE_IDS.map((page, i) => [page, rims[i]])) as Record<PageId, Rim> } : {};
  const burnt = burntOf(of, fold, W, H), shape = of.front.background.shape, legs = !!of.front.leggedAs && fold === 'top', rests = (!!cut.rims && !!shape && (!!shape.foot || shape.kind === 'star')) || (legs && !shape);
  const poked = PAGE_IDS.flatMap((page) => { const d = pokedEdge(of[page]); return d ? [[page, d] as const] : []; });
  const dents = pageDents(of, fold, W, H), through = !!of.front.creasedAs && !runMm;
  const bend = of.front.curledAs ? leafBend(of.front, { fold, W, H, t }, pages.front) : undefined;
  const book: Book = { ...cut, ...(bend ? { bend } : {}), ...(dents ? { dents } : {}), ...(rests ? { rests } : {}), ...(burnt ? { burnt } : {}), ...(poked.length ? { poked: Object.fromEntries(poked) } : {}), fold, W, H, t, pages, crease, crumple: sheet ? bentOf({ fold, W, H }, smoothed((x, y) => sheet.height(x, -y), 0, -H, W, 0, 2)) : crumpled(of, fold, W, H, read, runMm ? { runMm, crease } : through ? { runMm: CLOSE_MM, crease } : undefined) };
  if (through && book.crumple && !book.crumple.gentle) book.crumple = { ...book.crumple, through };
  const foot = legs && of.front.leggedAs! >= 2 ? narrowFoot(book) : undefined;
  if (foot) book.foot = foot;
  if (of.front.crossedAs) book.bridges = Object.fromEntries(PAGE_IDS.map((page) => [page, bridgesOf(of[page])])) as Book['bridges'];
  if (of.front.crossedAs === 2 && book.rims) book.pressed = true;
  if (legs) book.legs = legsOf(book);
  return book;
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
