import type { PaperType, PaperTypeId } from './types';

/**
 * Paper type registry. Values are physical-ish and drive both the cut builder
 * (core band widths, fibre length) and the shaders (gloss, fibres, print model).
 * Tuned against the photos in references/08-paper-types and references/09-print-halftone.
 */
export const PAPER_TYPES: PaperType[] = [
  {
    id: 'cardstock', name: 'Cardstock', description: 'Thick smooth card (250 gsm). Clean edges with a visible white core.',
    baseColor: '#f7f4ec', coreColor: '#fbfaf5', backColor: '#f4f1e8', dyedThrough: false,
    thicknessMm: 0.3, gloss: 0.08, roughness: 0.25, fiberScaleMm: 0.35, fiberStrength: 0.25,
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
    baseColor: '#f9f9f6', coreColor: '#ffffff', backColor: '#f6f6f2', dyedThrough: false,
    thicknessMm: 0.1, gloss: 0.03, roughness: 0.3, fiberScaleMm: 0.3, fiberStrength: 0.3,
    translucency: 0.15, showThrough: 0.05, defaultPrint: 'inkjet', inkAbsorption: 0.45,
    tearFiberMm: 0.9, tearCoreMm: 1.2, cockle: 0.85, stiffness: 0.3,
  },
  {
    id: 'glossy-photo', name: 'Glossy photo paper', description: 'Resin-coated photo paper: mirror gloss, white base shows at edges, curls.',
    baseColor: '#ffffff', coreColor: '#fdfdfd', backColor: '#f1f1ee', dyedThrough: false,
    thicknessMm: 0.25, gloss: 0.95, roughness: 0.05, fiberScaleMm: 0.2, fiberStrength: 0.02,
    translucency: 0, showThrough: 0, defaultPrint: 'photo', inkAbsorption: 0,
    tearFiberMm: 0.25, tearCoreMm: 0.8, cockle: 0.05, stiffness: 0.75,
  },
  {
    id: 'matte-photo', name: 'Matte photo paper', description: 'Heavy matte inkjet photo paper: soft sheen, rich colours.',
    baseColor: '#fbfbf8', coreColor: '#ffffff', backColor: '#f3f3ef', dyedThrough: false,
    thicknessMm: 0.23, gloss: 0.15, roughness: 0.15, fiberScaleMm: 0.25, fiberStrength: 0.1,
    translucency: 0, showThrough: 0, defaultPrint: 'photo', inkAbsorption: 0.1,
    tearFiberMm: 0.5, tearCoreMm: 1.0, cockle: 0.1, stiffness: 0.7,
  },
  {
    id: 'magazine', name: 'Magazine page', description: 'Thin coated glossy stock with CMYK halftone and show-through.',
    baseColor: '#f4f2ee', coreColor: '#f0eee9', backColor: '#e9e6e0', dyedThrough: false,
    thicknessMm: 0.07, gloss: 0.55, roughness: 0.08, fiberScaleMm: 0.2, fiberStrength: 0.05,
    translucency: 0.2, showThrough: 0.12, defaultPrint: 'halftone', inkAbsorption: 0.1,
    tearFiberMm: 0.4, tearCoreMm: 0.7, cockle: 0.9, stiffness: 0.2,
  },
  {
    id: 'newspaper', name: 'Newspaper', description: 'Grey-cream newsprint, coarse halftone, ink gain, text bleeding through.',
    baseColor: '#e3ddcf', coreColor: '#e8e3d6', backColor: '#ddd7c8', dyedThrough: false,
    thicknessMm: 0.07, gloss: 0, roughness: 0.45, fiberScaleMm: 0.35, fiberStrength: 0.45,
    translucency: 0.3, showThrough: 0.28, defaultPrint: 'newsprint', inkAbsorption: 0.75,
    tearFiberMm: 1.1, tearCoreMm: 0.9, cockle: 1, stiffness: 0.12,
  },
  {
    id: 'kraft', name: 'Kraft paper', description: 'Brown bag paper with long visible fibres. Prints come out dark and warm.',
    baseColor: '#b58a5a', coreColor: '#c49a6a', backColor: '#ad8253', dyedThrough: true,
    thicknessMm: 0.15, gloss: 0.02, roughness: 0.55, fiberScaleMm: 0.8, fiberStrength: 0.6,
    translucency: 0.05, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.6,
    tearFiberMm: 1.8, tearCoreMm: 1.2, cockle: 0.4, stiffness: 0.5,
  },
  {
    id: 'cardboard', name: 'Cardboard', description: 'Corrugated/chip board. Thick edge; tears into layers.',
    baseColor: '#a87d4e', coreColor: '#9c7246', backColor: '#a07548', dyedThrough: true,
    thicknessMm: 1.8, gloss: 0, roughness: 0.6, fiberScaleMm: 1.0, fiberStrength: 0.5,
    translucency: 0, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.7,
    tearFiberMm: 1.0, tearCoreMm: 2.5, cockle: 0.05, stiffness: 1,
  },
  {
    id: 'tissue', name: 'Tissue paper', description: 'Very thin translucent paper with crinkles.',
    baseColor: '#e84a5f', coreColor: '#e84a5f', backColor: '#e84a5f', dyedThrough: true,
    thicknessMm: 0.03, gloss: 0.02, roughness: 0.2, fiberScaleMm: 0.3, fiberStrength: 0.3,
    translucency: 0.65, showThrough: 0, defaultPrint: 'none', inkAbsorption: 0.5,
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
    thicknessMm: 0.12, gloss: 1, roughness: 0.1, fiberScaleMm: 0.2, fiberStrength: 0,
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
    thicknessMm: 0.1, gloss: 0.2, roughness: 0.05, fiberScaleMm: 0.2, fiberStrength: 0.02,
    translucency: 0.7, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.2,
    tearFiberMm: 0.2, tearCoreMm: 0.3, cockle: 0.6, stiffness: 0.4,
  },
  {
    id: 'wrapping', name: 'Wrapping paper', description: 'Thin shiny gift wrap with a white back.',
    baseColor: '#1f6b3a', coreColor: '#f3f1ea', backColor: '#f2f0e9', dyedThrough: false,
    thicknessMm: 0.06, gloss: 0.45, roughness: 0.1, fiberScaleMm: 0.2, fiberStrength: 0.05,
    translucency: 0.1, showThrough: 0.02, defaultPrint: 'halftone', inkAbsorption: 0.1,
    tearFiberMm: 0.6, tearCoreMm: 0.8, cockle: 0.9, stiffness: 0.15,
  },
  {
    id: 'parchment', name: 'Parchment', description: 'Aged mottled parchment-style paper.',
    baseColor: '#ecd9b0', coreColor: '#f1e2c2', backColor: '#e8d4a8', dyedThrough: true,
    thicknessMm: 0.15, gloss: 0.02, roughness: 0.4, fiberScaleMm: 0.6, fiberStrength: 0.5,
    translucency: 0.15, showThrough: 0, defaultPrint: 'inkjet', inkAbsorption: 0.5,
    tearFiberMm: 1.2, tearCoreMm: 1.0, cockle: 0.4, stiffness: 0.5,
  },
];

export function getPaperType(id: PaperTypeId): PaperType {
  return PAPER_TYPES.find((p) => p.id === id) ?? PAPER_TYPES[0];
}
