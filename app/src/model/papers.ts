import type { PaperType, PaperTypeId } from './types';

/**
 * Paper type registry. Values are physical-ish and drive both the cut builder
 * (core band widths, fibre length) and the shaders (gloss, fibres, print model).
 * Tuned against the photos in references/08-paper-types, 09-print-halftone, 03-torn-edges.
 * OWNER: renderer agent.
 */
export const PAPER_TYPES: PaperType[] = [
  {
    id: 'cardstock', name: 'Cardstock', description: 'Thick smooth card (250 gsm). Clean edges with a visible white core.',
    baseColor: '#f6f3ea', coreColor: '#fbfaf5', backColor: '#f3f0e7', dyedThrough: false,
    thicknessMm: 0.3, gloss: 0.06, roughness: 0.3, fiberScaleMm: 0.35, fiberStrength: 0.25,
    translucency: 0, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.25,
    tearFiberMm: 0.6, tearCoreMm: 1.4, cockle: 0.15, stiffness: 0.9,
  },
  {
    id: 'construction', name: 'Construction paper', description: 'Coarse, fibrous, dyed-through school paper. Colours fade.',
    baseColor: '#c8302c', coreColor: '#c8302c', backColor: '#c8302c', dyedThrough: true,
    thicknessMm: 0.22, gloss: 0, roughness: 0.75, fiberScaleMm: 0.5, fiberStrength: 0.7,
    translucency: 0, showThrough: 0, defaultPrint: 'none', inkAbsorption: 0.8,
    tearFiberMm: 1.4, tearCoreMm: 1.0, cockle: 0.55, stiffness: 0.45,
  },
  {
    id: 'printer', name: 'Printer paper', description: 'Plain 80 gsm office paper with an inkjet print.',
    baseColor: '#f8f8f5', coreColor: '#ffffff', backColor: '#f5f5f1', dyedThrough: false,
    thicknessMm: 0.1, gloss: 0.03, roughness: 0.3, fiberScaleMm: 0.3, fiberStrength: 0.3,
    translucency: 0.12, showThrough: 0.05, defaultPrint: 'inkjet', inkAbsorption: 0.45,
    tearFiberMm: 0.9, tearCoreMm: 1.2, cockle: 0.85, stiffness: 0.3,
  },
  {
    id: 'glossy-photo', name: 'Glossy photo paper', description: 'Resin-coated photo paper: mirror gloss, white base shows at edges, curls.',
    baseColor: '#ffffff', coreColor: '#fdfdfd', backColor: '#eeeeea', dyedThrough: false,
    thicknessMm: 0.25, gloss: 0.95, roughness: 0.05, fiberScaleMm: 0.2, fiberStrength: 0.02,
    translucency: 0, showThrough: 0, defaultPrint: 'photo', inkAbsorption: 0,
    tearFiberMm: 0.25, tearCoreMm: 0.8, cockle: 0.05, stiffness: 0.75,
  },
  {
    id: 'matte-photo', name: 'Matte photo paper', description: 'Heavy matte inkjet photo paper: soft sheen, rich colours.',
    baseColor: '#fbfbf8', coreColor: '#ffffff', backColor: '#f3f3ef', dyedThrough: false,
    thicknessMm: 0.23, gloss: 0.18, roughness: 0.45, fiberScaleMm: 0.25, fiberStrength: 0.1,
    translucency: 0, showThrough: 0, defaultPrint: 'photo', inkAbsorption: 0.1,
    tearFiberMm: 0.5, tearCoreMm: 1.0, cockle: 0.1, stiffness: 0.7,
  },
  {
    id: 'magazine', name: 'Magazine page', description: 'Thin coated glossy stock with CMYK halftone and show-through.',
    baseColor: '#f4f2ee', coreColor: '#f2f0eb', backColor: '#e9e6e0', dyedThrough: false,
    thicknessMm: 0.07, gloss: 0.5, roughness: 0.18, fiberScaleMm: 0.2, fiberStrength: 0.05,
    translucency: 0.06, showThrough: 0.1, defaultPrint: 'halftone', inkAbsorption: 0.1,
    tearFiberMm: 0.4, tearCoreMm: 0.9, cockle: 0.9, stiffness: 0.2,
  },
  {
    id: 'newspaper', name: 'Newspaper', description: 'Grey-cream newsprint, coarse halftone, ink gain, text bleeding through.',
    baseColor: '#e2dccd', coreColor: '#e9e4d7', backColor: '#dcd6c6', dyedThrough: false,
    thicknessMm: 0.07, gloss: 0, roughness: 0.45, fiberScaleMm: 0.35, fiberStrength: 0.45,
    translucency: 0.08, showThrough: 0.22, defaultPrint: 'newsprint', inkAbsorption: 0.75,
    tearFiberMm: 1.1, tearCoreMm: 0.8, cockle: 1, stiffness: 0.12,
  },
  {
    id: 'kraft', name: 'Kraft paper', description: 'Brown bag paper with long visible fibres. Prints come out dark and warm.',
    baseColor: '#b48958', coreColor: '#c49a6a', backColor: '#ab8150', dyedThrough: true,
    thicknessMm: 0.15, gloss: 0.02, roughness: 0.55, fiberScaleMm: 0.8, fiberStrength: 0.6,
    translucency: 0.03, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.6,
    tearFiberMm: 1.8, tearCoreMm: 1.2, cockle: 0.4, stiffness: 0.5,
  },
  {
    id: 'cardboard', name: 'Cardboard', description: 'Corrugated/chip board. Thick edge; tears into layers.',
    baseColor: '#a87d4e', coreColor: '#9a7046', backColor: '#a07548', dyedThrough: true,
    thicknessMm: 1.8, gloss: 0, roughness: 0.6, fiberScaleMm: 1.0, fiberStrength: 0.5,
    translucency: 0, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.7,
    tearFiberMm: 1.0, tearCoreMm: 2.5, cockle: 0.05, stiffness: 1,
  },
  {
    id: 'tissue', name: 'Tissue paper', description: 'Very thin translucent paper with crinkles.',
    baseColor: '#e84a5f', coreColor: '#e84a5f', backColor: '#e84a5f', dyedThrough: true,
    thicknessMm: 0.03, gloss: 0.03, roughness: 0.3, fiberScaleMm: 0.3, fiberStrength: 0.35,
    translucency: 0.6, showThrough: 0, defaultPrint: 'none', inkAbsorption: 0.5,
    tearFiberMm: 1.5, tearCoreMm: 0.4, cockle: 1, stiffness: 0.02,
  },
  {
    id: 'watercolor', name: 'Watercolour paper', description: 'Heavy cotton paper with a strong tooth and soft deckle.',
    baseColor: '#f8f4ea', coreColor: '#faf7ef', backColor: '#f6f1e6', dyedThrough: true,
    thicknessMm: 0.45, gloss: 0, roughness: 0.9, fiberScaleMm: 1.2, fiberStrength: 0.6,
    translucency: 0, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.5,
    tearFiberMm: 2.2, tearCoreMm: 1.8, cockle: 0.2, stiffness: 0.85,
  },
  {
    id: 'foil', name: 'Metallic foil paper', description: 'Mirror-like metallic foil laminated on paper; white paper core at edges.',
    baseColor: '#d9b45a', coreColor: '#f4f1ea', backColor: '#f1efe8', dyedThrough: false,
    thicknessMm: 0.12, gloss: 1, roughness: 0.12, fiberScaleMm: 0.2, fiberStrength: 0,
    translucency: 0, showThrough: 0, defaultPrint: 'none', inkAbsorption: 0,
    tearFiberMm: 0.5, tearCoreMm: 0.6, cockle: 0.3, stiffness: 0.5, metallic: 1,
  },
  {
    id: 'glitter', name: 'Glitter card', description: 'Card coated with glitter flakes that sparkle with the light.',
    baseColor: '#b8202a', coreColor: '#f6f2ea', backColor: '#f3efe6', dyedThrough: false,
    thicknessMm: 0.35, gloss: 0.6, roughness: 0.5, fiberScaleMm: 0.25, fiberStrength: 0,
    translucency: 0, showThrough: 0, defaultPrint: 'none', inkAbsorption: 0,
    tearFiberMm: 0.4, tearCoreMm: 1.0, cockle: 0.05, stiffness: 0.9, metallic: 0.6, sparkle: 1,
  },
  {
    id: 'vellum', name: 'Vellum', description: 'Frosted translucent paper.',
    baseColor: '#eef0ee', coreColor: '#f4f5f4', backColor: '#eef0ee', dyedThrough: true,
    thicknessMm: 0.1, gloss: 0.2, roughness: 0.35, fiberScaleMm: 0.2, fiberStrength: 0.02,
    translucency: 0.55, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.2,
    tearFiberMm: 0.2, tearCoreMm: 0.3, cockle: 0.6, stiffness: 0.4,
  },
  {
    // baseColor is the bare (unprinted) coated stock: the design/colour comes from what is printed on it
    id: 'wrapping', name: 'Wrapping paper', description: 'Thin shiny gift wrap, printed in bold colours, with a white back.',
    baseColor: '#f7f6f1', coreColor: '#f3f1ea', backColor: '#f2f0e9', dyedThrough: false,
    thicknessMm: 0.06, gloss: 0.45, roughness: 0.2, fiberScaleMm: 0.2, fiberStrength: 0.05,
    translucency: 0.05, showThrough: 0.02, defaultPrint: 'halftone', inkAbsorption: 0.1,
    tearFiberMm: 0.6, tearCoreMm: 0.8, cockle: 0.9, stiffness: 0.15,
  },
  {
    id: 'parchment', name: 'Parchment', description: 'Aged mottled parchment-style paper.',
    baseColor: '#ecd9b0', coreColor: '#f1e2c2', backColor: '#e8d4a8', dyedThrough: true,
    thicknessMm: 0.15, gloss: 0.04, roughness: 0.4, fiberScaleMm: 0.6, fiberStrength: 0.5,
    translucency: 0.15, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.5,
    tearFiberMm: 1.2, tearCoreMm: 1.0, cockle: 0.4, stiffness: 0.5,
  },
];

