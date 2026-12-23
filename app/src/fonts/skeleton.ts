/**
 * Single-stroke skeleton alphabet (centre lines) used by the paper-built fonts: torn strips,
 * kinder wobble, folded ribbon, hole-punch dots, origami facets and the snipped block letters.
 *
 * Units: "cap units". Centre-line top = 0, baseline = 1, x to the right, y DOWN. A font adds its
 * stroke width around the centre lines (so the painted letter spans -sw/2 .. 1 + sw/2 and the
 * caller scales by 1 / (1 + sw) to hit the cap height).
 *
 * Stroke DSL (one string per stroke = one continuous pen/strip path):
 *   M x y            move
 *   L x y            line
 *   A cx cy rx ry a0 a1   elliptical arc, angles in degrees, 0 = +x, 90 = down (screen clockwise),
 *                    sweeping from a0 to a1 (either direction). A line is implied from the pen to
 *                    the arc start.
 *   Z                close (marks the stroke closed)
 * Lowercase letters are drawn as small caps. Accented letters are composed from base + accent.
 */
import type { Vec2 } from '../model/types';

type Seg = { t: 'L'; a: Vec2; b: Vec2 } | { t: 'A'; cx: number; cy: number; rx: number; ry: number; a0: number; a1: number };

export interface SkelStroke {
  segs: Seg[];
  closed: boolean;
  /** A stroke of its own width, in cap units. Absent = the font's. */
  sw?: number;
}

export interface SkelGlyph {
  /** Centre-line advance width (without stroke width / side bearings). */
  width: number;
  strokes: SkelStroke[];
  /** Round dots ('.', 'i' dots, diaeresis): centre points. */
  dots: Vec2[];
  /** Filled shapes (heart, star): closed polygons in cap units. */
  fills: Vec2[][];
}

interface GlyphDef {
  w: number;
  s?: string[];
  d?: Vec2[];
  f?: 'heart' | 'star';
}

