/**
 * No two sheets of paper are alike. One shows its fibres, one is cloudy, one is almost smooth, and in all of them the pulp
 * settled in clumps. With the same fine, even grain on every colour a card looks made by a computer, however good that grain is.
 *
 * This is the one rule for all views: how strong and how large, per kind of paper and colour, and what this sheet is like. A sheet is what was
 * bought and cut up: pieces of one card with the same paper and colour come from the same sheet and share its nature.
 */
import { hashSeed, mulberry32 } from '../util/random';

type Linear = readonly [number, number, number];

export interface Nature {
  /** Uneven pulp: how much lighter and darker the light on it is, as a share (standard deviation) in each octave, where it is strongest. */
  floc: number;
  /** Middle of those octaves: the size of a lighter or darker place and the next, mm. From a third of it to four times it. */
  flocMm: number;
  /** How much rougher than others of its kind, and how large its grain is. 1 = as its kind. */
  grain: number;
  size: number;
  /** How unevenly its single fibres took the dye, and how strong its slow clouds are. 1 = as its kind. */
  dye: number;
  clouds: number;
  /** Which way it ran through the machine, radians. It hardly shows: CLUMP_STRETCH. */
  turn: number;
  /** Single fibres that can be seen, paler and darker, 0..1. */
  hairs: number;
}
export type Character = 'fibrous' | 'cloudy' | 'smooth';
/**
 * How much longer a clump of pulp is along the way of the machine than across it, in every view. Next to nothing: coloured paper has lumps, not
 * streaks. (With 1.35 and bands on top the photo's blue card looked like brushed cloth.)
 */
export const CLUMP_STRETCH = 1.1;

/**
 * Measured in photos on luminance, shading taken out, in octaves of size (references 08 kids-cutout-collage-flowers and 24 adult-scissor-cut-star:
 * construction paper; 12 papercut__snowman-card: card). Green construction paper: 3.2 % at 2.7 to 5 mm, 4.1 % at 1.3 to 2.7, 3.8 % at 0.7 to 1.3.
 * Blue 3.5, 3.9, 3.0. Red 2.0, 2.7, 2.9. Orange 1.3, 1.5, 1.1. Red and blue card 1.4, 2.6, 2.5 at half those sizes, white card 0.4 to 0.6.
 * The others are ESTIMATES beside these two. share: for a green sheet. clouds: smooth card has weaker slow clouds than its kind has in 3D paper.
 */
const PULP: Partial<Record<string, { share: number; mm: number; clouds?: number }>> = {
  construction: { share: 0.036, mm: 1.7 }, handmade: { share: 0.036, mm: 2 }, recycled: { share: 0.018, mm: 1.2 }, kraft: { share: 0.028, mm: 1.7 }, cardboard: { share: 0.024, mm: 1.7 },
  cardstock: { share: 0.033, mm: 0.42, clouds: 0.5 }, newspaper: { share: 0.02, mm: 1.7 }, tissue: { share: 0.016, mm: 1.7 }, parchment: { share: 0.016, mm: 2 }, printer: { share: 0.015, mm: 1 }, watercolor: { share: 0.014, mm: 1.7 },
  washi: { share: 0.012, mm: 3 }, crepe: { share: 0.01, mm: 2.5 },
  laid: { share: 0.013, mm: 2.2 }, linen: { share: 0.012, mm: 1 }, greyboard: { share: 0.012, mm: 0.9 }, 'watercolor-smooth': { share: 0.014, mm: 1.7 }, 'watercolor-rough': { share: 0.014, mm: 1.7 },
};
/** How far sheets of a kind differ from each other: 1 = as construction paper does. Not in the list: coated paper, which hides its fibres. */
const RANGE: Partial<Record<string, number>> = { construction: 1, kraft: 1, handmade: 1, recycled: 1, newspaper: 0.8, cardboard: 0.8, watercolor: 0.7, cardstock: 0.7, parchment: 0.7, washi: 0.6, printer: 0.5, tissue: 0.5, crepe: 0.4,
  laid: 0.6, linen: 0.5, greyboard: 0.7, 'watercolor-smooth': 0.7, 'watercolor-rough': 0.7 };

