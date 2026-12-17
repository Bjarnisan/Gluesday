/**
 * Layer list (top of the stack first): thumbnail, kind, name (double-click to rename), visibility,
 * lock, height, drag to reorder, Ctrl/Shift multi-select, duplicate / delete / up / down.
 * OWNER: panels/viewport agent.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ID, Layer } from '../../model/types';
import { useStore, type AppState } from '../../state/store';
import { Icon, IconButton, Panel, TextInput, type IconName } from '../kit';
import { LayerThumb } from './LayerThumb';
import { deleteSelection, duplicateSelection, editLayers, KIND_LABEL, moveLayerRelative, restackSelection, sameLayerExceptTransform } from './layerOps';
import { useToolPrefs } from './toolPrefs';

const KIND_ICON: Record<Layer['kind'], IconName> = { image: 'image', text: 'text', shape: 'shape', tape: 'tape', glue: 'glue' };

/** What a row shows of a layer: everything but its position (tape thumbs show their angle). */
function sameForRow(a: Layer, b: Layer): boolean {
  if (!sameLayerExceptTransform(a, b)) return false;
  return a.kind !== 'tape' || a.transform.rotation === b.transform.rotation;
}

/**
 * The project's layers, but the same array as long as only positions changed — so dragging a
 * piece around the card doesn't re-render the whole layer list 60 times a second.
 */
function useListLayers(): Layer[] {
  const ref = useRef<Layer[] | null>(null);
  const select = useCallback((s: AppState) => {
    const next = s.project.layers;
    const prev = ref.current;
    if (prev && (prev === next || (prev.length === next.length && prev.every((l, i) => sameForRow(l, next[i]))))) return prev;
    ref.current = next;
    return next;
  }, []);
  return useStore(select);
}

let anchorId: ID | null = null;

function clickRow(id: ID, e: React.MouseEvent) {
  const s = useStore.getState();
  const order = [...s.project.layers].reverse().map((l) => l.id);
  if (e.shiftKey && anchorId && order.includes(anchorId)) {
    const a = order.indexOf(anchorId);
    const b = order.indexOf(id);
    const range = order.slice(Math.min(a, b), Math.max(a, b) + 1);
    s.select(e.ctrlKey || e.metaKey ? [...new Set([...s.selection, ...range])] : range);
    return;
  }
  if (e.ctrlKey || e.metaKey) {
    s.select(s.selection.includes(id) ? s.selection.filter((x) => x !== id) : [...s.selection, id]);
  } else {
    s.select([id]);
  }
  anchorId = id;
}

interface RowProps {
  layer: Layer;
  dpi: number;
  selected: boolean;
  renaming: boolean;
  dropMark: 'above' | 'below' | null;
  onDragStart: (id: ID, e: React.DragEvent) => void;
  onDragOverRow: (id: ID, e: React.DragEvent) => void;
  onDropRow: (id: ID, e: React.DragEvent) => void;
  onDragEnd: () => void;
}

const rowPropsEqual = (a: RowProps, b: RowProps) =>
  sameForRow(a.layer, b.layer) &&
  a.dpi === b.dpi &&
  a.selected === b.selected &&
  a.renaming === b.renaming &&
  a.dropMark === b.dropMark &&
  a.onDragStart === b.onDragStart &&
  a.onDragOverRow === b.onDragOverRow &&
  a.onDropRow === b.onDropRow &&
  a.onDragEnd === b.onDragEnd;

const LayerRow = memo(function LayerRow(props: RowProps) {
  const { layer: l, selected } = props;
  const [name, setName] = useState(l.name);
  const finishRename = (commit: boolean) => {
    if (commit && name.trim() && name !== l.name) editLayers([l.id], (d) => void (d.name = name.trim()), 'Rename');
    useToolPrefs.getState().set({ renamingId: null });
  };
  const bump = (d: number) => editLayers([l.id], (x) => void (x.elevationMm = Math.max(0, Math.round((x.elevationMm + d) * 10) / 10)), 'Height', `h-${l.id}`);
  return (
    <div
      className={`lp-row ${selected ? 'is-selected' : ''} ${l.visible ? '' : 'is-hidden'} ${l.locked ? 'is-locked' : ''} ${props.dropMark ? `drop-${props.dropMark}` : ''}`}
      draggable={!props.renaming}
      onDragStart={(e) => props.onDragStart(l.id, e)}
      onDragOver={(e) => props.onDragOverRow(l.id, e)}
      onDrop={(e) => props.onDropRow(l.id, e)}
      onDragEnd={props.onDragEnd}
      onClick={(e) => clickRow(l.id, e)}
      data-layer-id={l.id}
      title={KIND_LABEL[l.kind]}
    >
      <span className="lp-grip" aria-hidden>
        ⋮⋮
      </span>
      <LayerThumb layer={l} dpi={props.dpi} />
      <span className="lp-kind">
        <Icon name={KIND_ICON[l.kind]} />
      </span>
      <span className="lp-name" onDoubleClick={(e) => {
        e.stopPropagation();
        setName(l.name);
        useToolPrefs.getState().set({ renamingId: l.id });
      }}>
        {props.renaming ? (
          <span
            className="lp-rename"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') finishRename(false);
            }}
            onBlur={() => finishRename(true)}
          >
            <TextInput value={name} onChange={setName} onEnter={() => finishRename(true)} autoFocus />
          </span>
        ) : (
          <span className="lp-name-text">{l.name || KIND_LABEL[l.kind]}</span>
        )}
      </span>
      {l.kind === 'tape' || l.kind === 'glue' ? (
        // tape and glue lie flat on whatever is below: no height
        <span className="lp-height" aria-hidden />
      ) : (
        <span className="lp-height" onClick={(e) => e.stopPropagation()} title="Height above the card (mm): higher = longer shadow">
          <button type="button" className="lp-h-btn" onClick={() => bump(0.5)} aria-label="Raise">
            ▲
          </button>
          <span className="lp-h-val">{l.elevationMm.toFixed(1)}</span>
          <button type="button" className="lp-h-btn" onClick={() => bump(-0.5)} aria-label="Lower" disabled={l.elevationMm <= 0}>
            ▼
          </button>
        </span>
      )}
      <span className="lp-btns" onClick={(e) => e.stopPropagation()}>
        <IconButton
          icon={l.visible ? 'eye' : 'eye-off'}
          size="sm"
          label={l.visible ? 'Hide' : 'Show'}
          active={!l.visible}
          onClick={() => editLayers([l.id], (d) => void (d.visible = !d.visible), l.visible ? 'Hide' : 'Show')}
        />
        <IconButton
          icon={l.locked ? 'lock' : 'unlock'}
          size="sm"
          label={l.locked ? 'Unlock' : 'Lock (stops accidental moves)'}
          active={l.locked}
          onClick={() => editLayers([l.id], (d) => void (d.locked = !d.locked), l.locked ? 'Unlock' : 'Lock')}
        />
      </span>
    </div>
  );
}, rowPropsEqual);

