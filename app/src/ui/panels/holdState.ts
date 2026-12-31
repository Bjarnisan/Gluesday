/**
 * "Is it stuck down?" in plain words, worked out from data the card already has.
 *
 * Two things, kept apart in every sentence (docs/REQUIREMENTS.md DOC-079..DOC-139):
 *   - what HOLDS a piece: its "Stuck down with" glue (look.glue.type, from the style / the card's piece defaults / its own
 *     override). 'none' = Loose (nothing holds it), 'tape-corners' = Taped, 'foam-pads' = Foam pads, anything else = Glued
 *     ("Glue" when moving leaves no mark: it has glue on, but nothing is stuck yet);
 *   - what MOVING it does: the card's mode (state/mode.ts). "leaves no mark" (dry-fit), "leaves a mark" (stuck, also when
 *     the card never chose a mode: state/peel.ts), "not allowed" (keeps) refuses the move. A Loose piece always moves freely.
 * This file is the one place that turns that into words, so the Layers list, the selected-piece panel and the status bar
 * always agree.
 */
import { getGlueType } from '../../model/glues';
import type { Layer, Project } from '../../model/types';
import type { ToolId } from '../../state/store';
import { effectiveLook } from './layerOps';
import { storedMode, type EditMode } from '../../state/mode';
import { COST_OF_MOVING, costOfLook, type MoveCost } from '../../state/moveCost';
import { tapedSetOf, tapedSets } from '../../model/tapeHold';

export type HoldKind = 'loose' | 'glued' | 'taped' | 'foam' | 'smear' | 'tape-strip' | 'glitter';

export interface Hold {
  kind: HoldKind;
  /** Chip text: "Loose", "Glued: Glue stick", "Taped", "Foam pads". */
  text: string;
  /** One word for the narrow Layers rows: Loose, Glued, Taped, Foam, Smear, Tape, Glitter. */
  short: string;
  /** Plain-words tooltip. */
  tip: string;
}

/** A cut piece (picture, lettering, shape): the things that are stuck down. */
export const isStickable = (l: Layer): boolean => l.kind === 'image' || (l.kind === 'text' && !l.written) || l.kind === 'shape';

/**
 * What moving a held piece does in the card's mode: the sentence (tooltips) and the few words (the panel line). `cost`: what its own glue
 * does to the paper when it is lifted, in the words of the sign on the card (state/moveCost.ts).
 */
export function moveNote(editMode: EditMode | undefined, cost: MoveCost = 'mark'): { long: string; short: string } {
  if (editMode === 'dry-fit') return { long: 'Moving it leaves no mark.', short: 'moving it leaves no mark' };
  if (editMode === 'keeps') return { long: 'Moving a stuck piece is not allowed. Change that at the bottom to move it.', short: 'moving it is not allowed' };
  return { long: `Moving it ${COST_OF_MOVING[cost]}${cost === 'clean' ? '' : ' where it was'}.`, short: `moving it ${COST_OF_MOVING[cost]}` };
}

export type TapedTo = 'card' | 'pieces' | null;
/** What tape holds a piece to: the card, other pieces only, or nothing. */
export const tapedTo = (project: Project, layer: Layer): TapedTo => {
  const t = isStickable(layer) ? tapedSetOf(project, layer.id) : undefined;
  return t ? (t.anchors.length ? 'card' : 'pieces') : null;
};

/**
 * `project.layers` given: a piece that a strip of tape holds reads as taped. (`tapedTo`: what the tape holds it to, when the caller knows it
 * already: the card's layers are not needed then.)
 */
export function pieceHold(project: Pick<Project, 'styleId' | 'pieceDefaults' | 'editMode'> & { layers?: Project['layers']; groups?: Project['groups']; canvas?: Project['canvas']; tapedTo?: TapedTo }, layer: Layer): Hold {
  const to = project.tapedTo !== undefined ? project.tapedTo : project.layers ? tapedTo(project as Project, layer) : null;
  const taped = to ? { anchors: to === 'card' ? [0] : [] } : undefined;
  if (taped) {
    const glue = effectiveLook(project, layer).glue.type;
    const what = taped.anchors.length ? 'Tape holds it to the card.' : 'Tape joins it to other pieces: they move together.';
    const move = !taped.anchors.length ? 'The tape comes along when you move it.' : 'It does not slide until you lift the tape.';
    return { kind: 'taped', short: 'Taped', text: glue === 'none' || glue === 'tape-corners' ? 'Taped' : `Glued and taped: ${getGlueType(glue).name}`, tip: `${what} ${move}` };
  }
  if (layer.kind === 'tape') return { kind: 'tape-strip', short: 'Tape', text: 'Tape strip', tip: 'A strip of tape. It holds the pieces it covers until you move it or lift it.' };
  if (layer.kind === 'glue') return { kind: 'smear', short: 'Smear', text: `Glue: ${getGlueType(layer.glue).name}`, tip: 'A glue smear you painted. It is for looks: a loose piece on it can still move until you fix it in place.' };
  if (layer.kind === 'glitter') return { kind: 'glitter', short: 'Glitter', text: 'Glitter', tip: 'Glitter held by the glue it sits on.' };
  if (layer.kind === 'craft' && layer.craft === 'pins') return { kind: 'glued', short: 'Pricked', text: 'Pricked', tip: 'Holes through the paper. They stay where they were made.' };
  if (layer.kind === 'craft')
    return layer.craft === 'thread' || layer.sewn
      ? { kind: 'glued', short: 'Sewn', text: 'Sewn on', tip: `Sewn through the card. ${moveNote(storedMode(project)).long}` }
      : { kind: 'glued', short: 'Glued', text: 'Glued on', tip: 'Stuck on with craft glue.' };
  const look = effectiveLook(project, layer), id = look.glue.type;
  const def = getGlueType(id);
  if (id === 'none') return { kind: 'loose', short: 'Loose', text: 'Loose', tip: 'Nothing holds this piece, it is just laid on the card: it moves freely and leaves no mark.' };
  const move = moveNote(storedMode(project), costOfLook(look)).long;
  if (id === 'tape-corners') return { kind: 'taped', short: 'Taped', text: 'Taped', tip: `Held by tape across the edges. ${move}` };
  if (id === 'stitched') return { kind: 'glued', short: 'Sewn', text: 'Sewn on', tip: `Held by thread at the stitches. ${move}` };
  if (id === 'foam-pads') return { kind: 'foam', short: 'Foam', text: 'Foam pads', tip: `Held on foam pads, raised a little. ${move}` };
  // "Glued" beside "Dry fit" reads as two opposite answers
  if (storedMode(project) === 'dry-fit') return { kind: 'glued', short: 'Glue', text: `Glue: ${def.name}`, tip: `Has ${def.name.toLowerCase()} on it. Change it under "Stuck down with". ${move}` };
  return { kind: 'glued', short: 'Glued', text: `Glued: ${def.name}`, tip: `Held by ${def.name.toLowerCase()}. Change it under "Stuck down with". ${move}` };
}

