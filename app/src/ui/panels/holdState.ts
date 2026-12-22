/**
 * "Is it stuck down?" in plain words, worked out from data the card already has.
 *
 * Two things, kept apart in every sentence (docs/REQUIREMENTS.md DOC-079..DOC-139):
 *   - what HOLDS a piece: its "Stuck down with" glue (look.glue.type, from the style / the card's piece defaults / its own
 *     override). 'none' = Loose (nothing holds it), 'tape-corners' = Taped, 'foam-pads' = Foam pads, anything else = Glued
 *     ("Glue" in Dry fit: it has glue on, but nothing is stuck yet);
 *   - what MOVING it does: the card's mode (state/mode.ts). Dry fit leaves no mark, Stuck down leaves peel marks (also when
 *     the card never chose a mode: state/peel.ts), For keeps refuses the move. A Loose piece always moves freely.
 * This file is the one place that turns that into words, so the Layers list, the selected-piece panel and the status bar
 * always agree.
 */
import { getGlueType } from '../../model/glues';
import type { Layer, Project } from '../../model/types';
import type { ToolId } from '../../state/store';
import { effectiveLook } from './layerOps';
import { EDIT_MODE_NAME, EDIT_MODE_TIP, storedMode, type EditMode } from '../../state/mode';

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

/** What moving a held piece does in the card's mode: the sentence (tooltips) and the few words (the panel line). */
export function moveNote(editMode: EditMode | undefined): { long: string; short: string } {
  if (editMode === 'dry-fit') return { long: 'The card is in Dry fit, so moving it leaves no mark.', short: 'moving leaves no mark (Dry fit)' };
  if (editMode === 'keeps') return { long: 'For keeps: it is locked where it is. Change the mode at the bottom to move it.', short: 'locked in place (For keeps)' };
  return { long: 'Moving it peels it off and leaves a mark where it was.', short: 'moving it leaves a mark' };
}

export function pieceHold(project: Pick<Project, 'styleId' | 'pieceDefaults' | 'editMode'>, layer: Layer): Hold {
  if (layer.kind === 'tape') return { kind: 'tape-strip', short: 'Tape', text: 'Tape strip', tip: 'A strip of tape lying on the card. It is for looks: a loose piece under it can still move until you fix it in place.' };
  if (layer.kind === 'glue') return { kind: 'smear', short: 'Smear', text: `Glue: ${getGlueType(layer.glue).name}`, tip: 'A glue smear you painted. It is for looks: a loose piece on it can still move until you fix it in place.' };
  if (layer.kind === 'glitter') return { kind: 'glitter', short: 'Glitter', text: 'Glitter', tip: 'Glitter held by the glue it sits on.' };
  if (layer.kind === 'craft') return { kind: 'glued', short: 'Glued', text: 'Glued on', tip: 'Stuck on with craft glue.' };
  const id = effectiveLook(project, layer).glue.type;
  const def = getGlueType(id);
  if (id === 'none') return { kind: 'loose', short: 'Loose', text: 'Loose', tip: 'Nothing holds this piece, it is just laid on the card: it moves freely and leaves no mark.' };
  const move = moveNote(storedMode(project)).long;
  if (id === 'tape-corners') return { kind: 'taped', short: 'Taped', text: 'Taped', tip: `Held by tape across the edges. ${move}` };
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

const EXPLAIN =
  'The mode says what moving does: Dry fit leaves no mark, Stuck down leaves peel marks, For keeps locks held pieces. What holds each piece is set under "Stuck down with" and shown in the Layers list.';

/**
 * The mode of the card right now. While the glue, tape or glitter tool is in hand you are gluing; otherwise it is Dry fit
 * when no cut piece has a glue ("Loose"), Stuck down when all have, and a count when it is a mix.
 */
export function cardMode(project: Pick<Project, 'styleId' | 'pieceDefaults' | 'layers' | 'editMode'>, tool: ToolId, glueName: string): Mode {
  const chosen = storedMode(project);
  if (tool === 'glue') return { id: 'gluing', text: `Gluing: ${glueName}`, tip: `The glue brush is in your hand: you are painting ${glueName.toLowerCase()} onto the card. Pick the Select tool to go back to moving pieces. ${EXPLAIN}` };
  if (tool === 'glitter') return { id: 'gluing', text: 'Gluing: glitter', tip: `The glitter tool is in your hand: glue first, then pour. Pick the Select tool to go back. ${EXPLAIN}` };
  if (tool === 'tape') return { id: 'gluing', text: 'Taping', tip: `The tape tool is in your hand: you are laying strips of tape. Pick the Select tool to go back. ${EXPLAIN}` };
  const pieces = project.layers.filter(isStickable);
  const loose = pieces.filter((l) => pieceHold(project, l).kind === 'loose').length;
  // a mode the card was switched to (state/mode.ts) wins over the derived one; the chip still counts what is held
  if (chosen) {
    const held = pieces.length - loose;
    const count = held === 0 ? (chosen === 'dry-fit' ? 'nothing stuck, pieces move freely' : 'nothing held yet') : chosen === 'dry-fit' ? 'pieces move freely' : loose === 0 ? 'every piece held' : `${held} of ${pieces.length} held`;
    return { id: chosen, text: `${EDIT_MODE_NAME[chosen]}: ${count}`, tip: `${EDIT_MODE_TIP[chosen]} ${EXPLAIN}` };
  }
  if (pieces.length === 0 || loose === pieces.length) return { id: 'dry-fit', text: 'Dry fit: nothing stuck, pieces move freely', tip: `Dry fit: nothing is stuck, pieces move freely. ${EXPLAIN}` };
  if (loose === 0) return { id: 'stuck', text: 'Stuck down: every piece is held', tip: `Every piece is held (see the Layers list by what). ${EXPLAIN}` };
  return { id: 'mixed', text: `Stuck down: ${pieces.length - loose} of ${pieces.length} held`, tip: `${loose} loose, ${pieces.length - loose} held. ${EXPLAIN}` };
}
