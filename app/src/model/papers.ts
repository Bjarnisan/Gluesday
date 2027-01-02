import { CARD_SURFACES } from './newMarks';
import type { PaperType, PaperTypeId } from './types';
import { PAPER } from './paperColours';

/** What card stock is, whatever its surface. */
const CARD: Omit<PaperType, 'id' | 'name' | 'description'> = {
  baseColor: '#f6f3ea', coreColor: '#fbfaf5', backColor: '#f3f0e7', dyedThrough: false,
  thicknessMm: 0.3, gloss: 0.06, roughness: 0.3, fiberScaleMm: 0.35, fiberStrength: 0.25,
  translucency: 0, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.25,
  tearFiberMm: 0.6, edgeFuzz: 0.5, tearCoreMm: 1.4, cockle: 0.15, stiffness: 0.9,
};

/**
 * Paper type registry. Values are physical-ish and drive both the cut builder
 * (core band widths, fibre length) and the shaders (gloss, fibres, print model).
 * Tuned against the photos in references/08-paper-types, 09-print-halftone, 03-torn-edges.
 * OWNER: renderer agent.
 */
export const PAPER_TYPES: PaperType[] = [
  {
    id: 'cardstock', name: 'Cardstock', description: 'Thick smooth card (250 gsm). Clean edges with a visible white core.',
    ...CARD,
  },
  ...(['ribbed', 'canvas'] as const).map((kind): PaperType => ({
    id: `cardstock-${kind}`, name: 'Cardstock', description: kind === 'ribbed' ? 'Card stock with fine soft ribs pressed into it. They show in light from the side.' : 'Card stock pressed with a weave, like a painter\u2019s canvas. It shows in light from the side.',
    ...CARD,
  })),
  {
    id: 'construction', name: 'Construction paper', description: 'Coarse, fibrous, dyed-through school paper. Colours fade.',
    baseColor: PAPER.red, coreColor: PAPER.red, backColor: PAPER.red, dyedThrough: true,
    thicknessMm: 0.22, gloss: 0, roughness: 0.75, fiberScaleMm: 0.5, fiberStrength: 0.7,
    translucency: 0, showThrough: 0, defaultPrint: 'none', inkAbsorption: 0.8,
    tearFiberMm: 1.4, edgeFuzz: 1.4, tearCoreMm: 1.0, cockle: 0.55, stiffness: 0.45,
  },
  {
    id: 'printer', name: 'Printer paper', description: 'Plain 80 gsm office paper with an inkjet print.',
    baseColor: '#f8f8f5', coreColor: '#ffffff', backColor: '#f5f5f1', dyedThrough: false,
    thicknessMm: 0.1, gloss: 0.03, roughness: 0.3, fiberScaleMm: 0.3, fiberStrength: 0.3,
    translucency: 0.12, showThrough: 0.05, defaultPrint: 'inkjet', inkAbsorption: 0.45,
    tearFiberMm: 0.9, edgeFuzz: 1, tearCoreMm: 1.2, cockle: 0.85, stiffness: 0.3,
  },
  {
    id: 'glossy-photo', name: 'Glossy photo paper', description: 'Resin-coated photo paper: mirror gloss, white base shows at edges, curls.',
    baseColor: '#ffffff', coreColor: '#fdfdfd', backColor: '#eeeeea', dyedThrough: false,
    thicknessMm: 0.25, gloss: 0.95, roughness: 0.05, fiberScaleMm: 0.2, fiberStrength: 0.02,
    translucency: 0, showThrough: 0, defaultPrint: 'photo', inkAbsorption: 0,
    tearFiberMm: 0.25, edgeFuzz: 0.25, tearCoreMm: 0.8, cockle: 0.05, stiffness: 0.75,
  },
  {
    id: 'matte-photo', name: 'Matte photo paper', description: 'Heavy matte inkjet photo paper: soft sheen, rich colours.',
    baseColor: '#fbfbf8', coreColor: '#ffffff', backColor: '#f3f3ef', dyedThrough: false,
    thicknessMm: 0.23, gloss: 0.18, roughness: 0.45, fiberScaleMm: 0.25, fiberStrength: 0.1,
    translucency: 0, showThrough: 0, defaultPrint: 'photo', inkAbsorption: 0.1,
    tearFiberMm: 0.5, edgeFuzz: 0.5, tearCoreMm: 1.0, cockle: 0.1, stiffness: 0.7,
  },
  {
    id: 'magazine', name: 'Magazine page', description: 'Thin coated glossy stock with CMYK halftone and show-through.',
    baseColor: '#f4f2ee', coreColor: '#f2f0eb', backColor: '#e9e6e0', dyedThrough: false,
    thicknessMm: 0.07, gloss: 0.5, roughness: 0.18, fiberScaleMm: 0.2, fiberStrength: 0.05,
    translucency: 0.06, showThrough: 0.1, defaultPrint: 'halftone', inkAbsorption: 0.1,
    tearFiberMm: 0.4, edgeFuzz: 0.6, tearCoreMm: 0.9, cockle: 0.9, stiffness: 0.2,
  },
  {
    id: 'newspaper', name: 'Newspaper', description: 'Grey-cream newsprint, coarse halftone, ink gain, text bleeding through.',
    baseColor: '#dad4cb', coreColor: '#e9e4d7', backColor: '#dcd6c6', dyedThrough: false,
    thicknessMm: 0.07, gloss: 0, roughness: 0.45, fiberScaleMm: 0.35, fiberStrength: 0.45,
    translucency: 0.08, showThrough: 0.22, defaultPrint: 'newsprint', inkAbsorption: 0.75,
    tearFiberMm: 1.1, edgeFuzz: 1.4, tearCoreMm: 0.8, cockle: 1, stiffness: 0.12,
  },
  {
    id: 'kraft', name: 'Kraft paper', description: 'Brown bag paper with long visible fibres. Prints come out dark and warm.',
    baseColor: '#b48958', coreColor: '#c49a6a', backColor: '#ab8150', dyedThrough: true,
    thicknessMm: 0.15, gloss: 0.02, roughness: 0.55, fiberScaleMm: 0.8, fiberStrength: 0.6,
    translucency: 0.03, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.6,
    tearFiberMm: 1.8, edgeFuzz: 1.1, tearCoreMm: 1.2, cockle: 0.4, stiffness: 0.5,
  },
  {
    id: 'cardboard', name: 'Cardboard', description: 'Corrugated/chip board. Thick edge; tears into layers.',
    baseColor: '#a87d4e', coreColor: '#9a7046', backColor: '#a07548', dyedThrough: true,
    thicknessMm: 1.8, gloss: 0, roughness: 0.6, fiberScaleMm: 1.0, fiberStrength: 0.5,
    translucency: 0, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.7,
    tearFiberMm: 1.0, edgeFuzz: 1, tearCoreMm: 2.5, cockle: 0.05, stiffness: 1,
  },
  {
    id: 'tissue', name: 'Tissue paper', description: 'Very thin translucent paper with crinkles.',
    baseColor: PAPER.tissuePink, coreColor: PAPER.tissuePink, backColor: PAPER.tissuePink, dyedThrough: true,
    thicknessMm: 0.03, gloss: 0.03, roughness: 0.3, fiberScaleMm: 0.3, fiberStrength: 0.35,
    translucency: 0.6, showThrough: 0, defaultPrint: 'none', inkAbsorption: 0.5,
    tearFiberMm: 1.5, edgeFuzz: 0.7, tearCoreMm: 0.4, cockle: 1, stiffness: 0.02,
  },
  {
    id: 'watercolor', name: 'Watercolour paper', description: 'Heavy cotton paper with a strong tooth and soft deckle.',
    baseColor: '#f8f4ea', coreColor: '#faf7ef', backColor: '#f6f1e6', dyedThrough: true,
    thicknessMm: 0.45, gloss: 0, roughness: 0.9, fiberScaleMm: 1.2, fiberStrength: 0.6,
    translucency: 0, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.5,
    tearFiberMm: 2.2, edgeFuzz: 0.9, tearCoreMm: 1.8, cockle: 0.2, stiffness: 0.85,
  },
  {
    id: 'watercolor-smooth', name: 'Watercolour paper', description: 'Heavy cotton paper pressed hot: nearly smooth, for fine lines and small details.',
    baseColor: '#f8f4ea', coreColor: '#faf7ef', backColor: '#f6f1e6', dyedThrough: true,
thicknessMm: 0.4, gloss: 0, roughness: 0.6, fiberScaleMm: 0.7, fiberStrength: 0.4,
    translucency: 0, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.5,
    tearFiberMm: 2.2, edgeFuzz: 0.9, tearCoreMm: 1.8, cockle: 0.2, stiffness: 0.85,
  },
  {
    id: 'watercolor-rough', name: 'Watercolour paper', description: 'Heavy cotton paper dried without a press: deep hollows that catch the paint.',
    baseColor: '#f8f4ea', coreColor: '#faf7ef', backColor: '#f6f1e6', dyedThrough: true,
thicknessMm: 0.5, gloss: 0, roughness: 1, fiberScaleMm: 1.7, fiberStrength: 0.6,
    translucency: 0, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.5,
    tearFiberMm: 2.2, edgeFuzz: 0.9, tearCoreMm: 1.8, cockle: 0.2, stiffness: 0.85,
  },
  {
    id: 'foil', name: 'Metallic foil paper', description: 'Mirror-like metallic foil laminated on paper; white paper core at edges.',
    baseColor: '#d9b45a', coreColor: '#f4f1ea', backColor: '#f1efe8', dyedThrough: false,
    thicknessMm: 0.12, gloss: 1, roughness: 0.12, fiberScaleMm: 0.2, fiberStrength: 0,
    translucency: 0, showThrough: 0, defaultPrint: 'none', inkAbsorption: 0,
    tearFiberMm: 0.5, edgeFuzz: 0, tearCoreMm: 0.6, cockle: 0.3, stiffness: 0.5, metallic: 1,
  },
  {
    id: 'glitter', name: 'Glitter card', description: 'Card coated with glitter flakes that sparkle with the light.',
    baseColor: PAPER.red, coreColor: '#f6f2ea', backColor: '#f3efe6', dyedThrough: false,
    thicknessMm: 0.35, gloss: 0.6, roughness: 0.5, fiberScaleMm: 0.25, fiberStrength: 0,
    translucency: 0, showThrough: 0, defaultPrint: 'none', inkAbsorption: 0,
    tearFiberMm: 0.4, edgeFuzz: 0, tearCoreMm: 1.0, cockle: 0.05, stiffness: 0.9, metallic: 0.6, sparkle: 1,
  },
  {
    id: 'vellum', name: 'Vellum', description: 'Frosted translucent paper.',
    baseColor: '#eef0ee', coreColor: '#f4f5f4', backColor: '#eef0ee', dyedThrough: true,
    thicknessMm: 0.1, gloss: 0.2, roughness: 0.35, fiberScaleMm: 0.2, fiberStrength: 0.02,
    translucency: 0.55, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.2,
    tearFiberMm: 0.2, edgeFuzz: 0.3, tearCoreMm: 0.3, cockle: 0.6, stiffness: 0.4,
  },
  {
    // baseColor is the bare (unprinted) coated stock: the design/colour comes from what is printed on it
    id: 'wrapping', name: 'Wrapping paper', description: 'Thin shiny gift wrap, printed in bold colours, with a white back.',
    baseColor: '#f7f6f1', coreColor: '#f3f1ea', backColor: '#f2f0e9', dyedThrough: false,
    thicknessMm: 0.06, gloss: 0.45, roughness: 0.2, fiberScaleMm: 0.2, fiberStrength: 0.05,
    translucency: 0.05, showThrough: 0.02, defaultPrint: 'halftone', inkAbsorption: 0.1,
    tearFiberMm: 0.6, edgeFuzz: 0.9, tearCoreMm: 0.8, cockle: 0.9, stiffness: 0.15,
  },
  {
    id: 'parchment', name: 'Parchment', description: 'Aged mottled parchment-style paper.',
    baseColor: '#ecd9b0', coreColor: '#f1e2c2', backColor: '#e8d4a8', dyedThrough: true,
    thicknessMm: 0.15, gloss: 0.04, roughness: 0.4, fiberScaleMm: 0.6, fiberStrength: 0.5,
    translucency: 0.15, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.5,
    tearFiberMm: 1.2, edgeFuzz: 0.8, tearCoreMm: 1.0, cockle: 0.4, stiffness: 0.5,
  },
  {
    id: 'recycled', name: 'Recycled paper', description: 'Greyish paper made of old paper, with little dark and light flecks.',
    baseColor: '#cbc3b1', coreColor: '#d0c8b7', backColor: '#c7bfad', dyedThrough: true,
    thicknessMm: 0.18, gloss: 0, roughness: 0.5, fiberScaleMm: 0.8, fiberStrength: 0.5,
    translucency: 0.02, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.65,
    tearFiberMm: 1.0, edgeFuzz: 1.2, tearCoreMm: 1.1, cockle: 0.45, stiffness: 0.5,
  },
  {
    id: 'crepe', name: 'Crepe paper', description: 'Soft, stretchy paper with small wavy ridges, for flowers and streamers.',
    baseColor: '#e2711d', coreColor: '#e2711d', backColor: '#e2711d', dyedThrough: true,
    thicknessMm: 0.12, gloss: 0, roughness: 0.6, fiberScaleMm: 0.8, fiberStrength: 0.35,
    translucency: 0.3, showThrough: 0, defaultPrint: 'none', inkAbsorption: 0.85,
    tearFiberMm: 0.9, edgeFuzz: 1.1, tearCoreMm: 0.6, cockle: 0.7, stiffness: 0.05,
  },
  {
    id: 'felt', name: 'Felt', description: 'Soft matted craft felt, dyed through: fluffy all over, with a fuzzy edge.',
    baseColor: '#bc1d30', coreColor: '#bc1d30', backColor: '#bc1d30', dyedThrough: true,
    thicknessMm: 0.9, gloss: 0, roughness: 0.9, fiberScaleMm: 0.8, fiberStrength: 0.8,
    translucency: 0, showThrough: 0, defaultPrint: 'none', inkAbsorption: 0.9,
    tearFiberMm: 1.6, edgeFuzz: 1.4, tearCoreMm: 0.5, cockle: 0.1, stiffness: 0.15,
  },
  {
    id: 'washi', name: 'Japanese washi', description: 'Thin, strong paper with long silky fibres that show, most of all along a tear.',
    baseColor: '#f3ead6', coreColor: '#f6eedd', backColor: '#f1e7d2', dyedThrough: true,
    thicknessMm: 0.11, gloss: 0, roughness: 0.4, fiberScaleMm: 1.2, fiberStrength: 0.6,
    translucency: 0.35, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.7,
    tearFiberMm: 4.5, edgeFuzz: 1.3, tearCoreMm: 0.7, cockle: 0.6, stiffness: 0.15,
  },
  {
    id: 'laid', name: 'Laid writing paper', description: 'Fine old-style letter paper with thin lines in it. They show best against the light.',
    baseColor: '#f4eee0', coreColor: '#f7f2e6', backColor: '#f2ecdd', dyedThrough: true,
    thicknessMm: 0.12, gloss: 0.02, roughness: 0.4, fiberScaleMm: 1.05, fiberStrength: 0.35,
    translucency: 0.12, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.5,
    tearFiberMm: 1.4, edgeFuzz: 0.9, tearCoreMm: 1.0, cockle: 0.55, stiffness: 0.4,
  },
  {
    id: 'linen', name: 'Linen card', description: 'Smart white card pressed with a fine weave, like cloth. For invitations.',
    baseColor: '#f6f4ee', coreColor: '#fbfaf5', backColor: '#f3f1ea', dyedThrough: false,
    thicknessMm: 0.3, gloss: 0.04, roughness: 0.4, fiberScaleMm: 1.2, fiberStrength: 0.25,
    translucency: 0, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.3,
    tearFiberMm: 0.6, edgeFuzz: 0.5, tearCoreMm: 1.4, cockle: 0.15, stiffness: 0.9,
  },
  {
    id: 'greyboard', name: 'Grey board', description: 'Thick, stiff grey board made of old paper, as in book covers. It does not bend.',
    baseColor: '#9a9994', coreColor: '#92918c', backColor: '#979691', dyedThrough: true,
    thicknessMm: 1.5, gloss: 0, roughness: 0.55, fiberScaleMm: 0.8, fiberStrength: 0.45,
    translucency: 0, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.7,
    tearFiberMm: 0.9, edgeFuzz: 0.9, tearCoreMm: 2.2, cockle: 0.05, stiffness: 1,
  },
];

