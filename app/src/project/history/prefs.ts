/**
 * The two history preferences (changed in the History panel footer; read when saving):
 *   - "Saved cards keep": Off / 20 / 50 / 150 (default) steps, undo and redo limited separately
 *     (localStorage 'gluesday.historyInFile' = '0' | '20' | '50' | '150').
 *   - "Also keep photos you removed, so removing them can be undone": off by default
 *     (localStorage 'gluesday.historyKeepsRemovedPhotos' = '1' turns it on).
 * Both affect only saved FILES; the autosave keeps the full in-memory history.
 *
 * localStorage access is guarded: no storage (or a storage that throws) means the defaults. A
 * value set while storage refuses writes is kept in memory for this session, so the panel does
 * not snap back. subscribeHistoryPrefs / getHistoryPrefs fit React's useSyncExternalStore.
 */
import {
  DEFAULT_FILE_HISTORY_KEEP_REMOVED,
  DEFAULT_FILE_HISTORY_STEPS,
  FILE_HISTORY_KEEP_REMOVED_PREF_KEY,
  FILE_HISTORY_PREF_KEY,
  FILE_HISTORY_STEP_CHOICES,
} from './format';

/** Preference value: 0 (off), 20, 50 or 150 (default) steps. Missing or junk means the default. */
export function parseFileHistorySteps(raw: string | null | undefined): number {
  const n = Number(raw);
  return raw != null && raw !== '' && FILE_HISTORY_STEP_CHOICES.includes(n) ? n : DEFAULT_FILE_HISTORY_STEPS;
}

/** Opt-in "Also keep photos you removed": only the exact value '1' turns it on. */
export function parseKeepRemovedPictures(raw: string | null | undefined): boolean {
  return raw == null ? DEFAULT_FILE_HISTORY_KEEP_REMOVED : raw === '1';
}

export interface HistoryPrefs {
  /** Steps per side that saved cards keep (0 = no history in files). */
  steps: number;
  /** Also keep photos you removed (undo side of files only). */
  keepRemovedPictures: boolean;
}

type Listener = () => void;

/** Values set in this session that win over storage (storage refused the write, or is missing). */
const memory = new Map<string, string | null>();
const listeners = new Set<Listener>();
let snapshot: HistoryPrefs | null = null;
let storageListening = false;

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' && localStorage ? localStorage : null;
  } catch {
    return null;
  }
}

function readRaw(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null;
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string | null): void {
  memory.set(key, value);
  try {
    const s = storage();
    if (!s) return;
    if (value === null) s.removeItem(key);
    else s.setItem(key, value);
    if (s.getItem(key) === value) memory.delete(key); // stored: storage is the truth again (other tabs see it)
  } catch {
    /* keep the in-memory value for this session */
  }
}

function notify(): void {
  for (const l of [...listeners]) {
    try {
      l();
    } catch {
      /* a listener's problem is not the preference's */
    }
  }
}

function onStorage(e: StorageEvent): void {
  if (e.key !== null && e.key !== FILE_HISTORY_PREF_KEY && e.key !== FILE_HISTORY_KEEP_REMOVED_PREF_KEY) return;
  // another tab changed it: its value wins over anything kept in memory here
  if (e.key === null) memory.clear();
  else memory.delete(e.key);
  notify();
}

/** "Saved cards keep": 0 (Off), 20, 50 or 150 (default) steps per side. */
export function getFileHistorySteps(): number {
  return parseFileHistorySteps(readRaw(FILE_HISTORY_PREF_KEY));
}

/** Sets "Saved cards keep". Values other than 0 / 20 / 50 / 150 are ignored. */
export function setFileHistorySteps(n: number): void {
  if (!FILE_HISTORY_STEP_CHOICES.includes(n)) return;
  if (getFileHistorySteps() === n && readRaw(FILE_HISTORY_PREF_KEY) !== null) return;
  writeRaw(FILE_HISTORY_PREF_KEY, String(n));
  notify();
}

/** "Also keep photos you removed, so removing them can be undone" (default off). */
export function getKeepRemovedPictures(): boolean {
  return parseKeepRemovedPictures(readRaw(FILE_HISTORY_KEEP_REMOVED_PREF_KEY));
}

export function setKeepRemovedPictures(on: boolean): void {
  if (getKeepRemovedPictures() === on) return;
  writeRaw(FILE_HISTORY_KEEP_REMOVED_PREF_KEY, on ? '1' : null);
  notify();
}

/** Both preferences; the same object until one of them changes (useSyncExternalStore snapshot). */
export function getHistoryPrefs(): HistoryPrefs {
  const steps = getFileHistorySteps();
  const keepRemovedPictures = getKeepRemovedPictures();
  if (!snapshot || snapshot.steps !== steps || snapshot.keepRemovedPictures !== keepRemovedPictures) snapshot = { steps, keepRemovedPictures };
  return snapshot;
}

/** Calls `listener` after either preference changes (here, or in another tab). Returns the unsubscribe. */
export function subscribeHistoryPrefs(listener: Listener): () => void {
  listeners.add(listener);
  if (!storageListening && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    try {
      window.addEventListener('storage', onStorage);
      storageListening = true;
    } catch {
      /* no cross-tab updates */
    }
  }
  return () => {
    listeners.delete(listener);
  };
}
