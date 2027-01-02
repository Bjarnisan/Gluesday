/**
 * The Layers tree (top of the stack first): pieces and groups in one flat `role="tree"` of `treeitem` rows with levels
 * (docs/LAYER_GROUPS.md section 6). A piece row: thumbnail, kind, name (double-click to rename), height, eye, lock. A group row
 * (GroupRow.tsx): caret, group icon, name, eye, lock. Click picks (Ctrl adds, Shift ranges), drag reorders, puts in or takes
 * out of a group, and the keys of treeKeys.ts do the same from the keyboard. The Card row stays below the tree.
 * OWNER: panels/viewport agent.
 */
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { ContextMenuState } from '../viewport/ContextMenu';
import { ContextMenu } from '../viewport/ContextMenuLater';
import { piecesOf, ungroupTargets } from '../../model/groups';
import { isBehind, isWindow } from '../../model/candle';
import type { ID, Layer } from '../../model/types';
import { useListPick } from './panelPick';
import { useListLater } from './listLater';
import { deletePicked, groupSelection, moveRelative, putInGroupAbove, takeOutOfGroup, ungroupSelection } from '../../state/groupOps';
import { getClosedGroups, setGroupClosed, visibleRows, type VisibleRow } from '../../state/groupUi';
import { useStore } from '../../state/store';
import { ARRANGE_HINT, arrangeCard, canArrange } from '../../state/arrange';
import { Button, Icon, IconButton, Panel, type IconName } from '../kit';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import { GroupRow } from './GroupRow';
import { LayerThumb } from './LayerThumb';
import { DUPLICATE_HINT, duplicateSelection, editLayers, KIND_LABEL, restackSelection } from './layerOps';
import { dropPlan, dropZone, type DropPlan, type DropZone } from './dropPlan';
import { Cell, FarRow, RowButton, RowName, samePlaced, tellPlaces, TreeRow, type RowDrop, type TreeHandlers } from './treeCells';
import {
  ancestorsToReveal,
  firstChildId,
  focusAfterRemoval,
  isInRow,
  navTarget,
  parentRowId,
  pickFromRow,
  pickStates,
  rowIdFor,
  tabStopId,
  type PickState,
  type RowPickMods,
  type TreeKeyAction,
} from './treeKeys';
import { DROP_BEHIND, TREE_ARIA_LABEL, eyeAriaLabel, eyeTitle, lockAriaLabel, lockTitle, rowAriaLabel } from './treeWords';
import { EXIT_MS, useExitList } from '../kit/useExit';
import { useToolPrefs } from './toolPrefs';
import { mmNum } from './format';
import { sameForRow, useListView, type RowFacts } from './listView';
import { blockHeight, MARGIN_ROWS, partsOf, useListWindow } from './listWindow';
import './layersTree.css';

const openCardStyle = () => useStore.getState().setUi({ rightTab: 'style' });

const KIND_ICON: Record<Layer['kind'], IconName> = { image: 'image', text: 'text', shape: 'shape', tape: 'tape', glue: 'glue', glitter: 'glitter', craft: 'craftbox' };

let anchorId: ID | null = null;

// ---------------------------------------------------------------------------
// A piece's row
// ---------------------------------------------------------------------------

interface RowProps {
  layer: Layer;
  row: VisibleRow;
  facts: RowFacts;
  dpi: number;
  pick: PickState;
  renaming: boolean;
  /** The one row Tab reaches (the first picked, else the top row): the arrow keys move between rows. */
  tabbable: boolean;
  drop: RowDrop | null;
  /** The card has groups: every row keeps a 28 px caret column so the names line up. */
  hasGroups: boolean;
  /** Name of the group above that hides / locks this piece. */
  hiddenBy: string | null;
  lockedBy: string | null;
  handlers: TreeHandlers;
  /** In or near sight (listWindow.ts); else only its name is drawn. */
  whole: boolean;
}

