/**
 * Layer groups: the operations the panels, menus and keys call. Each one wraps a pure mutator of model/groupsOps.ts in
 * EXACTLY ONE `useStore.getState().updateProject(recipe, { label })` call, so one user action is one undo step with a
 * plain label (docs/LAYER_GROUPS.md section 4), and says what happened on the status line (section 8, amendments G3, G8).
 *
 * How an operation runs:
 *  1. It reads the committed project and REHEARSES the mutator on it with immer's `produce` (no store, no history). That
 *     gives the label, the status line and the answer to "did anything change" before the one real commit, and a refusal
 *     (or a no-op) costs nothing: no undo step, no "unsaved changes", no status other than the reason.
 *  2. It commits with one `updateProject` call whose recipe runs the very same pure mutator again.
 *  3. It sets the selection (Duplicate, Paste, Ungroup, Delete) AFTER the commit, so the undo step remembers the pick from
 *     before the step (the store records `selection` when it makes the step).
 *
 * Ids never come from inside a recipe: a group id is `newGroupId(project)` (a counter, no random draw, so a `?ids=fixed` run
 * is the same with or without a group elsewhere) and the copies of a duplicate or paste are minted by the caller's cloner
 * in `plan*`, outside the recipe. So a recipe is replay-safe and the seeded layer ids never shift (G8).
 *
 * This file imports the model and the store only (no ui/): the callers hand in what the canvas knows (the cloner, the
 * centre of a box).
 */
import { produce, type Draft } from 'immer';
import { useStore } from './store';
import { asCut } from '../fx/intent';
import { directChildren, groupIndex, newGroupId, piecesOf, selectionUnits, ungroupTargets } from '../model/groups';
import {
  GROUP_MESSAGES,
  applyDeleteGroups,
  applyDuplicate,
  applyFlip,
  applyGroup,
  applyMoveRelative,
  applyPaste,
  applyRename,
  applyRestackWithinParent,
  applySetLocked,
  applySetVisible,
  applyUngroup,
  clipboardFor,
  planDuplicate,
  planPaste,
  type Clipboard,
  type LayerCloner,
  type MoveWhere,
  type PastePlan,
  type RestackHow,
} from '../model/groupsOps';
import type { ID, Layer, Project } from '../model/types';

export { GROUP_MESSAGES } from '../model/groupsOps';
export type { Clipboard, LayerCloner, MoveWhere, RestackHow } from '../model/groupsOps';

// ---------------------------------------------------------------------------
// Results, words
// ---------------------------------------------------------------------------

/** What every operation returns. */
export interface OpResult {
  /** false: refused, nothing changed, the status line says why. */
  ok: boolean;
  /** false: no undo step was made (a refusal, or everything was already as asked). */
  changed: boolean;
  /** The status line the operation set (absent when it said nothing). */
  message?: string;
}

/**
 * Words that docs/LAYER_GROUPS.md section 8 does not list but an operation needs; same plain words, same voice. The lead
 * confirms them (listed in the handoff).
 */
export const OP_MESSAGES = {
  noGroupAbove: 'There is no group just above to put it in',
  notInGroup: 'It is not in a group',
  /** Amendment G4: no member of the group has geometry to measure. */
  showToMove: 'Show the group to move it',
  /** Today's line (flat cards keep it word for word). */
  lockedCannotDelete: 'Locked pieces cannot be deleted (unlock them first)',
} as const;

/** Names inside labels and lines are cut to this many characters (the ellipsis counts). */
export const NAME_IN_LABEL_MAX = 24;

/** A name as it appears inside an undo label or status line: at most 24 characters, cut with an ellipsis. */
export function labelName(name: string): string {
  const chars = [...name];
  return chars.length <= NAME_IN_LABEL_MAX ? name : chars.slice(0, NAME_IN_LABEL_MAX - 1).join('').trimEnd() + '…';
}

const quoted = (name: string): string => `“${labelName(name)}”`;
const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

function nameOf(p: Project, id: ID): string {
  const g = groupIndex(p).group(id);
  if (g) return g.name;
  return p.layers.find((l) => l.id === id)?.name ?? id;
}

// ---------------------------------------------------------------------------
// Plumbing
// ---------------------------------------------------------------------------

