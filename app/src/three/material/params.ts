/**
 * PaperType + PaperSurface (model/papers.ts) -> the numbers the 3D paper material needs. Pure: no three.js, so a ray tracer
 * can read the same table. Slopes are RMS lengths of the gradient (mm per mm), lengths are mm, colours are sRGB hex.
 * Sources: references/research/RENDER_REALISM.md (R-05, R-09, R-13, R-16, R-18).
 */
import type { PaperType, PrintModeId } from '../../model/types';
import { formationOf, gainOf, getPaperSurface, grainOf, paleFibresOf, sheetTransmittance, specksOf, whiteness, isWatercolour } from '../../model/papers';
import { embossSlope } from './paperTiles';
import type { SheetNature } from '../../sheet/nature';
import { dyePowerOf, transmissionCv } from '../../model/transmission';

export type PaperSide = 'front' | 'back' | 'wall';
/** Printing screen drawn on the albedo. 'ink' = continuous tone soaked into the fibres. */
export type PaperPrint = 'none' | 'ink' | 'photocopy' | 'halftone' | 'newsprint';

const PRINT: Record<Exclude<PrintModeId, 'auto'>, PaperPrint> = {
  none: 'none', silhouette: 'none', posterize: 'none', inkjet: 'ink', photo: 'ink', photocopy: 'photocopy', halftone: 'halftone', riso: 'halftone', newsprint: 'newsprint',
};

export interface PaperPbr {
  colorHex: string;
  /** Wide specular lobe: perceptual roughness (three.js convention) and strength (x F0 0.04). */
  roughness: number;
  specular: number;
  metalness: number;
  /** Narrow (mirror) lobe of coated stock: optical roughness in um, 0 = the sheet is not coated. */
  coatSigmaUm: number;
  coatRoughness: number;
  /** Orange peel of the coating: slope, and cell size. */
  peelSlope: number;
  peelMm: number;
  /** RMS slope of the gentle waves of a glued photo print (~18 mm): they break the mirror picture of a lamp into patches. */
  waveSlope: number;
  /** Roughness spread with formation (gloss mottle), relative. */
  glossMottle: number;
  /** Relief: crossing fibres and felt tooth. `*Diffuse` is what is left of it for diffuse light, which spreads inside the sheet. */
  fibreScale: number;
  fibreSlope: number;
  fibreDiffuse: number;
  toothMm: number;
  toothSlope: number;
  /** The same for a paper drawn with a tile of its own (paperTiles.ts), in place of `toothSlope`; 0 = it has none. */
  ownSlope: number;
  toothDiffuse: number;
  /** Darkening of the valleys under soft light. */
  cavity: number;
  /** Facets of tissue and foil, and of any crumpled sheet (option `wrinkle`). */
  crumpleSlope: number;
  crumpleMm: number;
  /** The relief is flat facets with sharp folds (foil, any crumpled sheet), not the soft crinkle of tissue. */
  facets: boolean;
  /** Colour: coefficient of variation of the 1-20 mm formation mottle, of slow blotches and of single fibres. */
  formMm: number;
  mottleCv: number;
  blotchCv: number;
  fibreCv: number;
  lightFibres: number;
  /** Undyed specks of a deep coloured sheet. */
  specks: number;
  darkFlecks: number;
  fleckTint: [number, number, number];
  /** Lightening and loss of colour toward grazing view. */
  grazing: number;
  /** One-way transmittance of the white sheet, how it falls with the dye, its formation contrast. 0 = opaque. */
  transmittance: number;
  dyePower: number;
  transmissionCv: number;
  /** What lies below is seen through the sheet (tissue, vellum). */
  seeThrough: boolean;
  /** Share of the back print that ghosts through under front light. */
  showThrough: number;
  thicknessMm: number;
  print: PaperPrint;
  lpi: number;
  dotGain: number;
  inkAbsorption: number;
  /** Lightest reflectance a full black print reaches, relative to the paper (linear). */
  inkFloor: number;
  /** Glitter flakes: size in mm, 0 = none. */
  flakeMm: number;
  /** Cut wall only: 0..1 darker centre ply. */
  darkCore: number;
}

