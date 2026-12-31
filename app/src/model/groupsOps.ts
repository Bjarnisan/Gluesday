/**
 * Layer groups: the pure draft mutators. Each state operation wraps one of these in a single `updateProject` call, so one
 * user action is one undo step. They import nothing from state/ or ui/.
 *
 * Rules every operation follows:
 *  - It computes the new state from a SNAPSHOT of the draft (`current`), never from the draft's proxies, and writes only
 *    what changed. Untouched parts keep their identity (layer objects, the `groups` object, the `layers` array), so a
 *    membership change moves no layer object and immer sees nothing else to copy.
 *  - It builds a valid state by construction (the deliberate Group gathers, everything else edits a forest of nodes and
 *    flattens it); it never relies on the repair in groupsHeal.ts.
 *  - It never mints a random id. Ids that must be new (a group id, the copies of a duplicate or paste) are minted by the
 *    caller OUTSIDE the recipe: `newGroupId` for a group, and the `plan*` functions for copies (they run on the committed
 *    project, outside `updateProject`, and the recipe only applies their result). So a recipe is replay-safe.
 *  - It returns a result object (ids, counts, or a plain refusal reason) the state layer turns into undo labels and
 *    status lines. A refusal changes nothing.
 *
 * Whenever the order of pieces matters, "above" means higher in the stack (later in `layers`).
 */
import { current, isDraft, type Draft } from 'immer';
import {
  MAX_GROUP_DEPTH,
  buildForest,
  clipGroupName,
  copyGroupName,
  deepMembers,
  flattenForest,
  forestParents,
  groupIndex,
  isSafeId,
  newGroupIds,
  nextGroupName,
  piecesOf,
  pruneForest,
  pruneGroups,
  sameGroupSet,
  sameLayerArray,
  selectionUnits,
  type Forest,
  type Group,
  type GroupIndex,
  type GroupSet,
} from './groups';
import { pairsOn, type MadePair } from '../glitter/spots/record';
import { relinearise } from './groupsHeal';
import { ownMechanisms } from '../mech/tag';
import type { ID, Layer, Project, Vec2 } from './types';

// ---------------------------------------------------------------------------
// Results and words
// ---------------------------------------------------------------------------

/** A plain reason the operation changed nothing. */
export interface Refusal {
  ok: false;
  reason: string;
}

export const GROUP_MESSAGES = {
  pickTwo: 'Pick two or more pieces to group them',
  alreadyGroup: 'It is already a group',
  insideItself: 'A group cannot go inside itself',
  noGroup: 'There is no group to ungroup',
  notThere: 'That group is not there any more',
  noTarget: 'That place is not there any more',
  intoPiece: 'Pieces go into a group, not into another piece',
  nothingPicked: 'Nothing is picked',
  idInUse: 'That group id is already in use',
  clash: 'Those copies clash with pieces that are already on the card',
  nothingToPaste: 'There is nothing to paste',
} as const;

/** The refusal for nesting deeper than the limit. */
export function depthMessage(maxDepth: number): string {
  return maxDepth <= 1 ? 'Groups cannot go inside groups yet. Ungroup first.' : `Groups can go ${maxDepth} deep — ungroup one first`;
}

const refuse = (reason: string): Refusal => ({ ok: false, reason });

// ---------------------------------------------------------------------------
// Plumbing
// ---------------------------------------------------------------------------

/** The plain current state of a draft (the committed base when nothing was edited yet), or the object itself when not a draft. */
function snap(d: Draft<Project>): Project {
  return isDraft(d) ? current<Project>(d) : (d as Project);
}

/**
 * Writes a computed state into the draft, touching only what differs. Layer OBJECTS are never rewritten here: a wholesale
 * `d.layers = ...` is the pattern that broke contiguity, and this one only reorders or replaces the objects the caller
 * built (the rest are the very base objects).
 */
function write(d: Draft<Project>, p: Project, layers: Layer[], groups: GroupSet | undefined): void {
  if (!sameLayerArray(layers, p.layers)) d.layers = layers as Draft<Layer>[];
  if (!sameGroupSet(groups, p.groups)) {
    if (groups) d.groups = groups as Draft<GroupSet>;
    else delete d.groups;
  }
}

const unique = <T>(a: readonly T[]): T[] => [...new Set(a)];
const hasOwn = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** The layers in the given piece order (patched objects replace the originals); the very same array when nothing changed. */
function layersFrom(p: Project, order: readonly ID[], patch?: ReadonlyMap<ID, Layer>): Layer[] {
  const byId = new Map<ID, Layer>();
  for (const l of p.layers) byId.set(l.id, l);
  const out = order.map((id) => patch?.get(id) ?? byId.get(id)!);
  return sameLayerArray(out, p.layers) ? p.layers : out;
}

/** The set a forest describes: the groups of `list` that still hold something, with the forest's parent record. */
function setFrom(list: readonly Group[], f: Forest): GroupSet | undefined {
  const kept = list.filter((g) => f.kids.has(g.id));
  return kept.length ? { v: 1, list: kept, parent: forestParents(f) } : undefined;
}

