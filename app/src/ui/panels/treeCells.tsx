/**
 * The parts the Layers tree's two kinds of row share (docs/LAYER_GROUPS.md section 6): the row shell (the `treeitem` with its
 * levels, keys, drag handlers and drop line), the caret / eye / lock cells (fixed 44 px columns: hiding a button never moves
 * the name), and the name with its inline rename box.
 *
 * The rows are a FLAT list of siblings (no wrapper element per group), so the arrow-key code stays sibling based and the open
 * group's sheet and rail are drawn by the child rows' own pseudo-elements.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ID, Layer } from '../../model/types';
import type { VisibleRow } from '../../state/groupUi';
import { Icon, TextInput, type IconName } from '../kit';
import { chipPolygon, hash32, strHash } from '../kit/paperGeometry';
import { Setting } from '../level/Setting';
import { useUiTheme } from '../theme/useUiTheme';
import { groupControlLevel, type GroupControlId } from './groupLevels';
import type { RowPickMods, PickState, TreeKeyAction } from './treeKeys';
import { treeKeyAction } from './treeKeys';
import { useToolPrefs } from './toolPrefs';
import './layersTree.css';

// ---------------------------------------------------------------------------
// What the panel hands every row (one stable object)
// ---------------------------------------------------------------------------

export interface TreeHandlers {
  /** A click on a row (or Enter / Space): picks what the row stands for. */
  pick(id: ID, mods: RowPickMods): void;
  /** A key the row did not handle itself (moving, folding, deleting, grouping ...). */
  action(action: TreeKeyAction, id: ID): void;
  /** The caret: open or close a group. */
  toggleOpen(groupId: ID): void;
  dragStart(id: ID, e: React.DragEvent): void;
  dragOver(id: ID, e: React.DragEvent): void;
  drop(id: ID, e: React.DragEvent): void;
  dragEnd(): void;
  /** Right-click on a row (the list opens the piece menu for a piece's row; a group's row keeps the browser's own menu off). */
  contextMenu(id: ID, e: React.MouseEvent): void;
}

/** What a row draws while something is dragged over it. */
export interface RowDrop {
  /** above / below: the 3 px line with its bead on that edge; into: the dashed outline; null: nothing (refused). */
  edge: 'above' | 'below' | 'into' | null;
  /** The level of the destination, for the bead. */
  depth: number;
  /** `Put in “Snowman”`, `Take out of “Snowman”`, `Behind everything`. */
  chip: string | null;
  /** Not allowed here (the cursor says so; the status line says why). */
  refused: boolean;
}

/** The row has the focus because of a mouse click: decided when it gets the focus (a pointer is down at that moment), or when the row that already has the focus is clicked. */
export function useByMouse() {
  const byMouse = useRef(false);
  const pointerDown = useRef(false);
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerDown.current = true;
    const release = () => {
      pointerDown.current = false;
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    if (document.activeElement === e.currentTarget) byMouse.current = true;
  };
  const onFocus = (e: React.FocusEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) byMouse.current = pointerDown.current;
  };
  return { byMouse, onPointerDown, onFocus };
}

// ---------------------------------------------------------------------------
// The row shell
// ---------------------------------------------------------------------------

export interface TreeRowProps {
  row: VisibleRow;
  /** `is-...` classes of the row's own state, already composed. */
  className: string;
  pick: PickState;
  tabbable: boolean;
  renaming: boolean;
  ariaLabel: string;
  title?: string;
  drop: RowDrop | null;
  pieceKind?: Layer['kind'];
  handlers: TreeHandlers;
  /** A key the row handles itself (rename, hide, lock, raise, lower). True = handled. */
  onLocalAction(action: TreeKeyAction): boolean;
  children: ReactNode;
}

/**
 * The same row but for its place among the others. A piece more or less gives every row beside it another "n of 154": nothing that is seen, so no row is
 * drawn for it, and the list writes those two itself (tellPlaces).
 */
export function samePlaced(a: VisibleRow, b: VisibleRow): boolean {
  if (a === b) return true;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof VisibleRow>;
  keys.delete('posInSet');
  keys.delete('setSize');
  for (const k of keys) if (a[k] !== b[k]) return false;
  return true;
}
/** Each row's place for a screen reader, where it is another than it was drawn with. Rows far from sight stand in blocks (listWindow.ts). */
export function tellPlaces(list: HTMLElement | null, rows: readonly VisibleRow[]): void {
  const by = new Map(rows.map((r) => [r.id, r]));
  const nodes = Array.from(list?.children ?? []).flatMap((el) => (el.getAttribute('data-node-id') === null ? Array.from(el.children) : [el]));
  for (const el of nodes) {
    const r = by.get(el.getAttribute('data-node-id') ?? '');
    if (!r) continue;
    for (const [name, v] of [['aria-posinset', `${r.posInSet}`], ['aria-setsize', `${r.setSize}`]] as const) if (el.getAttribute(name) !== v) el.setAttribute(name, v);
  }
}