/** Undyed wood pulp is visibly uneven: CV of formation and of single fibres (photos: kraft strip 3 %, box liner 4.5 %, newsprint). */
const RAW_PULP: Partial<Record<string, [number, number]>> = { kraft: [0.026, 0.045], cardboard: [0.02, 0.03], newspaper: [0.009, 0.05], parchment: [0.012, 0.02] };

export const undyedPulp = (id: string): boolean => id in RAW_PULP;

const COAT_SIGMA_UM: Partial<Record<string, number>> = {
  'glossy-photo': 0.03,
  magazine: 0.18,
  wrapping: 0.13,
  'matte-photo': 0.45,
  vellum: 0.35,
};

/** Share of relief of wavelength `mm` that survives sideways light spread `ell` (Lorentz MTF). */
export function reliefMtf(mm: number, ell: number): number {
  return 1 / Math.sqrt(1 + ((2 * Math.PI * ell) / mm) ** 2);
}

/** Mirror fraction of a coating at view angle cosine c (Oittinen 1981); the shader has the same line. */
export function coherentFraction(sigmaUm: number, c: number): number {
  return Math.exp(-(((4 * Math.PI * sigmaUm * c) / 0.55) ** 2));
}

/**
 * Smooth white stock: its pebble is 0.1-0.4 mm (references/14 white-paper__fingerprint-macro-raking). The table's number is for that; the
 * tooth here is broader (toothMm), and as deep as that it read as plaster.
 */
const SMOOTH_TOOTH: Partial<Record<string, number>> = { cardstock: 0.08, printer: 0.055, watercolor: 0.28 };

/** Slope of the papers with a tile of their own (paperTiles.ts), RMS: crepe's folds are steep. */
const OWN_SLOPE: Partial<Record<string, number>> = { washi: 0.075, crepe: 0.36, recycled: 0.06, laid: 0.05, linen: 0.1, greyboard: 0.1, kraft: 0.05, felt: 0.12, 'cardstock-ribbed': embossSlope('cardstock-ribbed'), 'cardstock-canvas': embossSlope('cardstock-canvas') };

/**
 * Flocs (model/pulp.ts) in this renderer's cloud texture: all its octaves together against the strongest one, and its largest cell against the
 * size of a floc.
 */
const FLOC_SUM = 1.9, FLOC_CELL = 1.2;

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

