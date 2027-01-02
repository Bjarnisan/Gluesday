/**
 * What a card remembers of having been crumpled (`Project.crease`). Small and pure: everything heavy (the simulation, the film)
 * is loaded only when somebody crumples a card, and the sheet itself is a binary asset (format.ts). A card without the key is
 * stored, drawn and compiled exactly as before the key existed.
 */
import type { FoldKind, PageId } from '../model/pages';
import { getPaperType } from '../model/papers';
import { hasSkin } from '../model/paperSides';
import type { ID, Layer, Project, Transform } from '../model/types';

export const CREASE_VERSION = 1;
export const CREASE_MIME = 'application/x-gluesday-creases';
/** Crumpled more often than this: the oldest creases are lost in the new ones. */
export const MAX_SHEETS = 3;
/** Every "Smooth it more" leaves this share of the height, and never less than this of the first. */
const SMOOTH_STEP = 0.72;
export const RELIEF_FLOOR = 0.24;

/** A letter that has let go: turned about its last glue, shifted, one side up; or fallen off altogether. */
export interface LetterPose {
  /** Radians, and canvas px. */
  turn: number;
  dx: number;
  dy: number;
  gone?: true;
}

export interface LooseLetters {
  /** The words they belong to: once the text is changed they are other letters, all in their place. */
  text: string;
  at: Record<string, LetterPose>;
}

export interface CardCrease {
  v: typeof CREASE_VERSION;
  /** Crumpled since 27 Dec 2026: in Standard the creases throw shadows of their own and have a thin line that catches the light. */
  lit?: 1;
  /** The crumpled sheets (assets), oldest first. */
  sheets: ID[];
  /** How much of the height is left, 1 = as the palm left it. */
  relief: number;
  /** The page of a folding card that lay on top when it was crumpled: the paper's other side has the same creases, turned over. */
  page?: PageId;
  /** One page taken out as a card of its own (model/pages.ts pageProject): how the creases lie on it. */
  view?: CreaseView;
  /** What lay on the card when it was crumpled, and where: those pieces are creased and take their creases along when they move. */
  at: Record<ID, Transform>;
  /** Letters that let go, by layer and by letter (the number in the piece's key). */
  letters?: Record<ID, LooseLetters>;
  /** Pieces that came off, with their place in the pile and the page they were on (none: a flat card, or an older file), so that they can be put back. */
  fell?: { layer: Layer; index: number; page?: PageId }[];
  /**
   * Only on a throw-away copy of the card that becomes a picture, never stored: 'straight' = the card has its straight edges (what
   * is printed, and parts that are put together again); 'cut' = the picture is see-through beyond the wavy edge.
   */
  edge?: 'straight' | 'cut';
}

/** The copy of a card for a picture of its own, see-through where the crumpled card does not reach. The card itself without creases. */
export const cutOut = (p: Project): Project => (p.crease ? { ...p, crease: { ...p.crease, edge: 'cut' } } : p);
/** The copy of a card for paper. */
export const straightEdge = (p: Project): Project => (p.crease ? { ...p, crease: { ...p.crease, edge: 'straight' } } : p);

/** One press of "Smooth it more". Null: it is as smooth as it gets. */
export function smoothed(c: CardCrease): CardCrease | null {
  if (c.relief <= RELIEF_FLOOR) return null;
  return { ...c, relief: Math.max(RELIEF_FLOOR, Math.round(c.relief * SMOOTH_STEP * 1000) / 1000) };
}
export const canSmooth = (c: CardCrease | undefined): boolean => !!c && c.relief > RELIEF_FLOOR;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isPage = (v: unknown): v is PageId => v === 'front' || v === 'inside-left' || v === 'inside-right' || v === 'back';

function readTransform(v: unknown): Transform | null {
  if (!isObj(v) || !fin(v.x) || !fin(v.y) || !fin(v.rotation) || !fin(v.scale) || v.scale <= 0) return null;
  return { x: v.x, y: v.y, rotation: v.rotation, scale: v.scale, ...(fin(v.aspect) && v.aspect > 0 && v.aspect !== 1 ? { aspect: v.aspect } : {}), flipX: v.flipX === true };
}

