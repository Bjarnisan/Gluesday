/**
 * Global app state (zustand). The project document is immutable: every edit goes through
 * `updateProject(recipe, opts)` (immer), which also records undo history.
 *
 * Feature modules should NOT edit this file to add actions. Write helper functions in your
 * own module that call `useStore.getState().updateProject(...)` / `setUi(...)` instead.
 */
import { dropLayers } from '../post/drop';
import { create } from 'zustand';
import { produce, type Draft } from 'immer';
import type { ID, Layer, Project } from '../model/types';
import { createProject, startLoose, startStickingOut } from '../model/factory';
import { canBeBehind } from '../model/candle';
import { getNewCardMode, tugs } from './mode';
import { healAfterProduce, normalizeProjectGroups } from '../model/groupsHeal';
import { followGlitter } from '../glitter/follow';
import { followSpots } from '../glitter/spots/follow';
import { withHandleHoles } from './handleHoles';
import { withPeels } from './peel';
import { withDesk } from '../desk/session';
import { openPage, switchPage } from '../model/pages';
import { newId } from '../util/random';
import { isCleanState, offsetOf, shiftHistory } from '../project/history/nav';
import { editRuns } from '../project/history/coalesce';
import { getFileHistorySteps } from '../project/history/prefs';
import { finishNow } from './unfinished';
import type { CleanMark, HistoryEntryV2,HistoryLeftOut, HistoryTarget, LoadKind } from '../project/history/format';

export type ToolId =
  | 'select' // move / rotate / scale pieces
  | 'pan'
  | 'text' // click to place lettering
  | 'shape' // drag to cut a paper shape
  | 'lasso' // freehand cut a polygon from coloured paper
  | 'tape' // drag to place tape
  | 'glue' // paint glue smears
  | 'glitter'
  | 'craft' // glue, pour glitter, blow the loose flakes off (key J)
  | 'hole'; // poke holes through the card and its pieces (key O)

export type DialogId =
  | null
  | 'new-project'
  | 'show' // File > Put on a show: who plays (theatre/)
  | 'years' // View > Your card in fifty years (a view only)
  | 'cutting-mat' // AI selection + cut workspace for an image
  | 'snowflake' // fold, snip, unfold (snowflake/SnowflakeDialog)
  | 'generate' // local AI asset generation
  | 'export'
  | 'advent' // what is behind the calendar's doors (advent/ui/AdventDialog)
  | 'popup'
  | 'take-photo' // the card on its table, ray traced through a lens (raytrace/photo)
  | 'open-project'
  | 'update-card' // a card with an older look, before and after (ui/version)
  | 'about'
  | 'references'
  | 'drawing' // a photo of a drawing into paper pieces (src/drawing)
  | 'photo-parts'; // a card made from one photo: its parts cut out and glued back on (src/parts)

export interface UiState {
  theme: string; // UI theme id (see ui/theme)
  tool: ToolId;
  dialog: DialogId;
  /** Free-form payload for the open dialog (e.g. which asset/layer the cutting mat edits). */
  dialogArgs: Record<string, unknown>;
  zoom: number; // screen px per canvas px
  panX: number; // screen px offset of canvas origin inside the viewport
  panY: number;
  /** Viewport render quality while interacting. */
  previewScale: number;
  rightTab: string; // which right-side panel tab is open
  shapeKind: string; // current shape for the shape tool
  tapeKind: string;
  glueBrushMm: number;
  status: string; // status-bar message
  busy: string | null; // global busy message (AI running, saving...)
  showCutLines: boolean; // debug/assist: outline cut paths
  /**
   * Render view: the viewport shows the card photographed with the Render tab's lights, room, mood and camera
   * (true), or the card as made under plain work light (false). Session-only: never stored (every start shows the
   * render), never part of the project, never in the undo history. Exports always use the full render.
   */
  renderOn: boolean;
  /** The viewport shows what is glued behind the card (model/candle.ts). Session-only, like renderOn. */
  behindView: boolean;
  /** The lamp in the room is on although the candle is lit: while the card is being crumpled (crumple/show). Session-only. */
  byLamp: boolean;
}

