/**
 * Card layouts as data, for a later "Arrange for me" / "Surprise me" button and the minimal version.
 * Reasons and sources: docs/research/COMPOSITION.md. NOT wired in; nothing imports this yet.
 * Every number is a starting estimate unless the document says otherwise.
 */

export type Orientation = 'portrait' | 'landscape';
export type LevelId = 'daycare' | 'kindergarten' | 'weekend' | 'master' | 'god';
export type Role = 'mat' | 'strip' | 'ground' | 'focal' | 'greeting' | 'filler';

/** x, y = centre of the box (x in % of card width, y in % of height). w in % of width, h in % of height. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Slot extends Box {
  role: Role;
}

export interface Variant {
  /** Listed bottom to top: the gluing order. */
  slots: readonly Slot[];
  /** Where the words go when there is no photo and no hero shape (they take the focal place too). */
  textOnly: Box;
}

export interface Recipe {
  id: string;
  name: string;
  /** Relative chance per level (0 = never picked automatically; the user may still choose it). */
  weight: Record<LevelId, number>;
  portrait: Variant;
  landscape: Variant;
}

const s = (role: Role, x: number, y: number, w: number, h: number): Slot => ({ role, x, y, w, h });
const b = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
const wt = (daycare: number, kindergarten: number, weekend: number, master: number, god: number): Record<LevelId, number> => ({
  daycare, kindergarten, weekend, master, god,
});

