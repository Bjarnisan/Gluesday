/**
 * Right-click menu on the card: a notepad strip (the same NotepadMenu the menu bar uses) with the
 * piece operations — duplicate, copy, restack, flip, lock, hide, delete, new wobble, edit text / cut-out —
 * or, on empty card, paste / add lettering / cut a shape / select all / fit.
 * OWNER: panels/viewport agent.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import type { Layer, ShapeKind, Vec2 } from '../../model/types';
import { isPieceLayer } from '../../build/builder';
import { createShapeLayer } from '../../model/factory';
import { NotepadMenu, type MenuItem } from '../menus/NotepadMenu';
import { openCuttingMat } from '../ai/actions';
import { addLettering, deleteSelection, duplicateSelection, editLayers, KIND_LABEL, nextPaperColor, recutLayers, restackSelection } from '../panels/layerOps';
import { requestTextFocus, useToolPrefs } from '../panels/toolPrefs';
import { SHAPE_NAMES } from '../panels/shapeIcons';
import { copySelection, hasClipboard, pastePieces, setTool } from './shortcuts';
import { zoomToFit } from './viewActions';
import { renderViewMenuItem } from '../menus/actions';

export interface ContextMenuState {
  /** Viewport px where the menu opens. */
  x: number;
  y: number;
  /** Canvas px under the cursor. */
  at: Vec2;
  viewW: number;
  viewH: number;
}

const st = () => useStore.getState();

/** The menu's accessible name: the right-click menu of the selected piece(s), or of the empty card. */
const PIECE_MENU_NAME = 'Piece menu';
const CARD_MENU_NAME = 'Card menu';

function pieceItems(layers: Layer[]): MenuItem[] {
  const ids = layers.map((l) => l.id);
  const single = layers.length === 1 ? layers[0] : null;
  const pieces = layers.filter(isPieceLayer);
  const allLocked = layers.every((l) => l.locked);
  const unlocked = layers.filter((l) => !l.locked);
  const items: MenuItem[] = [
    { id: 'head', heading: true, label: single ? `${single.name || KIND_LABEL[single.kind]}` : `${layers.length} pieces` },
  ];
  if (single?.kind === 'text') {
    items.push({
      id: 'edit-text',
      label: 'Edit the text…',
      icon: 'text',
      accel: 'Enter',
      action: () => {
        st().setUi({ rightTab: 'layers' });
        requestTextFocus();
      },
    });
  }
  if (single?.kind === 'image') {
    items.push({ id: 'edit-cut', label: 'Edit cut-out (AI)…', icon: 'magic', action: () => openCuttingMat({ layerId: single.id }) });
  }
  if (single?.kind === 'glue') {
    items.push({
      id: 'paint',
      label: 'Paint more glue',
      icon: 'brush',
      action: () => {
        useToolPrefs.getState().set({ glueType: single.glue });
        setTool('glue');
      },
    });
  }
  if (pieces.length) {
    items.push({ id: 'recut', label: 'New wobble', icon: 'refresh', description: 'Cut it again: same settings, a new random wobble', compact: true, action: () => recutLayers(pieces.map((l) => l.id)) });
  }
  items.push(
    { id: 's1', label: '', separator: true },
    { id: 'dup', label: 'Duplicate', icon: 'duplicate', accel: 'Ctrl+D', action: () => duplicateSelection() },
    { id: 'copy', label: 'Copy', accel: 'Ctrl+C', action: () => copySelection(false) },
    { id: 'cut', label: 'Cut', accel: 'Ctrl+X', disabled: !unlocked.length, action: () => copySelection(true) },
    { id: 's2', label: '', separator: true },
    { id: 'front', label: 'Bring to front', icon: 'up', accel: 'Shift+]', action: () => restackSelection('top') },
    { id: 'fwd', label: 'Bring forward', accel: ']', action: () => restackSelection(1) },
    { id: 'back', label: 'Send backward', accel: '[', action: () => restackSelection(-1) },
    { id: 'bottom', label: 'Send to back', icon: 'down', accel: 'Shift+[', action: () => restackSelection('bottom') },
    { id: 's3', label: '', separator: true },
  );
  const flippable = layers.filter((l) => l.kind !== 'glue' && !l.locked);
  if (flippable.length) {
    items.push({
      id: 'flip',
      label: 'Flip (mirror)',
      action: () => editLayers(flippable.map((l) => l.id), (d) => void (d.transform.flipX = !d.transform.flipX), 'Flip'),
    });
    items.push({
      id: 'straight',
      label: 'Straighten',
      description: 'Rotation 0°',
      compact: true,
      action: () => editLayers(flippable.map((l) => l.id), (d) => void (d.transform.rotation = 0), 'Straighten'),
    });
  }
  items.push(
    {
      id: 'lock',
      label: allLocked ? 'Unlock' : 'Lock in place',
      icon: allLocked ? 'unlock' : 'lock',
      action: () => editLayers(ids, (d) => void (d.locked = !allLocked), allLocked ? 'Unlock' : 'Lock'),
    },
    {
      id: 'hide',
      label: 'Hide',
      icon: 'eye-off',
      action: () => {
        editLayers(ids, (d) => void (d.visible = false), 'Hide');
        st().select([]);
      },
    },
    { id: 's4', label: '', separator: true },
    { id: 'del', label: 'Delete', icon: 'trash', accel: 'Del', disabled: !unlocked.length, action: () => deleteSelection() },
  );
  return items;
}