/** How many group levels a unit adds below itself: 0 for a piece, 1 for a group of pieces, 2 for a group of groups ... */
function spanOf(p: Project, gi: GroupIndex, unit: ID): number {
  if (!gi.group(unit)) return 0;
  const du = gi.depthOf(unit);
  let max = 0;
  for (const m of piecesOf(p, unit)) max = Math.max(max, gi.depthOf(m) - du);
  return max;
}

const holder = (f: Forest, parent: ID | null | undefined): ID[] => (parent == null ? f.root : f.kids.get(parent)!);

// ---------------------------------------------------------------------------
// Group
// ---------------------------------------------------------------------------

export interface GroupResult {
  ok: true;
  groupId: ID;
  /** The default name it got ("Group N"). */
  name: string;
  /** What was grouped: the units (piece ids and the ids of whole groups), bottom to top. */
  units: ID[];
  /** Every piece now in the group, bottom to top. */
  pieces: ID[];
  /** true when `layers` was not touched (the picked pieces already sat together). false: pieces between them dropped below the group. */
  contiguous: boolean;
}

/**
 * Groups the picked pieces under the group id `groupId` (from `newGroupId`, minted by the caller). The new group takes the
 * place of the TOPMOST picked unit (a piece or a whole group), in that unit's holding group; the other units are pulled
 * adjacent below it, order kept, and leave their old groups (a group left empty vanishes). Pieces that were between them
 * drop below the new group. The only operation that can change a render.
 * Refused: fewer than two units, a selection that already is exactly one group, and anything that would nest deeper than
 * `maxDepth` (a whole group as a unit, or pieces that already sit inside a group, while groups cannot hold groups).
 */
export function applyGroup(d: Draft<Project>, pieceIds: readonly ID[], groupId: ID, maxDepth: number = MAX_GROUP_DEPTH): GroupResult | Refusal {
  const p = snap(d);
  const gi = groupIndex(p);
  if (!isSafeId(groupId) || gi.group(groupId) || p.layers.some((l) => l.id === groupId)) return refuse(GROUP_MESSAGES.idInUse);
  const units = selectionUnits(p, pieceIds.filter(isSafeId));
  if (units.length < 2) return refuse(units.length === 1 && gi.group(units[0]) ? GROUP_MESSAGES.alreadyGroup : GROUP_MESSAGES.pickTwo);
  const top = units[units.length - 1];
  let deepest = 0;
  for (const u of units) deepest = Math.max(deepest, spanOf(p, gi, u));
  if (gi.depthOf(top) + 1 + deepest > maxDepth) return refuse(depthMessage(maxDepth));

  const name = nextGroupName(p);
  const par = new Map<ID, ID>();
  if (p.groups) for (const k of Object.keys(p.groups.parent)) par.set(k, p.groups.parent[k]);
  const topHolder = par.get(top);
  for (const u of units) par.set(u, groupId);
  if (topHolder !== undefined) par.set(groupId, topHolder);
  const parent: Record<ID, ID> = {};
  for (const [k, v] of par) parent[k] = v;
  // (no group can be left empty: a group that lost a unit still has the pieces nobody picked, or it would have been a unit itself)
  const grown: GroupSet = { v: 1, list: [...(p.groups?.list ?? []), { id: groupId, name, visible: true, locked: false }], parent };
  const layers = relinearise(p.layers, grown);
  write(d, p, layers, grown);

  const picked = new Set<ID>();
  for (const u of units) for (const x of piecesOf(p, u)) picked.add(x);
  return {
    ok: true,
    groupId,
    name,
    units,
    pieces: layers.filter((l) => picked.has(l.id)).map((l) => l.id),
    contiguous: layers === p.layers,
  };
}

// ---------------------------------------------------------------------------
// Ungroup
// ---------------------------------------------------------------------------

export interface UngroupResult {
  ok: true;
  /** The groups that were dissolved (outermost first). */
  dissolved: ID[];
  /** Every piece that was inside them, bottom to top (what stays picked). */
  freedPieces: ID[];
  /** Their direct children (pieces and groups), bottom to top. */
  freedChildren: ID[];
  /** Children that took on the dissolved group's hidden or locked state so nothing appears or becomes movable by surprise. */
  baked: ID[];
}

/**
 * Dissolves the given groups, ONE level each: their direct children take the group's place in the same order, so `layers`
 * keeps its order. The dissolved group's own hidden and locked flags are baked into its direct children first (a piece gets
 * visible = false / locked = true, a child group gets the same group flag), so ungrouping never changes a look. Ids that are
 * not groups are ignored.
 */
