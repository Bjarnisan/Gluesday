/**
 * What the sheets of this card are like, by the one rule for all views (model/pulp.ts), as Standard and 3D paper use it. Undefined: coated paper, and
 * a card by the best hands, who use calmer paper. Photos ask the same rule with the same card, paper and colour (raytrace/materials.ts), so a sheet
 * that is cloudy in one view is cloudy in all of them. Where each cloud lies is each view's own.
 */
import { srgbToLinear } from '../color/srgb';
import { styleDefaultOf } from '../model/pieceDefaults';
import { flocShare, grainOf, looseOf, natureOf, undyed, whiteOf } from '../model/pulp';
import type { PaperType, Project } from '../model/types';
import { hexToRgb } from '../render/util';
import { hashSeed } from '../util/random';

type Linear = readonly [number, number, number];

export interface SheetNature {
  /** Lighter and darker clouds: standard deviation in each octave of size, as a share, and the middle of those octaves, mm. */
  share: number;
  mm: number;
  /** Against others of its kind (1): relief and grain, slow clouds, single fibres. */
  grain: number;
  clouds: number;
  fibres: number;
  /** Cards with the mark fibredAs: the share of its pale fibres that is drawn (model/pulp.ts looseOf). Absent: all, as before. */
  loose?: number;
}

/**
 * How a dyed sheet is uneven, for a share of 1: part of it in how light it is, the rest in how much dye there is (Kubelka-Munk density). Measured per
 * colour of light in the photo that model/pulp.ts was measured on, 1.3 to 2.7 mm: red paper 2 % in red light and 6 in green, green 3 in green and 4 in
 * blue, orange 0.5, 3 and 5, blue 2 in blue, 5 in green and 7 in red. More dye changes the light it swallows, by (1 - R) / (1 + R), and leaves the light
 * it throws back: a blue sheet is a deeper and a paler blue from place to place. Darker and lighter alike in all three it is grey in places, like denim.
 */
export function dyeSplit(colour: Linear): { plain: number; dye: number } {
  let all = 0, moved = 0;
  colour.forEach((v, k) => { const r = Math.min(0.99, Math.max(0.002, v)), w = [0.2126, 0.7152, 0.0722][k] * r; all += w; moved += (w * (1 - r)) / (1 + r); });
  return { plain: 0.25, dye: 0.75 / Math.max(0.15, moved / all) };
}

/** Smaller clouds than this are finer than a picture of a card shows, and a tile of them so small that it would be seen to repeat. */
const LEAST_MM = 0.7;

export const flawless = (p: Pick<Project, 'styleId' | 'pieceDefaults'>): boolean => (p.pieceDefaults?.skill ?? styleDefaultOf(p.styleId, 'skill')) >= 0.99;

/** colour: of the sheet, linear, before any shade, fading or print (sheetColour). */
export function sheetNature(p: Pick<Project, 'id' | 'styleId' | 'pieceDefaults' | 'fibredAs'>, paper: string, colour: Linear): SheetNature | undefined {
  const n = flawless(p) ? undefined : natureOf(p.id, paper, colour);
  if (!n) return undefined;
  // (white has no dye to settle: it has the clouds of white paper, as in the photo)
  const w = whiteOf(paper, colour, hashSeed(p.id)), pale = w ? undyed(colour) : 0;
  const dye = flocShare(n, 0.2126 * colour[0] + 0.7152 * colour[1] + 0.0722 * colour[2]);
  return {
    share: dye * (1 - pale) + (w?.share ?? 0),
    mm: Math.max(LEAST_MM, n.flocMm + ((w?.mm ?? 0) - n.flocMm) * pale),
    grain: n.grain,
    clouds: n.clouds,
    // (how much more of its fibres a deep colour shows is in both views already: papers.ts gainOf)
    fibres: n.dye / grainOf(colour),
    // (most are of the sheet's own colour now: fewer and weaker pale ones than the tile of these views has)
    ...(p.fibredAs ? { loose: Math.min(1, 0.67 * looseOf(p.id, paper, colour)) } : {}),
  };
}

const linear = (hex: string): Linear => {
  const [r, g, b] = hexToRgb(hex);
  return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
};

/** The colour a piece's sheet is asked for by, as the photo does. unprinted: mean of a piece that has no print; face: what it is cut from. */
export const sheetColour = (paper: PaperType, print: string, unprinted: Linear | null, face: string): Linear =>
  unprinted ?? linear(print === 'silhouette' || paper.dyedThrough ? face : paper.coreColor);
/** The same for the card itself. */
export const cardColour = (face: string): Linear => linear(face);
