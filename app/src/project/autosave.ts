/**
 * Autosave of the open project (document + asset blobs) to IndexedDB, and crash/reload recovery.
 *
 * Records (store 'records'): ONE PAIR PER BROWSER WINDOW (session, diag/session.ts):
 *   'autosave:<session>'       that window's card; clean=true when it matches the last explicit save
 *   'autosave-prev:<session>'  its earlier copy: the previous record, rotated in at most every 5 minutes
 * A window only ever writes its own pair, so two windows never overwrite each other's work.
 *
 * Recovery. At startup the pairs of windows that are gone (closed or crashed: not this window, not
 * still open) are looked at, and nothing is moved:
 *   - a pair with unsaved work is RECOVERABLE. It stays where it is until the user restores it or
 *     throws it away ("later" / "Start fresh" keep it, and it is offered again at a later start);
 *     the crashed window's pair is offered first (diag/startup.ts), else the newest one;
 *   - a pair with nothing to recover (saved, or empty) is deleted;
 *   - at most 10 recoverable pairs are kept (the oldest beyond that are deleted, and logged).
 * The keys of older versions ('autosave', 'autosave-prev', 'recovery', 'recovery-prev') are read
 * the same way (always recoverable from, never written).
 *
 * Blobs (store 'blobs'): { meta, blob } by asset id, shared by all records. The garbage collection
 * keeps every asset id of this window's pair and of every recoverable pair (blobsToDelete; tested),
 * and runs only when every record in the store is accounted for: never while the startup check has
 * not worked, and never while another window is autosaving too (its records change under us).
 *
 * When it saves (crash-safe autosave brief, section C):
 *   - 2.5 s after the last change (project or dirty), at the latest 12 s into continuous editing,
 *     in an idle moment when the browser offers one (createSaveScheduler; tested). While a hand drags
 *     something it waits until the hand is still (project/hand.ts), but not beyond those 12 s
 *   - a 20 s safety interval, when the tab is hidden, and on pagehide (a synchronous write: an
 *     async one never finishes while the page unloads)
 *   - checkpoint(reason) right before risky work (export / generate / cutting mat, photo import,
 *     opening another card)
 * A write that blocks the main thread for > 150 ms raises the debounce (logged at debug).
 * Two failures in a row show ONE toast (again only after a success and new failures).
 * A card whose size in pixels could not be restored is not written over the last copy that can. One that is only too heavy
 * for a card file is written: this store has no such limit, and may then be the only copy. Either is said once per card.
 */
import type { AssetMeta, ID, Project } from '../model/types';
import { useStore, withStepIds } from '../state/store';
import { clearAssets, getAssetBlob, getAssetMeta, registerAsset } from '../assets/assetStore';
import { cleanStoredBlob } from '../assets/cleanImage';
import { getBlobRecord, getRecord, idbAvailable, openDb, writeBatch } from './idb';
import { normalizeProject, referencedAssetIds } from './zip';
import { handMoves, watchHand } from './hand';
import { cardComes, openingEnded, questionComes } from './onItsWay';
import { letGo, openingNow, tellEngine, workAhead } from './openAhead';
import { canvasTooLarge, tooHeavy } from './limits';
import { allLayers } from '../model/pages';
import type { AutosaveHistoryV1, RecoverySummary } from './history/format';
import { encodeRecordHistory, restoreRecordHistorySteps, summarizeRecordHistory } from './history/record';
import { confirmBox, showRestoreNote, toast } from '../ui/project/overlays';
import { runInSteps, URGENT } from '../util/stepRunner';
import { stir } from '../diag/awake';
import { formatTs, log } from '../diag/log';
import { aliveSessionIds, currentSessionId, previousCrash, updateSession } from '../diag/session';
import { cardComing } from '../diag/startMark';

/** Safety interval (the debounce does the regular saving). */
export const AUTOSAVE_INTERVAL_MS = 20_000;
/** Save this long after the last change… */
export const AUTOSAVE_DEBOUNCE_MS = 2_500;
/** …but at the latest this long after the first unsaved change (continuous editing). */
export const AUTOSAVE_MAX_WAIT_MS = 12_000;
/** The debounce never grows beyond this (slow writes on huge cards). */
export const AUTOSAVE_DEBOUNCE_MAX_MS = 10_000;
/** A write that blocks the main thread longer than this raises the debounce. */
export const SLOW_WRITE_MS = 150;
/** 'autosave' is rotated into 'autosave-prev' at most this often. */
export const ROTATE_MS = 5 * 60_000;
/** Failures in a row before the "Autosave isn't working" toast. */
export const FAILURES_BEFORE_TOAST = 2;
/** A write that hasn't finished after this long counts as failed (blocked / closed database). */
export const WRITE_TIMEOUT_MS = 30_000;
/** At most this many recoverable cards (of windows that are gone) are kept. */
export const MAX_RECOVERABLE = 10;
/** How often a save that a dragging hand holds up looks whether the hand is still. */
export const HELD_LOOK_MS = 100;
/** After a failed startup check, the next autosave tries it again at the earliest this much later. */
export const RECHECK_MS = 30_000;

/** Record keys of older versions (read for recovery, never written any more). */
export type AutosaveRecordKey = 'autosave' | 'autosave-prev' | 'recovery' | 'recovery-prev';
export const AUTOSAVE_RECORD_KEYS: readonly AutosaveRecordKey[] = ['autosave', 'autosave-prev', 'recovery', 'recovery-prev'];

export const SLOT_PREFIX = 'autosave:';
export const PREV_PREFIX = 'autosave-prev:';
/** Owners of the older versions' keys. */
export const LEGACY_AUTOSAVE = '(older version) autosave';
export const LEGACY_RECOVERY = '(older version) recovery';

export interface AutosaveRecord {
  v: 1;
  project: Project;
  savedName: string | null;
  savedAt: number;
  /** true = identical to the last explicit save (nothing to recover). */
  clean: boolean;
  assetIds: ID[];
  /** Session (window) that wrote it (diag/session; absent in older records). */
  session?: string;
  /** The undo / redo steps (DOC-057): absent on clean records, records of older versions and cards without steps. */
  history?: AutosaveHistoryV1;
}

interface BlobRecord {
  meta: AssetMeta;
  blob: Blob;
}