export const RECIPES: readonly Recipe[] = [
  {
    id: 'hero-over-words', name: 'One big thing, words under', weight: wt(3, 3, 3, 2, 2),
    portrait: {
      slots: [s('focal', 50, 40, 70, 50), s('greeting', 50, 80, 84, 20), s('filler', 12, 8, 12, 8), s('filler', 88, 8, 12, 8)],
      textOnly: b(50, 50, 84, 56),
    },
    landscape: {
      slots: [s('focal', 50, 39, 52, 62), s('greeting', 50, 83, 84, 20), s('filler', 11, 18, 11, 16), s('filler', 89, 18, 11, 16)],
      textOnly: b(50, 50, 82, 62),
    },
  },
  {
    id: 'words-over-hero', name: 'Words on top, picture standing below', weight: wt(2, 3, 3, 2, 2),
    portrait: {
      slots: [s('ground', 50, 92, 100, 16), s('greeting', 50, 18, 84, 24), s('focal', 50, 62, 62, 56), s('filler', 10.5, 84, 11, 12), s('filler', 89.5, 84, 11, 12)],
      textOnly: b(50, 44, 84, 64),
    },
    landscape: {
      slots: [s('ground', 50, 90, 100, 20), s('greeting', 50, 18, 84, 22), s('focal', 50, 63, 48, 60), s('filler', 13, 74, 12, 18), s('filler', 87, 74, 12, 18)],
      textOnly: b(50, 46, 84, 58),
    },
  },
  {
    id: 'framed', name: 'Picture on a mat, words under', weight: wt(1, 1, 3, 3, 3),
    portrait: {
      slots: [s('mat', 50, 38, 76, 62), s('focal', 50, 38, 70, 58), s('greeting', 50, 84, 80, 16), s('filler', 83, 67, 16, 11)],
      textOnly: b(50, 50, 66, 62),
    },
    landscape: {
      slots: [s('mat', 50, 42, 66, 72), s('focal', 50, 42, 62, 66), s('greeting', 50, 87, 70, 15), s('filler', 84, 66, 12, 17)],
      textOnly: b(50, 50, 64, 64),
    },
  },
  {
    id: 'thirds', name: 'Off centre, words opposite', weight: wt(0, 1, 2, 3, 3),
    portrait: {
      slots: [s('focal', 39, 39, 62, 56), s('greeting', 57, 81, 72, 20), s('filler', 83, 14, 17, 12), s('filler', 83, 31, 10, 7)],
      textOnly: b(45, 40, 74, 52),
    },
    landscape: {
      slots: [s('focal', 33, 50, 50, 80), s('greeting', 77.5, 67, 33, 36), s('filler', 83, 20, 14, 20), s('filler', 68, 30, 8, 12)],
      textOnly: b(43, 45, 70, 56),
    },
  },
  {
    id: 'side-strip', name: 'Coloured strip down the side', weight: wt(1, 1, 3, 3, 2),
    portrait: {
      slots: [s('strip', 13, 50, 14, 100), s('focal', 59, 40, 66, 56), s('greeting', 59, 82, 66, 18), s('filler', 13, 14, 10, 7), s('filler', 13, 29, 10, 7), s('filler', 13, 44, 10, 7)],
      textOnly: b(59, 50, 66, 64),
    },
    landscape: {
      slots: [s('strip', 12, 50, 12, 100), s('focal', 56, 42, 66, 66), s('greeting', 56, 86.5, 72, 16), s('filler', 12, 20, 8, 12), s('filler', 12, 40, 8, 12), s('filler', 12, 60, 8, 12)],
      textOnly: b(57, 50, 70, 66),
    },
  },
  {
    id: 'row-of-three', name: 'Three alike in a row', weight: wt(2, 4, 2, 1, 2),
    portrait: {
      slots: [s('greeting', 50, 20, 84, 26), s('focal', 50, 57, 26, 26), s('filler', 20, 59, 26, 26), s('filler', 80, 59, 26, 26), s('strip', 50, 80, 88, 4)],
      textOnly: b(50, 40, 84, 56),
    },
    landscape: {
      slots: [s('greeting', 50, 21, 84, 28), s('focal', 50, 61, 24, 38), s('filler', 21, 63, 24, 38), s('filler', 79, 63, 24, 38), s('strip', 50, 87, 88, 5)],
      textOnly: b(50, 44, 84, 60),
    },
  },
  {
    id: 'triangle-scatter', name: 'Three sizes in a triangle', weight: wt(2, 2, 2, 3, 3),
    portrait: {
      slots: [s('focal', 61, 27, 56, 40), s('filler', 24, 63, 36, 26), s('filler', 70, 62, 30, 21), s('greeting', 50, 86, 84, 15)],
      textOnly: b(50, 45, 80, 56),
    },
    landscape: {
      slots: [s('focal', 68, 36, 40, 56), s('filler', 20, 30, 24, 34), s('filler', 36.5, 62, 18, 24), s('greeting', 50, 87, 84, 16)],
      textOnly: b(50, 45, 78, 60),
    },
  },
  {
    id: 'bands', name: 'Stacked bands of words', weight: wt(1, 2, 2, 3, 3),
    portrait: {
      slots: [s('strip', 50, 50, 100, 16), s('greeting', 50, 23, 86, 28), s('focal', 50, 50, 40, 20), s('strip', 50, 80, 100, 28), s('filler', 14, 80, 12, 9), s('filler', 86, 80, 12, 9)],
      textOnly: b(50, 46, 86, 70),
    },
    landscape: {
      slots: [s('strip', 50, 56, 100, 18), s('greeting', 50, 23, 88, 32), s('focal', 50, 56, 24, 28), s('strip', 50, 82, 100, 26), s('filler', 12, 82, 9, 13), s('filler', 88, 82, 9, 13)],
      textOnly: b(50, 48, 86, 70),
    },
  },
  {
    id: 'wreath', name: 'Small things around the words', weight: wt(1, 2, 2, 2, 3),
    portrait: {
      slots: [
        s('greeting', 50, 50, 64, 34), s('focal', 50, 19, 34, 22), s('filler', 17, 24, 17, 12), s('filler', 83, 24, 17, 12),
        s('filler', 17, 76, 17, 12), s('filler', 83, 76, 17, 12), s('filler', 50, 84, 17, 12),
      ],
      textOnly: b(50, 50, 64, 40),
    },
    landscape: {
      slots: [
        s('greeting', 50, 54, 52, 36), s('focal', 50, 19, 22, 28), s('filler', 17, 24, 13, 18), s('filler', 83, 24, 13, 18),
        s('filler', 17, 84, 13, 18), s('filler', 83, 84, 13, 18), s('filler', 50, 86, 11, 15),
      ],
      textOnly: b(50, 52, 56, 52),
    },
  },
  {
    id: 'corner-cluster', name: 'Cluster in one corner, words in the other', weight: wt(0, 0, 1, 3, 3),
    portrait: {
      slots: [s('strip', 50, 66, 100, 10), s('focal', 39, 35, 62, 52), s('filler', 68, 55, 30, 21), s('filler', 20, 60, 18, 13), s('greeting', 56, 83, 74, 17)],
      textOnly: b(52, 40, 76, 50),
    },
    landscape: {
      slots: [s('strip', 50, 68, 100, 12), s('focal', 29, 42, 44, 68), s('filler', 48, 61, 22, 30), s('filler', 16, 74, 13, 18), s('greeting', 77.5, 35, 31, 40)],
      textOnly: b(52, 40, 76, 52),
    },
  },
];

