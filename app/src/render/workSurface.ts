/**
 * The work surface: a finite self-healing cutting mat lying on an infinite table (design notes ZOOM_TEXTURES 3.7 and
 * 3.8, amendments Z8, Z13 and Z14). PURE: no WebGL, no React, no randomness, no clock; the only import is a type.
 * The desk shader (render-desk, lane N3) reads the numbers from here, the viewport (lane W1) reads the pan limit,
 * the scrap and tidy-up code (later) reads the clear zone and the scrap lane.
 *
 * SPACE. Canvas millimetres: the card's top-left corner is the origin, x grows right, y grows DOWN (the space
 * every render pass already uses: pmm = canvas px / pxPerMm). The card therefore always occupies [0, W] x [0, H]
 * and the mat has a (usually negative) x and y. The mat's PRINT space is separate: millimetres measured up and to
 * the right from the mat's lower-left corner (`matLocal`), so the printed ruler reads 0 to 45 cm on an A3 mat.
 *
 * SIZE. The smallest rung of WORK_MAT_RUNGS that holds the card, its clear zone, 25 mm of margin on the three
 * non-scrap sides and a scrap lane on the dominant-hand side. Landscape first; portrait only when it fits a
 * smaller rung. The card sits vertically centred and is pushed towards the non-scrap side, its position snapped to
 * 5 mm (so the printed 5 mm half-lines run through the card's snapped corner).
 *
 * LEFT HAND. `handed: 'left'` mirrors everything about the mat's vertical centre line (the scrap lane, the card
 * offset and the snap, which then applies to the card's top-RIGHT corner so the mirror is exact).
 */
import type { SurfaceKind } from '../model/types';

// ---------------------------------------------------------------------------
// Constants (every number has a one-line reason)
// ---------------------------------------------------------------------------

/** Corner radius of a real self-healing mat (design 3.7). */
export const MAT_RADIUS_MM = 8;
/** Thickness of a real mat: read top-down through a bevel band, a rim and a cast shadow (design 3.7). */
export const MAT_THICK_MM = 3;
/** 10 mm grid line width: real printed grids are finer than the old 0.44 mm (Q15, tune by eye). */
export const MAT_LINE_MM = 0.3;
/** 50 mm bold line width: a bold line is a little under twice the fine one (Q15). */
export const MAT_BOLD_MM = 0.55;
/** Pitch of the fine grid lines. */
export const MAT_GRID_MM = 10;
/** Pitch of the bold lines (every fifth fine line). */
export const MAT_BOLD_EVERY_MM = 50;
/** Pitch of the dashed half-lines (design 3.7). */
export const MAT_HALF_GRID_MM = 5;
/** Pitch of the ticks along the two ruler edges (design 3.7). */
export const MAT_TICK_MM = 1;
/** Width of the numeral strip along the top and left edges (design 3.7). */
export const MAT_RULER_BAND_MM = 12;
/** Height of a ruler digit (design 3.7: legible at 3 px or more). */
export const MAT_DIGIT_MM = 4;
/** Stroke of a ruler digit. */
export const MAT_DIGIT_STROKE_MM = 0.4;
/** Lit bevel band on the rim, the visible part of the 3 mm edge seen from above (design 3.7). */
export const MAT_BEVEL_MM = 0.6;
/** Darker outer line outside the bevel band (design 3.7). */
export const MAT_RIM_LINE_MM = 0.2;
/** Angle rays and the protractor arc from the print origin (design 3.7; the old 100 mm diagonals go). */
export const MAT_ANGLE_DEG: readonly number[] = [30, 45, 60];
/** Radius of the protractor arc from the print origin; fits inside the smallest (A4, 220 mm) mat. */
export const MAT_ARC_MM = 120;
/** Width of the half-lines, and the dashes they are broken into: period and length. Three to a square, the middle one where two half-lines cross. */
export const MAT_HALF_LINE_MM = 0.16;
export const MAT_DASH_MM = { period: MAT_GRID_MM / 3, on: 1.5 } as const;
/** The 1, 5 and 10 mm ticks: line width, and the distances from the mat's edge between which they are drawn. */
export const MAT_TICK_LINE_MM = [0.14, 0.2, 0.26] as const;
export const MAT_TICK_FROM_MM = 0.6;
export const MAT_TICK_TO_MM = [1.6, 2.8, 4.2] as const;
/** The middle of a ruler digit from the mat's edge, and the step from digit to digit. */
export const MAT_DIGIT_IN_MM = 8.5;
export const MAT_DIGIT_STEP_MM = 3;