/** One window's records: its card and the earlier copy. */
export interface StoredPair {
  /** Session id of the window that wrote them (LEGACY_* for older versions' keys). */
  owner: string;
  mainKey: string;
  prevKey: string;
  main: AutosaveRecord | null;
  prev: AutosaveRecord | null;
}

// ---------------------------------------------------------------------------
// Pure helpers (tested in project/__tests__/autosave.test.ts)
// ---------------------------------------------------------------------------

/**
 * Blob keys to delete: every key in the database that none of the keep lists names. Pass the
 * asset ids of ALL records that exist (this window's card being written and its earlier copy, and
 * every recoverable pair): a blob any of them needs is never deleted.
 */
export function blobsToDelete(dbKeys: Iterable<string>, keep: Iterable<Iterable<string> | null | undefined>): string[] {
  const k = new Set<string>();
  for (const list of keep) if (list) for (const id of list) k.add(id);
  const out: string[] = [];
  for (const key of dbKeys) if (!k.has(key)) out.push(key);
  return out;
}

/** The record keys of a window's pair. */
export function pairKeys(owner: string): { main: string; prev: string } {
  if (owner === LEGACY_AUTOSAVE) return { main: 'autosave', prev: 'autosave-prev' };
  if (owner === LEGACY_RECOVERY) return { main: 'recovery', prev: 'recovery-prev' };
  return { main: SLOT_PREFIX + owner, prev: PREV_PREFIX + owner };
}

/** Which window's pair a record key belongs to (null: not an autosave record). */
export function slotOf(key: string): { owner: string; part: 'main' | 'prev' } | null {
  if (key.startsWith(SLOT_PREFIX)) return { owner: key.slice(SLOT_PREFIX.length), part: 'main' };
  if (key.startsWith(PREV_PREFIX)) return { owner: key.slice(PREV_PREFIX.length), part: 'prev' };
  if (key === 'autosave') return { owner: LEGACY_AUTOSAVE, part: 'main' };
  if (key === 'autosave-prev') return { owner: LEGACY_AUTOSAVE, part: 'prev' };
  if (key === 'recovery') return { owner: LEGACY_RECOVERY, part: 'main' };
  if (key === 'recovery-prev') return { owner: LEGACY_RECOVERY, part: 'prev' };
  return null;
}

function hasContent(p: Project | undefined | null): boolean {
  return !!p && (allLayers(p).length > 0 || p.referenceAssetIds.length > 0 || Object.keys(p.assets).length > 0);
}

function newestOf(p: StoredPair): number {
  return Math.max(p.main?.savedAt ?? 0, p.prev?.savedAt ?? 0);
}

export interface RecoveryPlan {
  /** Pairs with unsaved work of windows that are gone; the one to offer first at [0]. */
  recoverable: StoredPair[];
  /** Record keys to delete: pairs with nothing to recover, and recoverable ones beyond the cap. */
  deleteKeys: string[];
  /** Recoverable pairs deleted because there were more than `max` (oldest first). */
  dropped: StoredPair[];
}

/**
 * What the startup check does with the stored pairs (pure). Pairs of this window and of windows
 * that are still open are left alone. A pair is recoverable when its card has unsaved work, or
 * (only an earlier copy left) when its card is unsaved-but-empty or missing and the earlier copy
 * has content; a saved card's pair has nothing to recover. `prefer` (the crashed window) goes first,
 * then the newest.
 */
export function planRecovery(pairs: readonly StoredPair[], opts: { me: string; alive: Iterable<string>; prefer?: string | null; max?: number }): RecoveryPlan {
  const alive = new Set(opts.alive);
  const max = opts.max ?? MAX_RECOVERABLE;
  const recoverable: StoredPair[] = [];
  const deleteKeys: string[] = [];
  for (const p of pairs) {
    if (p.owner === opts.me || alive.has(p.owner)) continue;
    const mainOk = !!p.main && !p.main.clean && hasContent(p.main.project);
    const prevOk = !!p.prev && !p.prev.clean && hasContent(p.prev.project);
    if (mainOk) recoverable.push({ ...p, prev: prevOk ? p.prev : null });
    else if (prevOk && !(p.main && p.main.clean)) recoverable.push({ ...p, main: null });
    else deleteKeys.push(p.mainKey, p.prevKey);
  }
  recoverable.sort((a, b) => newestOf(b) - newestOf(a));
  if (opts.prefer) {
    const i = recoverable.findIndex((p) => p.owner === opts.prefer);
    if (i > 0) recoverable.unshift(...recoverable.splice(i, 1));
  }
  const dropped = recoverable.splice(max).reverse();
  for (const d of dropped) deleteKeys.push(d.mainKey, d.prevKey);
  return { recoverable, deleteKeys, dropped };
}

export interface SaveScheduler {
  /** A change happened: save `delayMs` after the last change, ≤ `maxWaitMs` after the first. */
  poke(): void;
  /** Runs a pending save now. */
  flush(): void;
  /** A pending save is due from now on: it runs as soon as nothing holds it up. */
  hurry(): void;
  cancel(): void;
  pending(): boolean;
  setTiming(delayMs: number, maxWaitMs: number): void;
  timing(): { delayMs: number; maxWaitMs: number };
}

/**
 * Debounce with a maximum wait. Uses the global setTimeout (vitest fake timers drive it in tests).
 * `held`: something the save should not come into the middle of (a hand that drags). A save that is due waits for its end, but the
 * maximum wait holds all the same, and `holdMs` after the first change nothing holds it up any more.
 */