export function applyUngroup(d: Draft<Project>, groupIds: readonly ID[]): UngroupResult | Refusal {
  const p = snap(d);
  const gi = groupIndex(p);
  const kids = buildForest(p).kids; // (a group that holds a piece has an entry; ids that are pieces or unknown have none)
  const targets = unique(groupIds).filter((id) => kids.has(id));
  if (!targets.length || !p.groups) return refuse(GROUP_MESSAGES.noGroup);
  // outermost first, so the state a dissolved group bakes into a child group is baked on again when that one dissolves
  targets.sort((a, b) => gi.depthOf(a) - gi.depthOf(b));
  const par = new Map<ID, ID>();
  for (const k of Object.keys(p.groups.parent)) par.set(k, p.groups.parent[k]);
  const groupPatch = new Map<ID, Group>();
  const layerPatch = new Map<ID, Layer>();
  const layerOf = new Map<ID, Layer>();
  for (const l of p.layers) layerOf.set(l.id, l);
  const baked: ID[] = [];
  const freedChildren: ID[] = [];

  for (const gid of targets) {
    const g = groupPatch.get(gid) ?? gi.group(gid)!;
    const children = kids.get(gid) ?? [];
    for (const c of children) {
      freedChildren.push(c);
      const cg = gi.group(c) ? (groupPatch.get(c) ?? gi.group(c)!) : undefined;
      if (cg) {
        if ((!g.visible && cg.visible) || (g.locked && !cg.locked)) {
          groupPatch.set(c, { ...cg, visible: cg.visible && g.visible, locked: cg.locked || g.locked });
          baked.push(c);
        }
      } else {
        const l = layerPatch.get(c) ?? layerOf.get(c)!;
        if ((!g.visible && l.visible) || (g.locked && !l.locked)) {
          layerPatch.set(c, { ...l, visible: l.visible && g.visible, locked: l.locked || g.locked } as Layer);
          baked.push(c);
        }
      }
    }
    const up = par.get(gid);
    par.delete(gid);
    for (const c of children) {
      if (up === undefined) par.delete(c);
      else par.set(c, up);
    }
  }

  const gone = new Set(targets);
  const list = p.groups.list.filter((g) => !gone.has(g.id)).map((g) => groupPatch.get(g.id) ?? g);
  const parent: Record<ID, ID> = {};
  for (const [k, v] of par) parent[k] = v;
  const set: GroupSet | undefined = list.length ? { v: 1, list, parent } : undefined;
  const layers = layerPatch.size ? p.layers.map((l) => layerPatch.get(l.id) ?? l) : p.layers;
  write(d, p, layers, set);

  const freed = new Set<ID>();
  for (const gid of targets) for (const x of piecesOf(p, gid)) freed.add(x);
  const at = new Map<ID, number>();
  p.layers.forEach((l, i) => at.set(l.id, i));
  const firstOf = (id: ID): number => Math.min(...piecesOf(p, id).map((x) => at.get(x)!));
  return {
    ok: true,
    dissolved: targets,
    freedPieces: p.layers.filter((l) => freed.has(l.id)).map((l) => l.id),
    freedChildren: freedChildren.sort((a, b) => firstOf(a) - firstOf(b)),
    baked,
  };
}

// ---------------------------------------------------------------------------
// Move relative (drag in the list, put in / take out)
// ---------------------------------------------------------------------------

export type MoveWhere = 'above' | 'below' | 'into';

export interface MoveResult {
  ok: true;
  /** false: the nodes were already there (nothing was written). */
  changed: boolean;
  /** The units that moved (a piece id, or the id of a whole group), bottom to top. */
  moved: ID[];
  /** The group the first unit came from, and the one it went to (null = the top level). */
  from: ID | null;
  to: ID | null;
  /** Units that left a hidden or locked group and took that state on, so nothing appeared or became movable by surprise. */
  baked: ID[];
  /** Units that entered a hidden (or locked) group and are now hidden (or locked) with it. */
  nowHidden: ID[];
  nowLocked: ID[];
  /** Groups the move left empty. */
  removedGroups: ID[];
}

/**
 * Moves nodes (pieces or groups; a group moves as a block with everything in it) next to or into another node:
 * 'above' / 'below' put them just above / below `targetId` in ITS holding group, 'into' puts them at the top of the group
 * `targetId`. `targetId` null means the top level: 'above' = on top of everything, 'below' = behind everything. A node that
 * leaves a hidden or locked group takes that state on (baked into its own flag); one that enters such a group simply
 * inherits it. A group left empty vanishes.
 * Refused: a group into itself or into one of its own groups, 'into' a piece, anything that would nest deeper than `maxDepth`.
 */
