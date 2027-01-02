/**
 * No two sheets of paper are alike. One shows its fibres, one is cloudy, one is almost smooth, and in all of them the pulp
 * settled in clumps. With the same fine, even grain on every colour a card looks made by a computer, however good that grain is.
 *
 * This is the one rule for all views: how strong and how large, per kind of paper and colour, and what this sheet is like. A sheet is what was
 * bought and cut up: pieces of one card with the same paper and colour come from the same sheet and share its nature.
 */
import { getPaperType, stockOf } from './papers';
import type { PaperTypeId, RGB } from './types';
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
  /** Cards with the mark fibredAs: the loose fibres of this sheet (looseOf). Absent: drawn from hairs, as before. */
  loose?: number;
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
  washi: { share: 0.012, mm: 3 }, crepe: { share: 0.02, mm: 3 },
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
  paper = stockOf(paper);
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
  paper = stockOf(paper);
  const even = flocOf(colour), a = even < 0.55 ? 0.18 : even > 0.8 ? 0.5 : 0.38, b = even < 0.55 ? 0.38 : even > 0.8 ? 0.86 : 0.7;
  const r = mulberry32(hashSeed(cardId, paper, ...sheetKey(colour), 'sheet'))();
  return r < a ? 'fibrous' : r < b ? 'cloudy' : 'smooth';
}

/**
 * Loose fibres one can see on a sheet (cards with the mark fibredAs, PAP-076). Real coloured paper in a picture of a card has next to none that
 * stand out (references 08, 24 construction paper: about one pale one in a square cm; a flatbed scan of a sheet: none); close up there are many,
 * nearly all of the sheet's own colour. By kind, and not in the list: smooth card stock and coated paper, none.
 */
const LOOSE: Partial<Record<string, number>> = { construction: 1, handmade: 1, recycled: 0.8, kraft: 0.8, cardboard: 0.7, newspaper: 0.6, washi: 0.6, greyboard: 0.5, parchment: 0.5,
  watercolor: 0.4, 'watercolor-rough': 0.4, 'watercolor-smooth': 0.25, tissue: 0.4, laid: 0.3, crepe: 0.2, printer: 0.15 };
/** How many lie on this sheet, 0..1.2 (1: as construction paper has on the whole). One sheet in eight has hardly any. */
export function looseOf(cardId: string, paper: string, colour: Linear): number {
  paper = stockOf(paper);
  const k = LOOSE[paper] ?? 0;
  if (!k) return 0;
  const r = mulberry32(hashSeed(cardId, paper, ...sheetKey(colour), 'fibres'));
  return r() < 0.12 ? k * 0.25 * r() : k * (0.8 + 0.4 * r());
}

/** What a sheet is like. colour: of the sheet, linear. Undefined: coated paper. The best hands (skill 1) use calmer paper: do not ask for theirs, it keeps the even clouds of its kind. */
export function natureOf(cardId: string, paper: string, colour: Linear): Nature | undefined {
  paper = stockOf(paper);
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

/*
 * The colour of a dyed sheet. No two sheets of the same colour are quite the same colour: another packet, another dye lot, a sheet that lay in
 * the light. The builder gives each piece the colour of its sheet (build/builder.ts), so Standard, 3D paper, Ray traced, photo and export show
 * the same. Stored and picked colours are never changed, white paper is left alone (its whites are above), and so is the face of the card.
 * natureOf above then gets the colour of the sheet, which is one and the same for all pieces of that sheet.
 *
 * Amounts: docs/research/REAL_COLOURS.md, table of differences by skill. ESTIMATES.
 */

type Triple = [number, number, number];

interface Amount {
  /** Standard deviation between sheets, Lab. */
  L: number;
  a: number;
  b: number;
  /** Most a sheet has faded, 0..1. */
  fade: number;
}

/** By ladder value (model/skill.ts). The best hands (.99 and up) use perfect sheets: exactly none. */
const BY_SKILL: readonly (readonly [number, Amount])[] = [
  [0, { L: 2, a: 1.5, b: 2.5, fade: 0.4 }],
  [0.25, { L: 1.5, a: 1.2, b: 2, fade: 0.25 }],
  [0.5, { L: 0.8, a: 0.8, b: 1.5, fade: 0.1 }],
  [0.75, { L: 0.4, a: 0.6, b: 1.2, fade: 0.03 }],
  [0.99, { L: 0, a: 0, b: 0, fade: 0 }],
];

// (fading: most sheets have hardly any, hence the square where it is drawn; the most is kept under the research's 0.6, which turns blue far)
/** A sheet is never further off than this many standard deviations: a difference, not a fault. */
const MOST = 1.8;

export function sheetAmount(skill: number): Amount {
  const s = Math.min(0.99, Math.max(0, skill));
  const k = Math.max(1, BY_SKILL.findIndex(([x]) => x >= s));
  const [x0, p] = BY_SKILL[k - 1], [x1, q] = BY_SKILL[k], t = (s - x0) / (x1 - x0);
  const at = (a: number, b: number): number => a * (1 - t) + b * t;
  return { L: at(p.L, q.L), a: at(p.a, q.a), b: at(p.b, q.b), fade: at(p.fade, q.fade) };
}

const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const encoded = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const WHITE: Triple = [0.95047, 1, 1.08883];
const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
const g = (t: number): number => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));

