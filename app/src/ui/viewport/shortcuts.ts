/**
 * Editing keyboard shortcuts (tools, delete, nudge, duplicate, restack, deselect, select all,
 * copy/paste pieces, paste photos, view zoom, F2 = rename, R = Render view, M = Simple / All settings, B = blow the glitter
 * while the glitter tool is active). Ctrl+N/O/S/Z/Y/E
 * belong to the menus.
 * Every handler checks `e.defaultPrevented` first, and marks keys it handles, so menus that
 * also listen on window don't double-handle. OWNER: panels/viewport agent.
 */
import { continueLastStep, useStore, type ToolId } from '../../state/store';
import type { Layer } from '../../model/types';
import { groupIndex, selectionUnits } from '../../model/groups';
import { inView } from '../../model/candle';
import { fromHand, keepInHand } from '../../desk/session';
import { copyPicked, groupSelection, pasteClipboard, putInGroupAbove, takeOutOfGroup, ungroupSelection, type Clipboard } from '../../state/groupOps';
import { cloneLayer, copyStatus, deleteSelection, duplicateSelection, exactDuplicateSelection, nudgeSelection, restackSelection } from '../panels/layerOps';
import { requestTextFocus, useToolPrefs } from '../panels/toolPrefs';
import { zoom100, zoomBy, zoomToFit } from './viewActions';
import { toggleInterfaceLevel, toggleRenderView } from '../menus/actions';
import { isRemoteImageOnly, pasteDecision, pickClipboardImage, shouldHandlePaste } from '../menus/clipboardPaste';
import { useMenuUi } from '../menus/menuStore';
import { LEVEL_KEY } from '../level/wording';
import { blowGlitter } from '../../glitter/actions';

const TOOL_KEYS: Record<string, ToolId> = { v: 'select', h: 'pan', t: 'text', s: 'shape', l: 'lasso', p: 'tape', g: 'glue', j: 'glitter', c: 'craft', o: 'hole' };

export const TOOL_HINTS: Record<ToolId, string> = {
  // short on purpose: it is read on one line of the status bar. Groups, Alt and Shift are in Help > How to make a card (AboutDialog KEYS)
  select: 'Click a piece to pick it, drag it to move it. Corner squares resize, the round pin turns.',
  pan: 'Pan: drag to slide the card around. Wheel zooms. (Hold Space for this anywhere.)',
  text: 'Letters: click on the card to place cut-out lettering, then type in the panel on the right.',
  shape: 'Shape: pick one on the left, then drag on the card to cut it (or click for a standard size).',
  lasso: 'Freehand: draw a loop around — it is cut out of coloured paper along your line.',
  tape: 'Tape: drag from one end of the strip to the other, or click for a short piece.',
  glue: 'Glue brush: paint glue smears. Brush size and kind of glue are in its yellow note.',
  glitter: 'Glitter: paint glue, pour glitter on it, then blow the loose glitter off towards the top (press B).',
  craft: 'Craft box: click to stick on a button or eyes, drag to lay yarn or cotton wool. Pick the thing in the flyout.',
  hole: 'Holes: click for one hole, drag for a row. They go through the pieces and the card.',
};

/** Typing into a text field: no single-key shortcuts. */
export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type;
    return !['range', 'checkbox', 'radio', 'button', 'submit', 'color', 'file'].includes(type);
  }
  return false;
}