export function applyMoveRelative(
  d: Draft<Project>,
  nodeIds: readonly ID[],
  targetId: ID | null,
  where: MoveWhere,
  maxDepth: number = MAX_GROUP_DEPTH,
): MoveResult | Refusal {
  const p = snap(d);
  const gi = groupIndex(p);
  const f = buildForest(p);
  const layerIds = new Set<ID>();
  for (const l of p.layers) layerIds.add(l.id);
  const isNode = (id: ID): boolean => layerIds.has(id) || f.kids.has(id);
  const rank = new Map<ID, number>();
  const numberNodes = (ids: readonly ID[]): void => {
    for (const id of ids) {
      rank.set(id, rank.size);
      const k = f.kids.get(id);
      if (k) numberNodes(k);
    }
  };
  numberNodes(f.root);

  const asked = new Set(unique(nodeIds).filter((id) => isSafeId(id) && isNode(id)));
  // a node inside another moved group goes along with it
  const units = [...asked].filter((id) => !gi.ancestors(id).some((a) => asked.has(a))).sort((a, b) => rank.get(a)! - rank.get(b)!);
  const nothing = (): MoveResult => ({ ok: true, changed: false, moved: [], from: null, to: null, baked: [], nowHidden: [], nowLocked: [], removedGroups: [] });
  if (!units.length) return nothing();
  if (targetId !== null && !isNode(targetId)) return refuse(GROUP_MESSAGES.noTarget);
  if (targetId !== null && units.some((u) => gi.group(u) && (u === targetId ? where === 'into' : gi.ancestors(targetId).includes(u)))) {
    return refuse(GROUP_MESSAGES.insideItself);
  }
  if (targetId !== null && units.includes(targetId)) return nothing(); // dropped on itself: nothing to do
  if (where === 'into' && targetId !== null && !f.kids.has(targetId)) return refuse(GROUP_MESSAGES.intoPiece);

  const destParent: ID | null = targetId === null ? null : where === 'into' ? targetId : (gi.parentOf(targetId) ?? null);
  const destDepth = destParent === null ? 0 : gi.depthOf(destParent) + 1;
  for (const u of units) if (destDepth + spanOf(p, gi, u) > maxDepth) return refuse(depthMessage(maxDepth));

  const oldHidden = units.map((u) => gi.hiddenByGroup(u));
  const oldLocked = units.map((u) => gi.lockedByGroup(u));
  const from = gi.parentOf(units[0]) ?? null;
  for (const u of units) {
    const list = holder(f, gi.parentOf(u));
    list.splice(list.indexOf(u), 1);
  }
  const dest = holder(f, destParent);
  let at: number;
  if (targetId === null) at = where === 'below' ? 0 : dest.length;
  else if (where === 'into') at = dest.length;
  else at = dest.indexOf(targetId) + (where === 'above' ? 1 : 0);
  dest.splice(at, 0, ...units);
  const removedGroups = pruneForest(f);

  // inherited state before and after: leaving bakes it into the unit's own flag, entering needs nothing stored
  const newHidden = destParent !== null && (!gi.group(destParent)!.visible || gi.hiddenByGroup(destParent));
  const newLocked = destParent !== null && (gi.group(destParent)!.locked || gi.lockedByGroup(destParent));
  const layerPatch = new Map<ID, Layer>();
  const groupPatch = new Map<ID, Group>();
  const baked: ID[] = [];
  const nowHidden: ID[] = [];
  const nowLocked: ID[] = [];
  const layerOf = new Map<ID, Layer>();
  for (const l of p.layers) layerOf.set(l.id, l);
  units.forEach((u, i) => {
    const g = gi.group(u);
    const l = g ? undefined : layerOf.get(u)!;
    const ownVisible = g ? g.visible : l!.visible;
    const ownLocked = g ? g.locked : l!.locked;
    const hide = oldHidden[i] && !newHidden && ownVisible;
    const lock = oldLocked[i] && !newLocked && !ownLocked;
    if (hide || lock) {
      baked.push(u);
      if (g) groupPatch.set(u, { ...g, visible: hide ? false : g.visible, locked: lock ? true : g.locked });
      else layerPatch.set(u, { ...l!, visible: hide ? false : l!.visible, locked: lock ? true : l!.locked } as Layer);
    }
    if (!oldHidden[i] && newHidden && ownVisible) nowHidden.push(u);
    if (!oldLocked[i] && newLocked && !ownLocked) nowLocked.push(u);
  });

  const layers = layersFrom(p, flattenForest(f), layerPatch);
  const set = setFrom((p.groups?.list ?? []).map((g) => groupPatch.get(g.id) ?? g), f);
  const changed = !(sameLayerArray(layers, p.layers) && sameGroupSet(set, p.groups));
  if (changed) write(d, p, layers, set);
  return { ok: true, changed, moved: units, from, to: destParent, baked, nowHidden, nowLocked, removedGroups };
}

// ---------------------------------------------------------------------------
// Restack
// ---------------------------------------------------------------------------

export type RestackHow = 1 | -1 | 'top' | 'bottom';

export interface RestackResult {
  ok: true;
  changed: boolean;
  /** The units that were asked to move, bottom to top. */
  moved: ID[];
  /** Set when nothing could move: the holding group (null = the top level) and which end the units already sit at. */
  blocked?: { parentId: ID | null; end: 'front' | 'back' };
}

/** One list of siblings restacked like `layerOps.restackSelection` always did for loose pieces (a sibling group is one block). */
function restackList(list: readonly ID[], sel: ReadonlySet<ID>, how: RestackHow): ID[] {
  if (how === 'top' || how === 'bottom') {
    const picked = list.filter((x) => sel.has(x));
    const rest = list.filter((x) => !sel.has(x));
    return how === 'top' ? [...rest, ...picked] : [...picked, ...rest];
  }
  const a = list.slice();
  if (how === 1) {
    for (let i = a.length - 2; i >= 0; i--) {
      if (sel.has(a[i]) && !sel.has(a[i + 1])) [a[i], a[i + 1]] = [a[i + 1], a[i]];
    }
  } else {
    for (let i = 1; i < a.length; i++) {
      if (sel.has(a[i]) && !sel.has(a[i - 1])) [a[i], a[i - 1]] = [a[i - 1], a[i]];
    }
  }
  return a;
}