const st = () => useStore.getState();

function say(message: string): void {
  st().setUi({ status: message });
}

/** A refusal: the reason goes on the status line and nothing else happens. */
function refuse(reason: string): OpResult {
  say(reason);
  return { ok: false, changed: false, message: reason };
}

const NOTHING: OpResult = Object.freeze({ ok: true, changed: false });

/**
 * Runs a mutator on the committed project WITHOUT the store: the label, the status line and "did anything change" are known
 * before the one real commit. (The mutators are pure functions of the project, so the commit's run gives the same result.)
 */
function rehearse<R>(project: Project, fn: (d: Draft<Project>) => R): { result: R; changed: boolean } {
  let result!: R;
  const next = produce(project, (d) => {
    result = fn(d);
  });
  return { result, changed: next !== project };
}

/**
 * The one commit of an operation. (H2's `peel: 'free'` option, for steps that move no overlapping piece in z or pose, goes
 * here once `updateProject` supports it: it does not yet, so nothing is passed.)
 */
function commit(label: string, fn: (d: Draft<Project>) => unknown): void {
  st().updateProject((d) => void fn(d), { label });
}

const unique = <T>(a: readonly T[]): T[] => [...new Set(a)];

// ---------------------------------------------------------------------------
// Group / Ungroup
// ---------------------------------------------------------------------------

/**
 * Groups pieces (or whole groups: a group id counts as its pieces) under a new group. The selection is unchanged. Undo
 * label `Group 3 pieces`; status `Grouped 3 pieces as “Group 1” — press F2 to name it`, or, when pieces between them
 * dropped below the group, `... — the pieces between them now sit below it. F2 names it`.
 */
export function groupUnits(ids: readonly ID[]): OpResult & { groupId?: ID } {
  const project = st().project;
  const groupId = newGroupId(project); // (minted here, outside the recipe)
  const run = (d: Draft<Project>) => applyGroup(d, ids, groupId);
  const r = rehearse(project, run);
  if (!r.result.ok) return refuse(r.result.reason);
  const { name, pieces, contiguous } = r.result;
  commit(`Group ${count(pieces.length, 'piece')}`, run);
  const message = contiguous
    ? `Grouped ${count(pieces.length, 'piece')} as ${quoted(name)} — press F2 to name it`
    : `Grouped ${count(pieces.length, 'piece')} as ${quoted(name)} — the pieces between them now sit below it. F2 names it`;
  say(message);
  return { ok: true, changed: true, message, groupId };
}

/** Group what is picked (Ctrl+G, the Edit and right-click menus, "Group them"). */
export function groupSelection(): OpResult & { groupId?: ID } {
  return groupUnits(st().selection);
}

/**
 * Dissolves groups, one level each. The freed pieces stay picked (together with whatever was picked). Undo label
 * `Ungroup “Sleigh”` / `Ungroup 2 groups`; status `Ungrouped “Sleigh” — its 4 pieces are free again` / `Ungrouped 2 groups`.
 */
export function ungroup(groupIds: readonly ID[]): OpResult {
  const project = st().project;
  const run = (d: Draft<Project>) => applyUngroup(d, groupIds);
  const r = rehearse(project, run);
  if (!r.result.ok) return refuse(r.result.reason);
  const { dissolved, freedPieces } = r.result;
  const label = dissolved.length === 1 ? `Ungroup ${quoted(nameOf(project, dissolved[0]))}` : `Ungroup ${count(dissolved.length, 'group')}`;
  const message =
    dissolved.length === 1
      ? `Ungrouped ${quoted(nameOf(project, dissolved[0]))} — its ${count(freedPieces.length, 'piece')} ${freedPieces.length === 1 ? 'is' : 'are'} free again`
      : `Ungrouped ${count(dissolved.length, 'group')}`;
  commit(label, run);
  const keep = new Set([...st().selection, ...freedPieces]);
  st().select(st().project.layers.filter((l) => keep.has(l.id)).map((l) => l.id));
  say(message);
  return { ok: true, changed: true, message };
}

/**
 * Ungroup what is picked: the picked groups, or, with only pieces picked, the group each one sits in (amendment G7).
 * Ctrl+Shift+G, the menus and the "Ungroup" button.
 */