export interface HistoryEntry {
  project: Project;
  label: string;
  /** Stable step id (`h_…`), kept through undo / redo / save / reopen. Absent only on entries made by hand (tests). */
  id?: string;
  /** Wall-clock ms when the step was made (0 / absent = unknown). */
  at?: number;
  /**
   * What was selected while `project` was the current card: an Undo entry keeps the selection from before the
   * step, a Redo entry the one from after it. Undo and Redo put it back (pieces that no longer exist are dropped).
   * Not saved with the card: the selection is not part of the saved history (only labels, ids, times and states are).
   */
  selection?: ID[];
}

/** An entry with the id and time the saved-history code needs (made up for entries built by hand). */
export function withStepIds(entries: readonly HistoryEntry[]): HistoryEntryV2<Project>[] {
  return entries.map((e, i) => ({ id: e.id ?? `h_x${i}`, at: e.at ?? 0, label: e.label, project: e.project }));
}

export interface AppState {
  project: Project;
  /** Where the project is saved on disk (backend project name), null if never saved. */
  savedName: string | null;
  dirty: boolean;
  selection: ID[];
  ui: UiState;
  past: HistoryEntry[];
  future: HistoryEntry[];
  /** Steps a loaded file's history could not bring (older ones were not saved or not readable); null = none / unknown. */
  historyLeft: HistoryLeftOut | null;
  /** Bumped by setProject and installHistory: a card was just loaded (read by the crash step marker, diag/stepMarker.ts). */
  loaded: { seq: number; at: number; kind: LoadKind; fileName: string | null; offset: number; steps: number };

  setProject(p: Project, opts?: { savedName?: string | null; resetHistory?: boolean; kind?: LoadKind; fileName?: string | null }): void;
  /** Opens a card together with the undo / redo steps read from its file. Same as setProject, then the steps. */
  installHistory(p: Project, h: { past: HistoryEntry[]; future: HistoryEntry[] }, opts: { savedName: string | null; left?: HistoryLeftOut | null; kind?: LoadKind; fileName?: string | null; offset?: number; saved?: CleanMark<Project> }): void;
  /** n undos (offset < 0) or n redos (offset > 0) at once, like pressing Undo / Redo n times. False if out of range. */
  jumpBy(offset: number): boolean;
  /** Goes to the state before the oldest kept step ("origin") or right after a step. False if the step is unknown. */
  jumpTo(target: HistoryTarget): boolean;
  /**
   * Edit the project. `label` names the undo step. Pass `coalesce` (a key) to merge rapid
   * consecutive edits (slider drags, moves) into a single undo step: all of a drag held open with
   * beginDrag, otherwise edits less than 1.2 s apart (project/history/coalesce.ts).
   */
  updateProject(recipe: (draft: Draft<Project>) => void, opts?: { label?: string; coalesce?: string; noHistory?: boolean; asOf?: AsOf }): void;
  updateLayer(id: ID, recipe: (draft: Draft<Layer>) => void, opts?: { label?: string; coalesce?: string }): void;
  addLayer(layer: Layer, opts?: { index?: number; select?: boolean }): void;
  removeLayers(ids: ID[]): void;
  moveLayer(id: ID, toIndex: number): void;
  select(ids: ID[]): void;
  setUi(patch: Partial<UiState>): void;
  openDialog(d: DialogId, args?: Record<string, unknown>): void;
  closeDialog(): void;
  undo(): void;
  redo(): void;
  /**
   * A file was written. `saved` is what went into it (default: the card as it is now); the card stays `dirty` when it
   * has changed since. A null `name` keeps `savedName` (a downloaded file).
   */
  markSaved(name: string | null, saved?: CleanMark<Project>): void;
}

const MAX_HISTORY = 150;