/**
 * The order papers are offered in: families side by side, what people reach for first at the top. In rows of three: plain paper and card, the
 * soft thin ones, the see-through and the fine ones, the printed, the shiny.
 */
const SHELF: readonly PaperTypeId[] = [
  'cardstock', 'construction', 'printer', 'kraft', 'recycled', 'cardboard', 'greyboard', 'tissue', 'crepe', 'felt', 'washi', 'vellum', 'parchment',
  'laid', 'linen', 'watercolor',
  'matte-photo', 'glossy-photo', 'magazine', 'newspaper', 'wrapping', 'foil', 'glitter',
];

/** Watercolour paper is one paper on the shelf, made with three surfaces. The middle one (cold pressed) is what it is when nothing is chosen. */
export const WATERCOLOURS: readonly { id: PaperTypeId; label: string }[] = [
  { id: 'watercolor-smooth', label: 'Smooth' },
  { id: 'watercolor', label: 'Medium' },
  { id: 'watercolor-rough', label: 'Rough' },
];
export const isWatercolour = (id: string): boolean => WATERCOLOURS.some((w) => w.id === id);
/**
 * Card stock is one paper on the shelf too: smooth, or with a pattern pressed into it. It is the same card in every way but that (stockOf): its cut edge, its
 * colour, how it bends. What is pressed in is height and nothing else: seen in light from the side, next to nothing in even light (three/material/paperTiles.ts).
 */