export function ungroupSelection(): OpResult {
  const { project, selection } = st();
  const targets = ungroupTargets(project, selection);
  if (!targets.length) return refuse(GROUP_MESSAGES.noGroup);
  return ungroup(targets);
}

// ---------------------------------------------------------------------------
// Move: drag in the list, put in / take out, restack
// ---------------------------------------------------------------------------

/** "“Star”" for one node, "3 pieces" for several (a group counts as its pieces). */
function subjectOf(p: Project, moved: readonly ID[]): string {
  if (moved.length === 1) return quoted(nameOf(p, moved[0]));
  const gi = groupIndex(p);
  let pieces = 0;
  for (const u of moved) pieces += gi.group(u) ? piecesOf(p, u).length : 1;
  return count(pieces, 'piece');
}

/**
 * Moves nodes (pieces, or whole groups as blocks) 'above' / 'below' a node (joining ITS group) or 'into' a group (top of it);
 * `targetId` null = the top level ('above' = on top of everything, 'below' = behind everything). Replaces
 * `layerOps.moveLayerRelative`. Undo label `Put “Star” in “Sleigh”` / `Take “Star” out of “Sleigh”` / `Reorder`; status
 * `Moved “Star” into “Sleigh”` / `... out of ...`, or `“Star” is now hidden with “Sleigh”` when it joined a hidden group.
 * Already there = no step. A group into itself or deeper than the limit is refused with the model's plain words.
 */
export function moveRelative(nodeIds: readonly ID[], targetId: ID | null, where: MoveWhere): OpResult & { moved?: ID[] } {
  const project = st().project;
  const run = (d: Draft<Project>) => applyMoveRelative(d, nodeIds, targetId, where);
  const r = rehearse(project, run);
  if (!r.result.ok) return refuse(r.result.reason);
  const res = r.result;
  if (!r.changed) return { ok: true, changed: false, moved: res.moved };
  const who = subjectOf(project, res.moved);
  let label = 'Reorder';
  let message: string | undefined;
  if (res.to !== null && res.to !== res.from) {
    label = `Put ${who} in ${quoted(nameOf(project, res.to))}`;
    message = `Moved ${who} into ${quoted(nameOf(project, res.to))}`;
  } else if (res.to === null && res.from !== null) {
    label = `Take ${who} out of ${quoted(nameOf(project, res.from))}`;
    message = `Moved ${who} out of ${quoted(nameOf(project, res.from))}`;
  }
  if (res.nowHidden.length && res.to !== null) {
    message = `${subjectOf(project, res.nowHidden)} ${res.nowHidden.length === 1 ? 'is' : 'are'} now hidden with ${quoted(nameOf(project, res.to))}`;
  } else if (res.nowLocked.length && res.to !== null) {
    message = `${subjectOf(project, res.nowLocked)} ${res.nowLocked.length === 1 ? 'is' : 'are'} now locked with ${quoted(nameOf(project, res.to))}`;
  }
  commit(label, run);
  if (message) say(message);
  return { ok: true, changed: true, message, moved: res.moved };
}

/**
 * The keyboard equal of dragging into a group (Alt+Shift+Right): the picked units go into the group directly above the
 * topmost of them, at the bottom of it, so they keep their exact place in the stack.
 */
export function putInGroupAbove(ids: readonly ID[] = st().selection): OpResult {
  const project = st().project;
  const gi = groupIndex(project);
  const units = selectionUnits(project, ids);
  if (!units.length) return refuse(GROUP_MESSAGES.nothingPicked);
  const top = units[units.length - 1];
  const siblings = directChildren(project, gi.parentOf(top) ?? null);
  const above = siblings[siblings.indexOf(top) + 1];
  if (above === undefined || !gi.group(above)) return refuse(OP_MESSAGES.noGroupAbove);
  const first = directChildren(project, above)[0];
  return moveRelative(units.filter((u) => u !== above), first, 'below');
}

/**
 * The keyboard equal of dragging out of a group (Alt+Shift+Left): the picked units that sit in the same group as the
 * topmost of them leave it, to just above the group when that one is in the top half of its group, just below otherwise.
 */