const DEFS: Record<string, GlyphDef> = {
  A: { w: 0.72, s: ['M0 1 L0.36 0 L0.72 1', 'M0.14 0.64 L0.58 0.64'] },
  B: { w: 0.6, s: ['M0 1 L0 0 L0.32 0 A0.32 0.245 0.245 0.245 -90 90 L0 0.49', 'M0 0.49 L0.34 0.49 A0.34 0.745 0.255 0.255 -90 90 L0 1'] },
  C: { w: 0.74, s: ['A0.42 0.5 0.42 0.5 -42 -318'] },
  D: { w: 0.66, s: ['M0 0 L0 1 L0.28 1 A0.28 0.5 0.38 0.5 90 -90 L0 0 Z'] },
  E: { w: 0.58, s: ['M0.58 0 L0 0 L0 1 L0.58 1', 'M0 0.5 L0.48 0.5'] },
  F: { w: 0.56, s: ['M0.56 0 L0 0 L0 1', 'M0 0.5 L0.46 0.5'] },
  G: { w: 0.86, s: ['A0.43 0.5 0.43 0.5 -40 -360 L0.5 0.5'] },
  H: { w: 0.62, s: ['M0 0 L0 1', 'M0.62 0 L0.62 1', 'M0 0.5 L0.62 0.5'] },
  I: { w: 0, s: ['M0 0 L0 1'] },
  J: { w: 0.46, s: ['M0.46 0 L0.46 0.7 A0.23 0.7 0.23 0.3 0 165'] },
  K: { w: 0.62, s: ['M0 0 L0 1', 'M0.58 0 L0.03 0.57', 'M0.21 0.39 L0.62 1'] },
  L: { w: 0.54, s: ['M0 0 L0 1 L0.54 1'] },
  M: { w: 0.8, s: ['M0 1 L0 0 L0.4 0.66 L0.8 0 L0.8 1'] },
  N: { w: 0.64, s: ['M0 1 L0 0 L0.64 1 L0.64 0'] },
  O: { w: 0.88, s: ['A0.44 0.5 0.44 0.5 -90 270 Z'] },
  P: { w: 0.58, s: ['M0 1 L0 0 L0.32 0 A0.32 0.26 0.26 0.26 -90 90 L0 0.52'] },
  Q: { w: 0.88, s: ['A0.44 0.5 0.44 0.5 -90 270 Z', 'M0.52 0.7 L0.9 1.06'] },
  R: { w: 0.6, s: ['M0 1 L0 0 L0.32 0 A0.32 0.26 0.26 0.26 -90 90 L0 0.52', 'M0.27 0.52 L0.6 1'] },
  S: { w: 0.62, s: ['A0.3 0.25 0.29 0.25 -20 -270 A0.31 0.75 0.31 0.25 -90 160'] },
  T: { w: 0.66, s: ['M0 0 L0.66 0', 'M0.33 0 L0.33 1'] },
  U: { w: 0.64, s: ['M0 0 L0 0.64 A0.32 0.64 0.32 0.36 180 0 L0.64 0'] },
  V: { w: 0.7, s: ['M0 0 L0.35 1 L0.7 0'] },
  W: { w: 0.98, s: ['M0 0 L0.23 1 L0.49 0.3 L0.75 1 L0.98 0'] },
  X: { w: 0.66, s: ['M0 0 L0.66 1', 'M0.66 0 L0 1'] },
  Y: { w: 0.68, s: ['M0 0 L0.34 0.52 L0.68 0', 'M0.34 0.52 L0.34 1'] },
  Z: { w: 0.62, s: ['M0 0 L0.62 0 L0 1 L0.62 1'] },
  '0': { w: 0.6, s: ['A0.3 0.5 0.3 0.5 -90 270 Z'] },
  '1': { w: 0.26, s: ['M0 0.22 L0.26 0 L0.26 1'] },
  '2': { w: 0.62, s: ['A0.3 0.29 0.3 0.29 -165 15 L0 1 L0.62 1'] },
  '3': { w: 0.6, s: ['A0.29 0.25 0.28 0.25 -160 90', 'A0.29 0.74 0.31 0.26 -90 160'] },
  '4': { w: 0.64, s: ['M0.46 1 L0.46 0 L0 0.68 L0.64 0.68'] },
  '5': { w: 0.6, s: ['M0.56 0 L0.06 0 L0.03 0.46 A0.3 0.7 0.3 0.3 -125 150'] },
  '6': { w: 0.6, s: ['A0.6 0.72 0.58 0.7 -103 -180', 'A0.31 0.71 0.29 0.29 -180 180 Z'] },
  '7': { w: 0.6, s: ['M0 0 L0.6 0 L0.2 1'] },
  '8': { w: 0.6, s: ['A0.3 0.25 0.25 0.24 -90 270 Z', 'A0.3 0.735 0.3 0.265 -90 270 Z'] },
  '9': { w: 0.58, s: ['A0.29 0.29 0.29 0.29 0 360 Z', 'A0 0.28 0.58 0.7 0 77'] },
  '&': { w: 0.72, s: ['M0.72 1 L0.22 0.38 A0.3 0.2 0.16 0.2 120 420 L0.1 0.7 A0.3 0.76 0.21 0.24 190 -30 L0.68 0.56'] },
  '!': { w: 0, s: ['M0 0 L0 0.64'], d: [[0, 1]] },
  '?': { w: 0.56, s: ['A0.28 0.27 0.28 0.27 -165 75 L0.3 0.7'], d: [[0.3, 1]] },
  '.': { w: 0, d: [[0, 1]] },
  ',': { w: 0.08, s: ['M0.08 0.96 L-0.04 1.22'] },
  "'": { w: 0, s: ['M0 0 L0 0.26'] },
  '’': { w: 0, s: ['M0 0 L0 0.26'] },
  '"': { w: 0.22, s: ['M0 0 L0 0.26', 'M0.22 0 L0.22 0.26'] },
  '-': { w: 0.4, s: ['M0 0.56 L0.4 0.56'] },
  '–': { w: 0.56, s: ['M0 0.56 L0.56 0.56'] },
  ':': { w: 0, d: [
    [0, 0.42],
    [0, 1],
  ] },
  ';': { w: 0.08, s: ['M0.08 0.96 L-0.04 1.22'], d: [[0.04, 0.42]] },
  '+': { w: 0.56, s: ['M0 0.56 L0.56 0.56', 'M0.28 0.28 L0.28 0.84'] },
  '/': { w: 0.5, s: ['M0.5 0 L0 1'] },
  '=': { w: 0.56, s: ['M0 0.42 L0.56 0.42', 'M0 0.7 L0.56 0.7'] },
  '*': { w: 0.5, s: ['M0.25 0.1 L0.25 0.6', 'M0.03 0.22 L0.47 0.48', 'M0.47 0.22 L0.03 0.48'] },
  '#': { w: 0.66, s: ['M0.24 0.05 L0.14 0.95', 'M0.52 0.05 L0.42 0.95', 'M0 0.34 L0.66 0.34', 'M0 0.66 L0.66 0.66'] },
  '♥': { w: 0.9, f: 'heart' },
  '❤': { w: 0.9, f: 'heart' },
  '★': { w: 0.96, f: 'star' },
  '☆': { w: 0.96, f: 'star' },
  '*star': { w: 0.96, f: 'star' },
  'Æ': { w: 1.0, s: ['M0 1 L0.42 0 L1 0', 'M0.48 0 L0.48 1 L1 1', 'M0.48 0.5 L0.9 0.5', 'M0.15 0.64 L0.48 0.64'] },
  'Ø': { w: 0.88, s: ['A0.44 0.5 0.44 0.5 -90 270 Z', 'M0.86 -0.04 L0.02 1.04'] },
  'Œ': { w: 1.1, s: ['M0.52 0 L0.4 0 A0.4 0.5 0.4 0.5 -90 -270 L0.52 1', 'M0.52 0 L1.1 0', 'M0.52 0 L0.52 1 L1.1 1', 'M0.52 0.5 L1.0 0.5'] },
  'ß': { w: 0.6, s: ['M0 1 L0 0.26 A0.26 0.26 0.26 0.26 180 360 L0.18 0.48 A0.3 0.72 0.3 0.28 -90 160'] },
};

