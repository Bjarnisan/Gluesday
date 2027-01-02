/**
 * A card that opens: four pages on one folded sheet (docs/OPEN_CARD.md). Pure: no store, no DOM.
 *
 * `project.layers` / `groups` / `peels` and the face part of `project.background` are always the OPEN page. The other pages
 * wait in `project.opening.parked`. So everything that edits or renders a card works on the open page without knowing about
 * pages, and an undo step (a snapshot of the project) holds all of them.
 */
import { produce } from 'immer';
import { groupIndex } from './groups';
import { applyDeleteGroups, applyPaste, clipboardFor, planPaste, type LayerCloner } from './groupsOps';
import { getPaperType } from './papers';
import { colouredThrough, hasSkin } from './paperSides';
import { creaseView } from '../crumple/record';
import { asCut, pastFoldPx, withLeaf } from './cardShapes';
import { backLayers } from '../craftbox/backSide';
import type { GroupSet } from './groups';
import { mirrorBurn, type BurnMap } from './burn';
import type { SpillMap } from './spill';
import { mirrorPokes, type Pokes } from './pokes';
import { throughTheCard } from './foldCreases';
import { foldedAt } from './foldShape';
import type { Pinches } from './pinches';
import type { Background, ID, Layer, PeelMark, Project, RGB } from './types';

export type PageId = 'front' | 'inside-left' | 'inside-right' | 'back';
export type FoldKind = 'side' | 'top';
export const PAGE_IDS: readonly PageId[] = ['front', 'inside-left', 'inside-right', 'back'];
export const OPENING_VERSION = 1;

/** What a face of the sheet has of its own; paper, edge and table belong to the card. */
export interface PageFace {
  color: RGB;
  imageAssetId: ID | null;
  imageZoom?: number;
  imageOffset?: Background['imageOffset'];
}

/**
 * Whose is each part of a card? A new field of Project does not compile until it is answered here:
 * 'page' = each page has its own (it is parked, turned, sent and saved with the page: all of that goes by this list);
 * 'mark' = the same, and it is something done to the paper itself (a card without its marks: unmarked());
 * 'card' = one for the whole card. The pieces and the face are a page's own too, and are handled by name.
 */
const WHOSE = {
  layers: 'named', background: 'named',
  // (in this order they are written into a file)
  groups: 'page', peels: 'mark', burn: 'mark', spill: 'mark', pokes: 'mark', pinches: 'mark',
  sewnBack: 'card', format: 'card', version: 'card', id: 'card', name: 'card', createdAt: 'card', updatedAt: 'card', styleId: 'card', canvas: 'card',
  lighting: 'card', finish: 'card', candle: 'card', opening: 'card', sheets: 'card', popup: 'card', show: 'card', puppet: 'card', advent: 'card',
  pieceDefaults: 'card', crease: 'card', dryFitMoves: 'card', editMode: 'card', desk: 'card', quick: 'card', burnedAs: 'card', edgeSeen: 'card',
  foldedAs: 'card', easedAs: 'card', printedAs: 'card', softFold: 'card', finishedAs: 'card', dustedAs: 'card', curledAs: 'card', rimmedAs: 'card', mirroredAs: 'card', fibredAs: 'card', tracedAs: 'card', foiledAs: 'card', leggedAs: 'card', creasedAs: 'card', crossedAs: 'card', liesAs: 'card', snippedAs: 'card', measuredAs: 'card', woodAs: 'card', backedAs: 'card', sheenAs: 'card', markedAs: 'card', assets: 'card', referenceAssetIds: 'card',
} as const satisfies Record<keyof Project, 'page' | 'mark' | 'card' | 'named'>;
type Whose<W> = { [K in keyof typeof WHOSE]: (typeof WHOSE)[K] extends W ? K : never }[keyof typeof WHOSE];
export type PagePart = Whose<'page' | 'mark'>;
export type PageMark = Whose<'mark'>;
const KEYS = Object.keys(WHOSE) as (keyof typeof WHOSE)[];
/** What a page has besides its face and its pieces. Each is absent when there is none. */
export const PAGE_PARTS = KEYS.filter((k) => WHOSE[k] === 'page' || WHOSE[k] === 'mark') as PagePart[];
/** Those of them that were done to the paper itself. */
export const PAGE_MARKS = KEYS.filter((k) => WHOSE[k] === 'mark') as PageMark[];
export type PageParts = Pick<Project, PagePart>;