export function takeOutOfGroup(ids: readonly ID[] = st().selection): OpResult {
  const project = st().project;
  const gi = groupIndex(project);
  const inGroup = selectionUnits(project, ids).filter((u) => gi.parentOf(u) !== undefined);
  if (!inGroup.length) return refuse(OP_MESSAGES.notInGroup);
  const lead = inGroup[inGroup.length - 1];
  const holder = gi.parentOf(lead)!;
  const kids = directChildren(project, holder);
  const topHalf = kids.indexOf(lead) + 0.5 > kids.length / 2;
  return moveRelative(inGroup.filter((u) => gi.parentOf(u) === holder), holder, topHalf ? 'above' : 'below');
}

/**
 * Bring forward / send backward / to front / to back among the SIBLINGS of each picked unit (a piece in a group moves among
 * the group's children; a sibling group is one block). Replaces `layerOps.restackSelection`, whose wholesale
 * `d.layers = [...]` would break the group rule. Undo label `Bring forward` / `Send backward` as ever. Nothing to move is no
 * step; a member already at the end of its group says `Already at the front of “Sleigh”` (a loose piece stays silent, as it did).
 */
export function restackWithinParent(ids: readonly ID[], how: RestackHow): OpResult {
  if (!ids.length) return NOTHING;
  const project = st().project;
  const run = (d: Draft<Project>) => applyRestackWithinParent(d, ids, how);
  const r = rehearse(project, run);
  if (!r.changed) {
    const b = r.result.blocked;
    if (b && b.parentId !== null) {
      const message = `Already at the ${b.end} of ${quoted(nameOf(project, b.parentId))}`;
      say(message);
      return { ok: true, changed: false, message };
    }
    return NOTHING;
  }
  commit(how === 1 || how === 'top' ? 'Bring forward' : 'Send backward', run);
  return { ok: true, changed: true };
}

// ---------------------------------------------------------------------------
// Rename, hide, lock
// ---------------------------------------------------------------------------

/** Renames a group (trimmed, clipped to 80 characters; an empty name restores "Group N"). Undo label `Rename group`. */
export function renameGroup(id: ID, name: string): OpResult & { name?: string } {
  const project = st().project;
  const run = (d: Draft<Project>) => applyRename(d, id, name);
  const r = rehearse(project, run);
  if (!r.result.ok) return refuse(r.result.reason);
  if (!r.changed) return { ok: true, changed: false, name: r.result.name };
  commit('Rename group', run);
  return { ok: true, changed: true, name: r.result.name };
}

const FLAG_WORDS = {
  visible: { on: { label: 'Show', past: 'Showed' }, off: { label: 'Hide', past: 'Hid' } },
  locked: { on: { label: 'Lock', past: 'Locked' }, off: { label: 'Unlock', past: 'Unlocked' } },
} as const;

/**
 * Sets the eye or lock of units in ONE step. A group id sets the group's own flag (no layer object changes; showing a group
 * never reveals what was hidden by hand); a piece id sets the piece's own flag. `groupsOnly` ignores piece ids.
 * Labels: `Hide group “Sleigh”` / `Show group ...` / `Lock group ...` / `Unlock group ...` / `Hide 2 groups`; pieces alone keep
 * `Hide` / `Show` / `Lock` / `Unlock` (or the caller's `label`). Status: `Hid “Sleigh” (4 pieces)`.
 */
function setUnitsFlag(ids: readonly ID[], key: 'visible' | 'locked', value: boolean, opts: { groupsOnly?: boolean; label?: string } = {}): OpResult {
  const project = st().project;
  const gi = groupIndex(project);
  const wanted = unique(ids);
  const groups = wanted.filter((id) => gi.group(id) !== undefined);
  const layerIds = new Set(project.layers.map((l) => l.id));
  const pieces = new Set(opts.groupsOnly ? [] : wanted.filter((id) => !gi.group(id) && layerIds.has(id)));
  if (!groups.length && !pieces.size) return NOTHING;
  const run = (d: Draft<Project>) => {
    const g = key === 'visible' ? applySetVisible(d, groups, value) : applySetLocked(d, groups, value);
    let own = 0;
    if (pieces.size) {
      for (const l of d.layers) {
        if (!pieces.has(l.id) || l[key] === value) continue;
        l[key] = value;
        own++;
      }
    }
    return { g, own };
  };
  const r = rehearse(project, run);
  if (!r.changed) return NOTHING;
  const { g, own } = r.result;
  const word = FLAG_WORDS[key][value ? 'on' : 'off'];
  let label: string;
  let message: string | undefined;
  if (own === 0) {
    label = g.changed.length === 1 ? `${word.label} group ${quoted(nameOf(project, g.changed[0]))}` : `${word.label} ${count(g.changed.length, 'group')}`;
  } else label = opts.label ?? word.label;
  if (g.changed.length) {
    const what = g.changed.length === 1 ? quoted(nameOf(project, g.changed[0])) : count(g.changed.length, 'group');
    message = own === 0 ? `${word.past} ${what} (${count(g.pieces, 'piece')})` : `${word.past} ${what} and ${count(own, 'piece')}`;
  }
  commit(label, run);
  if (message) say(message);
  return { ok: true, changed: true, message };
}