/** Smallest empty ring around the card in which scraps never land (docs DOC-192). */
export const CLEAR_ZONE_MIN_MM = 8;
/** The clear zone grows with the short side of the card (DOC-192: 12.4 mm on a 5x7). */
export const CLEAR_ZONE_FRACTION = 0.09;
/** Constant part of the clear zone (DOC-192: max(8, 0.09 x short side + 1)). */
export const CLEAR_ZONE_ADD_MM = 1;
/** Empty mat margin on the three non-scrap sides, so the card never hugs the mat edge (design 3.7). */
export const MAT_MARGIN_MM = 25;
/** Scrap lane width as a fraction of the card width, on the dominant-hand side (DOC-196). */
export const SCRAP_LANE_FRACTION = 0.6;
/** The card's corner snaps to the printed 5 mm half-line grid (design 3.7). */
export const CARD_SNAP_MM = 5;
/**
 * A4 is never chosen: the owner answer "zoom-mat-size" (19 Dec 2026) is A3 for every card. 0 keeps the A4 rung in the
 * table (the rung list and its index stay) but no card is small enough to be given it. Bigger cards still grow the mat.
 */
export const A4_MAX_CARD_LONG_MM = 0;
/** Rung growth after A0: real mats stop at A0, bigger cards get 150 mm per step on both sides (design 3.7). */
export const WORK_MAT_STEP_MM = 150;
/** "Show the whole desk" frames the mat plus this much table at the least (Q3). */
export const WHOLE_DESK_MARGIN_MIN_MM = 20;
/** ... and this fraction of the short mat side, so the table reads on every rung (Q3). */
export const WHOLE_DESK_MARGIN_FRACTION = 0.12;
/** Plank width of the wood table; the seam search below keeps seam rows off the card and the mat edges (design 3.7). */
export const TABLE_PLANK_PITCH_MM = 120;
/** No plank seam row nearer than this to a horizontal card or mat edge (a seam on the edge reads as a mistake, verified in the old surface.ts). */
export const TABLE_SEAM_CLEAR_MM = 6;
/** The table pattern's constant x offset is a seeded value below this prime (a prime does not beat with the 120 mm plank pitch or the 5 mm grid). */
export const TABLE_OFFSET_X_RANGE_MM = 997;
/** Seed multiplier of the table's x offset (any odd constant: it only spreads the seeds over the range). */
export const TABLE_OFFSET_X_SPREAD = 37;
/** The rung search stops here (about A0 plus 150 m); unreachable for a card inside the clamped size range, it only keeps the loop finite. */
export const MAX_RUNG_SEARCH = 1000;
/** Card sides below this are clamped: the function stays total for any caller. */
export const MIN_CARD_MM = 10;
/** Card sides above this are clamped (a 3 m card would need an A0+ mat of 5.4 m; Z8: no custom sizes exist yet). */
export const MAX_CARD_MM = 3000;
/** What a NaN or missing card size falls back to: the 5x7 in portrait of CANVAS_PRESETS[0]. */
export const DEFAULT_CARD_MM = { w: 127, h: 177.8 } as const;
/** Floating point slack for fit and containment tests (nanometres). */
export const FIT_EPS_MM = 1e-6;
/** Pixels to millimetres for a CanvasSpec (the same constant as model/units MM_PER_INCH, kept here so the module has no runtime import). */
const MM_PER_INCH = 25.4;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A point in canvas millimetres (structural, so callers can pass any {x, y}). */
export interface Pt {
  x: number;
  y: number;
}
/** A rectangle in canvas millimetres, top-left corner and size. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** sRGB-encoded 0..1 (the space the old surface.ts constants are written in; the shader linearises them). */
export type Rgb = readonly [number, number, number];

