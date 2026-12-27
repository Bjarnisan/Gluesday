/**
 * Menu / accelerator actions. OWNER: UI theme agent.
 * Other modules' entry points (project io, AI actions, engine) are imported dynamically so a module
 * that is broken or mid-edit can never take the menu bar down; every call is wrapped in try/catch
 * and reports to the status bar.
 */
import { placingSkill } from '../../model/tasks';
import { useStore } from '../../state/store';
import { openExportOn, openSendOn } from '../../export/opening';
import { groupIndex } from '../../model/groups';
import { inView } from '../../model/candle';
import { applyProjectStyle as sharedApplyProjectStyle } from '../../project/styleSwitch';
import { useMenuUi } from './menuStore';
import { getUiTheme } from '../theme/themes';
// the Simple / All settings choice: its own tiny store (imports neither state/store nor model/skill)
import { useLevel, setLevelAnnouncer } from '../level/levelStore';
import type { InterfaceLevel } from '../level/levels';
import { LEVEL_KEY, LEVEL_MENU_HINT, LEVEL_MENU_LABEL } from '../level/wording';
// light modules (store-only dependencies), shared with the keyboard shortcuts and panels
import * as layerOps from '../panels/layerOps';
import * as view from '../viewport/viewActions';
import { useToolPrefs } from '../panels/toolPrefs';
import type { MenuItem } from './NotepadMenu';
import { renderModeList, type RenderModeId } from '../../engine/renderModes';
import { useRenderMode } from '../../state/renderMode';
import { layCardFlat, tiltCard } from '../viewport/tiltMove';
import { createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { DEFAULT_STICKER } from '../../model/sticker';
import { laidTransform } from '../../sticker/laySlip';

const st = () => useStore.getState();

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  return String(e);
}

export function setStatus(msg: string) {
  st().setUi({ status: msg });
}

/** Run an async action with a busy message; errors go to the status bar. */
export async function run<T>(busy: string | null, label: string, fn: () => Promise<T>): Promise<T | undefined> {
  if (busy) st().setUi({ busy });
  try {
    return await fn();
  } catch (e) {
    console.error(label, e);
    setStatus(`${label} failed: ${errMsg(e)}`);
    return undefined;
  } finally {
    if (busy) st().setUi({ busy: null });
  }
}

/** Opens the OS file picker. Resolves with [] if the user cancels (where the browser reports it). */
export function pickFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = 'none';
    let done = false;
    const finish = (files: File[]) => {
      if (done) return;
      done = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => finish(Array.from(input.files ?? [])));
    input.addEventListener('cancel', () => finish([]));
    document.body.appendChild(input);
    input.click();
  });
}

// ---------------------------------------------------------------------------
// File
// ---------------------------------------------------------------------------
export function newProject() {
  st().openDialog('new-project');
}

export function openProjectDialog() {
  st().openDialog('open-project');
}

/** Save (the project module asks for a name the first time and reports progress itself). */
export async function save() {
  await run(null, 'Save', async () => {
    const io = await import('../../project/io');
    await io.saveProject();
  });
}

/** Save under a new name (the project module's name prompt, with its overwrite warning). */
export async function saveAs() {
  await run(null, 'Save as', async () => {
    const io = await import('../../project/io');
    await io.saveProjectAsInteractive();
  });
}

export async function downloadProject() {
  await run('Packing the project file…', 'Download', async () => {
    const io = await import('../../project/io');
    await io.downloadProjectFile();
    setStatus('Project file downloaded');
  });
}

export async function openProjectFromFile() {
  await run(null, 'Open', async () => {
    const io = await import('../../project/io');
    await io.pickAndOpenProjectFile();
  });
}

