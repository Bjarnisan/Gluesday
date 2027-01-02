/**
 * The other half of what lies over the fold, on the page it reaches (Project.crossedAs), for what shows pages one by one and flat: Standard, the pictures of the pages, and
 * printing. 3D paper and photos bend the piece itself over the fold (ui/pages/card3d/overFold.ts) and take pageProject.
 *
 * It is the very piece of the other page, with its id, its seed and its build, only laid where it is on this page: nothing is cut or painted a second time, and its two
 * halves are two parts of one picture. So the printed sheet, whose two pages meet at the fold, has it whole. It is in no list of the card: it is drawn, and it cannot be picked.
 */
import { BOW_REACH } from '../craftbox/knot';
import { isTied } from '../craftbox/model';
import { canStickOut, halfSize } from './cardShapes';
import { groupIndex } from './groups';
import { HINGE_EDGE, openPage, pageContent, pageProject, switchPage, type FoldKind, type PageId } from './pages';
import type { Layer, Project } from './types';

/** The page on the other side of the fold, on the same face of the sheet. */
const ACROSS: Record<PageId, PageId> = { 'inside-left': 'inside-right', 'inside-right': 'inside-left', front: 'back', back: 'front' };
/** A piece that reaches no further over the fold than this lies on its own page alone, mm. */
const TOUCHES_MM = 0.2;

type Box = [number, number, number, number];
/** How far the bow at the end of a strand reaches past it, px (craftbox/knot.ts; the flat one of before is smaller. Wool is a little thicker than it says). */
const bowOf = (p: Project, l: Layer): number => (l.kind === 'craft' && l.craft === 'yarn' && isTied(p, l) ? (1.2 * BOW_REACH * l.sizeMm * Math.abs(l.transform.scale) * p.canvas.dpi) / 25.4 : 0);
function boxOf(p: Project, l: Layer): Box {
  const [w0, h0] = halfSize(l, p.canvas.dpi / 25.4), bow = bowOf(p, l), w = w0 + bow, h = h0 + bow, c = Math.abs(Math.cos(l.transform.rotation)), s = Math.abs(Math.sin(l.transform.rotation)), hx = w * c + h * s, hy = w * s + h * c, { x, y } = l.transform;
  return [x - hx, y - hy, x + hx, y + hy];
}
const meet = (a: Box, b: Box): boolean => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** How far a piece of this page reaches over its fold, px. */
function past(p: Project, l: Layer, edge: 'left' | 'right' | 'top' | 'bottom'): number {
  const b = boxOf(p, l), { widthPx: W, heightPx: H } = p.canvas;
  return edge === 'left' ? -b[0] : edge === 'top' ? -b[1] : edge === 'right' ? b[2] - W : b[3] - H;
}
/** Does it go on over the fold at all? What is written, glue, glitter and holes end at the page, as in the other views. */
const goesOver = (l: Layer): boolean => canStickOut(l) && !l.behind && !(l.kind === 'text' && l.written) && !(l.kind === 'craft' && (l.craft === 'thread' || l.craft === 'pins' || l.craft === 'gold'));

/** From the page across the fold to this one: its edges on the fold lie on each other; two that both hang from it are head to head (the outside of a card that lifts open). */
const halves = new WeakMap<Layer, { key: string; half: Layer }>();
/** ... the same object as long as the piece is the same, whatever else moves on its page: so its page beside it is not pictured anew. */
function halfOf(l: Layer, key: string, lay: () => Layer): Layer {
  let h = halves.get(l);
  if (h?.key !== key) halves.set(l, (h = { key, half: lay() }));
  return h.half;
}
function laidOver(l: Layer, here: 'left' | 'right' | 'top' | 'bottom', there: 'left' | 'right' | 'top' | 'bottom', W: number, H: number): Layer {
  const t = l.transform, at = here === there ? { x: W - t.x, y: (here === 'top' ? 0 : 2 * H) - t.y, rotation: t.rotation + Math.PI }
    : here === 'left' ? { x: t.x - W, y: t.y } : here === 'right' ? { x: t.x + W, y: t.y } : here === 'top' ? { x: t.x, y: t.y - H } : { x: t.x, y: t.y + H };
  return { ...l, transform: { ...t, ...at }, overEdge: l.overEdge === 'out' ? 'gap' : l.overEdge, moves: undefined } as Layer;
}

