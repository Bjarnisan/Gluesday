/**
 * The Layers tree's behaviour as pure functions (docs/LAYER_GROUPS.md 6.4, 6.5, 6.7; gate GRP-27): the key table, where focus
 * goes, what a click on a row picks, how each row looks picked, which row is the tree's one Tab stop, and which closed groups a
 * pick must open. No React, no store: everything is a function of the rows and the project.
 *
 * The keys of the first release (focus on a row; a row focused by a mouse click leaves the arrows, Enter, Space, Home and End
 * to the card, where they nudge the picked piece and edit lettering):
 *
 *   Up / Down            previous / next visible row (Shift extends the pick)
 *   Home / End           first / last visible row
 *   Right                closed group: open it; open group: its first row; a piece: nothing
 *   Left                 open group: close it; otherwise the group row above it
 *   Enter / Space        pick it (Ctrl adds, Shift picks the range)
 *   F2                   rename
 *   H / L                hide / lock (on a group row: the group)
 *   + / - (or =)         raise / lower a piece by 0.5 mm (not tape, glue or a group)
 *   Delete / Backspace   delete the pick (focus moves to the next row)
 *   Ctrl+G / Ctrl+Shift+G  group / ungroup (focus lands on the new group row, or the first released row)
 *   Alt+Shift+Right / Left put in the group above / take out of the group
 */
import { deepMembers, groupIndex, isGroupSelected, piecesOf } from '../../model/groups';
import type { ID, Layer, Project } from '../../model/types';
import type { VisibleRow } from '../../state/groupUi';

type Structure = Pick<Project, 'layers' | 'groups'>;
/** What the tree functions need of a row (a `VisibleRow` fits). */
export type RowLite = Pick<VisibleRow, 'kind' | 'id' | 'depth' | 'parentId'> & { expanded?: boolean };

// ---------------------------------------------------------------------------
// The key table
// ---------------------------------------------------------------------------

export type TreeKeyAction =
  | { type: 'move'; to: 'prev' | 'next' | 'first' | 'last'; extend: boolean }
  | { type: 'open' }
  | { type: 'close' }
  | { type: 'child' }
  | { type: 'parent' }
  | { type: 'pick'; ctrl: boolean; shift: boolean }
  | { type: 'rename' }
  | { type: 'hide' }
  | { type: 'lock' }
  | { type: 'raise' }
  | { type: 'lower' }
  | { type: 'delete' }
  | { type: 'group' }
  | { type: 'ungroup' }
  | { type: 'putIn' }
  | { type: 'takeOut' };

export interface TreeKeyEvent {
  key: string;
  shift: boolean;
  /** Ctrl or Cmd. */
  ctrl: boolean;
  alt: boolean;
}

export interface TreeKeyContext {
  /** The row has the focus because of a mouse click: the arrows, Home, End, Enter and Space belong to the card. */
  byMouse: boolean;
  kind: 'layer' | 'group';
  /** Piece rows: the piece's kind (tape and glue lie flat: no height keys). */
  pieceKind?: Layer['kind'];
  /** Group rows: open. */
  expanded?: boolean;
  /** The row sits in a group (Left goes to it). */
  hasParent: boolean;
}

