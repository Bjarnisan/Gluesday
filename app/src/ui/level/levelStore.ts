/**
 * The Simple / All settings choice as a tiny store of its own (docs/SIMPLE_INTERFACE.md section 2).
 *
 *  - NOT in `UiState`, not in the project, not in autosave, not in undo, never sets `dirty`: it is a user preference like
 *    the theme. This file imports neither `state/store` nor `model/skill` (a source scan in levelStore.test.ts holds it).
 *  - Only `setLevel` writes storage (one key, gluesday.ui.level), and only when the level really changes. Peeks (a
 *    section's "more settings" chip opened) are session-only, are never persisted and are cleared whenever the level
 *    changes, so Simple stays a deterministic set (tests, screenshots).
 *  - The first value is read once at module load (`resolveInitialLevel`), guarded for a missing or blocked localStorage.
 *  - Announcing ("Simple: showing the main settings.") goes through an announcer the app registers at start-up
 *    (`setLevelAnnouncer`), so this file needs no knowledge of the status line.
 */
import { create } from 'zustand';
import { resolveInitialLevel, writeStoredLevel, type LevelStorage } from './levelPrefs';
import type { InterfaceLevel } from './levels';

const EMPTY: ReadonlySet<string> = new Set<string>();

export interface LevelState {
  level: InterfaceLevel;
  /** Scope ids whose "more settings" chip is open. Session-only; cleared when the level changes. */
  peeked: ReadonlySet<string>;
  /** Changes the level. `announce` also writes the status line (the switch announces itself; M and the menu say it here). */
  setLevel(level: InterfaceLevel, opts?: { announce?: boolean }): void;
  toggleLevel(opts?: { announce?: boolean }): void;
  /** Opens or closes one scope's chip. Does not persist anything. */
  peek(scopeId: string, on: boolean): void;
}

/** What the status line says after a change (plain words). */
export function levelAnnouncement(level: InterfaceLevel): string {
  return level === 'all' ? 'All settings: showing every setting.' : 'Simple: showing the main settings.';
}

export interface LevelStoreOptions {
  /** The first level. Default: from the address and the stored value. */
  initial?: InterfaceLevel;
  /** undefined = the browser's localStorage, null = no storage. */
  storage?: LevelStorage | null;
  /** Called with the status text after an announced change. */
  announce?: (text: string) => void;
}

/** One store. The app has exactly one (`useLevel`); tests make their own with a fake storage. */
export function createLevelStore(o: LevelStoreOptions = {}) {
  const initial = o.initial ?? resolveInitialLevel(undefined, o.storage);
  return create<LevelState>()((set, get) => ({
    level: initial,
    peeked: EMPTY,
    setLevel(level, opts) {
      if (get().level === level) return;
      set({ level, peeked: EMPTY });
      writeStoredLevel(level, o.storage);
      if (opts?.announce) o.announce?.(levelAnnouncement(level));
    },
    toggleLevel(opts) {
      get().setLevel(get().level === 'all' ? 'simple' : 'all', opts);
    },
    peek(scopeId, on) {
      const cur = get().peeked;
      if (cur.has(scopeId) === on) return;
      const next = new Set(cur);
      if (on) next.add(scopeId);
      else next.delete(scopeId);
      set({ peeked: next });
    },
  }));
}

let announcer: ((text: string) => void) | null = null;
/** The app registers how a message reaches the status line (once, at start-up). null removes it. */
export function setLevelAnnouncer(fn: ((text: string) => void) | null): void {
  announcer = fn;
}

/** The app's one level store. */
export const useLevel = createLevelStore({ announce: (t) => announcer?.(t) });
