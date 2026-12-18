/**
 * Global app state (zustand). The project document is immutable: every edit goes through
 * `updateProject(recipe, opts)` (immer), which also records undo history.
 *
 * Feature modules should NOT edit this file to add actions. Write helper functions in your
 * own module that call `useStore.getState().updateProject(...)` / `setUi(...)` instead.
 */
import { create } from 'zustand';
import { produce, type Draft } from 'immer';
import type { ID, Layer, Project } from '../model/types';
import { createProject } from '../model/factory';

export type ToolId =
  | 'select' // move / rotate / scale pieces
  | 'pan'
  | 'text' // click to place lettering
  | 'shape' // drag to cut a paper shape
  | 'lasso' // freehand cut a polygon from coloured paper
  | 'tape' // drag to place tape
  | 'glue'; // paint glue smears

export type DialogId =
  | null
  | 'new-project'
  | 'cutting-mat' // AI selection + cut workspace for an image
  | 'generate' // local AI asset generation
  | 'export'
  | 'open-project'
  | 'about'
  | 'references';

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
}

export interface HistoryEntry {
  project: Project;
  label: string;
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

  setProject(p: Project, opts?: { savedName?: string | null; resetHistory?: boolean }): void;
  /**
   * Edit the project. `label` names the undo step. Pass `coalesce` (a key) to merge rapid
   * consecutive edits (slider drags, moves) into a single undo step.
   */
  updateProject(recipe: (draft: Draft<Project>) => void, opts?: { label?: string; coalesce?: string; noHistory?: boolean }): void;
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
  markSaved(name: string): void;
}

const MAX_HISTORY = 150;
let lastCoalesce: { key: string; t: number } | null = null;

/**
 * Ends the current coalescing run: the next coalescing edit starts a new undo step even within 1.2 s (UI-L5: a
 * slider drag ends on pointerup, so two quick drags are two undo steps; key repeats still merge by time).
 */
export function endCoalesce(): void {
  lastCoalesce = null;
}

/** Selection without ids that no longer exist (after undo/redo); same array if nothing changed. */
function keepExisting(sel: ID[], p: Project): ID[] {
  if (!sel.length) return sel;
  const ids = new Set(p.layers.map((l) => l.id));
  const next = sel.filter((id) => ids.has(id));
  return next.length === sel.length ? sel : next;
}

const initialTheme = (typeof localStorage !== 'undefined' && localStorage.getItem('ui-theme')) || 'kraft';

/**
 * The Render view at start: `?render=0` starts with it off, `?render=1` (or no parameter) on (tests, screenshots).
 * Read once when the store is created; never read from or written to storage.
 */
export function initialRenderOn(search: string | null = typeof location !== 'undefined' ? location.search : null): boolean {
  if (!search) return true;
  return new URLSearchParams(search).get('render') !== '0';
}

export const useStore = create<AppState>((set, get) => ({
  project: createProject(),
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
    tapeKind: 'clear',
    glueBrushMm: 12,
    status: 'Ready',
    busy: null,
    showCutLines: false,
    renderOn: initialRenderOn(),
  },
  past: [],
  future: [],

  setProject(p, opts) {
    set({
      project: p,
      savedName: opts?.savedName ?? null,
      dirty: false,
      selection: [],
      past: opts?.resetHistory === false ? get().past : [],
      future: [],
    });
  },

  updateProject(recipe, opts) {
    const prev = get().project;
    const next = produce(prev, (d) => {
      recipe(d);
      d.updatedAt = Date.now();
    });
    if (next === prev) return;
    if (opts?.noHistory) {
      set({ project: next, dirty: true });
      return;
    }
    const now = performance.now();
    const coalesce = opts?.coalesce && lastCoalesce && lastCoalesce.key === opts.coalesce && now - lastCoalesce.t < 1200;
    lastCoalesce = opts?.coalesce ? { key: opts.coalesce, t: now } : null;
    if (coalesce) {
      set({ project: next, dirty: true, future: [] });
    } else {
      const past = [...get().past, { project: prev, label: opts?.label ?? 'Edit' }];
      if (past.length > MAX_HISTORY) past.shift();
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
      d.layers = d.layers.filter((l) => !ids.includes(l.id));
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
    set({ ui: { ...get().ui, ...patch } });
  },

  openDialog(d, args) {
    set({ ui: { ...get().ui, dialog: d, dialogArgs: args ?? {} } });
  },
  closeDialog() {
    set({ ui: { ...get().ui, dialog: null, dialogArgs: {} } });
  },

  undo() {
    const { past, future, project, ui } = get();
    const e = past[past.length - 1];
    if (!e) return;
    lastCoalesce = null;
    set({
      project: e.project,
      past: past.slice(0, -1),
      future: [{ project, label: e.label }, ...future],
      dirty: true,
      selection: keepExisting(get().selection, e.project),
      ui: { ...ui, status: `Undid: ${e.label}` },
    });
  },
  redo() {
    const { past, future, project, ui } = get();
    const e = future[0];
    if (!e) return;
    lastCoalesce = null;
    set({
      project: e.project,
      future: future.slice(1),
      past: [...past, { project, label: e.label }],
      dirty: true,
      selection: keepExisting(get().selection, e.project),
      ui: { ...ui, status: `Redid: ${e.label}` },
    });
  },

  markSaved(name) {
    set({ savedName: name, dirty: false });
  },
}));

export const selectedLayers = (s: AppState): Layer[] => s.project.layers.filter((l) => s.selection.includes(l.id));
