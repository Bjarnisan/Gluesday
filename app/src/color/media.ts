/**
 * What a print on a given paper can show (docs/REQUIREMENTS.md CLR-02, CLR-04, CLR-06). Every number here comes from
 * references/research/PRINT_COLOUR.md, computed there from the registered ISO 15339-2 reference print conditions:
 * black luminance from section 6.3 (Black L* of section 3.1), the six ink cusps from section 3.3, and which condition a
 * paper uses from section 3.2 (several of those matches are class estimates, see that table).
 *
 * It limits the CHANGE an adjustment makes, not the picture itself: the renderer already draws the unedited print, so
 * untouched sliders stay byte-identical and only what you ask for is squeezed into what the paper can do.
 */
import type { PaperTypeId, PrintModeId } from '../model/types';
import { getPaperType } from '../model/papers';
import { blackPointL } from './blackpoint';

export type ConditionId = 'crpc7' | 'crpc6' | 'crpc5' | 'crpc4' | 'crpc3' | 'crpc1';

export interface PrintCondition {
  /** Linear-light luminance of the darkest patch, paper = 1. */
  black: number;
  /** [Oklab hue degrees, lightness, chroma] of cyan, blue, magenta, red, yellow, green; media-relative, sorted by hue. */
  cusps: ReadonlyArray<readonly [number, number, number]>;
}

// hues: middle of the ranges in section 3.3 ("the hues barely change between conditions")
const HUE = { red: 24, yellow: 101, green: 160, cyan: 224, blue: 277, magenta: 358 };
const cusps = (c: number[], m: number[], y: number[], r: number[], g: number[], b: number[]) =>
  [
    [HUE.red, r[0], r[1]],
    [HUE.yellow, y[0], y[1]],
    [HUE.green, g[0], g[1]],
    [HUE.cyan, c[0], c[1]],
    [HUE.blue, b[0], b[1]],
    [HUE.magenta, m[0], m[1]],
  ] as const;

export const CONDITIONS: Record<ConditionId, PrintCondition> = {
  crpc7: { black: 0.0049, cusps: cusps([0.61, 0.231], [0.59, 0.25], [0.93, 0.216], [0.58, 0.241], [0.56, 0.214], [0.34, 0.148]) },
  crpc6: { black: 0.01, cusps: cusps([0.64, 0.207], [0.6, 0.243], [0.94, 0.207], [0.59, 0.223], [0.57, 0.202], [0.39, 0.13]) },
  crpc5: { black: 0.011, cusps: cusps([0.67, 0.202], [0.62, 0.239], [0.95, 0.201], [0.61, 0.222], [0.6, 0.195], [0.41, 0.134]) },
  crpc4: { black: 0.022, cusps: cusps([0.67, 0.195], [0.63, 0.228], [0.94, 0.194], [0.61, 0.216], [0.6, 0.176], [0.43, 0.128]) },
  crpc3: { black: 0.058, cusps: cusps([0.68, 0.159], [0.67, 0.194], [0.94, 0.182], [0.65, 0.182], [0.61, 0.136], [0.49, 0.084]) },
  crpc1: { black: 0.106, cusps: cusps([0.74, 0.139], [0.73, 0.167], [0.94, 0.153], [0.71, 0.157], [0.69, 0.123], [0.58, 0.082]) },
};

/** Section 3.2: the surface class of each paper. */
const SURFACE: Record<PaperTypeId, ConditionId> = {
  'glossy-photo': 'crpc7',
  'matte-photo': 'crpc5',
  magazine: 'crpc4',
  wrapping: 'crpc4',
  foil: 'crpc4',
  glitter: 'crpc4',
  printer: 'crpc3',
  cardstock: 'crpc3',
  'cardstock-ribbed': 'crpc3',
  'cardstock-canvas': 'crpc3',
  watercolor: 'crpc3',
  'watercolor-smooth': 'crpc3',
  'watercolor-rough': 'crpc3',
  handmade: 'crpc3',
  vellum: 'crpc3',
  parchment: 'crpc3',
  newspaper: 'crpc1',
  kraft: 'crpc1',
  cardboard: 'crpc1',
  construction: 'crpc1',
  felt: 'crpc1',
  tissue: 'crpc1',
  recycled: 'crpc1',
  crepe: 'crpc1',
  washi: 'crpc1',
  laid: 'crpc1',
  linen: 'crpc1',
  greyboard: 'crpc1',
};

