/**
 * A crease on a folding card does not end at its fold (CUT-227; creases placed since, `Pinch.across`). How it goes on is told by the page it was put on.
 *
 * On the OUTSIDE (front, back) the card got it while it was folded shut: both leaves lay on each other, and one and the same line went through both:
 *  - the page it was put on, as it was put there: a ridge;
 *  - the page that looks the same way when the card is shut (front and inside right; inside left and back): the same line at the same spot, a ridge too;
 *  - the other face of either leaf: a valley. So a ridge on the outside of the front is a valley on the outside of the back, and shut the two leaves lie in each other.
 * Opened up, the one leaf has the mirror image of the other about the fold, over its whole length, from edge to edge as the one it comes from. About the fold as it
 * is (model/foldShape.ts): where that is off centre and askew the leaves of the shut card do not lie edge on edge, and the two lines show it.
 * The leaf that the hand did not press took it a little softer (sheet/pinch.ts SOFT).
 *
 * On an INSIDE page the card lay open, one flat sheet: a crease that comes to the fold runs straight on over it to the far edge, a ridge on both inside pages and a
 * valley on the outsides. One that does not come to the fold stays on its leaf.
 *
 * Worked out for drawing only (model/pages.ts creasesDrawn), never saved. Pure.
 */
import type { PageId } from './pages';
import { edgeToEdge, type Pinch, type Pinches } from './pinches';

/** The page that looks the same way while the card is shut, on the other leaf. */
export const SAME_WAY: Record<PageId, PageId> = { front: 'inside-right', 'inside-right': 'front', 'inside-left': 'back', back: 'inside-left' };
const OTHER: Record<PageId, PageId> = { front: 'inside-left', 'inside-left': 'front', 'inside-right': 'back', back: 'inside-right' };
const INSIDE: Record<PageId, boolean> = { front: false, back: false, 'inside-left': true, 'inside-right': true };
/** On the leaf that turns when the card is opened. */
const TURNS: Record<PageId, boolean> = { front: true, 'inside-left': true, 'inside-right': false, back: false };

/** The card as a sheet; all in one unit, y down. */
export interface Folded {
  /** It opens upwards: the fold lies level. */
  top: boolean;
  /** A page. */
  W: number;
  H: number;
  /** Where it is folded (model/foldShape.ts foldedAt): so far beside the middle, and so much more for each step along it. */
  off: number;
  slope: number;
  /** How a page comes out on the other face of its leaf (model/pages.ts otherFaceAxis). */
  over(page: PageId, x: number, y: number): [number, number];
}

/** A spot of the open sheet seen from inside, the fold by its middle at 0, as a page has it. */
const onPage = (f: Folded, to: PageId, u: number, v: number): [number, number] => {
  const [x, y] = !TURNS[to] ? [u, v] : f.top ? [u, v + f.H] : [u + f.W, v];
  return INSIDE[to] ? [x, y] : f.over(OTHER[to], x, y);
};
/** A spot of one page, as another page has it that lies over or under it in the shut card. `turned` false: as it has the very same spot of the sheet, also beyond its edge. */
export function sameSpot(f: Folded, from: PageId, to: PageId, x: number, y: number, turned = TURNS[from] !== TURNS[to]): [number, number] {
  let [u, v] = INSIDE[from] ? [x, y] : f.over(from, x, y);
  if (TURNS[from]) f.top ? (v -= f.H) : (u -= f.W);
  if (turned) {
    // (turned about the fold: a reflection on the sheet)
    const [dx, dy, px, py] = f.top ? [1, f.slope, f.W / 2, f.off] : [f.slope, 1, f.off, f.H / 2], k = (2 * ((u - px) * dx + (v - py) * dy)) / (dx * dx + dy * dy);
    [u, v] = [2 * px + k * dx - u, 2 * py + k * dy - v];
  }
  return onPage(f, to, u, v);
}

/** So far past the edge a crease lies that runs over it, mm (ui/viewport/pinchTool.ts). */
const PAST_MM = 12;
/** A fold that comes no further into a page than this is at its edge, mm. */
const AT_EDGE_MM = 0.2;
const goesThrough = (p: Pinch): boolean => p.kind === 'crease' && !!p.across && p.x2 !== undefined && p.y2 !== undefined;

