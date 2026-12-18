/**
 * Layer groups: the pure model (types, lookups, selection rules, tree rows, validation, ids).
 * No state/ or ui/ imports: everything here is a function of the project value.
 *
 * A group is an organising folder over pieces. It is not paper: no pose, no opacity, no cut, print or glue. The flat
 * `Project.layers` list stays the one source of z-order; `Project.groups` is a sidecar holding the group list and a
 * child -> holding-group map. It is absent when there are no groups (never an empty set), so a card without groups is
 * byte-identical to one written before groups existed.
 *
 * The files of the feature: groups.ts (this one: types, queries, validation), groupsHeal.ts (repair, load-time
 * normalising, the commit fast paths) and groupsOps.ts (the pure draft mutators the store operations wrap). They are
 * imported one by one, on purpose: groups.ts does not re-export the other two, which would make the module graph circular.
 *
 * Until `Project` itself carries the `groups` field every function takes `GroupedProject`.
 */
import type { ID, Layer, Project } from './types';

/** A folder over pieces. Its own flags are INHERITED by everything inside it, at any depth. */
export interface Group {
  id: ID;
  /** Trimmed, 1..MAX_GROUP_NAME characters. */
  name: string;
  /** false hides every piece inside. The pieces keep their own flags, so showing a group never reveals what was hidden by hand. */
  visible: boolean;
  /** true: the pieces inside cannot be picked on the card, moved or deleted. */
  locked: boolean;
}

export interface GroupSet {
  /** Version of this stored shape. `normalizeGroups` is the one seam a future format change extends. */
  v: 1;
  /** Creation order. No z meaning. */
  list: Group[];
  /** Child id (a piece id OR a group id) -> the group holding it. Absent = top level. */
  parent: Record<ID, ID>;
}

/** `Project` with the optional `groups` field. When the field is added to `Project` this alias is simply `Project`. */
export type GroupedProject = Project & { groups?: GroupSet };

/**
 * Most ancestor groups a PIECE may have. 1 = a group holds pieces, not other groups (the first release). Every algorithm
 * takes the limit as a trailing parameter defaulting to this constant and is correct for any value, so raising it to 3
 * is a one-line change; the tests run at 1 and at 3.
 */
export const MAX_GROUP_DEPTH: number = 1;

/** Longest group name. */
export const MAX_GROUP_NAME = 80;

const hasOwn = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** A usable group or piece id: a non-empty string that is not the prototype key (which an object cannot hold as a plain key). */
export function isSafeId(id: unknown): id is string {
  return typeof id === 'string' && id !== '' && id !== '__proto__';
}

// ---------------------------------------------------------------------------
// The index: who is inside what, and the inherited visible / locked state
// ---------------------------------------------------------------------------

export interface GroupIndex {
  /** true when the card has no groups (the shared EMPTY_INDEX). */
  readonly empty: boolean;
  group(id: ID): Group | undefined;
  /** The group holding this piece or group, if any. */
  parentOf(id: ID): ID | undefined;
  /** Holding groups, nearest first. Safe on cyclic input (stops at the first repeat). */
  ancestors(id: ID): ID[];
  /** Number of ancestor groups: 0 = top level. */
  depthOf(id: ID): number;
  /** Some ancestor group is hidden. */
  hiddenByGroup(id: ID): boolean;
  /** Some ancestor group is locked. */
  lockedByGroup(id: ID): boolean;
  /** The piece's own flag and every ancestor's: what the renderer, hit test and export use. */
  visible(layer: Pick<Layer, 'id' | 'visible'>): boolean;
  locked(layer: Pick<Layer, 'id' | 'locked'>): boolean;
}

const HIDDEN = 1;
const LOCKED = 2;

class Index implements GroupIndex {
  readonly empty = false;
  private readonly byId = new Map<ID, Group>();
  private readonly par = new Map<ID, ID>();
  private readonly flags = new Map<ID, number>();