export async function importPhotos() {
  const files = await pickFiles('image/*', true);
  if (!files.length) return;
  await run(`Importing ${files.length} photo${files.length > 1 ? 's' : ''}…`, 'Import', async () => {
    const io = await import('../../project/io');
    const metas = await io.importPhotos(files);
    if (!metas.length) {
      setStatus('No photos were imported');
      return;
    }
    setStatus(`Imported ${metas.length} photo${metas.length > 1 ? 's' : ''} — cut one out on the cutting mat`);
    const ai = await import('../ai/actions');
    ai.openCuttingMat({ assetId: metas[0].id });
  });
}

/** Edit > Paste photo from clipboard: reads the system clipboard (needs this click), then the same route as Import photos. */
export async function pastePhotoFromClipboard() {
  try {
    const { readClipboardImage } = await import('./clipboardPaste');
    const { file, denied } = await readClipboardImage();
    if (!file) {
      setStatus(denied ? "Couldn't read the clipboard here: allow clipboard access, or press Ctrl+V on the card" : 'The clipboard has no picture');
      return;
    }
    await run('Pasting the photo…', 'Paste', async () => {
      const io = await import('../../project/io');
      const metas = await io.importPhotos([file]);
      if (!metas.length) {
        setStatus('No photos were imported');
        return;
      }
      setStatus('Pasted photo — cut it out on the cutting mat');
      const ai = await import('../ai/actions');
      ai.openCuttingMat({ assetId: metas[0].id });
    });
  } catch (e) {
    setStatus(`Paste failed: ${errMsg(e)}`);
  }
}

/**
 * Add > Sticker: a new die-cut sticker (a paper shape with the default sticker look), selected and ready to move. It is laid by
 * hand, so it lands a little turned and off (sticker/laySlip.ts); on a dry-fit card it is only tried in place: exact until it is
 * fixed (state/pieceDefaults.ts fixInPlace).
 */
export function addSticker(at?: [number, number]): string {
  const s = useStore.getState();
  const l = createShapeLayer(s.project, 'star', layerOps.nextPaperColor());
  l.width = l.height = Math.round(s.project.canvas.widthPx * 0.22);
  l.transform = { ...l.transform, x: at ? at[0] : s.project.canvas.widthPx / 2, y: at ? at[1] : s.project.canvas.heightPx / 2, rotation: 0 };
  l.sticker = { ...DEFAULT_STICKER };
  const look = resolveLook(s.project, l);
  if (look.glue.type !== 'none') l.transform = laidTransform(l.transform, l.id, placingSkill(look, s.project.pieceDefaults?.tasks, l.look.cut?.skill), s.project.canvas.dpi);
  s.addLayer(l);
  setStatus('Sticker added: change its look in the panel on the right');
  return l.id;
}

export function exportImage() {
  openExportOn(null);
  st().openDialog('export');
}

/** File > A copy to give to somebody: the Save or send dialog, opened on the card file. */
export function giveCopy(): void {
  openExportOn('send');
  openSendOn('cardfile');
  st().openDialog('export');
}

/** File > Print (Ctrl+P): the Save or send dialog, opened on printing at home. */
export function print(): void {
  openExportOn('home');
  st().openDialog('export');
}

// ---------------------------------------------------------------------------
// Edit
// ---------------------------------------------------------------------------
/** Undo with a status-bar note of what was undone (the store's undo itself is silent). */
export function undo() {
  const s = st();
  if (!s.past.length) {
    setStatus('Nothing to undo');
    return;
  }
  s.undo(); // (the store writes "Undid: <label>" to the status bar)
}
export function redo() {
  const s = st();
  if (!s.future.length) {
    setStatus('Nothing to redo');
    return;
  }
  s.redo();
}

/** Same operations as the keyboard shortcuts / layer list (panels module). */
export function duplicateSelection() {
  layerOps.duplicateSelection();
}

export function deleteSelection() {
  layerOps.deleteSelection();
}

export function selectNone() {
  st().select([]);
}

/** Every piece that is on the card and can be picked: effectively visible and unlocked, through its groups (as Ctrl+A). */
export function selectAll() {
  const p = st().project;
  const gi = groupIndex(p);
  st().select(p.layers.filter((l) => gi.visible(l) && !gi.locked(l) && inView(l, st().ui.behindView)).map((l) => l.id));
}