const made = new WeakMap<readonly Layer[], { key: string; groups: unknown; out: Layer[] }>();
/** Where a layer that came over the fold belongs: what it is made of can go by what lies beside it there (a strip of tape over a cord). */
const homes = new WeakMap<Layer, readonly [Project, Layer]>();
/** The card and the layer to build this one with: a craft thing's are the page it was put on, and itself where it lies there. */
export const homeOf = (p: Project, l: Layer): readonly [Project, Layer] => (l.kind === 'craft' && homes.get(l)) || [p, l];

const asked = new WeakMap<Project, Layer[]>(), NONE: Layer[] = [];
/** What comes over the fold onto the open page, in order. The same layers as long as that page is the same. */
export function overLayers(p: Project): Layer[] {
  if (!p.opening || !p.crossedAs) return NONE;
  let out = asked.get(p);
  if (!out) asked.set(p, (out = found(p)));
  return out;
}
function found(p: Project): Layer[] {
  const o = p.opening!;
  const here = o.open, far = ACROSS[here], page = pageContent(p, far);
  if (!page.layers.length) return NONE;
  const { widthPx: W, heightPx: H, dpi } = p.canvas, key = `${here}|${o.fold}|${W}|${H}|${dpi}|${p.styleId}|${p.pieceDefaults?.skill}`, had = made.get(page.layers);
  let out = had?.key === key && had.groups === page.groups ? had.out : null;
  if (!out) {
    const gi = groupIndex(page), mm = dpi / 25.4, edge = HINGE_EDGE[o.fold];
    out = page.layers.filter((l) => gi.visible(l) && goesOver(l) && past(p, l, edge[far]) > TOUCHES_MM * mm).map((l) => halfOf(l, key, () => laidOver(l, edge[here], edge[far], W, H)));
    made.set(page.layers, { key, groups: page.groups, out });
  }
  if (out.some((l) => l.kind === 'craft')) { const home = switchPage(p, far); for (const l of out) if (l.kind === 'craft') homes.set(l, [home, page.layers.find((q) => q.id === l.id)!]); }
  return out;
}

/** The pages whose own pieces lie on top where two meet over the fold: one order for both halves, or each would be on top on its own side of it. */
const ON_TOP: readonly PageId[] = ['inside-right', 'front'];
/** The layers of this page with those that come over the fold: on top of what is there, but of pieces that go over the fold themselves only from one side. */
export function withOver(p: Project, page: PageId, fold: FoldKind, own: readonly Layer[], over: readonly Layer[]): readonly Layer[] {
  if (!over.length) return own;
  let at = own.length;
  if (ON_TOP.includes(page)) {
    const mm = p.canvas.dpi / 25.4, boxes = over.map((l) => boxOf(p, l));
    const first = own.findIndex((l) => goesOver(l) && past(p, l, HINGE_EDGE[fold][page]) > TOUCHES_MM * mm && boxes.some((b) => meet(b, boxOf(p, l))));
    if (first >= 0) at = first;
  }
  return [...own.slice(0, at), ...over, ...own.slice(at)];
}

/** One page as an ordinary single card, flat: pageProject, with what comes over the fold from the page beside it. */
export function flatPage(p: Project, page: PageId): Project {
  const one = pageProject(p, page), o = p.opening;
  if (!o || !p.crossedAs) return one;
  const over = overLayers(switchPage(p, page));
  return over.length ? { ...one, layers: withOver(p, page, o.fold, one.layers, over) as Layer[] } : one;
}

/** Does anything come over the fold onto this page? A page with nothing of its own then still has to be printed. */
export const isReached = (p: Project, page: PageId): boolean => overLayers(openPage(p) === page ? p : switchPage(p, page)).length > 0;