export function getPaperType(id: PaperTypeId): PaperType {
  return PAPER_TYPES.find((p) => p.id === id) ?? PAPER_TYPES[0];
}

/**
 * Render-only surface character of each paper (micro-structure the shaders draw).
 * bump: height amplitudes as multiples of fiberScaleMm for [tooth, fibres, flecks, cold-press cells].
 * albedo: [formation cloudiness, fibre contrast, fleck strength, large mottle].
 * fibreTint / fleckTint: linear colour multipliers of visible fibres / flecks (>1 = lighter).
 */
export interface PaperSurface {
  bump: [number, number, number, number];
  albedo: [number, number, number, number];
  fibreTint: [number, number, number];
  fleckTint: [number, number, number];
  /** Small facet crinkle (foil, tissue) 0..1. */
  crinkle: number;
  /** Printed back side: 0 blank, 1 text columns (newspaper), 2 magazine page. */
  backPrint: 0 | 1 | 2;
}

const SURF = (s: Partial<PaperSurface>): PaperSurface => ({
  bump: [0.1, 0.05, 0, 0],
  albedo: [0.04, 0.05, 0, 0],
  fibreTint: [0.94, 0.93, 0.9],
  fleckTint: [0.6, 0.58, 0.55],
  crinkle: 0,
  backPrint: 0,
  ...s,
});