/** The parts that are there, and nothing else. */
function partsOf(from: PageParts): PageParts {
  return Object.fromEntries(PAGE_PARTS.filter((k) => from[k]).map((k) => [k, from[k]]));
}

/** A copy without these parts. */
function without<T extends PageParts>(p: T, parts: readonly PagePart[]): T {
  const next = { ...p };
  for (const k of parts) delete next[k];
  return next;
}

/** The same card with the open page's paper as if nothing had been done to it (what belongs to the whole sheet, its crumpling, stays). */
export const unmarked = <T extends PageParts>(p: T): T => without(p, PAGE_MARKS);
/** And without its groups: for a card that gets other pieces. */
export const withoutParts = <T extends PageParts>(p: T): T => without(p, PAGE_PARTS);

/** One page: its face, its pieces and its parts. Written out, because the lists of what a card file holds are checked against it (modelTexts.ts). */
export interface PageContent {
  face: PageFace;
  layers: Layer[];
  groups?: GroupSet;
  peels?: PeelMark[];
  burn?: BurnMap;
  spill?: SpillMap;
  pokes?: Pokes;
  pinches?: Pinches;
}
// (red here: a part of WHOSE that PageContent does not name; the message says which)
void (true satisfies [Exclude<PagePart, keyof PageContent>] extends [never] ? true : Exclude<PagePart, keyof PageContent>);

export interface Opening {
  v: typeof OPENING_VERSION;
  fold: FoldKind;
  open: PageId;
  /** Every page that has something of its own, except the open one. */
  parked: Partial<Record<PageId, PageContent>>;
}

/**
 * Which pages lie beside each other on the two sides of the sheet, first = left (side fold) or upper (top fold), and which
 * are turned half round there. In a top fold the back lies above the front with its top at the fold, so that it reads
 * upright on the standing card. A page is always edited, pictured and saved on its own the right way up: only what puts
 * pages on the sheet turns it (the printed card, the 3D card).
 */
export const SHEET: Record<FoldKind, { outside: [PageId, PageId]; inside: [PageId, PageId]; turned: readonly PageId[] }> = {
  side: { outside: ['back', 'front'], inside: ['inside-left', 'inside-right'], turned: [] },
  top: { outside: ['back', 'front'], inside: ['inside-left', 'inside-right'], turned: ['back'] },
};

/** The edge of each page that lies on the fold (the hinge of the 3D opening view). */
export const HINGE_EDGE: Record<FoldKind, Record<PageId, 'left' | 'right' | 'top' | 'bottom'>> = {
  side: { front: 'left', 'inside-left': 'right', 'inside-right': 'left', back: 'right' },
  top: { front: 'top', 'inside-left': 'bottom', 'inside-right': 'top', back: 'top' },
};

/**
 * The page on the other face of the same leaf. The sheet turns over on the fold's own axis (export/fold.ts), so for both folds the
 * front is backed by the inside left (or top), and the back by the inside right (or bottom).
 */
export const OTHER_FACE: Record<PageId, PageId> = { front: 'inside-left', 'inside-left': 'front', 'inside-right': 'back', back: 'inside-right' };

/**
 * How a spot on a page comes out on the other face of its leaf (OTHER_FACE), each page the right way up: left for right ('x') or
 * top for bottom ('y'). Two faces with the fold on opposite edges are mirrored across it; with the fold on the same edge (the back
 * of a top fold, turned half round, and the inside bottom) along it.
 */
export function otherFaceAxis(fold: FoldKind, page: PageId): 'x' | 'y' {
  const here = HINGE_EDGE[fold][page], there = HINGE_EDGE[fold][OTHER_FACE[page]];
  const across = here === 'top' || here === 'bottom' ? 'y' : 'x';
  return here === there ? (across === 'x' ? 'y' : 'x') : across;
}

export function pageLabel(page: PageId, fold: FoldKind): string {
  if (page === 'front') return 'Front';
  if (page === 'back') return 'Back';
  if (fold === 'top') return page === 'inside-left' ? 'Inside top' : 'Inside bottom';
  return page === 'inside-left' ? 'Inside left' : 'Inside right';
}

export const openPage = (p: Pick<Project, 'opening'>): PageId => p.opening?.open ?? 'front';

