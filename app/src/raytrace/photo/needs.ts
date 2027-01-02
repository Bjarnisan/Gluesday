/**
 * What of the photo shader a card needs. The driver takes many seconds to build all of it the first time, and most cards have no foil,
 * no glitter and no crayon on them: what they have not is left out of the shader's text.
 *
 * In the text such a part stands between marks: slash-star ?foil star-slash ... slash-star ! star-slash. A mark names one need.
 */
import { grips } from '../../build/marks/bite';
import { handsShow } from '../../marks/amount';
import { groupIndex } from '../../model/groups';
import { resolveLook } from '../../model/look';
import type { Project } from '../../model/types';
import { CLEAR, type ClearId } from '../matter/table';
import type { RtMaterial } from '../scene';

export const NEEDS = [
  'clear', // glue and tape with a body
  'crepe', // masking and washi tape
  'marks', // felt tip, crayon, pencil, paint on the paper
  'grip', // writing that catches on the bumps of its sheet, the groove of its pen, and colour that rubbed off on the bumps
  'chips', // glitter: card, poured, in glue
  'foil',
  'mirror', // foil that mirrors the room (cards with the mark mirroredAs)
  'lone', // foil that leaves the light between other things alone (cards with the mark mirroredAs 3)
  'lain', // foil whose creases go with the piece (cards with the mark foiledAs 2)
  'coat', // glossy papers
  'dots', // printed as dots
  'wool', // cotton wool
  'pile', // felt
  'solid', // see-through bodies no matter is known for: threads of hot glue
  'leaf', // a card that does not lie flat: its pages have axes of their own
] as const;
export type Need = (typeof NEEDS)[number];

/** The shader's text with only the parts asked for, and without the marks. */
export function only(wgsl: string, needs: ReadonlySet<Need>): string {
  // (the innermost first: a part may hold others)
  const part = /\/\*\?(\w+)\*\/((?:(?!\/\*\?)[\s\S])*?)\/\*!\*\//g;
  for (let was = ''; was !== wgsl; ) wgsl = (was = wgsl).replace(part, (_, need: Need, text: string) => (needs.has(need) ? text : ''));
  return wgsl;
}

/** What these materials need, to the letter. */
export function needsOf(materials: readonly RtMaterial[]): Set<Need> {
  const out = new Set<Need>();
  for (const m of materials) {
    const clear = m.matter && m.matter in CLEAR ? CLEAR[m.matter as ClearId] : null;
    if (clear) {
      out.add('clear');
      if (clear.crepe > 0) out.add('crepe');
      if (clear.kind === 'dye' || clear.kind === 'wax') out.add('marks');
      if (clear.kind === 'wool') out.add('wool');
      if (clear.kind === 'chips' || clear.kind === 'gel') out.add('chips');
      if (m.grip || m.dent) out.add('grip');
    } else if (m.body || m.gel || (m.opacity ?? 1) < 1) out.add('solid');
    if (m.paper && m.flakeMm) out.add('chips');
    else if (m.paper && (m.metal ?? 0) > 0) out.add('foil');
    if (m.mirrors) out.add('mirror');
    if (m.mirrors === 3) out.add('lone');
    if (m.paper?.lain) out.add('lain');
    if (m.coat) out.add('coat');
    if (m.print?.kind === 'screen') out.add('dots');
    if (m.matter === 'felted') out.add('pile');
    if (m.leaf) out.add('leaf');
  }
  return out;
}

/** What a shader built for `has` could not show of these materials. Not empty = it must not draw them (tracer.ts setScene). */
export const missing = (has: ReadonlySet<Need>, materials: readonly RtMaterial[]): Need[] => [...needsOf(materials)].filter((n) => !has.has(n));

/** By paper, print, glue layer and tape, as the project file calls them. */
const WORDS: Partial<Record<string, Need[]>> = {
  foil: ['foil'], glitter: ['chips'], 'glossy-photo': ['coat'], 'matte-photo': ['coat'], magazine: ['coat', 'dots'], newspaper: ['dots'], wrapping: ['coat', 'dots'], vellum: ['coat'],
  felt: ['pile'],
  halftone: ['dots'], newsprint: ['dots'], riso: ['dots'],
  pva: ['clear'], 'hot-glue': ['clear'], 'glitter-glue': ['clear', 'chips'],
  masking: ['clear', 'crepe'], washi: ['clear', 'crepe'],
};

/**
 * A guess from the card's own words, before anything is cut or glued, so that the driver can start at once. What the finished sheets
 * turn out to need besides is added then (RayRenderer.ts). `stands`: it is a folded card, photographed as one.
 */
export function needsOfCard(p: Project, stands = false): Set<Need> {
  const out = new Set<Need>(), add = (...x: (Need[] | undefined)[]): void => x.forEach((l) => l?.forEach((n) => out.add(n)));
  add(WORDS[p.background.paper.type]);
  if (stands) out.add('leaf');
  const groups = groupIndex(p);
  let foil = false;
  for (const l of p.layers) {
    if (!groups.visible(l)) continue;
    if (l.kind === 'tape') add(l.tape === 'duct' || l.tape === 'electrical' ? [] : ['clear'], WORDS[l.tape]);
    else if (l.kind === 'glue') add(WORDS[l.glue]);
    else if (l.kind === 'glitter') add(['clear', 'chips']);
    else if (l.kind === 'craft') add(l.craft === 'cotton' && (l.cottonV !== 2 || l.burn) ? ['clear', 'wool'] : []);
    else {
      const { paper, glue } = resolveLook(p, l);
      foil ||= paper.type === 'foil';
      // (what a piece is stuck down with shows as a smear, which any photo knows; but hot glue draws threads)
      add(WORDS[paper.type], WORDS[paper.printMode], glue.type === 'hot-glue' ? ['clear', 'solid'] : []);
      // (a sticker is printed on glossy photo paper, build/stickerSource.ts; a clear one is a film without its coat)
      if ('sticker' in l && l.sticker && l.sticker.backing !== 'clear') add(['coat']);
      if (l.kind === 'text' && l.written) add(['clear', 'marks'], (l.written.bite && grips(l.written.tool)) || l.written.strokes?.some((s) => s.dent || s.bite) ? ['grip'] : []);
    }
  }
  // (what hands left on it: dried glue, colour that rubbed off)
  if (handsShow(p)) add(['clear', 'marks'], ['grip']);
  if (p.mirroredAs && out.has('foil')) out.add('mirror');
  if (p.mirroredAs === 3 && out.has('foil')) out.add('lone');
  if (foil && p.foiledAs === 2) out.add('lain');
  return out;
}