  constructor(gs: GroupSet) {
    // (defensive: the index may be asked about a card that was not normalised yet)
    const list = Array.isArray(gs.list) ? gs.list : [];
    for (const g of list) if (g && typeof g.id === 'string' && !this.byId.has(g.id)) this.byId.set(g.id, g);
    const parent = gs.parent !== null && typeof gs.parent === 'object' ? gs.parent : {};
    for (const k of Object.keys(parent)) {
      const v = parent[k];
      if (k !== '__proto__' && typeof v === 'string' && this.byId.has(v)) this.par.set(k, v);
    }
  }

  group(id: ID): Group | undefined {
    return this.byId.get(id);
  }

  parentOf(id: ID): ID | undefined {
    return this.par.get(id);
  }

  ancestors(id: ID): ID[] {
    const out: ID[] = [];
    let cur = id;
    for (let n = 0; n <= this.byId.size; n++) {
      const p = this.par.get(cur);
      if (p === undefined || p === id || out.includes(p)) break;
      out.push(p);
      cur = p;
    }
    return out;
  }

  depthOf(id: ID): number {
    return this.ancestors(id).length;
  }

  /** Bit set of what the ancestors of `id` impose (memoised: the renderer asks once per piece per frame). */
  private inherited(id: ID): number {
    let f = this.flags.get(id);
    if (f === undefined) {
      f = 0;
      let cur = id;
      // (bounded walk instead of ancestors(): no allocation on this hot path, and a cycle cannot loop)
      for (let n = 0, p = this.par.get(cur); p !== undefined && n <= this.byId.size; n++, p = this.par.get(cur)) {
        const g = this.byId.get(p);
        if (g) {
          if (!g.visible) f |= HIDDEN;
          if (g.locked) f |= LOCKED;
        }
        cur = p;
      }
      this.flags.set(id, f);
    }
    return f;
  }

  hiddenByGroup(id: ID): boolean {
    return (this.inherited(id) & HIDDEN) !== 0;
  }

  lockedByGroup(id: ID): boolean {
    return (this.inherited(id) & LOCKED) !== 0;
  }

  visible(layer: Pick<Layer, 'id' | 'visible'>): boolean {
    return layer.visible && !this.hiddenByGroup(layer.id);
  }

  locked(layer: Pick<Layer, 'id' | 'locked'>): boolean {
    return layer.locked || this.lockedByGroup(layer.id);
  }
}

/** The one shared index of a card without groups: reads cost nothing and allocate nothing. */
export const EMPTY_INDEX: GroupIndex = {
  empty: true,
  group: () => undefined,
  parentOf: () => undefined,
  ancestors: () => [],
  depthOf: () => 0,
  hiddenByGroup: () => false,
  lockedByGroup: () => false,
  visible: (l) => l.visible,
  locked: (l) => l.locked,
};

const indexCache = new WeakMap<GroupSet, GroupIndex>();

/**
 * The index of a card. Memoised on the GroupSet OBJECT (never on `layers`): while a piece is dragged `layers` changes every
 * frame and `groups` does not, so this is a WeakMap hit. A GroupSet must not be mutated after it was committed (immer never
 * does: it makes a new object), and must never be an immer draft (callers hand in the committed project).
 */
export function groupIndex(p: Pick<GroupedProject, 'groups'>): GroupIndex {
  const gs = p.groups;
  if (!gs || typeof gs !== 'object' || !Array.isArray(gs.list) || gs.list.length === 0) return EMPTY_INDEX;
  let ix = indexCache.get(gs);
  if (!ix) {
    ix = new Index(gs);
    indexCache.set(gs, ix);
  }
  return ix;
}

export function isGroupId(p: Pick<GroupedProject, 'groups'>, id: ID): boolean {
  return groupIndex(p).group(id) !== undefined;
}

// ---------------------------------------------------------------------------
// Structure: the forest of nodes (pieces and groups) in z order
// ---------------------------------------------------------------------------

/**
 * The nodes of a card as a forest, children bottom to top (the z order). Every group that holds a piece has an entry in
 * `kids`; an id without an entry is a piece. The operations edit a forest (move a node, insert a clone) and flatten it, so
 * the contiguity rule holds by construction.
 */
export interface Forest {
  root: ID[];
  kids: Map<ID, ID[]>;
}

interface Structure {
  forest: Forest;
  /** group id -> deep piece ids, z order. */
  members: Map<ID, ID[]>;
}