/** How a level changes a recipe. Sizes in % of the card's short side unless said otherwise. */
export interface LevelStyle {
  /** Fillers kept, as a share of the recipe's filler count; drawn once per card from this range. */
  fillerCount: readonly [number, number];
  /** Size multiplier per piece. */
  sizeFactor: readonly [number, number];
  /** SD of where the maker MEANT to put a piece, around the slot. The hand's slip (skillTasks place.piece) is extra. */
  planScatter: number;
  /** 0..1: how far fillers are drawn from their slot towards the middle of the card. */
  centrePull: number;
  /** Chosen tilt of a piece, degrees (SD and cut-off). The hand's turn error is extra. */
  tiltSd: number;
  tiltMax: number;
  /** Chance that a shape with an up and a down is stuck any way round. */
  anyWayRound: number;
  /** Largest share of the words that other pieces may cover. */
  wordsCovered: number;
  /** Smallest distance from a piece to the card edge; negative = may hang over. */
  margin: number;
  /** From this level up: pieces overlap clearly or stand clearly apart, never just touch. */
  minGap: number;
  /** Capital height of the greeting, range. */
  capHeight: readonly [number, number];
  /** Paper colours on the card, the card stock included. */
  colours: readonly [number, number];
  /** Least contrast ratio of the words against what is under them. */
  wordContrast: number;
}

export const LEVEL_STYLE: Record<LevelId, LevelStyle> = {
  daycare: { fillerCount: [0.6, 2], sizeFactor: [0.6, 1.4], planScatter: 12, centrePull: 0.45, tiltSd: 35, tiltMax: 90, anyWayRound: 0.3, wordsCovered: 0.1, margin: -4, minGap: 0, capHeight: [10, 22], colours: [4, 8], wordContrast: 1.6 },
  kindergarten: { fillerCount: [0.8, 1.6], sizeFactor: [0.8, 1.25], planScatter: 6, centrePull: 0.2, tiltSd: 10, tiltMax: 30, anyWayRound: 0.05, wordsCovered: 0.04, margin: 0, minGap: 0, capHeight: [10, 18], colours: [4, 6], wordContrast: 2 },
  weekend: { fillerCount: [1, 1], sizeFactor: [0.95, 1.05], planScatter: 1.5, centrePull: 0, tiltSd: 2, tiltMax: 8, anyWayRound: 0, wordsCovered: 0, margin: 5, minGap: 3, capHeight: [9, 15], colours: [3, 5], wordContrast: 3 },
  master: { fillerCount: [1, 1.5], sizeFactor: [1, 1], planScatter: 0.4, centrePull: 0, tiltSd: 0, tiltMax: 6, anyWayRound: 0, wordsCovered: 0, margin: 6, minGap: 3, capHeight: [8, 15], colours: [3, 4], wordContrast: 3 },
  god: { fillerCount: [1, 1.5], sizeFactor: [1, 1], planScatter: 0, centrePull: 0, tiltSd: 0, tiltMax: 0, anyWayRound: 0, wordsCovered: 0, margin: 6, minGap: 3, capHeight: [8, 15], colours: [3, 4], wordContrast: 4.5 },
};