/** Alternates for heavy block letters (more room for counters at fat stroke widths). */
const BLOCK_DEFS: Record<string, GlyphDef> = {
  // (the fat strokes and the square dot would meet and make an I: the stem stops higher)
  '!': { w: 0, s: ['M0 0 L0 0.48'], d: [[0, 1]] },
  A: { w: 0.86, s: ['M0 1 L0.32 0 L0.54 0 L0.86 1', 'M0.17 0.7 L0.69 0.7'] },
  M: { w: 0.86, s: ['M0 1 L0 0 L0.43 0.58 L0.86 0 L0.86 1'] },
  V: { w: 0.78, s: ['M0 0 L0.31 1 L0.47 1 L0.78 0'] },
  W: { w: 1.04, s: ['M0 0 L0.24 1 L0.52 0.34 L0.8 1 L1.04 0'] },
  N: { w: 0.7, s: ['M0 1 L0 0 L0.7 1 L0.7 0'] },
  K: { w: 0.66, s: ['M0 0 L0 1', 'M0.64 0 L0.05 0.55', 'M0.24 0.4 L0.66 1'] },
  '&': { w: 0.7, s: ['M0.7 1 L0.18 0.36 L0.22 0.06 L0.42 0.02 L0.5 0.24 L0.06 0.66 L0.14 0.96 L0.44 0.98 L0.66 0.6'] },
};

/** The same from the hand of somebody who thinks of the way in. */
const OPEN_DEFS: Record<string, GlyphDef> = {
  ...BLOCK_DEFS,
  // (the way into a letter stays open: with the round ends of the thin alphabet, strokes this fat meet again and make a ring of it)
  G: { w: 0.86, s: ['A0.43 0.5 0.43 0.5 -68 -337.5 L0.86 0.54 L0.56 0.54'] },
  S: { w: 0.62, s: ['M0.58 0.01 L0.3 0 A0.3 0.25 0.29 0.25 -90 -270 L0.31 0.5 A0.31 0.75 0.31 0.25 -90 90 L0.03 0.99'] },
  '3': { w: 0.6, s: ['M0.03 0.01 L0.29 0 A0.29 0.25 0.28 0.25 -90 90', 'M0.2 0.49 L0.29 0.49 A0.29 0.745 0.31 0.255 -90 90 L0.02 0.99'] },
  // (wider than an O: the stroke across it leaves two holes to cut)
  Ø: { w: 1.08, s: ['A0.54 0.5 0.54 0.5 -90 270 Z', 'M1.02 -0.04 L0.06 1.04'] },
  // (the tail starts on the ring: further in it cuts the hole in two)
  Q: { w: 0.88, s: ['A0.44 0.5 0.44 0.5 -90 270 Z', 'M0.68 0.84 L0.92 1.08'] },
  // (no room for a hole in the closed one: it came out as a solid triangle on a stick)
  '4': { w: 0.68, s: ['M0.05 0 L0 0.6 L0.68 0.6', 'M0.52 0.24 L0.52 1'] },
  '5': { w: 0.6, s: ['M0.56 0 L0.05 0 L0.04 0.47 L0.3 0.47 A0.3 0.735 0.3 0.265 -90 90 L0.02 0.99'] },
};

