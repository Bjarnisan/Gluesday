/**
 * Right-click menu on the card: a notepad strip (the same NotepadMenu the menu bar uses) with the
 * piece operations — duplicate, copy, restack, group, flip, lock, hide, delete, new wobble, edit text / cut-out —
 * or, on empty card, paste / add lettering / cut a shape / select all / fit.
 *
 * Layer groups (docs/LAYER_GROUPS.md sections 5 and 8, amendment G5): Group and Ungroup, `Pick just this piece` / `Pick the whole
 * group`, `Take out of “Snowman”`, `Flip group`; for a piece locked or hidden only by its group the Lock and Hide items read
 * `Unlock “Snowman”` / `Show “Snowman”` and act on the group. The item lists are the pure functions `pieceItems` and
 * `cardItems` (a function of the project, the pick and the piece under the pointer), so each state is tested as plain data.
 * Menus never follow the Simple / All level (docs/SIMPLE_INTERFACE.md section 10).
 * OWNER: panels/viewport agent.
 */
import { isSnipped, openSnowflake } from '../../snowflake/ops';
import { foldItems, pageSendItems } from '../pages/pageMenu';
import { placeByHand } from '../../state/placeByHand';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useExit } from '../kit/useExit';
import { useStore } from '../../state/store';
import type { ID, Layer, Project, ShapeKind, Vec2 } from '../../model/types';
import { mirrorLayer } from '../../state/recutRules';
import { isPieceLayer } from '../../build/builder';
import { canStickOut, sticksOut } from '../../model/cardShapes';
import { crossesEdge, outlineOf, setPieceOverEdge, shapeFromPiece, showCardShape } from '../cardShape/ops';
import { createShapeLayer } from '../../model/factory';
import { deepMembers, groupIndex, selectionUnits, type GroupIndex } from '../../model/groups';
import { flipPicked, labelName, setUnitsLocked, setUnitsVisible } from '../../state/groupOps';
import { NotepadMenu, type MenuItem } from '../menus/NotepadMenu';
import { GROUP_WORDS, groupMenuItems, groupMenuState } from '../menus/groupMenu';
import { BURN_TEXT, holdMatch } from '../../burn/session';
import { SPILL_TEXT, spillCocoa } from '../../spill/session';
import { openCuttingMat } from '../ai/actions';
import { startDrawing } from '../../drawing/start';
import { addLettering, deleteSelection, DUPLICATE_HINT, duplicateSelection, editLayers, exactDuplicateSelection, KIND_LABEL, nextPaperColor, recutLayers, restackSelection } from '../panels/layerOps';
import { atPickedCentre } from '../panels/groupBox';
import { requestTextFocus, useToolPrefs } from '../panels/toolPrefs';
import { SHAPE_NAMES } from '../panels/shapeIcons';
import { deskItems } from '../../desk/ui/actions';
import { crumpleItems } from '../../crumple/actions';
import { postItems } from '../../post/menu';
import { copySelection, hasClipboard, pastePieces, setTool } from './shortcuts';
import { hitTestAll } from './geometry';
import { inView, isBehind } from '../../model/candle';
import { behindMenuItems, candlePieceItems } from '../candle/ops';
import { zoomToFit } from './viewActions';
import { addSticker, renderViewMenuItem } from '../menus/actions';
import { setSticker } from '../panels/StickerSection';
import { DEFAULT_STICKER } from '../../model/sticker';
import { blowGlitter, removeGlitter } from '../../glitter/actions';
import { GLITTER_TEXT } from '../../glitter/text';
import { isStickable, pieceHold } from '../panels/holdState';
import { fixPieces, liftTape, loosenPieces } from '../panels/holdActions';
import { tapedSetOf } from '../../model/tapeHold';
import { cardMoveItems, pieceMoveItems } from '../../mech/menu';

export interface ContextMenuState {
  /** Viewport px where the menu opens. */
  x: number;
  y: number;
  /** Canvas px under the cursor. */
  at: Vec2;
  viewW: number;
  viewH: number;
  /** Opened from a row of the Layers list: the menu is placed on the screen (fixed) and starts with Rename. */
  fromList?: boolean;
}