// ---------------------------------------------------------------------------
// Style / theme
// ---------------------------------------------------------------------------
/** (shared with the style panel: project/styleSwitch.ts — one undo step, lettering follows) */
export function applyProjectStyle(id: string) {
  sharedApplyProjectStyle(id);
}

export function setTheme(id: string) {
  st().setUi({ theme: getUiTheme(id).id });
  setStatus(`UI theme: ${getUiTheme(id).name}`);
}

// ---------------------------------------------------------------------------
// View
// ---------------------------------------------------------------------------
// (the viewport module's view actions, so menus, status bar, shortcuts and on-canvas controls agree)
export function zoomTo(nz: number) {
  view.zoomAt(nz);
}

export function zoomBy(f: number) {
  view.zoomBy(f);
}

export function zoomFit() {
  view.zoomToFit();
}

export function zoomActual() {
  view.zoom100();
}

/** Roughly the printed size on a typical 96 dpi screen. */
export function zoomPrintSize() {
  view.zoomActualSize();
}

export function toggleCutLines() {
  st().setUi({ showCutLines: !st().ui.showCutLines });
}

export const RENDER_VIEW_OFF_STATUS = 'Render view off: plain work light (R turns it back on)';
export const RENDER_VIEW_ON_STATUS = 'Render view on';

/**
 * Render view on / off (the viewport Switch, View menu, right-click menu and the R key). Only the viewport changes:
 * session state (ui.renderOn), no undo step, the project is untouched, and exports always use the full render.
 */
export function toggleRenderView() {
  setRenderView(!st().ui.renderOn);
}

/** Render view on or off (no-op when it already is). */
export function setRenderView(on: boolean) {
  if (st().ui.renderOn === on) return;
  st().setUi({ renderOn: on, status: on ? RENDER_VIEW_ON_STATUS : RENDER_VIEW_OFF_STATUS });
}

export const RENDER_VIEW_MENU_HINT = "The card with the Light tab's lamps, room and camera. Off: plain work light. Exports always use the full render.";

/** The "Render view" item of the View menu and of the card's right-click menu: checked follows ui.renderOn. */
export function renderViewMenuItem(renderOn: boolean): MenuItem {
  return { id: 'render', label: 'Render view', checked: renderOn, accel: 'R', action: toggleRenderView, hint: RENDER_VIEW_MENU_HINT };
}

/**
 * Simple / All settings (the M key and the View menu item; the switch in the menu bar calls the store itself and
 * announces itself as a switch). Only the panels' contents change: a user preference like the theme, so no undo step, the
 * project is untouched and `dirty` is not set. The new state is written to the status line (the live region) through the
 * announcer registered just below.
 */
export function toggleInterfaceLevel() {
  useLevel.getState().toggleLevel({ announce: true });
  keepFocusOffBody();
  // a View menu item closes its menu after this returns, and the menu hands the focus back to where it was one frame
  // later (only when there was something): check again once that has happened
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(keepFocusOffBody));
}

/**
 * After a toggle the focus is never on the page body (docs/SIMPLE_INTERFACE.md A15 and gate G11): a keyboard or screen
 * reader user who pressed M with nothing focused lands on the switch, whose state is then read out. A focused control
 * (the switch itself, the viewport, a menu's opener) keeps the focus. Panels that hide a focused control repair the
 * focus themselves (LevelRoot).
 */
function keepFocusOffBody() {
  if (typeof document === 'undefined') return;
  const a = document.activeElement;
  if (a && a !== document.body && a !== document.documentElement) return;
  (document.querySelector('.lv-switch') as HTMLElement | null)?.focus({ preventScroll: true });
}

// ("Simple: showing the main settings." / "All settings: showing every setting.": the level store knows the words, the
// status line is how a message reaches the live region)
setLevelAnnouncer(setStatus);

