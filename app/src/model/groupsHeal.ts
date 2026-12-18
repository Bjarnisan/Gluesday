/**
 * Layer groups: keeping `Project.groups` valid.
 *
 *  - relinearise: the deliberate GATHER used only by the Group operation (a scattered group is pulled together at its
 *    topmost member).
 *  - healGroups / repairGroups: the safety net for code that does not know about groups (a raw `d.layers = ...`, an asset
 *    removal, a hand-edited file). It moves as little as it can.
 *  - healAfterProduce: the commit hook with its fast paths (a card without groups costs one property read).
 *  - normalizeGroups: the loader's repair for untrusted file data. Never throws.
 *
 * Operations (groupsOps.ts) build valid states by construction and never rely on any of this.
 */
import type { ID, Layer, Project } from './types';
import {
  MAX_GROUP_DEPTH,
  clipGroupName,
  groupIndex,
  isSafeId,
  nextGroupName,
  sameGroupSet,
  validateGroups,
  type Group,
  type GroupSet,
} from './groups';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const hasOwn = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** Warning shown when a file carries grouping written by a newer version of the program. */
export const NEWER_GROUPS_WARNING = 'This card has grouping from a newer version; the pieces are shown ungrouped.';

// ---------------------------------------------------------------------------
// relinearise: the gather
// ---------------------------------------------------------------------------

/**
 * Orders each node's children by anchor (a piece: its index; a group: the highest index among its deep members) and
 * flattens in pre-order. Returns the SAME array when the groups are already contiguous. A scattered group is gathered at
 * its topmost member and the pieces that sat between its members drop below the block. Only the Group operation wants this;
 * the repair below deliberately does not (it keeps pieces where they are).
 */
export function relinearise(layers: readonly Layer[], groups: GroupSet | undefined): Layer[] {
  const same = layers as Layer[];
  const gi = groupIndex({ groups });
  if (!groups || gi.empty) return same;
  const root: ID[] = [];
  const kids = new Map<ID, ID[]>();
  const anchor = new Map<ID, number>();
  const placed = new Set<ID>();
  for (let i = 0; i < layers.length; i++) {
    const id = layers[i].id;
    const chain = gi.ancestors(id); // nearest first
    let list = root;
    for (let k = chain.length - 1; k >= 0; k--) {
      const g = chain[k];
      if (!placed.has(g)) {
        placed.add(g);
        list.push(g);
        kids.set(g, []);
      }
      anchor.set(g, i); // ascending i: the last write is the highest member
      list = kids.get(g)!;
    }
    list.push(id);
    anchor.set(id, i);
  }
  const byAnchor = (a: ID, b: ID): number => anchor.get(a)! - anchor.get(b)!;
  root.sort(byAnchor);
  for (const list of kids.values()) list.sort(byAnchor);
  const order: ID[] = [];
  const walk = (ids: readonly ID[]): void => {
    for (const id of ids) {
      const k = kids.get(id);
      if (k) walk(k);
      else order.push(id);
    }
  };
  walk(root);
  let identical = order.length === layers.length;
  for (let i = 0; identical && i < order.length; i++) if (order[i] !== layers[i].id) identical = false;
  if (identical) return same;
  const byId = new Map<ID, Layer>();
  for (const l of layers) byId.set(l.id, l);
  return order.map((id) => byId.get(id)!);
}

// ---------------------------------------------------------------------------
// repairGroups / healGroups
// ---------------------------------------------------------------------------

export interface RepairResult {
  layers: Layer[];
  /** undefined = no group is left. */
  groups: GroupSet | undefined;
  /** true when the least-change pass did not suffice and the gather had to finish the job (never expected). */
  gathered: boolean;
}

/**
 * Repairs groups of any condition against these layers, changing as little as it can:
 *  1. groups without a usable or unique id, or with a piece's id, are dropped;
 *  2. parent entries that are stale, point to no group, or to themselves are dropped;
 *  3. cycles are cut deterministically (groups walked in list order; the link that would revisit is dropped);
 *  4. a piece with more than `maxDepth` ancestor groups is hoisted to its ancestor at the limit;
 *  5. groups left empty are dropped (to a fixpoint);
 *  6. contiguity, deepest groups first so a nested group is whole before its holder is looked at: for each group the window
 *     of consecutive members that minimises (members left out + other pieces inside the window) is kept; members outside
 *     it leave the group and stay where they are; other pieces inside the window move to just above it. Ties keep more
 *     members, then the lowest window. It never reorders the members of a group.
 * Why this order is enough: a window never ends in the middle of a run of adjacent members (taking the next one in lowers the
 * cost by one), so a nested group that is already whole is never cut; and moving the non-members of one group above its
 * window keeps every group that was whole whole (such a group lies between two members or outside the window, in one piece).
 * A final gather guards the guarantee anyway.
 * Returns the very same `groups` object when nothing changed.
 */