const st = () => useStore.getState();

/** The menu's accessible name: the right-click menu of the selected piece(s), or of the empty card. */
const PIECE_MENU_NAME = 'Piece menu';
const CARD_MENU_NAME = 'Card menu';

/** The words the groups add to the menus (docs/LAYER_GROUPS.md section 8, exact). */
export const GROUP_MENU = {
  group: GROUP_WORDS.group,
  groupHint: GROUP_WORDS.groupHint,
  ungroup: GROUP_WORDS.ungroup,
  ungroupHint: GROUP_WORDS.ungroupHint,
  pickJust: 'Pick just this piece',
  pickWhole: 'Pick the whole group',
  flipGroup: 'Flip group',
  takeOut: GROUP_WORDS.takeOut,
  unlock: (name: string): string => `Unlock “${labelName(name)}”`,
  show: (name: string): string => `Show “${labelName(name)}”`,
} as const;

/** The groups above a piece or group (nearest first) whose own flag blocks it: locked ones, or hidden ones. */
function blockingGroups(gi: GroupIndex, id: ID, flag: 'locked' | 'visible'): ID[] {
  return gi.ancestors(id).filter((a) => {
    const g = gi.group(a);
    return !!g && (flag === 'locked' ? g.locked : !g.visible); // own flag: of the group
  });
}

const unique = <T,>(a: readonly T[]): T[] => [...new Set(a)];

/**
 * A piece's OWN eye or lock, on purpose: the Lock and Hide items must know which own flags hold a pick so that undoing it
 * clears them (what a piece is effectively, through its groups, is `groupIndex(project).visible(l)` / `.locked(l)`).
 */
const ownFlag = (l: Layer, flag: 'locked' | 'visible'): boolean => l[flag];

/**
 * What the Lock item or the Hide item of a pick does. `units` are the picked units (a group, or a loose piece). The pick is
 * "all on" when every unit is effectively locked (hidden), by its own flag or through a group above it; the item then undoes
 * it: it clears every own flag that holds the unit (so a piece locked only by its group names the group, and acts on it).
 */
function flagPlan(units: readonly ID[], gi: GroupIndex, layerOf: (id: ID) => Layer | undefined, flag: 'locked' | 'visible') {
  const own = (u: ID): boolean => {
    const g = gi.group(u);
    if (g) return flag === 'locked' ? g.locked : !g.visible; // own flag: of the group
    const l = layerOf(u);
    return !!l && (flag === 'locked' ? ownFlag(l, 'locked') : !ownFlag(l, 'visible'));
  };
  const effective = (u: ID): boolean => own(u) || blockingGroups(gi, u, flag).length > 0;
  const allOn = units.length > 0 && units.every(effective);
  // what to clear: the unit's own flag and every group above it that holds it
  const clear = unique(units.flatMap((u) => [...(own(u) ? [u] : []), ...blockingGroups(gi, u, flag)]));
  // what to set: the units that are not on yet (a group sets its own flag, a piece its own)
  const set = units.filter((u) => !effective(u));
  const groupsCleared = clear.filter((id) => gi.group(id) !== undefined);
  const justOneGroup = groupsCleared.length === 1 && clear.length === 1;
  return { allOn, clear, set, name: justOneGroup ? gi.group(groupsCleared[0])!.name : null };
}

/**
 * The items of the right-click menu of a pick. `hit` is the piece under the pointer (only asked on a card with groups). The
 * Layers list builds its rows' menu from the same function (`opts.rename`: a Rename item for a single piece), so a row and the
 * card offer the same things.
 */