/** The "All settings" item of the View menu: checked follows the level (like `renderViewMenuItem`), accelerator M. */
export function levelMenuItem(level: InterfaceLevel): MenuItem {
  return { id: 'level', label: LEVEL_MENU_LABEL, checked: level === 'all', accel: LEVEL_KEY, action: toggleInterfaceLevel, hint: LEVEL_MENU_HINT };
}

export const HAND_CURSORS_ON_STATUS = 'Hand cursors on';
export const HAND_CURSORS_OFF_STATUS = 'Hand cursors off';
export const HAND_CURSORS_MENU_HINT = 'Draw every pointer by hand: thick crayon at low skill, fine and precise at high skill';

/** Hand cursors on / off (the View menu item; the lasso flyout toggle writes the same pref). A session preference: no undo step. */
export function toggleHandCursors() {
  const next = !useToolPrefs.getState().handCursors;
  useToolPrefs.getState().set({ handCursors: next });
  setStatus(next ? HAND_CURSORS_ON_STATUS : HAND_CURSORS_OFF_STATUS);
}

/** The "Hand cursors" item of the View menu: checked follows the toolPrefs pref (shared with the lasso flyout). */
export function handCursorsMenuItem(on: boolean): MenuItem {
  return { id: 'handcursors', label: 'Hand cursors', checked: on, action: toggleHandCursors, hint: HAND_CURSORS_MENU_HINT };
}

// ---------------------------------------------------------------------------
// Renderer (engine/renderModes.ts): how the card is drawn. No undo step, never part of the card.
// ---------------------------------------------------------------------------
export function setRenderMode(id: RenderModeId): void {
  useRenderMode.getState().choose(id);
}

export function toggleTilt(): void {
  if (useRenderMode.getState().orbit) layCardFlat();
  else tiltCard();
}

/** The Ray traced view is quick, so that one can work in it. This takes the same look at the card with all the time it needs. */
export async function betterQuality(): Promise<void> {
  await run(null, 'Take a photo', async () => {
    const { aimPhoto } = await import('../../raytrace/photo/job');
    aimPhoto(useRenderMode.getState().orbit ? 'table' : 'card', 'best');
    st().openDialog('take-photo');
  });
}

/** The renderer choice of the View menu: one radio item per registered mode, then the tilted view of the 3D ones. */
export function rendererMenuItems(m: { wanted: RenderModeId; canOrbit: boolean; tilted: boolean; problems: Partial<Record<RenderModeId, string>> }): MenuItem[] {
  return [
    { id: 'rendererh', label: 'Renderer: how the card is drawn', heading: true },
    ...renderModeList().map(
      (d): MenuItem => ({
        id: `renderer-${d.id}`,
        label: d.label,
        description: m.problems[d.id],
        hint: d.hint,
        radio: true,
        checked: d.id === m.wanted,
        action: () => setRenderMode(d.id),
      }),
    ),
    ...(m.wanted === 'raytrace' ? [{ id: 'better-quality', label: 'Better quality…', action: () => void betterQuality(), hint: 'Ray traced is quick here, so that you can work in it. This takes minutes and is much better.' } satisfies MenuItem] : []),
    {
      id: 'tilt',
      label: 'Tilt the card',
      checked: m.tilted,
      disabled: !m.canOrbit,
      action: toggleTilt,
      hint: m.canOrbit ? 'Drag to look at the card from the side. Esc goes back to straight down.' : 'Only the 3D renderers can tilt the card.',
    },
  ];
}

// ---------------------------------------------------------------------------
// AI / Help
// ---------------------------------------------------------------------------
export async function cutOutPhoto() {
  await run(null, 'Cutting mat', async () => {
    const ai = await import('../ai/actions');
    ai.openCuttingMat({});
  });
}

export async function generateAsset() {
  await run(null, 'Generate', async () => {
    const ai = await import('../ai/actions');
    ai.openGenerate({});
  });
}

export function aiStatus() {
  useMenuUi.getState().setLocal('ai-status');
}