type StructureSource = Pick<GroupedProject, 'layers' | 'groups'>;

function build(p: StructureSource): Structure {
  const gi = groupIndex(p);
  const root: ID[] = [];
  const kids = new Map<ID, ID[]>();
  const members = new Map<ID, ID[]>();
  if (gi.empty) {
    for (const l of p.layers) root.push(l.id);
    return { forest: { root, kids }, members };
  }
  // A group is placed where its FIRST member is met; later members join it wherever they are, so on a card whose
  // contiguity was broken this gathers at the lowest member (the repair in groupsHeal.ts chooses its own windows).
  const placed = new Set<ID>();
  for (const l of p.layers) {
    const chain = gi.ancestors(l.id); // nearest first (never repeats an id, so a cyclic card cannot loop)
    let list = root;
    for (let i = chain.length - 1; i >= 0; i--) {
      const g = chain[i];
      if (!placed.has(g)) {
        placed.add(g);
        list.push(g);
        kids.set(g, []);
        members.set(g, []);
      }
      members.get(g)!.push(l.id);
      list = kids.get(g)!;
    }
    list.push(l.id);
  }
  return { forest: { root, kids }, members };
}

/** A fresh, editable forest (the callers mutate it). */
export function buildForest(p: StructureSource): Forest {
  return build(p).forest;
}

const structureCache = new WeakMap<GroupSet, { layers: readonly Layer[]; s: Structure }>();

/** The shared read-only structure of a card, memoised on (groups, layers). */
function structure(p: StructureSource): Structure {
  const gs = p.groups;
  if (!gs || groupIndex(p).empty) return build(p);
  const hit = structureCache.get(gs);
  if (hit && hit.layers === p.layers) return hit.s;
  const s = build(p);
  structureCache.set(gs, { layers: p.layers, s });
  return s;
}

/** Pieces of the forest in z order (a pre-order walk). */
export function flattenForest(f: Forest): ID[] {
  const out: ID[] = [];
  const walk = (ids: readonly ID[]): void => {
    for (const id of ids) {
      const k = f.kids.get(id);
      if (k) walk(k);
      else out.push(id);
    }
  };
  walk(f.root);
  return out;
}

/** The child -> holding-group record of a forest (pre-order key order). */
export function forestParents(f: Forest): Record<ID, ID> {
  const out: Record<ID, ID> = {};
  const walk = (ids: readonly ID[], parent: ID | undefined): void => {
    for (const id of ids) {
      if (parent !== undefined) out[id] = parent;
      const k = f.kids.get(id);
      if (k) walk(k, id);
    }
  };
  walk(f.root, undefined);
  return out;
}

/** Removes groups that hold nothing (to a fixpoint). Returns the ids it removed. */
export function pruneForest(f: Forest): ID[] {
  const removed: ID[] = [];
  const walk = (list: readonly ID[]): ID[] => {
    const out: ID[] = [];
    for (const id of list) {
      const k = f.kids.get(id);
      if (k === undefined) {
        out.push(id);
        continue;
      }
      const kept = walk(k);
      if (kept.length) {
        f.kids.set(id, kept);
        out.push(id);
      } else {
        f.kids.delete(id);
        removed.push(id);
      }
    }
    return out;
  };
  f.root = walk(f.root);
  return removed;
}

/** Direct children (pieces and groups), bottom to top. `null` = the top level. */
export function directChildren(p: StructureSource, groupId: ID | null): ID[] {
  const f = structure(p).forest;
  return (groupId === null ? f.root : f.kids.get(groupId) ?? []).slice();
}

/** Every piece inside a group at any depth, bottom to top. */
export function deepMembers(p: StructureSource, groupId: ID): ID[] {
  return (structure(p).members.get(groupId) ?? []).slice();
}

/** Pieces of one node: a group's deep members, or the piece itself. */
export function piecesOf(p: StructureSource, id: ID): ID[] {
  const m = structure(p).members.get(id);
  return m ? m.slice() : [id];
}

/** Every piece of the group is in the selection (a group with no pieces is never "selected"). */
export function isGroupSelected(p: StructureSource, groupId: ID, selection: readonly ID[]): boolean {
  const m = structure(p).members.get(groupId);
  if (!m || m.length === 0) return false;
  const picked = new Set(selection);
  return m.every((id) => picked.has(id));
}

