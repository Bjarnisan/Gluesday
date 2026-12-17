/**
 * Dev-only test hooks: exposes the project/IO modules on window.__projectIO so Playwright tests
 * (tests/project/roundtrip.mjs) drive the SAME module instances the app uses (dynamic imports
 * from a test may resolve to different instances when Vite adds ?t= HMR timestamps).
 */
import * as io from './io';
import * as autosave from './autosave';
import * as idb from './idb';
import * as moodboard from './moodboard';
import * as assets from '../assets/assetStore';
import * as factory from '../model/factory';
import * as overlays from '../ui/project/overlays';
import * as styleFollow from './styleFollow';
import * as styles from '../model/styles';
import { useStore } from '../state/store';

export function installDevHooks(): void {
  if (!import.meta.env.DEV || typeof window === 'undefined') return;
  const hooks: Record<string, unknown> = { io, autosave, idb, moodboard, assets, factory, overlays, styleFollow, styles, store: { useStore } };
  (window as unknown as { __projectIO: unknown }).__projectIO = hooks;
  // the engine is loaded lazily (io.ts does the same): tests use it for layer bounds / renders
  void import('../engine/Engine').then((m) => (hooks.engine = m.engine)).catch(() => undefined);
}
