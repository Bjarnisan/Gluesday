/**
 * Autosave of the open project (document + asset blobs) to IndexedDB, and crash/reload recovery.
 *
 * Records (store 'records'):
 *   'autosave'  — the current session's project; clean=true when it matches the last explicit save
 *   'recovery'  — an unsaved autosave found at startup, waiting for the user's restore/discard choice
 * Blobs (store 'blobs'): { meta, blob } by asset id, shared by both records; unreferenced ones are GC'd.
 */
import type { AssetMeta, ID, Project } from '../model/types';
import { useStore } from '../state/store';
import { clearAssets, getAssetBlob, getAssetMeta, registerAsset } from '../assets/assetStore';
import { getBlobKeys, getBlobRecord, getRecord, idbAvailable, writeBatch } from './idb';
import { referencedAssetIds } from './zip';
import { confirmBox, showRestoreNote, toast } from '../ui/project/overlays';

export const AUTOSAVE_INTERVAL_MS = 20_000;

export interface AutosaveRecord {
  v: 1;
  project: Project;
  savedName: string | null;
  savedAt: number;
  /** true = identical to the last explicit save (nothing to recover). */
  clean: boolean;
  assetIds: ID[];
}

interface BlobRecord {
  meta: AssetMeta;
  blob: Blob;
}

let timer: ReturnType<typeof setInterval> | null = null;
let lastProject: Project | null = null;
let lastClean = true;
let writing: Promise<boolean> | null = null;
let restoring = false;
/** Blob keys currently in the DB (loaded lazily). */
let dbKeys: Set<string> | null = null;
/** Asset ids the pending 'recovery' record needs (never GC'd while it exists). */
let recoveryIds = new Set<string>();
let started = false;

function assetIdsToKeep(p: Project): ID[] {
  const ids = new Set<ID>(Object.keys(p.assets));
  for (const id of referencedAssetIds(p)) if (getAssetBlob(id)) ids.add(id);
  return [...ids].filter((id) => !!getAssetBlob(id));
}

/** Whether the current project has changes that are not yet in IndexedDB. */
export function hasUnautosavedChanges(): boolean {
  const st = useStore.getState();
  return st.dirty && st.project !== lastProject;
}

/**
 * Writes the autosave now if anything changed. Returns true if it wrote.
 * Clean projects only update the small record (so nothing is offered for recovery).
 */
export function autosaveNow(force = false): Promise<boolean> {
  if (!idbAvailable() || restoring) return Promise.resolve(false);
  // a forced write must capture the current state: wait for a running write, then write again
  if (writing) return force ? writing.then(() => autosaveNow(true)) : writing;
  writing = (async () => {
    try {
      const st = useStore.getState();
      const project = st.project;
      const clean = !st.dirty;
      if (!force && project === lastProject && clean === lastClean) return false;
      if (!dbKeys) dbKeys = new Set(await getBlobKeys());
      const ids = assetIdsToKeep(project);
      const putBlobs: Record<string, BlobRecord> = {};
      if (!clean) {
        for (const id of ids) {
          if (dbKeys.has(id)) continue;
          const blob = getAssetBlob(id);
          const meta = project.assets[id] ?? getAssetMeta(id);
          if (blob && meta) putBlobs[id] = { meta, blob };
        }
      }
      const keep = new Set([...ids, ...recoveryIds]);
      const deleteBlobs = [...dbKeys].filter((k) => !keep.has(k));
      const rec: AutosaveRecord = { v: 1, project, savedName: st.savedName, savedAt: Date.now(), clean, assetIds: ids };
      await writeBatch({ records: { autosave: rec }, putBlobs, deleteBlobs });
      for (const k of Object.keys(putBlobs)) dbKeys.add(k);
      for (const k of deleteBlobs) dbKeys.delete(k);
      lastProject = project;
      lastClean = clean;
      return true;
    } catch (e) {
      console.warn('autosave failed', e);
      return false;
    } finally {
      writing = null;
    }
  })();
  return writing;
}

/** Marks the autosave as matching an explicit save of `project`. */
export async function markAutosaveClean(project: Project): Promise<void> {
  if (!idbAvailable()) return;
  try {
    const st = useStore.getState();
    if (st.project !== project || st.dirty) return; // edited meanwhile: next tick autosaves normally
    await autosaveNow(true);
  } catch {
    /* ignore */
  }
}

/** Starts periodic autosave (every 20 s when there are changes, and when the tab is hidden). Idempotent. */
export function startAutosave(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  // Until the startup recovery check has run, don't overwrite the previous session's autosave.
  void prepareRecovery().finally(() => {
    timer = setInterval(() => void autosaveNow(), AUTOSAVE_INTERVAL_MS);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && recoveryChecked) void autosaveNow();
  });
  window.addEventListener('pagehide', () => {
    if (recoveryChecked) void autosaveNow();
  });
}