/** Value for a hue between those given (hues of linear colour, degrees). Grey and white: 1. */
function byHue([r, g, b]: Linear, at: readonly (readonly [number, number])[]): number {
  const top = Math.max(r, g, b), low = Math.min(r, g, b), s = top > 0 ? (top - low) / top : 0;
  if (s < 0.1) return 1;
  const h = (60 * (top === r ? (g - b) / (top - low) + 6 : top === g ? (b - r) / (top - low) + 2 : (r - g) / (top - low) + 4)) % 360;
  const k = at.findIndex(([x]) => x > h), [x0, a] = at[k - 1], [x1, c] = at[k];
  return 1 + (a + ((c - a) * (h - x0)) / (x1 - x0) - 1) * Math.min(1, s / 0.5);
}
/** How uneven the pulp of a colour looks, against green. */
export const flocOf = (c: Linear): number => byHue(c, [[0, 0.6], [15, 0.45], [30, 0.38], [60, 0.38], [95, 0.8], [130, 1.05], [180, 1.05], [220, 0.85], [290, 0.9], [330, 0.85], [360, 0.6]]);
/**
 * How much the grain of single fibres shows. Photos of dyed sheets lying together (eight in references with yellow and blue or green in one
 * picture) have 1.3 to 3 times the noise of yellow in green and blue, about as much in orange, 1 to 2 times in red. Deep colours already show
 * more of it by themselves; this is what was missing.
 */
export const grainOf = (c: Linear): number => byHue(c, [[0, 0.85], [20, 0.8], [60, 0.75], [100, 1], [140, 1.15], [180, 1.35], [225, 1.55], [290, 1.55], [330, 1.1], [360, 0.85]]);

/** The share for this sheet: dye is what settles unevenly, so white has little of it. luminance: of the sheet, linear. The photo's shader does the same per point (raytrace/matter/body.ts dyeAt). */
export const flocShare = (n: Nature, luminance: number): number => n.floc * Math.min(1, -Math.log(Math.min(1, Math.max(0.02, luminance))));

/** What white paper is like: it has no dye to settle, so what is said above hardly shows in it. */
export interface White {
  /** How much lighter and darker, as a share (standard deviation) in each octave of size, and the middle of those octaves, mm (as floc and flocMm). */
  share: number;
  mm: number;
  /** Slow drift to yellow and back over some centimetres, as a share of blue (standard deviation). */
  drift: number;
  /** Shade of this sheet against its paper's own white, as a share of blue: above 0 yellower, below 0 bluer. Its lightness stays (whiteTint). */
  shade: number;
  /** How smooth its surface was pressed, 0..1: a soft sheen. */
  sheen: number;
}
/**
 * Measured on white patches of 14 mm in photos of real cards (contrast of light in the octaves 8 to 16, 4 to 8, 2 to 4, 1 to 2 mm; then of yellow
 * and blue, b* of Lab): smooth card 0.22, 0.36, 0.43, 0.33 % and 0.1; drawing paper 0.52, 0.74, 0.82, 0.55 % and 0.3. From place to place on a card
 * b* wanders by 0.7 (card) to 1.9 (drawing paper). 1 % of blue is 0.6 of b*. The share is what is missing beside what relief and light do already.
 * shade: from, to. Copy paper has a brightener and looks blue beside card; drawing paper, handmade paper and newsprint are warm. ESTIMATES, against the
 * base colours in papers.ts, which are all a little warm.
 */