/** `pale`: how light the sheet's own colour is (papers.ts paleness): deep colours show the fibres and the clouds more. `lum`: its luminance. */
export function paperPbr(paper: PaperType, side: PaperSide = 'front', opts: { thicknessMm?: number; print?: Exclude<PrintModeId, 'auto'>; lpi?: number; wrinkle?: number; pale?: number; lum?: number; nature?: SheetNature; texture?: number } = {}): PaperPbr {
  // the Paper texture slider, as in Standard (Renderer.ts setPaper): colour follows it, relief at 70 %
  const ts = clamp(opts.texture ?? 1, 0, 2), rs = 1 + (ts - 1) * 0.7;
  const s = getPaperSurface(paper.id);
  // (a dyed sheet: strengths by what the eye sees, papers.ts gainOf; white: 1 and 0)
  const dyed = opts.pale === undefined ? 0 : 1 - whiteness(opts.pale);
  const gain = opts.pale === undefined ? 1 : gainOf(s, opts.lum ?? 1, opts.pale);
  const thick = opts.thicknessMm ?? paper.thicknessMm;
  const coatedFront = COAT_SIGMA_UM[paper.id] !== undefined || (paper.metallic ?? 0) > 0;
  // the back of a coated, foil or glitter sheet is its plain base paper (photo paper: resin coated on both sides, but satin)
  const plainBack = side === 'back' && coatedFront && paper.id !== 'vellum';
  const plain = plainBack || side === 'wall';
  const metal = plain ? 0 : paper.id === 'glitter' ? 0 : (paper.metallic ?? 0);
  const flakeMm = !plain && paper.sparkle ? 0.22 : 0;
  const gloss = plain ? (side === 'back' && paper.id === 'glossy-photo' ? 0.15 : 0.03) : paper.gloss;
  const fibre = side === 'wall' ? 0.8 : plainBack ? 0.2 : paper.fiberStrength;
  const ell = Math.max(0.02, s.sss.ellMm);
  const T = side === 'wall' ? 0 : sheetTransmittance(paper, thick);
  const toothMm = clamp(paper.fiberScaleMm * (paper.id === 'watercolor-rough' ? 1 : 1.6), 0.35, paper.id === 'watercolor-rough' ? 1.7 : 1.1);
  const fibreScale = clamp(paper.fiberScaleMm / 0.35, 0.8, 1.6);
  const bump = plain ? 0.06 : (SMOOTH_TOOTH[paper.id] ?? s.bump[0]);
  // The swells of the sheet. The table's numbers are tuned to the flat renderer, which filters most of this relief away; here it is lit as
  // it is: cold-press cells as deep as on real watercolour paper (references), a hint of them on card.
  const cells = plain ? 0 : s.bump[3] * (isWatercolour(paper.id) ? 0.4 : 0.12);
  const isGlitter = flakeMm > 0;
  const mode = opts.print ?? (paper.defaultPrint === 'auto' ? 'inkjet' : paper.defaultPrint);
  const print = side === 'wall' ? 'none' : PRINT[mode];
  // foil: RMS facet tilt ~18 deg, the steepest 30-40 (references/08 metallic-foil__crinkled-flattened-foil). Shallower, and a tilted
  // card mirrors one spot of the room: a flat brown or a flat yellow sheet.
  const crinkle = plain && !paper.dyedThrough && paper.id !== 'foil' && paper.id !== 'wrapping' ? 0 : s.crinkle * (metal > 0 ? 0.8 : 0.18);
  // crumpled and flattened again: stiff stock breaks into larger facets
  const wrinkle = side === 'wall' ? 0 : clamp(opts.wrinkle ?? 0, 0, 1) * (metal > 0 ? 0.25 : 0.55);
  // (its flocs, as uneven and as large as this sheet's: model/pulp.ts)
  const flocs = opts.nature && side !== 'wall' ? FLOC_SUM * opts.nature.share : 0;
  // (and against others of its kind; a cut wall is too small for it)
  const of = (k: 'grain' | 'clouds' | 'fibres'): number => (opts.nature && side !== 'wall' ? opts.nature[k] : 1);
  const lpi = opts.lpi ?? (mode === 'riso' ? 55 : print === 'newsprint' ? 125 : 150);
  return {
    colorHex: side === 'front' ? paper.baseColor : side === 'back' ? paper.backColor : paper.coreColor,
    roughness: metal > 0 ? 0.13 : isGlitter ? 0.55 : clamp(0.92 - 0.5 * Math.pow(gloss, 0.6), 0.4, 0.95),
    // (felt: no face that could shine, only fibres)
    specular: paper.id === 'felt' ? 0.08 : side === 'wall' ? 0.35 : 0.55 + 0.45 * Math.sqrt(gloss),
    metalness: metal,
    coatSigmaUm: plain || metal > 0 ? 0 : (COAT_SIGMA_UM[paper.id] ?? 0),
    coatRoughness: paper.id === 'glossy-photo' ? 0.07 : 0.16,
    peelSlope: plain ? 0 : s.peel,
    peelMm: s.formMm * 0.45,
    waveSlope: !plain && paper.id === 'glossy-photo' ? 0.1 : 0,
    glossMottle: plain ? 0 : s.glossMottle,
    fibreScale,
    fibreSlope: metal > 0 || isGlitter ? 0 : (0.01 + 0.3 * fibre) * rs,
    fibreDiffuse: reliefMtf(0.2 * fibreScale, ell),
    toothMm,
    // (who does not draw the paper's own tile yet, sees smooth paper: the shared pebble as steep as the ridges is orange peel)
    toothSlope: metal > 0 || isGlitter ? 0 : (paper.id in OWN_SLOPE ? 0.02 : 0.24 * bump + 1.8 * cells) * rs,
    ownSlope: side === 'wall' ? 0 : (OWN_SLOPE[paper.id] ?? 0) * rs,
    toothDiffuse: reliefMtf(toothMm, ell),
    cavity: metal > 0 ? 0 : clamp(0.015 + 0.8 * (0.35 * bump + 0.8 * cells), 0.01, 0.07),
    crumpleSlope: Math.hypot(crinkle, wrinkle),
    crumpleMm: metal > 0 ? 4.8 : wrinkle > crinkle ? 9 + 8 * paper.stiffness : 8,
    facets: metal > 0 || wrinkle > crinkle,
    formMm: flocs > 0 && opts.nature ? FLOC_CELL * opts.nature.mm : s.formMm,
    mottleCv: metal > 0 ? 0 : ts * Math.max(flocs, RAW_PULP[paper.id]?.[0] ?? (
      // (real dyed paper: 0.5-0.8 %; the root keeps the calmer papers of the table apart without going flat)
      clamp(0.003 + 0.012 * Math.sqrt(s.albedo[0]), 0.003, 0.008) * (opts.pale === undefined ? 1 : formationOf(s, opts.pale) / Math.max(s.albedo[0], 1e-6)) * gain)),
    blotchCv: plain ? 0 : ts * 0.15 * s.albedo[3] * of('clouds'),
    fibreCv: metal > 0 ? 0 : ts * (RAW_PULP[paper.id]?.[1] ?? clamp((0.045 + 0.045 * dyed) * (opts.pale === undefined ? s.toothAlbedo : grainOf(s, opts.pale)), 0, 0.018 + 0.018 * dyed) * gain * of('grain')),
    lightFibres: plain ? 0 : ts * of('fibres') * (opts.nature?.loose ?? 1) * (paper.id in OWN_SLOPE ? 1.8 * s.albedo[1] * (1 + 1.5 * dyed) : opts.pale === undefined ? s.albedo[1] : paleFibresOf(s, opts.pale) * (1 + 3 * dyed)),
    specks: plain || opts.pale === undefined ? 0 : ts * 8 * specksOf(s, opts.pale, gain) * of('fibres'),
    darkFlecks: plain ? 0 : ts * (paper.id in OWN_SLOPE ? 1 : 2) * s.albedo[2],
    fleckTint: s.fleckTint,
    grazing: metal > 0 || isGlitter ? 0 : clamp(0.55 + 0.5 * (s.sss.T / 0.2), 0.55, 1) * (gloss > 0.4 ? 0.5 : 1),
    transmittance: T < 0.03 ? 0 : T,
    dyePower: dyePowerOf(paper),
    transmissionCv: transmissionCv(thick),
    seeThrough: side !== 'wall' && T >= 0.3,
    showThrough: side === 'wall' ? 0 : paper.showThrough,
    thicknessMm: thick,
    print,
    // (newsprint screens are a step coarser, as in the flat renderer)
    lpi: Math.max(20, print === 'newsprint' ? 0.8 * lpi : lpi),
    dotGain: print === 'newsprint' ? 0.26 : print === 'halftone' ? 0.16 : 0,
    inkAbsorption: mode === 'photo' ? 0.3 * paper.inkAbsorption : paper.inkAbsorption,
    inkFloor: print === 'newsprint' ? 0.14 : 0.012 + 0.05 * paper.inkAbsorption,
    flakeMm,
    darkCore: side === 'wall' && paper.id === 'cardboard' ? 0.2 : 0,
  };
}