/** Shows or hides groups (their own eye). */
export const setGroupVisible = (ids: readonly ID[], visible: boolean): OpResult => setUnitsFlag(ids, 'visible', visible, { groupsOnly: true });
/** Locks or unlocks groups (their own lock). */
export const setGroupLocked = (ids: readonly ID[], locked: boolean): OpResult => setUnitsFlag(ids, 'locked', locked, { groupsOnly: true });

/** The eye of a group row: hides it when it is shown, shows it when it is hidden. */
export function toggleGroupVisible(id: ID): OpResult {
  const g = groupIndex(st().project).group(id);
  return g ? setGroupVisible([id], !g.visible) : refuse(GROUP_MESSAGES.notThere);
}

/** The lock of a group row. */
export function toggleGroupLocked(id: ID): OpResult {
  const g = groupIndex(st().project).group(id);
  return g ? setGroupLocked([id], !g.locked) : refuse(GROUP_MESSAGES.notThere);
}

/**
 * Hide / show units in one step: a group id sets the group's own eye, a piece id the piece's own (the menus and Properties
 * act on `selectionUnits(project, selection)`, amendment G5). `label` replaces the default for piece-only picks (e.g. `Show all`).
 */
export const setUnitsVisible = (ids: readonly ID[], visible: boolean, label?: string): OpResult => setUnitsFlag(ids, 'visible', visible, { label });
/** Lock / unlock units in one step (see `setUnitsVisible`). */
export const setUnitsLocked = (ids: readonly ID[], locked: boolean, label?: string): OpResult => setUnitsFlag(ids, 'locked', locked, { label });

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

/**
 * The line for a refused delete: `Nothing was deleted: “Star” is locked — unlock it first`, or with more
 * (`“Star” and 2 more pieces are locked — unlock them first`).
 */
export function lockedDeleteMessage(project: Project, locked: readonly ID[]): string {
  const first = quoted(nameOf(project, locked[0]));
  if (locked.length === 1) return `Nothing was deleted: ${first} is locked — unlock it first`;
  const more = locked.length - 1;
  return `Nothing was deleted: ${first} and ${more} more ${more === 1 ? 'piece is' : 'pieces are'} locked — unlock ${more === 1 ? 'both' : 'them'} first`;
}

export interface DeleteOutcome extends OpResult {
  /** Pieces that were removed, bottom to top: report each to the desk when it exists (none for the group itself). */
  removed: ID[];
  /** Picked pieces that stayed because they are locked (alone or through their group). */
  keptLocked: ID[];
}

/**
 * Deletes what is picked, in one step. A picked group (all its pieces picked) goes with its unlocked pieces; locked pieces
 * stay where they are, in their group (amendment G3). Undo label `Delete group “Sleigh”` / `Delete 2 groups`; any other pick
 * keeps `Delete`. Status: `Deleted “Sleigh” and its 4 pieces — Ctrl+Z brings them back`, `Deleted 3 pieces; 1 locked piece
 * stayed`; a pick without groups keeps today's `Deleted 3 pieces` / `Locked pieces cannot be deleted (unlock them first)`.
 * (The desk: every id of `removed` is one scrap; no desk exists yet, so nothing is reported.)
 *
 * REPLACED (owner answer layers-delete-locked): a pick that holds a locked piece, alone or through a locked group, is refused
 * whole: nothing changes, no undo step, the line names the locked piece (`lockedDeleteMessage`). The "locked pieces stay"
 * wording above is history.
 */