export type Handedness = 'right' | 'left';
export type MatOrientation = 'landscape' | 'portrait';

/** The six UI looks (ui/theme/themes.ts ids; a test keeps this list equal to UI_THEMES). */
export const WORK_LOOKS = ['kraft', 'construction', 'newsprint', 'holiday', 'midnight', 'corkboard'] as const;
export type WorkLookId = (typeof WORK_LOOKS)[number];

/** Table kinds of render-desk (design 3.7). */
export type TableKind = 'wood' | 'laminate' | 'bench';
/** Colour variant inside a table kind. */
export type TableVariant = 'oak' | 'walnut' | 'melamine-warm' | 'melamine-grey' | 'bench-dark';
/** Material families of the WebGL surfaces (design 3.8); a board's paper family must never equal one of these. */
export type WorkFamily = 'mat' | 'wood' | 'laminate' | 'paint';
export const WORK_FAMILIES: readonly WorkFamily[] = ['mat', 'wood', 'laminate', 'paint'];

/** One rung of the mat ladder; w and h are the LANDSCAPE size (w >= h). */
export interface WorkMatRung {
  index: number;
  id: string;
  w: number;
  h: number;
}

export interface WorkMat extends Rect {
  /** Centre in canvas mm. */
  cx: number;
  cy: number;
  radius: number;
  thick: number;
  /** Fine and bold printed line widths, mm. */
  lineMm: number;
  boldMm: number;
  /** Mat colour and printed-line colour, sRGB 0..1. */
  colour: Rgb;
  ink: Rgb;
  family: 'mat';
  /** Constant seed for the healed scars and the rubber grain (0..65535, exact in float32). */
  seed: number;
  /** The mat's lower-left corner in canvas mm: the origin of the printed grid and ruler. */
  origin: Pt;
}

export interface WorkTable {
  kind: TableKind;
  variant: TableVariant;
  /** Mean colour, sRGB 0..1: the fallback when every feature is sub-pixel (zoom 0.03) and the mean-luma gate's reference. */
  colour: Rgb;
  family: Exclude<WorkFamily, 'mat'>;
  /** Constant seed (0..65535). */
  seed: number;
  /** Added to the mat-local position before the table pattern is evaluated (no pattern origin on the mat or card edge). */
  offset: Pt;
  /** Plank width the seam rows of `offset.y` were searched with (wood only; harmless otherwise). */
  plankPitch: number;
}

export interface WorkSurface {
  look: WorkLookId;
  handed: Handedness;
  /** The card, canvas mm: always x 0, y 0. */
  card: Rect;
  /** Inner room the mat had to hold: margins, clear zone, card and lane. */
  required: { w: number; h: number };
  rung: WorkMatRung;
  orientation: MatOrientation;
  mat: WorkMat;
  /** Top-left corner of the card measured from the mat's top-left corner (mm, positive). */
  cardOnMat: Pt;
  table: WorkTable;
  /** Empty ring around the card, mm. */
  clearZone: number;
  /** The card grown by the clear zone. */
  clearRect: Rect;
  /** The mat minus the 25 mm margin on the three non-scrap sides (the scrap side has no margin). */
  inner: Rect;
  scrapLane: {
    side: 'left' | 'right';
    /** Required width (0.6 x card width). */
    minWidth: number;
    /** What is really free on that side: from the clear zone to the mat edge, inside the top and bottom margins. */
    rect: Rect;
  };
}

// ---------------------------------------------------------------------------
// The ladder
// ---------------------------------------------------------------------------

/** A4 (tiny cards only), A3 (the floor and the default), A2, A1, A0: real mat sizes in mm, landscape. */
export const WORK_MAT_RUNGS: readonly WorkMatRung[] = [
  { index: 0, id: 'A4', w: 300, h: 220 },
  { index: 1, id: 'A3', w: 450, h: 300 },
  { index: 2, id: 'A2', w: 600, h: 450 },
  { index: 3, id: 'A1', w: 900, h: 600 },
  { index: 4, id: 'A0', w: 1200, h: 900 },
];