export function TreeRow(props: TreeRowProps) {
  const { row, handlers } = props;
  const mouse = useByMouse();
  const selected = props.pick === 'picked' || props.pick === 'inside';
  const isGroup = row.kind === 'group';
  return (
    <div
      data-level-chrome="row"
      className={`lp-row ${props.className} ${props.drop?.edge ? `drop-${props.drop.edge}` : ''} ${props.drop?.refused ? 'drop-refused' : ''}`}
      draggable={!props.renaming}
      onDragStart={(e) => handlers.dragStart(row.id, e)}
      onDragOver={(e) => handlers.dragOver(row.id, e)}
      onDrop={(e) => handlers.drop(row.id, e)}
      onDragEnd={handlers.dragEnd}
      onClick={(e) => handlers.pick(row.id, { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey })}
      onPointerDown={mouse.onPointerDown}
      onFocus={mouse.onFocus}
      onContextMenu={(e) => handlers.contextMenu(row.id, e)}
      role="treeitem"
      aria-level={row.depth + 1}
      aria-posinset={row.posInSet}
      aria-setsize={row.setSize}
      aria-expanded={isGroup ? !!row.expanded : undefined}
      aria-selected={selected}
      aria-label={props.ariaLabel}
      tabIndex={props.tabbable ? 0 : -1}
      // keyboard: the table of treeKeys.ts. Up / Down move between rows (Shift extends the pick), Right / Left fold, Enter / Space
      // pick (Ctrl adds, Shift ranges), F2 renames, H and L hide and lock, + / - raise and lower a piece, Delete deletes,
      // Ctrl+G / Ctrl+Shift+G group and ungroup, Alt+Shift+Right / Left put in and take out
      onKeyDown={(e) => {
        if (props.renaming || e.target !== e.currentTarget) return;
        const action = treeKeyAction(
          { key: e.key, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey },
          { byMouse: mouse.byMouse.current, kind: row.kind, pieceKind: props.pieceKind, expanded: row.expanded, hasParent: row.parentId !== null },
        );
        if (!action) return;
        // (stop it here: the card would nudge the picked piece, delete, or take the shortcut a second time)
        e.preventDefault();
        e.stopPropagation();
        if (!props.onLocalAction(action)) handlers.action(action, row.id);
      }}
      data-node-id={row.id}
      data-layer-id={isGroup ? undefined : row.id}
      data-group-id={isGroup ? row.id : undefined}
      data-parent-id={row.parentId ?? undefined}
      data-depth={row.depth}
      style={row.depth ? ({ ['--lp-depth' as string]: row.depth } as React.CSSProperties) : undefined}
      title={props.title}
    >
      {props.children}
      {props.drop && (props.drop.edge === 'above' || props.drop.edge === 'below') && (
        <span className={`lp-dropline is-${props.drop.edge}`} style={{ ['--lp-line-depth' as string]: props.drop.depth } as React.CSSProperties} aria-hidden />
      )}
      {props.drop?.chip && (
        <span className={`lp-chip is-${props.drop.edge ?? 'into'}`} aria-hidden>
          {props.drop.chip}
        </span>
      )}
    </div>
  );
}

/**
 * A row far from sight (listWindow.ts): its name and its small picture on a slip, and all that a screen reader is told of a row. It has no handlers of its own: a
 * click that reaches it before the whole row stands there is taken by the list.
 */
