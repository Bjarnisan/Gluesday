/**
 * The desk around the card (docs/REQUIREMENTS.md DOC-185 to DOC-206): what is STORED (an event log, `Project.desk`) and what
 * is DERIVED from it (the scraps that are drawn). Types and limits only.
 *
 *   edit ──record.ts──> DeskEvent[] in the project (undo, save, reopen)
 *                            │  + the live pieces, the skill faders, the card size, the hand
 *                            └──scene.ts──> DeskScene: scraps with outlines in mm and a place on the desk ──> a DeskPainter
 *
 * Never stored: pixels, placed scraps, and the outline of a piece that is still on the card (the card itself has it).
 */
import type { MarkTool } from '../build/marks/types';
import type { CutToolId, GlueTypeId, ID, Layer, PaperTypeId, RGB, TapeKind, Vec2 } from '../model/types';

/** Version of the `desk` block. A block from a newer version is left out on open (project/zip.ts), the card still opens. */
export const DESK_VERSION = 1;
/** Stored coordinates are whole numbers of this many millimetres. */
export const DESK_UNIT_MM = 0.05;
/** Most events a card keeps; the oldest go first (as if swept off the desk). */
export const DESK_MAX_EVENTS = 300;
/** Most points of one stored ring, rings of one piece and pieces of one event. */
export const DESK_MAX_RING_POINTS = 240;
export const DESK_MAX_RINGS = 24;
export const DESK_MAX_PIECES = 40;
/** 'Keep it tidy as I go' leaves this many of the newest events where they fell (DOC-203). */
export const AUTO_TIDY_KEEP = 8;

/** A closed ring as x0, y0, x1, y1, ... in DESK_UNIT_MM, in the frame of the piece (its centre is 0, 0). */
export type DeskRing = number[];
/** The paper pieces of one layer: per piece its outer ring, then its holes. */
export type DeskOutline = DeskRing[][];

/** What a scrap is made of. A picture is only named, never copied: when the card no longer has it, the paper is drawn blank. */
export interface DeskPaper {
  t: PaperTypeId;
  /** Colour of the face (absent = the paper's own colour). One per piece for lettering in several colours. */
  c?: RGB | RGB[];
  /** The photo printed on it: asset id, crop in source px, and the printed size in mm (centred on the piece's frame). */
  pic?: { a: ID; crop: [number, number, number, number]; w: number; h: number };
  /** It shows its own colour and no print: a tear has only a barely paler rim (absent = only on a dyed sheet). */
  own?: true;
  /** Research level of the hand that made it, when not the middle one: a tear is as wide as this hand's. */
  r?: number;
  /** Grain angle in the piece's frame, radians (absent = 0). */
  g?: number;
}

/** A pen line on a deleted piece, in the piece's frame: it stays on the scrap. */
export interface DeskInk {
  t: MarkTool;
  c: RGB;
  /** Tip width and the points x, y, ..., in DESK_UNIT_MM. */
  w: number;
  p: number[];
}
/** Most lines kept with one piece, and points of one line (more are thinned out). */
export const DESK_MAX_INK = 60;
export const DESK_MAX_INK_POINTS = 200;

interface EventBase {
  /** `s<number>`, rising: the order things landed in. (Named `id` so the undo codec matches events one by one.) */
  id: string;
  /** Seed of everything random about this event (made from the action itself, DOC-201). */
  sd: number;
  /** The pile this lands in (desk/piles.ts). Films and specks lie where they fell and have none. */
  pile?: PileSpot;
}

/** A pile: what it is made of, its middle (card mm, right-hand frame) and how far it reaches, all in DESK_UNIT_MM. */
export interface PileSpot {
  k: string;
  x: number;
  y: number;
  r: number;
}

/** A piece was cut out. While `of` is on the card and not cut again the outline is read from the card; `was` freezes it. */
export interface CutEvent extends EventBase {
  k: 'cut';
  of: ID;
  was?: FrozenCut;
}
export interface FrozenCut {
  tool: CutToolId;
  paper: DeskPaper;
  out: DeskOutline;
}

