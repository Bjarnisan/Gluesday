/**
 * Drag and drop in the Layers tree, as a pure function (docs/LAYER_GROUPS.md 6.6, gate GRP-28).
 *
 * `dropZone` turns the pointer's height inside a row into a zone; `dropPlan` turns (what is dragged, what it is over, the zone)
 * into what a drop would do: the destination for `moveRelative` (state/groupOps), where the drop line and the chip go, or the
 * plain reason it is refused (the pointer over the dragged row or over a row inside the dragged group is quiet: nothing to do,
 * nothing said). The plan REHEARSES the model's own mutator on the committed project (immer `produce`, no
 * store, no history), so the list can never promise a move the model then refuses.
 *
 * Zones (a row is 50 px high):
 *  - a piece row: the upper half is `above`, the lower half `below` (as ever);
 *  - a group row, closed: the top 25 % `above`, the middle 50 % `into` (the front of the group), the bottom 25 % `below`;
 *  - a group row, open: the top 25 % `above`, the rest `into`.
 * `above` / `below` a row put the piece in that row's own group (or on the top level); `into` puts it at the top of the group.
 * The Card row under the tree means "Behind everything" (the bottom of the top level).
 *
 * First release (amendment G1): groups are one level deep, so a group dropped next to a piece of a group, or into a group, is
 * refused with the model's plain words. The code never assumes the depth: it asks the model.
 */
import { produce } from 'immer';
import { groupIndex } from '../../model/groups';
import { applyMoveRelative, type MoveWhere } from '../../model/groupsOps';
import type { ID, Project } from '../../model/types';
import { DROP_BEHIND, dropPutIn, dropTakeOut } from './treeWords';

export type DropZone = 'above' | 'into' | 'below';

/** What the pointer is over. */
export type DropTarget = { kind: 'row'; id: ID } | { kind: 'card' };

/** What a row needs to know to cut itself into zones. */
export interface ZoneRow {
  kind: 'layer' | 'group';
  /** Group rows: open (its members are listed under it). */
  expanded?: boolean;
}

/** The zone under the pointer: `fy` is the pointer's height in the row, 0 (top edge) to 1 (bottom edge). */
export function dropZone(row: ZoneRow, fy: number): DropZone {
  const y = Number.isFinite(fy) ? Math.min(1, Math.max(0, fy)) : 0;
  if (row.kind === 'layer') return y < 0.5 ? 'above' : 'below';
  if (y < 0.25) return 'above';
  if (row.expanded) return 'into';
  return y > 0.75 ? 'below' : 'into';
}

/** Where the drop line, the dashed outline and the chip are drawn. */
export interface DropMark {
  /** The row it belongs to; 'card' = the Card row under the tree. */
  rowId: ID | 'card';
  /** above / below: the 3 px line on that edge of the row; into: the dashed outline; card: the Card row. */
  edge: 'above' | 'below' | 'into' | 'card';
  /** The tree level of the destination (0 = top): where the line's bead sits, so the level shows without colour. */
  depth: number;
}

export interface DropPlan {
  /** The dragged node (a piece or a whole group). */
  nodeId: ID;
  /** What to hand to `moveRelative`. */
  target: ID | null;
  where: MoveWhere;
  /** false: refused. Draw nothing, show not-allowed, say `reason` on the status line. */
  ok: boolean;
  reason: string | null;
  /** ok and nothing would change (it is already there, or it was dropped on itself). */
  noop: boolean;
  /** null when nothing is drawn (a refusal, or the pointer is over the dragged row itself). */
  mark: DropMark | null;
  /** The 13 px chip: `Put in “Snowman”`, `Take out of “Snowman”`, `Behind everything`; null for a plain reorder. */
  chip: string | null;
}

function nameOf(p: Project, id: ID): string {
  const g = groupIndex(p).group(id);
  return g ? g.name : p.layers.find((l) => l.id === id)?.name ?? id;
}

/**
 * What dropping `nodeId` here would do. `zone` is ignored over the Card row. The pointer over the dragged row itself is a
 * quiet no-op (no line, nothing to do), exactly as before groups.
 */
export function dropPlan(project: Project, nodeId: ID, over: DropTarget, zone: DropZone): DropPlan {
  const gi = groupIndex(project);
  const card = over.kind === 'card';
  const target: ID | null = card ? null : over.id;
  const where: MoveWhere = card ? 'below' : zone;
  const base = { nodeId, target, where };
  // over itself, or over a row inside the group being dragged: the pointer is just passing over its own sheet (quiet, no line)
  if (!card && (over.id === nodeId || gi.ancestors(over.id).includes(nodeId))) return { ...base, ok: true, reason: null, noop: true, mark: null, chip: null };

  let result: ReturnType<typeof applyMoveRelative> | null = null;
  produce(project, (d) => {
    result = applyMoveRelative(d, [nodeId], target, where);
  });
  const r = result as ReturnType<typeof applyMoveRelative> | null;
  if (!r) return { ...base, ok: false, reason: null, noop: false, mark: null, chip: null };
  if (!r.ok) return { ...base, ok: false, reason: r.reason, noop: false, mark: null, chip: null };

  const mark: DropMark = card
    ? { rowId: 'card', edge: 'card', depth: 0 }
    : { rowId: over.id, edge: zone, depth: zone === 'into' ? gi.depthOf(over.id) + 1 : gi.depthOf(over.id) };
  let chip: string | null = null;
  if (card) chip = DROP_BEHIND;
  else if (r.changed) {
    if (r.to !== null && r.to !== r.from) chip = dropPutIn(nameOf(project, r.to));
    else if (r.to === null && r.from !== null) chip = dropTakeOut(nameOf(project, r.from));
  }
  return { ...base, ok: true, reason: null, noop: !r.changed, mark, chip };
}
