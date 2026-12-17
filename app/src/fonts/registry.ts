/**
 * Cut-out lettering fonts. OWNER: fonts agent.
 * Each font is a recipe that turns text into paper pieces (one per glyph, plus optional backings).
 * PLACEHOLDER list — ids are referenced by model/styles.ts and must stay stable.
 */
import type { CutToolId, PaperTypeId } from '../model/types';

export interface CutoutFont {
  id: string;
  name: string;
  description: string;
  /** Defaults applied when the font is picked (the user can still override). */
  defaults?: {
    backing?: 'none' | 'chip' | 'outline';
    cutTool?: CutToolId;
    paper?: PaperTypeId;
    jitter?: number;
  };
}

export const FONTS: CutoutFont[] = [
  { id: 'ransom', name: 'Ransom Note', description: 'Every letter clipped from a different magazine or newspaper.' },
  { id: 'snip-block', name: 'Snip Block', description: 'Chunky letters made from a few straight scissor cuts.' },
  { id: 'torn-strip', name: 'Torn Strips', description: 'Letters built from hand-torn paper strips.' },
  { id: 'kinder-wobble', name: 'Kinder Wobble', description: 'Thick wobbly kid-cut construction paper letters.' },
  { id: 'stencil-cut', name: 'Stencil Cut', description: 'Knife-cut stencil letters with bridges.' },
  { id: 'folded-ribbon', name: 'Folded Ribbon', description: 'A paper strip folded into each letter, two-tone at the folds.' },
  { id: 'headline', name: 'Headline', description: 'Bold condensed newspaper headline letters cut out tight.' },
  { id: 'pinked-block', name: 'Pinked Block', description: 'Block letters cut with pinking shears.' },
  { id: 'puffy-layered', name: 'Puffy Layered', description: 'Rounded bubble letters on a contrasting cut-out outline layer.' },
  { id: 'punch-dots', name: 'Hole-Punch Dots', description: 'Letters made of punched paper confetti dots.' },
  { id: 'origami-facet', name: 'Origami Facets', description: 'Faceted folded-paper letters with light and dark planes.' },
  { id: 'burnt-serif', name: 'Burnt Serif', description: 'Old-style serif letters with burned edges on parchment.' },
];

export function getFont(id: string): CutoutFont {
  return FONTS.find((f) => f.id === id) ?? FONTS[0];
}
