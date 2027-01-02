/**
 * "Your card in fifty years": what every material does with the years, how long glue and tape hold, and what a life
 * story does to a card. Pure (no DOM, no GL). Times are years, light is megalux-hours (Mlx h) per year.
 * What is known from conservation practice and what is guessed: docs/TIME_VIEW.md.
 */
import { isWatercolour } from '../model/papers';
import type { PaperTypeId, PrintModeId, TapeKind, GlueTypeId } from '../model/types';
import type { MarkTool } from '../build/marks/types';
import { hashSeed } from '../util/random';

export const YEARS_MAX = 50;

export type StoryId = 'fridge' | 'shoebox' | 'wallet' | 'table';

export interface Story {
  id: StoryId;
  name: string;
  words: string;
  /** Light on the card, Mlx h per year. */
  light: number;
  /** Speed of yellowing and other dark ageing (1 = a dry room at about 20 C). */
  warmth: number;
  dust: number;
  /** Chance of a foxing spot in each 12 mm square. */
  foxing: number;
  wear: number;
  oil: number;
  folds: boolean;
  /** Year a coffee cup is put down on it (0 = never). */
  coffeeAt: number;
  /** How long things hold here (only the order between the places means anything). */
  hold: number;
  captions: [number, string][];
}

export const STORIES: Record<StoryId, Story> = {
  fridge: {
    id: 'fridge', name: 'On the fridge in the sun', words: 'Held by a magnet in a sunny kitchen.',
    light: 3, warmth: 1.2, dust: 1, foxing: 0.03, wear: 0, oil: 0, folds: false, coffeeAt: 0, hold: 0.36,
    captions: [[0.5, 'up on the fridge'], [12, 'the sun has been busy'], [40, 'nobody takes it down']],
  },
  shoebox: {
    id: 'shoebox', name: 'In a shoebox', words: 'Put away in the dark, in a warm attic.',
    light: 0.002, warmth: 1.6, dust: 0.25, foxing: 0.17, wear: 0.1, oil: 0, folds: false, coffeeAt: 0, hold: 0.5,
    captions: [[0.5, 'put away safe'], [44, 'found in the attic']],
  },
  wallet: {
    id: 'wallet', name: 'In a wallet', words: 'Folded twice and carried around.',
    light: 0.05, warmth: 1.4, dust: 0.1, foxing: 0.02, wear: 1, oil: 1, folds: true, coffeeAt: 0, hold: 0.28,
    captions: [[0.5, 'folded to fit'], [30, 'opened a thousand times']],
  },
  table: {
    id: 'table', name: 'With a coffee ring', words: 'Left on the kitchen table.',
    light: 0.5, warmth: 1.1, dust: 0.45, foxing: 0.04, wear: 0.15, oil: 0.25, folds: false, coffeeAt: 3, hold: 0.4,
    captions: [[0.5, 'left on the table'], [3, 'somebody puts their coffee on it'], [30, 'still on the table']],
  },
};
export const STORY_IDS = Object.keys(STORIES) as StoryId[];

// ---- materials ---------------------------------------------------------------------------------

/**
 * One row per material class. `fade`: light dose (Mlx h) that takes half of its colour (0 = does not fade).
 * `yellow`: years in a dry dark room for most of its yellowing (0 = does not yellow). `amount`: how far it yellows.
 * `wear`: how readily handling rubs it (1 = paper).
 */
export interface MaterialRow {
  id: string;
  fade: number;
  yellow: number;
  amount: number;
  wear: number;
}

const row = (id: string, fade: number, yellow: number, amount: number, wear: number): MaterialRow => ({ id, fade, yellow, amount, wear });