const rowPropsEqual = (a: RowProps, b: RowProps) =>
  sameForRow(a.layer, b.layer) &&
  samePlaced(a.row, b.row) &&
  a.facts === b.facts &&
  a.dpi === b.dpi &&
  a.pick === b.pick &&
  a.renaming === b.renaming &&
  a.tabbable === b.tabbable &&
  a.drop === b.drop &&
  a.hasGroups === b.hasGroups &&
  a.hiddenBy === b.hiddenBy &&
  a.lockedBy === b.lockedBy &&
  a.handlers === b.handlers &&
  a.whole === b.whole;

const nameOf = (l: Layer): string => l.name || KIND_LABEL[l.kind];
const labelOf = (l: Layer, row: VisibleRow): string => rowAriaLabel({ name: nameOf(l), kind: KIND_LABEL[l.kind].toLowerCase(), hidden: row.hidden, locked: row.effectiveLocked });

const LayerRow = memo(function LayerRow(props: RowProps) {
  const { layer, row, pick } = props;
  return props.whole ? <WholeLayerRow {...props} /> : <FarRow row={row} name={nameOf(layer)} label={labelOf(layer, row)} pick={pick} thumb={<LayerThumb layer={layer} dpi={props.dpi} far faint={row.hidden} />} />;
}, rowPropsEqual);