/**
 * Bring forward / send backward / to front / to back among the SIBLINGS of each picked unit: a piece in a group moves among
 * the group's children and stops at the front or back of its group; a sibling group is one block. For pieces without groups
 * the result is exactly what `restackSelection` gave. Replaces its wholesale `d.layers = [...]`, which would break contiguity.
 */
export function applyRestackWithinParent(d: Draft<Project>, ids: readonly ID[], how: RestackHow): RestackResult {
  const p = snap(d);
  const gi = groupIndex(p);
  const units = selectionUnits(p, ids);
  if (!units.length) return { ok: true, changed: false, moved: [] };
  const f = buildForest(p);
  const sel = new Set(units);
  const parents = unique(units.map((u) => gi.parentOf(u) ?? null));
  let changed = false;
  for (const parent of parents) {
    const list = holder(f, parent);
    const next = restackList(list, sel, how);
    if (next.some((id, i) => id !== list[i])) {
      changed = true;
      if (parent === null) f.root = next;
      else f.kids.set(parent, next);
    }
  }
  if (!changed) {
    return { ok: true, changed: false, moved: units, blocked: { parentId: parents[0], end: how === 1 || how === 'top' ? 'front' : 'back' } };
  }
  write(d, p, layersFrom(p, flattenForest(f)), p.groups);
  return { ok: true, changed: true, moved: units };
}

// ---------------------------------------------------------------------------
// Rename, hide, lock
// ---------------------------------------------------------------------------

export interface RenameResult {
  ok: true;
  id: ID;
  name: string;
  changed: boolean;
}

/** Renames a group. The name is trimmed and clipped; an empty name restores the default "Group N". */
export function applyRename(d: Draft<Project>, groupId: ID, name: string): RenameResult | Refusal {
  const p = snap(d);
  const g = groupIndex(p).group(groupId);
  if (!g || !p.groups) return refuse(GROUP_MESSAGES.notThere);
  const others: GroupSet = { v: 1, list: p.groups.list.filter((x) => x.id !== groupId), parent: {} };
  const final = clipGroupName(typeof name === 'string' ? name : '') || nextGroupName({ groups: others });
  if (final === g.name) return { ok: true, id: groupId, name: final, changed: false };
  const entry = d.groups!.list.find((x) => x.id === groupId)!;
  entry.name = final;
  return { ok: true, id: groupId, name: final, changed: true };
}

export interface FlagResult {
  ok: true;
  /** The groups whose flag actually changed. */
  changed: ID[];
  /** Pieces inside them (each counted once), for "Hid “Snowman” (4 pieces)". */
  pieces: number;
}

function setFlag(d: Draft<Project>, groupIds: readonly ID[], key: 'visible' | 'locked', value: boolean): FlagResult {
  const p = snap(d);
  const gi = groupIndex(p);
  const changed = unique(groupIds).filter((id) => {
    const g = gi.group(id);
    return g !== undefined && g[key] !== value;
  });
  if (!changed.length) return { ok: true, changed: [], pieces: 0 };
  const hit = new Set(changed);
  for (const g of d.groups!.list) if (hit.has(g.id)) g[key] = value;
  const covered = new Set<ID>();
  for (const id of changed) for (const x of piecesOf(p, id)) covered.add(x);
  return { ok: true, changed, pieces: covered.size };
}

/** Shows or hides groups. Writes the group's own flag only: no layer object changes, and showing never reveals what was hidden by hand. */
export function applySetVisible(d: Draft<Project>, groupIds: readonly ID[], visible: boolean): FlagResult {
  return setFlag(d, groupIds, 'visible', visible);
}

