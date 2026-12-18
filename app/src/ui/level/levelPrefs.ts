/**
 * The stored form of the Simple / All settings choice, and how the first value of a session is chosen
 * (docs/SIMPLE_INTERFACE.md section 2, amendments A6 and A12).
 *
 *  - One key, `gluesday.ui.level`, with a versioned value `{"v":1,"level":"simple"|"all"}`. The choice is a user
 *    preference like the theme: it is never in a card file, an autosave or an undo step.
 *  - `normalizeLevelPrefs` is the ONE entry point for stored values and the migration seam: garbage, a wrong version
 *    or a missing field all become Simple. A later version adds a branch here (no readers of old shapes now: there are
 *    no users yet).
 *  - `resolveInitialLevel(search, storage?)` is pure and injectable. Order: `?level=simple|all` in the address (this
 *    session only, a documented dev parameter, NEVER written), then the stored value, then Simple. Product code never
 *    looks at `?ids=fixed` (amendment A6): the audit kit passes `?level=` or an init script explicitly.
 *  - Storage may be missing (vitest) or throw (blocked cookies): reads fall back to Simple, a failed write is swallowed
 *    and the level still works for the session.
 *
 * Imports nothing from the app (no state/store, no model/skill).
 */
import { isInterfaceLevel, type InterfaceLevel } from './levels';

/** localStorage key. Separate from `ui-theme` and from the planned `gluesday.ui.look`. */
export const LEVEL_STORAGE_KEY = 'gluesday.ui.level';
export const LEVEL_PREFS_VERSION = 1;
/** The default for a first run, a missing value and any garbage. */
export const DEFAULT_LEVEL: InterfaceLevel = 'simple';

export interface LevelPrefs {
  v: typeof LEVEL_PREFS_VERSION;
  level: InterfaceLevel;
}

/** The part of Storage this module needs (so tests inject a fake and a blocked one). */
export interface LevelStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Any stored value (the raw JSON text, or an already parsed object) -> the preference. Never throws. This is the
 * migration seam: when the shape changes, a new `v` branch goes here and the rest of the app sees only `LevelPrefs`.
 */
export function normalizeLevelPrefs(raw: unknown): LevelPrefs {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return { v: LEVEL_PREFS_VERSION, level: DEFAULT_LEVEL };
    }
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const o = value as { v?: unknown; level?: unknown };
    if (o.v === 1 && isInterfaceLevel(o.level)) return { v: LEVEL_PREFS_VERSION, level: o.level };
  }
  return { v: LEVEL_PREFS_VERSION, level: DEFAULT_LEVEL };
}

/** The stored text of a choice. */
export function serializeLevelPrefs(level: InterfaceLevel): string {
  return JSON.stringify({ v: LEVEL_PREFS_VERSION, level } satisfies LevelPrefs);
}

/** `?level=simple|all` of an address (case-insensitive, trimmed); null when absent or anything else. */
export function levelFromSearch(search: string): InterfaceLevel | null {
  let v: string | null = null;
  try {
    v = new URLSearchParams(search).get('level');
  } catch {
    return null;
  }
  const t = v?.trim().toLowerCase();
  return isInterfaceLevel(t) ? t : null;
}

/** The browser's localStorage, or null when there is none (vitest, a worker) or touching it throws (blocked storage). */
export function defaultLevelStorage(): LevelStorage | null {
  try {
    const s = (globalThis as { localStorage?: LevelStorage }).localStorage;
    return s && typeof s.getItem === 'function' ? s : null;
  } catch {
    return null;
  }
}

/** The stored choice, Simple when nothing usable is stored or storage cannot be read. */
export function readStoredLevel(storage?: LevelStorage | null): InterfaceLevel {
  const s = storage === undefined ? defaultLevelStorage() : storage;
  if (!s) return DEFAULT_LEVEL;
  try {
    return normalizeLevelPrefs(s.getItem(LEVEL_STORAGE_KEY)).level;
  } catch {
    return DEFAULT_LEVEL;
  }
}

/** Stores a choice. Returns false (and swallows the error) when storage is missing or refuses the write. */
export function writeStoredLevel(level: InterfaceLevel, storage?: LevelStorage | null): boolean {
  const s = storage === undefined ? defaultLevelStorage() : storage;
  if (!s) return false;
  try {
    s.setItem(LEVEL_STORAGE_KEY, serializeLevelPrefs(level));
    return true;
  } catch {
    return false;
  }
}

/**
 * The level a session starts with. `search`: the address's query string (default: this page's). `storage`: undefined =
 * the browser's, null = none. Reads only; the address parameter is never written back.
 */
export function resolveInitialLevel(search?: string, storage?: LevelStorage | null): InterfaceLevel {
  const q = search ?? (typeof location !== 'undefined' ? location.search : '');
  return levelFromSearch(q) ?? readStoredLevel(storage);
}