export function LayersPanel() {
  const layers = useListLayers();
  const dpi = useStore((s) => s.project.canvas.dpi);
  const selection = useStore((s) => s.selection);
  const renamingId = useToolPrefs((s) => s.renamingId);
  const [drag, setDrag] = useState<{ id: ID; over: ID | null; above: boolean } | null>(null);
  // the ref is the source of truth during a drag (events can arrive faster than React re-renders)
  const dragRef = useRef(drag);
  const updateDrag = useCallback((d: typeof drag) => {
    dragRef.current = d;
    setDrag(d);
  }, []);

  const onDragStart = useCallback(
    (id: ID, e: React.DragEvent) => {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('application/x-layer-id', id);
      e.dataTransfer.setData('text/plain', id);
      updateDrag({ id, over: null, above: true });
    },
    [updateDrag],
  );
  const onDragEnd = useCallback(() => updateDrag(null), [updateDrag]);
  const isAbove = (e: React.DragEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return e.clientY < r.top + r.height / 2;
  };
  const onDragOverRow = useCallback(
    (id: ID, e: React.DragEvent) => {
      const d = dragRef.current;
      if (!d) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const above = isAbove(e);
      if (d.over !== id || d.above !== above) updateDrag({ ...d, over: id, above });
    },
    [updateDrag],
  );
  const onDropRow = useCallback(
    (id: ID, e: React.DragEvent) => {
      const d = dragRef.current;
      if (!d) return;
      e.preventDefault();
      if (d.id !== id) {
        // dragging one of several selected rows moves just that row (keeps it predictable)
        moveLayerRelative(d.id, id, isAbove(e));
      }
      updateDrag(null);
    },
    [updateDrag],
  );

  // keep the (first) selected row visible when the selection comes from the card
  const listRef = useRef<HTMLDivElement>(null);
  const firstSel = selection[0];
  useEffect(() => {
    const list = listRef.current;
    if (!list || !firstSel) return;
    const row = list.querySelector(`[data-layer-id="${CSS.escape(firstSel)}"]`) as HTMLElement | null;
    if (!row) return;
    const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
    const bottom = top + row.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = Math.max(0, top - 4);
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 4;
  }, [firstSel, layers.length]);

  const sel = new Set(selection);
  const rows = [...layers].reverse();
  const hasSel = selection.length > 0;
  const topSel = hasSel && layers.length > 0 && sel.has(layers[layers.length - 1].id);
  const botSel = hasSel && layers.length > 0 && sel.has(layers[0].id);
  const actions = useMemo(
    () => (
      <>
        <IconButton icon="up" size="sm" label="Bring forward ( ] )" disabled={!hasSel || topSel} onClick={() => restackSelection(1)} />
        <IconButton icon="down" size="sm" label="Send backward ( [ )" disabled={!hasSel || botSel} onClick={() => restackSelection(-1)} />
        <IconButton icon="duplicate" size="sm" label="Duplicate (Ctrl D)" disabled={!hasSel} onClick={() => duplicateSelection()} />
        <IconButton icon="trash" size="sm" label="Delete (Del)" disabled={!hasSel} onClick={deleteSelection} />
      </>
    ),
    [hasSel, topSel, botSel],
  );
  return (
    <Panel title={`Layers (${layers.length})`} className="lp" actions={actions}>
      {rows.length === 0 ? (
        <p className="lp-empty">No pieces yet. Cut something out!</p>
      ) : (
        <div className="lp-list" ref={listRef} onDragLeave={(e) => {
          if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null) && dragRef.current) setDrag({ ...dragRef.current, over: null });
        }}>
          {rows.map((l) => (
            <LayerRow
              key={l.id}
              layer={l}
              dpi={dpi}
              selected={sel.has(l.id)}
              renaming={renamingId === l.id}
              dropMark={drag && drag.over === l.id && drag.id !== l.id ? (drag.above ? 'above' : 'below') : null}
              onDragStart={onDragStart}
              onDragOverRow={onDragOverRow}
              onDropRow={onDropRow}
              onDragEnd={onDragEnd}
            />
          ))}
          <div className="lp-card-row" title="The card itself (change it in the Style tab)">
            <span className="lp-thumb lp-thumb-card" />
            <span className="lp-name-text">Card</span>
          </div>
        </div>
      )}
    </Panel>
  );
}