export const PAPER_SURFACES: Record<PaperTypeId, PaperSurface> = {
  cardstock: SURF({ bump: [0.07, 0.012, 0, 0], albedo: [0.035, 0.06, 0, 0], fibreTint: [0.95, 0.94, 0.91] }),
  construction: SURF({ bump: [0.1, 0.025, 0.01, 0], albedo: [0.09, 0.5, 0.7, 0.03], fibreTint: [1.35, 1.3, 1.25], fleckTint: [0.45, 0.42, 0.4] }),
  printer: SURF({ bump: [0.05, 0.01, 0, 0], albedo: [0.03, 0.04, 0, 0] }),
  'glossy-photo': SURF({ bump: [0.008, 0, 0, 0], albedo: [0, 0, 0, 0] }),
  'matte-photo': SURF({ bump: [0.04, 0.003, 0, 0], albedo: [0.01, 0.01, 0, 0] }),
  magazine: SURF({ bump: [0.015, 0, 0, 0], albedo: [0.015, 0, 0, 0], backPrint: 2 }),
  newspaper: SURF({ bump: [0.07, 0.015, 0.005, 0], albedo: [0.08, 0.3, 0.6, 0.02], fibreTint: [0.86, 0.84, 0.8], fleckTint: [0.5, 0.48, 0.46], backPrint: 1 }),
  kraft: SURF({ bump: [0.07, 0.02, 0.01, 0], albedo: [0.1, 0.55, 0.7, 0.04], fibreTint: [0.66, 0.58, 0.48], fleckTint: [0.5, 0.42, 0.32] }),
  cardboard: SURF({ bump: [0.08, 0.02, 0.01, 0], albedo: [0.12, 0.45, 0.7, 0.05], fibreTint: [0.72, 0.62, 0.5], fleckTint: [0.5, 0.42, 0.32] }),
  tissue: SURF({ bump: [0.04, 0.015, 0, 0], albedo: [0.1, 0.25, 0, 0], fibreTint: [1.18, 1.12, 1.12], crinkle: 0.7 }),
  watercolor: SURF({ bump: [0.04, 0.005, 0, 0.085], albedo: [0.04, 0.06, 0.05, 0], fibreTint: [0.96, 0.95, 0.93] }),
  foil: SURF({ bump: [0.004, 0, 0, 0], albedo: [0, 0, 0, 0], crinkle: 0.4 }),
  glitter: SURF({ bump: [0, 0, 0, 0], albedo: [0, 0, 0, 0] }),
  vellum: SURF({ bump: [0.02, 0, 0, 0], albedo: [0.05, 0, 0, 0] }),
  wrapping: SURF({ bump: [0.02, 0, 0, 0], albedo: [0.01, 0, 0, 0], crinkle: 0.1 }),
  parchment: SURF({ bump: [0.05, 0.012, 0.005, 0], albedo: [0.12, 0.2, 0.5, 0.1], fibreTint: [0.9, 0.85, 0.75], fleckTint: [0.6, 0.5, 0.38] }),
};

export function getPaperSurface(id: PaperTypeId): PaperSurface {
  return PAPER_SURFACES[id] ?? PAPER_SURFACES.cardstock;
}