function cardItems(at: Vec2): MenuItem[] {
  const s = st();
  const shape = (s.ui.shapeKind as ShapeKind) || 'star';
  const items: MenuItem[] = [{ id: 'head', heading: true, label: 'The card' }];
  if (hasClipboard()) items.push({ id: 'paste', label: 'Paste here', icon: 'duplicate', accel: 'Ctrl+V', action: () => pastePieces(at) });
  items.push(
    { id: 'text', label: 'Add lettering here', icon: 'text', action: () => void addLettering(at) },
    {
      id: 'shape',
      label: `Cut a ${SHAPE_NAMES[shape].toLowerCase()} here`,
      icon: 'shape',
      action: () => {
        const p = st().project;
        const l = createShapeLayer(p, shape, nextPaperColor());
        l.width = l.height = Math.round(p.canvas.widthPx * 0.22);
        l.transform = { ...l.transform, x: at[0], y: at[1] };
        st().addLayer(l);
      },
    },
    { id: 'photo', label: 'Cut out a photo…', icon: 'scissors', action: () => openCuttingMat({}) },
    { id: 's1', label: '', separator: true },
    {
      id: 'all',
      label: 'Select all',
      accel: 'Ctrl+A',
      disabled: !s.project.layers.some((l) => l.visible && !l.locked),
      action: () => st().select(st().project.layers.filter((l) => l.visible && !l.locked).map((l) => l.id)),
    },
    { id: 'fit', label: 'Fit card', icon: 'fit', accel: 'Ctrl+0', action: () => zoomToFit() },
    { id: 'cutlines', label: 'Show cut lines', checked: s.ui.showCutLines, action: () => st().setUi({ showCutLines: !st().ui.showCutLines }) },
    renderViewMenuItem(s.ui.renderOn),
  );
  const hidden = s.project.layers.filter((l) => !l.visible);
  if (hidden.length) {
    items.push({
      id: 'unhide',
      label: `Show hidden pieces (${hidden.length})`,
      icon: 'eye',
      action: () => editLayers(hidden.map((l) => l.id), (d) => void (d.visible = true), 'Show all'),
    });
  }
  return items;
}

export function ContextMenu(props: { state: ContextMenuState; onClose: () => void }) {
  const { state, onClose } = props;
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  // freeze the items (and the menu's name) at open time (the selection was just set by the right-click)
  const [{ items, name }] = useState<{ items: MenuItem[]; name: string }>(() => {
    const s = st();
    const layers = s.project.layers.filter((l) => s.selection.includes(l.id));
    return layers.length ? { items: pieceItems(layers), name: PIECE_MENU_NAME } : { items: cardItems(state.at), name: CARD_MENU_NAME };
  });

  // keep the sheet inside the viewport (open up / left near the edges)
  useLayoutEffect(() => {
    const el = ref.current?.firstElementChild as HTMLElement | null;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = state.x + 2;
    let top = state.y + 2;
    if (left + w > state.viewW - 6) left = Math.max(6, state.x - w - 2);
    if (top + h > state.viewH - 6) top = Math.max(6, Math.min(state.y - h - 2, state.viewH - 6 - h));
    setPos({ left, top });
  }, [state]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('wheel', onWheel, true);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('wheel', onWheel, true);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="vp-ctx vp-ui"
      style={{ left: pos?.left ?? state.x, top: pos?.top ?? state.y, visibility: pos ? undefined : 'hidden' }}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      data-testid="vp-context-menu"
    >
      <NotepadMenu items={items} seed="vp-ctx" onClose={onClose} autoFocus ariaLabel={name} />
    </div>
  );
}
