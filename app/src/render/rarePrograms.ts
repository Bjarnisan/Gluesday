/**
 * The small programs that only some cards are drawn with: handwriting, what fire, a hole or cocoa left, where something was peeled off. They are made at the draw that needs
 * them first, and the page stands still for it. That is a few hundredths of a second, unless the driver is at work on large programs: then it is as long as those take. So at a start that makes
 * its programs for the first time (madeBefore.ts) a card that comes waits for its own beside the page (Renderer.stillFor), and all the others are made before the large
 * ones are begun: somebody may write on the card five seconds after that start.
 */
import { CRAFT_HEIGHT, CRAFT_LIT, CRAFT_SHADOW } from '../craftbox/craftPass';
import { GLUE_DOME, TAPE_OFF } from '../glue/shaders';
import { glueNeeds } from '../glue/needs';
import { HOLE_TAPE } from '../holes/tapeLight';
import type { Layer, Project } from '../model/types';
import { BURN_CARD } from './burnCard';
import { OWN_KEEP, OWN_KEEP_H } from './cornerKeep';
import { CREASE } from './creaseDraw';
import { CREASE_EDGE_SCENE, CREASE_EDGE_SHEET } from './edgeWarp';
import { HOLE_CARD } from './holeCard';
import { INK } from './inkPass';
import { PEEL } from './peelDraw';
import type { Source } from './pieceBridge';
import { SPILL_CARD } from './spillCard';

/** When in doubt: yes. One too many costs the card some hundredths of a second, one too few makes the page stand still. */
const RARE: readonly (readonly [programs: readonly Source[], needs: (p: Project, all: readonly Layer[]) => boolean])[] = [
  [[INK], (_, all) => all.some((l) => l.kind === 'text' && !!l.written)],
  [[PEEL], (p) => !!p.peels?.length],
  [[BURN_CARD], (p) => !!p.burn],
  [[HOLE_CARD], (p) => !!p.pokes],
  [[SPILL_CARD], (p) => !!p.spill],
  [[CREASE, CREASE_EDGE_SHEET, CREASE_EDGE_SCENE], (p) => !!p.crease],
  [[HOLE_TAPE], (_, all) => all.some((l) => l.kind === 'tape' && !!l.pokes)],
  // (clear tape past the edge of the card, and hot glue that lifts the sheet over it)
  [[TAPE_OFF], (_, all) => all.some((l) => l.kind === 'tape' && l.tape === 'clear')],
  [[GLUE_DOME], (p, all) => glueNeeds(p, all).glues.has('hot-glue')],
  // (tape that ends on a line of its own: over a torn or burnt edge)
  [[OWN_KEEP, OWN_KEEP_H], (p, all) => all.some((l) => l.kind === 'tape') && (!!p.burn || p.background.edge === 'torn' || p.background.edge === 'burned')],
  [[CRAFT_SHADOW, CRAFT_LIT, CRAFT_HEIGHT], (_, all) => all.some((l) => l.kind === 'craft')],
];

export const RARE_PROGRAMS: readonly Source[] = RARE.flatMap(([programs]) => programs);
/** The names of those that this card is drawn with. */
export const rareFor = (p: Project, beside: readonly Layer[] = []): string[] => {
  const all = beside.length ? [...p.layers, ...beside] : p.layers;
  return RARE.flatMap(([programs, needs]) => (needs(p, all) ? programs.map(([n]) => n) : []));
};