export const CARDSTOCKS: readonly { id: PaperTypeId; label: string }[] = [
  { id: 'cardstock', label: 'Smooth' },
  { id: 'cardstock-ribbed', label: 'Ribbed' },
  { id: 'cardstock-canvas', label: 'Canvas' },
];
/** How deep a pattern is pressed into card stock, mm from a hollow to the top beside it. A GUESS: two real cards were seen in photos, none was measured. */
export const EMBOSS_MM: Partial<Record<string, number>> = { 'cardstock-ribbed': 0.07, 'cardstock-canvas': 0.06 };
export const isEmbossed = (id: string): boolean => id in EMBOSS_MM;
/** The papers a surface can be chosen of, by the one on the shelf. */
export const surfacesOf = (id: PaperTypeId): readonly { id: PaperTypeId; label: string }[] | null => (isWatercolour(id) ? WATERCOLOURS : CARD_SURFACES && CARDSTOCKS.some((c) => c.id === id) ? CARDSTOCKS : null);
/** The paper on the shelf that this one is a kind of. */
export const shelfPaperOf = (id: PaperTypeId): PaperTypeId => (isWatercolour(id) ? 'watercolor' : isEmbossed(id) ? 'cardstock' : id);
/** The sheet itself, whatever is pressed into it: card stock with ribs is card stock. */
export const stockOf = <T extends string>(id: T): T | 'cardstock' => (isEmbossed(id) ? 'cardstock' : id);