/** How a deleted piece was got rid of. Decided once, then history (DOC-195). */
export type DiscardManner = 'aside' | 'ripped' | 'ball' | 'scattered' | 'wad';
export interface DiscardEvent extends EventBase {
  k: 'discard';
  of: ID;
  how: DiscardManner;
  tool: CutToolId;
  paper: DeskPaper;
  out: DeskOutline;
  /** It tore on its way off: the torn edge (x, y, ..., desk units). `out` is then what came off: bitten, or the two halves. */
  torn?: number[];
  /** What had been drawn on it. */
  ink?: DeskInk[];
  /** It was mirrored on the card (`out` is in its own frame). */
  flip?: true;
  /** Thrown with some feeling: 0..1 further than usual (absent = 0). */
  far?: number;
  /** The layer as it was, so that it can be fetched back (desk/putBack.ts). Absent (an older file) = it stays here. */
  src?: Layer;
  /** The glitter that was made on its bright spots: laid again when it is fetched back. */
  spots?: import('../glitter/spots/record').KeptSpots;
  /** The scraps of this event that have been fetched back already (ScrapShape.key). */
  taken?: string[];
}

/** Tape: the torn-off end left when a strip was laid, or the wad a removed strip was rolled into. */
export interface TapeEvent extends EventBase {
  k: 'tape';
  of: ID;
  what: 'end' | 'wad';
  tape: TapeKind;
  c: RGB;
  /** Strip width and length, mm. */
  w: number;
  l: number;
}

/** Glue that ran off the card (discs in card mm: x, y, r in DESK_UNIT_MM), or drips from the nozzle (`drip`). */
export interface FilmEvent extends EventBase {
  k: 'film';
  glue: GlueTypeId;
  discs?: number[];
  drip?: true;
}

/** Glitter that went over the edge. */
export interface SpecksEvent extends EventBase {
  k: 'specks';
  c: RGB;
  /** Flakes drawn (1..400), and the way they went, degrees clockwise from the top of the card. */
  n: number;
  dir: number;
}

/** The backing a sticker was peeled off. Its outline is read from the card while the sticker is there. */
export interface LinerEvent extends EventBase {
  k: 'liner';
  of: ID;
  /** Peeled off a sheet: a piece of the sheet with a sticker-shaped gap. Absent = a single die-cut backing. */
  kiss?: true;
  was?: { clear?: true; out: DeskOutline };
}

/** The round dots a hole punch took out of one paper (desk/dots.ts). Per dot: the hole's seed, then its width and the place on the paper in DESK_UNIT_MM. */
export interface DotEvent extends EventBase {
  k: 'dot';
  paper: DeskPaper;
  dots: number[];
  /** The piece they came out of was mirrored on the card. */
  flip?: true;
}
/** Most dots of one event. */
export const DOTS_MOST = 400;

export type DeskEvent = CutEvent | DiscardEvent | TapeEvent | FilmEvent | SpecksEvent | LinerEvent | DotEvent;

/** `Project.desk`. Absent = a clean desk with every setting at its default. */
export interface Desk {
  v: 1;
  events: DeskEvent[];
  /** Everything up to and including event number `tidy` has been stacked and heaped. */
  tidy?: number;
  /** 'Keep it tidy as I go' (DOC-203). */
  auto?: true;
  /** 'I cut with my left hand' (DOC-196). */
  left?: true;
  /** 'Scraps in the picture' (DOC-206). */
  pic?: true;
}

// ---------------------------------------------------------------------------------------------------------------------
// Derived: what a painter gets
// ---------------------------------------------------------------------------------------------------------------------

export type ScrapKind =
  | 'sheet' // the rest of the sheet, with a window where the piece was
  | 'snip' // a trimming that carries part of the cut edge
  | 'strip' // the same, torn off
  | 'hole' // the middle of a hole, dropped out
  | 'dot' // what the hole punch took out
  | 'sliver' // a hair-thin second cut
  | 'char' // burnt flake
  | 'ash'
  | 'piece' // a deleted piece, set aside whole
  | 'half' // one half of a ripped piece
  | 'letter' // one letter of deleted lettering
  | 'ball' // crumpled up
  | 'wad' // a sticker or tape folded onto itself
  | 'tape-end'
  | 'liner'
  | 'film'
  | 'specks';

/** Which points of the outline are the complementary cut edge; everything else is the edge of the sheet it came from. */
export type CutSpan = 'all' | 'none' | { ring: number; from: number; to: number };

