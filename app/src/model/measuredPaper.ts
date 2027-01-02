/**
 * Coloured paper as it was measured (PAP-077, cards with the mark measuredAs): photos of real sheets, one lamp, 31 Dec. A fine, nearly even
 * grain, and short, straight, faint flecks, so many of them as the paper of that colour has. Only numbers came from those photos.
 */
import { stockOf } from './papers';

type Rgb = readonly [number, number, number];

/** Flecks of one sheet. perCm2: how many; paler, darker: how much of the sheet's tone they add or take; share: of them the paler ones;
 *  orange: of them those of another fibre (the blue sheet has orange ones among its dark blue). */
export interface Flecks { perCm2: number; paler: number; darker: number; share: number; orange: number;
  /** How much of the relief of its fibres it shows (1: as the matter it is made of). */
  rough: number;
  /** Cards with measuredAs 3: a paler fleck is as much paler as was measured also where the sheet is so bright that no more of its own colour fits in (yellow, orange). */
  full?: true;
  /** Cards with measuredAs 4: how much lighter and darker the sheet is from one mm to the next (share of what one sees of it, standard deviation). With it
   *  the flecks are soft, of many lengths and few (matter/nature.ts softFlecked), and the colour keeps its grey. */
  lumps?: number }

/** The sheets that were measured: colour (linear, against white paper) and flecks. Contrasts a little over the photos': a lens takes some. */
const SHEETS: readonly { at: Rgb; f: Flecks }[] = [
  { at: [0.635, 0.068, 0], f: { perCm2: 4.7, paler: 0.2, darker: 0.18, share: 0.57, orange: 0, rough: 0.75 } },       // red
  { at: [0.79, 0.63, 0.52], f: { perCm2: 1.3, paler: 0.11, darker: 0.11, share: 0.54, orange: 0, rough: 0.35 } },      // pale pink
  { at: [0.37, 0.6, 0.29], f: { perCm2: 7.8, paler: 0.34, darker: 0.27, share: 0.59, orange: 0, rough: 0.65 } },       // green
  { at: [0.22, 0.49, 0.78], f: { perCm2: 13, paler: 0.45, darker: 0.38, share: 0.35, orange: 0.4, rough: 0.8 } },      // blue
  { at: [0.1, 0.1, 0.1], f: { perCm2: 11, paler: 0.9, darker: 0.4, share: 0.96, orange: 0, rough: 0.7 } },            // black
  { at: [0.91, 0.37, 0], f: { perCm2: 11, paler: 0.22, darker: 0.2, share: 0.97, orange: 0, rough: 1.2 } },          // yellow-orange
];

/**
 * How much the same sheets vary from one mm to the next. Black 3.8 %, pale pink 0.4 to 1.6 % were measured on them; the others are about half of what
 * construction paper in collages has (references 08 and 24, model/pulp.ts PULP): the owner liked it calmer.
 */
const LUMPS = [0.018, 0.009, 0.022, 0.02, 0.038, 0.009] as const;
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Is this a strong colour, deep or dark? 0 white, cream and pastel .. 1 red, blue, leaf green, black. */
export function strongOf(c: Rgb): number {
  const top = Math.max(...c), y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return Math.max(smooth(0.35, 0.75, top > 0 ? (top - Math.min(...c)) / top : 0), 1 - smooth(0.05, 0.2, y));
}
/**
 * A dyed sheet on a card with measuredAs 4: construction paper, and card stock of a strong colour. Few flecks that one can see, soft, most of them next to
 * the sheet's own tone; on red card there were threads in neon red, strewn as evenly as sprinkles (owner, 2 Jan: "Red paper looks artificial").
 * Smooth card has fewer and is a little more even. Null: leave this sheet as it is.
 */
export function dyedOf(colour: Rgb, paper: string): Flecks | null {
  const card = stockOf(paper) === 'cardstock', much = card ? strongOf(colour) : 1;
  if (much < 0.05 || !(card || paper === 'construction')) return null;
  const f = flecksOf(colour), w = weights(colour), lumps = w.reduce((n, v, i) => n + v * LUMPS[i], 0);
  return { ...f, perCm2: f.perCm2 * (card ? 0.5 : 0.8) * much, paler: 0.7 * f.paler, darker: 0.9 * f.darker, share: Math.min(0.5, f.share), orange: 0.5 * f.orange, full: true, lumps: lumps * (card ? 0.75 : 1) * much };
}
/** The side of such a sheet: the knife opens fibres the dye did not reach all through, a hint paler than the face. */
export const cutPale = (core: Rgb): [number, number, number] => core.map((v) => v + 0.13 * strongOf(core) * Math.max(0, 0.75 - v)) as [number, number, number];

/**
 * Fibres of another colour are in a sheet or they are not. With less than the first share of the blue sheet in a colour it has none of them, from the second on all
 * that are due. Shared out like the rest, every colour got a few: about one fleck in two hundred on black was a bright orange fibre, two pale dots on a whole black sheet.
 */
const OTHER_FIBRE = [0.12, 0.5] as const;
const NUMBERS = ['perCm2', 'paler', 'darker', 'share', 'orange', 'rough'] as const;
/** How much a measured sheet counts for a colour. (In roots, near to how the eye spaces them: dark colours would else all be one.) */
const nearTo = (at: Rgb, colour: Rgb): number => 1 / (at.reduce((n, v, i) => n + (Math.sqrt(Math.max(0, v)) - Math.sqrt(Math.max(0, colour[i]))) ** 2, 0) ** 2 + 1e-6);
/** The same by hue first and only then by how light it is: a dark green sheet is uneven as green ones are, not as black ones. */
const hued = (c: Rgb): Rgb => { const top = Math.max(1e-4, ...c), grey = Math.min(1, Math.max(0, (top - Math.min(...c)) / top) * 2); return c.map((v) => grey * (v / top) * 0.6 + (1 - grey) * v) as unknown as Rgb; };
const weights = (colour: Rgb): number[] => { const w = SHEETS.map((s) => nearTo(hued(s.at), hued(colour))), sum = w.reduce((a, b) => a + b, 0); return w.map((v) => v / sum); };
/** The flecks of a sheet of this colour: the measured sheets, each by how near its colour is (nearest counts by far the most). `strays`: the orange fibres as cards with measuredAs 1 have them. */
export function flecksOf(colour: Rgb, strays = false): Flecks {
  const out: Flecks = { perCm2: 0, paler: 0, darker: 0, share: 0, orange: 0, rough: 0 };
  let sum = 0, other = 0;
  for (const s of SHEETS) {
    const w = nearTo(s.at, colour);
    sum += w;
    if (s.f.orange) other += w;
    for (const k of NUMBERS) out[k] += w * s.f[k];
  }
  for (const k of NUMBERS) out[k] /= sum;
  if (strays) return out;
  const t = Math.min(1, Math.max(0, (other / sum - OTHER_FIBRE[0]) / (OTHER_FIBRE[1] - OTHER_FIBRE[0])));
  out.orange *= t * t * (3 - 2 * t);
  return out;
}

/** The flecks of grey board: 4 on a cm2, most of them darker, about a tenth from the board's tone. */
export const BOARD_FLECKS: Flecks = { perCm2: 4.5, paler: 0.19, darker: 0.19, share: 0.17, orange: 0, rough: 1 };

/** Grey board of a card with the mark: lighter and warmer than the old #9a9994. In a photo it comes out half as light as white card, as the real board did. */
export const MEASURED_GREY_BOARD = '#c3bcb4';
