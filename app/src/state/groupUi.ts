/**
 * Layer groups: what the Layers list remembers about them that is NOT the card.
 *
 *  - Which groups are CLOSED, per card, in the browser's localStorage under `lp-closed:<project.id>` (a JSON list of the
 *    CLOSED group ids; a new group starts open). Never in the project, never in undo, never sets "unsaved changes": nothing
 *    here touches the project store. Ids of groups that no longer exist are pruned on read. Storage that is missing or
 *    throws means "everything open", and a value set while storage refuses writes is kept in memory for the session.
 *  - `visibleRows(project, closed)`: the rows of the Layers list, flat, top of the stack first, built on the model's
 *    `treeRows`, with what a row shows (depth, kind, open or closed, own and inherited hidden / locked, counts).
 *
 * The pure helpers (parse, serialise, prune, toggle, openAncestorsOf) take and return plain sets; the module state below them
 * is a per-card cache over storage plus a counter that React hooks subscribe to.
 */
import { create } from 'zustand';
import { useStore } from './store';
import { deepMembers, groupIndex, treeRows } from '../model/groups';
import type { ID, Layer, Project } from '../model/types';

// ---------------------------------------------------------------------------
// Pure helpers on the closed set
// ---------------------------------------------------------------------------

/** localStorage key prefix; the card's id follows. */
export const CLOSED_KEY_PREFIX = 'lp-closed:';

export const closedStorageKey = (cardId: string): string => `${CLOSED_KEY_PREFIX}${cardId}`;

/** The one shared empty set (stable identity: a card with nothing closed always gets this object). */
export const NO_CLOSED: ReadonlySet<ID> = new Set<ID>();

/** The stored text as a set. Anything that is not a JSON list of strings (missing, junk, a wrong type) is read as nothing closed. */
export function parseClosed(raw: string | null | undefined): Set<ID> {
  const out = new Set<ID>();
  if (typeof raw !== 'string' || raw === '') return out;
  try {
    const v: unknown = JSON.parse(raw);
    if (Array.isArray(v)) for (const x of v) if (typeof x === 'string' && x !== '' && x !== '__proto__') out.add(x);
  } catch {
    /* junk: nothing closed */
  }
  return out;
}

/** The stored text: a JSON list, sorted so the same set always gives the same text. */
export function serializeClosed(closed: Iterable<ID>): string {
  return JSON.stringify([...closed].sort());
}

/** Drops ids that are not groups of this card. The very same set object when nothing had to go. */
export function pruneClosed(closed: ReadonlySet<ID>, p: Pick<Project, 'groups'>): ReadonlySet<ID> {
  if (closed.size === 0) return closed;
  const gi = groupIndex(p);
  let stale = false;
  for (const id of closed) {
    if (!gi.group(id)) {
      stale = true;
      break;
    }
  }
  if (!stale) return closed;
  const kept = new Set<ID>();
  for (const id of closed) if (gi.group(id)) kept.add(id);
  return kept.size ? kept : NO_CLOSED;
}

/** The set with one group opened or closed. The very same set object when it is already so. */
export function withClosed(closed: ReadonlySet<ID>, groupId: ID, isClosed: boolean): ReadonlySet<ID> {
  if (closed.has(groupId) === isClosed) return closed;
  const next = new Set(closed);
  if (isClosed) next.add(groupId);
  else next.delete(groupId);
  return next.size ? next : NO_CLOSED;
}

/** The set with this group flipped (an open one closes, a closed one opens). */
export function toggleClosed(closed: ReadonlySet<ID>, groupId: ID): ReadonlySet<ID> {
  return withClosed(closed, groupId, !closed.has(groupId));
}

/**
 * Opens every closed group that holds the piece(s), at any depth, so the row is on screen (picking a piece anywhere, undo).
 * The very same set object when none of them was closed.
 */
export function openAncestorsOf(p: Pick<Project, 'groups'>, closed: ReadonlySet<ID>, pieceIds: ID | readonly ID[]): ReadonlySet<ID> {
  if (closed.size === 0) return closed;
  const gi = groupIndex(p);
  if (gi.empty) return closed;
  let next: Set<ID> | null = null;
  for (const id of typeof pieceIds === 'string' ? [pieceIds] : pieceIds) {
    for (const a of gi.ancestors(id)) {
      if (!(next ?? closed).has(a)) continue;
      if (!next) next = new Set(closed);
      next.delete(a);
    }
  }
  return next ? (next.size ? next : NO_CLOSED) : closed;
}

// ---------------------------------------------------------------------------
// Per card state over localStorage
// ---------------------------------------------------------------------------

/** Closed set per card id as last read or written (stale ids may still sit in it: reads prune them). */
const cards = new Map<string, ReadonlySet<ID>>();
/** The pruned set last handed out per card, so a read returns the same object until something changes. */
const views = new Map<string, { base: ReadonlySet<ID>; groups: Project['groups']; view: ReadonlySet<ID> }>();

