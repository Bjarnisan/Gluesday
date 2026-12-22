import type { GlueTypeDef, GlueTypeId } from './types';

export const GLUE_TYPES: GlueTypeDef[] = [
  { id: 'none', name: 'Loose', description: 'Just laid on top, nothing holding it down.' },
  { id: 'glue-stick', name: 'Glue stick', description: 'Streaky smears, faint shine, little lumps; edges may not stick.' },
  { id: 'pva', name: 'White school glue', description: 'Wet glue: squeeze-out beads, glossy dried puddles, wavy paper.' },
  { id: 'rubber-cement', name: 'Rubber cement', description: 'Amber rubbery residue and rolled crumbs around the edges.' },
  { id: 'spray', name: 'Spray adhesive', description: 'Flat and even, with a fine speckled overspray halo.' },
  { id: 'glitter-glue', name: 'Glitter glue', description: 'Sparkly gel beads around the piece.' },
  { id: 'hot-glue', name: 'Hot glue', description: 'Clear, glossy domed blobs and fine hairs squeezed out at the edge; the piece sits a bit high.' },
  { id: 'foam-pads', name: 'Foam pads', description: 'Raised on foam squares for a 2.5D pop-up look.' },
  { id: 'tape-corners', name: 'Tape', description: 'Held down with bits of tape across the edges.' },
  { id: 'stitched', name: 'Sewn on', description: 'Needle and thread round the edge: held at the stitches, holes stay if the thread is cut.' },
];

export function getGlueType(id: GlueTypeId): GlueTypeDef {
  return GLUE_TYPES.find((g) => g.id === id) ?? GLUE_TYPES[0];
}