/** Rung `index`; past A0 it grows by WORK_MAT_STEP_MM on both sides per step (id 'A0+150', 'A0+300', ...). */
export function workMatRung(index: number): WorkMatRung {
  const i = Math.max(0, Math.floor(index));
  if (i < WORK_MAT_RUNGS.length) return WORK_MAT_RUNGS[i];
  const last = WORK_MAT_RUNGS[WORK_MAT_RUNGS.length - 1];
  const k = i - (WORK_MAT_RUNGS.length - 1);
  return { index: i, id: `${last.id}+${k * WORK_MAT_STEP_MM}`, w: last.w + k * WORK_MAT_STEP_MM, h: last.h + k * WORK_MAT_STEP_MM };
}

// ---------------------------------------------------------------------------
// Per-look pairing (design 3.8)
// ---------------------------------------------------------------------------

/** Self-healing mat green, the colour of the old 'cutting-mat' surface (sRGB 0..1). */
const MAT_GREEN: Rgb = [0.17, 0.33, 0.28];
/** Printed line colour on the green mat, the old surface.ts lineC. */
const INK_GREEN: Rgb = [0.62, 0.72, 0.52];
/** The old flat studio paper (surface kind 0) of the Newsprint look; kept as the mean colour of its grey laminate. */
export const LEGACY_STUDIO_GREY: Rgb = [0.56, 0.55, 0.53];

interface Pairing {
  mat: { colour: Rgb; ink: Rgb };
  table: { kind: TableKind; variant: TableVariant; colour: Rgb; family: Exclude<WorkFamily, 'mat'> };
}

/**
 * Mat and table per look (design 3.8, colours tuned by eye later). Kraft keeps the green mat but gets a laminate
 * table (its chrome is walnut); Construction is green on oak; Newsprint keeps its flat grey as a grey laminate;
 * Holiday burgundy on oak; Midnight black on a dark painted bench; Corkboard sage on walnut.
 */
export const WORK_LOOK_PAIRING: Readonly<Record<WorkLookId, Pairing>> = {
  kraft: {
    mat: { colour: MAT_GREEN, ink: INK_GREEN },
    table: { kind: 'laminate', variant: 'melamine-warm', colour: [0.78, 0.75, 0.7], family: 'laminate' },
  },
  construction: {
    mat: { colour: MAT_GREEN, ink: INK_GREEN },
    table: { kind: 'wood', variant: 'oak', colour: [0.72, 0.6, 0.45], family: 'wood' },
  },
  newsprint: {
    mat: { colour: [0.21, 0.22, 0.23], ink: [0.8, 0.8, 0.78] },
    table: { kind: 'laminate', variant: 'melamine-grey', colour: LEGACY_STUDIO_GREY, family: 'laminate' },
  },
  holiday: {
    mat: { colour: [0.34, 0.09, 0.15], ink: [0.88, 0.76, 0.72] },
    table: { kind: 'wood', variant: 'oak', colour: [0.72, 0.6, 0.45], family: 'wood' },
  },
  midnight: {
    mat: { colour: [0.06, 0.065, 0.075], ink: [0.72, 0.74, 0.78] },
    table: { kind: 'bench', variant: 'bench-dark', colour: [0.17, 0.2, 0.3], family: 'paint' },
  },
  corkboard: {
    mat: { colour: [0.45, 0.53, 0.43], ink: [0.93, 0.94, 0.86] },
    table: { kind: 'wood', variant: 'walnut', colour: [0.3, 0.2, 0.13], family: 'wood' },
  },
};

/** Unknown theme ids fall back to Kraft, like the old viewportDesk() fell back to the green mat. */
export function workLookOf(look: string): WorkLookId {
  return (WORK_LOOKS as readonly string[]).includes(look) ? (look as WorkLookId) : 'kraft';
}

// ---------------------------------------------------------------------------
// Mapping from today's desk (so W1 can replace it)
// ---------------------------------------------------------------------------