/** What React hooks subscribe to: bumped whenever a closed set changes. */
export const useGroupUi = create<{ rev: number }>(() => ({ rev: 0 }));
const bump = (): void => useGroupUi.setState((s) => ({ rev: s.rev + 1 }));

function storage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  try {
    return typeof localStorage !== 'undefined' && localStorage ? localStorage : null;
  } catch {
    return null; // (a storage that throws on access)
  }
}

function baseFor(cardId: string): ReadonlySet<ID> {
  const hit = cards.get(cardId);
  if (hit) return hit;
  let base: ReadonlySet<ID> = NO_CLOSED;
  try {
    const s = parseClosed(storage()?.getItem(closedStorageKey(cardId)));
    if (s.size) base = s;
  } catch {
    /* unreadable storage: everything open */
  }
  cards.set(cardId, base);
  return base;
}

function persist(cardId: string, closed: ReadonlySet<ID>): void {
  try {
    const s = storage();
    if (!s) return;
    if (closed.size) s.setItem(closedStorageKey(cardId), serializeClosed(closed));
    else s.removeItem(closedStorageKey(cardId));
  } catch {
    /* storage refuses writes (private mode, full): the session keeps its own copy in `cards` */
  }
}

/**
 * The closed groups of a card: only ids that are still groups of it (stale ones are pruned). Stable: the same object comes
 * back until the set or the card's groups change, so it can key `treeRows` and `visibleRows`.
 */
export function getClosedGroups(p: Pick<Project, 'id' | 'groups'> = useStore.getState().project): ReadonlySet<ID> {
  const base = baseFor(p.id);
  const hit = views.get(p.id);
  if (hit && hit.base === base && hit.groups === p.groups) return hit.view;
  const view = pruneClosed(base, p);
  views.set(p.id, { base, groups: p.groups, view });
  return view;
}

/** Applies a change to the card's closed set (the helpers above return the very same set when nothing changes). */
function update(p: Pick<Project, 'id' | 'groups'>, fn: (closed: ReadonlySet<ID>) => ReadonlySet<ID>): boolean {
  const cardId = p.id;
  const before = pruneClosed(baseFor(cardId), p); // (a write also drops the stale ids for good)
  const after = fn(before);
  if (after === before) return false;
  cards.set(cardId, after);
  persist(cardId, after);
  bump();
  return true;
}

/** Opens or closes one group (the caret). Returns true when it changed. Nothing here touches the project, undo or `dirty`. */
export function setGroupClosed(groupId: ID, isClosed: boolean, p: Pick<Project, 'id' | 'groups'> = useStore.getState().project): boolean {
  return update(p, (c) => withClosed(c, groupId, isClosed));
}

/** Flips one group between open and closed. Returns true when it is closed afterwards. */
export function toggleGroupOpen(groupId: ID, p: Pick<Project, 'id' | 'groups'> = useStore.getState().project): boolean {
  update(p, (c) => toggleClosed(c, groupId));
  return getClosedGroups(p).has(groupId);
}

/** Opens the closed groups that hold these pieces (picking a piece anywhere, undo). True when something opened. */
export function revealPieces(pieceIds: ID | readonly ID[], p: Pick<Project, 'id' | 'groups'> = useStore.getState().project): boolean {
  return update(p, (c) => openAncestorsOf(p, c, pieceIds));
}

/** Forgets what was read (tests; a different browser profile). Nothing is written to storage. */
export function resetGroupUi(): void {
  cards.clear();
  views.clear();
  bump();
}

/** The closed groups of the card on screen; re-renders when they change or the card does. */
export function useClosedGroups(): ReadonlySet<ID> {
  useGroupUi((s) => s.rev);
  const project = useStore((s) => s.project);
  return getClosedGroups(project);
}

// ---------------------------------------------------------------------------
// The rows of the Layers list
// ---------------------------------------------------------------------------

/** One row of the Layers list, as the panel draws it. Rows are plain data: no layer or group object is held. */
export interface VisibleRow {
  kind: 'layer' | 'group';
  id: ID;
  /** 0 = top level (aria-level - 1). */
  depth: number;
  parentId: ID | null;
  /** 1-based place among its siblings in the order shown (aria-posinset), and how many siblings there are (aria-setsize). */
  posInSet: number;
  setSize: number;
  /** The piece's or group's name. */
  name: string;
  /** Group rows: false when closed (aria-expanded). Piece rows: undefined (no aria-expanded). */
  expanded?: boolean;
  /** Pieces inside, at any depth (a group row); 1 for a piece row. */
  pieces: number;
  /** The row's OWN eye and lock flags (what its button shows). */
  visible: boolean;
  locked: boolean;
  /** Some group above it is hidden / locked. */
  hiddenByGroup: boolean;
  lockedByGroup: boolean;
  /** What the card does with it: hidden (own flag or a group above) and locked. */
  hidden: boolean;
  effectiveLocked: boolean;
  /** Group rows: pieces inside that are hidden / locked by their own flag or a group inside this one (the "1/2" nick); 0 on piece rows. */
  hiddenInside: number;
  lockedInside: number;
}