export function createSaveScheduler(opts: { delayMs: number; maxWaitMs: number; run: () => void; now?: () => number; held?: () => boolean; holdMs?: number }): SaveScheduler {
  let delayMs = opts.delayMs;
  let maxWaitMs = opts.maxWaitMs;
  const now = opts.now ?? (() => Date.now());
  let timer: ReturnType<typeof setTimeout> | null = null;
  let firstAt: number | null = null;
  let lastAt = 0;
  let due = false;
  const run = () => {
    timer = null;
    firstAt = null;
    due = false;
    opts.run();
  };
  const fire = () => {
    const left = (firstAt ?? lastAt) + Math.min(maxWaitMs, opts.holdMs ?? Infinity) - now();
    if (left > 0 && opts.held?.()) timer = setTimeout(fire, Math.min(HELD_LOOK_MS, left));
    else run();
  };
  const arm = () => {
    if (timer) clearTimeout(timer);
    const at = due ? now() : Math.min(lastAt + delayMs, (firstAt ?? lastAt) + maxWaitMs);
    timer = setTimeout(fire, Math.max(0, at - now()));
  };
  return {
    poke() {
      lastAt = now();
      if (firstAt === null) firstAt = lastAt;
      arm();
    },
    flush() {
      if (timer) {
        clearTimeout(timer);
        run();
      }
    },
    hurry() {
      if (!timer || due) return;
      due = true;
      arm();
    },
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
      firstAt = null;
      due = false;
    },
    pending: () => timer !== null,
    setTiming(d, m) {
      delayMs = d;
      maxWaitMs = m;
      if (timer) arm();
    },
    timing: () => ({ delayMs, maxWaitMs }),
  };
}

/** Debounce for a write that blocked the main thread `mainThreadMs` (smoothed by the caller). */
export function debounceForCost(mainThreadMs: number): { delayMs: number; maxWaitMs: number } {
  if (!(mainThreadMs > SLOW_WRITE_MS)) return { delayMs: AUTOSAVE_DEBOUNCE_MS, maxWaitMs: AUTOSAVE_MAX_WAIT_MS };
  const delayMs = Math.min(AUTOSAVE_DEBOUNCE_MAX_MS, AUTOSAVE_DEBOUNCE_MS * Math.ceil(mainThreadMs / SLOW_WRITE_MS));
  return { delayMs, maxWaitMs: Math.max(AUTOSAVE_MAX_WAIT_MS, delayMs * 3) };
}

/** "Two failures in a row → one toast; again only after a success followed by new failures." */
export function createFailureTracker(threshold = FAILURES_BEFORE_TOAST): { fail(): boolean; ok(): void; streak(): number } {
  let streak = 0;
  let shown = false;
  return {
    fail() {
      streak++;
      if (streak >= threshold && !shown) {
        shown = true;
        return true;
      }
      return false;
    },
    ok() {
      streak = 0;
      shown = false;
    },
    streak: () => streak,
  };
}

/** Plain words for an IndexedDB failure. */
export function describeAutosaveError(e: unknown): string {
  const name = e && typeof e === 'object' && 'name' in e ? String((e as { name?: unknown }).name) : '';
  const msg = e instanceof Error ? e.message : String(e ?? '');
  if (name === 'QuotaExceededError' || /quota/i.test(msg)) return 'the browser has no storage space left';
  if (name === 'InvalidStateError' || /closing|closed/i.test(msg)) return 'the browser closed its storage';
  if (name === 'TimeoutError' || /timed out/i.test(msg)) return 'the browser storage did not answer';
  if (name === 'UnknownError') return 'the browser storage reported an error';
  if (name === 'NotAvailable') return 'the browser storage is not available';
  return msg ? msg.slice(0, 120) : 'unknown error';
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let timer: ReturnType<typeof setInterval> | null = null;
let lastProject: Project | null = null;
let lastClean = true;
/** The redo list of the last write: Undo can come back to a written card with other redo steps. */
let lastFuture: readonly unknown[] | null = null;
let writing: Promise<boolean> | null = null;
let restoring = false;
let started = false;
/** The record this window last wrote (rotated into its 'autosave-prev:' record). */
let lastWritten: AutosaveRecord | null = null;
let lastRotationAt = 0;
/** The next overwrite rotates regardless of the 5-minute rule (after a checkpoint before opening another card). */
let forceRotate = false;
/** Asset ids of this window's earlier copy (never GC'd while it exists). */
let keepPrevIds = new Set<string>();
let lastAutosaveAt: number | null = null;
let lastWriteStats: { mainThreadMs: number; totalMs: number; at: number; bytesHint: number } | null = null;
let costEma = 0;
const failures = createFailureTracker();
let scheduler: SaveScheduler | null = null;
/** Id of the card restored in this session: the crash-loop rule only applies while it is open. */
let restoredProjectId: string | null = null;
/** This window's owner id: its session, or a random one where diagnostics are not installed (test bench, tests). */
let ownerIdCache: string | null = null;
/** The opened database, for the synchronous write on pagehide. */
let dbHandle: IDBDatabase | null = null;
/** Blob keys in the database after this window's last write (the pagehide write skips them). */
let knownBlobs: Set<string> | null = null;
/** performance.now() of the last pagehide write: an older async write must not land after it. */
let lastHideWriteAt = -1;
let foreignNoted = false;
/** When this window (this module) started. */
const loadedAt = Date.now();

function ownerId(): string {
  if (!ownerIdCache) ownerIdCache = currentSessionId() ?? `p-${Math.random().toString(36).slice(2, 8)}`;
  return ownerIdCache;
}

function assetIdsToKeep(p: Project): ID[] {
  const ids = new Set<ID>(Object.keys(p.assets));
  for (const id of referencedAssetIds(p)) if (getAssetBlob(id)) ids.add(id);
  return [...ids].filter((id) => !!getAssetBlob(id));
}

/**
 * What an autosave record stores of the current card: its pictures plus those only the kept undo steps need
 * (so the blob GC keeps them), and the steps. A clean card (nothing to recover) carries no history.
 */
function recordContent(st: ReturnType<typeof useStore.getState>, project: Project, clean: boolean): { ids: ID[]; history?: AutosaveHistoryV1 } {
  const ids = assetIdsToKeep(project);
  if (clean) return { ids };
  const r = encodeRecordHistory(project, withStepIds(st.past), withStepIds(st.future), { assetSize: (id) => getAssetBlob(id)?.size ?? null });
  const all = new Set<ID>(ids);
  for (const id of r.assetIds) if (getAssetBlob(id)) all.add(id);
  return { ids: [...all], history: r.history };
}

/** Whether the current project has changes that are not yet in IndexedDB. */
export function hasUnautosavedChanges(): boolean {
  const st = useStore.getState();
  return st.dirty && (st.project !== lastProject || st.future !== lastFuture);
}

/** Time of the last successful autosave of this session (null: none yet). */
export function lastAutosaveTime(): number | null {
  return lastAutosaveAt;
}

/** Cost of the last write and the current debounce (diagnostics, the perf measurement). */
export function getAutosaveStats(): {
  last: typeof lastWriteStats;
  delayMs: number;
  maxWaitMs: number;
  failures: number;
  /** The startup check worked (unused pictures may be cleaned up), and how many unsaved cards of other sessions wait. */
  recoveryOk: boolean;
  recoverable: number;
  pending: boolean;
  writing: boolean;
} {
  const t = scheduler?.timing() ?? { delayMs: AUTOSAVE_DEBOUNCE_MS, maxWaitMs: AUTOSAVE_MAX_WAIT_MS };
  return { last: lastWriteStats, ...t, failures: failures.streak(), recoveryOk, recoverable: recoverable.length, pending: !!scheduler?.pending(), writing: !!writing };
}

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => {
      const e = new Error(`${what} timed out`);
      e.name = 'TimeoutError';
      reject(e);
    }, ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('IndexedDB request failed'));
  });
}

