/**
 * What moving a stuck piece will cost, known BEFORE it is let go of (DOC-095, DOC-098, DOC-103). Pure: imports no store.
 * The answer is not a guess of its own: the edit is tried on a copy and the marks it would leave are asked for from the very
 * code that makes them (state/peel.ts, state/tapeRule.ts), so the sign by the piece and what then happens agree.
 *
 * Nothing here for a card that "leaves no mark" (Dry fit) or does not allow the move (the tug note says that), and nothing
 * for a loose piece or one that tape holds to the card (it does not slide).
 */
import { cureFraction } from '../model/glueCure';
import { resolveLook } from '../model/look';
import { peelKind } from '../model/peelMarks';
import { handSkill } from '../model/tasks';
import type { GlueTypeId, ID, Layer, PeelMark, PieceLook, Project } from '../model/types';
import { peelsOfEdit } from './peel';
import { storedMode } from './mode';
import { tapedMap } from './tapedMap';
import { tapeMarksOfEdit } from './tapeRule';

export type MoveCost = 'clean' | 'mark' | 'tear';

export const COST_WORDS: Record<MoveCost, string> = { clean: 'Lifts off clean', mark: 'Leaves a mark', tear: 'Will tear the paper' };

/** The same in the middle of a sentence: "moving it …". One table for the sign, the panel and the status line. */
export const COST_OF_MOVING: Record<MoveCost, string> = { clean: 'lifts it off clean', mark: 'leaves a mark', tear: 'will tear the paper' };

/** What lifting a piece with this look will cost, without its place on the card: the same answer as `moveCost` gives for it alone. */
export function costOfLook(look: PieceLook): MoveCost {
  const kind = peelKind(look.glue.type, handSkill(look, 'tidiness'));
  return kind === null ? 'clean' : kind === 'fibre-tear' ? 'tear' : 'mark';
}

/** DOC-095: screen px a drag must travel before a stuck piece comes free. */
const PULL_PX: Record<GlueTypeId, number> = {
  none: 0,
  'rubber-cement': 4,
  'glue-stick': 6,
  spray: 6,
  'tape-corners': 6,
  'foam-pads': 8,
  'glitter-glue': 8,
  pva: 10,
  'hot-glue': 10,
  stitched: 10,
};
/** ... and while the glue is still wet. */
export const WET_PULL_PX = 3;

export interface Stuck {
  cost: MoveCost;
  /** How far (screen px) a drag pulls before the pieces come free: the firmest of them. */
  pullPx: number;
}

export const costOfMarks = (marks: readonly PeelMark[]): MoveCost => (!marks.length ? 'clean' : marks.some((m) => m.kind === 'fibre-tear') ? 'tear' : 'mark');

/** Moving `ids` now: what it costs, or null when none of them is stuck down (or this card's moves cost nothing). `marks`: gets the marks it would leave. */
export function moveCost(project: Project, ids: readonly ID[], now: number = Date.now(), marks?: PeelMark[]): Stuck | null {
  const mode = storedMode(project);
  if (mode === 'dry-fit' || mode === 'keeps' || !ids.length) return null;
  // tape to the card holds: those pieces do not slide, so there is nothing to warn about
  const taped = tapedMap(project);
  let pullPx = 0;
  const stuck = new Set<ID>();
  for (const l of project.layers) {
    if (!ids.includes(l.id) || taped.get(l.id) === 'card') continue;
    const pull = pullOf(project, l, now);
    if (pull === null) continue;
    stuck.add(l.id);
    pullPx = Math.max(pullPx, pull);
  }
  if (!stuck.size) return null;
  const next: Project = { ...project, layers: project.layers.map((l) => (stuck.has(l.id) ? ({ ...l, transform: { ...l.transform, x: l.transform.x + 100 } } as Layer) : l)) };
  // (the marks on the pieces beneath say nothing new about the cost: they are looked for only when the marks themselves are wanted)
  const made = [...peelsOfEdit(project, next, false, now, { ownOnly: !marks }), ...tapeMarksOfEdit(project, next, false)];
  marks?.push(...made);
  return { cost: costOfMarks(made), pullPx };
}

/** The pull one layer asks for, or null when it is not stuck down. */
function pullOf(project: Project, l: Layer, now: number): number | null {
  if (l.kind === 'tape') return tapeMarksOfEdit(project, { ...project, layers: project.layers.filter((x) => x !== l) }, false).length ? PULL_PX['tape-corners'] : null;
  if (l.kind !== 'image' && l.kind !== 'text' && l.kind !== 'shape') return null;
  const glue = resolveLook(project, l).glue.type;
  if (glue === 'none') return null;
  const age = typeof l.gluedAt === 'number' ? Math.max(0, (now - l.gluedAt) / 1000) : Infinity;
  return cureFraction(glue, age) < 0.5 ? WET_PULL_PX : PULL_PX[glue];
}

/** What the status line says once a move has cost something (DOC-103). */
export const AFTER_WORDS: Record<MoveCost, string> = {
  clean: 'It lifted off clean.',
  mark: 'It left a mark where it lay. Undo puts it back.',
  tear: 'The card tore where it lay. Undo puts it back.',
};