export const SHELF_PAPERS: readonly PaperType[] = SHELF.map((id) => PAPER_TYPES.find((p) => p.id === id)!);

/**
 * Handmade paper: not one of the papers on the shelf (PAPER_TYPES), a sheet of it only exists once made from scraps.
 * Heavy, soft rag: fuzzy torn edges with long fibres, lets a little light through.
 */
export const HANDMADE_PAPER: PaperType = {
  id: 'handmade', name: 'Handmade paper', description: 'Made from your own scraps: soft, lumpy, full of little bits.',
  baseColor: '#efe8d8', coreColor: '#efe8d8', backColor: '#e9e2d1', dyedThrough: true,
  thicknessMm: 0.4, gloss: 0, roughness: 0.92, fiberScaleMm: 0.8, fiberStrength: 0.55,
  translucency: 0.08, showThrough: 0, defaultPrint: 'none', inkAbsorption: 0.75,
  tearFiberMm: 2.4, edgeFuzz: 1.4, tearCoreMm: 1.4, cockle: 0.35, stiffness: 0.7,
};

export function getPaperType(id: PaperTypeId): PaperType {
  if (id === 'handmade') return HANDMADE_PAPER;
  return PAPER_TYPES.find((p) => p.id === id) ?? PAPER_TYPES[0];
}

/** Analytic sheet patterns drawn by the piece shader (render/shaders/paper.ts paperPattern). */
export type PaperPatternKind = 'laid' | 'ribbed' | 'linen' | 'wire';

/** Light transport inside the sheet (render only; data for the light rig's sheet optics). */
export interface PaperSss {
  /** Diffuse transmittance of the unprinted sheet (white light) at its default thickness. >= 0.1: shows what is below. */
  T: number;
  /** Lateral diffusion length (mm): diffuse shading of relief finer than ~2*pi*ell is smoothed. */
  ellMm: number;
  /** Terminator wrap (N.L units; scaled per channel by the dye). */
  wrap: number;
  /** Cut-wall glow (fraction of direct light along edges facing the lamp). */
  edgeGlow: number;
}

/**
 * Render-only surface character of each paper (micro-structure the shaders draw). Texture
 * amplitudes are multiplied by the project's paper-texture strength (Finish.paperTexture) in the
 * renderer; relief follows it at 70 %. Calibrated on real photos / scans only (luma SD of flat
 * patches: construction ~3.7, kraft ~6.5, newsprint ~3.7, printer ~2).
 */
export interface PaperSurface {
  /** Height amplitudes as multiples of fiberScaleMm: [tooth, fibres, flecks, cold-press cells]. */
  bump: [number, number, number, number];
  /** [formation density (Kubelka-Munk, x (F-0.5)*2), light inclusions, dark inclusions, large mottle]. */
  albedo: [number, number, number, number];
  /** Floc size (mm): formation scale (u_paperTex2 tile = 8 x formMm; mottle ~2.7x; coating peel formMm..formMm/4). */
  formMm: number;
  /** Kubelka-Munk density modulation by the felted tooth: the fine 0.2-1 mm salt-and-pepper. */
  toothAlbedo: number;
  /**
   * The same for a DYED sheet of this paper (default toothAlbedo). Coloured craft card shows its fibre bundles far more than white
   * card does: the dye takes unevenly and there is no white to hide it (REAL: pink, blue and yellow card on a white sheet in
   * references/11 hand-cut__letter-o-from-scissor-cut-teardrops).
   */
  toothDyed?: number;
  /** Formation density of a DYED sheet (default albedo[0]): the cloudy 2 to 8 mm mottle of coloured card, measured on the same photo. */
  formDyed?: number;
  /**
   * Grain of a DYED sheet in how LIGHT it is (default: as strong as its tooth, toothOf): the felt of fibres that took more and less dye.
   * Coloured copy paper has little relief, but its fibres show as they do on card.
   */
  grainDyed?: number;
  /** Share of its grain that is fine fibre (0.05 to 0.2 mm) instead of bundles (0.3 to 1 mm): 0 on white. Only bundles look like leather. */
  fine?: number;
  /** Pale fibres of a DYED sheet (default albedo[1]): undyed specks show on coloured card, on white nobody sees them. */
  fibreDyed?: number;
  /** Its fibres are matted down: they do not stand up from its tooth, where long ones catch the light like folds in cloth. */
  matted?: boolean;
  /** Achromatic formation for white / undyed sheets (relative, x (F-0.5)*2). */
  whiteFormation: number;
  /** Relative gloss variation with formation (coated stock). */
  glossMottle: number;
  /** Coating orange-peel / pebble: RMS slope of the specular normal. */
  peel: number;
  /** Analytic sheet pattern; slope = RMS slope. */
  pattern?: { kind: PaperPatternKind; pitchMm: number; slope: number };
  /** Multiplier of the light-inclusion colour mix(paper, white, 0.45). */
  fibreTint: [number, number, number];
  /** Linear multiplier of dark inclusions (dye-dense fibres, shives). */
  fleckTint: [number, number, number];
  /** Small facet crinkle (foil, tissue) 0..1. */
  crinkle: number;
  /** Printed back side: 0 blank, 1 text columns (newspaper), 2 magazine page. */
  backPrint: 0 | 1 | 2;
  /** Light transport inside the sheet (read by the light rig, not by the texture). */
  sss: PaperSss;
  /**
   * Average tone of the textured sheet relative to its flat colour (sRGB factor, x texture strength;
   * default 1). The texture itself is mean-preserving; this keeps the look projects had before it
   * (step-0 render: kraft read darker, construction a touch lighter) so old projects keep their colour.
   */
  tone?: number;
}