/**
 * The print condition of a picture on this paper, or null when there is no sourced one: the picture is shown as it is,
 * posterised or a silhouette, or printed by photocopier or riso (no open data; those modes are their own look).
 */
export function conditionFor(paper: PaperTypeId, printMode: PrintModeId | 'auto'): ConditionId | null {
  const mode = printMode === 'auto' ? getPaperType(paper).defaultPrint : printMode;
  if (mode !== 'inkjet' && mode !== 'photo' && mode !== 'halftone' && mode !== 'newsprint') return null;
  if (mode === 'halftone' && paper === 'glossy-photo') return 'crpc6';
  return SURFACE[paper] ?? null;
}

/** One plain line about what this print can do (CLR-30). */
export function describeCondition(id: ConditionId | null, paperName: string): string {
  const p = paperName.toLowerCase();
  switch (id) {
    case 'crpc7':
    case 'crpc6':
    case 'crpc5':
      return `Printed on ${p}: your changes show almost in full.`;
    case 'crpc4':
      return `Printed on ${p}: a strong change shows a little less than you ask for.`;
    case 'crpc3':
      return `Printed on ${p}: brighter and more colourful changes only partly show.`;
    case 'crpc1':
      return `Printed on ${p}: it can't show all of a change, above all extra colour.`;
    default:
      return 'This look has no measured print limits, so your changes show in full.';
  }
}

/** The most chroma this print reaches at media-relative lightness L and Oklab hue (degrees) (research 6.4). */
export function chromaLimit(c: PrintCondition, L: number, hue: number): number {
  const h = ((hue % 360) + 360) % 360;
  const n = c.cusps.length;
  let i = n - 1; // wraps: magenta -> red
  for (let k = 0; k < n - 1; k++) if (h >= c.cusps[k][0] && h < c.cusps[k + 1][0]) i = k;
  const a = c.cusps[i];
  const b = c.cusps[(i + 1) % n];
  const span = (b[0] - a[0] + 360) % 360;
  const t = ((h - a[0] + 360) % 360) / span;
  const scale = 1 - 0.1 * (1 - Math.abs(2 * t - 1)); // straight blending overstates the boundary between cusps
  const Lc = a[1] + (b[1] - a[1]) * t;
  const Cc = (a[2] + (b[2] - a[2]) * t) * scale;
  const Lk = blackPointL(0, c.black);
  if (L >= Lc) return Cc * Math.max(0, (1 - L) / (1 - Lc));
  return Cc * Math.pow(Math.max(0, (L - Lk) / (Lc - Lk)), 0.8);
}

/** Chroma up to 80 % of the limit passes; above it eases into the limit (research 2.3 / 6.4). */
export function softClip(C: number, limit: number): number {
  if (!(limit > 0)) return 0;
  const knee = 0.8 * limit;
  return C <= knee ? C : knee + (limit - knee) * (1 - Math.exp(-(C - knee) / (limit - knee)));
}

/**
 * Of the change from `from` to `to` (Oklab, media-relative), the part that survives printing:
 * lightness moves as far as it does after black-point compensation; muting passes in full; extra colour only as far
 * as the ink has room for it. `from === to` returns `from`.
 */
export function printedChange(c: PrintCondition, from: readonly [number, number, number], to: readonly [number, number, number]): [number, number, number] {
  const L = Math.max(0, Math.min(1, from[0] + blackPointL(to[0], c.black) - blackPointL(from[0], c.black)));
  const C0 = Math.hypot(from[1], from[2]);
  const C1 = Math.hypot(to[1], to[2]);
  if (C1 <= C0 || C1 < 1e-6) return [L, to[1], to[2]];
  const hue = (Math.atan2(to[2], to[1]) * 180) / Math.PI;
  const limit = chromaLimit(c, blackPointL(to[0], c.black), hue);
  const C = C0 + Math.max(0, softClip(C1, limit) - softClip(C0, limit));
  return [L, (to[1] * C) / C1, (to[2] * C) / C1];
}