/**
 * What Viewport.tsx VIEWPORT_DESK passes to engine.setView({desk}) per look TODAY. W1 deletes it; the new pairing
 * above replaces each entry (cutting-mat -> green mat, none -> grey laminate, linen -> burgundy mat on oak,
 * felt -> black mat on a bench, kraft-desk -> sage mat on walnut). The old kinds stay in use as the 'Lying on'
 * choices of the photographed table (TABLE_FS), which this module does not touch.
 */
export const LEGACY_VIEWPORT_DESK: Readonly<Record<WorkLookId, SurfaceKind>> = {
  kraft: 'cutting-mat',
  construction: 'cutting-mat',
  newsprint: 'none',
  holiday: 'linen',
  midnight: 'felt',
  corkboard: 'kraft-desk',
};
/** The old desk kind of a look (unknown ids: the old default, 'cutting-mat'). */
export function legacyDeskFor(look: string): SurfaceKind {
  return LEGACY_VIEWPORT_DESK[workLookOf(look)];
}
/** The old fixed grid line widths (0.22 and 0.45 mm half-widths in surface.ts), for before/after comparisons only. */
export const LEGACY_MAT_LINE_MM = 0.44;
export const LEGACY_MAT_BOLD_MM = 0.9;

// ---------------------------------------------------------------------------
// Small pure helpers
// ---------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function sane(v: number, fallback: number): number {
  return Number.isFinite(v) ? clamp(v, MIN_CARD_MM, MAX_CARD_MM) : fallback;
}

/** 32-bit FNV-1a of a string folded to 16 bits: a constant seed that is exact in float32. */
function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return ((h >>> 0) ^ (h >>> 16)) & 0xffff;
}

export function inflateRect(r: Rect, d: number): Rect {
  return { x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d };
}

/** True when `inner` lies inside `outer` (within eps). */
export function rectContains(outer: Rect, inner: Rect, eps = FIT_EPS_MM): boolean {
  return inner.x >= outer.x - eps && inner.y >= outer.y - eps && inner.x + inner.w <= outer.x + outer.w + eps && inner.y + inner.h <= outer.y + outer.h + eps;
}

/** The nearest multiple of `step` inside [lo, hi]; when the interval holds none, `value` clamped into it. */
function snapWithin(value: number, lo: number, hi: number, step: number): number {
  const v = clamp(value, lo, hi);
  const s = Math.round(v / step) * step;
  if (s >= lo - FIT_EPS_MM && s <= hi + FIT_EPS_MM) return s;
  const up = Math.ceil((lo - FIT_EPS_MM) / step) * step;
  const dn = Math.floor((hi + FIT_EPS_MM) / step) * step;
  if (up <= hi + FIT_EPS_MM) return s < lo ? up : dn;
  return v;
}

/** The clear zone of a card: max(8, 0.09 x short side + 1) mm (12.4 mm on a 5x7). */
export function clearZoneMm(cardWmm: number, cardHmm: number): number {
  return Math.max(CLEAR_ZONE_MIN_MM, CLEAR_ZONE_FRACTION * Math.min(cardWmm, cardHmm) + CLEAR_ZONE_ADD_MM);
}

/** The required width of the scrap lane: 0.6 x the card width. */
export function scrapLaneMm(cardWmm: number): number {
  return SCRAP_LANE_FRACTION * cardWmm;
}

/** The inner room a card needs (before any mat is chosen): margins, clear zone, card, clear zone, scrap lane / margins, clear zone. */
export function requiredRoomMm(cardWmm: number, cardHmm: number): { w: number; h: number } {
  const cz = clearZoneMm(cardWmm, cardHmm);
  return { w: MAT_MARGIN_MM + cz + cardWmm + cz + scrapLaneMm(cardWmm), h: 2 * (MAT_MARGIN_MM + cz) + cardHmm };
}

/**
 * The smallest rung that holds the room; landscape first, portrait only when it fits a smaller rung (at one rung
 * both orientations are tried landscape first, and a portrait fit before any landscape fit is a smaller rung).
 * A4 is always skipped (A3 is the floor for every card).
 */
