/**
 * What the sheets of this card are like, by the one rule for all views (model/pulp.ts), as Standard and 3D paper use it. Undefined: coated paper, and
 * a card by the best hands, who use calmer paper. Photos ask the same rule with the same card, paper and colour (raytrace/materials.ts), so a sheet
 * that is cloudy in one view is cloudy in all of them. Where each cloud lies is each view's own.
 */
import { srgbToLinear } from '../color/adjust';
import { styleDefaultOf } from '../model/pieceDefaults';
import { flocShare, grainOf, natureOf, undyed, whiteOf } from '../model/pulp';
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
}

/** Smaller clouds than this are finer than a picture of a card shows, and a tile of them so small that it would be seen to repeat. */
const LEAST_MM = 0.7;

export const flawless = (p: Pick<Project, 'styleId' | 'pieceDefaults'>): boolean => (p.pieceDefaults?.skill ?? styleDefaultOf(p.styleId, 'skill')) >= 0.99;

/** colour: of the sheet, linear, before any shade, fading or print (sheetColour). */
export function sheetNature(p: Pick<Project, 'id' | 'styleId' | 'pieceDefaults'>, paper: string, colour: Linear): SheetNature | undefined {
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