/** Alternates for round strokes that are fat and drawn by a wobbly hand: an A with room for its hole, ends that keep clear of the next stroke. */
const ROUND_DEFS: Record<string, GlyphDef> = {
  A: { w: 0.86, s: ['M0 1 L0.43 0 L0.86 1', 'M0.13 0.7 L0.73 0.7'] },
  G: { w: 0.86, s: ['A0.43 0.5 0.43 0.5 -54 -360 L0.52 0.52'] },
  // (wider than an O: the stroke across it leaves two holes to cut)
  Ø: { w: 1.08, s: ['A0.54 0.5 0.54 0.5 -90 270 Z', 'M1.02 -0.04 L0.06 1.04'] },
  S: { w: 0.62, s: ['A0.3 0.25 0.29 0.25 -42 -270 A0.31 0.75 0.31 0.25 -90 138'] },
  // (open: no room for a hole in the closed one)
  '4': { w: 0.7, s: ['M0.1 0 L0.02 0.62 L0.7 0.6', 'M0.52 0.26 L0.5 1'] },
  '3': { w: 0.6, s: ['A0.29 0.25 0.28 0.25 -140 90', 'A0.29 0.74 0.31 0.26 -90 138'] },
  '5': { w: 0.6, s: ['M0.56 0 L0.06 0 L0.03 0.46 A0.3 0.7 0.3 0.3 -125 130'] },
};

/**
 * Alternates for folded paper strips (folded-ribbon): a strip can only change direction at a
 * fold, two folds need about a strip width between them, and a fold of less than ~50 degrees
 * makes a long pointed flap. Bowls are therefore pointed (one 90 degree fold at the tip, the
 * 45 degree bends are cut, not folded), S / 2 / 3 / 5 / & are angular with few folds.
 */
const RIBBON_DEFS: Record<string, GlyphDef> = {
  B: { w: 0.58, s: ['M0 1 L0 0 L0.3 0 L0.54 0.245 L0.3 0.49 L0 0.49', 'M0 0.49 L0.32 0.49 L0.58 0.745 L0.32 1 L0 1'] },
  P: { w: 0.56, s: ['M0 1 L0 0 L0.3 0 L0.56 0.26 L0.3 0.52 L0 0.52'] },
  R: { w: 0.6, s: ['M0 1 L0 0 L0.3 0 L0.56 0.26 L0.3 0.52 L0 0.52', 'M0.24 0.52 L0.6 1'] },
  // top cap, one diagonal spine, bottom cap: two folds
  S: { w: 0.62, s: ['M0.62 0.07 L0.3 0 L0 0.2 L0.62 0.8 L0.32 1 L0 0.93'] },
  '6': { w: 0.6, s: ['M0.52 0 L0 0.6 L0.3 1 L0.6 0.72 L0.3 0.44 L0.04 0.66'] },
  // one strip folded into two diamonds, crossing itself in the middle
  '8': { w: 0.6, s: ['M0.56 0.24 L0.3 0 L0.04 0.24 L0.56 0.76 L0.3 1 L0.04 0.76 Z'] },
  '9': { w: 0.6, s: ['M0.08 1 L0.6 0.4 L0.3 0 L0 0.28 L0.3 0.56 L0.56 0.34'] },
  '2': { w: 0.62, s: ['M0 0.2 L0.18 0 L0.44 0 L0.62 0.24 L0 1 L0.62 1'] },
  '3': { w: 0.6, s: ['M0 0 L0.4 0 L0.6 0.22 L0.34 0.48 L0.6 0.74 L0.4 1 L0 1'] },
  '5': { w: 0.6, s: ['M0.58 0 L0.04 0 L0.02 0.46 L0.38 0.46 L0.6 0.73 L0.4 1 L0 1'] },
  '&': { w: 0.66, s: ['M0.66 1 L0.1 0.34 L0.3 0 L0.5 0.3 L0 0.76 L0.22 1 L0.66 0.56'] },
  '?': { w: 0.58, s: ['M0 0.2 L0.18 0 L0.42 0 L0.58 0.24 L0.3 0.5 L0.3 0.7'], d: [[0.3, 1]] },
};