export function repairGroups(layers: readonly Layer[], groups: unknown, maxDepth: number = MAX_GROUP_DEPTH): RepairResult {
  const L = layers as Layer[];
  if (!isObj(groups) || maxDepth < 1) return { layers: L, groups: undefined, gathered: false };
  const rawList: unknown[] = Array.isArray(groups.list) ? groups.list : [];
  const rawParent: Record<string, unknown> = isObj(groups.parent) ? groups.parent : {};

  // 1 + 2: the usable ids, the usable links
  const layerIds = new Set<ID>();
  for (const l of L) layerIds.add(l.id);
  let list: Group[] = [];
  const gids = new Set<ID>();
  for (const g of rawList) {
    if (!isObj(g) || !isSafeId(g.id) || layerIds.has(g.id) || gids.has(g.id)) continue;
    gids.add(g.id);
    list.push(g as unknown as Group);
  }
  const par = new Map<ID, ID>();
  for (const k of Object.keys(rawParent)) {
    const v = rawParent[k];
    if (k === '__proto__' || typeof v !== 'string' || v === k || !gids.has(v)) continue;
    if (!layerIds.has(k) && !gids.has(k)) continue;
    par.set(k, v);
  }

  // 3: cycles
  for (const g of list) {
    let cur = g.id;
    const seen = new Set<ID>([cur]);
    for (;;) {
      const next = par.get(cur);
      if (next === undefined) break;
      if (seen.has(next)) {
        par.delete(cur);
        break;
      }
      seen.add(next);
      cur = next;
    }
  }

  // 4: pieces nested deeper than the limit move up to their ancestor at the limit (the groups they leave then hold nothing)
  for (const l of L) {
    const chain: ID[] = []; // nearest first
    for (let g = par.get(l.id); g !== undefined; g = par.get(g)) chain.push(g);
    if (chain.length > maxDepth) par.set(l.id, chain[chain.length - maxDepth]);
  }

  // 5: empty groups. A group is alive when some piece has it as an ancestor; a group holding only empty groups is not.
  const alive = new Set<ID>();
  for (const l of L) for (let g = par.get(l.id); g !== undefined && !alive.has(g); g = par.get(g)) alive.add(g);
  if (alive.size !== list.length) {
    list = list.filter((g) => alive.has(g.id));
    for (const k of [...par.keys()]) if (!(layerIds.has(k) || alive.has(k)) || !alive.has(par.get(k)!)) par.delete(k);
  }

  // 6: contiguity
  const depthOf = (g: ID): number => {
    let d = 0;
    for (let x = par.get(g); x !== undefined; x = par.get(x)) d++;
    return d;
  };
  const order = list.map((g, i) => ({ id: g.id, d: depthOf(g.id), i })).sort((a, b) => b.d - a.d || a.i - b.i);
  const members = new Map<ID, ID[]>();
  for (const l of L) {
    for (let g = par.get(l.id); g !== undefined; g = par.get(g)) {
      const m = members.get(g);
      if (m) m.push(l.id);
      else members.set(g, [l.id]);
    }
  }
  let cur: Layer[] = L;
  let copied = false;
  const idx = new Map<ID, number>();
  for (let i = 0; i < cur.length; i++) idx.set(cur[i].id, i);
  for (const { id: gid } of order) {
    const sorted = members.get(gid)!.slice().sort((a, b) => idx.get(a)! - idx.get(b)!);
    const pos = sorted.map((id) => idx.get(id)!);
    const k = sorted.length;
    if (pos[k - 1] - pos[0] + 1 === k) {
      members.set(gid, sorted);
      continue;
    }
    // the window [wa, wb] of the sorted members: cost = members left out + other pieces inside = k + span - 2 * size
    let wa = 0;
    let wb = k - 1;
    let bestCost = Infinity;
    let bestSize = 0;
    for (let a = 0; a < k; a++) {
      for (let b = a; b < k; b++) {
        const size = b - a + 1;
        const cost = k + (pos[b] - pos[a] + 1) - 2 * size;
        if (cost < bestCost || (cost === bestCost && size > bestSize)) {
          bestCost = cost;
          bestSize = size;
          wa = a;
          wb = b;
        }
      }
    }
    // members outside the window leave the group (the child of the group that holds them moves up one level) and stay put
    const leaving = new Set<ID>();
    for (let i = 0; i < k; i++) {
      if (i >= wa && i <= wb) continue;
      let x = sorted[i];
      for (;;) {
        const px = par.get(x);
        if (px === gid) {
          leaving.add(x);
          break;
        }
        if (px === undefined) break;
        x = px;
      }
    }
    const up = par.get(gid);
    for (const x of leaving) {
      if (up === undefined) par.delete(x);
      else par.set(x, up);
    }
    // other pieces inside the window go to just above it
    const win = new Set(sorted.slice(wa, wb + 1));
    const lo = pos[wa];
    const hi = pos[wb];
    const seg = cur.slice(lo, hi + 1);
    const inside = seg.filter((l) => win.has(l.id));
    const others = seg.filter((l) => !win.has(l.id));
    if (others.length) {
      if (!copied) {
        cur = cur.slice();
        copied = true;
      }
      const merged = inside.concat(others);
      for (let i = 0; i < merged.length; i++) {
        cur[lo + i] = merged[i];
        idx.set(merged[i].id, lo + i);
      }
    }
    members.set(gid, sorted.slice(wa, wb + 1));
  }

  // the guard: whatever the pass left, the gather finishes with every group whole
  const parent: Record<ID, ID> = {};
  for (const [k, v] of par) parent[k] = v;
  let set: GroupSet | undefined = list.length ? { v: 1, list, parent } : undefined;
  let gathered = false;
  if (set) {
    const fixed = relinearise(cur, set);
    if (fixed !== cur) {
      cur = fixed;
      gathered = true;
    }
  }
  // keep the caller's object when nothing changed
  if (set && Array.isArray(groups.list) && isObj(groups.parent) && sameGroupSet(groups as unknown as GroupSet, set)) set = groups as unknown as GroupSet;
  return { layers: cur, groups: set, gathered };
}

