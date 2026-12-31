/**
 * A crease that runs up to the fold of a folding card goes on over it (CUT-227; creases placed since, `Pinch.across`): the sheet was knocked as one
 * sheet, so the page across the fold has the end of the very same crease. It gets that crease in its own coordinates, going on some cm
 * further than it did, so that its height, its wander and its broken fibres are the same on either side of the fold. Worked out for drawing only
 * (model/pages.ts creasesDrawn), never saved. Pure.
 */
import type { Pinch, Pinches } from './pinches';

type Edge = 'left' | 'right' | 'top' | 'bottom';
/** How much further a crease goes on than the end it has beyond the fold (12 mm, ui/viewport/pinchTool.ts), mm: a light knock, and a hard one besides. It dies away over the last cm and a half. */
const ON_MM = 4, ON_HARD_MM = 16;
/** It has to come to the fold: its end no further from it than this, mm. */
const REACHES_MM = 1;

/** `edge`: which of the page's edges is the fold; `there`: a spot of the page (px, also beyond the fold) as the page across has it. */
export interface Fold { edge: Edge; across: Edge; W: number; H: number; pxPerMm: number }

/** A spot of the page across the fold, as this page has it: the two lie side by side on one sheet, and one of them may be turned half round. */
function here({ edge, across, W, H }: Fold, x: number, y: number): [number, number] {
  if (edge === across) return edge === 'top' || edge === 'bottom' ? [W - x, (edge === 'top' ? 0 : 2 * H) - y] : [(edge === 'left' ? 0 : 2 * W) - x, H - y];
  return edge === 'left' ? [x - W, y] : edge === 'right' ? [x + W, y] : edge === 'top' ? [x, y - H] : [x, y + H];
}

/** The crease, going on over the fold at the end that comes to it; the same object when none does. */
function goesOn(p: Pinch, f: Fold, edge: Edge): Pinch {
  if (p.kind !== 'crease' || !p.across || p.x2 === undefined || p.y2 === undefined) return p;
  const beyond = (x: number, y: number): number => (edge === 'left' ? -x : edge === 'right' ? x - f.W : edge === 'top' ? -y : y - f.H) / f.pxPerMm;
  const a = beyond(p.x, p.y), b = beyond(p.x2, p.y2), k = (0 - a) / (b - a);
  // (one end on this side of the fold and one on the other, and it meets the fold where there is paper)
  if (Math.max(a, b) < -REACHES_MM || Math.min(a, b) > -REACHES_MM || !Number.isFinite(k)) return p;
  const x = p.x + (p.x2 - p.x) * k, y = p.y + (p.y2 - p.y) * k, along = edge === 'left' || edge === 'right' ? y / f.H : x / f.W;
  if (along < 0 || along > 1) return p;
  const more = ON_MM + ON_HARD_MM * p.much;
  return { ...p, on: a > b ? [more, 0] : [0, more] };
}

/** What a page shows: its own creases, and the ends of those that come over the fold from the page across. */
export function overTheFold(own: Pinches | undefined, other: Pinches | undefined, f: Fold): Pinches | undefined {
  const back = { ...f, edge: f.across, across: f.edge };
  const mine = (own?.list ?? []).map((p) => goesOn(p, f, f.edge));
  const come = (other?.list ?? []).flatMap((p) => {
    const q = goesOn(p, back, f.across);
    if (!q.on) return [];
    const [x, y] = here(f, q.x, q.y), [x2, y2] = here(f, q.x2!, q.y2!);
    return [{ ...q, x, y, x2, y2 }];
  });
  if (!come.length && mine.every((p, i) => p === own!.list[i])) return own;
  return { v: 1, list: [...mine, ...come] };
}