// ---------------------------------------------------------------------------
// Selection: units and the click rule
// ---------------------------------------------------------------------------

/**
 * What a pick amounts to: the OUTERMOST fully picked groups plus the loose pieces, bottom to top. `ids` are piece ids (a
 * group id is accepted and counts as all its pieces). Unknown ids are ignored. A unit is a group id or a piece id; ask
 * `isGroupId` which.
 */
export function selectionUnits(p: StructureSource, ids: readonly ID[]): ID[] {
  const gi = groupIndex(p);
  const want = new Set(ids);
  if (gi.empty) {
    const out: ID[] = [];
    for (const l of p.layers) if (want.has(l.id)) out.push(l.id);
    return out;
  }
  const { members } = structure(p);
  const picked = new Set<ID>();
  for (const l of p.layers) if (want.has(l.id)) picked.add(l.id);
  for (const id of want) {
    const m = members.get(id);
    if (m) for (const x of m) picked.add(x);
  }
  const full = new Set<ID>();
  for (const [g, m] of members) if (m.length && m.every((x) => picked.has(x))) full.add(g);
  const out: ID[] = [];
  const seen = new Set<ID>();
  for (const l of p.layers) {
    if (!picked.has(l.id)) continue;
    const chain = gi.ancestors(l.id); // nearest first: scan from the outermost
    let unit: ID = l.id;
    for (let i = chain.length - 1; i >= 0; i--) {
      if (full.has(chain[i])) {
        unit = chain[i];
        break;
      }
    }
    if (!seen.has(unit)) {
      seen.add(unit);
      out.push(unit);
    }
  }
  return out;
}

/**
 * The groups "Ungroup" acts on for this pick: the picked units that are groups; with only loose pieces picked, the group
 * each piece sits in (nearest first), once each. Empty when nothing picked is grouped.
 */
export function ungroupTargets(p: StructureSource, ids: readonly ID[]): ID[] {
  const gi = groupIndex(p);
  if (gi.empty) return [];
  const units = selectionUnits(p, ids);
  const groups = units.filter((u) => gi.group(u) !== undefined);
  if (groups.length) return groups;
  const out: ID[] = [];
  for (const u of units) {
    const g = gi.parentOf(u);
    if (g !== undefined && !out.includes(g)) out.push(g);
  }
  return out;
}

export interface PickMods {
  /** Add the unit to the pick, or remove it when it is already fully picked. */
  shift?: boolean;
  /** Pick just the piece, even inside a group. (Ctrl has no pick rule: it keeps its two other meanings in the canvas code.) */
  alt?: boolean;
}

export interface UnitPick {
  /** The unit under the pointer: the piece's outermost group, or the piece itself (Alt: always the piece). */
  unit: ID;
  /** The pieces of that unit, z order. */
  pieces: ID[];
  /** The pick to apply at pointer-down. The very same array as `selection` when nothing changes, so a drag moves what was picked. */
  down: ID[];
  /** The pick to apply at pointer-up when the pointer never moved (narrow one level, or Shift-remove); null = keep `down`. */
  up: ID[] | null;
}

const sameSet = (a: readonly ID[], b: ReadonlySet<ID>): boolean => a.length === b.size && a.every((x) => b.has(x));

/**
 * The click rule. `selection` is the current pick (piece ids), `pieceId` the piece under the pointer.
 *  - plain click on a piece that is not picked: picks its outermost group (or the piece);
 *  - plain click on a picked piece: `down` keeps the pick (so a drag moves the whole group); `up` narrows ONE level when
 *    the pick is exactly the pieces of a group (the child on the path to the piece), else picks the unit under the pointer
 *    (the rule a multi-pick has today);
 *  - Shift: adds the unit; when it is already fully picked it is removed at pointer-up, so Shift+drag still moves;
 *  - Alt: the piece alone. Alt-drag copies what is picked at pointer-down, so a picked piece keeps the pick at `down` and
 *    Alt+click without a drag (`up`) is the pick.
 * A child that holds exactly the pieces already picked (a group whose only child is a group) is skipped, so a click never
 * "narrows" to the same set.
 */