type Accent = 'acute' | 'grave' | 'diaeresis' | 'ring' | 'circumflex' | 'tilde' | 'caron' | 'cedilla' | 'macron';

/** Composed letters: base + accent (uppercase; lowercase handled by small caps). */
const COMPOSED: Record<string, [string, Accent]> = {
  À: ['A', 'grave'], Á: ['A', 'acute'], Â: ['A', 'circumflex'], Ã: ['A', 'tilde'], Ä: ['A', 'diaeresis'], Å: ['A', 'ring'],
  Ç: ['C', 'cedilla'], È: ['E', 'grave'], É: ['E', 'acute'], Ê: ['E', 'circumflex'], Ë: ['E', 'diaeresis'],
  Ì: ['I', 'grave'], Í: ['I', 'acute'], Î: ['I', 'circumflex'], Ï: ['I', 'diaeresis'], Ñ: ['N', 'tilde'],
  Ò: ['O', 'grave'], Ó: ['O', 'acute'], Ô: ['O', 'circumflex'], Õ: ['O', 'tilde'], Ö: ['O', 'diaeresis'],
  Ù: ['U', 'grave'], Ú: ['U', 'acute'], Û: ['U', 'circumflex'], Ü: ['U', 'diaeresis'], Ý: ['Y', 'acute'], Ÿ: ['Y', 'diaeresis'],
  Š: ['S', 'caron'], Ž: ['Z', 'caron'], Č: ['C', 'caron'], Ř: ['R', 'caron'], Ě: ['E', 'caron'], Ā: ['A', 'macron'], Ē: ['E', 'macron'],
};

// ---------------------------------------------------------------------------------------------

function parseStroke(src: string): SkelStroke {
  const tok = src.match(/[MLAZ]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  const segs: Seg[] = [];
  let pen: Vec2 | null = null;
  let closed = false;
  let i = 0;
  const num = () => parseFloat(tok[i++]);
  while (i < tok.length) {
    const c = tok[i++];
    if (c === 'M') pen = [num(), num()];
    else if (c === 'L') {
      const b: Vec2 = [num(), num()];
      if (pen) segs.push({ t: 'L', a: pen, b });
      pen = b;
    } else if (c === 'A') {
      const cx = num(),
        cy = num(),
        rx = num(),
        ry = num(),
        a0 = num(),
        a1 = num();
      const s: Vec2 = [cx + rx * Math.cos((a0 * Math.PI) / 180), cy + ry * Math.sin((a0 * Math.PI) / 180)];
      if (pen && Math.hypot(pen[0] - s[0], pen[1] - s[1]) > 1e-4) segs.push({ t: 'L', a: pen, b: s });
      segs.push({ t: 'A', cx, cy, rx, ry, a0, a1 });
      pen = [cx + rx * Math.cos((a1 * Math.PI) / 180), cy + ry * Math.sin((a1 * Math.PI) / 180)];
    } else if (c === 'Z') closed = true;
  }
  return { segs, closed };
}

const PARSED = new Map<string, SkelGlyph>();

/** 'block' and 'round' are drawn with open letters; CHILD_VARIANT has the same alphabets without. */
export type SkelVariant = 'default' | 'block' | 'block-child' | 'round' | 'ribbon';

/** The alphabet of a small child, who draws a G as a ring and cuts it out as one (Daycare letters are hard to read). */
export const CHILD_VARIANT: Partial<Record<SkelVariant, SkelVariant>> = { block: 'block-child', round: 'default' };

const VARIANT_DEFS: Record<SkelVariant, Record<string, GlyphDef> | undefined> = { default: undefined, block: OPEN_DEFS, 'block-child': BLOCK_DEFS, round: ROUND_DEFS, ribbon: RIBBON_DEFS };

function shapeFill(kind: 'heart' | 'star', w: number): Vec2[] {
  const pts: Vec2[] = [];
  if (kind === 'heart') {
    // classic paper heart: two lobes and a point, spans x 0..w, y 0.06..1
    const n = 72;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      pts.push([x, y]);
    }
    // normalise to box
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    return pts.map(([x, y]) => [((x - x0) / (x1 - x0)) * w, 0.04 + ((y - y0) / (y1 - y0)) * 0.98] as Vec2);
  }
  const cx = w / 2;
  const cy = 0.56;
  const R = 0.56;
  const r = R * 0.45;
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r : R;
    pts.push([cx + Math.cos(a) * rr * 0.9 * (w / 0.96), cy + Math.sin(a) * rr]);
  }
  return pts;
}