/** Help → Reference library: the full-screen library (the same one the Refs tab's "Open" button and About open). */
export async function openReferences() {
  await run(null, 'Reference library', async () => {
    const lib = await import('../references/ReferenceLibrary');
    lib.openReferenceLibrary();
  });
}

export function about() {
  st().openDialog('about');
}

/** Help → Crash log…: the log viewer (ui/diag). */
export async function crashLog() {
  await run(null, 'Crash log', async () => {
    const diag = await import('../diag');
    diag.openLogViewer();
  });
}

/** Help → Send error report… (ui/diag/ReportDialog). */
export async function sendReport() {
  await run(null, 'Send error report', async () => {
    const diag = await import('../diag');
    diag.openReport();
  });
}

/** The speed test (raytest/), a page of its own. */
export function rayTest() {
  window.open('?raytest=1', '_blank', 'noopener');
}

/** Help → Open log folder: the backend opens the folder with the log files (Windows). */
export async function openLogFolder() {
  await run(null, 'Open log folder', async () => {
    const src = await import('../../diag/logSource');
    const r = await src.openLogFile('folder');
    if (r.ok) {
      setStatus('Opened the log folder');
      return;
    }
    const msg = r.message ?? "The log folder couldn't be opened.";
    setStatus(msg);
    const [overlays, diag] = await Promise.all([import('../project/overlays'), import('../diag')]);
    overlays.toast(msg, 'warn', 9000, { label: 'Crash log', onClick: () => diag.openLogViewer() });
  });
}

// ---------------------------------------------------------------------------
// Accelerators (Ctrl combos only; single-key tool shortcuts belong to the panels module)
// ---------------------------------------------------------------------------
function isTextTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName;
  // sliders, tick boxes and radio buttons have no text undo of their own: Ctrl+Z after dragging a
  // slider undoes the drag (the Render tab is mostly sliders)
  if (tag === 'INPUT' && ['range', 'checkbox', 'radio', 'button'].includes((el as HTMLInputElement).type)) return false;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

/**
 * Ctrl+S, Ctrl+Shift+S and Ctrl+O are installed by the project module (project/lifecycle.ts), and
 * Ctrl+D / Ctrl+A / Delete by the viewport shortcuts, so they are only *labelled* in the menus here.
 * New card is Ctrl+Alt+N: browsers keep plain Ctrl+N (new window) for themselves in a normal tab, so
 * it is only a bonus that works in app windows.
 */
export function handleAccelerator(e: KeyboardEvent): boolean {
  if (e.defaultPrevented) return false;
  if (!(e.ctrlKey || e.metaKey)) return false;
  if (e.altKey && e.code !== 'KeyN') return false;
  const modal = st().ui.dialog != null || useMenuUi.getState().local != null;
  if (modal) return false;
  const k = e.key.toLowerCase();
  const text = isTextTarget(e.target);
  const act = (fn: () => void) => {
    e.preventDefault();
    fn();
    return true;
  };
  if (e.altKey) return e.shiftKey ? false : act(newProject); // Ctrl+Alt+N (by key position)
  switch (k) {
    case 'n':
      if (e.shiftKey) return false;
      return act(newProject);
    case 'o':
      if (!e.shiftKey) return false; // plain Ctrl+O: project/lifecycle.ts
      return act(() => void openProjectFromFile());
    case 'e':
      return act(exportImage);
    case 'p':
      if (e.shiftKey) return false;
      return act(print);
    case 'i':
      if (e.shiftKey) return false;
      return act(() => void importPhotos());
    case 'z':
      if (text) return false;
      return act(e.shiftKey ? redo : undo);
    case 'y':
      if (text) return false;
      return act(redo);
    case '=':
    case '+':
      return act(() => zoomBy(1.25));
    case '-':
    case '_':
      return act(() => zoomBy(0.8));
    case '0':
      return act(zoomFit);
    case '1':
      return act(zoomActual);
    default:
      return false;
  }
}