export function unitFor(p: StructureSource, pieceId: ID, selection: readonly ID[], mods: PickMods = {}): UnitPick {
  const gi = groupIndex(p);
  const sel = selection as ID[];
  if (!p.layers.some((l) => l.id === pieceId)) return { unit: pieceId, pieces: [], down: sel, up: null };
  const chain = gi.ancestors(pieceId); // nearest first
  const outer = chain.length ? chain[chain.length - 1] : undefined;
  const unit = mods.alt || outer === undefined ? pieceId : outer;
  const pieces = piecesOf(p, unit);
  const picked = new Set(selection);

  if (mods.shift) {
    if (pieces.every((x) => picked.has(x))) return { unit, pieces, down: sel, up: selection.filter((x) => !pieces.includes(x)) };
    return { unit, pieces, down: [...selection, ...pieces.filter((x) => !picked.has(x))], up: null };
  }

  if (!picked.has(pieceId)) return { unit, pieces, down: mods.alt ? [pieceId] : pieces, up: null };

  // The piece is already picked: keep the pick for the drag, and decide what a click without a drag does.
  if (mods.alt) return { unit, pieces, down: sel, up: selection.length === 1 ? null : [pieceId] };
  const whole = (ids: readonly ID[]): boolean => sameSet(ids, picked);
  let narrowed: ID[] | null = null;
  // the outermost ancestor whose pieces ARE the pick, then the first child on the path to the piece that picks less
  let at = -1;
  for (let i = chain.length - 1; i >= 0; i--) {
    if (whole(piecesOf(p, chain[i]))) {
      at = i;
      break;
    }
  }
  if (at >= 0) {
    for (let i = at - 1; i >= -1; i--) {
      const child = i >= 0 ? chain[i] : pieceId;
      const cp = piecesOf(p, child);
      if (!whole(cp)) {
        narrowed = cp;
        break;
      }
    }
  } else if (selection.length > 1 && !whole(pieces)) narrowed = pieces;
  return { unit, pieces, down: sel, up: narrowed };
}

// ---------------------------------------------------------------------------
// The Layers tree
// ---------------------------------------------------------------------------

export interface TreeRow {
  kind: 'layer' | 'group';
  id: ID;
  /** 0 = top level (aria-level - 1). */
  depth: number;
  parentId: ID | null;
  /** 1-based place among its siblings in the order shown (aria-posinset). */
  posInSet: number;
  /** Number of siblings (aria-setsize). */
  setSize: number;
  /** Pieces inside, at any depth (a group row); 1 for a piece row. */
  pieces: number;
}

const rowCache = new WeakMap<readonly Layer[], { groups: GroupSet | undefined; closed: ReadonlySet<ID>; rows: TreeRow[] }>();

/**
 * The rows of the Layers list, top of the stack first, a group row followed by its members (pre-order), the members of a
 * closed group left out. Memoised on (layers, groups, closed): a drag frame that only moves a piece hits the cache only if
 * the caller keeps the layers array, so panels should key on the structure, not on this call. Do not mutate the result.
 */