function baseGlyph(ch: string, variant: SkelVariant = 'default'): SkelGlyph | null {
  const k = variant + ':' + ch;
  const hit = PARSED.get(k);
  if (hit) return hit;
  const d = VARIANT_DEFS[variant]?.[ch] ?? DEFS[ch];
  if (!d) return null;
  const g: SkelGlyph = {
    width: d.w,
    strokes: (d.s ?? []).map(parseStroke),
    dots: d.d ?? [],
    fills: d.f ? [shapeFill(d.f, d.w)] : [],
  };
  PARSED.set(k, g);
  return g;
}

/** The ring of an Å as somebody cuts it who wants a ring: as large as that, with a hole the scissors get into, and free of the letter. */
const RING = { r: 0.185, sw: 0.15, gap: 0.1 };
/** ... and over a small å, where that hole would be too small for them. */
const SMALL_RING = { r: 0.22, sw: 0.145, gap: 0.1 };

function accentStrokes(acc: Accent, cx: number, sw: number, openRing?: typeof RING): { strokes: SkelStroke[]; dots: Vec2[] } {
  // accents sit above the cap line, clear of the stroke thickness
  const y = -0.1 - sw; // accent bottom centre-line
  const s = (str: string) => parseStroke(str);
  const f = (v: number) => v.toFixed(4);
  switch (acc) {
    case 'acute':
      return { strokes: [s(`M${f(cx - 0.07)} ${f(y)} L${f(cx + 0.09)} ${f(y - 0.2)}`)], dots: [] };
    case 'grave':
      return { strokes: [s(`M${f(cx + 0.07)} ${f(y)} L${f(cx - 0.09)} ${f(y - 0.2)}`)], dots: [] };
    case 'diaeresis':
      return { strokes: [], dots: [[cx - 0.17, y - 0.06], [cx + 0.17, y - 0.06]] };
    case 'ring':
      if (openRing) return { strokes: [{ ...s(`A${f(cx)} ${f(-sw / 2 - openRing.gap - openRing.sw / 2 - openRing.r)} ${openRing.r} ${openRing.r} -90 270 Z`), sw: openRing.sw }], dots: [] };
      return { strokes: [s(`A${f(cx)} ${f(y - 0.1)} 0.11 0.1 -90 270 Z`)], dots: [] };
    case 'circumflex':
      return { strokes: [s(`M${f(cx - 0.17)} ${f(y)} L${f(cx)} ${f(y - 0.18)} L${f(cx + 0.17)} ${f(y)}`)], dots: [] };
    case 'caron':
      return { strokes: [s(`M${f(cx - 0.17)} ${f(y - 0.18)} L${f(cx)} ${f(y)} L${f(cx + 0.17)} ${f(y - 0.18)}`)], dots: [] };
    case 'macron':
      return { strokes: [s(`M${f(cx - 0.2)} ${f(y - 0.06)} L${f(cx + 0.2)} ${f(y - 0.06)}`)], dots: [] };
    case 'tilde':
      return {
        strokes: [s(`M${f(cx - 0.2)} ${f(y)} L${f(cx - 0.09)} ${f(y - 0.14)} L${f(cx + 0.07)} ${f(y - 0.03)} L${f(cx + 0.2)} ${f(y - 0.16)}`)],
        dots: [],
      };
    case 'cedilla':
      return { strokes: [s(`M${f(cx)} ${f(1 + sw * 0.5)} L${f(cx + 0.06)} ${f(1.14 + sw)} L${f(cx - 0.08)} ${f(1.24 + sw)}`)], dots: [] };
  }
}