/** Over the card's edge or cut off there (only for pieces that reach it), and the card cut out like this piece. */
function edgeItems(project: Project, layers: readonly Layer[], single: Layer | null): MenuItem[] {
  const over = layers.filter((l) => canStickOut(l) && crossesEdge(project, l));
  const items: MenuItem[] = [];
  if (over.length) {
    const out = over.every((l) => sticksOut(project, l));
    items.push({ id: 'over-edge', label: out ? 'Cut off at the card’s edge' : `Let ${over.length === 1 ? 'it' : 'them'} stick out over the edge`, icon: 'scissors', action: () => setPieceOverEdge(over.map((l) => l.id), out ? 'cut' : 'out') });
  }
  if (single && outlineOf(single)) items.push({ id: 'card-like-this', label: 'Cut the card in this shape', compact: true, action: () => void shapeFromPiece(single.id) });
  return items;
}

export function pieceItems(project: Project, selection: readonly ID[], hit: ID | null = null, opts: { rename?: boolean } = {}): MenuItem[] {
  const picked = new Set(selection);
  const layers = project.layers.filter((l) => picked.has(l.id));
  const ids = layers.map((l) => l.id);
  const gi = groupIndex(project);
  const units = selectionUnits(project, ids);
  const layerById = new Map(layers.map((l) => [l.id, l] as const));
  const single = layers.length === 1 ? layers[0] : null;
  const pickedGroup = units.length === 1 ? gi.group(units[0]) : undefined;
  const groupPicked = units.some((u) => gi.group(u) !== undefined);
  const pieces = layers.filter(isPieceLayer);
  const unlocked = layers.filter((l) => !gi.locked(l));
  const items: MenuItem[] = [
    {
      id: 'head',
      heading: true,
      label: pickedGroup
        ? `${labelName(pickedGroup.name)} · ${layers.length} ${layers.length === 1 ? 'piece' : 'pieces'}`
        : single
          ? `${single.name || KIND_LABEL[single.kind]}`
          : `${layers.length} pieces`,
    },
  ];
  if (opts.rename && single) {
    items.push({ id: 'rename', label: 'Rename', accel: 'F2', action: () => useToolPrefs.getState().set({ renamingId: single.id }) });
  }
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
  if (isSnipped(single)) {
    items.push({ id: 'snip-again', label: 'Snip it again…', icon: 'scissors', action: () => openSnowflake(single.id) });
  }
  if (single?.kind === 'image') {
    items.push({ id: 'edit-cut', label: 'Change the cut-out…', icon: 'magic', action: () => openCuttingMat({ layerId: single.id }) });
    const on = !single.sticker;
    items.push({
      id: 'make-sticker',
      label: on ? 'Make it a sticker' : 'Not a sticker',
      icon: 'shape',
      disabled: gi.locked(single),
      action: () => setSticker(single.id, on ? { ...DEFAULT_STICKER } : undefined, on ? 'Make sticker' : 'Remove sticker'),
    });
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
  if (single?.kind === 'glitter') {
    items.push(
      {
        id: 'pour-more',
        label: GLITTER_TEXT.menu.pourMore,
        icon: 'glitter',
        accel: 'J',
        action: () => {
          useToolPrefs.getState().set({ glitterStep: 'pour' });
          setTool('glitter');
        },
      },
      {
        id: 'blow',
        label: GLITTER_TEXT.menu.blow,
        icon: 'glitter',
        accel: 'B',
        disabled: single.depositId === null,
        action: () => void blowGlitter(),
      },
      {
        id: 'remove-glitter',
        label: GLITTER_TEXT.props.remove,
        icon: 'trash',
        disabled: useToolPrefs.getState().glitterBusy !== null,
        action: () => void removeGlitter(single.id),
      },
    );
  }
  if (pieces.length) {
    items.push({ id: 'recut', label: 'New wobble', icon: 'refresh', description: 'Cut it again: same settings, a new random wobble', compact: true, action: () => recutLayers(pieces.map((l) => l.id)) });
  }
  items.push(
    { id: 's1', label: '', separator: true },
    { id: 'dup', label: 'Duplicate', icon: 'duplicate', accel: 'Ctrl+D', hint: `Another one like it: ${DUPLICATE_HINT}`, action: () => duplicateSelection() },
    {
      id: 'dupx',
      label: 'Duplicate exactly',
      accel: 'Ctrl+Shift+D',
      description: 'A pixel-identical twin: same cut, same wobble',
      compact: true,
      action: () => exactDuplicateSelection(),
    },
    { id: 'copy', label: 'Copy', accel: 'Ctrl+C', action: () => copySelection(false) },
    { id: 'cut', label: 'Cut', accel: 'Ctrl+X', hint: 'Takes it off the card so you can paste it (Ctrl+V). Not the scissors.', disabled: !unlocked.length, action: () => copySelection(true) },
    { id: 's2', label: '', separator: true },
    { id: 'front', label: 'Bring to front', icon: 'up', accel: 'Shift+]', action: () => restackSelection('top') },
    { id: 'fwd', label: 'Bring forward', accel: ']', action: () => restackSelection(1) },
    { id: 'back', label: 'Send backward', accel: '[', action: () => restackSelection(-1) },
    { id: 'bottom', label: 'Send to back', icon: 'down', accel: 'Shift+[', action: () => restackSelection('bottom') },
    { id: 's3', label: '', separator: true },
  );
  items.push(...pageSendItems(project, unlocked.length > 0));

  // --- groups: Group / Ungroup, take out, the two picks (nothing here on a flat card with one piece picked) ---------------
  // Group, Ungroup (with their icons), `Put in a group` (a submenu of the groups, nearest first) and `Take out of “Snowman”` come from
  // the one builder the Edit menu uses too (ui/menus/groupMenu.ts); the two picks below are the card's own
  const groupState = groupMenuState(project, ids);
  const groupItems: MenuItem[] = groupMenuItems(groupState);
  // (a row of the Layers list keeps Group on screen, greyed with the reason when fewer than two pieces are picked)
  if (opts.rename && !groupState.canGroup) groupItems.unshift(...groupMenuItems(groupState, { always: true }).filter((i) => i.id === 'group'));
  if (groupPicked && hit !== null && picked.has(hit)) {
    groupItems.push({ id: 'pick-piece', tall: true, label: GROUP_MENU.pickJust, action: () => st().select([hit]) });
  }
  const partial = unique(units.filter((u) => gi.group(u) === undefined).flatMap((u) => (gi.parentOf(u) !== undefined ? [gi.parentOf(u)!] : [])));
  if (partial.length === 1) {
    groupItems.push({ id: 'pick-group', tall: true, label: GROUP_MENU.pickWhole, action: () => st().select(deepMembers(st().project, partial[0])) });
  }
  if (groupItems.length) items.push(...groupItems, { id: 'sg', label: '', separator: true });

  // --- make it move (a group's menu is already as tall as a small window: there the craft box has the same things) ---
  if (!groupPicked && !partial.length) items.push(...pieceMoveItems(layers, unlocked.length > 0));

  // --- flip ------------------------------------------------------------------------------------------------------------
  if (groupPicked) {
    // a picked group flips about the middle of its box, as one; Straighten is not offered (amendment G5)
    items.push({
      id: 'flip',
      tall: units.length === 1,
      label: units.length === 1 ? GROUP_MENU.flipGroup : 'Flip (mirror)',
      disabled: !unlocked.length,
      action: () => atPickedCentre((c) => flipPicked(c?.[0] ?? null)),
    });
  } else {
    const flippable = layers.filter((l) => l.kind !== 'glue' && l.kind !== 'glitter' && !gi.locked(l));
    if (flippable.length) {
      items.push({
        id: 'flip',
        label: 'Flip (mirror)',
        action: () => editLayers(flippable.map((l) => l.id), (d) => void (d.transform.flipX = mirrorLayer(d as Layer).transform.flipX), 'Flip'),
      });
      items.push({
        id: 'straight',
        label: 'Straighten',
        description: 'Rotation 0°',
        compact: true,
        action: () => editLayers(flippable.map((l) => l.id), (d) => void (d.transform.rotation = 0), 'Straighten'),
      });
    }
  }

  // --- lock and hide: a piece held only by its group reads `Unlock “Snowman”` / `Show “Snowman”` and acts on the group -----
  const lockP = flagPlan(units, gi, (id) => layerById.get(id), 'locked');
  const hideP = flagPlan(units, gi, (id) => layerById.get(id), 'visible');
  // --- stick down / make loose: the same button as at the top of the piece's panel. Not for a group or a piece of one: that menu
  // is already as tall as a 700 px window (tests/ui/groupsCanvas.mjs C11), and the panel has the button
  const stickable = layers.filter(isStickable);
  const loose = stickable.filter((l) => pieceHold(project, l).kind === 'loose');
  const taped = stickable.filter((l) => tapedSetOf(project, l.id)).map((l) => l.id);
  if (taped.length) {
    items.push({ id: 'lift-tape', label: 'Lift the tape', hint: 'Take the tape off, so it can move', action: () => void liftTape(taped) });
  }
  if (stickable.length > taped.length && !groupPicked && !partial.length) {
    items.push({
      id: 'hold',
      label: loose.length ? 'Fix in place' : 'Make loose',
      icon: loose.length ? 'glue' : undefined,
      hint: loose.length ? 'Stick it down where it is' : 'Lift it off again, free to move',
      action: () => void (loose.length ? fixPieces(ids) : loosenPieces(ids)),
    });
  }
  if (!groupPicked && !partial.length) items.push(...candlePieceItems(project, layers));
  items.push(
    {
      id: 'lock',
      label: lockP.allOn ? (lockP.name !== null ? GROUP_MENU.unlock(lockP.name) : 'Unlock') : 'Lock in place',
      icon: lockP.allOn ? 'unlock' : 'lock',
      action: () => void setUnitsLocked(lockP.allOn ? lockP.clear : lockP.set, !lockP.allOn),
    },
    hideP.allOn
      ? {
          id: 'hide',
          label: hideP.name !== null ? GROUP_MENU.show(hideP.name) : 'Show',
          icon: 'eye',
          action: () => void setUnitsVisible(hideP.clear, true),
        }
      : {
          id: 'hide',
          label: 'Hide',
          icon: 'eye-off',
          action: () => {
            setUnitsVisible(hideP.set, false);
            st().select([]);
          },
        },
    ...edgeItems(project, layers, single),
    { id: 's4', label: '', separator: true },
    { id: 'del', label: 'Delete', icon: 'trash', accel: 'Del', disabled: !unlocked.length, action: () => deleteSelection() },
  );
  return items;
}

/** The items of the right-click menu of the empty card. */
export function cardItems(project: Project, at: Vec2): MenuItem[] {
  const s = st();
  const gi = groupIndex(project);
  const shape = (s.ui.shapeKind as ShapeKind) || 'star';
  // beside the card: the desk's own commands first
  const beside = at[0] < 0 || at[1] < 0 || at[0] > project.canvas.widthPx || at[1] > project.canvas.heightPx;
  const items: MenuItem[] = [...(beside ? [...deskItems(project), { id: 'desk-end', label: '', separator: true }] : []), { id: 'head', heading: true, label: 'The card' }];
  if (hasClipboard()) items.push({ id: 'paste', label: 'Paste here', icon: 'duplicate', accel: 'Ctrl+V', action: () => pastePieces(at) });
  const pickable = (l: Layer) => gi.visible(l) && !gi.locked(l) && inView(l, s.ui.behindView);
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
        st().addLayer(placeByHand(l, p));
      },
    },
    { id: 'snowflake', label: 'Fold a snowflake…', icon: 'scissors', action: () => openSnowflake() },
    { id: 'photo', label: 'Cut out a photo…', icon: 'scissors', action: () => openCuttingMat({}) },
    { id: 'drawing', label: 'Turn a drawing into paper…', icon: 'scissors', action: () => void startDrawing() },
    { id: 'sticker', label: 'Add a sticker here', icon: 'shape', action: () => void addSticker(at) },
    { id: 'card-shape', label: 'Change the card’s shape…', action: showCardShape },
    { id: 'match', label: BURN_TEXT.match, hint: BURN_TEXT.matchHint, action: holdMatch },
    { id: 'cocoa', label: SPILL_TEXT.menu, hint: SPILL_TEXT.hint, action: spillCocoa },
    ...(beside ? [] : cardMoveItems(at)),
    { id: 's1', label: '', separator: true },
    {
      id: 'all',
      label: 'Select all',
      accel: 'Ctrl+A',
      disabled: !project.layers.some(pickable),
      action: () => {
        const p = st().project;
        const g = groupIndex(p);
        st().select(p.layers.filter((l) => g.visible(l) && !g.locked(l) && inView(l, st().ui.behindView)).map((l) => l.id));
      },
    },
    { id: 'fit', label: 'Fit card', icon: 'fit', accel: 'Ctrl+0', action: () => zoomToFit() },
    { id: 'cutlines', label: 'Show cut lines', checked: s.ui.showCutLines, action: () => st().setUi({ showCutLines: !st().ui.showCutLines }) },
    renderViewMenuItem(s.ui.renderOn),
    ...behindMenuItems(project.layers.some(isBehind), s.ui.behindView),
    { id: 's-fold', label: '', separator: true },
    ...foldItems(project),
    ...crumpleItems(project),
    ...postItems(),
  );
  // pieces that are not on the card: hidden by their own eye or by a group above them. One step shows them all: the pieces'
  // own eyes and the eyes of the groups that hide them (a group's eye never touches what was hidden by hand)
  const hidden = project.layers.filter((l) => !gi.visible(l));
  if (hidden.length) {
    const groupEyes = (project.groups?.list ?? []).filter((g) => !g.visible).map((g) => g.id); // own flag: of the group
    const pieceEyes = project.layers.filter((l) => !ownFlag(l, 'visible')).map((l) => l.id);
    items.push({
      id: 'unhide',
      label: `Show hidden pieces (${hidden.length})`,
      icon: 'eye',
      action: () => void setUnitsVisible([...groupEyes, ...pieceEyes], true, 'Show all'),
    });
  }
  return items;
}