export function deletePicked(): DeleteOutcome {
  const { project, selection } = st();
  const empty: DeleteOutcome = { ok: true, changed: false, removed: [], keptLocked: [] };
  if (!selection.length) return empty;
  const gi = groupIndex(project);
  const run = (d: Draft<Project>) => applyDeleteGroups(d, selection);
  const r = rehearse(project, run);
  const { removed, keptLocked, groupsRemoved } = r.result;
  // Owner answer layers-delete-locked: a pick that holds a locked piece (alone or through a locked group) is refused whole.
  // Nothing changes and no undo step is made; the line names the first locked piece.
  if (keptLocked.length) {
    const out = refuse(lockedDeleteMessage(project, keptLocked));
    return { ...out, removed: [], keptLocked };
  }
  if (!removed.length) return empty;
  const units = selectionUnits(project, selection);
  const pickedGroups = units.filter((u) => gi.group(u) !== undefined);
  const onlyGroups = pickedGroups.length > 0 && pickedGroups.length === units.length;
  const label = !onlyGroups ? 'Delete' : pickedGroups.length === 1 ? `Delete group ${quoted(nameOf(project, pickedGroups[0]))}` : `Delete ${count(pickedGroups.length, 'group')}`;
  const involvesGroup = pickedGroups.length > 0 || selection.some((id) => gi.parentOf(id) !== undefined);
  let message: string;
  if (!involvesGroup) message = `Deleted ${count(removed.length, 'piece')}`; // (a flat pick: today's line)
  else if (units.length === 1 && pickedGroups.length === 1 && groupsRemoved.includes(pickedGroups[0]) && !keptLocked.length) {
    message = `Deleted ${quoted(nameOf(project, pickedGroups[0]))} and its ${count(removed.length, 'piece')} — Ctrl+Z brings ${removed.length === 1 ? 'it' : 'them'} back`;
  } else {
    message = `Deleted ${count(removed.length, 'piece')}`;
    if (keptLocked.length) message += `; ${count(keptLocked.length, 'locked piece')} stayed`;
  }
  commit(label, run);
  const gone = new Set(removed);
  st().select(st().selection.filter((id) => !gone.has(id)));
  say(message);
  return { ok: true, changed: true, message, removed, keptLocked };
}

// ---------------------------------------------------------------------------
// Duplicate, copy, paste
// ---------------------------------------------------------------------------

export interface DuplicateOutcome extends OpResult {
  /** The new pieces, bottom to top (they are picked now). */
  clones: ID[];
  /** The new groups. */
  groups: ID[];
}

/** The marks of the post are the card's own, not a thing on it: a card has been on one trip, so they are never copied. */
const copiable = (p: Project, ids: readonly ID[]): ID[] => ids.filter((id) => !p.layers.some((l) => l.id === id && l.kind === 'craft' && l.craft === 'post'));
const NOT_COPIED = 'The marks of the post belong to the card: they are not copied';

/**
 * Duplicates what is picked and picks the copies. A whole picked group is cloned as a new group ("Sleigh copy", fresh ids,
 * unlocked) as a block directly above the original; a loose piece is cloned directly above its original and joins the
 * original's group. `cloner` makes one copy of a piece (the caller's `cloneLayer`: fresh id and seed, offset, unlocked); it
 * is called once per piece in z order, exactly as the flat duplicate always did, so seeded ids do not shift (G8).
 * Undo label `Duplicate` / `Duplicate group “Sleigh”` / `Duplicate 2 groups`; status `Duplicated 3 pieces`.
 * (An Alt-drag copy renames the step to `Copy by dragging` with `continueLastStep`, as before.)
 */