function transformStroke(st: SkelStroke, sx: number, sy: number, dx: number, dy: number): SkelStroke {
  return {
    closed: st.closed,
    ...(st.sw ? { sw: st.sw * Math.abs(sx) } : {}),
    segs: st.segs.map((g) =>
      g.t === 'L'
        ? { t: 'L', a: [g.a[0] * sx + dx, g.a[1] * sy + dy] as Vec2, b: [g.b[0] * sx + dx, g.b[1] * sy + dy] as Vec2 }
        : { ...g, cx: g.cx * sx + dx, cy: g.cy * sy + dy, rx: g.rx * Math.abs(sx), ry: g.ry * Math.abs(sy) },
    ),
  };
}

/** Small-caps scale for lowercase letters. */
export const SMALL_CAPS = 0.76;

/** Height of a character relative to the caps: lower case letters are drawn as small caps. */
export function smallCapsScale(ch: string): number {
  const up = ch.toUpperCase();
  return ch !== up && up.length === 1 ? SMALL_CAPS : 1;
}

export function hasSkeleton(ch: string): boolean {
  return getSkeleton(ch, 0.2) !== null;
}

/**
 * Skeleton of a character, or null if the alphabet has no glyph for it. `sw` = the font's stroke
 * width in cap units (accents are placed clear of it). openRing: the ring over an Å has its hole (with strokes as fat as these it is a dot).
 */
export function getSkeleton(ch: string, sw: number, variant: SkelVariant = 'default', openRing = false): SkelGlyph | null {
  const upper = ch.toUpperCase();
  const isLower = ch !== upper && upper.length === 1;
  let g: SkelGlyph | null = null;
  const base = baseGlyph(upper, variant);
  if (base) g = base;
  else {
    const comp = COMPOSED[upper];
    if (comp) {
      const b = baseGlyph(comp[0], variant);
      if (b) {
        const a = accentStrokes(comp[1], b.width / 2, sw, openRing ? (isLower ? SMALL_RING : RING) : undefined);
        g = { width: b.width, strokes: [...b.strokes, ...a.strokes], dots: [...b.dots, ...a.dots], fills: b.fills };
      }
    } else {
      // generic: strip combining marks (e.g. Ő -> O)
      const stripped = upper.normalize('NFD').replace(/[̀-ͯ]/g, '');
      if (stripped !== upper && stripped.length === 1) g = baseGlyph(stripped, variant);
    }
  }
  if (!g) return null;
  if (!isLower) return g;
  const k = SMALL_CAPS;
  // scale about the baseline (y = 1)
  const dy = 1 - k;
  return {
    width: g.width * k,
    strokes: g.strokes.map((s) => transformStroke(s, k, k, 0, dy)),
    dots: g.dots.map(([x, y]) => [x * k, y * k + dy] as Vec2),
    fills: g.fills.map((f) => f.map(([x, y]) => [x * k, y * k + dy] as Vec2)),
  };
}

// ---------------------------------------------------------------------------------------------
// Sampling
// ---------------------------------------------------------------------------------------------

export interface SampleOpts {
  /** Max arc step in degrees. Small (5) = smooth; 45..90 = polygonal paper folds / straight snips. */
  arcStepDeg: number;
  /** Coarse mode: place arc vertices on multiples of arcStepDeg (+ phase) for symmetric polygons. */
  coarse?: boolean;
  phaseDeg?: number;
  /** Coarse mode, 0..1: at 1 the corners lie outside the arc, so every facet touches it and no short, almost straight facet is left where the arc begins. */
  tangent?: number;
  /** Even mode: split every arc into equal parts of at most ~arcStepDeg (full circles start half a step late). */
  even?: boolean;
  /** Horizontal stretch of the skeleton (wider letters for heavy strokes). */
  xScale?: number;
}

export interface Polyline {
  pts: Vec2[];
  closed: boolean;
}

