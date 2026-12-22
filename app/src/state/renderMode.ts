/**
 * Which renderer the user picked (engine/renderModes.ts) and the tilted view of the 3D ones. The choice is remembered per
 * browser (localStorage), never in the card file and never an undo step: it is how the card is looked at, not what the card is.
 * `?renderer=<id>` wins for that page load and is not remembered. ui/viewport/renderModeSync.ts hands both to the Engine.
 */
import { create } from 'zustand';
import { DEFAULT_RENDER_MODE, isRenderModeId, type OrbitView, type RenderModeId, type RenderModeStatus } from '../engine/renderModes';

export const RENDER_MODE_KEY = 'gluesday:renderer';
/** The first look when the card is tilted. */
export const ORBIT_START: Readonly<OrbitView> = { yawDeg: -24, tiltDeg: 48, zoom: 1 };
export const ORBIT_MAX_TILT = 80;

const urlSearch = (): string | null => (typeof location === 'undefined' ? null : location.search);

function rendererFromUrl(search: string | null): RenderModeId | null {
  if (!search) return null;
  const v = new URLSearchParams(search).get('renderer');
  return isRenderModeId(v) ? v : null;
}

/** The mode to start in: the address, else the remembered choice, else standard. */
export function initialRenderMode(search: string | null = urlSearch()): RenderModeId {
  const u = rendererFromUrl(search);
  if (u) return u;
  try {
    const v = localStorage.getItem(RENDER_MODE_KEY);
    if (isRenderModeId(v)) return v;
  } catch {
    /* storage blocked: the default */
  }
  return DEFAULT_RENDER_MODE;
}

function remember(id: RenderModeId): void {
  try {
    if (id === DEFAULT_RENDER_MODE) localStorage.removeItem(RENDER_MODE_KEY);
    else localStorage.setItem(RENDER_MODE_KEY, id);
  } catch {
    /* storage blocked: the choice lasts until the page closes */
  }
}

export function clampOrbit(o: OrbitView): OrbitView {
  const yaw = ((((o.yawDeg + 180) % 360) + 360) % 360) - 180;
  const tiltDeg = Math.min(ORBIT_MAX_TILT, Math.max(0, o.tiltDeg));
  // (on the way from or to straight down: as near as that view is)
  if (o.pan) return { yawDeg: yaw, tiltDeg, zoom: o.zoom, pan: o.pan, gliding: o.gliding };
  return { yawDeg: yaw, tiltDeg, zoom: Math.min(12, Math.max(0.4, o.zoom)) };
}

/** `?orbit=yaw,tilt,zoom` (zoom may be left out): start tilted (screenshots, links). */
function orbitFromUrl(search: string | null = urlSearch()): OrbitView | null {
  const v = search ? new URLSearchParams(search).get('orbit') : null;
  if (!v) return null;
  const n = v.split(',').map(Number);
  if (!Number.isFinite(n[0]) || !Number.isFinite(n[1])) return null;
  return clampOrbit({ yawDeg: n[0], tiltDeg: n[1], zoom: Number.isFinite(n[2]) ? n[2] : 1 });
}

export interface RenderModeState {
  /** What the user chose (the menu's mark). Falls back to what really draws when a mode cannot run here. */
  wanted: RenderModeId;
  /** What the Engine reports. */
  status: RenderModeStatus;
  /** Why a mode could not run, per mode (shown under its menu item). */
  problems: Partial<Record<RenderModeId, string>>;
  /** The tilted view; null = straight down (the view in which the card is edited). */
  orbit: OrbitView | null;
  /** The tilted view was asked for and its first picture is not there yet: on screen is still the card straight down. */
  waiting: boolean;
  setWaiting(on: boolean): void;
  /** The things on the desk are still being got ready for the tilted view. */
  deskComing: boolean;
  setDeskComing(on: boolean): void;
  choose(id: RenderModeId): void;
  setOrbit(o: OrbitView | null): void;
  /** From the Engine. */
  report(s: RenderModeStatus): void;
}

/** The tilted picture is on screen: what is drawn over the straight-down view has to go. */
export const seesTilted = (s: Pick<RenderModeState, 'orbit' | 'status' | 'waiting'>): boolean => !!s.orbit && s.status.canOrbit && !s.waiting;

export const useRenderMode = create<RenderModeState>((set, get) => ({
  wanted: initialRenderMode(),
  status: { mode: DEFAULT_RENDER_MODE, pending: null, error: null, progress: null, canOrbit: false },
  problems: {},
  orbit: orbitFromUrl(),
  waiting: false,
  setWaiting(on) {
    if (get().waiting !== on) set({ waiting: on });
  },
  deskComing: false,
  setDeskComing(on) {
    if (get().deskComing !== on) set({ deskComing: on });
  },
  choose(id) {
    remember(id);
    const problems = { ...get().problems };
    delete problems[id];
    set({ wanted: id, problems });
  },
  setOrbit(o) {
    set({ orbit: o ? clampOrbit(o) : null });
  },
  report(s) {
    const { wanted, problems, orbit } = get();
    if (s.error && !s.pending && wanted !== s.mode) {
      // the chosen mode cannot run: the menu shows what really draws, and why (a remembered choice is forgotten)
      remember(s.mode);
      set({ status: s, wanted: s.mode, problems: { ...problems, [wanted]: s.error }, orbit: s.canOrbit ? orbit : null });
      return;
    }
    // (the tilt survives a switch between two 3D modes)
    set({ status: s, orbit: s.pending || s.canOrbit || wanted !== s.mode ? orbit : null });
  },
}));
