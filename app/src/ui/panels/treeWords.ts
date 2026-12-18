/**
 * The words of the Layers tree: row labels, tooltips, accessible names and drop chips, exactly as docs/LAYER_GROUPS.md
 * section 8 and 6.1 give them. Plain words only ("group", "piece", "pieces inside"): no unit, level, node, wrapper or pile.
 * Names inside tooltips and chips are cut to 24 characters (`labelName`); accessible names keep the whole name.
 * Pure functions, no React.
 */
import { labelName } from '../../state/groupOps';

/** The tree's accessible name. */
export const TREE_ARIA_LABEL = 'Pieces and groups on the card';

const q = (name: string): string => `“${labelName(name)}”`;
const pieces = (n: number): string => `${n} ${n === 1 ? 'piece' : 'pieces'}`;

// ---- the caret --------------------------------------------------------------------------------------------------

/** The caret's tooltip and accessible name: `Open “Snowman”` while closed, `Close “Snowman”` while open. */
export const caretTitle = (name: string, open: boolean): string => `${open ? 'Close' : 'Open'} ${q(name)}`;

// ---- the row ----------------------------------------------------------------------------------------------------

/** A group row's tooltip. */
export const groupRowTitle = (n: number): string => `Group of ${pieces(n)} — double-click the name to rename`;

export interface RowLabelInput {
  name: string;
  /** 'group', or the lower-case kind words of a piece ("photo cut-out"). */
  kind: 'group' | string;
  /** Group rows: pieces inside. */
  pieces?: number;
  /** Effective state (the row's own flag or a group above). */
  hidden: boolean;
  locked: boolean;
  /** Group rows: some pieces inside are hidden / locked (and the group itself is not). */
  someHidden?: boolean;
  someLocked?: boolean;
}

/** The row's accessible name (6.1): `Snowman, group of 4 pieces, hidden` or `Christmas tree, photo cut-out, locked`. */
export function rowAriaLabel(r: RowLabelInput): string {
  const parts = [r.name, r.kind === 'group' ? `group of ${pieces(r.pieces ?? 0)}` : r.kind];
  if (r.hidden) parts.push('hidden');
  if (r.locked) parts.push('locked');
  if (r.someHidden && !r.hidden) parts.push('some pieces are hidden');
  if (r.someLocked && !r.locked) parts.push('some pieces are locked');
  return parts.join(', ');
}

// ---- the eye and the lock ---------------------------------------------------------------------------------------

export interface EyeInput {
  name: string;
  /** The row's own eye flag. */
  visible: boolean;
  /** Name of the group above that hides it, if one does. */
  hiddenBy: string | null;
  group: boolean;
  /** Group rows: some pieces inside are already hidden. */
  someHidden?: boolean;
}

/** The tooltip of an eye. A piece row keeps its old words ("Hide" / "Show"). */
export function eyeTitle(e: EyeInput): string {
  if (e.hiddenBy !== null && e.visible) return `Hidden because ${q(e.hiddenBy)} is hidden`;
  if (!e.group) return e.visible ? 'Hide' : 'Show';
  if (!e.visible) return `Show ${q(e.name)} and its pieces`;
  if (e.someHidden) return `Hide ${q(e.name)} (some pieces inside are already hidden)`;
  return `Hide ${q(e.name)} and its pieces`;
}

/** The accessible name of an eye is the ACTION: `Hide Snowman` / `Show Snowman`. */
export const eyeAriaLabel = (name: string, visible: boolean): string => `${visible ? 'Hide' : 'Show'} ${name}`;

export interface LockInput {
  name: string;
  locked: boolean;
  /** Name of the group above that locks it, if one does. */
  lockedBy: string | null;
  group: boolean;
}

/** The tooltip of a lock. A piece row keeps its old words. */
export function lockTitle(l: LockInput): string {
  if (l.lockedBy !== null && !l.locked) return `Locked because ${q(l.lockedBy)} is locked`;
  if (!l.group) return l.locked ? 'Unlock' : 'Lock (stops accidental moves)';
  return l.locked ? `Unlock ${q(l.name)}` : `Lock ${q(l.name)} (stops accidental moves)`;
}

/** The accessible name of a lock is the ACTION: `Lock Snowman` / `Unlock Snowman`. */
export const lockAriaLabel = (name: string, locked: boolean): string => `${locked ? 'Unlock' : 'Lock'} ${name}`;

/** The "1/2" paper nick on a group's eye or lock when only some pieces inside are hidden or locked. */
export const nickText = (some: number, all: number): string => `${some}/${all}`;

// ---- drag and drop ----------------------------------------------------------------------------------------------

export const dropPutIn = (name: string): string => `Put in ${q(name)}`;
export const dropTakeOut = (name: string): string => `Take out of ${q(name)}`;
export const DROP_BEHIND = 'Behind everything';