/** The keys of both stores, read in one transaction. */
async function readStoreKeys(): Promise<{ records: string[]; blobs: string[] }> {
  const db = await openDb();
  dbHandle = db;
  const tx = db.transaction(['records', 'blobs'], 'readonly');
  const [records, blobs] = await Promise.all([request(tx.objectStore('records').getAllKeys()), request(tx.objectStore('blobs').getAllKeys())]);
  return { records: records.map(String), blobs: blobs.map(String) };
}

/**
 * One atomic write (records + new blobs + stale blobs), like idb.writeBatch, that also measures
 * how long it blocked the main thread (put() serialises the record synchronously).
 */
async function writeTimed(op: { records: Record<string, unknown>; putBlobs: Record<string, unknown>; deleteBlobs: string[]; deleteRecords?: string[] }): Promise<{ mainThreadMs: number }> {
  const db = await openDb();
  dbHandle = db;
  const t0 = performance.now();
  const tx = db.transaction(['records', 'blobs'], 'readwrite');
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
  const rs = tx.objectStore('records');
  const bs = tx.objectStore('blobs');
  try {
    for (const [k, v] of Object.entries(op.putBlobs)) bs.put(v, k);
    for (const k of op.deleteBlobs) bs.delete(k);
    for (const [k, v] of Object.entries(op.records)) rs.put(v, k);
    for (const k of op.deleteRecords ?? []) rs.delete(k);
  } catch (e) {
    try {
      tx.abort();
    } catch {
      /* already finished */
    }
    void done.catch(() => undefined);
    throw e;
  }
  const mainThreadMs = performance.now() - t0;
  await done;
  return { mainThreadMs };
}

/** The card (its id) the person was told about: once, not at every write. */
let toldTooBig: ID | null = null;

/** False when this card could not be restored, so the last copy that can stays. Says so once; also when only a card file could not hold it. */
function mayReplaceLastCopy(project: Project, ids: readonly ID[]): boolean {
  const canvas = canvasTooLarge(project.canvas.widthPx, project.canvas.heightPx);
  const heavy = canvas ? null : tooHeavy(ids.length, ids.reduce((n, id) => n + (getAssetBlob(id)?.size ?? 0), 0));
  if ((canvas || heavy) && toldTooBig !== project.id) {
    toldTooBig = project.id;
    log.warn('autosave', `the open card is too big to open again: ${canvas ?? heavy}`);
    toast(canvas ? `${canvas} The automatic copy from before is kept, and this card is not copied over it.` : `This card has grown too big to be opened again from a saved file. Take away pictures you do not need (Assets tab) before you save.`, 'warn', 12_000);
  }
  return !canvas;
}

function onWriteFailure(e: unknown): void {
  const reason = describeAutosaveError(e);
  log.warn('autosave', `autosave failed: ${reason}`, e);
  if (failures.fail()) {
    log.error('autosave', `Autosave isn't working (${reason}); told the user to save with Ctrl+S`);
    toast(`Autosave isn't working (${reason}). Save with Ctrl+S to be safe.`, 'error', 12_000);
  }
}

/** Asset ids every recoverable pair needs. */
function recoverableIds(): Iterable<string>[] {
  const out: Iterable<string>[] = [];
  for (const p of recoverable) {
    if (p.main) out.push(p.main.assetIds ?? []);
    if (p.prev) out.push(p.prev.assetIds ?? []);
  }
  return out;
}

/** A window whose pair was taken for gone wrote it again (back from the back/forward cache): it lives. */
let revived = false;

/**
 * Whether a recoverable pair was written since this window started: then its window is open after all, and its
 * pictures may be ones this window never saw. In doubt nothing is deleted, for the rest of this window's life.
 */
async function recoverableRewritten(): Promise<boolean> {
  if (revived || !recoverable.length) return revived;
  const keys = recoverable.flatMap((p) => [p.mainKey, p.prevKey]);
  const recs = await withTimeout(Promise.all(keys.map((k) => getRecord<AutosaveRecord>(k))), WRITE_TIMEOUT_MS, 'reading the autosave');
  revived = recs.some((r) => !!r && r.savedAt > loadedAt);
  if (revived) log.info('autosave', 'a window taken for closed autosaves again: unused pictures are no longer cleaned up in this window');
  return revived;
}

/**
 * Writes the autosave now if anything changed. Returns true if it wrote.
 * Clean projects only update the small record (so nothing is offered for recovery).
 * This window only writes its own pair; unused pictures are deleted only when every record in the
 * store is accounted for (the startup check worked, no other window is autosaving).
 */