/** What a page shows: its own creases, and those that came through the sheet, through the shut card or over the fold from the three others. The same object when none did. px: canvas px to a mm. */
export function throughTheCard(all: Record<PageId, Pinches | undefined>, page: PageId, f: Folded, px: number): Pinches | undefined {
  const isOut = (x: number, y: number): boolean => x <= 0 || y <= 0 || x >= f.W || y >= f.H, half = (f.top ? f.W : f.H) / 2, far = Math.abs(f.slope) * half;
  // (the fold runs through this page: beyond it there is a strip of the other leaf, and a crease of the shut card turns there)
  const strip = (TURNS[page] ? far - f.off : f.off + far) > AT_EDGE_MM * px, ends = [0, 2 * half].map((t) => { const s = f.off + f.slope * (t - half); return f.top ? onPage(f, page, t, s) : onPage(f, page, s, t); });
  const [[ax, ay], [bx, by]] = ends, mine = (bx - ax) * (f.H / 2 - ay) - (by - ay) * (f.W / 2 - ax) > 0;
  const cut = (own: boolean): [number, number, number, number] => (own === mine ? [ax, ay, bx, by] : [bx, by, ax, ay]);
  /** One of the shut card, from an outside page. */
  const shut = (p: Pinch, from: PageId, turned: boolean, own: boolean): Pinch => {
    const a = sameSpot(f, from, page, p.x, p.y, turned), b = sameSpot(f, from, page, p.x2!, p.y2!, turned), dip = INSIDE[page] !== turned;
    // (the leaves do not lie edge on edge: one that ran over the edge there does so here, without being another crease for it)
    const [c, d] = edgeToEdge(a, b, [0, 0, f.W, f.H], PAST_MM * px), len = Math.hypot(b[0] - a[0], b[1] - a[1]), past = (q: readonly number[], end: readonly number[], way: number): number => Math.max(0, (way * ((q[0] - end[0]) * (b[0] - a[0]) + (q[1] - end[1]) * (b[1] - a[1]))) / len) / px;
    const on: [number, number] = turned ? [isOut(p.x, p.y) ? past(c, a, -1) : 0, isOut(p.x2!, p.y2!) ? past(d, b, 1) : 0] : [0, 0];
    return {
      ...p, x: a[0], y: a[1], x2: b[0], y2: b[1],
      seen: { ...(dip ? { dip: true, flip: true } : {}), ...(turned ? { soft: true } : {}), ...(on[0] || on[1] ? { on } : {}), ...(strip ? { cut: cut(own) } : {}), ...(own ? {} : { strip: true }) },
    };
  };
  /** One of the card lying open, from an inside page; null: it does not come to this leaf. */
  const open = (p: Pinch, from: PageId): Pinch | null => {
    // (an end that lies over the fold: from there it goes on, off the sheet)
    const over = (x: number, y: number): number => { const s = f.top ? y : x, size = f.top ? f.H : f.W; return (TURNS[from] ? s >= size : s <= 0) ? (2 * (f.W + f.H)) / px : 0; };
    const on: [number, number] = [over(p.x, p.y), over(p.x2!, p.y2!)];
    if (TURNS[from] !== TURNS[page] && !on[0] && !on[1]) return null;
    const a = sameSpot(f, from, page, p.x, p.y, false), b = sameSpot(f, from, page, p.x2!, p.y2!, false);
    return { ...p, x: a[0], y: a[1], x2: b[0], y2: b[1], seen: { open: true, ...(INSIDE[page] ? {} : { dip: true, flip: true }), ...(on[0] || on[1] ? { on } : {}) } };
  };
  const through = (from: PageId): Pinch[] => (all[from]?.list ?? []).filter(goesThrough), froms = [SAME_WAY[page], OTHER[page], SAME_WAY[OTHER[page]]] as const;
  const come = froms.flatMap((from) => through(from).flatMap((p) => (INSIDE[from] ? (open(p, from) ?? []) : shut(p, from, TURNS[from] !== TURNS[page], true))));
  const beyond = strip ? ([page, ...froms] as const).filter((from) => !INSIDE[from]).flatMap((from) => through(from).map((p) => shut(p, from, TURNS[from] === TURNS[page], false))) : [];
  const own = all[page], mineToo = INSIDE[page] && through(page).length > 0;
  if (!come.length && !beyond.length && !mineToo) return own;
  return { v: 1, list: [...(own?.list ?? []).map((p) => (!goesThrough(p) ? p : INSIDE[page] ? open(p, page)! : strip ? { ...p, seen: { cut: cut(true) } } : p)), ...come, ...beyond] };
}