function faceOf(bg: Background): PageFace {
  const f: PageFace = { color: bg.color, imageAssetId: bg.imageAssetId };
  if (bg.imageZoom !== undefined) f.imageZoom = bg.imageZoom;
  if (bg.imageOffset !== undefined) f.imageOffset = bg.imageOffset;
  return f;
}

export function withFace(bg: Background, face: PageFace): Background {
  const next = { ...bg };
  delete next.imageZoom;
  delete next.imageOffset;
  return { ...next, ...face };
}

const isInside = (page: PageId): boolean => page === 'inside-left' || page === 'inside-right';

const through = new WeakMap<object, { of: (Pinches | undefined)[]; page: string; list: Pinches | undefined }[]>(), withAll = new WeakMap<object, object>();
/** The creases of the open page as they are drawn, with those that came through from the other pages (foldCreases.ts). For drawing only. The same card gives the same object. */
export function creasesDrawn<P extends Pick<Project, 'id' | 'styleId' | 'pieceDefaults' | 'opening' | 'pinches' | 'canvas'>>(p: P): P {
  const o = p.opening;
  if (!o) return p;
  const had = withAll.get(p);
  if (had) return had as P;
  const { widthPx: W, heightPx: H, dpi } = p.canvas, px = dpi / 25.4, of = PAGE_IDS.map((id) => (id === o.open ? p.pinches : o.parked[id]?.pinches)), key = of.find((q) => q?.list.some((c) => c.across));
  if (!key) return p;
  const { off, slope } = foldedAt(p), page = `${o.fold} ${o.open} ${W} ${H} ${dpi} ${off} ${slope}`, known = through.get(key) ?? [];
  let hit = known.find((k) => k.page === page && k.of.every((q, i) => q === of[i]));
  if (!hit) {
    const over = (id: PageId, x: number, y: number): [number, number] => (otherFaceAxis(o.fold, id) === 'x' ? [W - x, y] : [x, H - y]);
    hit = { of, page, list: throughTheCard(Object.fromEntries(PAGE_IDS.map((id, i) => [id, of[i]])) as Record<PageId, Pinches | undefined>, o.open, { top: o.fold === 'top', W, H, off: off * px, slope, over }, px) };
    through.set(key, [hit, ...known].slice(0, 8));
  }
  const made = hit.list === p.pinches ? p : { ...p, pinches: hit.list };
  withAll.set(p, made);
  return made;
}

const plain = new WeakMap<Background, Background>(), drawn = new WeakMap<object, object>();
/**
 * A page that shows the back of a sheet with a skin (gold card, glitter card, gift wrap) as it is drawn: plain pale card, no mirror and no
 * glitter. For drawing only: the card keeps its one paper. The same card gives the same object.
 */
export function asBackSide<P extends Pick<Project, 'background' | 'opening' | 'backedAs'>>(p: P): P {
  const bg = p.background, type = getPaperType(bg.paper.type);
  if (!p.backedAs || !hasSkin(type) || !(bg.behind || (p.opening && isInside(p.opening.open)))) return p;
  const had = drawn.get(p);
  if (had) return had as P;
  let back = plain.get(bg);
  if (!back) {
    back = { ...bg, paper: { ...bg.paper, type: 'cardstock', tint: null, thicknessMm: bg.paper.thicknessMm ?? type.thicknessMm } };
    delete back.behind;
    delete back.paper.gloss;
    plain.set(bg, back);
  }
  const made = { ...p, background: back };
  drawn.set(p, made);
  return made;
}

/** A face nothing has been done to: the other side of the sheet the front is on (model/paperSides.ts), or the paper's own colour. */
function freshFace(p: Project, page: PageId): PageFace {
  const paper = p.background.paper;
  const type = getPaperType(paper.type);
  const front = openPage(p) === 'front' ? p.background : (p.opening?.parked.front?.face ?? p.background);
  // (one sheet: its skin is on the outside, front and back; inside is its plain back)
  if (p.backedAs && hasSkin(type)) return { color: isInside(page) ? type.backColor : front.imageAssetId ? type.baseColor : front.color, imageAssetId: null };
  return { color: type.dyedThrough || colouredThrough(type, !!front.imageAssetId) ? front.color : (paper.tint ?? type.baseColor), imageAssetId: null };
}