export function autosaveNow(force = false): Promise<boolean> {
  if (!idbAvailable() || restoring) return Promise.resolve(false);
  // a forced write must capture the current state: wait for a running write, then write again
  if (writing) return force ? writing.then(() => autosaveNow(true)) : writing;
  const p: Promise<boolean> = (async () => {
    try {
      if (!recoveryOk) await prepareRecovery();
      if (restoring) return false;
      const startedAt = performance.now();
      const st = useStore.getState();
      const project = st.project;
      const clean = !st.dirty;
      if (!force && project === lastProject && clean === lastClean && st.future === lastFuture) return false;
      stir();
      const t0 = performance.now();
      const { ids, history } = recordContent(st, project, clean);
      if (!clean && !mayReplaceLastCopy(project, ids)) return false;
      // the pictures are taken with their ids: an open that stops waiting for this write clears the asset store
      const pictures: Record<string, BlobRecord> = {};
      if (!clean) {
        for (const id of ids) {
          const blob = getAssetBlob(id);
          const meta = project.assets[id] ?? getAssetMeta(id);
          if (blob && meta) pictures[id] = { meta, blob };
        }
      }
      const prepMs = performance.now() - t0;
      // read the keys every time: another window may have added or removed records and blobs
      const keys = await withTimeout(readStoreKeys(), WRITE_TIMEOUT_MS, 'reading the autosave');
      if (lastHideWriteAt > startedAt) return false; // the pagehide write already has a newer state
      const dbKeys = new Set(keys.blobs);
      const putBlobs: Record<string, BlobRecord> = {};
      for (const [id, pic] of Object.entries(pictures)) if (!dbKeys.has(id)) putBlobs[id] = pic;
      const now = Date.now();
      const me = ownerId();
      const slot = pairKeys(me);
      const rec: AutosaveRecord = { v: 1, project, savedName: st.savedName, savedAt: now, clean, assetIds: ids, session: me, ...(history ? { history } : {}) };
      const records: Record<string, unknown> = { [slot.main]: rec };
      // the earlier copy: the record being overwritten, at most every 5 minutes
      let prevIds = keepPrevIds;
      const rotate = !!lastWritten && !lastWritten.clean && hasContent(lastWritten.project) && lastWritten.project !== project && (forceRotate || now - lastRotationAt >= ROTATE_MS);
      if (rotate && lastWritten) {
        records[slot.prev] = lastWritten;
        prevIds = new Set(lastWritten.assetIds);
      }
      // the GC only runs when every record is accounted for
      const known = new Set<string>([slot.main, slot.prev]);
      for (const p of recoverable) known.add(p.mainKey).add(p.prevKey);
      const foreign = keys.records.filter((k) => !known.has(k));
      const gc = recoveryOk && foreign.length === 0;
      if (!gc && foreign.length && !foreignNoted) {
        foreignNoted = true;
        log.debug('autosave', `another window autosaves too (${foreign.length} record(s)): unused pictures are cleaned up later`);
      }
      let deleteBlobs = gc ? blobsToDelete(dbKeys, [ids, Object.keys(putBlobs), prevIds, ...recoverableIds()]) : [];
      if (deleteBlobs.length && (await recoverableRewritten().catch(() => true))) deleteBlobs = [];
      stir();
      const w0 = performance.now();
      const { mainThreadMs } = await withTimeout(writeTimed({ records, putBlobs, deleteBlobs }), WRITE_TIMEOUT_MS, 'writing the autosave');
      const totalMs = performance.now() - w0;
      if (rotate) {
        keepPrevIds = prevIds;
        lastRotationAt = now;
        forceRotate = false;
        log.debug('autosave', `earlier copy kept (“${lastWritten?.project.name}”, ${lastWritten?.project.layers.length} pieces)`);
      }
      const after = new Set(dbKeys);
      for (const k of Object.keys(putBlobs)) after.add(k);
      for (const k of deleteBlobs) after.delete(k);
      knownBlobs = after;
      lastWritten = rec;
      lastProject = project;
      lastClean = clean;
      lastFuture = st.future;
      lastAutosaveAt = now;
      const blockMs = prepMs + mainThreadMs;
      lastWriteStats = { mainThreadMs: blockMs, totalMs, at: now, bytesHint: Object.keys(putBlobs).length };
      failures.ok();
      updateSession({ project: { name: project.name, layers: project.layers.length, savedName: st.savedName, dirty: !clean }, lastAutosaveAt: now });
      const what = clean ? (st.savedName ? ' (saved card: nothing to recover)' : ' (nothing new to recover)') : '';
      log.debug('autosave', `autosave written${what}: ${project.layers.length} pieces, ${Object.keys(putBlobs).length} new picture(s), ${deleteBlobs.length} removed`, {
        mainThreadMs: Math.round(blockMs * 10) / 10,
        totalMs: Math.round(totalMs),
      });
      adaptDebounce(blockMs);
      return true;
    } catch (e) {
      onWriteFailure(e);
      return false;
    }
  })();
  // cleared once settled (not in a finally inside: a write with nothing to do finishes synchronously,
  // before `writing` is even assigned, and would then never be cleared)
  writing = p;
  void p.then(() => {
    if (writing === p) writing = null;
  });
  return p;
}

/**
 * pagehide: the page is going away and an async write would never finish (it reads the database
 * first). Writes this window's card synchronously in one transaction: the record plus any picture
 * not yet stored; no earlier copy, no clean-up. Best effort, never throws.
 */
function writeOnHide(): void {
  try {
    const db = dbHandle;
    if (!db || restoring || !idbAvailable()) return;
    const st = useStore.getState();
    const project = st.project;
    const clean = !st.dirty;
    if (project === lastProject && clean === lastClean && st.future === lastFuture) return;
    const { ids, history } = recordContent(st, project, clean);
    if (!clean && !mayReplaceLastCopy(project, ids)) return;
    const known = knownBlobs ?? new Set<string>();
    const now = Date.now();
    const me = ownerId();
    const rec: AutosaveRecord = { v: 1, project, savedName: st.savedName, savedAt: now, clean, assetIds: ids, session: me, ...(history ? { history } : {}) };
    const tx = db.transaction(['records', 'blobs'], 'readwrite');
    let pictures = 0;
    if (!clean) {
      const bs = tx.objectStore('blobs');
      for (const id of ids) {
        if (known.has(id)) continue;
        const blob = getAssetBlob(id);
        const meta = project.assets[id] ?? getAssetMeta(id);
        if (blob && meta) {
          bs.put({ meta, blob }, id);
          known.add(id);
          pictures++;
        }
      }
    }
    tx.objectStore('records').put(rec, pairKeys(me).main);
    (tx as IDBTransaction & { commit?: () => void }).commit?.();
    knownBlobs = known;
    lastHideWriteAt = performance.now();
    lastWritten = rec;
    lastProject = project;
    lastClean = clean;
    lastFuture = st.future;
    lastAutosaveAt = now;
    updateSession({ project: { name: project.name, layers: project.layers.length, savedName: st.savedName, dirty: !clean }, lastAutosaveAt: now });
    log.debug('autosave', `autosave written while closing: ${project.layers.length} pieces, ${pictures} new picture(s)`);
  } catch {
    /* the page is closing: nothing more to do */
  }
}