export const MATERIALS: readonly MaterialRow[] = [
  // papers (the order of PAPER_ORDER)
  row('cardstock', 60, 90, 0.6, 1),
  row('construction', 14, 16, 0.55, 1.2),
  row('printer', 40, 120, 0.45, 1),
  row('glossy-photo', 80, 60, 0.55, 0.8),
  row('matte-photo', 80, 70, 0.5, 0.9),
  row('magazine', 40, 28, 0.8, 0.9),
  row('newspaper', 20, 9, 1.25, 1.3),
  row('kraft', 90, 35, 0.55, 0.8),
  row('cardboard', 90, 30, 0.55, 0.9),
  row('tissue', 7, 25, 0.6, 1.8),
  row('watercolor', 150, 400, 0.3, 0.8),
  row('foil', 0, 0, 0, 1.4),
  row('glitter', 120, 80, 0.35, 0.7),
  row('vellum', 60, 30, 0.8, 1),
  row('wrapping', 25, 30, 0.6, 1.3),
  row('parchment', 100, 80, 0.45, 0.9),
  row('recycled', 60, 20, 0.7, 1),
  row('crepe', 7, 25, 0.6, 1.6), // (dyed like tissue: fades at once)
  row('washi', 150, 300, 0.3, 0.8), // (mulberry bark, hardly any lignin: keeps for centuries)
  row('laid', 120, 200, 0.35, 0.9), // (cotton and good pulp)
  row('linen', 60, 90, 0.6, 1),
  row('greyboard', 90, 40, 0.5, 0.9),
  row('watercolor-smooth', 150, 400, 0.3, 0.8),
  row('watercolor-rough', 150, 400, 0.3, 0.8),
  // tape: the carrier and its glue
  row('tape-clear', 0, 10, 0.85, 0.8),
  row('tape-masking', 40, 8, 0.85, 1),
  row('tape-washi', 25, 40, 0.5, 1.2),
  row('tape-duct', 120, 18, 0.6, 0.7),
  row('tape-electrical', 200, 50, 0.25, 0.5),
  // glue lying in the open
  row('glue-stick', 0, 25, 0.5, 1),
  row('glue-white', 0, 90, 0.3, 0.7),
  row('glue-rubber', 0, 8, 0.6, 1),
  row('glue-spray', 0, 14, 0.8, 1),
  row('glue-glitter', 120, 35, 0.6, 0.8),
  row('glue-hot', 0, 14, 0.7, 0.5),
  // things that are not paper
  row('glitter-flakes', 200, 0, 0, 0.4),
  row('cotton', 0, 30, 0.8, 0.6),
  row('button', 180, 70, 0.3, 0.4),
  row('eyes', 0, 22, 0.55, 0.5),
  row('yarn', 25, 60, 0.35, 0.8),
  row('nothing', 0, 0, 0, 0),
  // (glitter tape, at the end: the places of the rows above are what the shader knows them by)
  row('tape-glitter', 120, 30, 0.35, 0.8),
  row('felt', 20, 60, 0.45, 1.4), // (dyed wool: fades slowly, pills when handled)
  // (card stock with a pattern pressed into it ages as card stock does)
  row('cardstock-ribbed', 60, 90, 0.6, 1),
  row('cardstock-canvas', 60, 90, 0.6, 1),
];

export const materialIndex = (id: string): number => Math.max(0, MATERIALS.findIndex((m) => m.id === id));
export const paperClass = (t: PaperTypeId): number => materialIndex(t);
export const tapeClass = (k: TapeKind): number => materialIndex(`tape-${k}`);
export function glueClass(g: GlueTypeId): number {
  const name: Partial<Record<GlueTypeId, string>> = { 'glue-stick': 'glue-stick', pva: 'glue-white', 'rubber-cement': 'glue-rubber', spray: 'glue-spray', 'glitter-glue': 'glue-glitter', 'hot-glue': 'glue-hot' };
  return materialIndex(name[g] ?? 'nothing');
}

/**
 * What lies on the sheet. `fade` as above (0 = the sheet's own colour, the paper row decides). `r`, `g`, `b`: how fast
 * that channel goes in light (1 = the average): a channel that goes fast is a dye that goes early.
 */
export interface InkRow {
  id: string;
  fade: number;
  r: number;
  g: number;
  b: number;
  wear: number;
}
const ink = (id: string, fade: number, r: number, g: number, b: number, wear: number): InkRow => ({ id, fade, r, g, b, wear });

export const INKS: readonly InkRow[] = [
  ink('sheet', 0, 1, 1, 1, 1),
  ink('inkjet', 25, 0.9, 1.5, 0.9, 1.2), // dye inkjet: magenta first
  ink('offset', 45, 0.6, 1.4, 1.7, 1), // magazine and newsprint: magenta and yellow first, cyan and black stay
  ink('photo', 75, 0.95, 1.03, 1.0, 1), // chromogenic print: magenta goes first in light
  ink('toner', 0, 1, 1, 1, 1.1), // carbon black
  ink('riso', 30, 0.7, 1.5, 1.2, 1.3),
  ink('felt', 8, 0.95, 1.1, 1.35, 1), // felt-tip dyes: among the least lightfast
  ink('crayon', 250, 1, 1.1, 1.1, 1.6), // pigment in wax
  ink('pencil', 0, 1, 1, 1, 2), // graphite does not fade, it rubs
  ink('poster', 150, 1, 1.05, 1.1, 1.5), // chalky pigment paint
  ink('watercolour', 45, 0.9, 1.2, 1.05, 0.9),
  ink('sticker', 40, 0.8, 1.4, 1.1, 0.7),
];
export const inkIndex = (id: string): number => Math.max(0, INKS.findIndex((m) => m.id === id));

export function inkClass(paper: PaperTypeId, mode: Exclude<PrintModeId, 'auto'>, o: { picture: boolean; sticker: boolean }): number {
  if (o.sticker) return inkIndex('sticker');
  if (mode === 'photocopy') return inkIndex('toner');
  if (mode === 'silhouette' || !o.picture) return 0;
  if (isWatercolour(paper)) return inkIndex('watercolour');
  if (mode === 'halftone' || mode === 'newsprint') return inkIndex('offset');
  if (mode === 'riso') return inkIndex('riso');
  if (mode === 'photo' || paper === 'glossy-photo' || paper === 'matte-photo') return inkIndex('photo');
  return inkIndex('inkjet');
}
export const markClass = (t: MarkTool): number => inkIndex(t === 'ballpoint' ? 'felt' : t);