const SURF = (s: Partial<PaperSurface>): PaperSurface => ({
  bump: [0.1, 0.05, 0, 0],
  albedo: [0.15, 0.1, 0.2, 0],
  formMm: 4,
  toothAlbedo: 0.1,
  whiteFormation: 0.02,
  glossMottle: 0,
  peel: 0,
  fibreTint: [1, 1, 1],
  fleckTint: [0.6, 0.58, 0.55],
  crinkle: 0,
  backPrint: 0,
  sss: { T: 0.04, ellMm: 0.08, wrap: 0.1, edgeGlow: 0.08 },
  ...s,
});
const SSS = (T: number, ellMm: number, wrap: number, edgeGlow: number): PaperSss => ({ T, ellMm, wrap, edgeGlow });

/** The height in a tile is its spread (standard deviation) in sixths of bump[0] x fiberScaleMm x (0.5 + roughness), Renderer.ts hT; a hollow is so many spreads deep. */
export const EMBOSS_SPREADS = 2.8;
function embossed(id: PaperTypeId): PaperSurface {
  const tooth = (6 * EMBOSS_MM[id]!) / EMBOSS_SPREADS / (CARD.fiberScaleMm * (0.5 + CARD.roughness));
  return SURF({ formMm: 4, albedo: [0.05, 0.05, 0.15, 0], toothAlbedo: 0.02, toothDyed: 0.05, formDyed: 0.2, fibreDyed: 0.06, whiteFormation: 0.012, glossMottle: 0.05, fine: 0, bump: [tooth, 0.03, 0, 0], fibreTint: [1, 1, 0.98], fleckTint: [0.55, 0.53, 0.5], sss: SSS(0.04, 0.1, 0.1, 0.12) });
}