/** Any form control (sliders use arrows, so arrows/Delete are left alone there). */
function isFormControl(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

/** Internal clipboard for copy/paste of pieces: the pieces and the groups whose pieces were ALL copied (state/groupOps `copyPicked`). */
let clipboard: Clipboard | null = null;

export function setTool(tool: ToolId): void {
  useStore.getState().setUi({ tool, status: TOOL_HINTS[tool] });
}

export interface ShortcutHooks {
  setSpace(on: boolean): void;
  /** Returns true if a gesture was cancelled (Esc). */
  cancelGesture(): boolean;
  pasteFiles(files: File[]): void;
}

/** A focused control that Space presses (button, chip, switch, check box): keyboard users expect Space to work there. */
export function isSpaceActivated(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  if (el.tagName === 'BUTTON' || el.tagName === 'SUMMARY') return true;
  if (el.tagName === 'INPUT') return ['checkbox', 'radio', 'button', 'submit'].includes((el as HTMLInputElement).type);
  const role = el.getAttribute?.('role');
  return role === 'button' || role === 'radio' || role === 'switch' || role === 'checkbox' || role === 'tab' || role === 'menuitem';
}

/** The pointer is over the card area (not over its floating controls: the view switch / zoom bar, the menus). */
const overViewport = () => typeof document !== 'undefined' && !!document.querySelector('.viewport:hover') && !document.querySelector('.viewport .vp-ui:hover');

export function installShortcuts(h: ShortcutHooks): () => void {
  /** Space went to panning (not to the focused control): its keyup is swallowed too. */
  let spacePan = false;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    const s = useStore.getState();
    // a modal is open: a store dialog (ui.dialog) or a menu-owned one (the AI server status dialog, useMenuUi.local: the menu
    // accelerators treat it the same way). Without the second, Esc deselected the piece behind that dialog instead of
    // closing it, and Delete, R, M and the tool keys reached the card behind it.
    if (s.ui.dialog || useMenuUi.getState().local != null) return;
    const typing = isTypingTarget(e.target);
    const ctrl = e.ctrlKey || e.metaKey;

    if (e.code === 'Space' && !typing) {
      // (UI-L4) Space presses a focused button / chip / switch unless the pointer is over the card (then it pans)
      if (!spacePan && isSpaceActivated(e.target) && !overViewport()) return;
      // stop buttons / sliders from reacting to space, and the page from scrolling
      e.preventDefault();
      spacePan = true;
      if (!e.repeat) h.setSpace(true);
      return;
    }
    if (typing) return;

    if (e.key === 'Escape') {
      if (h.cancelGesture()) {
        e.preventDefault();
        return;
      }
      if (s.selection.length) {
        s.select([]);
        e.preventDefault();
      }
      (document.activeElement as HTMLElement | null)?.blur?.();
      return;
    }

    if (ctrl && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'd') {
        e.preventDefault();
        if (e.shiftKey) exactDuplicateSelection();
        else duplicateSelection();
      } else if (k === 'v' && e.shiftKey) {
        // Paste exact copy (the plain Ctrl+V comes through the paste event, which also carries pictures)
        if (!hasClipboard()) return;
        e.preventDefault();
        pastePieces(undefined, true);
      } else if (k === 'a') {
        e.preventDefault();
        const gi = groupIndex(s.project);
        s.select(s.project.layers.filter((l) => gi.visible(l) && !gi.locked(l) && inView(l, s.ui.behindView)).map((l) => l.id));
      } else if (k === 'g') {
        // Group / Ungroup (they are the browser's find-next and find-previous: taken here, never while typing: the return above)
        e.preventDefault();
        if (e.shiftKey) ungroupSelection();
        else groupSelection();
      } else if (k === 'c' || k === 'x') {
        if (!s.selection.length || window.getSelection()?.toString()) return;
        e.preventDefault();
        copySelection(k === 'x');
      } else if (k === '0') {
        e.preventDefault();
        zoomToFit();
      } else if (k === '1') {
        e.preventDefault();
        zoom100();
      } else if (k === '=' || k === '+') {
        e.preventDefault();
        zoomBy(1.25);
      } else if (k === '-' || k === '_') {
        e.preventDefault();
        zoomBy(0.8);
      } else if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
        e.preventDefault();
        restackSelection(e.code === 'BracketRight' ? 'top' : 'bottom');
      }
      return;
    }
    // Alt+Shift+Right puts the pick in the group just above it, Alt+Shift+Left takes it out (the keys of dragging in the list)
    if (e.altKey && e.shiftKey && !ctrl && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !isFormControl(e.target)) {
      e.preventDefault();
      if (e.key === 'ArrowRight') putInGroupAbove();
      else takeOutOfGroup();
      return;
    }
    if (e.altKey) return;

    if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
      e.preventDefault();
      const up = e.code === 'BracketRight';
      restackSelection(e.shiftKey ? (up ? 'top' : 'bottom') : up ? 1 : -1);
      return;
    }

    const formCtl = isFormControl(e.target);
    if (!formCtl && (e.key === 'Delete' || e.key === 'Backspace')) {
      if (s.selection.length) {
        e.preventDefault();
        deleteSelection();
      }
      return;
    }
    if (!formCtl && e.key.startsWith('Arrow')) {
      if (!s.selection.length) return;
      e.preventDefault();
      const step = Math.max(1, Math.round(1 / s.ui.zoom)) * (e.shiftKey ? 10 : 1);
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      nudgeSelection(dx, dy, e.repeat);
      return;
    }
    // Enter on a focused button / chip / switch presses it (its native activation; e.g. the Render switch with a
    // lettering piece selected). Delete / Backspace keep deleting there: no button uses them
    if (!formCtl && e.key === 'Enter' && s.selection.length === 1 && !isSpaceActivated(e.target)) {
      const l = s.project.layers.find((x) => x.id === s.selection[0]);
      if (l?.kind === 'text') {
        e.preventDefault();
        s.setUi({ rightTab: 'layers' });
        requestTextFocus();
      }
      return;
    }
    if (e.shiftKey) return;
    // F2: rename the selected piece in the Layers list (the list's own rows start the same rename, on the row that has
    // the focus: both set toolPrefs.renamingId, which the row turns into its name box). With exactly one UNIT picked and
    // that unit a group, the group is renamed (its id goes to renamingId).
    if (e.key === 'F2') {
      const units = selectionUnits(s.project, s.selection);
      const gid = units.length === 1 && groupIndex(s.project).group(units[0]) !== undefined ? units[0] : null;
      const id = gid ?? (s.selection.length === 1 ? s.selection[0] : null);
      if (id) {
        e.preventDefault();
        s.setUi({ rightTab: 'layers' });
        useToolPrefs.getState().set({ renamingId: id });
      }
      return;
    }
    // R: Render view on / off (not while typing, with a dialog open or with Ctrl / Alt / Shift: the returns above)
    if (e.key.toLowerCase() === 'r' && !e.repeat) {
      e.preventDefault();
      toggleRenderView();
      return;
    }
    // M: Simple / All settings (docs/SIMPLE_INTERFACE.md A8). Like R, not while typing, with a dialog open (ui.dialog or
    // the AI server status dialog) or with Ctrl / Alt / Shift / Meta: the returns above. The key comes from the same
    // constant as the switch's aria-keyshortcuts and the View menu's accelerator.
    if (e.key.toLowerCase() === LEVEL_KEY.toLowerCase() && !e.repeat) {
      e.preventDefault();
      toggleInterfaceLevel();
      return;
    }
    // B: blow the glitter while the glitter tool is the active one (docs/GLITTER.md 1.7). Starting the Blow step is the
    // person's own action, so the checklist moves to it; the other tools leave B alone.
    if (e.key.toLowerCase() === 'b' && !e.repeat && s.ui.tool === 'glitter') {
      e.preventDefault();
      useToolPrefs.getState().set({ glitterStep: 'blow' });
      void blowGlitter();
      return;
    }
    const tool = TOOL_KEYS[e.key.toLowerCase()];
    if (tool) {
      e.preventDefault();
      setTool(tool);
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'Space') {
      h.setSpace(false);
      if (spacePan && !isTypingTarget(e.target)) e.preventDefault();
      spacePan = false;
    }
  };
  const onBlur = () => {
    spacePan = false;
    h.setSpace(false);
  };

  const onPaste = (e: ClipboardEvent) => {
    if (!shouldHandlePaste({ defaultPrevented: e.defaultPrevented, typingTarget: isTypingTarget(e.target), dialogOpen: !!useStore.getState().ui.dialog })) return;
    const img = pickClipboardImage(e.clipboardData);
    const what = pasteDecision(img, hasClipboard());
    if (what === 'image') {
      e.preventDefault();
      h.pasteFiles([img!]);
      useStore.getState().setUi({ status: 'Pasted photo — pick what to cut out' });
    } else if (what === 'internal') {
      e.preventDefault();
      pastePieces();
    } else if (isRemoteImageOnly(e.clipboardData)) {
      useStore.getState().setUi({ status: 'That was a link to a picture, not the picture itself. Copy the image itself, or drop the file here' });
    } else {
      useStore.getState().setUi({ status: 'The clipboard has no picture' });
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('paste', onPaste);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('paste', onPaste);
  };
}