function WholeLayerRow(props: RowProps) {
  const { layer: l, row, pick } = props;
  const shown = nameOf(l);
  // (nothing here asks the store: the list has one subscription for all rows, listView.ts)
  const { hold, mayTear } = props.facts;
  // (to 0.05 mm, the Height slider's step: 0.15 + 0.5 = 0.65, not 0.7)
  const bump = (d: number) => editLayers([l.id], (x) => void (x.elevationMm = Math.max(0, Math.round((x.elevationMm + d) * 20) / 20)), 'Height', `h-${l.id}`);
  const toggleVisible = () => editLayers([l.id], (d) => void (d.visible = !d.visible), l.visible ? 'Hide' : 'Show');
  const toggleLocked = () => editLayers([l.id], (d) => void (d.locked = !d.locked), l.locked ? 'Unlock' : 'Lock');
  const onLocalAction = (a: TreeKeyAction): boolean => {
    if (a.type === 'rename') useToolPrefs.getState().set({ renamingId: l.id });
    else if (a.type === 'raise' || a.type === 'lower') bump(a.type === 'raise' ? 0.5 : -0.5);
    else if (a.type === 'hide') toggleVisible();
    else if (a.type === 'lock') toggleLocked();
    else return false;
    return true;
  };
  const classes = [
    pick === 'picked' ? 'is-selected' : '',
    pick === 'inside' ? 'is-inside' : '',
    l.visible ? '' : 'is-hidden',
    row.hiddenByGroup ? 'is-hidden-by-group' : '',
    l.locked ? 'is-locked' : '',
    row.lockedByGroup ? 'is-locked-by-group' : '',
    row.depth > 0 ? 'is-child' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <TreeRow
      row={row}
      className={classes}
      pick={pick}
      tabbable={props.tabbable}
      renaming={props.renaming}
      ariaLabel={labelOf(l, row)}
      title={KIND_LABEL[l.kind]}
      drop={props.drop}
      pieceKind={l.kind}
      handlers={props.handlers}
      onLocalAction={onLocalAction}
    >
      <span className="lp-grip" aria-hidden>
        ⋮⋮
      </span>
      {props.hasGroups && <span className="lp-cell lp-cell-caret" aria-hidden />}
      <LayerThumb layer={l} dpi={props.dpi} />
      <span className="lp-kind">
        <Icon name={KIND_ICON[l.kind]} />
      </span>
      {/* (the slip lies under the name: beside it, it left the name 18 to 42 px) */}
      <span className="lp-words">
      <RowName
        id={l.id}
        text={shown}
        current={l.name}
        renaming={props.renaming}
        onFinish={(commit, value) => {
          if (commit && value.trim() && value !== l.name) editLayers([l.id], (d) => void (d.name = value.trim()), 'Rename');
        }}
      />
      {!(l.kind === 'text' && l.written) && !isWindow(l) && !isBehind(l) && (
      <span className={`lp-hold lp-hold-${hold.kind}`} title={hold.tip}>
        {hold.short}
      </span>
      )}
      {(isBehind(l) || isWindow(l)) && (
        <span className="lp-hold" title={isWindow(l) ? 'A hole through the card' : 'Glued behind the card: a candle shows it'}>
          {isWindow(l) ? 'window' : 'behind'}
        </span>
      )}
      {/* DOC-098: in For keeps, a glued piece that would probably tear through when lifted wears a small badge */}
      {mayTear && (
        <span className="lp-tug" data-testid="tug-badge" title="Peels off, may tear: thin paper and strong glue">
          may tear
        </span>
      )}
      </span>
      {l.kind === 'tape' || l.kind === 'glue' || l.kind === 'glitter' || l.kind === 'craft' || isWindow(l) || isBehind(l) ? (
        // tape, glue and glitter lie flat on whatever is below: no height
        <span className="lp-height" aria-hidden />
      ) : (
        <span className="lp-height" onClick={(e) => e.stopPropagation()} title="Height above the card (mm): higher = longer shadow">
          {/* (not in the Tab order: + and - on the focused row do the same) */}
          {/* at Simple the number stays and the two buttons go (the column keeps its width): Height is in the piece's own panel */}
          <Setting level="all">
            <button type="button" className="lp-h-btn" onClick={() => bump(0.5)} tabIndex={-1} aria-label="Raise piece">
              ▲
            </button>
          </Setting>
          <span className="lp-h-val">{mmNum(l.elevationMm)}</span>
          <Setting level="all">
            <button type="button" className="lp-h-btn" onClick={() => bump(-0.5)} tabIndex={-1} aria-label="Lower piece" disabled={l.elevationMm <= 0}>
              ▼
            </button>
          </Setting>
        </span>
      )}
      <span className="lp-btns">
        {/* (the row is the tree's one Tab stop: these two stay clickable but are out of the Tab order) */}
        <Cell kind="eye">
          <RowButton
            icon={l.visible ? 'eye' : 'eye-off'}
            active={!l.visible}
            inherited={row.hiddenByGroup}
            seedKey={l.visible ? 'Hideeye' : 'Showeye-off'}
            title={eyeTitle({ name: shown, visible: l.visible, hiddenBy: props.hiddenBy, group: false })}
            ariaLabel={eyeAriaLabel(shown, l.visible)}
            onClick={toggleVisible}
          />
        </Cell>
        <Cell kind="lock">
          {/* at Simple a lock shows only where there is one (its own or its group's): locking is in the right-click menu */}
          <Setting level="all" keepWhen={l.locked || row.lockedByGroup}>
          <RowButton
            icon={l.locked ? 'lock' : 'unlock'}
            active={l.locked}
            inherited={row.lockedByGroup}
            seedKey={l.locked ? 'Unlocklock' : 'Lock (stops accidental moves)unlock'}
            title={lockTitle({ name: shown, locked: l.locked, lockedBy: props.lockedBy, group: false })}
            ariaLabel={lockAriaLabel(shown, l.locked)}
            onClick={toggleLocked}
          />
          </Setting>
        </Cell>
      </span>
    </TreeRow>
  );
}

// ---------------------------------------------------------------------------
// The panel
// ---------------------------------------------------------------------------

interface DragState {
  id: ID;
  over: ID | 'card' | null;
  zone: DropZone;
  plan: DropPlan | null;
}

const st = () => useStore.getState();
const nowRows = (): readonly VisibleRow[] => visibleRows(st().project, getClosedGroups(st().project));