/** The colour of a page nobody has done anything to. */
export const blankColour = (p: Project, page: PageId): RGB => freshFace(p, page).color;

function openContent(p: Project): PageContent {
  return { face: faceOf(p.background), layers: p.layers, ...partsOf(p) };
}

/** The content of any page; a page not yet used is blank. */
export function pageContent(p: Project, page: PageId): PageContent {
  if (page === openPage(p)) return openContent(p);
  return p.opening?.parked[page] ?? { face: freshFace(p, page), layers: [] };
}

function isUnused(p: Project, c: PageContent): boolean {
  const fresh = freshFace(p, openPage(p));
  return !c.layers.length && !PAGE_MARKS.some((k) => c[k]) && !c.face.imageAssetId && c.face.color === fresh.color;
}

function withOpenContent(p: Project, c: PageContent, opening: Opening): Project {
  return { ...withoutParts(p), layers: c.layers, background: withFace(p.background, c.face), opening, ...partsOf(c) };
}

/** The same card turned to `page`. The same object when there is nothing to turn. */
export function switchPage(p: Project, page: PageId): Project {
  const o = p.opening;
  if (!o || page === o.open) return p;
  const target = pageContent(p, page);
  const current = openContent(p);
  const parked = { ...o.parked };
  delete parked[page];
  // (the front is always kept: its colour is what a dyed-through card's other faces take)
  if (o.open === 'front' || !isUnused(p, current)) parked[o.open] = current;
  return withOpenContent(p, target, { ...o, open: page, parked });
}

/** One page as an ordinary single card: what export, the spread and the 3D view render. */
export function pageProject(p: Project, page: PageId): Project {
  if (!p.opening) return p;
  const next = { ...creasesDrawn(switchPage(p, page)) };
  if (p.backedAs && isInside(page) && hasSkin(getPaperType(next.background.paper.type))) next.background = { ...next.background, behind: true };
  if (p.crease) next.crease = { ...p.crease, view: creaseView(p.crease, page, p.opening.fold) };
  delete next.opening;
  // (a page on its own still shows the back of what is sewn through it)
  const behind = backLayers({ ...next, opening: switchPage(p, page).opening });
  if (behind.length) next.sewnBack = behind;
  // (all four pages are one paper: its shape is the front's, joined at the fold. What would stick out of it is cut off: folded shut, it
  // would have to go through the other panel)
  const shape = next.background.shape;
  if (shape) next.background = { ...next.background, shape: withLeaf(shape, { fold: p.opening.fold, page }) };
  else if (next.background.edge === 'torn' || next.background.edge === 'burned') next.background = { ...next.background, leaf: { fold: p.opening.fold, page } };
  // (over the fold the sheet goes on: what lies there is not cut off)
  if (goesOn(p) && pastFoldPx(next, { fold: p.opening.fold, page }) > 0) next.background = { ...next.background, past: { fold: p.opening.fold, page } };
  return asCut(next);
}

/**
 * Does the sheet go on over the fold for paper that lies there, in 3D paper and photos? Of a plain rectangle since crossedAs 1, of a card with a shape or an edge of another kind since 2. Not
 * of a rectangle cut with deckle or pinking scissors: it has that cut along its fold too.
 */
const goesOn = ({ crossedAs, background: { shape, edge } }: Project): boolean => !!crossedAs && ((!shape && edge === 'clean') || (crossedAs > 1 && (!!shape || (edge !== 'deckle' && edge !== 'pinking'))));
/** Would crossedAs 2 lay anything of this card in another way than 1? */
export const endsAtFold = (p: Project): boolean => !goesOn({ ...p, crossedAs: 1 }) && goesOn({ ...p, crossedAs: 2 }) && overTheFold(p);

/** Does anything lie over the fold of this card, on any page? */
export const overTheFold = (p: Project): boolean => !!p.opening && PAGE_IDS.some((page) => pastFoldPx(switchPage(p, page), { fold: p.opening!.fold, page }) > (0.5 * p.canvas.dpi) / 25.4);

/** The pieces of every page. */
export function allLayers(p: Pick<Project, 'layers' | 'opening'>): Layer[] {
  if (!p.opening) return p.layers;
  return [...p.layers, ...Object.values(p.opening.parked).flatMap((c) => c.layers)];
}