function adaptDebounce(blockMs: number): void {
  costEma = costEma ? costEma * 0.5 + blockMs * 0.5 : blockMs;
  if (!scheduler) return;
  const want = debounceForCost(Math.max(blockMs > SLOW_WRITE_MS * 2 ? blockMs : 0, costEma));
  const cur = scheduler.timing();
  if (want.delayMs !== cur.delayMs) {
    scheduler.setTiming(want.delayMs, want.maxWaitMs);
    log.info('autosave', `autosave debounce ${want.delayMs > cur.delayMs ? 'raised' : 'lowered'} to ${(want.delayMs / 1000).toFixed(1)} s (a write blocks the page for about ${Math.round(costEma)} ms)`);
  }
}

/** Forced autosave right before risky work, plus a log line. Resolves true if it wrote. */
export async function checkpoint(reason: string, opts: { keepAsEarlier?: boolean } = {}): Promise<boolean> {
  log.info('autosave', `checkpoint: ${reason}`);
  const ok = await autosaveNow(true);
  // the card about to be replaced becomes the earlier copy at the next write
  if (opts.keepAsEarlier && ok) forceRotate = true;
  return ok;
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

function whenIdle(fn: () => void): void {
  const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (typeof ric === 'function') ric(fn, { timeout: 1500 });
  else fn();
}

/**
 * Starts autosave (debounced on change, a 20 s safety interval, on hide and pagehide). Idempotent.
 */
export function startAutosave(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  if (!idbAvailable()) {
    log.warn('autosave', 'IndexedDB is not available: no autosave in this browser window');
    toast("Autosave isn't working (the browser storage is not available). Save with Ctrl+S to be safe.", 'error', 12_000);
    return;
  }
  void openDb()
    .then((db) => (dbHandle = db))
    .catch(() => undefined);
  watchHand(window);
  // (held up by a dragging hand, but never past the longest wait, nor longer than until the regular save would have come)
  scheduler = createSaveScheduler({ delayMs: AUTOSAVE_DEBOUNCE_MS, maxWaitMs: AUTOSAVE_MAX_WAIT_MS, run: () => whenIdle(() => void autosaveNow()), held: handMoves, holdMs: AUTOSAVE_INTERVAL_MS });
  // the startup check first: it tells this window's records apart from the recoverable ones
  void prepareRecovery().finally(() => {
    timer = setInterval(() => {
      // (what is not saved yet has a save pending: that one comes when the hand is still)
      if (handMoves() && scheduler?.pending()) scheduler.hurry();
      else void autosaveNow();
    }, AUTOSAVE_INTERVAL_MS);
    useStore.subscribe((s, prev) => {
      if (s.project !== prev.project || s.dirty !== prev.dirty) scheduler?.poke();
      // another card replaced the restored one: a crash now is not "soon after restoring" it
      if (restoredProjectId && s.project.id !== prev.project.id && s.project.id !== restoredProjectId) {
        restoredProjectId = null;
        updateSession({ restoredAt: undefined });
      }
    });
    if (hasUnautosavedChanges()) scheduler?.poke();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void autosaveNow();
  });
  window.addEventListener('pagehide', () => writeOnHide());
}

export function stopAutosave(): void {
  if (timer) clearInterval(timer);
  timer = null;
  scheduler?.cancel();
}

// ---------------------------------------------------------------------------
// Recovery
// ---------------------------------------------------------------------------

/** Recoverable pairs (windows that are gone), the one offered at [0]. Their pictures are never GC'd. */
let recoverable: StoredPair[] = [];
/** The pair offered this session (null once restored or thrown away). */
let offered: StoredPair | null = null;
/** The startup check worked: every record in the store is accounted for (the GC may run). */
let recoveryOk = false;
let recoveryChecked = false;
let recoveryErrorLogged = false;
let nextCheckAt = 0;
let preparePromise: Promise<AutosaveRecord | null> | null = null;
let restorePromise: Promise<boolean> | null = null;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function describePair(p: StoredPair): string {
  const r = p.main ?? p.prev;
  if (!r) return '(empty)';
  return `“${r.project.name}” (${r.project.layers.length} pieces, autosaved ${formatTs(r.savedAt).slice(0, 19)}${p.main ? '' : ', earlier copy only'})`;
}

/** Reads the other windows' pairs, deletes the ones with nothing to recover, keeps the rest. */
async function checkRecoveryOnce(): Promise<void> {
  const me = ownerId();
  const [alive, crash] = await Promise.all([aliveSessionIds().catch(() => [] as string[]), previousCrash().catch(() => null)]);
  const aliveSet = new Set(alive);
  const { records: keys } = await readStoreKeys();
  const owners = new Set<string>();
  for (const k of keys) {
    const s = slotOf(k);
    if (s && s.owner !== me && !aliveSet.has(s.owner)) owners.add(s.owner);
  }
  const pairs: StoredPair[] = [];
  for (const owner of owners) {
    const k = pairKeys(owner);
    const [main, prev] = await Promise.all([getRecord<AutosaveRecord>(k.main), getRecord<AutosaveRecord>(k.prev)]);
    const pair: StoredPair = { owner, mainKey: k.main, prevKey: k.prev, main: main ?? null, prev: prev ?? null };
    // written after this window started: a window opened since (a later check, after a failed
    // one, does not know it is open). Left alone; the next start looks at it.
    if (newestOf(pair) > loadedAt) continue;
    pairs.push(pair);
  }
  const plan = planRecovery(pairs, { me, alive: aliveSet, prefer: crash?.session.id ?? null });
  if (plan.deleteKeys.length) await writeBatch({ deleteRecords: plan.deleteKeys });
  for (const d of plan.dropped) log.warn('autosave', `more than ${MAX_RECOVERABLE} unsaved cards were waiting to be restored: the oldest, ${describePair(d)}, was thrown away`);
  recoverable = plan.recoverable;
  offered = recoverable[0] ?? null;
  if (offered) {
    log.info('autosave', `unsaved work of an earlier session kept for restoring: ${describePair(offered)}${recoverable.length > 1 ? `; ${recoverable.length - 1} more waiting` : ''}`);
  }
}

/**
 * At startup: finds the unsaved work of windows that are gone (see the top of this file). Retries a
 * failing check a few times; if it keeps failing, nothing is deleted (no GC) and the next autosave
 * tries again later. Resolves with the card to offer, if any.
 */
function prepareRecovery(): Promise<AutosaveRecord | null> {
  if (!preparePromise) {
    if (recoveryChecked && !recoveryOk && Date.now() < nextCheckAt) return Promise.resolve(null);
    preparePromise = (async () => {
      if (!idbAvailable()) {
        recoveryOk = true;
        return null;
      }
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt) await sleep(attempt * 400);
        try {
          await checkRecoveryOnce();
          recoveryOk = true;
          return offered?.main ?? null;
        } catch (e) {
          lastError = e;
        }
      }
      if (!recoveryErrorLogged) {
        recoveryErrorLogged = true;
        log.error('autosave', `could not check the autosaves of earlier sessions (${describeAutosaveError(lastError)}): they are kept, and unused pictures are not cleaned up until it works`, lastError);
      }
      nextCheckAt = Date.now() + RECHECK_MS;
      return null;
    })().finally(() => {
      recoveryChecked = true;
      if (!recoveryOk) preparePromise = null; // a later autosave tries again (after RECHECK_MS)
    });
  }
  return preparePromise;
}