/** Every field of the two cards is the very same value (structural sharing), except maybe updatedAt. */
function sameIgnoringUpdatedAt(a: Project, b: Project): boolean {
  if (a === b) return true;
  const ka = Object.keys(a) as (keyof Project)[];
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => k === 'updatedAt' || a[k] === b[k]);
}

/**
 * Ends the current coalescing run, and any drag held open with beginDrag: the next coalescing edit starts a new undo
 * step even within 1.2 s (UI-L5: a slider drag ends on pointerup, so two quick drags are two undo steps; key repeats
 * still merge by time).
 */
export function endCoalesce(): void {
  editRuns.reset();
}

/**
 * The card and redo list as they were last saved or opened (what `dirty` is measured against, see isCleanState). Null
 * when nothing on disk matches the card (for example after a restore from autosave): then every state counts as changed.
 * setProject, installHistory and markSaved set it; the subscription below covers a plain `dirty: false` / `dirty: true`.
 */
let savedMark: CleanMark<Project> | null = null;
/** True while markSaved writes the store: it sets `savedMark` itself. */
let marking = false;

/** The mark for a card as it is now. With history keeping Off a file holds no redo steps, so they are not compared. */
function markOf(project: Project, future: readonly HistoryEntry[]): CleanMark<Project> {
  return { project, redo: !future.length && getFileHistorySteps() === 0 ? null : future };
}

/**
 * For work that waits (a save, an import): call when it starts; the returned check is false once another card was
 * opened (or a new or restored one). When it finishes, it touches the open card only while the check holds.
 */
export function sameCard(): () => boolean {
  const seq = useStore.getState().loaded.seq;
  return () => useStore.getState().loaded.seq === seq;
}

/** The saved file is gone (deleted): nothing on disk matches the card, whatever Undo or Redo do. */
export function forgetSaved(): void {
  savedMark = null;
  useStore.setState({ savedName: null, dirty: true });
}

/**
 * Renames the newest undo step and lets the next edit with the same `coalesce` key merge into it: a drag that
 * started by making a copy ("Copy by dragging") is then one step instead of two.
 */
export function continueLastStep(label: string, coalesce: string): void {
  const { past } = useStore.getState();
  const e = past[past.length - 1];
  if (!e) return;
  const id = e.id ?? newId('h_');
  useStore.setState({ past: [...past.slice(0, -1), { ...e, label, id }] });
  editRuns.wrote(coalesce, performance.now(), id);
}

/** An edit that was made a moment ago and took until now to be worked out (state/unfinished.ts): what was picked when it was made. */
export interface AsOf {
  selection: ID[];
}

/** Where the undo history stood when a drag began (see `rewindTo`). */
export interface HistoryMark {
  /** What Undo offered at that moment (the lists are never changed in place, so this stays as it was). */
  past: HistoryEntry[];
  /** What Redo offered at that moment (the first edit of the drag empties it). */
  future: HistoryEntry[];
}

let lastMark: HistoryMark | null = null;
export function markHistory(): HistoryMark {
  const { past, future } = useStore.getState();
  return (lastMark = { past, future });
}

/**
 * Takes back the one undo step made since `mark` (a drag's: its edits merge into one step) as if it never happened:
 * the pieces and the selection are as they were, and neither Undo nor Redo shows anything for it. Returns false and
 * changes nothing when no step was made since, or when something else was edited or undone in between.
 */
export function rewindTo(mark: HistoryMark): boolean {
  const { past, selection } = useStore.getState();
  const newest = past[past.length - 1];
  const top = mark.past[mark.past.length - 1];
  if (!newest || (top ? past[past.length - 2] !== top : past.length !== 1)) return false;
  editRuns.endRun();
  useStore.setState({
    project: newest.project,
    past: mark.past, // (also gives back the oldest step when the new one pushed it off the end)
    future: mark.future,
    dirty: !isCleanState(newest.project, mark.future, savedMark),
    selection: keepExisting(newest.selection ?? selection, newest.project),
  });
  return true;
}

