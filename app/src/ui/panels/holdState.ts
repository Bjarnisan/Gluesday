/**
 * "Is it stuck down?" in plain words, worked out from data the card already has (no new field, no file change).
 *
 * The full design (docs/REQUIREMENTS.md DOC-079..DOC-139: Dry fit / Stuck down / For keeps, with peel marks) is not built.
 * What is real today: every cut piece has a "Stuck down with" glue (look.glue.type, from the style / the card's piece
 * defaults / its own override). 'none' = Loose (nothing holds it: a dry fit), 'tape-corners' = Taped, 'foam-pads' = Foam
 * pads, anything else = Glued. Moving a piece is free in all of them (no peel marks yet). This file is the one place that
 * turns that into words, so the Layers list, the selected-piece panel and the status bar always agree.
 */
import { getGlueType } from '../../model/glues';
import type { Layer, Project } from '../../model/types';
import type { ToolId } from '../../state/store';
import { effectiveLook } from './layerOps';
import { EDIT_MODE_NAME, EDIT_MODE_TIP, storedMode } from '../../state/mode';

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
export const isStickable = (l: Layer): boolean => l.kind === 'image' || l.kind === 'text' || l.kind === 'shape';

const MOVE_NOTE = 'Moving it is free either way for now: peel marks are not built yet.';

export function pieceHold(project: Pick<Project, 'styleId' | 'pieceDefaults'>, layer: Layer): Hold {
  if (layer.kind === 'tape') return { kind: 'tape-strip', short: 'Tape', text: 'Tape strip', tip: 'A strip of tape lying on the card. It holds whatever it crosses.' };
  if (layer.kind === 'glue') return { kind: 'smear', short: 'Smear', text: `Glue: ${getGlueType(layer.glue).name}`, tip: 'A glue smear you painted. Pieces on it are stuck down.' };
  if (layer.kind === 'glitter') return { kind: 'glitter', short: 'Glitter', text: 'Glitter', tip: 'Glitter held by the glue it sits on.' };
  if (layer.kind === 'craft') return { kind: 'glued', short: 'Glued', text: 'Glued on', tip: 'Stuck on with craft glue.' };
  const id = effectiveLook(project, layer).glue.type;
  const def = getGlueType(id);
  if (id === 'none') return { kind: 'loose', short: 'Loose', text: 'Loose', tip: `Dry fit: nothing holds this piece, it is just laid on the card. ${MOVE_NOTE}` };
  if (id === 'tape-corners') return { kind: 'taped', short: 'Taped', text: 'Taped', tip: `Stuck down with tape across the edges. ${MOVE_NOTE}` };
  if (id === 'foam-pads') return { kind: 'foam', short: 'Foam', text: 'Foam pads', tip: `Stuck down on foam pads, raised a little. ${MOVE_NOTE}` };
  return { kind: 'glued', short: 'Glued', text: `Glued: ${def.name}`, tip: `Stuck down with ${def.name.toLowerCase()}. Change it under "Stuck down with". ${MOVE_NOTE}` };
}

export interface Mode {
  id: 'dry-fit' | 'stuck' | 'keeps' | 'mixed' | 'gluing';
  /** Chip text. */
  text: string;
  tip: string;
}

const EXPLAIN =
  'Dry fit = pieces just laid down, nothing glued, they move freely. Stuck down = pieces are held by glue, tape or foam pads (set per piece under "Stuck down with").';

/**
 * The mode of the card right now. While the glue, tape or glitter tool is in hand you are gluing; otherwise it is Dry fit
 * when no cut piece has a glue ("Loose"), Stuck down when all have, and a count when it is a mix.
 */
export function cardMode(project: Pick<Project, 'styleId' | 'pieceDefaults' | 'layers' | 'editMode'>, tool: ToolId, glueName: string): Mode {
  const chosen = storedMode(project);
  if (tool === 'glue') return { id: 'gluing', text: `Gluing: ${glueName}`, tip: `The glue brush is in your hand: you are painting ${glueName.toLowerCase()} onto the card. Pick the Select tool to go back to moving pieces. ${EXPLAIN}` };
  if (tool === 'glitter') return { id: 'gluing', text: 'Gluing: glitter', tip: `The glitter tool is in your hand: glue first, then pour. Pick the Select tool to go back. ${EXPLAIN}` };
  if (tool === 'tape') return { id: 'gluing', text: 'Taping', tip: `The tape tool is in your hand: you are laying strips of tape. Pick the Select tool to go back. ${EXPLAIN}` };
  // a mode the card was switched to (state/mode.ts) wins over the derived one
  if (chosen) return { id: chosen, text: EDIT_MODE_NAME[chosen], tip: `${EDIT_MODE_TIP[chosen]} ${EXPLAIN}` };
  const pieces = project.layers.filter(isStickable);
  const loose = pieces.filter((l) => pieceHold(project, l).kind === 'loose').length;
  if (pieces.length === 0 || loose === pieces.length) return { id: 'dry-fit', text: 'Dry fit: nothing stuck, pieces move freely', tip: `Dry fit: nothing is stuck, pieces move freely. ${EXPLAIN}` };
  if (loose === 0) return { id: 'stuck', text: 'Stuck down: every piece is held', tip: `Every piece is stuck down (see the Layers list for how). ${EXPLAIN} ${MOVE_NOTE}` };
  return { id: 'mixed', text: `Stuck down: ${pieces.length - loose} of ${pieces.length}`, tip: `${loose} loose, ${pieces.length - loose} stuck down. ${EXPLAIN} ${MOVE_NOTE}` };
}