/** "Unsaved work found!" is about to be asked: its card's pieces are made meanwhile. The record is only read. */
export function workAheadOnOffered(): void {
  const rec = offered?.main;
  if (!rec) return;
  workAhead({
    key: `record ${rec.project.id} ${rec.savedAt}`,
    card: () => normalizeProject(structuredClone(rec.project)),
    async read(signal) {
      const project = normalizeProject(structuredClone(rec.project));
      const pictures: [AssetMeta, Blob][] = [];
      for (const id of rec.assetIds) {
        if (signal.aborted) return null;
        const b = await getBlobRecord<BlobRecord>(id);
        // (the same picture that restoring registers)
        if (b?.blob?.type.startsWith('image/')) pictures.push([project.assets[id] ?? b.meta, await cleanStoredBlob(b.blob).catch(() => b.blob)]);
      }
      return { project, pictures };
    },
  });
}

export interface RecoveryInfo {
  name: string;
  savedAt: number;
  layers: number;
  savedName: string | null;
  /** Session (window) that wrote it (absent in older versions' autosaves). */
  session?: string;
}

function infoOf(p: StoredPair, r: AutosaveRecord): RecoveryInfo {
  const legacy = p.owner === LEGACY_AUTOSAVE || p.owner === LEGACY_RECOVERY;
  return { name: r.project.name, savedAt: r.savedAt, layers: r.project.layers.length, savedName: r.savedName, session: legacy ? r.session : p.owner };
}

/** Reads the pending recovery record without prompting (for tests / custom UI). */
export function getRecoveryInfo(): Promise<{ name: string; savedAt: number; layers: number } | null> {
  return prepareRecovery().then(() => (offered?.main ? { name: offered.main.project.name, savedAt: offered.main.savedAt, layers: offered.main.project.layers.length } : null));
}

/**
 * The card offered for restoring and its earlier copy (the crash note shows both), and how many
 * more unsaved cards are waiting for a later start.
 */
export async function getRecoveryDetails(): Promise<{ card: RecoveryInfo | null; earlier: RecoveryInfo | null; more: number }> {
  await prepareRecovery();
  const o = offered;
  return {
    card: o?.main ? infoOf(o, o.main) : null,
    earlier: o?.prev ? infoOf(o, o.prev) : null,
    more: Math.max(0, recoverable.length - (o ? 1 : 0)),
  };
}

/** The steps of the offered card or its earlier copy, without decoding any snapshot (the crash note's plan). null = none offered. */
export async function getRecoveryHistory(which: 'recovery' | 'recovery-prev' = 'recovery'): Promise<RecoverySummary | null> {
  await prepareRecovery();
  const rec = offered ? (which === 'recovery' ? offered.main : offered.prev) : null;
  return summarizeRecordHistory(rec);
}

/**
 * Loads the offered card into the editor (no prompt).
 *   'recovery'       the card (default); its earlier copy carries over as this window's earlier
 *                    copy, so a crash right after restoring still has it
 *   'recovery-prev'  the earlier copy; the later card is kept (not lost) for a later start
 */