/** Selection without ids that no longer exist (after undo/redo); same array if nothing changed. */
function keepExisting(sel: ID[], p: Project): ID[] {
  if (!sel.length) return sel;
  const ids = new Set(p.layers.map((l) => l.id));
  const next = sel.filter((id) => ids.has(id));
  return next.length === sel.length ? sel : next;
}

const initialTheme = (typeof localStorage !== 'undefined' && localStorage.getItem('ui-theme')) || 'kraft';

/** localStorage key of the Render view switch ('1' on, '0' off). Absent = the default (on). */
export const RENDER_VIEW_KEY = 'gluesday.renderView';

function readStoredRenderOn(): boolean | null {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(RENDER_VIEW_KEY) : null;
    return v === '0' ? false : v === '1' ? true : null;
  } catch {
    return null;
  }
}

/**
 * The Render view at start: `?render=0` starts with it off, `?render=1` on (tests, screenshots); without the parameter the
 * remembered choice (localStorage `gluesday.renderView`), and on a fresh browser on. Read once when the store is created.
 */
export function initialRenderOn(
  search: string | null = typeof location !== 'undefined' ? location.search : null,
  stored: boolean | null = readStoredRenderOn(),
): boolean {
  const q = search ? new URLSearchParams(search).get('render') : null;
  if (q === '0') return false;
  if (q === '1') return true;
  return stored ?? true;
}
export const useStore = create<AppState>((set, get) => ({
  // (the first blank card starts in the same editing mode as a new one from the New card window)
  project: { ...startStickingOut(startLoose(createProject())), editMode: getNewCardMode() },
  savedName: null,
  dirty: false,
  selection: [],
  ui: {
    theme: initialTheme,
    tool: 'select',
    dialog: null,
    dialogArgs: {},
    zoom: 0.4,
    panX: 40,
    panY: 40,
    previewScale: 1,
    rightTab: 'layers',
    shapeKind: 'star',
    tapeKind: 'masking', // (clear tape hardly shows on white paper: the first strip looked as if nothing had happened)
    glueBrushMm: 12,
    status: 'Ready',
    busy: null,
    showCutLines: false,
    renderOn: initialRenderOn(),
    behindView: false,
    byLamp: false,
  },
  past: [],
  future: [],
  historyLeft: null,
  loaded: { seq: 0, at: 0, kind: 'new', fileName: null, offset: 0, steps: 0 },

  setProject(p, opts) {
    finishNow();
    const was = get().loaded;
    const project = normalizeProjectGroups(p); // (an opened or recovered card never carries invalid groups; the same object when valid)
    // a new card that was never saved has no file, so no redo list to differ from
    savedMark = (opts?.kind ?? 'new') === 'new' && !opts?.savedName ? { project, redo: null } : markOf(project, []);
    set({
      loaded: { seq: was.seq + 1, at: Date.now(), kind: opts?.kind ?? 'new', fileName: opts?.fileName ?? null, offset: 0, steps: 0 },
      project,
      savedName: opts?.savedName ?? null,
      dirty: false,
      selection: [],
      past: opts?.resetHistory === false ? get().past : [],
      future: [],
      historyLeft: null,
      ...(get().ui.behindView ? { ui: { ...get().ui, behindView: false } } : {}),
    });
  },

  installHistory(p, h, opts) {
    editRuns.endRun();
    get().setProject(p, { savedName: opts.savedName, kind: opts.kind ?? 'open', fileName: opts.fileName });
    const loaded = get().loaded;
    const future = h.future.slice(0, MAX_HISTORY);
    savedMark = opts.saved ?? markOf(get().project, future);
    set({ dirty: !isCleanState(get().project, future, savedMark), past: h.past.slice(-MAX_HISTORY), future, historyLeft: opts.left ?? null, loaded: { ...loaded, offset: opts.offset ?? 0, steps: h.past.length + h.future.length } });
  },

  jumpBy(offset) {
    finishNow();
    const { past, future, project, selection } = get();
    if (offset === 0) return true;
    const back = offset < 0 ? past[past.length + offset]?.project : undefined;
    const r = shiftHistory(past as HistoryEntryV2<Project>[], future as HistoryEntryV2<Project>[], back ? switchPage(project, openPage(back)) : project, offset);
    if (!r) return false;
    editRuns.endRun();
    // the selection that went with the step now current: before the oldest undone step, or after the last redone one
    const sel = offset < 0 ? past[past.length + offset]?.selection : future[offset - 1]?.selection;
    const noSel = (e: HistoryEntryV2<Project> & { selection?: ID[] }): HistoryEntry => ({ ...e, selection: undefined });
    const label = offset < 0 ? past[past.length + offset].label : future[offset - 1].label;
    set({
      project: r.project,
      past: r.past.map(noSel),
      future: r.future.map(noSel),
      dirty: !isCleanState(r.project, r.future, savedMark),
      selection: keepExisting(sel ?? selection, r.project),
      ui: { ...get().ui, status: offset < 0 ? `Went back to before: ${label}` : `Went forward to: ${label}` },
    });
    return true;
  },

  jumpTo(target) {
    finishNow();
    const { past, future } = get();
    const ids = (l: HistoryEntry[]): string[] => l.map((e) => e.id ?? '');
    const o = offsetOf(ids(past), ids(future), target);
    return o === null ? false : get().jumpBy(o);
  },

  updateProject(recipe, opts) {
    if (!opts?.asOf) finishNow();
    const prev = get().project;
    // (healAfterProduce: one property read on a card without groups; it keeps the layers and groups in step otherwise)
    // (followGlitter: glitter poured on glue moves with that glue; returns the same object when nothing follows)
    const now = performance.now();
    // (merges into the newest step when it was made by this run of edits: project/history/coalesce.ts)
    const coalesce = editRuns.joins(opts?.coalesce, now, get().past.at(-1)?.id);
    // (withPeels: a glued piece that is moved or removed leaves peel marks, in this same step; Loose pieces leave none)
    const edited = followGlitter(prev, followSpots(prev, healAfterProduce(prev, produce(prev, (d) => {
      recipe(d);
      d.updatedAt = Date.now();
    }))));
    if (edited === prev) return;
    const tugsBefore = tugs();
    // (withDesk: cuts and deletes leave their scraps on the desk in this same step; off until the app starts it)
    const cut = withDesk(prev, withPeels(prev, edited, !!coalesce));
    // (withHandleHoles: a pipe cleaner handle gets its holes in this same step; in the middle of a drag they wait for its end)
    const next = editRuns.dragging ? cut : withHandleHoles(prev, cut);
    // (a move refused in For keeps changed nothing but updatedAt: no undo step, nothing to save)
    if (tugs() !== tugsBefore && sameIgnoringUpdatedAt(prev, next)) return;
    if (opts?.noHistory) {
      set({ project: next, dirty: true });
      return;
    }
    if (coalesce) {
      editRuns.wrote(opts?.coalesce, now, get().past.at(-1)?.id);
      set({ project: next, dirty: true, future: [] });
    } else {
      const id = newId('h_');
      editRuns.wrote(opts?.coalesce, now, id);
      const before = get().past, past = [...before, { project: prev, label: opts?.label ?? 'Edit', selection: opts?.asOf?.selection ?? get().selection, id, at: Date.now() }];
      if (past.length > MAX_HISTORY) past.shift();
      // (a drag that began meanwhile began after this edit: taking the drag back must not stop at it)
      if (opts?.asOf && lastMark?.past === before) (lastMark.past = past), (lastMark.future = []);
      set({ project: next, dirty: true, past, future: [] });
    }
  },

  updateLayer(id, recipe, opts) {
    get().updateProject((d) => {
      const l = d.layers.find((x) => x.id === id);
      if (l) recipe(l);
    }, opts);
  },

  addLayer(layer, opts) {
    if (get().ui.behindView && canBeBehind(layer)) layer = { ...layer, behind: true };
    get().updateProject(
      (d) => {
        const idx = opts?.index ?? d.layers.length;
        d.layers.splice(idx, 0, layer as Draft<Layer>);
      },
      { label: `Add ${layer.name}` },
    );
    if (opts?.select !== false) set({ selection: [layer.id] });
  },

  removeLayers(ids) {
    get().updateProject((d) => {
      dropLayers(d as Project, ids);
    }, { label: 'Delete' });
    set({ selection: get().selection.filter((s) => !ids.includes(s)) });
  },

  moveLayer(id, toIndex) {
    get().updateProject((d) => {
      const from = d.layers.findIndex((l) => l.id === id);
      if (from < 0) return;
      const [l] = d.layers.splice(from, 1);
      d.layers.splice(Math.max(0, Math.min(d.layers.length, toIndex)), 0, l);
    }, { label: 'Reorder' });
  },

  select(ids) {
    set({ selection: ids });
  },

  setUi(patch) {
    if (patch.theme) {
      try {
        localStorage.setItem('ui-theme', patch.theme);
      } catch {
        /* ignore */
      }
    }
    if (patch.renderOn !== undefined) {
      try {
        localStorage.setItem(RENDER_VIEW_KEY, patch.renderOn ? '1' : '0');
      } catch {
        /* ignore */
      }
    }
    set({ ui: { ...get().ui, ...patch } });
  },

  openDialog(d, args) {
    set({ ui: { ...get().ui, dialog: d, dialogArgs: args ?? {} } });
  },
  closeDialog() {
    set({ ui: { ...get().ui, dialog: null, dialogArgs: {} } });
  },

  undo() {
    finishNow();
    const { past, future, project, ui, selection } = get();
    const e = past[past.length - 1];
    if (!e) return;
    editRuns.endRun();
    // (a card with pages: Redo must come back showing the page of the change, wherever the page was turned to since)
    const redoList = [{ project: switchPage(project, openPage(e.project)), label: e.label, selection, id: e.id, at: e.at }, ...future];
    set({
      project: e.project,
      past: past.slice(0, -1),
      future: redoList,
      dirty: !isCleanState(e.project, redoList, savedMark),
      selection: keepExisting(e.selection ?? selection, e.project),
      ui: { ...ui, status: `Undid: ${e.label}` },
    });
  },
  redo() {
    finishNow();
    const { past, future, project, ui, selection } = get();
    const e = future[0];
    if (!e) return;
    editRuns.endRun();
    set({
      project: e.project,
      future: future.slice(1),
      past: [...past, { project, label: e.label, selection, id: e.id, at: e.at }],
      dirty: !isCleanState(e.project, future.slice(1), savedMark),
      selection: keepExisting(e.selection ?? selection, e.project),
      ui: { ...ui, status: `Redid: ${e.label}` },
    });
  },

  markSaved(name, saved) {
    const { project, future, savedName } = get();
    savedMark = saved ?? markOf(project, future);
    const clean = isCleanState(project, future, savedMark);
    // the next drag is its own step: otherwise it would merge into the step before the save, and Undo would skip the saved
    // card. A drag still held keeps its one step (a save in the middle of a drag): the card is then changed again at release
    if (clean && !editRuns.dragging) editRuns.endRun();
    marking = true;
    try {
      set({ savedName: name ?? savedName, dirty: !clean });
    } finally {
      marking = false;
    }
  },
}));

// Keeps `savedMark` in step with `dirty` when it is set directly: a card declared clean is the saved card; a card that
// turns "changed" with the same pieces and redo list (a restore from autosave) matches nothing on disk.
savedMark = { project: useStore.getState().project, redo: null };
useStore.subscribe((s, prev) => {
  if (marking) return;
  if (!s.dirty) {
    if (!isCleanState(s.project, s.future, savedMark)) savedMark = markOf(s.project, s.future);
  } else if (!prev.dirty && s.project === prev.project && s.future === prev.future) savedMark = null;
});

export const selectedLayers = (s: AppState): Layer[] => s.project.layers.filter((l) => s.selection.includes(l.id));