/** The cut edge of a scrap: the piece's own edge seen from the waste side (DOC-189). */
export interface ScrapEdge {
  tool: CutToolId;
  span: CutSpan;
  /** 'waste': a scissors roll-over is mirrored and a tear lip sits on the opposite face. 'piece': the scrap IS the piece. */
  side: 'waste' | 'piece';
  /** Laser and burnt edges: width of the brown band on the waste side, mm (0 = none). */
  heatMm: number;
  /** Laser: the way the smoke was drawn over the waste (unit vector in the scrap's frame), or null. */
  smoke: Vec2 | null;
}

/** One scrap before it is put anywhere: outline in mm around its own middle. */
export interface ScrapShape {
  /** Stable name inside the scene: `<event id>:<n>`; the same scrap keeps it when the faders move. */
  key: string;
  event: string;
  kind: ScrapKind;
  /** Even-odd rings, mm. Films and specks use `discs` instead and have none. */
  rings: Vec2[][];
  /** Films and specks: [x, y, r] in card mm (they do not get placed). */
  discs?: [number, number, number][];
  /** Where the scrap's middle was in the frame of the piece: outline + off = piece coordinates (also places the print). */
  off: Vec2;
  /** Paper area, mm². */
  area: number;
  edge: ScrapEdge;
  /** A ripped piece: where on its outline it was ripped (always bare torn paper, whatever cut the rest). */
  rip?: { ring: number; from: number; to: number }[];
  paper: DeskPaper;
  /** Which piece of the layer it came from (picks the colour of lettering). */
  part: number;
  tape?: TapeKind;
  glue?: GlueTypeId;
  clear?: boolean;
  /** Pen lines on it, in the frame of the piece (as `outline + off`). */
  ink?: DeskInk[];
  /** The name of its last picture from the delete, if one is at hand (desk/pictures.ts). */
  shot?: string;
  /** Drawn mirrored, face and all (a piece that was mirrored on the card). */
  flip?: boolean;
  /** Fetched back to the card: not there any more (the others of its event lie where they lay). */
  gone?: true;
  /** Thrown further than usual, 0..1. */
  far?: number;
  seed: number;
  /** The pile of its event, mm. */
  pile?: { x: number; y: number };
}

/** A scrap on the desk. */
export interface PlacedScrap extends ScrapShape {
  /** Card millimetres (the card is 0,0 .. W,H), the middle of the scrap. */
  x: number;
  y: number;
  /** Radians, clockwise on the screen. */
  rot: number;
  /** Lying on its face: mirror the outline left to right before turning it. */
  faceDown: boolean;
  /** Paint order, lowest first. */
  z: number;
  /** Stacked or heaped by Tidy up. */
  tidied: boolean;
  /** Only while it is moving: 0 gone .. 1 there (absent = 1). */
  alpha?: number;
}

export interface DeskScene {
  /** Card size, mm. */
  card: { w: number; h: number };
  /** Empty ring around the card, mm: only films and specks may lie in it (DOC-192). */
  clearMm: number;
  hand: 'left' | 'right';
  scraps: PlacedScrap[];
}

/**
 * THE drawing contract: a painter gets a scene (plain data, mm) and a view, and draws every scrap in `z` order. It decides
 * nothing: not what lies there, not where. desk/ui/paint2d.ts is the first one (a 2D canvas over the viewport); a WebGL pass
 * in the renderer can take its place without touching the model.
 */
export interface DeskPainter {
  paint(scene: DeskScene, view: DeskView): void;
  /** The same picture on a canvas out of sight, a scrap with each step; tells about how many px the step drew. */
  steps?(scene: DeskScene, view: DeskView, on: HTMLCanvasElement | OffscreenCanvas): Generator<number, void, void>;
  dispose(): void;
}
export interface DeskView {
  /** Screen px of card (0, 0), and screen px per card mm. */
  x: number;
  y: number;
  pxPerMm: number;
  width: number;
  height: number;
  dpr: number;
  /** The desk's light: unit vector towards the lamp (x right, y down, z up) and what a flat white sheet reflects (linear). */
  light: { dir: readonly [number, number, number]; rgb: readonly [number, number, number] };
  /** Card mm rectangle that is not painted on (the photographed picture, unless scraps belong in it); null = only the card. */
  keepOut: { x0: number; y0: number; x1: number; y1: number } | null;
  /** Paint on the card too (the scrap in somebody's hand). */
  overCard?: boolean;
  /** Something is moving (a zoom, a tidy-up): a quick picture will do, a full one follows when it rests. */
  draft?: boolean;
  /** While things move: so long (ms) a picture may take to draw scraps that are only just coming into sight; the others come with the next ones. */
  comingMs?: number;
}
