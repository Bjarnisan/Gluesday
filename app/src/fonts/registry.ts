/**
 * Cut-out lettering fonts. OWNER: fonts agent.
 * Each font is a recipe that turns text into paper pieces (one per glyph or per strip/dot, plus
 * optional backings). Ids are referenced by model/styles.ts and saved projects: keep them stable.
 *
 * `look` holds the font's look defaults (cut tool etc.). They are applied on top of the project
 * style but ONLY for fields the layer itself doesn't override (layer.look), so the user can always
 * change the tool/paper of any lettering, and switching project style still re-skins the rest.
 */
import type { CutToolId, LookOverrides, PaperTypeId } from '../model/types';
import { PAPER } from '../model/paperColours';

export type FontFamilyKind = 'clipped' | 'built' | 'printed';

export interface CutoutFont {
  id: string;
  name: string;
  description: string;
  /** How the letters are made: clipped from print / built from paper parts / printed and cut. */
  kind: FontFamilyKind;
  /** Short sample for pickers. */
  sample: string;
  /** Defaults applied when the font is picked (the user can still override). */
  defaults?: {
    backing?: 'none' | 'chip' | 'outline';
    cutTool?: CutToolId;
    paper?: PaperTypeId;
    jitter?: number;
  };
  /** Look defaults (applied under layer overrides, over the project style). */
  look?: LookOverrides;
  /** Pleasant colours for the font preview / new layers. */
  palette: string[];
  /** Typical pieces per letter (for UI hints about build cost). */
  piecesPerLetter: number;
}