/**
 * The project with valid groups: the very same object when they already are valid, else a copy with repaired `groups` (and
 * `layers` only when a piece had to move; untouched layer objects are shared). Idempotent: valid input comes back unchanged.
 */
export function healGroups<P extends Project>(p: P, maxDepth: number = MAX_GROUP_DEPTH): P {
  if (p.groups === undefined) return p;
  if (validateGroups(p, maxDepth) === null) return p;
  const r = repairGroups(p.layers, p.groups, maxDepth);
  if (r.layers === p.layers && r.groups === p.groups) return p;
  const out = { ...p, layers: r.layers } as P;
  if (r.groups) out.groups = r.groups;
  else delete out.groups;
  return out;
}

/** Same ids in the same order (cheap: no deep compare of layers). */
function sameLayerIds(a: readonly Layer[], b: readonly Layer[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i].id !== b[i].id) return false;
  return true;
}

/**
 * The commit hook. Fast paths, in order:
 *  - `next.groups` absent: one property read;
 *  - the same groups object and the same layer ids in the same order: pointer compares (every drag and look edit);
 *  - otherwise one validity pass, and a repair only if invalid.
 * `prev` is assumed to be valid (it was healed when it was committed).
 */
export function healAfterProduce<P extends Project>(prev: P, next: P, maxDepth: number = MAX_GROUP_DEPTH): P {
  const g = next.groups;
  if (g === undefined) return next;
  if (g === prev.groups && sameLayerIds(prev.layers, next.layers)) return next;
  if (validateGroups(next, maxDepth) === null) return next;
  return healGroups(next, maxDepth);
}

// ---------------------------------------------------------------------------
// normalizeGroups: loading files
// ---------------------------------------------------------------------------

/** Most list entries read from a file: a card cannot have more non-empty groups than pieces times the depth, so this is generous. */
const MAX_ENTRIES = 20000;

const boolOr = (v: unknown, dflt: boolean): boolean => (typeof v === 'boolean' ? v : v === undefined || v === null ? dflt : Boolean(v));