/**
 * An untrusted `crease` value. Undefined when there is nothing usable (also when the sheets are not in the file): the card is then
 * flat again, but opens. `readLayer` reads a fallen piece by the same rules as a piece on the card.
 */
export function normalizeCrease(raw: unknown, hasAsset: (id: ID) => boolean, readLayer: (raw: unknown) => Layer | null): CardCrease | undefined {
  if (!isObj(raw) || raw.v !== CREASE_VERSION || !Array.isArray(raw.sheets)) return undefined;
  const sheets = raw.sheets.filter((s): s is string => typeof s === 'string' && hasAsset(s)).slice(-MAX_SHEETS);
  if (!sheets.length) return undefined;
  const at: CardCrease['at'] = {};
  if (isObj(raw.at)) for (const [id, t] of Object.entries(raw.at)) {
    const q = readTransform(t);
    if (q) at[id] = q;
  }
  const out: CardCrease = { v: CREASE_VERSION, sheets, relief: fin(raw.relief) ? Math.min(1, Math.max(RELIEF_FLOOR, raw.relief)) : 1, at };
  if (raw.lit === 1) out.lit = 1;
  if (isPage(raw.page)) out.page = raw.page;
  if (isObj(raw.view)) out.view = { fx: raw.view.fx === true, fy: raw.view.fy === true, up: raw.view.up === -1 ? -1 : 1 };
  if (isObj(raw.letters)) {
    const letters: NonNullable<CardCrease['letters']> = {};
    for (const [id, set] of Object.entries(raw.letters)) {
      if (!isObj(set)) continue;
      const mine: Record<string, LetterPose> = {};
      for (const [k, p] of Object.entries(isObj(set.at) ? set.at : {})) if (isObj(p) && fin(p.turn) && fin(p.dx) && fin(p.dy)) mine[k] = { turn: p.turn, dx: p.dx, dy: p.dy, ...(p.gone === true ? { gone: true as const } : {}) };
      if (Object.keys(mine).length && typeof set.text === 'string') letters[id] = { text: set.text, at: mine };
    }
    if (Object.keys(letters).length) out.letters = letters;
  }
  if (Array.isArray(raw.fell)) {
    const fell = raw.fell.flatMap((f) => {
      const layer = isObj(f) ? readLayer(f.layer) : null;
      const page = isObj(f) ? f.page : undefined;
      return layer ? [{ layer, index: fin((f as { index: unknown }).index) ? Math.max(0, Math.floor((f as { index: number }).index)) : Infinity, ...(page === undefined ? {} : { page: isPage(page) ? page : ('front' as const) }) }] : [];
    });
    if (fell.length) out.fell = fell.slice(0, 200);
  }
  return out;
}

/**
 * How the creases lie on a page: mirrored along x or y, and `up` = -1 on the other side of the paper (a ridge is a valley there).
 * Folded, the front and the right inside page face up, and the two leaves were crumpled together. The mirroring follows from where
 * each page has its fold (model/pages.ts HINGE_EDGE).
 */
export interface CreaseView {
  fx: boolean;
  fy: boolean;
  up: 1 | -1;
}
export function creaseView(c: CardCrease, page: PageId | undefined, fold: FoldKind = 'side'): CreaseView {
  if (c.view && !page) return c.view;
  const down = (p: PageId) => p === 'inside-left' || p === 'back';
  const tall = (p: PageId) => p === 'inside-left' && fold === 'top';
  const a = page ?? 'front', b = c.page ?? 'front';
  return { fx: (down(a) && !tall(a)) !== (down(b) && !tall(b)), fy: tall(a) !== tall(b), up: down(a) === down(b) ? 1 : -1 };
}

/** The crumpled card's own cracks (render/creaseDraw.ts, raytrace/shape/creases.ts) need not be drawn where print broke: that is in the pictures already. Still for a card that is
 *  one coloured skin (a magazine page, gift wrap): it has no picture to break. */
export const inPictures = (p: Project): boolean => !!p.crackedAs && (!!p.background.imageAssetId || !hasSkin(getPaperType(p.background.paper.type)));