/**
 * Copies (or cuts) the selected pieces to the internal clipboard: the pieces and the groups whose pieces are ALL copied (a
 * partly copied group pastes as loose pieces). A cut deletes with the delete rules (locked pieces stay) in one step.
 */
export function copySelection(cut = false): void {
  const r = keepInHand(cut, () => copyPicked(cut)); // (cut pieces stay in the hand: no scraps on the desk)
  if (r.clipboard) clipboard = r.clipboard;
}

export function hasClipboard(): boolean {
  return clipboard !== null && clipboard.layers.length > 0;
}

/** Rough centre of a layer in canvas px (glue layers: the middle of their strokes). */
function layerCentre(l: Layer): [number, number] {
  if (l.kind === 'glue') {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of l.strokes)
      for (const [x, y] of s.points) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
    if (isFinite(x0)) return [l.transform.x + (x0 + x1) / 2, l.transform.y + (y0 + y1) / 2];
  }
  return [l.transform.x, l.transform.y];
}

/**
 * Pastes the internally copied pieces on top, slightly offset, and selects them.
 * With `at` (canvas px) the pasted group is centred there instead.
 */
export function pastePieces(at?: [number, number], exact = false): void {
  const s = useStore.getState();
  if (!clipboard || !clipboard.layers.length) return;
  // (whole groups come back as new groups, "X copy"; the copies get fresh ids and seeds from `cloneLayer`, outside the recipe;
  // imperfect copies unless `exact`: Ctrl+Shift+V, CUT-109)
  const held = clipboard;
  const r = fromHand(() => pasteClipboard(
    held,
    (l) => cloneLayer(s.project, l, at ? 0 : 6, exact ? 'exact' : 'imperfect'),
    at
      ? (copies) => {
          const centres = copies.map(layerCentre);
          const cx = centres.reduce((a, c) => a + c[0], 0) / centres.length;
          const cy = centres.reduce((a, c) => a + c[1], 0) / centres.length;
          return copies.map((l) => ({ ...l, transform: { ...l.transform, x: l.transform.x + at[0] - cx, y: l.transform.y + at[1] - cy } }) as Layer);
        }
      : undefined,
  ));
  if (held.spots && r.copies) void import('../../glitter/spots/make').then((m) => m.bringSpots(r.copies!, held.spots!));
  // the next paste lands a bit further along
  if (r.clipboard) clipboard = r.clipboard;
  if (exact && r.pasted.length) continueLastStep('Paste exact copy', `paste-exact:${r.pasted.join(',')}`);
  if (r.pasted.length) useStore.getState().setUi({ status: copyStatus(r.pasted.length, exact) });
}