export function chooseMatRung(cardWmm: number, cardHmm: number): { rung: WorkMatRung; orientation: MatOrientation; w: number; h: number } {
  const need = requiredRoomMm(cardWmm, cardHmm);
  const longSide = Math.max(cardWmm, cardHmm);
  for (let i = 0; i < MAX_RUNG_SEARCH; i++) {
    if (i === 0 && longSide > A4_MAX_CARD_LONG_MM) continue;
    const rung = workMatRung(i);
    if (rung.w + FIT_EPS_MM >= need.w && rung.h + FIT_EPS_MM >= need.h) return { rung, orientation: 'landscape', w: rung.w, h: rung.h };
    if (rung.h + FIT_EPS_MM >= need.w && rung.w + FIT_EPS_MM >= need.h) return { rung, orientation: 'portrait', w: rung.h, h: rung.w };
  }
  // unreachable for a card inside [MIN_CARD_MM, MAX_CARD_MM]; kept so the function is total
  const rung = workMatRung(MAX_RUNG_SEARCH - 1);
  return { rung, orientation: 'landscape', w: rung.w, h: rung.h };
}

/**
 * Seam rows of the wood table are at (mat-local y + offset) a multiple of the plank pitch. Searches the offset in
 * 1 mm steps from a seeded start for one that keeps every horizontal mat and card edge TABLE_SEAM_CLEAR_MM away
 * from a seam row (four bands of 12 mm in a 120 mm period always leave room).
 */