/**
 * Reads the `groups` of a file. Never throws and never returns an empty set: garbage, a missing or wrong `v`, duplicate ids,
 * an id equal to a piece id, `__proto__` keys, cycles, stale keys, over-deep nesting, empty groups and scattered members all
 * come out as a valid set (or no set). A `v` newer than this program knows gives a warning and no groups. Only own keys are
 * read. Output key order is canonical (v, list, parent; parent keys in z order, then in list order), so normalising twice
 * gives the same value and a saved card diffs cleanly. `layers` may be reordered when scattered members had to be repaired.
 */
export function normalizeGroups(
  raw: unknown,
  layers: Layer[],
  warnings: string[],
  maxDepth: number = MAX_GROUP_DEPTH,
): { layers: Layer[]; groups?: GroupSet } {
  try {
    if (!isObj(raw)) return { layers };
    const v = raw.v;
    if (v !== 1) {
      if (typeof v === 'number' && v > 1) warnings.push(NEWER_GROUPS_WARNING);
      return { layers };
    }
    const layerIds = new Set<ID>();
    for (const l of layers) layerIds.add(l.id);
    const rawList = Array.isArray(raw.list) ? raw.list : [];
    const entries: Group[] = [];
    const seen = new Set<ID>();
    for (let i = 0; i < Math.min(rawList.length, MAX_ENTRIES); i++) {
      const e: unknown = rawList[i];
      if (!isObj(e) || !isSafeId(e.id) || layerIds.has(e.id) || seen.has(e.id)) continue;
      seen.add(e.id);
      entries.push({ id: e.id, name: typeof e.name === 'string' ? clipGroupName(e.name) : '', visible: boolOr(e.visible, true), locked: boolOr(e.locked, false) });
    }
    const names = entries.map((g) => g.name).filter(Boolean);
    for (const g of entries) {
      if (g.name) continue;
      g.name = nextGroupName({}, names);
      names.push(g.name);
    }
    const r = repairGroups(layers, { v: 1, list: entries, parent: isObj(raw.parent) ? raw.parent : {} }, maxDepth);
    const gs = r.groups;
    if (!gs) return { layers: r.layers };
    const parent: Record<ID, ID> = {};
    for (const l of r.layers) if (hasOwn(gs.parent, l.id)) parent[l.id] = gs.parent[l.id];
    for (const g of gs.list) if (hasOwn(gs.parent, g.id)) parent[g.id] = gs.parent[g.id];
    return { layers: r.layers, groups: { v: 1, list: gs.list, parent } };
  } catch {
    // a hostile or exotic value (a throwing getter, a revoked proxy): the card opens ungrouped rather than not at all
    return { layers };
  }
}

/** Warning shown when a file's grouping had to be repaired (an entry or a link dropped, a piece moved). */
export const DAMAGED_GROUPS_WARNING = 'Some of the grouping in this card was damaged and has been repaired.';

/**
 * Did normalising `raw` lose or change anything: a group, a link, a piece's place (`layersMoved`)? Not for a missing value
 * or a NEWER `v` (that one has its own warning). Never throws. The loader's test for DAMAGED_GROUPS_WARNING.
 */
export function groupsDamaged(raw: unknown, out: GroupSet | undefined, layersMoved: boolean): boolean {
  if (raw === undefined) return false;
  try {
    if (!isObj(raw)) return true;
    if (typeof raw.v === 'number' && raw.v > 1) return false;
    if (raw.v !== 1 || layersMoved || !Array.isArray(raw.list) || !isObj(raw.parent)) return true;
    if (!out) return raw.list.length > 0;
    return raw.list.length !== out.list.length || Object.keys(raw.parent).length !== Object.keys(out.parent).length;
  } catch {
    return true;
  }
}

/**
 * The project with normalised groups, for `setProject` (an opened or recovered card): the very same object when it has no
 * groups or they are already valid, else a copy with `normalizeGroups` applied. Never throws.
 */
export function normalizeProjectGroups<P extends Project>(p: P, warnings: string[] = []): P {
  if (p.groups === undefined || validateGroups(p) === null) return p;
  const g = normalizeGroups(p.groups, p.layers, warnings);
  const out = { ...p, layers: g.layers } as P;
  if (g.groups) out.groups = g.groups;
  else delete out.groups;
  return out;
}