export function duplicatePicked(cloner: LayerCloner): DuplicateOutcome {
  const { project } = st();
  const none: DuplicateOutcome = { ok: true, changed: false, clones: [], groups: [] };
  const selection = copiable(project, st().selection);
  if (!selection.length) return st().selection.length ? { ...refuse(NOT_COPIED), clones: [], groups: [] } : none;
  const plan = planDuplicate(project, selection, cloner);
  if (!plan.ok) return { ...refuse(plan.reason), clones: [], groups: [] };
  const run = (d: Draft<Project>) => applyDuplicate(d, plan);
  const r = rehearse(project, run);
  if (!r.result.ok) return { ...refuse(r.result.reason), clones: [], groups: [] };
  if (!r.changed) return none;
  const gi = groupIndex(project);
  const pickedGroups = plan.units.filter((u) => gi.group(u) !== undefined);
  const onlyGroups = pickedGroups.length > 0 && pickedGroups.length === plan.units.length;
  const label = !onlyGroups ? 'Duplicate' : pickedGroups.length === 1 ? `Duplicate group ${quoted(nameOf(project, pickedGroups[0]))}` : `Duplicate ${count(pickedGroups.length, 'group')}`;
  commit(label, run);
  const { clones, groups } = r.result;
  st().select(clones);
  const message = `Duplicated ${count(clones.length, 'piece')}`;
  say(message);
  return { ok: true, changed: true, message, clones, groups };
}

/**
 * Copy (or cut) the picked pieces to a clipboard payload the caller keeps: the pieces (deep copies) and the groups whose
 * pieces are ALL copied (a partly copied group pastes as loose pieces). Status `Copied 3 pieces` / `Cut 3 pieces` (a cut
 * deletes with `deletePicked`'s rules first; the line says Cut). Null when nothing is picked.
 */
export function copyPicked(cut = false): OpResult & { clipboard: Clipboard | null } {
  const { project } = st();
  const selection = copiable(project, st().selection);
  if (!selection.length) return st().selection.length ? { ...refuse(NOT_COPIED), clipboard: null } : { ok: true, changed: false, clipboard: null };
  const clipboard = clipboardFor(project, selection);
  if (!clipboard.layers.length) return { ok: true, changed: false, clipboard: null };
  if (cut) asCut(deletePicked);
  const message = `${cut ? 'Cut' : 'Copied'} ${count(clipboard.layers.length, 'piece')}`;
  say(message);
  return { ok: true, changed: cut, message, clipboard };
}

export interface PasteOutcome extends OpResult {
  /** The pasted pieces, bottom to top (they are picked now). */
  pasted: ID[];
  /** The new groups. */
  groups: ID[];
  /** Each piece of the clipboard -> its copy on the card. */
  copies?: ReadonlyMap<ID, ID>;
  /** The clipboard for the NEXT paste (the pasted pieces, so it lands a bit further along). */
  clipboard: Clipboard | null;
}

/**
 * Pastes a clipboard payload as a block on top of the card: its whole groups come back as new groups ("Sleigh copy"), a group
 * that was only partly copied pastes loose. `cloner` makes the copies (new ids, offset); `adjust` may move the copied layers
 * before they land (paste at the pointer: centre them on a point) and must not change their ids. Undo label `Paste`; status
 * `Pasted 3 pieces`. Nothing in the result shares a reference with the clipboard.
 */
export function pasteClipboard(clip: Clipboard, cloner: LayerCloner, adjust?: (copies: Layer[]) => Layer[]): PasteOutcome {
  const project = st().project;
  const none: PasteOutcome = { ok: true, changed: false, pasted: [], groups: [], clipboard: null };
  const planned = planPaste(project, clip, cloner);
  if (!planned.ok) return { ...refuse(planned.reason), pasted: [], groups: [], clipboard: null };
  let plan: PastePlan = planned;
  if (adjust) {
    const moved = adjust(planned.layers.map((x) => x.layer));
    plan = { ...planned, layers: planned.layers.map((x, i) => ({ from: x.from, layer: moved[i] ?? x.layer })) };
  }
  const run = (d: Draft<Project>) => applyPaste(d, plan);
  const r = rehearse(project, run);
  if (!r.result.ok) return { ...refuse(r.result.reason), pasted: [], groups: [], clipboard: null };
  if (!r.changed) return none;
  commit('Paste', run);
  const { pasted, groups } = r.result;
  st().select(pasted);
  const message = `Pasted ${count(pasted.length, 'piece')}`;
  say(message);
  const copies = new Map(plan.layers.map((x) => [x.from, x.layer.id] as const)), to = (id: ID): ID => copies.get(id) ?? id;
  const next = clipboardFor(st().project, pasted);
  // (the glitter of a pasted photo is laid after this: the next paste takes it from this clipboard)
  if (clip.spots) next.spots = new Map([...clip.spots].map(([of, { glue, glitter }]) => [to(of), { glue: { ...glue, id: to(glue.id) }, glitter: { ...glitter, id: to(glitter.id) } }]));
  return { ok: true, changed: true, message, pasted, groups, copies, clipboard: next };
}