/** Locks or unlocks groups (the group's own flag only). */
export function applySetLocked(d: Draft<Project>, groupIds: readonly ID[], locked: boolean): FlagResult {
  return setFlag(d, groupIds, 'locked', locked);
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

export interface DeleteResult {
  ok: true;
  /** Pieces that were removed, bottom to top (report each to the desk, none for the group itself). */
  removed: ID[];
  /** Picked pieces that stayed because they are locked (or sit in a locked group); they stay in their group. */
  keptLocked: ID[];
  /** Groups that were left empty and vanished. */
  groupsRemoved: ID[];
}

/**
 * Deletes the pieces of the given groups, plus any loose pieces in `ids`: the effectively unlocked ones go, the locked ones
 * stay where they are (and in their group). A group left empty vanishes; one that keeps a locked piece stays. A group that
 * is itself locked keeps everything.
 */
export function applyDeleteGroups(d: Draft<Project>, ids: readonly ID[]): DeleteResult {
  const p = snap(d);
  const gi = groupIndex(p);
  const target = new Set<ID>();
  const wanted = new Set(ids);
  for (const l of p.layers) if (wanted.has(l.id)) target.add(l.id);
  for (const id of wanted) if (gi.group(id)) for (const x of piecesOf(p, id)) target.add(x);
  const removed: ID[] = [];
  const keptLocked: ID[] = [];
  for (const l of p.layers) {
    if (!target.has(l.id)) continue;
    (gi.locked(l) ? keptLocked : removed).push(l.id);
  }
  if (!removed.length) return { ok: true, removed, keptLocked, groupsRemoved: [] };
  const gone = new Set(removed);
  const layers = p.layers.filter((l) => !gone.has(l.id));
  const set = pruneGroups(layers, p.groups);
  const left = new Set((set?.list ?? []).map((g) => g.id));
  const groupsRemoved = (p.groups?.list ?? []).filter((g) => !left.has(g.id)).map((g) => g.id);
  write(d, p, layers, set);
  return { ok: true, removed, keptLocked, groupsRemoved };
}

// ---------------------------------------------------------------------------
// Duplicate
// ---------------------------------------------------------------------------

/** Makes the copy of a piece: a fresh id and seed, offset a little, unlocked (the state layer passes `cloneLayer`). */
export type LayerCloner = (layer: Layer) => Layer;

export interface DuplicatePlan {
  ok: true;
  /** What was picked, as units, bottom to top. */
  units: ID[];
  /** Every piece to copy (the picked ones and everything inside picked groups), bottom to top, with its copy. */
  layers: { from: ID; layer: Layer }[];
  /** Every group to copy (picked groups and the groups inside them), with its copy. */
  groups: { from: ID; group: Group }[];
}

/**
 * Plans a duplicate on the committed project, OUTSIDE the recipe: this is where the copies get their ids (the cloner) and
 * the new groups theirs (`newGroupIds`, a deterministic counter). `applyDuplicate` then applies the plan with nothing random.
 */
export function planDuplicate(p: Project, ids: readonly ID[], cloner: LayerCloner): DuplicatePlan | Refusal {
  const units = selectionUnits(p, ids);
  if (!units.length) return refuse(GROUP_MESSAGES.nothingPicked);
  const gi = groupIndex(p);
  const kids = buildForest(p).kids;
  const pieces = new Set<ID>();
  for (const u of units) for (const x of piecesOf(p, u)) pieces.add(x);
  const layers = p.layers.filter((l) => pieces.has(l.id)).map((l) => ({ from: l.id, layer: cloner(l) }));
  ownMechanisms(layers.map((x) => x.layer));
  const order: ID[] = [];
  const outermost = new Set<ID>();
  const collect = (g: ID): void => {
    order.push(g);
    for (const c of kids.get(g) ?? []) if (kids.has(c)) collect(c);
  };
  for (const u of units) {
    if (!gi.group(u)) continue;
    outermost.add(u);
    collect(u);
  }
  const fresh = newGroupIds(p, order.length);
  const groups = order.map((from, i) => {
    const g = gi.group(from)!;
    return { from, group: { id: fresh[i], name: outermost.has(from) ? copyGroupName(g.name) : g.name, visible: g.visible, locked: false } };
  });
  return { ok: true, units, layers, groups };
}

export interface DuplicateResult {
  ok: true;
  /** The new pieces, bottom to top (select these). */
  clones: ID[];
  /** The new groups. */
  groups: ID[];
}

/**
 * Applies a plan: a whole group is cloned as a new group (its nested groups too) as a block directly above the original, in
 * the same holding group; a loose piece is cloned directly above its original and joins the original's group (otherwise the
 * copy would sit inside the group's interval without belonging to it).
 */
export function applyDuplicate(d: Draft<Project>, plan: DuplicatePlan): DuplicateResult | Refusal {
  const p = snap(d);
  const gi = groupIndex(p);
  const used = new Set<ID>();
  for (const l of p.layers) used.add(l.id);
  for (const g of p.groups?.list ?? []) used.add(g.id);
  for (const c of [...plan.layers.map((x) => x.layer.id), ...plan.groups.map((x) => x.group.id)]) {
    if (used.has(c) || !isSafeId(c)) return refuse(GROUP_MESSAGES.clash);
    used.add(c);
  }
  const f = buildForest(p);
  const pieceCopy = new Map<ID, Layer>();
  for (const x of plan.layers) pieceCopy.set(x.from, x.layer);
  const groupCopy = new Map<ID, Group>();
  for (const x of plan.groups) groupCopy.set(x.from, x.group);

  const cloneNode = (id: ID): ID | undefined => {
    const k = f.kids.get(id);
    if (!k) return pieceCopy.get(id)?.id;
    const gc = groupCopy.get(id);
    if (!gc) return undefined;
    const inside = k.map(cloneNode).filter((x): x is ID => x !== undefined);
    if (!inside.length) return undefined;
    f.kids.set(gc.id, inside);
    return gc.id;
  };
  const made = new Set<ID>();
  for (const u of plan.units) {
    if (!layerExists(p, u) && !f.kids.has(u)) continue;
    const c = cloneNode(u);
    if (c === undefined) continue;
    made.add(c);
    const list = holder(f, gi.parentOf(u));
    list.splice(list.indexOf(u) + 1, 0, c);
  }
  if (!made.size) return { ok: true, clones: [], groups: [] };

  const order = flattenForest(f);
  const copyOf = new Map<ID, Layer>();
  for (const x of plan.layers) copyOf.set(x.layer.id, x.layer);
  const byId = new Map<ID, Layer>();
  for (const l of p.layers) byId.set(l.id, l);
  const layers = order.map((id) => byId.get(id) ?? copyOf.get(id)!);
  const set = setFrom([...(p.groups?.list ?? []), ...plan.groups.map((x) => x.group)], f);
  write(d, p, layers, set);
  return {
    ok: true,
    clones: order.filter((id) => copyOf.has(id)),
    groups: plan.groups.map((x) => x.group.id).filter((id) => f.kids.has(id)),
  };
}

function layerExists(p: Project, id: ID): boolean {
  return p.layers.some((l) => l.id === id);
}

// ---------------------------------------------------------------------------
// Copy and paste
// ---------------------------------------------------------------------------

/** What copy puts on the clipboard: the pieces (deep copies) and the groups whose pieces are ALL copied. */
export interface Clipboard {
  layers: Layer[];
  groups: GroupSet | null;
  /** The glitter made on the bright spots of copied photos: it comes along, picked or not (glitter/spots/make.ts bringSpots). */
  spots?: Map<ID, MadePair>;
}

/**
 * The clipboard for a pick. A group is kept only when every piece in it is copied (nested groups included); a partly copied
 * group pastes as loose pieces. Nothing in the result shares a reference with the project.
 */
export function clipboardFor(p: Project, ids: readonly ID[]): Clipboard {
  const gi = groupIndex(p);
  const want = new Set(ids);
  const picked = new Set<ID>();
  for (const l of p.layers) if (want.has(l.id)) picked.add(l.id);
  for (const id of want) if (gi.group(id)) for (const x of piecesOf(p, id)) picked.add(x);
  const layers = p.layers.filter((l) => picked.has(l.id)).map((l) => structuredClone(l) as Layer);
  const pairs = pairsOn(layers, p), spots = pairs.size ? { spots: structuredClone(pairs) } : {};
  if (gi.empty || !p.groups) return { layers, groups: null, ...spots };
  const whole = new Set<ID>();
  for (const g of p.groups.list) {
    const m = deepMembers(p, g.id);
    if (m.length && m.every((x) => picked.has(x))) whole.add(g.id);
  }
  if (!whole.size) return { layers, groups: null, ...spots };
  const parent: Record<ID, ID> = {};
  for (const k of Object.keys(p.groups.parent)) {
    const v = p.groups.parent[k];
    if (whole.has(v) && (picked.has(k) || whole.has(k))) parent[k] = v;
  }
  return { layers, groups: { v: 1, list: p.groups.list.filter((g) => whole.has(g.id)).map((g) => ({ ...g })), parent }, ...spots };
}

export interface PastePlan {
  ok: true;
  /** The new pieces (cloned by the caller's cloner), bottom to top, with the clipboard piece each came from. */
  layers: { from: ID; layer: Layer }[];
  /** The new groups. */
  groups: { from: ID; group: Group }[];
  /** child -> holding group, in the NEW ids. */
  parent: Record<ID, ID>;
}

/** Deepest nesting of the clipboard's groups (ancestor groups of its most nested piece). */
function clipDepth(clip: Clipboard): number {
  const gs = clip.groups;
  if (!gs) return 0;
  const par = new Map<ID, ID>();
  for (const k of Object.keys(gs.parent)) par.set(k, gs.parent[k]);
  let max = 0;
  for (const l of clip.layers) {
    let n = 0;
    for (let g = par.get(l.id); g !== undefined && n <= gs.list.length; g = par.get(g)) n++;
    max = Math.max(max, n);
  }
  return max;
}

/**
 * Plans a paste on the committed project, OUTSIDE the recipe (copies get their ids from the cloner, groups from the
 * `newGroupIds` counter). Pieces and whole groups are cloned with new ids; a group that is not fully in the clipboard was
 * left out of it, so its pieces paste ungrouped. A clipboard nested deeper than `maxDepth` pastes ungrouped too.
 */
export function planPaste(p: Project, clip: Clipboard, cloner: LayerCloner, maxDepth: number = MAX_GROUP_DEPTH): PastePlan | Refusal {
  if (!clip.layers.length) return refuse(GROUP_MESSAGES.nothingToPaste);
  const layers = clip.layers.map((l) => ({ from: l.id, layer: cloner(l) }));
  ownMechanisms(layers.map((x) => x.layer));
  const gs = clip.groups && clipDepth(clip) <= maxDepth ? clip.groups : null;
  const idOf = new Map<ID, ID>();
  for (const x of layers) idOf.set(x.from, x.layer.id);
  const groups: PastePlan['groups'] = [];
  const parent: Record<ID, ID> = {};
  if (gs) {
    const fresh = newGroupIds(p, gs.list.length);
    gs.list.forEach((g, i) => idOf.set(g.id, fresh[i]));
    for (const g of gs.list) {
      const nested = hasOwn(gs.parent, g.id);
      groups.push({ from: g.id, group: { id: idOf.get(g.id)!, name: nested ? g.name : copyGroupName(g.name), visible: g.visible, locked: false } });
    }
    for (const k of Object.keys(gs.parent)) {
      const child = idOf.get(k);
      const holderId = idOf.get(gs.parent[k]);
      if (child !== undefined && holderId !== undefined) parent[child] = holderId;
    }
  }
  return { ok: true, layers, groups, parent };
}

export interface PasteResult {
  ok: true;
  /** The pasted pieces, bottom to top (select these). */
  pasted: ID[];
  /** The new groups. */
  groups: ID[];
}

/** Applies a paste plan: everything lands as a block on top of the stack, the clipboard's whole groups as new groups. */
export function applyPaste(d: Draft<Project>, plan: PastePlan): PasteResult | Refusal {
  const p = snap(d);
  const used = new Set<ID>();
  for (const l of p.layers) used.add(l.id);
  for (const g of p.groups?.list ?? []) used.add(g.id);
  for (const c of [...plan.layers.map((x) => x.layer.id), ...plan.groups.map((x) => x.group.id)]) {
    if (used.has(c) || !isSafeId(c)) return refuse(GROUP_MESSAGES.clash);
    used.add(c);
  }
  const fresh = plan.layers.map((x) => x.layer);
  // the pasted part as its own forest (stale or empty entries of the plan drop out), then laid on top of the card's forest
  const piece = plan.groups.length ? pruneGroups(fresh, { v: 1, list: plan.groups.map((x) => x.group), parent: plan.parent }) : undefined;
  const part = buildForest({ layers: fresh, groups: piece });
  const f = buildForest(p);
  f.root.push(...part.root);
  for (const [k, v] of part.kids) f.kids.set(k, v);
  const order = flattenForest(f);
  const byId = new Map<ID, Layer>();
  for (const l of p.layers) byId.set(l.id, l);
  for (const l of fresh) byId.set(l.id, l);
  const layers = order.map((id) => byId.get(id)!);
  const set = setFrom([...(p.groups?.list ?? []), ...(piece?.list ?? [])], f);
  write(d, p, layers, set);
  const added = new Set(fresh.map((l) => l.id));
  return { ok: true, pasted: order.filter((id) => added.has(id)), groups: (piece?.list ?? []).map((g) => g.id) };
}

// ---------------------------------------------------------------------------
// Flip
// ---------------------------------------------------------------------------

export interface FlipResult {
  ok: true;
  /** Pieces that were mirrored, bottom to top. */
  flipped: ID[];
  /** Picked pieces left alone because they are locked (or sit in a locked group). */
  skippedLocked: ID[];
}

/**
 * Mirrors pieces left-right about the vertical line x = cx (the centre of the picked group's box, which the caller measures
 * from the members that have geometry). `ids` are piece ids; a group id counts as all its pieces. Every effectively unlocked
 * piece is flipped, hidden ones included, so a hidden member keeps its place in the arrangement. For a piece:
 * x' = 2cx - x, rotation' = -rotation, flipX toggled; for a glue smear (its points are layer-local) the origin x is mirrored
 * and every stroke point's x is negated instead of toggling flipX. `Transform.aspect` is left as it is: a stretch along the
 * layer's own axis commutes with the mirror. Flipping twice returns the originals to within rounding (1e-9).
 */
export function applyFlip(d: Draft<Project>, ids: readonly ID[], cx: number): FlipResult {
  const p = snap(d);
  const gi = groupIndex(p);
  const want = new Set<ID>();
  const asked = new Set(ids);
  for (const l of p.layers) if (asked.has(l.id)) want.add(l.id);
  for (const id of asked) if (gi.group(id)) for (const x of piecesOf(p, id)) want.add(x);
  const flipped: ID[] = [];
  const skippedLocked: ID[] = [];
  p.layers.forEach((l, i) => {
    if (!want.has(l.id)) return;
    if (l.kind === 'glitter') return; // (a glitter deposit is in absolute card mm and has no frame: no group transform touches it)
    if (gi.locked(l)) {
      skippedLocked.push(l.id);
      return;
    }
    flipped.push(l.id);
    const dl = d.layers[i];
    dl.transform.x = 2 * cx - l.transform.x;
    dl.transform.rotation = 0 - l.transform.rotation;
    if (l.kind === 'glue' && dl.kind === 'glue') {
      dl.strokes = l.strokes.map((s) => ({ ...s, points: s.points.map(([x, y]): Vec2 => [0 - x, y]) }));
    } else dl.transform.flipX = !l.transform.flipX;
  });
  return { ok: true, flipped, skippedLocked };
}