/** The drop a row draws for a plan (one object per plan, so a memoised row re-renders only when its drop changes). */
function dropOf(plan: DropPlan | null): RowDrop | null {
  if (!plan) return null;
  if (!plan.ok) return { edge: null, depth: 0, chip: null, refused: true };
  if (!plan.mark) return null;
  return { edge: plan.mark.edge === 'card' ? null : plan.mark.edge, depth: plan.mark.depth, chip: plan.chip, refused: false };
}

export function LayersPanel() {
  // (the picks wait while a hand holds something on the card; many new pieces come one picture later: listLater.ts)
  const { view, selection, catchUp } = useListLater(useListView(), useListPick());
  const { layers, rows, facts, groups, dpi } = view;
  const renamingId = useToolPrefs((s) => s.renamingId);
  const [drag, setDrag] = useState<DragState | null>(null);
  /** The right-click menu of a piece's row (the card's piece menu, with Rename on top). */
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  // the ref is the source of truth during a drag (events can arrive faster than React re-renders)
  const dragRef = useRef(drag);
  const updateDrag = useCallback((d: DragState | null) => {
    dragRef.current = d;
    setDrag(d);
  }, []);
  const listRef = useRef<HTMLDivElement>(null);
  const latest = useRef(catchUp);
  latest.current = catchUp;
  /** The row that should get the focus once the list has re-drawn (after a group, an ungroup, a delete, a fold). */
  const pendingFocus = useRef<ID | null>(null);
  /** A pick that was made by clicking a row of this list (the effect below does not scroll for it). */
  const pickedHere = useRef(false);

  const struct = useMemo(() => ({ layers, groups }), [layers, groups]);
  const byId = useMemo(() => new Map(layers.map((l) => [l.id, l])), [layers]);
  const rowsById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  // a deleted row leaves the store at once; the list keeps a faded copy for EXIT_MS (UI-31)
  // (the copy is kept past the CSS animation, not just for it: the timer starts at the commit but the animation a frame or two later,
  // and a timer that fires first removed the row at ~26 % opacity, a 13 px pop. The copy ends the animation at height 0, so lingering costs nothing)
  const withGone = useExitList(rows, (r) => r.id, EXIT_MS + 120);
  const groupIds = useMemo(() => new Set((groups?.list ?? []).map((g) => g.id)), [groups]);
  // (a row that is gone but whose piece is still there was folded away, not deleted: no copy of it. What is left is what stands in the
  // list, one under the other: listWindow.ts counts on that)
  const shownRows = useMemo(() => withGone.filter(({ item: row, closing }) => (closing ? !(byId.has(row.id) || groupIds.has(row.id)) : row.kind === 'group' || (byId.has(row.id) && facts.has(row.id)))), [withGone, byId, groupIds, facts]);
  const hasGroups = useMemo(() => rows.some((r) => r.kind === 'group'), [rows]);
  const states = useMemo(() => pickStates(struct, rows, selection), [struct, rows, selection]);
  const tabId = useMemo(() => tabStopId(struct, rows, selection), [struct, rows, selection]);

  // ---- which rows are drawn whole (listWindow.ts) ----
  const { span, look, onScroll } = useListWindow(listRef, rows.length > 0);
  /** The row that has the focus, or is about to get it: whole wherever it is. */
  const focused = useRef<ID | null>(null);
  const [, drawAgain] = useState(0);
  const pins = new Set<number>();
  shownRows.forEach(({ item: { id } }, i) => {
    if (id === tabId) for (let k = -MARGIN_ROWS; k <= MARGIN_ROWS; k++) pins.add(i + k); // (the list rolls there: its neighbours come into sight too)
    else if (id === focused.current || id === renamingId || id === drag?.id) pins.add(i);
  });
  const parts = partsOf(shownRows.length, span, pins);

  // ---- focus ----
  useLayoutEffect(() => tellPlaces(listRef.current, rows), [rows]);
  const rowEl = (id: ID): HTMLElement | null => (listRef.current?.querySelector(`[data-node-id="${CSS.escape(id)}"]`) as HTMLElement | null) ?? null;
  const isFar = (el: HTMLElement): boolean => el.classList.contains('lp-far');
  const focusRow = (id: ID | null): void => {
    let el = id ? rowEl(id) : null;
    if (id && !el) latest.current(), (el = rowEl(id));
    if (!el) return;
    if (isFar(el)) {
      // (Home and End, or a parent far above: that row is made whole first, and the ones about it in the same picture)
      focused.current = id;
      flushSync(() => drawAgain((n) => n + 1));
      el = rowEl(id!);
    }
    el?.focus();
    flushSync(look);
  };
  const askFocus = (id: ID | null): void => {
    pendingFocus.current = id;
    if (id) window.setTimeout(() => (pendingFocus.current = null), 400);
  };
  useLayoutEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    const its = rowIdFor(struct, rows, id) ?? id, el = rowEl(its);
    if (el && isFar(el)) {
      focused.current = its;
      drawAgain((n) => n + 1); // (this comes again when it is whole)
    } else if (el) {
      el.focus();
      pendingFocus.current = null;
    }
  });

  // ---- what the list does for its rows (one stable object) ----
  const handlers = useMemo<TreeHandlers>(() => {
    const zoneOf = (id: ID, e: React.DragEvent): DropZone => {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const row = nowRows().find((x) => x.id === id);
      return dropZone(row ?? { kind: 'layer' }, r.height ? (e.clientY - r.top) / r.height : 0);
    };
    const pick = (id: ID, mods: RowPickMods) => {
      pickedHere.current = true;
      window.setTimeout(() => (pickedHere.current = false), 120);
      const s = st();
      const out = pickFromRow(s.project, nowRows(), s.selection, anchorId, id, mods);
      s.select(out.selection);
      anchorId = out.anchor;
    };
    const closeOrOpen = (groupId: ID, close: boolean) => {
      // closing a group around the focused row: the focus moves up to the group row
      if (close && !getClosedGroups().has(groupId)) {
        const active = (document.activeElement as HTMLElement | null)?.closest?.('[data-node-id]')?.getAttribute('data-node-id');
        if (active && active !== groupId && isInRow(nowRows(), active, groupId)) askFocus(groupId);
      }
      setGroupClosed(groupId, close);
    };
    return {
      pick,
      toggleOpen: (groupId) => closeOrOpen(groupId, !getClosedGroups().has(groupId)),
      action: (a: TreeKeyAction, id: ID) => {
        const rows = nowRows();
        switch (a.type) {
          case 'move': {
            const to = navTarget(rows, id, a.to);
            if (!to) return;
            focusRow(to);
            if (a.extend && (a.to === 'next' || a.to === 'prev')) pick(to, { shift: true, ctrl: false });
            return;
          }
          case 'open':
            closeOrOpen(id, false);
            return;
          case 'close':
            closeOrOpen(id, true);
            return;
          case 'child':
            focusRow(firstChildId(rows, id));
            return;
          case 'parent':
            focusRow(parentRowId(rows, id));
            return;
          case 'pick':
            pick(id, { shift: a.shift, ctrl: a.ctrl });
            return;
          case 'rename':
            useToolPrefs.getState().set({ renamingId: id });
            return;
          case 'delete': {
            const s = st();
            const next = focusAfterRemoval(rows, pickStates(s.project, rows, s.selection));
            if (deletePicked().changed) askFocus(next);
            return;
          }
          case 'group': {
            const r = groupSelection();
            if (r.ok && r.groupId) askFocus(r.groupId);
            return;
          }
          case 'ungroup': {
            const s = st();
            const freed = ungroupTargets(s.project, s.selection).flatMap((g) => piecesOf(s.project, g));
            const top = s.project.layers.filter((l) => freed.includes(l.id)).pop()?.id ?? null;
            if (ungroupSelection().changed) askFocus(top);
            return;
          }
          case 'putIn':
          case 'takeOut': {
            if ((a.type === 'putIn' ? putInGroupAbove() : takeOutOfGroup()).changed) askFocus(id);
            return;
          }
          default:
            return; // (hide, lock, raise, lower: the rows do those themselves)
        }
      },
      dragStart: (id, e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('application/x-layer-id', id);
        e.dataTransfer.setData('text/plain', id);
        updateDrag({ id, over: null, zone: 'above', plan: null });
      },
      dragOver: (id, e) => {
        const d = dragRef.current;
        if (!d) return;
        const zone = zoneOf(id, e);
        let cur = d;
        if (d.over !== id || d.zone !== zone) {
          const plan = dropPlan(st().project, d.id, { kind: 'row', id }, zone);
          cur = { ...d, over: id, zone, plan };
          updateDrag(cur);
          // a refusal says why on the status line (and draws nothing)
          if (!plan.ok && plan.reason) st().setUi({ status: plan.reason });
        }
        if (cur.plan && !cur.plan.ok) {
          e.dataTransfer.dropEffect = 'none'; // (not-allowed: no preventDefault, so there is no drop either)
          return;
        }
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      },
      drop: (id, e) => {
        const d = dragRef.current;
        if (!d) return;
        e.preventDefault();
        // dragging one of several selected rows moves just that row (keeps it predictable)
        const plan = dropPlan(st().project, d.id, { kind: 'row', id }, zoneOf(id, e));
        updateDrag(null);
        if (!plan.ok) {
          if (plan.reason) st().setUi({ status: plan.reason });
        } else if (!plan.noop) moveRelative([d.id], plan.target, plan.where);
      },
      dragEnd: () => updateDrag(null),
      contextMenu: (id, e) => {
        const s = st();
        if (!s.project.layers.some((l) => l.id === id)) return; // a group's row
        e.preventDefault();
        if (s.ui.dialog) return;
        // right-clicking a row that is not in the pick picks it (a row inside the pick keeps the whole pick)
        if (!s.selection.includes(id)) pick(id, { shift: false, ctrl: false });
        setMenu({ x: e.clientX, y: e.clientY, at: [0, 0], viewW: window.innerWidth, viewH: window.innerHeight, fromList: true });
      },
    };
  }, [updateDrag]);

  // ---- between two rows there are 3 px that are no row: the line still shows where the piece goes, so there it goes ----
  const onGapDragOver = (e: React.DragEvent) => {
    if (e.defaultPrevented || !dragRef.current?.plan?.ok) return; // (a row under the pointer has answered, or nothing is shown)
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };
  const onGapDrop = (e: React.DragEvent) => {
    const d = dragRef.current;
    if (e.defaultPrevented || !d?.plan?.ok || d.over === 'card') return;
    e.preventDefault();
    updateDrag(null);
    if (!d.plan.noop) moveRelative([d.id], d.plan.target, d.plan.where);
  };

  // ---- the Card row is a drop place too: "Behind everything" ----
  const onCardDragOver = (e: React.DragEvent) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.over !== 'card') updateDrag({ ...d, over: 'card', zone: 'below', plan: dropPlan(st().project, d.id, { kind: 'card' }, 'below') });
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };
  const onCardDrop = (e: React.DragEvent) => {
    const d = dragRef.current;
    if (!d) return;
    e.preventDefault();
    updateDrag(null);
    moveRelative([d.id], null, 'below');
  };

  // keep the (first) picked row visible when the pick comes from the card; a closed group around a picked piece opens
  useEffect(() => {
    // (a group picked as a whole stays as it is: only a piece picked inside a closed group opens it)
    for (const g of ancestorsToReveal(st().project, st().selection, getClosedGroups())) setGroupClosed(g, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, groups]);
  // the row that stands for the pick comes into view (the group row for a picked group, else the first picked piece's row). A pick
  // made by clicking a row in this list never scrolls it: the row is under the pointer, and a double-click must hit the same row
  const scrolledFor = useRef(''), rolledRows = useRef(rows);
  useEffect(() => {
    const list = listRef.current, onlyPicked = rolledRows.current === rows;
    rolledRows.current = rows;
    if (!list || !tabId || selection.length === 0) {
      scrolledFor.current = '';
      return;
    }
    const id = rowIdFor(struct, rows, tabId);
    const key = `${tabId}>${id}`;
    if (key === scrolledFor.current) return;
    scrolledFor.current = key;
    if (pickedHere.current) return;
    // (after a paste or an undo with the next picture, where the page is laid out anyway: measured here, all that has changed was laid out in
    // the middle of it. A pick alone changes little, and its row is there in the same picture: on a full card the next one can be long in coming)
    (onlyPicked ? queueMicrotask : requestAnimationFrame)(() => {
      const row = id ? rowEl(id) : null;
      if (!row) return;
      const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
      const bottom = top + row.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = Math.max(0, top - 4);
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 4;
      flushSync(look);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId, rows, selection.length]);

  const hasSel = selection.length > 0;
  const topSel = hasSel && layers.length > 0 && selection.includes(layers[layers.length - 1].id);
  const botSel = hasSel && layers.length > 0 && selection.includes(layers[0].id);
  const actions = useMemo(
    () => (
      <>
        <IconButton icon="up" size="sm" label="Bring forward (])" disabled={!hasSel || topSel} onClick={() => restackSelection(1)} />
        <IconButton icon="down" size="sm" label="Send backward ([)" disabled={!hasSel || botSel} onClick={() => restackSelection(-1)} />
        <IconButton icon="duplicate" size="sm" label="Duplicate (Ctrl+D)" title={`Duplicate (Ctrl+D): ${DUPLICATE_HINT}`} disabled={!hasSel} onClick={() => duplicateSelection()} />
        <IconButton icon="trash" size="sm" label="Delete (Del)" disabled={!hasSel} onClick={() => void deletePicked()} />
      </>
    ),
    [hasSel, topSel, botSel],
  );

  const dropRow = useMemo(() => dropOf(drag?.plan ?? null), [drag?.plan]);
  const over = drag?.over ?? null;
  // which group above hides / locks a row (for its tooltip: "Hidden because “Snowman” is hidden")
  const holder = (r: VisibleRow, key: 'visible' | 'locked'): string | null => {
    for (let p = r.parentId ? rowsById.get(r.parentId) : undefined, n = 0; p && n < rows.length; p = p.parentId ? rowsById.get(p.parentId) : undefined, n++) {
      if (key === 'visible' ? !p.visible : p.locked) return p.name;
    }
    return null;
  };

  const rowOf = (at: number, whole: boolean) => {
    const { item: row, closing } = shownRows[at];
    if (closing) {
      if (!whole) return null;
      // a deleted row: the store has already removed it (undo works at once); this is only a faded, inert copy
      return (
        <div
          key={row.id}
          className="lp-row lp-ghost"
          data-state="closing"
          data-testid="layer-row-ghost"
          aria-hidden="true"
          inert
          style={{ ['--lp-depth' as string]: row.depth } as React.CSSProperties}
        >
          <span className="lp-name-text">{row.name || (row.kind === 'group' ? 'Group' : '')}</span>
        </div>
      );
    }
    const common = {
      pick: states.get(row.id) ?? ('none' as PickState),
      renaming: renamingId === row.id,
      tabbable: row.id === tabId,
      drop: over === row.id && drag && drag.id !== row.id ? dropRow : null,
      handlers,
      whole,
    };
    if (row.kind === 'group') {
      return <GroupRow key={row.id} row={row} {...common} hiddenBy={row.hiddenByGroup ? holder(row, 'visible') : null} lockedBy={row.lockedByGroup ? holder(row, 'locked') : null} />;
    }
    const layer = byId.get(row.id);
    const its = facts.get(row.id);
    if (!layer || !its) return null;
    return (
      <LayerRow
        key={row.id}
        layer={layer}
        row={row}
        facts={its}
        dpi={dpi}
        hasGroups={hasGroups}
        hiddenBy={row.hiddenByGroup ? holder(row, 'visible') : null}
        lockedBy={row.lockedByGroup ? holder(row, 'locked') : null}
        {...common}
      />
    );
  };

  return (
    <Panel title={`Layers (${layers.length})`} className="lp" actions={actions}>
      {rows.length === 0 ? (
        <p className="lp-empty">No pieces yet. Cut something out!</p>
      ) : (
        <>
          <LevelScope id="layers:tree" title="Layers" level="simple" chip="none" rows>
            <div
              className={`lp-list lp-tree ${hasGroups ? 'has-groups' : ''}`}
              ref={listRef}
              role="tree"
              aria-label={TREE_ARIA_LABEL}
              aria-multiselectable="true"
              onScroll={onScroll}
              onFocus={(e) => {
                focused.current = (e.target as HTMLElement).closest('[data-node-id]')?.getAttribute('data-node-id') ?? null;
              }}
              // (a row clicked in the moment between the rolling and the drawing of it)
              onClick={(e) => {
                const far = (e.target as HTMLElement).closest('.lp-far')?.getAttribute('data-node-id');
                if (far) handlers.pick(far, { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey });
              }}
              onDragOver={onGapDragOver}
              onDrop={onGapDrop}
              onDragLeave={(e) => {
                const d = dragRef.current;
                if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null) && d && d.over !== 'card') updateDrag({ ...d, over: null, plan: null });
              }}
            >
              {parts.map((p) => {
                if (p.whole) return rowOf(p.at, true);
                return (
                  <Fragment key={p.key}>
                    <div className="lp-block" role="presentation" style={{ height: blockHeight(p.to - p.from) }}>
                      {shownRows.slice(p.from, p.to).map((_, i) => rowOf(p.from + i, false))}
                    </div>
                    {p.fill > 0 && <i hidden />}
                    {p.fill > 1 && <i hidden />}
                  </Fragment>
                );
              })}
            </div>
          </LevelScope>
          {/* the card itself, under the stack: opens the Style tab, where it is changed, and dropping a row here sends it behind
              everything. Outside the tree (a tree of pieces and groups holds only those), so it also stays in view when the list scrolls */}
          <div className="lp-card-line">
            <div
              data-level-chrome="row"
              className={`lp-card-row ${over === 'card' ? 'drop-card' : ''}`}
              role="button"
              tabIndex={0}
              title="The card itself: open the Style tab"
              onClick={openCardStyle}
              onDragOver={onCardDragOver}
              onDrop={onCardDrop}
              onDragLeave={(e) => {
                const d = dragRef.current;
                if (d && d.over === 'card' && !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) updateDrag({ ...d, over: null, plan: null });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openCardStyle();
                }
              }}
            >
              <span className="lp-thumb lp-thumb-card" />
              <span className="lp-name-text">Card</span>
              {over === 'card' && (
                <>
                  <span className="lp-dropline is-above" style={{ ['--lp-line-depth' as string]: 0 } as React.CSSProperties} aria-hidden />
                  <span className="lp-chip is-card" aria-hidden>
                    {DROP_BEHIND}
                  </span>
                </>
              )}
            </div>
            <ArrangeButton />
          </div>
        </>
      )}
      {menu && createPortal(<ContextMenu key={`${menu.x},${menu.y}`} state={menu} onClose={closeMenu} />, document.body)}
    </Panel>
  );
}

/** Its own component: only it re-renders when what can be arranged changes. */
function ArrangeButton() {
  const can = useStore((s) => canArrange(s.project));
  return (
    <Setting level="simple">
      <Button size="sm" className="lp-arrange" title={ARRANGE_HINT} disabled={!can} onClick={() => void arrangeCard()}>
        Arrange
      </Button>
    </Setting>
  );
}