export const PAPER_SURFACES: Record<PaperTypeId, PaperSurface> = {
  cardstock:      SURF({ formMm: 4, albedo: [0.05, 0.05, 0.15, 0], toothAlbedo: 0.11, toothDyed: 0.36, formDyed: 0.2, fibreDyed: 0.06, whiteFormation: 0.012, glossMottle: 0.05, bump: [0.2, 0.03, 0.006, 0], fibreTint: [1, 1, 0.98], fleckTint: [0.55, 0.53, 0.5], sss: SSS(0.04, 0.1, 0.1, 0.12) }),
  // (the pattern is the paper's own tile, a pressed height: so much of it, and next to nothing of it in the colour. Its fine tooth is in the tile too)
  'cardstock-ribbed': embossed('cardstock-ribbed'),
  'cardstock-canvas': embossed('cardstock-canvas'),
  construction:   SURF({ formMm: 4, tone: 1.006, albedo: [0.05, 0.07, 0.15, 0], toothAlbedo: 0.16, whiteFormation: 0, bump: [0.12, 0.025, 0.01, 0], fleckTint: [0.45, 0.42, 0.4], sss: SSS(0.08, 0.1, 0.15, 0.12) }),
  // (its mat is a tile of its own, three/material/feltTile.ts: next to nothing of a paper's clouds and grain on top)
  felt:           SURF({ formMm: 4, albedo: [0.02, 0.22, 0.3, 0], toothAlbedo: 0.03, whiteFormation: 0, matted: true, bump: [0.12, 0.025, 0, 0], fleckTint: [0.55, 0.52, 0.5], sss: SSS(0.08, 0.16, 0.25, 0.12) }),
  printer:        SURF({ formMm: 3, albedo: [0.07, 0.012, 0.08, 0], toothAlbedo: 0.08, formDyed: 0.2, grainDyed: 0.45, fibreDyed: 0.03, whiteFormation: 0.014, bump: [0.18, 0.025, 0.005, 0], sss: SSS(0.14, 0.07, 0.12, 0.06) }),
  // (formMm 2: the coating's orange peel is a 0.5-2 mm ripple in the reflection, critic paper-K. At formMm 3
  // the 2-6 mm part (SD 2.4 levels in the studio key's highlight) read as soft blotches; now 1.3, while the
  // 0.5-2 mm ripple stays at SD ~3.4 from export scale 0.5 to 1.5 and fades into roughness below)
  'glossy-photo': SURF({ formMm: 2, albedo: [0, 0, 0, 0], toothAlbedo: 0, whiteFormation: 0, peel: 0.015, bump: [0.008, 0, 0, 0], sss: SSS(0.02, 0.03, 0.03, 0.03) }),
  'matte-photo':  SURF({ formMm: 1, albedo: [0.02, 0, 0, 0], toothAlbedo: 0.07, whiteFormation: 0.03, glossMottle: 0.08, peel: 0.02, bump: [0.04, 0.003, 0, 0], sss: SSS(0.03, 0.05, 0.08, 0.06) }),
  magazine:       SURF({ formMm: 3, albedo: [0.06, 0, 0.03, 0], toothAlbedo: 0.04, whiteFormation: 0.01, glossMottle: 0.2, peel: 0.01, bump: [0.015, 0, 0, 0], backPrint: 2, sss: SSS(0.15, 0.04, 0.06, 0.03) }),
  newspaper:      SURF({ formMm: 4, tone: 0.997, albedo: [0.12, 0.12, 0.45, 0.01], toothAlbedo: 0.2, whiteFormation: 0, bump: [0.08, 0.015, 0.005, 0], fibreTint: [1, 1, 0.98], fleckTint: [0.5, 0.48, 0.46], backPrint: 1, sss: SSS(0.2, 0.07, 0.15, 0.04) }),
  kraft:          SURF({ formMm: 5, albedo: [0.12, 0.8, 1, 0], toothAlbedo: 0.04, fine: 0, whiteFormation: 0, bump: [0.03, 0, 0, 0], fibreTint: [0.97, 0.93, 0.86], fleckTint: [0.24, 0.2, 0.17], sss: SSS(0.06, 0.1, 0.12, 0.08) }),
  // (corrugated flutes as a ribbed pattern, pitch 8 mm, is an open question: not drawn)
  cardboard:      SURF({ formMm: 6, albedo: [0.08, 0.14, 0.45, 0.025], toothAlbedo: 0.22, whiteFormation: 0, bump: [0.09, 0.02, 0.01, 0], fibreTint: [0.97, 0.92, 0.84], fleckTint: [0.45, 0.36, 0.26], sss: SSS(0, 0.15, 0.1, 0.06) }),
  tissue:         SURF({ formMm: 3, albedo: [0.35, 0.15, 0.1, 0], toothAlbedo: 0.1, whiteFormation: 0.02, bump: [0.04, 0.015, 0, 0], crinkle: 0.7, sss: SSS(0.6, 0.05, 0.35, 0) }),
  watercolor:     SURF({ matted: true, formMm: 6, albedo: [0.15, 0.06, 0.06, 0], toothAlbedo: 0.1, whiteFormation: 0.03, bump: [0.1, 0, 0, 0.23], fleckTint: [0.7, 0.68, 0.64], sss: SSS(0.03, 0.15, 0.18, 0.14) }),
  'watercolor-smooth': SURF({ matted: true, formMm: 6, albedo: [0.13, 0.06, 0.05, 0], toothAlbedo: 0.08, whiteFormation: 0.03, bump: [0.12, 0.005, 0, 0.025], fleckTint: [0.7, 0.68, 0.64], sss: SSS(0.03, 0.15, 0.16, 0.14) }),
  'watercolor-rough': SURF({ matted: true, formMm: 8, albedo: [0.15, 0.06, 0.06, 0], toothAlbedo: 0.1, whiteFormation: 0.03, bump: [0.16, 0.005, 0, 0.32], fleckTint: [0.7, 0.68, 0.64], sss: SSS(0.03, 0.15, 0.18, 0.14) }),
  handmade:       SURF({ formMm: 5, albedo: [0.07, 0.05, 0.1, 0], toothAlbedo: 0.12, whiteFormation: 0.02, bump: [0.16, 0.02, 0.005, 0.08], fleckTint: [0.7, 0.66, 0.6], sss: SSS(0.04, 0.18, 0.2, 0.16) }),
  foil:           SURF({ formMm: 3, albedo: [0, 0, 0, 0], toothAlbedo: 0, whiteFormation: 0, bump: [0.004, 0, 0, 0], crinkle: 0.4, sss: SSS(0, 0, 0, 0) }),
  glitter:        SURF({ formMm: 3, albedo: [0, 0, 0, 0], toothAlbedo: 0, whiteFormation: 0, bump: [0, 0, 0, 0], sss: SSS(0, 0, 0, 0) }),
  vellum:         SURF({ formMm: 8, albedo: [0.08, 0, 0.02, 0], toothAlbedo: 0.02, whiteFormation: 0.04, glossMottle: 0.1, peel: 0.01, bump: [0.02, 0, 0, 0], sss: SSS(0.55, 0.03, 0.15, 0.02) }),
  wrapping:       SURF({ formMm: 3, albedo: [0.05, 0, 0.02, 0], toothAlbedo: 0.03, whiteFormation: 0.01, glossMottle: 0.15, peel: 0.012, bump: [0.02, 0, 0, 0], crinkle: 0.1, sss: SSS(0.12, 0.04, 0.06, 0.03) }),
  parchment:      SURF({ formMm: 6, albedo: [1.0, 0.15, 0.5, 0.22], toothAlbedo: 0.5, whiteFormation: 0, glossMottle: 0.05, bump: [0.05, 0.012, 0.005, 0], fibreTint: [1, 0.98, 0.92], fleckTint: [0.6, 0.5, 0.38], pattern: { kind: 'laid', pitchMm: 1, slope: 0.012 }, sss: SSS(0.2, 0.08, 0.15, 0.08) }),
  // (these have a tile of their own: three/material/paperTiles.ts)
  recycled:       SURF({ formMm: 5, albedo: [0.07, 0.55, 1, 0.02], toothAlbedo: 0.14, fine: 0, whiteFormation: 0, bump: [0.1, 0, 0, 0], fibreTint: [1, 1, 1], fleckTint: [0.2, 0.18, 0.17], sss: SSS(0.07, 0.1, 0.12, 0.08) }),
  crepe:          SURF({ formMm: 6, albedo: [0.1, 0.12, 1, 0], toothAlbedo: 0, fine: 0, whiteFormation: 0, bump: [0.34, 0, 0, 0], fleckTint: [0.6, 0.48, 0.4], sss: SSS(0.22, 0.06, 0.2, 0.05) }),
  washi:          SURF({ formMm: 7, albedo: [0.1, 0.42, 0.8, 0], toothAlbedo: 0.05, fine: 0, whiteFormation: 0.02, bump: [0.06, 0, 0, 0], fleckTint: [0.76, 0.62, 0.42], sss: SSS(0.32, 0.1, 0.25, 0.05) }),
  laid:           SURF({ formMm: 5, albedo: [0.1, 0, 1, 0], toothAlbedo: 0.03, fine: 0, whiteFormation: 0.014, bump: [0.05, 0, 0, 0], fleckTint: [0.965, 0.96, 0.95], sss: SSS(0.15, 0.07, 0.12, 0.06) }),
  linen:          SURF({ formMm: 4, albedo: [0.05, 0, 1, 0], toothAlbedo: 0.03, fine: 0, whiteFormation: 0.012, glossMottle: 0.03, bump: [0.09, 0, 0, 0], fleckTint: [0.95, 0.948, 0.94], sss: SSS(0.04, 0.08, 0.1, 0.12) }),
  greyboard:      SURF({ formMm: 5, albedo: [0.06, 1, 1, 0.01], toothAlbedo: 0.1, fine: 0, whiteFormation: 0, bump: [0.035, 0, 0, 0], fleckTint: [0.36, 0.35, 0.36], sss: SSS(0, 0.1, 0.1, 0.05) }),
};