export function stopAutosave(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

// ---------------------------------------------------------------------------
// Recovery
// ---------------------------------------------------------------------------

let recoveryChecked = false;
let preparePromise: Promise<AutosaveRecord | null> | null = null;
let restorePromise: Promise<boolean> | null = null;

function hasContent(p: Project | undefined | null): boolean {
  return !!p && (p.layers.length > 0 || p.referenceAssetIds.length > 0 || Object.keys(p.assets).length > 0);
}

/**
 * At startup: an unclean 'autosave' from the previous session becomes the 'recovery' record
 * (so the new session can autosave without destroying it). Returns the record to offer, if any.
 */
function prepareRecovery(): Promise<AutosaveRecord | null> {
  if (!preparePromise) {
    preparePromise = (async () => {
      if (!idbAvailable()) return null;
      try {
        const auto = await getRecord<AutosaveRecord>('autosave');
        let rec = await getRecord<AutosaveRecord>('recovery');
        if (auto && !auto.clean && hasContent(auto.project)) {
          rec = auto;
          await writeBatch({ records: { recovery: auto }, deleteRecords: ['autosave'] });
        }
        if (rec && !hasContent(rec.project)) rec = undefined;
        recoveryIds = new Set(rec?.assetIds ?? []);
        return rec ?? null;
      } catch (e) {
        console.warn('autosave recovery check failed', e);
        return null;
      } finally {
        recoveryChecked = true;
      }
    })();
  }
  return preparePromise;
}

/** Reads the pending recovery record without prompting (for tests / custom UI). */
export function getRecoveryInfo(): Promise<{ name: string; savedAt: number; layers: number } | null> {
  return prepareRecovery().then((r) => (r ? { name: r.project.name, savedAt: r.savedAt, layers: r.project.layers.length } : null));
}

/** Loads the recovery record into the editor (no prompt). */
export async function restoreRecoveryNow(): Promise<boolean> {
  const rec = await prepareRecovery();
  if (!rec) return false;
  restoring = true;
  try {
    const missing: string[] = [];
    const blobs: [AssetMeta, Blob][] = [];
    for (const id of rec.assetIds) {
      const b = await getBlobRecord<BlobRecord>(id);
      if (b?.blob) blobs.push([rec.project.assets[id] ?? b.meta, b.blob]);
      else missing.push(rec.project.assets[id]?.name ?? id);
    }
    clearAssets();
    for (const [m, b] of blobs) registerAsset(m, b);
    useStore.getState().setProject(rec.project, { savedName: rec.savedName });
    useStore.setState({ dirty: true });
    await writeBatch({ records: { autosave: { ...rec, savedAt: Date.now() } }, deleteRecords: ['recovery'] });
    recoveryIds = new Set();
    lastProject = rec.project;
    lastClean = false;
    useStore.getState().setUi({ status: `Restored “${rec.project.name}” from autosave${missing.length ? ` (${missing.length} picture(s) missing)` : ''}` });
    if (missing.length) toast(`Restored, but ${missing.length} picture(s) were missing from the autosave.`, 'warn');
    return true;
  } finally {
    restoring = false;
  }
}

/** Throws the pending recovery away. */
export async function discardRecovery(): Promise<void> {
  if (!idbAvailable()) return;
  recoveryIds = new Set();
  preparePromise = Promise.resolve(null);
  try {
    await writeBatch({ deleteRecords: ['recovery'] });
  } catch {
    /* ignore */
  }
  // GC the blobs on the next autosave
  lastProject = null;
  void autosaveNow(true);
}

/**
 * If an autosave newer than the last explicit save exists, shows a small note offering to
 * restore it. Resolves true if the user restored. Safe to call more than once.
 */
export function restoreAutosaveIfAny(): Promise<boolean> {
  if (!restorePromise) {
    restorePromise = (async () => {
      const rec = await prepareRecovery();
      if (!rec) return false;
      const choice = await showRestoreNote({ name: rec.project.name, savedAt: rec.savedAt, layers: rec.project.layers.length });
      if (choice === 'restore') {
        const st = useStore.getState();
        if (st.dirty && st.project.layers.length > 0) {
          // the user started something meanwhile
          const ok = await confirmBox({
            title: 'Replace current card?',
            message: `You have started “${st.project.name}” meanwhile. Restoring replaces it with the autosaved card.`,
            confirmLabel: 'Restore anyway',
            danger: true,
          });
          if (!ok) {
            restorePromise = null;
            return false;
          }
        }
        return restoreRecoveryNow();
      }
      if (choice === 'discard') await discardRecovery();
      return false;
    })();
  }
  return restorePromise;
}