function buildRows(p: Project, closed: ReadonlySet<ID>): VisibleRow[] {
  const gi = groupIndex(p);
  const layerOf = new Map<ID, Layer>();
  for (const l of p.layers) layerOf.set(l.id, l);
  return treeRows(p, closed).map((r): VisibleRow => {
    const base = { id: r.id, depth: r.depth, parentId: r.parentId, posInSet: r.posInSet, setSize: r.setSize, pieces: r.pieces };
    if (r.kind === 'layer') {
      const l = layerOf.get(r.id)!;
      const hiddenByGroup = gi.hiddenByGroup(l.id);
      const lockedByGroup = gi.lockedByGroup(l.id);
      return {
        kind: 'layer', ...base, name: l.name, visible: l.visible, locked: l.locked,
        hiddenByGroup, lockedByGroup, hidden: !l.visible || hiddenByGroup, effectiveLocked: l.locked || lockedByGroup,
        hiddenInside: 0, lockedInside: 0,
      };
    }
    const g = gi.group(r.id)!;
    const hiddenByGroup = gi.hiddenByGroup(g.id);
    const lockedByGroup = gi.lockedByGroup(g.id);
    let hiddenInside = 0;
    let lockedInside = 0;
    for (const m of deepMembers(p, g.id)) {
      const l = layerOf.get(m)!;
      // groups strictly inside this one (nearest first, up to this group)
      const chain = gi.ancestors(m);
      const inner = chain.slice(0, chain.indexOf(g.id));
      if (!l.visible || inner.some((a) => !gi.group(a)!.visible)) hiddenInside++;
      if (l.locked || inner.some((a) => gi.group(a)!.locked)) lockedInside++;
    }
    return {
      kind: 'group', ...base, name: g.name, expanded: !closed.has(g.id), visible: g.visible, locked: g.locked,
      hiddenByGroup, lockedByGroup, hidden: !g.visible || hiddenByGroup, effectiveLocked: g.locked || lockedByGroup,
      hiddenInside, lockedInside,
    };
  });
}

const sameRow = (a: VisibleRow, b: VisibleRow): boolean => {
  for (const k of Object.keys(a) as (keyof VisibleRow)[]) if (a[k] !== b[k]) return false;
  return Object.keys(b).length === Object.keys(a).length;
};

/** What the rows depend on besides the groups and the closed set: per piece id, name and the two own flags. */
interface RowKey {
  ids: string[];
  names: string[];
  flags: number[];
}

const keyOf = (layers: readonly Layer[]): RowKey => ({
  ids: layers.map((l) => l.id),
  names: layers.map((l) => l.name),
  flags: layers.map((l) => (l.visible ? 1 : 0) | (l.locked ? 2 : 0)),
});

function sameKey(k: RowKey, layers: readonly Layer[]): boolean {
  if (k.ids.length !== layers.length) return false;
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    if (k.ids[i] !== l.id || k.names[i] !== l.name || k.flags[i] !== ((l.visible ? 1 : 0) | (l.locked ? 2 : 0))) return false;
  }
  return true;
}

let cache: { layers: readonly Layer[]; groups: Project['groups']; closed: ReadonlySet<ID>; key: RowKey; rows: readonly VisibleRow[] } | null = null;

/**
 * The rows of the Layers list: top of the stack first, a group row followed by its members, the members of a closed group
 * left out. Memoised on the structure: while a piece is dragged (its transform changes, nothing else) the very same array
 * comes back, and after a change every row that did not change keeps its object, so a memoised row does not re-render.
 * `closed` is `getClosedGroups(project)`. Do not mutate the result.
 */
export function visibleRows(p: Project, closed: ReadonlySet<ID> = getClosedGroups(p)): readonly VisibleRow[] {
  const c = cache;
  if (c && c.groups === p.groups && c.closed === closed && (c.layers === p.layers || sameKey(c.key, p.layers))) {
    c.layers = p.layers;
    return c.rows;
  }
  let rows: readonly VisibleRow[] = buildRows(p, closed);
  if (c) {
    const old = new Map<ID, VisibleRow>();
    for (const r of c.rows) old.set(r.id, r);
    const reused = rows.map((r) => {
      const o = old.get(r.id);
      return o && sameRow(o, r) ? o : r;
    });
    rows = reused.length === c.rows.length && reused.every((r, i) => r === c.rows[i]) ? c.rows : reused;
  }
  cache = { layers: p.layers, groups: p.groups, closed, key: keyOf(p.layers), rows };
  return rows;
}

/** The rows of the card on screen. */
export function useVisibleRows(): readonly VisibleRow[] {
  const project = useStore((s) => s.project);
  const closed = useClosedGroups();
  return visibleRows(project, closed);
}