/** What a key does on a focused row. Null = not the tree's key (it goes on to the card). */
export function treeKeyAction(e: TreeKeyEvent, c: TreeKeyContext): TreeKeyAction | null {
  const k = e.key;
  const low = k.length === 1 ? k.toLowerCase() : k;
  const mod = e.ctrl || e.alt;

  // group commands and the keyboard put in / take out work however the row got the focus
  if (e.ctrl && !e.alt && low === 'g') return { type: e.shift ? 'ungroup' : 'group' };
  if (e.alt && e.shift && !e.ctrl && k === 'ArrowRight') return { type: 'putIn' };
  if (e.alt && e.shift && !e.ctrl && k === 'ArrowLeft') return { type: 'takeOut' };
  if (e.alt) return null;
  if (e.ctrl && k !== 'ArrowUp' && k !== 'ArrowDown' && k !== 'Enter' && k !== ' ') return null;

  if (k === 'Delete' || k === 'Backspace') return mod ? null : { type: 'delete' };
  if (k === 'F2') return { type: 'rename' };
  if (!mod && low === 'h') return { type: 'hide' };
  if (!mod && low === 'l') return { type: 'lock' };
  const flat = c.kind === 'group' || c.pieceKind === 'tape' || c.pieceKind === 'glue' || c.pieceKind === 'glitter';
  if (!mod && !flat && (k === '+' || k === '=')) return { type: 'raise' };
  if (!mod && !flat && k === '-') return { type: 'lower' };

  // (the rest is the list's only for a row the keyboard focused)
  if (c.byMouse) return null;
  if (k === 'ArrowDown') return { type: 'move', to: 'next', extend: e.shift };
  if (k === 'ArrowUp') return { type: 'move', to: 'prev', extend: e.shift };
  if (k === 'Enter' || k === ' ') return { type: 'pick', ctrl: e.ctrl, shift: e.shift };
  if (e.ctrl) return null;
  if (k === 'Home') return { type: 'move', to: 'first', extend: false };
  if (k === 'End') return { type: 'move', to: 'last', extend: false };
  if (k === 'ArrowRight') {
    if (c.kind !== 'group') return null;
    return c.expanded ? { type: 'child' } : { type: 'open' };
  }
  if (k === 'ArrowLeft') {
    if (c.kind === 'group' && c.expanded) return { type: 'close' };
    return c.hasParent ? { type: 'parent' } : null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Where focus goes
// ---------------------------------------------------------------------------

/** The row id a key moves to (prev / next / first / last); null when there is nowhere to go (the ends stay put). */
export function navTarget(rows: readonly RowLite[], fromId: ID, to: 'prev' | 'next' | 'first' | 'last'): ID | null {
  if (!rows.length) return null;
  const i = rows.findIndex((r) => r.id === fromId);
  let j: number;
  if (to === 'first') j = 0;
  else if (to === 'last') j = rows.length - 1;
  else if (i < 0) return null;
  else j = to === 'next' ? i + 1 : i - 1;
  if (j < 0 || j >= rows.length || j === i) return null;
  return rows[j].id;
}

/** The group row above a row (Left from a member). */
export function parentRowId(rows: readonly RowLite[], id: ID): ID | null {
  const r = rows.find((x) => x.id === id);
  return r?.parentId ?? null;
}

/** The first row inside an open group (Right on an open group). */
export function firstChildId(rows: readonly RowLite[], id: ID): ID | null {
  const i = rows.findIndex((r) => r.id === id);
  if (i < 0 || i + 1 >= rows.length) return null;
  return rows[i + 1].parentId === id ? rows[i + 1].id : null;
}

/** True when `id` is `ancestor` or sits (at any depth) in the group row `ancestor`. */
export function isInRow(rows: readonly RowLite[], id: ID, ancestor: ID): boolean {
  const byId = new Map<ID, RowLite>();
  for (const r of rows) byId.set(r.id, r);
  for (let cur = byId.get(id), n = 0; cur && n <= rows.length; cur = cur.parentId ? byId.get(cur.parentId) : undefined, n++) {
    if (cur.id === ancestor) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// What a click on a row picks
// ---------------------------------------------------------------------------

export interface RowPickMods {
  shift: boolean;
  /** Ctrl or Cmd. */
  ctrl: boolean;
}

/** The row that shows a piece or group: its own, else the nearest group row above it that is on screen (a closed group). */
export function rowIdFor(p: Structure, rows: readonly RowLite[], id: ID): ID | null {
  if (rows.some((r) => r.id === id)) return id;
  for (const a of groupIndex(p).ancestors(id)) if (rows.some((r) => r.id === a)) return a;
  return null;
}

/** The pieces a row stands for, top of the stack first (a group row: everything inside it, closed or not). */
function piecesTopFirst(p: Structure, id: ID): ID[] {
  return piecesOf(p, id).reverse();
}

/**
 * What clicking (or pressing Enter / Space on) a row picks. A piece row picks that piece; a group row picks everything inside
 * the group. Ctrl toggles the row's pieces; Shift picks the range of visible rows from the anchor (a group row stands for its
 * pieces), Ctrl+Shift adds the range to the pick. The anchor is the row last picked without Shift; a Shift range keeps it.
 */
export function pickFromRow(
  p: Structure,
  rows: readonly RowLite[],
  selection: readonly ID[],
  anchor: ID | null,
  id: ID,
  mods: RowPickMods,
): { selection: ID[]; anchor: ID | null } {
  const at = rows.findIndex((r) => r.id === id);
  const anchorRow = anchor === null ? null : rowIdFor(p, rows, anchor);
  const from = anchorRow === null ? -1 : rows.findIndex((r) => r.id === anchorRow);
  if (mods.shift && from >= 0 && at >= 0) {
    const range: ID[] = [];
    const seen = new Set<ID>();
    for (const r of rows.slice(Math.min(from, at), Math.max(from, at) + 1)) {
      for (const x of piecesTopFirst(p, r.id)) {
        if (!seen.has(x)) {
          seen.add(x);
          range.push(x);
        }
      }
    }
    return { selection: mods.ctrl ? [...new Set([...selection, ...range])] : range, anchor };
  }
  const mine = piecesOf(p, id);
  if (mods.ctrl) {
    const have = new Set(selection);
    const all = mine.length > 0 && mine.every((x) => have.has(x));
    if (all) {
      const drop = new Set(mine);
      return { selection: selection.filter((x) => !drop.has(x)), anchor: id };
    }
    return { selection: [...selection, ...mine.filter((x) => !have.has(x))], anchor: id };
  }
  return { selection: mine, anchor: id };
}

// ---------------------------------------------------------------------------
// How a row looks picked
// ---------------------------------------------------------------------------

/**
 * - `picked`: picked directly, as a unit (the note-yellow slip and the red index tab);
 * - `inside`: inside a picked group (a 40 % note tint, no tab);
 * - `tick`: a closed group with some picked pieces inside (a 3 px accent tick on its edge);
 * - `none`.
 */
export type PickState = 'none' | 'picked' | 'inside' | 'tick';

/** The picked state of every row. */
export function pickStates(p: Structure, rows: readonly RowLite[], selection: readonly ID[]): Map<ID, PickState> {
  const out = new Map<ID, PickState>();
  if (!rows.length) return out;
  const picked = new Set(selection);
  const gi = groupIndex(p);
  const full = new Set<ID>();
  for (const r of rows) if (r.kind === 'group' && isGroupSelected(p, r.id, selection)) full.add(r.id);
  const insideFull = (id: ID): boolean => gi.ancestors(id).some((a) => full.has(a) || isGroupSelected(p, a, selection));
  for (const r of rows) {
    if (r.kind === 'layer') {
      out.set(r.id, picked.has(r.id) ? (insideFull(r.id) ? 'inside' : 'picked') : 'none');
    } else if (full.has(r.id)) {
      out.set(r.id, insideFull(r.id) ? 'inside' : 'picked');
    } else if (!r.expanded && deepMembers(p, r.id).some((x) => picked.has(x))) {
      out.set(r.id, 'tick');
    } else out.set(r.id, 'none');
  }
  return out;
}

/**
 * The tree's one Tab stop: the row of the first picked piece (a picked group: its row), else the nearest row on screen above
 * it, else the top row. (A card without groups: the first picked piece with a row, else the top row, as ever.)
 */
export function tabStopId(p: Structure, rows: readonly RowLite[], selection: readonly ID[]): ID | undefined {
  if (!rows.length) return undefined;
  const gi = groupIndex(p);
  for (const id of selection) {
    const own = rowIdFor(p, rows, id);
    if (own === null) continue;
    // a group that is picked as a whole stands for its pieces: the outermost such group on screen
    let best = own;
    for (const a of gi.ancestors(id)) if (rows.some((r) => r.id === a) && isGroupSelected(p, a, selection)) best = a;
    return best;
  }
  return rows[0].id;
}

// ---------------------------------------------------------------------------
// Opening closed groups around a pick
// ---------------------------------------------------------------------------

/**
 * The closed groups a pick must open so the picked row is on screen (a piece picked on the card, an undo): every closed group
 * above a picked piece, except groups that are picked as a whole (a picked group stands for its pieces, so picking the group
 * row must not open it) and the groups inside those.
 */
export function ancestorsToReveal(p: Structure, selection: readonly ID[], closed: ReadonlySet<ID>): ID[] {
  if (closed.size === 0 || selection.length === 0) return [];
  const gi = groupIndex(p);
  if (gi.empty) return [];
  const out = new Set<ID>();
  for (const id of selection) {
    const chain = gi.ancestors(id); // nearest first
    // the outermost group picked as a whole: its row is what shows, so only the groups above it must be open
    let top = -1;
    for (let i = chain.length - 1; i >= 0; i--) {
      if (isGroupSelected(p, chain[i], selection)) {
        top = i;
        break;
      }
    }
    for (let i = top + 1; i < chain.length; i++) if (closed.has(chain[i])) out.add(chain[i]);
  }
  return [...out];
}

// ---------------------------------------------------------------------------
// Focus after a removal
// ---------------------------------------------------------------------------

/**
 * Where focus goes when the picked rows are deleted: the first row below the picked ones that is not picked itself (a member
 * of a picked group goes with it), else the nearest one above. Null when nothing stays.
 */
export function focusAfterRemoval(rows: readonly RowLite[], states: ReadonlyMap<ID, PickState>): ID | null {
  const gone = (r: RowLite) => {
    const s = states.get(r.id);
    return s === 'picked' || s === 'inside';
  };
  let last = -1;
  let first = -1;
  rows.forEach((r, i) => {
    if (gone(r)) {
      if (first < 0) first = i;
      last = i;
    }
  });
  if (last < 0) return null;
  for (let i = last + 1; i < rows.length; i++) if (!gone(rows[i])) return rows[i].id;
  for (let i = first - 1; i >= 0; i--) if (!gone(rows[i])) return rows[i].id;
  return null;
}