// ---------------------------------------------------------------------------
// Flip
// ---------------------------------------------------------------------------

export interface FlipOutcome extends OpResult {
  flipped: ID[];
}

/** "2 locked pieces stayed" for a move that left locked pieces where they are (amendment G3). */
export function lockedStayedMessage(n: number): string {
  return `${count(n, 'locked piece')} stayed`;
}

/**
 * The point the last flip or turn went about, kept for as long as the pieces stay exactly as it left them. The canvas
 * measures the point from the drawn outlines, and that is not a function of the card alone: a piece that was just scaled
 * is still drawn with its old cut until the new one lands (the box centre then moves by pixels), and the box of turned
 * pieces does not turn with them. Going back about a freshly measured point would leave the pieces shifted.
 */
export function lastPivot<T>(): { recall(ids: readonly ID[]): T | null; keep(ids: readonly ID[], at: T): void } {
  let last: { pose: string; at: T } | null = null;
  // (rounded: going there and back again is exact only to rounding)
  const pose = (ids: readonly ID[]): string => {
    const want = new Set(ids);
    return JSON.stringify(st().project.layers.filter((l) => want.has(l.id)), (_k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
  };
  return {
    recall: (ids) => (last && last.pose === pose(ids) ? last.at : null),
    keep: (ids, at) => void (last = { pose: pose(ids), at }),
  };
}

const flipLine = lastPivot<number>();

/**
 * Mirrors the picked pieces left-right about the vertical line x = `cx`: the centre of the picked box, which the CANVAS
 * measures from the members that have geometry (null or not a number = none has: the line `Show the group to move it`).
 * Every effectively unlocked piece flips, hidden ones too; locked ones stay (`2 locked pieces stayed`); a locked group does not
 * move (`“Sleigh” is locked — unlock it to move it`). Undo label `Flip group “Sleigh”` for one picked group, else `Flip 3
 * pieces`; status `Flipped “Sleigh”` / `Flipped 3 pieces`. Flipping twice returns the originals within 1e-9: flipping
 * again what was just flipped goes about the same line, whatever `cx` the canvas measures by then (`lastPivot`).
 */
export function flipPicked(cx: number | null): FlipOutcome {
  const { project, selection } = st();
  if (!selection.length) return { ok: true, changed: false, flipped: [] };
  if (cx === null || !Number.isFinite(cx)) return { ...refuse(OP_MESSAGES.showToMove), flipped: [] };
  const gi = groupIndex(project);
  const units = selectionUnits(project, selection);
  const run = (d: Draft<Project>) => applyFlip(d, selection, cx);
  const r = rehearse(project, run);
  const { flipped, skippedLocked } = r.result;
  const single = units.length === 1 && gi.group(units[0]) !== undefined ? units[0] : null;
  if (!flipped.length) {
    if (!skippedLocked.length) return { ok: true, changed: false, flipped };
    const lockedGroup = single !== null && (gi.group(single)!.locked || gi.lockedByGroup(single));
    const out = refuse(lockedGroup ? `${quoted(nameOf(project, single!))} is locked — unlock it to move it` : lockedStayedMessage(skippedLocked.length));
    return { ...out, flipped };
  }
  const line = flipLine.recall(flipped) ?? cx;
  commit(single !== null ? `Flip group ${quoted(nameOf(project, single))}` : `Flip ${count(flipped.length, 'piece')}`, (d) => applyFlip(d, selection, line));
  flipLine.keep(flipped, line);
  const message = skippedLocked.length ? lockedStayedMessage(skippedLocked.length) : single !== null ? `Flipped ${quoted(nameOf(project, single))}` : `Flipped ${count(flipped.length, 'piece')}`;
  say(message);
  return { ok: true, changed: true, message, flipped };
}