export function getPaperSurface(id: PaperTypeId): PaperSurface {
  return PAPER_SURFACES[id] ?? PAPER_SURFACES.cardstock;
}

/** A sheet is see-through (it shows what lies under it) from this transmittance on: tissue, vellum, newspaper, parchment. */
export const TRANSMIT_MIN_T = 0.18;

/** The share of light that gets through a sheet of this paper at this thickness (Kubelka-Munk: S X grows with the thickness). */
export function sheetTransmittance(paper: PaperType, thicknessMm: number = paper.thicknessMm): number {
  const T = getPaperSurface(paper.id).sss.T;
  return T > 0 ? 1 / (1 + (1 / T - 1) * (thicknessMm / paper.thicknessMm)) : 0;
}

/** Opaque paper: what holds a piece up (a foam pad) never shows on its face. */
export const isOpaqueSheet = (paper: PaperType, thicknessMm?: number): boolean => sheetTransmittance(paper, thicknessMm) < TRANSMIT_MIN_T;

/** How light a sheet of this linear colour is as paper: a bright yellow is dyed as much as a red, though it is nearly as light as white. */
export const paleness = (r: number, g: number, b: number): number => 0.5 * (0.2126 * r + 0.7152 * g + 0.0722 * b) + 0.5 * Math.min(r, g, b);

/** 0 = a dyed sheet, 1 = a white one, by its paleness. */
export function whiteness(pale: number): number {
  const t = Math.min(1, Math.max(0, (pale - 0.35) / 0.4));
  return t * t * (3 - 2 * t);
}

const byDye = (dyed: number | undefined, white: number, pale: number): number => {
  if (dyed === undefined) return white;
  return dyed + (white - dyed) * whiteness(pale);
};

/** The tooth contrast of a sheet of this paleness: PaperSurface.toothDyed on a deep colour, toothAlbedo on white. */
export const toothOf = (s: PaperSurface, pale: number): number => byDye(s.toothDyed, s.toothAlbedo, pale);

/** How much its pale fibres show: PaperSurface.fibreDyed on a deep colour, albedo[1] on white. */
export const paleFibresOf = (s: PaperSurface, pale: number): number => byDye(s.fibreDyed, s.albedo[1], pale);

/** Its cloudiness: PaperSurface.formDyed on a deep colour, albedo[0] on white. */
export const formationOf = (s: PaperSurface, pale: number): number => byDye(s.formDyed, s.albedo[0], pale);

/** Its grain in lightness (PaperSurface.grainDyed): only a dyed sheet has one of its own. */
export const grainOf = (s: PaperSurface, pale: number): number => (s.grainDyed === undefined ? toothOf(s, pale) : byDye(s.grainDyed, toothOf(s, pale), pale));

/**
 * How much more a relative change of light has to be on a sheet of this luminance (linear, 0..1) to be seen as well as on yellow card. The
 * eye sees L*, a cube root: 2 % on yellow is 0.6 L*, on dark blue 0.3. And in one photo of one kind of paper (REAL: references/11
 * letter-o-from-scissor-cut-teardrops) the deep blue pieces vary a little MORE in L* than the yellow ones (0.8 against 0.6 at 0.6 to 2 mm),
 * so the power is a bit over a third. 1 on yellow and lighter.
 */
export const eyeGain = (lum: number): number => Math.min(2.6, Math.max(1, (0.5 / Math.max(lum, 1e-3)) ** 0.45));

/**
 * eyeGain for a sheet of this luminance and paleness: 1 on white, and on a paper without a dyed value of its own (tissue, construction,
 * kraft): the strengths of those were set on coloured sheets.
 */
export const gainOf = (s: PaperSurface, lum: number, pale: number): number => (s.formDyed === undefined ? 1 : 1 + (eyeGain(lum) - 1) * (1 - whiteness(pale)));

/** Share of fine fibre in its grain (PaperSurface.fine): a dyed sheet has 0.6, white 0; a paper with a tile of its own has it there. */
export const fineOf = (s: PaperSurface, dyed: number): number => s.fine ?? 0.6 * dyed;

/** Undyed specks, 0.1 to 0.3 mm: nothing on yellow, plain to see on deep blue (same photo). `gain`: gainOf the sheet. */
export const specksOf = (s: PaperSurface, pale: number, gain: number): number => 0.05 * grainOf(s, pale) * (gain - 1);

/** Thickest sheet (mm) that lets the card below show faintly through (office 0.1, magazine 0.07, wrapping 0.06). */
export const SEE_THROUGH_MAX_THICK_MM = 0.1;
/** Sheets with T below this stay exactly opaque (kraft 0.06, cardstock 0.04). */
export const SEE_THROUGH_MIN_T = 0.1;
/** Hard cap on the fraction of the layer below that shows through (a few percent). */
export const SEE_THROUGH_MAX = 0.04;

/**
 * The cheap see-through of thin office, magazine and wrapping paper (owner: "Let light through"):
 * the fraction of what lies below that the framebuffer blend keeps, T^2 (light goes in and out of the
 * sheet) capped at SEE_THROUGH_MAX. Printer 0.14 -> 1.96 %, magazine 0.15 -> 2.25 %, wrapping 0.12 ->
 * 1.44 %. 0 for thick sheets (cardstock, kraft, construction ...) and for sheets that transmit
 * (tissue, vellum, newspaper, parchment: the costly frost path). T is the sheet's transmittance at
 * its actual thickness (render/Renderer sheetOptics). Pure and deterministic.
 */
export function thinPaperSeeThrough(paper: PaperType, T: number): number {
  if (!(T >= SEE_THROUGH_MIN_T) || paper.thicknessMm > SEE_THROUGH_MAX_THICK_MM) return 0;
  return Math.min(SEE_THROUGH_MAX, T * T);
}