function seamOffsetY(seed: number, edgesY: number[]): number {
  const P = TABLE_PLANK_PITCH_MM;
  const base = seed % P;
  let best = base;
  let bestD = -1;
  for (let j = 0; j < P; j++) {
    const off = (base + j) % P;
    let d = Infinity;
    for (const e of edgesY) {
      const r = (((e + off) % P) + P) % P;
      d = Math.min(d, r, P - r);
    }
    if (d >= TABLE_SEAM_CLEAR_MM) return off;
    if (d > bestD) {
      bestD = d;
      best = off;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// The spec
// ---------------------------------------------------------------------------

/**
 * The work surface for a card of cardWmm x cardHmm millimetres, a dominant hand and a UI look. Deterministic and
 * total: NaN sizes fall back to DEFAULT_CARD_MM, sizes are clamped to [MIN_CARD_MM, MAX_CARD_MM], an unknown hand
 * is 'right' and an unknown look is 'kraft'.
 */
export function workSurfaceFor(cardWmm: number, cardHmm: number, handed: Handedness, look: string): WorkSurface {
  const W = sane(cardWmm, DEFAULT_CARD_MM.w);
  const H = sane(cardHmm, DEFAULT_CARD_MM.h);
  const hand: Handedness = handed === 'left' ? 'left' : 'right';
  const lookId = workLookOf(look);
  const pairing = WORK_LOOK_PAIRING[lookId];

  const cz = clearZoneMm(W, H);
  const lane = scrapLaneMm(W);
  const required = requiredRoomMm(W, H);
  const pick = chooseMatRung(W, H);
  const mw = pick.w;
  const mh = pick.h;

  // Vertical: centred between the two margins, snapped to 5 mm inside them.
  const edge = MAT_MARGIN_MM + cz;
  const oy = snapWithin((mh - H) / 2, edge, mh - H - edge, CARD_SNAP_MM);

  // Horizontal: `m` is the distance from the card to the mat edge on the NON-scrap side. The card plus its clear
  // zone and its lane is centred on the mat (so the card leans to the non-scrap side), kept inside the margins.
  const mLo = edge;
  const mHi = mw - W - cz - lane;
  const m = snapWithin(clamp((mw - (W + cz + lane)) / 2, mLo, mHi), mLo, mHi, CARD_SNAP_MM);
  const ox = hand === 'left' ? mw - W - m : m;

  const mat: WorkMat = {
    x: 0 - ox,
    y: 0 - oy,
    w: mw,
    h: mh,
    cx: 0 - ox + mw / 2,
    cy: 0 - oy + mh / 2,
    radius: MAT_RADIUS_MM,
    thick: MAT_THICK_MM,
    lineMm: MAT_LINE_MM,
    boldMm: MAT_BOLD_MM,
    colour: pairing.mat.colour,
    ink: pairing.mat.ink,
    family: 'mat',
    seed: seedOf(`${lookId}:mat`),
    origin: { x: 0 - ox, y: 0 - oy + mh },
  };

  const clearRect: Rect = { x: 0 - cz, y: 0 - cz, w: W + 2 * cz, h: H + 2 * cz };
  const inner: Rect = { x: hand === 'left' ? mat.x : mat.x + MAT_MARGIN_MM, y: mat.y + MAT_MARGIN_MM, w: mw - MAT_MARGIN_MM, h: mh - 2 * MAT_MARGIN_MM };
  const laneRect: Rect =
    hand === 'left'
      ? { x: mat.x, y: inner.y, w: clearRect.x - mat.x, h: inner.h }
      : { x: clearRect.x + clearRect.w, y: inner.y, w: mat.x + mat.w - (clearRect.x + clearRect.w), h: inner.h };

  const tableSeed = seedOf(`${lookId}:table`);
  const table: WorkTable = {
    kind: pairing.table.kind,
    variant: pairing.table.variant,
    colour: pairing.table.colour,
    family: pairing.table.family,
    seed: tableSeed,
    offset: {
      x: (tableSeed * TABLE_OFFSET_X_SPREAD) % TABLE_OFFSET_X_RANGE_MM,
      y: seamOffsetY(tableSeed, [0, mh, mh - oy, mh - oy - H]),
    },
    plankPitch: TABLE_PLANK_PITCH_MM,
  };

  return {
    look: lookId,
    handed: hand,
    card: { x: 0, y: 0, w: W, h: H },
    required,
    rung: pick.rung,
    orientation: pick.orientation,
    mat,
    cardOnMat: { x: ox, y: oy },
    table,
    clearZone: cz,
    clearRect,
    inner,
    scrapLane: { side: hand === 'left' ? 'left' : 'right', minWidth: lane, rect: laneRect },
  };
}

/** The same from a CanvasSpec (widthPx, heightPx and dpi): the card size in mm is px x 25.4 / dpi. */
export function workSurfaceForCanvas(canvas: { widthPx: number; heightPx: number; dpi: number }, handed: Handedness, look: string): WorkSurface {
  const k = MM_PER_INCH / canvas.dpi;
  return workSurfaceFor(canvas.widthPx * k, canvas.heightPx * k, handed, look);
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** Signed distance (mm, negative inside) from a canvas-mm point to the mat's rounded rectangle. */
export function matSdf(spec: Pick<WorkSurface, 'mat'>, p: Pt): number {
  const m = spec.mat;
  const qx = Math.abs(p.x - m.cx) - (m.w / 2 - m.radius);
  const qy = Math.abs(p.y - m.cy) - (m.h / 2 - m.radius);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - m.radius;
}

/** What lies under a canvas-mm point: the mat, or the (infinite) table around it. */
export function surfaceAt(spec: Pick<WorkSurface, 'mat'>, p: Pt): 'mat' | 'table' {
  return matSdf(spec, p) <= 0 ? 'mat' : 'table';
}

/** The printed-grid position of a canvas-mm point: mm right and mm UP from the mat's lower-left corner. */
export function matLocal(spec: Pick<WorkSurface, 'mat'>, p: Pt): Pt {
  return { x: p.x - spec.mat.origin.x, y: spec.mat.origin.y - p.y };
}

/** What "Show the whole desk" frames: the mat with some table around it (the pan rule is the view's own, ui/viewport/panClamp). */
export function showWholeDeskRect(spec: Pick<WorkSurface, 'mat'>): Rect {
  const d = Math.max(WHOLE_DESK_MARGIN_MIN_MM, WHOLE_DESK_MARGIN_FRACTION * Math.min(spec.mat.w, spec.mat.h));
  return inflateRect(spec.mat, d);
}