export interface Mode {
  id: 'dry-fit' | 'stuck' | 'keeps' | 'mixed' | 'gluing';
  /** Chip text. */
  text: string;
  tip: string;
}

/** (cardMode runs on every change of the card, a moved piece too: a piece's answer is kept while it and what its look reads stay) */
const looseKept = new WeakMap<Layer, { of: unknown[]; loose: boolean }>();
function looseNow(project: Parameters<typeof cardMode>[0], l: Layer): boolean {
  const p = project as Partial<Project>, to = project.layers ? tapedTo(project as Project, l) : null;
  const of = [p.styleId, p.pieceDefaults, p.editMode, p.sheets, p.burnedAs, p.foldedAs, p.easedAs, p.printedAs, to];
  const k = looseKept.get(l);
  if (k && k.of.every((v, i) => v === of[i])) return k.loose;
  const loose = pieceHold({ ...project, tapedTo: to }, l).kind === 'loose';
  looseKept.set(l, { of, loose });
  return loose;
}

const EXPLAIN = 'What holds each piece is set under "Stuck down with" and shown in the Layers list.';

/**
 * What the status line says is stuck, and the mode of the card. While the glue, tape or glitter tool is in hand you are
 * gluing. The words never name the mode: the question beside them does that (menus/ModeSwitch.tsx).
 */
export function cardMode(project: Pick<Project, 'styleId' | 'pieceDefaults' | 'layers' | 'editMode'> & { groups?: Project['groups']; canvas?: Project['canvas'] }, tool: ToolId, glueName: string): Mode {
  const chosen = storedMode(project);
  if (tool === 'glue') return { id: 'gluing', text: `Gluing: ${glueName}`, tip: `The glue brush is in your hand: you are painting ${glueName.toLowerCase()} onto the card. Pick the Select tool to go back to moving pieces. ${EXPLAIN}` };
  if (tool === 'glitter') return { id: 'gluing', text: 'Gluing: glitter', tip: `The glitter tool is in your hand: glue first, then pour. Pick the Select tool to go back. ${EXPLAIN}` };
  if (tool === 'tape') return { id: 'gluing', text: 'Taping', tip: `The tape tool is in your hand: you are laying strips of tape. Pick the Select tool to go back. ${EXPLAIN}` };
  const pieces = project.layers.filter(isStickable);
  const loose = pieces.filter((l) => looseNow(project, l)).length;
  const held = pieces.length - loose;
  // a mode the card was switched to (state/mode.ts) wins over the derived one
  const id = chosen ?? (held === 0 ? 'dry-fit' : loose === 0 ? 'stuck' : 'mixed');
  // (chosen "leaves no mark": glue is on, but nothing counts as stuck down yet, so it must not say that it is)
  const trying = chosen === 'dry-fit';
  // tape to the card holds in every answer (state/tapeRule.ts): those pieces do not move freely
  const down = new Set(tapedSets(project as Project).flatMap((s) => (s.anchors.length ? s.pieces.map((p) => p.id) : [])));
  const taped = pieces.filter((l) => down.has(l.id)).length;
  const text =
    held === 0 ? 'Nothing stuck yet'
    : trying ? (taped === 0 ? 'Pieces move freely' : taped === pieces.length ? 'Every piece is taped down' : `${taped} of ${pieces.length} pieces taped down`)
    : loose === 0 ? 'Every piece is stuck'
    : `${held} of ${pieces.length} pieces stuck`;
  const count =
    held === 0 ? 'Nothing is stuck: every piece moves freely.'
    : trying ? (taped === 0 ? 'Glue is on, but every piece still moves freely.' : 'Taped pieces stay until you lift the tape. The others move freely.')
    : loose === 0 ? 'Every piece is stuck.'
    : `${loose} loose, ${held} stuck.`;
  return { id, text, tip: `${count} ${EXPLAIN}` };
}