/** Render-only susceptibility to handling marks (render/imperfections.ts), multiplied by Finish.handling. */
export interface PaperImperf {
  /** whole-piece bow (1 = curls like photo paper) */ bow: number;
  /** micro-scratches in the specular (coated / metallic surfaces) */ scratch: number;
  /** fingerprint visibility */ finger: number;
  /** dimples / fingernail dents (smooth papers show them) */ dent: number;
  /** dust & lint pick-up */ dust: number;
  /** rubbed patches (dark dyed paper) */ scuff: number;
  /** ink chipped along printed cut edges */ edge: number;
}
const IMP = (bow: number, scratch: number, finger: number, dent: number, dust: number, scuff: number, edge: number): PaperImperf =>
  ({ bow, scratch, finger, dent, dust, scuff, edge });
export const PAPER_IMPERFECTIONS: Record<PaperTypeId, PaperImperf> = {
  cardstock:      IMP(0.25, 0.1, 0.3, 0.4, 1.0, 0.5, 0.5),
  'cardstock-ribbed': IMP(0.25, 0.1, 0.3, 0.4, 1.0, 0.5, 0.5),
  'cardstock-canvas': IMP(0.25, 0.1, 0.3, 0.4, 1.0, 0.5, 0.5),
  construction:   IMP(0.5,  0,   0.4, 0.5, 1.0, 1.0, 0.3),
  felt:           IMP(0.2,  0,   0.3, 0.2, 0.5, 0.3, 0.2),
  printer:        IMP(0.4,  0,   0.3, 0.6, 1.0, 0.3, 0.7),
  'glossy-photo': IMP(0.8,  1.0, 1.0, 0.7, 1.2, 0.2, 0.6),
  'matte-photo':  IMP(0.6,  0.3, 0.5, 0.6, 1.0, 0.4, 0.6),
  magazine:       IMP(0.3,  0.5, 0.7, 0.8, 1.0, 0.3, 1.0),
  newspaper:      IMP(0.3,  0,   0.4, 0.8, 1.0, 0.3, 0.8),
  kraft:          IMP(0.4,  0,   0.4, 0.5, 1.0, 0.7, 0.5),
  cardboard:      IMP(0.1,  0,   0.2, 0.3, 1.0, 0.5, 0.4),
  tissue:         IMP(0,    0,   0.1, 0,   0.6, 0,   0.2),
  watercolor:     IMP(0.2,  0,   0.2, 0.3, 1.0, 0.4, 0.4),
  'watercolor-smooth': IMP(0.2,  0,   0.3, 0.4, 1.0, 0.4, 0.4),
  'watercolor-rough': IMP(0.2,  0,   0.1, 0.2, 1.0, 0.4, 0.4),
  handmade:       IMP(0.3,  0,   0.2, 0.3, 1.0, 0.4, 0.4),
  foil:           IMP(0.4,  1.0, 1.0, 1.0, 1.2, 0,   0.3),
  glitter:        IMP(0.2,  0,   0,   0.2, 0.5, 0,   0.3),
  vellum:         IMP(0.3,  0.4, 0.6, 0.4, 1.0, 0.2, 0.5),
  wrapping:       IMP(0.3,  0.6, 0.7, 0.9, 1.0, 0.2, 0.8),
  parchment:      IMP(0.4,  0,   0.4, 0.4, 1.0, 0.5, 0.5),
  recycled:       IMP(0.4,  0,   0.3, 0.5, 1.0, 0.5, 0.4),
  crepe:          IMP(0,    0,   0.1, 0,   0.8, 0,   0.2),
  washi:          IMP(0.2,  0,   0.2, 0.2, 0.8, 0.1, 0.3),
  laid:           IMP(0.4,  0,   0.3, 0.5, 1.0, 0.3, 0.6),
  linen:          IMP(0.25, 0,   0.3, 0.3, 1.0, 0.4, 0.5),
  greyboard:      IMP(0.05, 0,   0.2, 0.3, 1.0, 0.5, 0.4),
};
/**
 * How paint behaves on an absorbent sheet (build/watercolour.ts, build/watercolourPaint.ts; owner, 21 Dec: "the water color
 * needs work to be more realistic. The lines are too sharp and the colors should be more muted and blend into each other a
 * bit"). Only papers with a row here are touched. What the hand does with it (number of colours, control of the water) follows
 * the skill of the piece.
 */
export interface InkBleed {
  /** amount of water, 1 = the values below, 0 = off */ amount: number;
  /** how far a dry edge wanders (mm): crisp, but not straight */ warpMm: number;
  /** width of the drying rim (mm) */ edgeMm: number;
  /** extra pigment density in the rim (fraction) */ edgeDark: number;
  /** slow drift of pigment density across a wash (+- fraction) */ gradient: number;
  /** how far a whole picture stays away from the edge of its sheet (0..1) */ fade: number;
  /** a plain colour is thinned so the paper shines through (0..1) */ lift: number;
  /** pigment settling into the paper tooth (+- fraction) */ granulation: number;
  /** how much the end of a wash breaks up on the tooth (dry brush, 0..1) */ dryBrush: number;
}
export const PAPER_INK_BLEED: Partial<Record<PaperTypeId, InkBleed>> = {
  watercolor: { amount: 1, warpMm: 0.4, edgeMm: 0.25, edgeDark: 0.9, gradient: 0.22, fade: 1, lift: 0.08, granulation: 0.1, dryBrush: 1 },
  // (smooth: the paint lies on top, runs further and dries in a harder rim; rough: it settles in the hollows and skips the hills)
  'watercolor-smooth': { amount: 1, warpMm: 0.55, edgeMm: 0.25, edgeDark: 1.1, gradient: 0.26, fade: 1, lift: 0.08, granulation: 0.04, dryBrush: 0.45 },
  'watercolor-rough': { amount: 1, warpMm: 0.4, edgeMm: 0.25, edgeDark: 0.8, gradient: 0.22, fade: 1, lift: 0.08, granulation: 0.2, dryBrush: 1.6 },
};
export function getInkBleed(id: PaperTypeId): InkBleed | undefined {
  return PAPER_INK_BLEED[id];
}

export function getPaperImperf(id: PaperTypeId): PaperImperf {
  return PAPER_IMPERFECTIONS[id] ?? PAPER_IMPERFECTIONS.cardstock;
}