function toLab([r, gr, b]: Triple): Triple {
  const x = f((0.4124564 * r + 0.3575761 * gr + 0.1804375 * b) / WHITE[0]);
  const y = f((0.2126729 * r + 0.7151522 * gr + 0.072175 * b) / WHITE[1]);
  const z = f((0.0193339 * r + 0.119192 * gr + 0.9503041 * b) / WHITE[2]);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function toHex([L, a, b]: Triple): RGB {
  const y = (L + 16) / 116, x = g(y + a / 500) * WHITE[0], z = g(y - b / 200) * WHITE[2], yy = g(y) * WHITE[1];
  const rgb = [3.2404542 * x - 1.5371385 * yy - 0.4985314 * z, -0.969266 * x + 1.8760108 * yy + 0.041556 * z, 0.0556434 * x - 0.2040259 * yy + 1.0572252 * z];
  return `#${rgb.map((v) => Math.round(255 * Math.min(1, Math.max(0, encoded(Math.max(0, v))))).toString(16).padStart(2, '0')).join('')}`;
}

/** How fast the dye of a colour goes in the light: pinks and purples first, then blues, then the rest; black and brown hardly. */
function fugitive([L, a, b]: Triple): number {
  const C = Math.hypot(a, b), h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  if (C < 8 || (h >= 20 && h < 105 && ((L < 50 && C < 45) || h >= 70))) return 0.1;
  if (h >= 200 && h < 300) return 0.25;
  if (h >= 300 || (h < 20 && L > 55)) return 0.3;
  return 0.18;
}

/**
 * How far sheets of a kind are apart in colour, against the table above (1, also for what is not listed: all three watercolour papers are one
 * paper in three surfaces). Good writing paper and linen card are made to match; grey board is the same grey from everywhere. ESTIMATES.
 */
const LOT: Partial<Record<PaperTypeId, number>> = { laid: 0.6, linen: 0.5, greyboard: 0.15 };

/** What faded paper turns towards (Lab), and how much it yellows, by kind: wood pulp greys and yellows, card stays paler. */
function ageing(paper: PaperTypeId): { to: Triple; yellow: number; fades: boolean } {
  const fine = paper === 'cardstock' || paper === 'laid' || paper === 'linen';
  const yellow = paper === 'newspaper' || paper === 'printer' ? 8 : fine ? 1.5 : paper === 'construction' || paper === 'handmade' || paper === 'recycled' ? 6 : 3;
  return { to: fine ? [92, 0, 8] : [82, 2, 22], yellow, fades: paper !== 'kraft' && paper !== 'cardboard' && paper !== 'greyboard' };
}

/** The colour of this card's sheet of `colour` paper. */
export function sheetColour(cardId: string, paper: PaperTypeId, colour: RGB, skill: number): RGB {
  const amount = sheetAmount(skill);
  // (the same sheet, whatever is pressed into it)
  paper = stockOf(paper);
  if (!(amount.L > 0) || !/^#[0-9a-f]{6}$/i.test(colour) || getPaperType(paper).metallic) return colour;
  const lin = [1, 3, 5].map((i) => linear(parseInt(colour.slice(i, i + 2), 16) / 255)) as Triple;
  // (how much of the difference this colour on this paper takes: white none)
  const dyed = (1 - undyed(lin)) * (LOT[paper] ?? 1);
  if (!(dyed > 0)) return colour;
  // (which pieces share a sheet: as for its nature above)
  const r = mulberry32(hashSeed(cardId, paper, ...sheetKey(lin), 'shade'));
  const normal = (): number => Math.min(MOST, Math.max(-MOST, Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())));
  const lab = toLab(lin);
  const age = ageing(paper), s = age.fades ? amount.fade * r() ** 2 : 0, k = fugitive(lab);
  const sd: Triple = [amount.L * normal(), amount.a * normal(), amount.b * normal()];
  // (greys and blacks keep to lightness: a tint would make them another colour)
  const tinted = Math.min(1, Math.hypot(lab[1], lab[2]) / 20);
  const shade = lab.map((v, i) => v + dyed * (sd[i] * (i ? 0.4 + 0.6 * tinted : 1) + s * k * (age.to[i] - v) + (i === 2 ? s * age.yellow * tinted : 0))) as Triple;
  return toHex(shade);
}