export async function restoreRecoveryNow(which: 'recovery' | 'recovery-prev' = 'recovery', opts: { offset?: number } = {}): Promise<boolean> {
  await prepareRecovery();
  const off = offered;
  const recRaw = off ? (which === 'recovery' ? off.main : off.prev) : null;
  if (!off || !recRaw) return false;
  // a write in flight must not land after the restore
  while (writing) await writing.catch(() => false);
  if (offered !== off) return false; // answered meanwhile
  restoring = true;
  try {
    const rec = recRaw;
    const missing: string[] = [];
    const blobs: [AssetMeta, Blob][] = [];
    for (const id of rec.assetIds) {
      const b = await getBlobRecord<BlobRecord>(id);
      // (a copy kept before pictures lost their camera notes on the way in: they go now)
      if (b?.blob) blobs.push([rec.project.assets?.[id] ?? b.meta, await cleanStoredBlob(b.blob).catch(() => b.blob)]);
      else missing.push(rec.project.assets?.[id]?.name ?? id);
    }
    // like a normal open: normalizeProject validates and fills defaults, so a malformed autosave cannot break the
    // editor (DOC-024); the steps are restored the same way (a step whose picture is gone is cut). With pauses, and before
    // anything is changed: until the card is there as a whole, the one on the screen stays as it is, its pictures too
    const there = new Set(blobs.map(([m]) => m.id));
    const back = (await runInSteps(restoreRecordHistorySteps(rec, opts.offset ?? 0, { isRegistered: (id) => there.has(id) }), { urgency: URGENT }).done)!;
    // (on the disk before the card is drawn: one that brings the browser down is told at the next start. Before the pictures change
    // hands: the card on the screen keeps its own that long)
    await cardComing({ id: back.project.id, name: back.project.name, layers: back.project.layers.length, savedName: rec.savedName, fileName: null, kind: 'restore', offset: back.offset, past: back.past, future: back.future, from: rec.session });
    // (what was done on that one meanwhile is kept as before: as this window's last card, which becomes the earlier copy)
    if (hasUnautosavedChanges()) {
      restoring = false;
      await autosaveNow(true);
      restoring = true;
    }
    clearAssets();
    for (const [m, b] of blobs) registerAsset(m, b);
    useStore.getState().installHistory(back.project, { past: back.past, future: back.future }, { savedName: rec.savedName, left: back.left, kind: 'restore', offset: back.offset });
    useStore.setState({ dirty: true });
    const now = Date.now();
    const me = ownerId();
    const slot = pairKeys(me);
    // (as stored: the steps are a chain from the stored card, so the record keeps both unchanged)
    const restored: AutosaveRecord = { ...rec, savedAt: now, session: me };
    const records: Record<string, unknown> = { [slot.main]: restored };
    // the earlier copy of this window: the restored card's own earlier copy (a crash right after
    // restoring can still go back to it), else the unsaved card the restore just replaced
    const replaced = lastWritten && !lastWritten.clean && hasContent(lastWritten.project) ? lastWritten : null;
    const prev = which === 'recovery' ? (off.prev ?? replaced) : replaced;
    if (prev) records[slot.prev] = prev;
    // the restored pair goes (it is this window's now); restoring the earlier copy keeps the later card
    const whole = which === 'recovery' || !off.main;
    const deleteRecords = whole ? [off.mainKey, off.prevKey] : [off.prevKey];
    await writeBatch({ records, deleteRecords });
    if (prev) keepPrevIds = new Set(prev.assetIds);
    if (whole) {
      recoverable = recoverable.filter((p) => p !== off);
      offered = null;
    } else {
      const later: StoredPair = { ...off, prev: null };
      recoverable = recoverable.map((p) => (p === off ? later : p));
      offered = later;
    }
    lastWritten = restored;
    lastRotationAt = now;
    lastProject = back.project;
    lastClean = false;
    lastFuture = useStore.getState().future;
    lastAutosaveAt = now;
    restoredProjectId = back.project.id;
    updateSession({ restoredAt: now, project: { name: back.project.name, layers: back.project.layers.length, savedName: rec.savedName, dirty: true }, lastAutosaveAt: now });
    log.info('autosave', `restored “${back.project.name}” from ${which === 'recovery' ? 'the autosave' : 'the earlier copy'} (${back.project.layers.length} pieces${missing.length ? `, ${missing.length} picture(s) missing` : ''})`);
    useStore.getState().setUi({ status: `Restored “${back.project.name}” from ${which === 'recovery' ? 'autosave' : 'an earlier autosave'}${missing.length ? ` (${missing.length} picture(s) missing)` : ''}` });
    if (missing.length) toast(`Restored, but ${missing.length} picture(s) were missing from the autosave.`, 'warn');
    return true;
  } finally {
    restoring = false;
  }
}

/** Throws the offered card (and its earlier copy) away. */
export async function discardRecovery(): Promise<void> {
  if (!idbAvailable()) return;
  await prepareRecovery();
  const off = offered;
  offered = null;
  if (!off) return;
  const before = recoverable;
  recoverable = recoverable.filter((p) => p !== off);
  try {
    await writeBatch({ deleteRecords: [off.mainKey, off.prevKey] });
    log.info('autosave', `the autosave of an earlier session was thrown away: ${describePair(off)}`);
  } catch (e) {
    // still there: its pictures must stay
    recoverable = before;
    log.warn('autosave', `could not throw the autosave away: ${describeAutosaveError(e)}`, e);
  }
  // GC the blobs on the next autosave
  lastProject = null;
  void autosaveNow(true);
}

/**
 * Asks to restore, if the current card has unsaved work the restore would replace.
 * Resolves false when the user keeps the current card.
 */
export async function confirmReplaceForRestore(): Promise<boolean> {
  const st = useStore.getState();
  if (!(st.dirty && allLayers(st.project).length > 0)) return true;
  // the user started something meanwhile
  return confirmBox({
    title: 'Replace current card?',
    message: `You have started “${st.project.name}” meanwhile. Restoring replaces it with the autosaved card.`,
    confirmLabel: 'Restore anyway',
    danger: true,
  });
}

/**
 * Lets another startup flow (the crash note) own the restore offer: restoreAutosaveIfAny() then
 * returns this promise instead of showing the corner note as well.
 */
export function claimRestoreOffer(p: Promise<boolean>): void {
  restorePromise = p;
}

/**
 * The corner note "Unsaved work found!" for the offered card, if there is one. Resolves true if
 * the user restored. (restoreAutosaveIfAny shows it once per start; the crash flow calls this for
 * a card that is not the crashed window's.)
 */
export async function offerRestoreNote(): Promise<boolean> {
  return (await restoreNoteFlow()).restored;
}

async function restoreNoteFlow(): Promise<{ restored: boolean; keptCurrent: boolean }> {
  const rec = await prepareRecovery();
  if (!rec) return { restored: false, keptCurrent: false };
  questionComes();
  const choice = await showRestoreNote({ name: rec.project.name, savedAt: rec.savedAt, layers: rec.project.layers.length });
  log.info('autosave', `restore note answered: ${choice}`);
  if (choice === 'restore') {
    if (!(await confirmReplaceForRestore())) {
      letGo();
      return { restored: false, keptCurrent: true };
    }
    openingNow();
    const main = offered?.main;
    if (main) tellEngine(() => normalizeProject(structuredClone(main.project)));
    cardComes(useStore.getState().project.id);
    return { restored: await restoreRecoveryNow().finally(() => openingEnded(useStore.getState().project.id)), keptCurrent: false };
  }
  letGo();
  if (choice === 'discard') await discardRecovery();
  return { restored: false, keptCurrent: false };
}

/**
 * If an autosave newer than the last explicit save exists, shows a small note offering to
 * restore it. Resolves true if the user restored. Safe to call more than once.
 */
export function restoreAutosaveIfAny(): Promise<boolean> {
  if (!restorePromise) {
    const p: Promise<boolean> = restoreNoteFlow().then((r) => {
      // the user kept the card they had started meanwhile: they may be asked again
      if (r.keptCurrent && restorePromise === p) restorePromise = null;
      return r.restored;
    });
    restorePromise = p;
  }
  return restorePromise;
}