/**
 * Fold the card (or change how it is folded). A hole goes through the leaf: what was poked or burnt into the front before is on the page
 * behind it from the first moment, seen from there, as it is when it is made in a folded card (holes/make.ts, burn/grid.ts).
 */
export function foldCard(p: Project, fold: FoldKind): Project {
  if (p.opening?.fold === fold) return p;
  const next: Project = p.opening ? { ...p, opening: { ...p.opening, fold } } : { ...p, opening: { v: OPENING_VERSION, fold, open: 'front', parked: {} }, ...(p.dustedAs === 1 ? { dustedAs: 2 } : {}) }; // (new pages: each with dust of its own, the front as it was)
  // (only the front's leaf: the back and the page behind it are turned over the same way in both folds)
  const front = pageContent(p, 'front'), behind = OTHER_FACE.front, inside = pageContent(next, behind);
  const over = (f: FoldKind): ['x' | 'y', number] => { const axis = otherFaceAxis(f, 'front'); return [axis, axis === 'x' ? p.canvas.widthPx : p.canvas.heightPx]; };
  const pokes = (list: Pokes['list'], f: FoldKind): Pokes['list'] => { const [axis, size] = over(f); return mirrorPokes(list, size, axis); };
  const burnt = (m: BurnMap, f: FoldKind): BurnMap => { const [axis, size] = over(f), r = mirrorBurn(m, size, axis); return m.met ? { ...r, met: m.met } : r; };
  const was = p.opening?.fold, had = was && inside.pokes ? pokes(pokes(inside.pokes.list, was), fold) : [];
  const list = [...had, ...pokes((front.pokes?.list ?? []).filter((q) => !had.some((o) => o.n === q.n)), fold)];
  // (a mark without its picture has no hole to take along)
  const burn = was && inside.burn?.data ? burnt(burnt(inside.burn, was), fold) : front.burn?.data ? burnt(front.burn, fold) : undefined;
  if (!list.length && !burn) return next;
  return withPageContent(next, behind, { ...inside, ...(list.length ? { pokes: { v: 1, list } } : {}), ...(burn ? { burn } : {}) });
}

/** The card with another content on this page. */
function withPageContent(p: Project, page: PageId, c: PageContent): Project {
  const o = p.opening!;
  return page === o.open ? withOpenContent(p, c, o) : { ...p, opening: { ...o, parked: { ...o.parked, [page]: c } } };
}

/** A single card again: the front stays, the other pages go. */
export function flattenCard(p: Project): Project {
  if (!p.opening) return p;
  // (a single card keeps its shape and what may stick out of it)
  const front = pageProject(p, 'front'), page = switchPage(p, 'front'), { shape } = page.background;
  return { ...front, ...(front.pinches === page.pinches ? {} : { pinches: page.pinches }), layers: page.layers, background: shape ? { ...page.background, shape: withLeaf(shape, null) } : page.background };
}

/**
 * The pieces `ids` of the open page put on `target`, on top of what is there and in the same place; a group that goes
 * whole stays a group. `cloner` = copy (new pieces, the originals stay); without it they move (locked pieces stay).
 */
export function sendToPage(p: Project, ids: readonly ID[], target: PageId, cloner?: LayerCloner): { project: Project; ids: ID[] } {
  const none = { project: p, ids: [] as ID[] };
  if (!p.opening || target === p.opening.open) return none;
  const gi = groupIndex(p);
  const clip = clipboardFor(p, ids);
  if (!cloner) clip.layers = clip.layers.filter((l) => !gi.locked(l));
  if (!clip.layers.length) return none;
  const there = switchPage(p, target);
  const plan = planPaste(there, clip, cloner ?? ((l) => l));
  if (!plan.ok) return none;
  // (the pieces are the same ones or their twins, so a group keeps its name)
  for (const g of plan.groups) g.group.name = clip.groups?.list.find((x) => x.id === g.from)?.name ?? g.group.name;
  let refused = false;
  const pasted = produce(there, (d) => {
    refused = !applyPaste(d, plan).ok;
  });
  if (refused) return none;
  const sent = plan.layers.map((x) => x.layer.id);
  const src = cloner ? p : produce(p, (d) => void applyDeleteGroups(d, clip.layers.map((l) => l.id)));
  const opening = src.opening!;
  return { project: { ...src, opening: { ...opening, parked: { ...opening.parked, [target]: openContent(pasted) } } }, ids: sent };
}
