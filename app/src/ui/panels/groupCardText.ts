/**
 * The Properties group card: what is picked, and the words (docs/LAYER_GROUPS.md sections 7 and 8, exact strings). Pure: a
 * function of the project and the pick, no React, so the states and the strings are unit-tested as plain data. The card itself
 * is ui/panels/GroupCard.tsx.
 *
 * Words are plain: "group", "piece". Names inside a line are cut to 24 characters (the same cut as the undo labels).
 */
import { groupIndex, piecesOf, selectionUnits, type Group } from '../../model/groups';
import type { ID, Layer, Project } from '../../model/types';
import { labelName } from '../../state/groupOps';

/** What is picked, as far as the card cares. */
export type PickState =
  /** Nothing picked. */
  | { kind: 'none' }
  /** One piece picked; `group` is the group it sits in, `groupPieces` how many pieces that group holds. */
  | { kind: 'piece'; layer: Layer; group: Group | null; groupPieces: number }
  /** Exactly one group picked (all its pieces). `pieces` are the layers, bottom to top, hidden ones included. */
  | { kind: 'group'; group: Group; pieces: Layer[]; hidden: number }
  /** Two or more units picked (and not one group): `groups` whole groups and `loose` single pieces; `pieces` counts pieces in all. */
  | { kind: 'units'; groups: number; loose: number; pieces: number; layers: Layer[] };

export function pickState(project: Project, selection: readonly ID[]): PickState {
  const picked = new Set(selection);
  const layers = project.layers.filter((l) => picked.has(l.id));
  if (!layers.length) return { kind: 'none' };
  const gi = groupIndex(project);
  const units = selectionUnits(project, layers.map((l) => l.id));
  if (units.length === 1 && gi.group(units[0]) !== undefined) {
    return { kind: 'group', group: gi.group(units[0])!, pieces: layers, hidden: layers.filter((l) => !gi.visible(l)).length };
  }
  if (layers.length === 1) {
    const parent = gi.parentOf(layers[0].id);
    const group = parent === undefined ? null : gi.group(parent) ?? null;
    return { kind: 'piece', layer: layers[0], group, groupPieces: group ? piecesOf(project, group.id).length : 1 };
  }
  const groups = units.filter((u) => gi.group(u) !== undefined).length;
  return { kind: 'units', groups, loose: units.length - groups, pieces: layers.length, layers };
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** Kinds in the order a composition line lists them, with their plain names (lettering and tape do not take an s). */
const KIND_WORDS: readonly { kind: Layer['kind']; one: string; many: string }[] = [
  { kind: 'image', one: 'photo cut-out', many: 'photo cut-outs' },
  { kind: 'text', one: 'lettering', many: 'lettering' },
  { kind: 'shape', one: 'paper shape', many: 'paper shapes' },
  { kind: 'tape', one: 'tape', many: 'tape' },
  { kind: 'glue', one: 'glue smear', many: 'glue smears' },
  { kind: 'glitter', one: 'glitter', many: 'glitter' },
  { kind: 'craft', one: 'craft box thing', many: 'craft box things' },
];

/** `2 photo cut-outs, 1 lettering, 1 tape` */
export function compositionLine(layers: readonly Pick<Layer, 'kind'>[]): string {
  const parts: string[] = [];
  for (const k of KIND_WORDS) {
    const n = layers.filter((l) => l.kind === k.kind).length;
    if (n) parts.push(`${n} ${n === 1 ? k.one : k.many}`);
  }
  return parts.join(', ');
}

export const GROUP_CARD_TEXT = {
  /** `Group “Snowman” — 4 pieces` */
  heading: (name: string, pieces: number): string => `Group “${labelName(name)}” — ${plural(pieces, 'piece')}`,
  /** `Changes below apply to all 4 pieces in “Snowman”, including the 1 hidden.` */
  applies: (name: string, pieces: number, hidden: number): string =>
    pieces === 1
      ? `Changes below apply to the piece in “${labelName(name)}”${hidden ? ', which is hidden' : ''}.`
      : `Changes below apply to all ${pieces} pieces in “${labelName(name)}”${hidden ? `, including the ${hidden} hidden` : ''}.`,
  nameLabel: 'Group name',
  ungroup: 'Ungroup',
  groupThem: 'Group them',
  groupThemTitle: 'Keep them together (Ctrl+G)',
  /** The line under the heading of a piece that sits in a group with more pieces: `In “Snowman” — ` and the link. */
  inGroup: (name: string): string => `In “${labelName(name)}” — `,
  pickWhole: 'Pick the whole group',
  pickWholeTitle: 'Pick all the pieces of this group',
  /** Nothing picked: the line that follows today's text. */
  hint: 'Pick two or more pieces and press Ctrl+G to keep them together.',
  positionTitle: 'Position',
  positionNote: 'Moves, sizes and turns the whole group. Each piece goes along.',
  turnLeft: 'Turn left 15',
  turnRight: 'Turn right 15',
  flip: 'Flip (mirror)',
  /** Why Turn and Flip are off on a locked group. */
  lockedGroup: (name: string): string => `“${labelName(name)}” is locked — unlock it to move it`,
  /**
   * The note of a pick of several units. Pieces only: today's `N pieces selected — ...` line word for word. With a group in it:
   * `A group and 2 pieces — 6 pieces in all` (`2 groups — 6 pieces in all`, `A group and 1 piece — 5 pieces in all`).
   */
  multiNote: (s: { groups: number; loose: number; pieces: number }, hasPaperPieces: boolean): string => {
    if (s.groups === 0) return `${s.pieces} pieces selected — ${hasPaperPieces ? 'paper, cut and glue changes apply to all of them' : 'drag them on the card to move them together'}.`;
    const g = s.groups === 1 ? 'A group' : `${s.groups} groups`;
    const l = s.loose === 0 ? '' : ` and ${plural(s.loose, 'piece')}`;
    return `${g}${l} — ${s.pieces} pieces in all`;
  },
} as const;