export const FONTS: CutoutFont[] = [
  {
    id: 'ransom',
    name: 'Ransom Note',
    description: 'Every letter snipped from a different magazine or newspaper page: mixed typefaces, sizes and paper, crooked chips.',
    kind: 'clipped',
    sample: 'Ransom',
    defaults: { backing: 'chip', cutTool: 'scissors', paper: 'magazine', jitter: 0.5 },
    look: { cut: { tool: 'scissors', marginMm: 0, fillHoles: false }, paper: { printMode: 'auto' } },
    palette: [PAPER.black, PAPER.red, '#f7f5ef', '#1d4f9a', '#f4d03f'],
    piecesPerLetter: 1,
  },
  {
    id: 'snip-block',
    name: 'Snip Block',
    description: 'Chunky block capitals cut from coloured paper with a few straight scissor snips; curves become flat facets.',
    kind: 'built',
    sample: 'Snip',
    defaults: { backing: 'none', cutTool: 'scissors', paper: 'construction', jitter: 0.3 },
    look: { cut: { tool: 'scissors', marginMm: 0, fillHoles: false }, paper: { printMode: 'none' } },
    palette: [PAPER.brightRed, PAPER.brightGreen, '#f4d35e', PAPER.brightBlue],
    piecesPerLetter: 1,
  },
  {
    id: 'torn-strip',
    name: 'Torn Strips',
    description: 'Every stroke a hand-torn strip of printed paper (curves torn as curved pieces), overlapping at the joints, with a white torn rim. Letters over ~27 mm use the full torn-edge simulation.',
    kind: 'built',
    sample: 'Torn',
    // print mode is chosen per paper (printed on white paper, plain on dyed paper): fonts/paperFonts.ts tornLook
    defaults: { backing: 'none', cutTool: 'torn', paper: 'matte-photo', jitter: 0.25 },
    look: { cut: { tool: 'torn', marginMm: 0, fillHoles: false } },
    palette: ['#7a1c22', '#2f4f3a', '#c9a227', '#3d5a80'],
    piecesPerLetter: 4,
  },
  {
    id: 'kinder-wobble',
    name: 'Kinder Wobble',
    description: 'Fat wobbly letters a child cut from construction paper: uneven strokes, odd sizes, all over the place.',
    kind: 'built',
    sample: 'Wobble',
    defaults: { backing: 'none', cutTool: 'scissors', paper: 'construction', jitter: 0.6 },
    look: { cut: { tool: 'scissors', marginMm: 0, fillHoles: false }, paper: { type: 'construction', printMode: 'none' } },
    palette: [PAPER.brightRed, PAPER.marigold, '#219ebc', PAPER.lime, PAPER.pink],
    piecesPerLetter: 1,
  },
  {
    id: 'stencil-cut',
    name: 'Stencil Cut',
    description: 'Block stencil letters hand-knifed out of plain card: straight knife facets, slightly uneven counters and bridges that keep the counters in place.',
    kind: 'built',
    sample: 'Stencil',
    defaults: { backing: 'none', cutTool: 'knife', paper: 'cardstock', jitter: 0.15 },
    look: { cut: { tool: 'knife', marginMm: 0, fillHoles: false }, paper: { printMode: 'none' } },
    palette: ['#1f3a2b', PAPER.red, '#e8b23a', '#2b2b2b'],
    piecesPerLetter: 1,
  },
  {
    id: 'folded-ribbon',
    name: 'Folded Ribbon',
    description: 'One origami-paper strip per stroke, folded flat at every corner so the coloured front and white back alternate, with soft creases.',
    kind: 'built',
    sample: 'Ribbon',
    defaults: { backing: 'none', cutTool: 'knife', paper: 'printer', jitter: 0.15 },
    look: { cut: { tool: 'knife', marginMm: 0, fillHoles: false }, paper: { printMode: 'none' } },
    palette: [PAPER.red, '#1d6f42', '#264653', '#e76f51'],
    piecesPerLetter: 4,
  },
  {
    id: 'headline',
    name: 'Headline',
    description: 'Bold condensed newspaper headline letters, cut out with scissors leaving a thin rim of newsprint.',
    kind: 'printed',
    sample: 'NEWS',
    defaults: { backing: 'none', cutTool: 'scissors', paper: 'newspaper', jitter: 0.2 },
    look: { cut: { tool: 'scissors', fillHoles: 'auto' }, paper: { type: 'newspaper', printMode: 'auto' } },
    palette: [PAPER.black, PAPER.black, PAPER.red],
    piecesPerLetter: 1,
  },
  {
    id: 'pinked-block',
    name: 'Pinked Block',
    description: 'Extra fat block letters trimmed with pinking shears: zig-zag teeth all round, restarting with every bite of the blades.',
    kind: 'built',
    sample: 'Pinked',
    // the zig-zag is part of the letter shape (a pinking cut tool would swallow letter counters);
    // a knife follows the teeth cleanly
    defaults: { backing: 'none', cutTool: 'knife', paper: 'cardstock', jitter: 0.2 },
    look: { cut: { tool: 'knife', marginMm: 0, fillHoles: false }, paper: { printMode: 'none' } },
    palette: ['#2a9d8f', '#e76f51', '#f4a261', '#264653'],
    piecesPerLetter: 1,
  },
  {
    id: 'puffy-layered',
    name: 'Puffy Layered',
    description: 'Rounded bubble letters raised on foam pads over a welded, contrasting cut-out outline layer.',
    kind: 'printed',
    sample: 'Puffy',
    // tool + paper given so picking this font replaces the previous font's overrides (e.g. torn)
    defaults: { backing: 'outline', cutTool: 'scissors', paper: 'cardstock', jitter: 0.25 },
    look: { cut: { marginMm: 0, fillHoles: false }, paper: { printMode: 'none' } },
    palette: [PAPER.red, PAPER.brightGreen, '#e8b23a', PAPER.brightBlue],
    piecesPerLetter: 1.2,
  },
  {
    id: 'punch-dots',
    name: 'Hole-Punch Dots',
    description: 'Letters laid out dot by dot with confetti from a paper hole punch on a pencilled 5 x 5 grid (dot size grows with the letter size).',
    kind: 'built',
    sample: 'Dots',
    defaults: { backing: 'none', cutTool: 'knife', paper: 'cardstock', jitter: 0.1 },
    // (knife or scissors = a paper punch: punch.ts)
    look: { cut: { tool: 'knife', marginMm: 0, fillHoles: false }, paper: { printMode: 'none' } },
    palette: [PAPER.brightRed, PAPER.brightGreen, '#f4d35e', '#ffffff'],
    // far-apart dots share pieces from ~4.7 mm caps (~2-4 per letter); one piece per dot below
    // (~12), and for torn / burned dots below ~17 mm caps (punch.ts punchGroupMinMm)
    piecesPerLetter: 3,
  },
  {
    id: 'origami-facet',
    name: 'Origami Facets',
    description: 'Strips folded lengthwise into ridges: every stroke has a light and a dark plane, like folded origami letters.',
    kind: 'built',
    sample: 'Fold',
    defaults: { backing: 'none', cutTool: 'knife', paper: 'printer', jitter: 0.1 },
    look: { cut: { tool: 'knife', marginMm: 0, fillHoles: false }, paper: { printMode: 'none' } },
    palette: [PAPER.red, '#1d6f42', '#e8b23a', '#3a5a9b'],
    piecesPerLetter: 1,
  },
  {
    id: 'burnt-serif',
    name: 'Burnt Serif',
    description: 'Heavy old-style serif printed on parchment tiles with burned edges (backing "None": each letter cut out with a margin and burned).',
    kind: 'printed',
    sample: 'Hello',
    defaults: { backing: 'chip', cutTool: 'burned', paper: 'parchment', jitter: 0.2 },
    look: { cut: { tool: 'burned', fillHoles: true }, paper: { type: 'parchment', printMode: 'auto' } },
    palette: ['#6e1414', '#1e3a28', '#33241a'],
    piecesPerLetter: 1,
  },
];

export function getFont(id: string): CutoutFont {
  return FONTS.find((f) => f.id === id) ?? FONTS[0];
}