/** The piece under the pointer, asked only on a card with groups (it is what "Pick just this piece" picks). */
function pieceUnder(project: Project, at: Vec2, zoom: number): ID | null {
  if (groupIndex(project).empty) return null;
  try {
    return hitTestAll(project, at[0], at[1], { includeLocked: true, tolPx: 3 / (zoom || 1) });
  } catch {
    return null;
  }
}

export function ContextMenu(props: { state: ContextMenuState; onClose: () => void }) {
  const { state } = props;
  const ref = useRef<HTMLDivElement>(null);
  // UI-31/33: Esc, a click outside, the wheel or an item chosen play the exit (the item's action has already run; the menu is
  // inert while it fades); the parent's onClose unmounts it afterwards
  const [open, setOpen] = useState(true);
  const { mounted, closing } = useExit(open);
  const onClose = useCallback(() => setOpen(false), []);
  const parentClose = useRef(props.onClose);
  parentClose.current = props.onClose;
  useEffect(() => {
    if (!mounted) parentClose.current();
  }, [mounted]);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  // freeze the items (and the menu's name) at open time (the selection was just set by the right-click)
  const [{ items, name }] = useState<{ items: MenuItem[]; name: string }>(() => {
    const s = st();
    const layers = s.project.layers.filter((l) => s.selection.includes(l.id));
    return layers.length
      ? { items: pieceItems(s.project, s.selection, state.fromList ? null : pieceUnder(s.project, state.at, s.ui.zoom), { rename: state.fromList }), name: PIECE_MENU_NAME }
      : { items: cardItems(s.project, state.at), name: CARD_MENU_NAME };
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
      style={{ position: state.fromList ? 'fixed' : undefined, left: pos?.left ?? state.x, top: pos?.top ?? state.y, visibility: pos ? undefined : 'hidden' }}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      data-testid="vp-context-menu"
    >
      <NotepadMenu items={items} seed="vp-ctx" onClose={onClose} autoFocus ariaLabel={name} closing={closing} />
    </div>
  );
}