export function FarRow(props: { row: VisibleRow; name: string; label: string; pick: PickState; thumb: React.ReactNode }) {
  const { row } = props;
  return (
    <div
      className="lp-far"
      data-level-chrome="row"
      role="treeitem"
      aria-level={row.depth + 1}
      aria-posinset={row.posInSet}
      aria-setsize={row.setSize}
      aria-expanded={row.kind === 'group' ? !!row.expanded : undefined}
      aria-selected={props.pick === 'picked' || props.pick === 'inside'}
      aria-label={props.label}
      data-node-id={row.id}
      data-layer-id={row.kind === 'group' ? undefined : row.id}
      style={row.depth ? ({ ['--lp-depth' as string]: row.depth } as React.CSSProperties) : undefined}
    >
      {props.thumb}
      {props.name}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Buttons in the fixed 44 px columns
// ---------------------------------------------------------------------------

/**
 * The kit's icon chip (same classes, same hand-cut paper polygon as `IconButton`), with what `IconButton` cannot do: a tooltip
 * that differs from the accessible name, and no `aria-pressed` (the name is the ACTION, "Hide Snowman", so name and state do
 * not contradict). It is out of the Tab order: the row is the one stop, and H, L, Left and Right reach it.
 */
export function RowButton(props: {
  icon: IconName;
  ariaLabel: string;
  title: string;
  /** The row's own flag is on (a hidden piece's eye, a locked piece's lock): the chip is drawn pressed. */
  active?: boolean;
  /** The state comes from a group above (the glyph is drawn at half strength). */
  inherited?: boolean;
  /** Seed of the paper cut (the same text for every row: the same cut). */
  seedKey: string;
  variant?: 'chip' | 'plain';
  onClick(): void;
}) {
  const theme = useUiTheme();
  const seed = strHash(props.seedKey);
  const vars = {
    ['--chip-clip' as string]: chipPolygon(seed, theme.edges.chipAmp),
    ['--chip-rot' as string]: `${((hash32(seed, 99) - 0.5) * 2 * 2.2).toFixed(2)}deg`,
  } as React.CSSProperties;
  return (
    <button
      type="button"
      className={`pk-iconbtn pk-iconbtn-${props.variant ?? 'chip'} pk-size-sm ${props.active ? 'is-active' : ''} ${props.inherited ? 'is-inherited' : ''}`}
      onClick={props.onClick}
      title={props.title}
      aria-label={props.ariaLabel}
      tabIndex={-1}
      style={vars}
    >
      <Icon name={props.icon} />
    </button>
  );
}

const stop = (e: React.MouseEvent) => e.stopPropagation();

/** A fixed column of the row: the button inside it declares its Simple/All level (the column stays when the button hides). */
export function Cell(props: { kind: 'caret' | 'eye' | 'lock'; control?: GroupControlId; children: ReactNode; nick?: string }) {
  const inner = props.control ? <Setting level={groupControlLevel(props.control)}>{props.children}</Setting> : props.children;
  return (
    <span className={`lp-cell lp-cell-${props.kind}`} onClick={stop}>
      {inner}
      {props.nick && (
        <span className="lp-nick" aria-hidden>
          {props.nick}
        </span>
      )}
    </span>
  );
}

// ---------------------------------------------------------------------------
// The name
// ---------------------------------------------------------------------------

/**
 * The name, and its inline box (double-click, F2 or `toolPrefs.renamingId`, which may hold a group id): Enter or a click away
 * commits, Esc cancels. The whole name is selected, so typing replaces it.
 */
export function RowName(props: {
  id: ID;
  text: string;
  /** What the box starts with. */
  current: string;
  renaming: boolean;
  /** Commit or cancel. The box has closed when this is called. */
  onFinish(commit: boolean, value: string): void;
  ariaLabel?: string;
}) {
  const [name, setName] = useState(props.current);
  const done = useRef(false);
  // a rename started from elsewhere (renamingId set by a shortcut) starts from the current name
  useEffect(() => {
    if (props.renaming) {
      done.current = false;
      setName(props.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.renaming]);
  const finish = (commit: boolean, refocus = false) => {
    if (done.current) return;
    done.current = true;
    props.onFinish(commit, name);
    useToolPrefs.getState().set({ renamingId: null });
    // Enter and Esc: the box goes away with the focus in it, so the focus goes back to the row (a keyboard user keeps their place).
    // A click away (blur) leaves the focus where the person put it.
    if (refocus) {
      const id = props.id;
      requestAnimationFrame(() => {
        if (document.activeElement && document.activeElement !== document.body) return;
        document.querySelector<HTMLElement>(`.lp-list [data-node-id="${CSS.escape(id)}"]`)?.focus();
      });
    }
  };
  return (
    <span
      className="lp-name"
      onDoubleClick={(e) => {
        e.stopPropagation();
        setName(props.current);
        useToolPrefs.getState().set({ renamingId: props.id });
      }}
    >
      {props.renaming ? (
        <span
          className="lp-rename"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') finish(false, true);
          }}
          onBlur={() => finish(true)}
          // the whole name is selected, so typing replaces it (a React focus event bubbles from the input)
          onFocus={(e) => {
            if (e.target instanceof HTMLInputElement) e.target.select();
          }}
        >
          <TextInput value={name} onChange={setName} onEnter={() => finish(true, true)} autoFocus ariaLabel={props.ariaLabel} />
        </span>
      ) : (
        <span className="lp-name-text">{props.text}</span>
      )}
    </span>
  );
}