const WHITES: Partial<Record<string, { share: number; drift: number; shade: readonly [number, number]; sheen: number }>> = {
  cardstock: { share: 0.0037, drift: 0.01, shade: [-0.05, 0.025], sheen: 0.6 }, printer: { share: 0.004, drift: 0.009, shade: [-0.06, -0.015], sheen: 0.25 },
  watercolor: { share: 0.0055, drift: 0.018, shade: [-0.02, 0.05], sheen: 0 }, handmade: { share: 0.008, drift: 0.02, shade: [-0.02, 0.05], sheen: 0 }, construction: { share: 0.0075, drift: 0.02, shade: [0, 0.06], sheen: 0 },
  newspaper: { share: 0.008, drift: 0.02, shade: [-0.01, 0.05], sheen: 0 }, recycled: { share: 0.008, drift: 0.02, shade: [-0.01, 0.05], sheen: 0 }, parchment: { share: 0.006, drift: 0.02, shade: [-0.02, 0.04], sheen: 0 },
  laid: { share: 0.005, drift: 0.012, shade: [-0.02, 0.04], sheen: 0.2 }, linen: { share: 0.004, drift: 0.01, shade: [-0.05, 0.02], sheen: 0.4 }, 'watercolor-smooth': { share: 0.0055, drift: 0.018, shade: [-0.02, 0.05], sheen: 0.2 }, 'watercolor-rough': { share: 0.0055, drift: 0.018, shade: [-0.02, 0.05], sheen: 0 },
};
/** Pale and without a colour of its own: 0 = dyed, 1 = white. */
export function undyed([r, g, b]: Linear): number {
  const top = Math.max(r, g, b), on = (v: number): number => Math.min(1, Math.max(0, v / 0.2));
  return on(0.2126 * r + 0.7152 * g + 0.0722 * b - 0.5) * on(0.4 - (top - Math.min(r, g, b)) / Math.max(top, 1e-4));
}
/** seed: of the piece. White paper comes from many places (a pad, a packet, the back of something): two pieces of it are rarely the same white, unlike a dyed sheet. */
export function whiteOf(paper: string, colour: Linear, seed: number): White | undefined {
  const k = WHITES[paper], is = undyed(colour);
  if (!k || !(is > 0)) return undefined;
  const r = mulberry32(hashSeed(seed, paper, 'white')), [a, b] = k.shade;
  return { share: k.share * is * (0.8 + 0.4 * r()), mm: 2 * (0.85 + 0.35 * r()), drift: k.drift * is * (0.7 + 0.6 * r()), shade: is * (a + (b - a) * r()), sheen: k.sheen * is * (0.5 + 0.5 * r()) };
}
/** The shade as a factor per colour, linear: as light as before. (raytrace/matter/nature.ts whiteAt does the same per point.) */
export const whiteTint = (shade: number): [number, number, number] => [1 + 0.34 * shade, 1, 1 - shade];

const sheetKey = (c: Linear): number[] => c.map((v) => Math.round(24 * Math.sqrt(Math.max(0, v))));

/** (yellow and orange sheets were mostly smooth in the photos, green and blue ones mostly not) */
export function characterOf(cardId: string, paper: string, colour: Linear): Character {
  const even = flocOf(colour), a = even < 0.55 ? 0.18 : even > 0.8 ? 0.5 : 0.38, b = even < 0.55 ? 0.38 : even > 0.8 ? 0.86 : 0.7;
  const r = mulberry32(hashSeed(cardId, paper, ...sheetKey(colour), 'sheet'))();
  return r < a ? 'fibrous' : r < b ? 'cloudy' : 'smooth';
}

/** What a sheet is like. colour: of the sheet, linear. Undefined: coated paper. The best hands (skill 1) use calmer paper: do not ask for theirs, it keeps the even clouds of its kind. */
export function natureOf(cardId: string, paper: string, colour: Linear): Nature | undefined {
  const k = RANGE[paper], pulp = PULP[paper];
  if (!k) return undefined;
  const r = mulberry32(hashSeed(cardId, paper, ...sheetKey(colour), 'nature')), is = characterOf(cardId, paper, colour);
  const at = (a: number, b: number): number => a + (b - a) * r();
  // (_: a number that is not used any more, still drawn so that every sheet stays what it was)
  const n = is === 'fibrous' ? { grain: at(0.95, 1.25), size: at(1.05, 1.5), dye: at(1.2, 1.9), clouds: at(0.7, 1.1), _: r(), hairs: at(0.7, 1) }
    : is === 'cloudy' ? { grain: at(0.65, 1), size: at(0.8, 1.15), dye: at(0.6, 1), clouds: at(1, 1.6), _: r(), hairs: at(0.1, 0.35) }
    : { grain: at(0.45, 0.7), size: at(0.8, 1.05), dye: at(0.45, 0.7), clouds: at(0.5, 0.9), _: r(), hairs: at(0, 0.15) };
  const floc = (pulp?.share ?? 0) * flocOf(colour) * (is === 'smooth' ? at(0.7, 0.9) : at(0.9, 1.2)), flocMm = (pulp?.mm ?? 1.7) * at(0.85, 1.2);
  // (which way the sheet was turned when the piece was cut: with its sides, or nearly)
  const turn = (r() < 0.5 ? 0 : Math.PI / 2) + at(-0.12, 0.12), mild = (v: number): number => 1 + (v - 1) * k, more = grainOf(colour);
  return { floc, flocMm, grain: mild(n.grain), size: mild(n.size), dye: mild(n.dye) * more, clouds: mild(n.clouds) * (pulp?.clouds ?? 1), turn, hairs: n.hairs * k * Math.sqrt(more) };
}
