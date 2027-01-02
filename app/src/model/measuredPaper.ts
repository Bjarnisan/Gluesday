/**
 * Coloured paper as it was measured (PAP-077, cards with the mark measuredAs): photos of real sheets, one lamp, 31 Dec. A fine, nearly even
 * grain, and short, straight, faint flecks, so many of them as the paper of that colour has. Only numbers came from those photos.
 */
type Rgb = readonly [number, number, number];

/** Flecks of one sheet. perCm2: how many; paler, darker: how much of the sheet's tone they add or take; share: of them the paler ones;
 *  orange: of them those of another fibre (the blue sheet has orange ones among its dark blue). */
export interface Flecks { perCm2: number; paler: number; darker: number; share: number; orange: number;
  /** How much of the relief of its fibres it shows (1: as the matter it is made of). */
  rough: number;
  /** Cards with measuredAs 3: a paler fleck is as much paler as was measured also where the sheet is so bright that no more of its own colour fits in (yellow, orange). */
  full?: true }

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
 * Fibres of another colour are in a sheet or they are not. With less than the first share of the blue sheet in a colour it has none of them, from the second on all
 * that are due. Shared out like the rest, every colour got a few: about one fleck in two hundred on black was a bright orange fibre, two pale dots on a whole black sheet.
 */
const OTHER_FIBRE = [0.12, 0.5] as const;
const NUMBERS = ['perCm2', 'paler', 'darker', 'share', 'orange', 'rough'] as const;
/** The flecks of a sheet of this colour: the measured sheets, each by how near its colour is (nearest counts by far the most). `strays`: the orange fibres as cards with measuredAs 1 have them. */
export function flecksOf(colour: Rgb, strays = false): Flecks {
  const out: Flecks = { perCm2: 0, paler: 0, darker: 0, share: 0, orange: 0, rough: 0 };
  let sum = 0, other = 0;
  for (const s of SHEETS) {
    // (in roots, near to how the eye spaces them: dark colours would else all be one)
    const d = s.at.reduce((n, v, i) => n + (Math.sqrt(Math.max(0, v)) - Math.sqrt(Math.max(0, colour[i]))) ** 2, 0);
    const w = 1 / (d * d + 1e-6);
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