// ---- skill --------------------------------------------------------------------------------------

const knots = (v: readonly number[], s: number): number => {
  const t = Math.max(0, Math.min(1, s)) * (v.length - 1);
  const i = Math.min(v.length - 2, Math.floor(t));
  return v[i] + (v[i + 1] - v[i]) * (t - i);
};

/** How fast the materials of this skill level age (cheap paper and ink at Daycare, archival at God-like). */
export const agingRate = (skill: number): number => knots([1.7, 1.35, 1, 0.65, 0.25], skill);
/** How much longer than a Weekend crafter's this glue holds. */
export const holdScale = (skill: number): number => knots([0.4, 0.45, 1, 1.5, 1000], skill);
/** Part of the glitter that has let go after fifty years. */
export const glitterShed = (skill: number): number => knots([0.8, 0.6, 0.4, 0.22, 0.04], skill);

// ---- falling ------------------------------------------------------------------------------------

/**
 * How long a fixing holds a piece, before the place and the piece are counted in (Weekend crafter). Chosen so that about
 * a third of the pieces of an ordinary card let go in fifty years on the fridge (docs/TIME_VIEW.md has the counts).
 */
export const GLUE_YEARS: Record<GlueTypeId, number> = {
  // (cotton thread outlives every glue here)
  stitched: 260,
  none: 0.6,
  'glue-stick': 80,
  pva: 140,
  'rubber-cement': 24,
  spray: 48,
  'glitter-glue': 120,
  'hot-glue': 56,
  'foam-pads': 44,
  'tape-corners': 32,
};
export const TAPE_YEARS: Record<TapeKind, number> = { clear: 32, masking: 24, washi: 80, duct: 80, electrical: 40, glitter: 60 };

/**
 * How much longer a piece stays for its size: a small one has little pulling on its glue, a large sheet cockles and
 * works itself free. Cut letters are dabbed all over, so the greeting is the last to go.
 */
export const stickiness = (areaMm2: number, letter: boolean): number => Math.max(0.85, Math.min(2.2, Math.pow(500 / Math.max(1, areaMm2), 0.4))) * (letter ? 1.6 : 1);

/** A number 0..1 that depends only on the words given: the same card and story age the same way every time. */
export const seeded = (...words: (string | number)[]): number => (hashSeed(0, words.join('|')) % 100003) / 100003;

/**
 * The year this thing lets go (Infinity: not within the fifty years). `medianYears` from the glue or tape, `heavy` 0..1 for
 * things that pull on their glue (buttons), `stay` from stickiness().
 */
export function fallYear(medianYears: number, skill: number, story: Story, key: string, heavy = 0, stay = 1): number {
  const at = holdYears(medianYears, skill, story, key, heavy, stay);
  return at < YEARS_MAX - 1 ? Math.max(0.3, at) : Infinity;
}

/** The same without the end of the slider: how long it would hold. */
export function holdYears(medianYears: number, skill: number, story: Story, key: string, heavy = 0, stay = 1): number {
  // a spread of roughly one half to two around the median
  const spread = Math.exp(1.3 * (seeded(key, story.id, 'a') + seeded(key, story.id, 'b') - 1));
  return medianYears * holdScale(skill) * story.hold * (1 - 0.4 * heavy) * stay * spread;
}

/**
 * The year a piece that stays on comes loose at all but one corner (Infinity: never). It is one that would have gone
 * had it held a little less well.
 */
export function hangYear(holds: number, key: string): number {
  const at = 0.55 * holds;
  return holds >= YEARS_MAX - 1 && at < YEARS_MAX - 5 && seeded(key, 'hang') < 0.7 ? at : Infinity;
}

export const yearsLabel = (t: number): string => {
  if (t < 0.04) return 'just made';
  if (t < 1) return `${Math.max(1, Math.round(t * 12))} month${Math.round(t * 12) > 1 ? 's' : ''} later`;
  return Math.floor(t) === 1 ? '1 year later' : `${Math.floor(t)} years later`;
};

/** The slider is finer at the start, where most happens: position 0..1 to years and back. */
export const yearsAt = (u: number): number => YEARS_MAX * Math.pow(Math.max(0, Math.min(1, u)), 1.6);
export const sliderAt = (years: number): number => Math.pow(Math.max(0, Math.min(YEARS_MAX, years)) / YEARS_MAX, 1 / 1.6);

export interface Caption {
  at: number;
  text: string;
}

export function captionAt(story: Story, falls: readonly Caption[], t: number): string {
  let best: Caption = { at: -1, text: '' };
  for (const [at, text] of story.captions) if (t >= at && at > best.at) best = { at, text };
  for (const f of falls) if (t >= f.at && f.at > best.at && t < f.at + 6) best = f;
  return best.text;
}