/** Samples a stroke into a polyline. Collinear/duplicate points are removed. */
export function sampleStroke(st: SkelStroke, o: SampleOpts): Polyline {
  const pts: Vec2[] = [];
  const push = (p: Vec2) => {
    const l = pts[pts.length - 1];
    if (l && Math.hypot(l[0] - p[0], l[1] - p[1]) < 1e-5) return;
    pts.push(p);
  };
  const D = Math.PI / 180;
  for (const g of st.segs) {
    if (g.t === 'L') {
      push(g.a);
      push(g.b);
      continue;
    }
    const sweep = g.a1 - g.a0;
    const at = (deg: number): Vec2 => [g.cx + g.rx * Math.cos(deg * D), g.cy + g.ry * Math.sin(deg * D)];
    if (o.even) {
      const n = Math.max(1, Math.ceil(Math.abs(sweep) / o.arcStepDeg - 0.25));
      const full = Math.abs(Math.abs(sweep) - 360) < 1e-6 && st.segs.length === 1;
      const a0 = full ? g.a0 + sweep / n / 2 : g.a0;
      for (let k = 0; k <= n; k++) push(at(a0 + (sweep * k) / n));
      continue;
    }
    push(at(g.a0));
    if (o.coarse) {
      const step = o.arcStepDeg;
      const ph = o.phaseDeg ?? 0;
      const dir = Math.sign(sweep);
      const lo = Math.min(g.a0, g.a1);
      const hi = Math.max(g.a0, g.a1);
      const marks: number[] = [];
      for (let k = Math.ceil((lo - ph) / step); k * step + ph <= hi; k++) {
        const a = k * step + ph;
        if (a - lo < step * 0.3 || hi - a < step * 0.3) continue;
        marks.push(a);
      }
      if (dir < 0) marks.reverse();
      const out = 1 + (o.tangent ?? 0) * (1 / Math.cos((step / 2) * D) - 1);
      for (const a of marks) push([g.cx + out * g.rx * Math.cos(a * D), g.cy + out * g.ry * Math.sin(a * D)]);
    } else {
      const n = Math.max(2, Math.ceil(Math.abs(sweep) / o.arcStepDeg));
      for (let k = 1; k < n; k++) push(at(g.a0 + (sweep * k) / n));
    }
    push(at(g.a1));
  }
  let closed = st.closed;
  if (pts.length > 2) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4) {
      pts.pop();
      closed = true;
    }
  }
  return { pts: removeCollinear(pts, closed), closed };
}

function removeCollinear(pts: Vec2[], closed: boolean): Vec2[] {
  if (pts.length < 3) return pts;
  const out: Vec2[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) {
      out.push(pts[i]);
      continue;
    }
    const a = pts[(i - 1 + n) % n];
    const b = pts[i];
    const c = pts[(i + 1) % n];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
    if (Math.abs(cross) < 1e-6 * l1 * l2 && dot > 0) continue;
    out.push(b);
  }
  return out;
}

/** Total length of a polyline. */
export function polylineLength(p: Polyline): number {
  let L = 0;
  const n = p.pts.length;
  for (let i = 1; i < n; i++) L += Math.hypot(p.pts[i][0] - p.pts[i - 1][0], p.pts[i][1] - p.pts[i - 1][1]);
  if (p.closed && n > 2) L += Math.hypot(p.pts[0][0] - p.pts[n - 1][0], p.pts[0][1] - p.pts[n - 1][1]);
  return L;
}

/** Point and unit tangent at arc length s along a polyline. */
export function pointAt(p: Polyline, s: number): { p: Vec2; t: Vec2 } {
  const pts = p.closed ? [...p.pts, p.pts[0]] : p.pts;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (acc + l >= s || i === pts.length - 1) {
      const t = l > 0 ? Math.max(0, Math.min(1, (s - acc) / l)) : 0;
      return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], t: l > 0 ? [(b[0] - a[0]) / l, (b[1] - a[1]) / l] : [1, 0] };
    }
    acc += l;
  }
  return { p: pts[0], t: [1, 0] };
}

/** All characters the skeleton alphabet can draw (for tests and the debug page). */
export const SKELETON_CHARS = [
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&!?.,\'-:+/=*#♥★ÆØÅÄÖÜÉ',
];