export function treeRows(p: StructureSource, closed: ReadonlySet<ID>): readonly TreeRow[] {
  const hit = rowCache.get(p.layers);
  if (hit && hit.groups === p.groups && hit.closed === closed) return hit.rows;
  const { forest, members } = structure(p);
  const rows: TreeRow[] = [];
  const walk = (ids: readonly ID[], depth: number, parentId: ID | null): void => {
    for (let i = ids.length - 1; i >= 0; i--) {
      const id = ids[i];
      const k = forest.kids.get(id);
      const base = { id, depth, parentId, posInSet: ids.length - i, setSize: ids.length };
      if (k) {
        rows.push({ kind: 'group', ...base, pieces: members.get(id)?.length ?? 0 });
        if (!closed.has(id)) walk(k, depth + 1, id);
      } else rows.push({ kind: 'layer', ...base, pieces: 1 });
    }
  };
  walk(forest.root, 0, null);
  rowCache.set(p.layers, { groups: p.groups, closed, rows });
  return rows;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/**
 * Checks the invariants of `Project.groups`; null = valid, else the first problem in words (for logs and tests):
 *  I1 group ids are unique non-empty strings, not a piece id, not `__proto__`;
 *  I2 every parent key is a piece or group id, every value a group id, no key equals its value, no cycles;
 *  I3 no empty group;
 *  I4 contiguity: the deep members of every group occupy one interval of `layers`;
 *  I5 depth: every piece has at most `maxDepth` ancestor groups;
 *  I6 no stale parent keys;
 *  I7 `groups` is absent when the list is empty.
 * One pass, O(pieces x depth); callers use it as the cheap "is anything wrong" test before a repair.
 */
export function validateGroups(p: Pick<GroupedProject, 'layers' | 'groups'>, maxDepth: number = MAX_GROUP_DEPTH): string | null {
  const gs = p.groups;
  if (gs === undefined) return null;
  if (gs === null || typeof gs !== 'object') return 'groups is not an object';
  if (gs.v !== 1) return 'groups.v is not 1';
  if (!Array.isArray(gs.list)) return 'groups.list is not a list';
  if (gs.list.length === 0) return 'an empty group set must be absent';
  if (gs.parent === null || typeof gs.parent !== 'object' || Array.isArray(gs.parent)) return 'groups.parent is not a record';

  const layerIds = new Set<ID>();
  for (const l of p.layers) layerIds.add(l.id);
  const groupIds = new Set<ID>();
  for (const g of gs.list) {
    if (g === null || typeof g !== 'object' || !isSafeId(g.id)) return 'a group has no usable id';
    if (groupIds.has(g.id)) return `group id ${g.id} is used twice`;
    if (layerIds.has(g.id)) return `group id ${g.id} is also a piece id`;
    groupIds.add(g.id);
  }

  const par = new Map<ID, ID>();
  for (const k of Object.keys(gs.parent)) {
    const v = gs.parent[k];
    if (k === '__proto__') return 'groups.parent has a __proto__ key';
    if (!layerIds.has(k) && !groupIds.has(k)) return `groups.parent has a stale key ${k}`;
    if (typeof v !== 'string' || !groupIds.has(v)) return `${k} has a parent that is not a group`;
    if (v === k) return `${k} is its own parent`;
    par.set(k, v);
  }

  // depth of every group (ancestor count), finding cycles on the way
  const gdepth = new Map<ID, number>();
  for (const g of groupIds) {
    if (gdepth.has(g)) continue;
    const path: ID[] = [];
    const onPath = new Set<ID>();
    let cur: ID | undefined = g;
    while (cur !== undefined && !gdepth.has(cur)) {
      if (onPath.has(cur)) return `groups form a cycle at ${cur}`;
      onPath.add(cur);
      path.push(cur);
      cur = par.get(cur);
    }
    let d = cur === undefined ? 0 : gdepth.get(cur)! + 1;
    for (let i = path.length - 1; i >= 0; i--) gdepth.set(path[i], d++);
  }

  // one pass over the pieces: depth, and each group's first and last index and size
  const lo = new Map<ID, number>();
  const hi = new Map<ID, number>();
  const count = new Map<ID, number>();
  for (let i = 0; i < p.layers.length; i++) {
    const first = par.get(p.layers[i].id);
    if (first === undefined) continue;
    if (gdepth.get(first)! + 1 > maxDepth) return `${p.layers[i].id} is nested deeper than ${maxDepth}`;
    for (let g: ID | undefined = first; g !== undefined; g = par.get(g)) {
      if (!lo.has(g)) lo.set(g, i);
      hi.set(g, i);
      count.set(g, (count.get(g) ?? 0) + 1);
    }
  }
  for (const g of groupIds) {
    const n = count.get(g) ?? 0;
    if (n === 0) return `group ${g} is empty`;
    if (hi.get(g)! - lo.get(g)! + 1 !== n) return `group ${g} is not contiguous`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Sets, ids and names
// ---------------------------------------------------------------------------

/** Same list objects and same parent entries: lets a caller keep the old GroupSet object (identity = "nothing changed"). */
export function sameGroupSet(a: GroupSet | undefined, b: GroupSet | undefined): boolean {
  if (a === b) return true;
  if (!a || !b || a.v !== b.v || a.list.length !== b.list.length) return false;
  for (let i = 0; i < a.list.length; i++) if (a.list[i] !== b.list[i]) return false;
  const ka = Object.keys(a.parent);
  if (ka.length !== Object.keys(b.parent).length) return false;
  for (const k of ka) if (!hasOwn(b.parent, k) || a.parent[k] !== b.parent[k]) return false;
  return true;
}

/** Same pieces in the same order (identity of every layer object). */
export function sameLayerArray(a: readonly Layer[], b: readonly Layer[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Drops what no longer exists after pieces were removed: parent keys of ids that are gone, and groups left empty (to a
 * fixpoint). Returns the very same set when nothing needed dropping, and undefined when no group is left (never an empty set).
 */
export function pruneGroups(layers: readonly Layer[], gs: GroupSet | undefined): GroupSet | undefined {
  if (!gs) return undefined;
  const alive = new Set<ID>();
  for (const l of layers) alive.add(l.id);
  const gids = new Set<ID>();
  for (const g of gs.list) gids.add(g.id);
  const par = new Map<ID, ID>();
  for (const k of Object.keys(gs.parent)) if ((alive.has(k) || gids.has(k)) && gids.has(gs.parent[k])) par.set(k, gs.parent[k]);
  const live = new Set<ID>();
  for (const l of layers) for (let g = par.get(l.id); g !== undefined && !live.has(g); g = par.get(g)) live.add(g);
  if (live.size === gs.list.length && par.size === Object.keys(gs.parent).length && gs.list.every((g) => live.has(g.id))) return gs;
  const list = gs.list.filter((g) => live.has(g.id));
  if (!list.length) return undefined;
  const parent: Record<ID, ID> = {};
  for (const [k, v] of par) if ((alive.has(k) || live.has(k)) && live.has(v)) parent[k] = v;
  return { v: 1, list, parent };
}

/** `count` group ids: "g_1", "g_2", ... the smallest ones that are neither a group nor a piece id (and not in `taken`). */
export function newGroupIds(p: Pick<GroupedProject, 'layers' | 'groups'>, count: number, taken?: Iterable<ID>): ID[] {
  const used = new Set<ID>(taken ?? []);
  for (const l of p.layers) used.add(l.id);
  if (p.groups && Array.isArray(p.groups.list)) for (const g of p.groups.list) used.add(g.id);
  const out: ID[] = [];
  for (let n = 1; out.length < count; n++) {
    const id = `g_${n}`;
    if (!used.has(id)) {
      used.add(id);
      out.push(id);
    }
  }
  return out;
}

/**
 * The id for the next group. A deterministic counter, minted by the action OUTSIDE the recipe: random ids would shift the
 * seeded layer ids of a `?ids=fixed` run, and a recipe that mints ids is not replay-safe.
 */
export function newGroupId(p: Pick<GroupedProject, 'layers' | 'groups'>, taken?: Iterable<ID>): ID {
  return newGroupIds(p, 1, taken)[0];
}

/** "Group N" with N the smallest number not used by an existing default-named group (or by `taken`). */
export function nextGroupName(p: Pick<GroupedProject, 'groups'>, taken: Iterable<string> = []): string {
  const used = new Set<number>();
  const note = (name: string): void => {
    const m = /^Group (\d+)$/.exec(name);
    if (m) used.add(Number(m[1]));
  };
  if (p.groups && Array.isArray(p.groups.list)) for (const g of p.groups.list) note(g.name);
  for (const t of taken) note(t);
  let n = 1;
  while (used.has(n)) n++;
  return `Group ${n}`;
}

/** A name as stored: trimmed and clipped to MAX_GROUP_NAME characters (by code point, never splitting a pair). */
export function clipGroupName(name: string): string {
  const t = name.trim();
  const chars = [...t];
  return chars.length > MAX_GROUP_NAME ? chars.slice(0, MAX_GROUP_NAME).join('').trimEnd() : t;
}

/** Name of a copy: "X copy", and a name that already ends in "copy" or "copy 2" is kept (the rule of the layer clones). */
export function copyGroupName(name: string): string {
  return clipGroupName(/copy( \d+)?$/.test(name) ? name : `${name} copy`);
}
