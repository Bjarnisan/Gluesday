/**
 * Project save/load (zip with project.json + assets), backend storage, autosave, photo import.
 * OWNER: project/IO agent. The function names/signatures of the original placeholder are the
 * agreed API (menus, dialogs and drag&drop call them).
 *
 *   saveProject()               Ctrl+S — backend under savedName (asks for a name the first time)
 *   saveProjectAs(name)         backend under a new name (non-interactive)
 *   saveProjectAsInteractive()  Ctrl+Shift+S — asks for a name, then saveProjectAs
 *   downloadProjectFile()       browser download of <name>.gluesday
 *   openProjectFile(file)       open a .gluesday / older .xmascard (or project.json) the user picked/dropped
 *   pickAndOpenProjectFile()    shows the OS file picker, then openProjectFile
 *   listBackendProjects() / listBackendProjectsDetailed() / loadProjectFromBackend(name) / deleteBackendProject(name)
 *   importPhotos(files)         adds photos as 'source' assets (routes project files to openProjectFile)
 *   startAutosave() / restoreAutosaveIfAny()   (implemented in ./autosave)
 *
 * When the backend (FastAPI on :8765) is not running, saving falls back to a browser download.
 */
import { cutOut } from '../crumple/record';
import { keepOlderFile } from './updateCard';
import type { AssetMeta, ID, Project } from '../model/types';
import { forgetSaved, sameCard, useStore, withStepIds } from '../state/store';
import { clearAssets, getAssetBlob, getAssetMeta, putAsset, registerAsset } from '../assets/assetStore';
import { encodeFileHistory, peekFileHistory, readFileHistorySteps } from './history/file';
import { takeOpenGuard } from './history/openGuard';
import { planCrashRestore } from './history/plan';
import { shiftHistoryClamped } from './history/nav';
import { getHistoryPrefs } from './history/prefs';
import { HISTORY_FILE_NAME, SAVED_CARD_PEEK_TIMEOUT_MS, type CleanMark, type HistoryAssetMeta, type HistoryEntryV2, type RecoverySummary } from './history/format';
import { cleanedBeside, packCard } from './pack';
import {
  cardParts,
  docForWrite,
  formatBytes,
  isDefaultProjectName,
  nameFromFileName,
  PROJECT_EXT,
  PROJECT_FILE_ACCEPT,
  ProjectFileError,
  referencedAssetIds,
  sanitizeProjectName,
  stripProjectExt,
  tooBigToOpen,
  unpackProject,
  unpackSteps,
  type TooBig,
} from './zip';
import { DEFAULT_PROJECT_NAME } from '../model/factory';
import { allLayers } from '../model/pages';
import { isHeic, isImageFile, isProjectFile, photoName, preparePhoto } from './photos';
import { checkpoint, hasUnautosavedChanges, markAutosaveClean } from './autosave';
import { runInSteps, URGENT } from '../util/stepRunner';
import { forgetCard, rememberCard } from './lastCard';
import { askText, confirmBox, toast } from '../ui/project/overlays';
import { log } from '../diag/log';
import { cardComing } from '../diag/startMark';

export { startAutosave, restoreAutosaveIfAny, autosaveNow } from './autosave';
export { formatBytes, sanitizeProjectName } from './zip';

export interface SavedProjectInfo {
  name: string;
  updatedAt: number;
  size: number;
}

// ---------------------------------------------------------------------------
// Backend helpers
// ---------------------------------------------------------------------------

const API = '/api/projects';

export class BackendUnavailableError extends Error {
  constructor(message = 'The local backend is not running.') {
    super(message);
    this.name = 'BackendUnavailableError';
  }
}

async function backendFetch(url: string, init?: RequestInit): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(url, init);
  } catch {
    throw new BackendUnavailableError();
  }
  if (r.ok) return r;
  // Vite's proxy answers 500 with an empty body (or 502-504) when the backend is down.
  const text = await r.text().catch(() => '');
  if (r.status === 502 || r.status === 503 || r.status === 504 || (r.status === 500 && !text.trim())) throw new BackendUnavailableError();
  // A missing route means the backend predates /api/projects: treat as unavailable for listing.
  if (r.status === 404 && url === API) throw new BackendUnavailableError('The backend has no project storage.');
  let detail = text;
  try {
    const j = JSON.parse(text);
    detail = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail ?? j);
  } catch {
    /* plain text */
  }
  throw new Error(`Backend error ${r.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`);
}

const projectUrl = (name: string) => `${API}/${encodeURIComponent(name)}`;
export const projectThumbnailUrl = (name: string, bust?: number) => `${projectUrl(name)}/thumbnail${bust ? `?t=${bust}` : ''}`;

function toInfo(x: unknown): SavedProjectInfo | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const name = typeof o.name === 'string' ? o.name : null;
  if (!name) return null;
  let t = o.updatedAt ?? o.updated_at ?? o.mtime;
  if (typeof t === 'string') t = Date.parse(t);
  let updatedAt = typeof t === 'number' && Number.isFinite(t) ? t : 0;
  if (updatedAt > 0 && updatedAt < 1e11) updatedAt *= 1000; // seconds -> ms
  const size = typeof o.size === 'number' ? o.size : 0;
  return { name: stripProjectExt(name), updatedAt, size };
}

export interface BackendListing {
  available: boolean;
  projects: SavedProjectInfo[];
  error?: string;
}

/** Saved projects on the backend, newest first, plus whether the backend is reachable. */
export async function listBackendProjectsDetailed(): Promise<BackendListing> {
  try {
    const r = await backendFetch(API);
    const j = await r.json();
    const arr: unknown[] = Array.isArray(j) ? j : Array.isArray(j?.projects) ? j.projects : [];
    const projects = arr.map(toInfo).filter((x): x is SavedProjectInfo => !!x);
    projects.sort((a, b) => b.updatedAt - a.updatedAt);
    return { available: true, projects };
  } catch (e) {
    return { available: !(e instanceof BackendUnavailableError), projects: [], error: (e as Error).message };
  }
}

export async function listBackendProjects(): Promise<SavedProjectInfo[]> {
  return (await listBackendProjectsDetailed()).projects;
}

export async function deleteBackendProject(name: string): Promise<void> {
  await backendFetch(projectUrl(name), { method: 'DELETE' });
  const st = useStore.getState();
  if (st.savedName === name) forgetSaved();
  forgetCard(name);
}

// ---------------------------------------------------------------------------
// Building the file
// ---------------------------------------------------------------------------

const busyStack: string[] = [];
function busy(msg: string | null): void {
  if (msg) busyStack.push(msg);
  else busyStack.pop();
  useStore.getState().setUi({ busy: busyStack.length ? busyStack[busyStack.length - 1] : null });
}
function status(msg: string): void {
  useStore.getState().setUi({ status: msg });
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

/**
 * A forced autosave of the card that is about to be replaced (kept as the earlier copy), waiting
 * at most 2 s so opening never hangs on a slow or broken browser storage.
 */
async function checkpointBeforeOpening(): Promise<void> {
  await withTimeout(
    checkpoint('before opening another card', { keepAsEarlier: true }).catch(() => false),
    2000,
  );
}

/** A save waits this long for the small picture of the card; it is added to the saved card when it comes later (`addPicture`). */
const SAVE_WAITS_MS = 4000;
/** (what a piece of the card is drawn with may still be on its way: glitter takes half a minute the first time in a browser) */
const LATE_MS = 120_000;
const LATE = 'late';

/** Small PNG preview of the card (long side ≈ 400 px). Null when the engine can't render (headless / no GL). */
export async function makeThumbnail(project: Project): Promise<Uint8Array | null> {
  const made = await thumbnailWithin(project, 25_000);
  return made === LATE ? null : made;
}

async function thumbnailWithin(project: Project, ms: number): Promise<Uint8Array | null | typeof LATE> {
  let engineRef: { getProject(): Project | null; setProject(p: Project): void } | null = null;
  try {
    // dynamic: saving must keep working even if the render engine fails to load
    const { engine } = await import('../engine/Engine');
    engineRef = engine;
    if (engine.getProject() !== project) engine.setProject(project);
    const long = Math.max(project.canvas.widthPx, project.canvas.heightPx);
    const scale = Math.min(0.25, 400 / long);
    // the first render after opening a card builds every piece (masks, SDFs, fonts) and can take
    // a while on a busy GPU; a save without a thumbnail is still a good save
    const blob = await withTimeout(project.crease ? engine.exportPng(scale, 'final', cutOut(project)) : engine.exportPng(scale), ms);
    if (!blob) {
      log.info('io', `the small picture of the card was not ready after ${ms / 1000} s`);
      return LATE;
    }
    return new Uint8Array(await blob.arrayBuffer());
  } catch (e) {
    console.warn('thumbnail: render failed, saving without a preview', e);
    return null;
  } finally {
    // The viewport only pushes the project into the engine when it changes: if the user kept
    // editing while the preview rendered, hand the engine the live document again (otherwise the
    // viewport would show the saved snapshot until the next edit).
    const live = useStore.getState().project;
    if (engineRef && engineRef.getProject() !== live && engineRef.getProject() === project) engineRef.setProject(live);
  }
}

/**
 * Serialises a project + its asset blobs into .gluesday bytes. Assets the layers reference but
 * whose meta was never added to project.assets are added from the asset store (robustness).
 * `saved` is what the file holds of the live document, for markSaved.
 */
export async function buildProjectZip(project: Project, opts: { thumbnail?: boolean | Uint8Array; waitMs?: number; history?: boolean } = {}): Promise<{ bytes: Uint8Array; missing: string[]; saved: CleanMark<Project>; late: boolean }> {
  // the undo / redo lists are read in the same tick as the card (before any await), so they match it
  const live = useStore.getState();
  const histPast = opts.history === false ? [] : withStepIds(live.past);
  const histFuture = opts.history === false ? [] : withStepIds(live.future);
  const assets: Record<ID, AssetMeta> = { ...project.assets };
  for (const id of referencedAssetIds(project)) {
    if (!assets[id]) {
      const m = getAssetMeta(id);
      if (m) assets[id] = m;
    }
  }
  const missing: string[] = [];
  // (the pictures as blobs: they are read, and cleaned of camera notes, where the file is put together)
  const packed: { id: ID; mime: string; bytes: Blob }[] = [];
  for (const [id, meta] of Object.entries(assets)) {
    const blob = getAssetBlob(id);
    if (!blob) {
      missing.push(meta.name || id);
      continue;
    }
    const mime = meta.mime && meta.mime !== 'application/octet-stream' ? meta.mime : blob.type || 'application/octet-stream';
    // pictures are written without camera notes (they are already kept that way; pack.ts is the last gate)
    packed.push({ id, mime, bytes: blob });
  }
  const doc: Project = assets === project.assets ? project : { ...project, assets };
  const made = opts.thumbnail === false ? null : opts.thumbnail instanceof Uint8Array ? opts.thumbnail : await thumbnailWithin(project, opts.waitMs ?? 25_000);
  const thumb = made === LATE ? null : made;
  // the undo history (history.json): never fatal, a card that cannot carry its history is saved without it
  let extraEntries: ((projectJson: Uint8Array) => Record<string, Uint8Array>) | undefined;
  // whether the file takes redo steps at all (not with history keeping Off): if not, they do not count as unsaved
  let redoInFile = opts.history !== false;
  try {
    const prefs = getHistoryPrefs();
    if (prefs.steps === 0) redoInFile = false;
    const enc = encodeFileHistory(docForWrite(doc), histPast, histFuture, {
      maxSteps: prefs.steps,
      keepRemovedPictures: prefs.keepRemovedPictures,
      packedAssetIds: new Set(packed.map((a) => a.id)),
      missingAssetIds: new Set(Object.keys(assets).filter((id) => !getAssetBlob(id))),
      assetSize: (id) => getAssetBlob(id)?.size ?? null,
      assetMeta: (id) => (getAssetMeta(id) as unknown as HistoryAssetMeta | undefined) ?? null,
      now: Date.now(),
    });
    if (enc) {
      for (const id of enc.extraAssetIds) {
        const blob = getAssetBlob(id);
        const meta = getAssetMeta(id);
        if (!blob || packed.some((a) => a.id === id)) continue;
        const mime = meta?.mime && meta.mime !== 'application/octet-stream' ? meta.mime : blob.type || 'application/octet-stream';
        packed.push({ id, mime, bytes: blob });
      }
      extraEntries = (projectJson) => ({ [HISTORY_FILE_NAME]: enc.finish(projectJson) });
    }
  } catch (e) {
    redoInFile = false;
    log.warn('io', `the undo history was not saved: ${(e as Error).message}`);
  }
  const redo = redoInFile ? live.future : null;
  return { bytes: await packCard(cardParts(doc, packed, thumb, extraEntries)), missing, saved: { project, redo }, late: made === LATE };
}

function triggerDownload(bytes: Uint8Array, fileName: string): void {
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * After a successful save: clear dirty unless the card or its redo list changed while the file was written. Not when
 * another card was opened meanwhile (`still`): the file is right, but the open card is not the one in it.
 */
function finishSaved(saved: CleanMark<Project>, savedName: string | null, still: () => boolean): void {
  if (!still()) return;
  useStore.getState().markSaved(savedName, saved);
  void markAutosaveClean(saved.project);
}

function renameProject(name: string): Project {
  const st = useStore.getState();
  if (st.project.name !== name) st.updateProject((d) => void (d.name = name), { noHistory: true });
  return useStore.getState().project;
}

// ---------------------------------------------------------------------------
// Saving
// ---------------------------------------------------------------------------

let inflight: Promise<void> | null = null;
/** The small picture is being put into the saved card: a save waits for it, so that the older card never lands on the newer one. */
let adding: Promise<void> | null = null;
function once(fn: () => Promise<void>): Promise<void> {
  if (inflight) return inflight;
  inflight = (adding ? adding.then(fn) : fn()).finally(() => {
    inflight = null;
  });
  return inflight;
}

/** The card as the save that runs took it; null while it still asks for a name, and when none runs. */
let taken: Project | null = null;
/** The card as it was last written under its name. */
let written: Project | null = null;
/** For a save of another kind that is asked for while one runs: after it. (While a name is asked for, that question is the answer.) */
function after(fn: () => Promise<void>): Promise<void> {
  if (!inflight) return once(fn);
  return taken ? inflight.catch(() => {}).then(() => after(fn)) : inflight;
}
let again: Promise<void> | null = null;
/**
 * Ctrl+S while a save runs. The one that runs has the card as it was when it began: what was changed since is saved after it, unless it
 * failed (that was said, and the card still counts as not saved) or another card was opened.
 */
function saveAgain(): Promise<void> {
  const from = taken, still = sameCard();
  if (!from || useStore.getState().project === from) return inflight!;
  again ??= inflight!
    .catch(() => {})
    .then(() => {
      again = null;
      const st = useStore.getState();
      return written === from && still() && st.dirty && st.savedName ? saveProject() : undefined;
    });
  return again;
}

/** Ask for a project name (with an overwrite warning for existing backend projects). */
export function askProjectName(title = 'Save card', initial?: string): Promise<string | null> {
  const st = useStore.getState();
  return askText({
    title,
    label: 'Name your card',
    initial: sanitizeProjectName(initial ?? st.savedName ?? st.project.name) || DEFAULT_PROJECT_NAME,
    confirmLabel: 'Save',
    hint: 'Your saved card keeps everything: all photos (also the ones you took off the card), the mood board and the undo history. To give the card to somebody: Save or send ▸ The card itself.',
    existing: async () => (await listBackendProjects()).map((p) => p.name),
    validate: (v) => (sanitizeProjectName(v) ? null : 'Please type a name with some letters or numbers.'),
  }).then((v) => (v == null ? null : sanitizeProjectName(v) || null));
}

/** Says that the card would not open again, and asks whether to keep a copy of it all the same. */
function askTooBig(big: TooBig, savedName: string | null, keep: string): Promise<boolean> {
  const parts = big.largest.map((x) => `${x.name} (${formatBytes(x.bytes)})`).join(', ');
  return confirmBox({
    title: 'This card is too big to open again',
    message: `${big.why}${parts ? ` What takes the most room: ${parts}.` : ''} ${big.advice} ${savedName ? `Your saved card “${savedName}” stays as it was. ` : ''}The card stays open here, not saved. You can keep a copy of it as it is now: all your pictures are in it, but Gluesday cannot open it.`,
    confirmLabel: keep,
    cancelLabel: 'Back to the card',
  });
}

/** Keeps a card that would not open again, if the person wants to: never over a saved card, and the open card stays unsaved. */
async function saveTooBig(clean: string, bytes: Uint8Array, big: TooBig, still: () => boolean): Promise<void> {
  log.warn('io', `“${clean}” is too big to open again (${formatBytes(bytes.length)}): asked before saving`);
  // (without a list of the saved cards there is no telling which name is free: then the copy goes to the downloads)
  const list = await listBackendProjectsDetailed();
  const names = list.error === undefined ? list.projects : null;
  const taken = new Set(names?.map((p) => p.name.toLowerCase()));
  const over = taken.has(clean.toLowerCase());
  busy(null);
  // the question is about the card the save started from: not asked once another card is open
  if (!still() || !(await askTooBig(big, over ? clean : null, names ? 'Keep a copy anyway' : 'Download a copy anyway'))) {
    status(`Not saved: “${clean}” is too big to open again`);
    return;
  }
  busy('Saving…');
  let copy = clean;
  for (let i = 1; taken.has(copy.toLowerCase()); i++) copy = sanitizeProjectName(`${clean.slice(0, 60)} (too big${i > 1 ? ` ${i}` : ''})`);
  try {
    if (!names) throw new BackendUnavailableError();
    await backendFetch(projectUrl(copy), { method: 'PUT', headers: { 'Content-Type': 'application/zip' }, body: bytes as Uint8Array<ArrayBuffer> });
  } catch (e) {
    if (!(e instanceof BackendUnavailableError)) throw e;
    copy = `${copy}${PROJECT_EXT}`;
    triggerDownload(bytes, copy);
  }
  const open = still();
  status(open ? `Kept a copy as “${copy}”; the card itself is not saved` : `Kept a copy as “${copy}”`);
  toast(open ? `Kept a copy as “${copy}”. Gluesday cannot open it, so the card that is open now still counts as not saved.` : `Kept a copy as “${copy}”. Gluesday cannot open it.`, 'warn', 9000);
}

/** Puts the small picture into a card that was saved without it, if it is still that card, as it was saved, here and on the disk. */
async function addPicture(name: string, project: Project, size: number, still: () => boolean): Promise<void> {
  const same = (): boolean => {
    const st = useStore.getState();
    return still() && !inflight && st.project === project && st.savedName === name && !st.dirty;
  };
  const picture = await thumbnailWithin(project, LATE_MS);
  if (!(picture instanceof Uint8Array) || !same()) return;
  adding = (async () => {
    const { bytes } = await buildProjectZip(project, { thumbnail: picture });
    // (saved from another window meanwhile: that one is newer)
    const there = (await listBackendProjectsDetailed()).projects.find((p) => p.name === name);
    if (!same() || there?.size !== size || tooBigToOpen(bytes, project)) return;
    await backendFetch(projectUrl(name), { method: 'PUT', headers: { 'Content-Type': 'application/zip' }, body: bytes as Uint8Array<ArrayBuffer> });
    log.info('io', `the small picture of “${name}” was added`);
  })().catch((e: unknown) => log.warn('io', `the small picture of “${name}” could not be added: ${(e as Error).message}`));
  await adding;
  adding = null;
}

/** Where the older file of an updated card is read and kept (updateCard.ts). */
const olderStore = {
  // (a list that could not be read is an error, not "no saved cards": nothing may be written over then)
  names: async (): Promise<string[]> => {
    const list = await listBackendProjectsDetailed();
    if (!list.available) throw new BackendUnavailableError();
    if (list.error !== undefined) throw new Error(list.error);
    return list.projects.map((p) => p.name);
  },
  read: (name: string): Promise<Uint8Array> => fetchSavedCardBytes(name, { timeoutMs: 30_000 }),
  write: async (name: string, bytes: Uint8Array): Promise<void> => void (await backendFetch(projectUrl(name), { method: 'PUT', headers: { 'Content-Type': 'application/zip' }, body: bytes as Uint8Array<ArrayBuffer> })),
};

async function saveUnder(name: string): Promise<void> {
  const clean = sanitizeProjectName(name);
  if (!clean) throw new Error('Invalid project name');
  const before = useStore.getState().project.name;
  const still = sameCard();
  const snapshot = renameProject(clean);
  taken = snapshot;
  busy('Saving…');
  log.info('io', `saving “${clean}” (${snapshot.layers.length} pieces)`);
  try {
    const { bytes, missing, saved, late } = await buildProjectZip(snapshot, { waitMs: SAVE_WAITS_MS });
    const big = tooBigToOpen(bytes, snapshot);
    if (big) {
      await saveTooBig(clean, bytes, big, still).finally(() => still() && renameProject(before));
      return;
    }
    try {
      const olderKept = await keepOlderFile(clean, snapshot, olderStore);
      await backendFetch(projectUrl(clean), { method: 'PUT', headers: { 'Content-Type': 'application/zip' }, body: bytes as Uint8Array<ArrayBuffer> });
      finishSaved(saved, clean, still);
      if (still()) rememberCard('saved', clean, Date.now());
      written = snapshot;
      log.info('io', `saved “${clean}” (${formatBytes(bytes.length)}${missing.length ? `, ${missing.length} missing picture(s) skipped` : ''})`);
      status(`Saved “${clean}” (${formatBytes(bytes.length)})`);
      toast(missing.length ? `Saved “${clean}” — ${missing.length} missing picture(s) skipped` : `Saved “${clean}”`, missing.length ? 'warn' : 'ok');
      if (olderKept) toast(`The card as it looked before is kept as “${olderKept}”.`, 'ok', 9000);
      if (late) setTimeout(() => void addPicture(clean, snapshot, bytes.length, still), 0);
    } catch (e) {
      if (!(e instanceof BackendUnavailableError)) throw e;
      triggerDownload(bytes, `${clean}${PROJECT_EXT}`);
      // NOT marked saved: the saved card of that name (if any) is older, and a crash now would reopen it as "saved, so
      // nothing was lost". Left unsaved, the autosave keeps this card to restore, and Ctrl+S saves it once the backend
      // is back (crash walk-through 23 Dec).
      log.warn('io', `backend offline: downloaded “${clean}${PROJECT_EXT}” instead of saving (${formatBytes(bytes.length)}); the card stays unsaved in Gluesday`);
      status(`Not saved in the program: downloaded ${clean}${PROJECT_EXT} instead`);
      toast(`The part of Gluesday that keeps saved cards isn’t running, so “${clean}${PROJECT_EXT}” went to your downloads instead. It still counts as not saved here: save it again once Gluesday is restarted. To open the downloaded copy: File ▸ Open project file…`, 'warn', 12_000);
    }
  } catch (e) {
    log.error('io', `save of “${clean}” failed: ${(e as Error).message}`, e);
    status(`Save failed: ${(e as Error).message}`);
    toast(`Save failed: ${(e as Error).message}`, 'error');
    throw e;
  } finally {
    taken = null;
    busy(null);
  }
}

/** The name question of a save: the answer is for the card it was asked for, so none once another card is open. */
async function askNameForThisCard(title: string): Promise<string | null> {
  const still = sameCard();
  const name = await askProjectName(title);
  if (!name || still()) return name;
  const msg = 'Not saved: another card was opened before you chose a name.';
  status(msg);
  toast(msg, 'warn');
  return null;
}

/** Save to the backend under the project's current saved name (asks for a name the first time). */
export function saveProject(): Promise<void> {
  if (inflight) return saveAgain();
  return once(async () => {
    let name = useStore.getState().savedName;
    if (!name) {
      name = await askNameForThisCard('Save card');
      if (!name) return;
    }
    await saveUnder(name).catch(() => {});
  });
}

/** Save under a new name (backend). */
export function saveProjectAs(name: string): Promise<void> {
  return after(() => saveUnder(name));
}

/** Asks for a new name, then saves under it. */
export function saveProjectAsInteractive(): Promise<void> {
  return after(async () => {
    const name = await askNameForThisCard('Save card as…');
    if (name) await saveUnder(name).catch(() => {});
  });
}

/** Download the current project as a .gluesday file (browser download). */
export async function downloadProjectFile(): Promise<void> {
  const st = useStore.getState();
  const snapshot = st.project;
  const still = sameCard();
  const name = sanitizeProjectName(st.savedName ?? snapshot.name) || DEFAULT_PROJECT_NAME;
  busy('Packing card file…');
  try {
    const { bytes, missing, saved } = await buildProjectZip(snapshot);
    const big = tooBigToOpen(bytes, snapshot);
    if (big) {
      busy(null);
      // the question is about the card the download started from: not asked once another card is open
      const keep = still() && (await askTooBig(big, null, 'Download it anyway'));
      if (keep) triggerDownload(bytes, `${name}${PROJECT_EXT}`);
      status(keep ? `Downloaded ${name}${PROJECT_EXT}: too big to open again${still() ? ', the card itself is not saved' : ''}` : `Not downloaded: “${name}” is too big to open again`);
      return;
    }
    triggerDownload(bytes, `${name}${PROJECT_EXT}`);
    finishSaved(saved, st.savedName, still);
    // (a copy of a card that is saved as it is, to give away: the saved one is still the card to go on with)
    if (still() && (st.dirty || !st.savedName)) rememberCard('file', `${name}${PROJECT_EXT}`, Date.now());
    log.info('io', `downloaded “${name}${PROJECT_EXT}” (${formatBytes(bytes.length)}${missing.length ? `, ${missing.length} missing picture(s) skipped` : ''})`);
    status(`Downloaded ${name}${PROJECT_EXT} (${formatBytes(bytes.length)})`);
    if (missing.length) toast(`${missing.length} missing picture(s) were skipped`, 'warn');
  } catch (e) {
    log.error('io', `download of “${name}” failed: ${(e as Error).message}`, e);
    status(`Download failed: ${(e as Error).message}`);
    toast(`Download failed: ${(e as Error).message}`, 'error');
  } finally {
    busy(null);
  }
}

// ---------------------------------------------------------------------------
// Opening
// ---------------------------------------------------------------------------

/** If the current card has unsaved changes, asks whether to throw them away. */
export async function confirmDiscardChanges(action = 'open another card'): Promise<boolean> {
  const st = useStore.getState();
  if (!st.dirty || (allLayers(st.project).length === 0 && Object.keys(st.project.assets).length === 0)) return true;
  return confirmBox({
    title: 'Unsaved changes',
    message: `“${st.project.name}” has changes that are not saved. Do you want to ${action} anyway? (The last autosave is kept until you save.)`,
    confirmLabel: 'Discard changes',
    cancelLabel: 'Keep working',
    danger: true,
  });
}

/** Fits the whole card into the viewport (after opening a card of another size). */
export function fitCardInView(): void {
  const el = typeof document !== 'undefined' ? (document.querySelector('.viewport') as HTMLElement | null) : null;
  const st = useStore.getState();
  if (!el || el.clientWidth < 50) return;
  const { widthPx, heightPx } = st.project.canvas;
  const z = Math.min((el.clientWidth - 80) / widthPx, (el.clientHeight - 80) / heightPx);
  if (!(z > 0)) return;
  st.setUi({ zoom: z, panX: (el.clientWidth - widthPx * z) / 2, panY: (el.clientHeight - heightPx * z) / 2 });
}

const inSteps = async <T>(steps: Generator<void, T>): Promise<T> => (await runInSteps(steps, { urgency: URGENT }).done) as T;

let opening: Promise<unknown> = Promise.resolve();
/**
 * Opens .gluesday / .xmascard bytes: validates, replaces the asset store and the document. One after another, as they were asked for: the
 * last one asked for is the one that stays.
 */
export function openProjectBytes(bytes: Uint8Array, opts: { savedName: string | null; fileName?: string; offset?: number }): Promise<Project> {
  const p = opening.then(() => openInSteps(bytes, opts));
  opening = p.catch(() => undefined);
  return p;
}

async function openInSteps(bytes: Uint8Array, opts: { savedName: string | null; fileName?: string; offset?: number }): Promise<Project> {
  // All that takes time comes first, with pauses or beside the page. The card on the screen, its pictures and the store stay as they are
  // until the new card is ready as a whole.
  const up = await inSteps(unpackSteps(bytes));
  // the open guard (DOC-022): the card the crash note led with, opened again without an explicit offset
  let offset = opts.offset;
  if (offset === undefined) offset = await guardedOffset(up.project.id, up.project.name, () => peekFileHistory(up.raw));
  // a card the user never named (old default 'Christmas card' or new 'My card') takes the file's name
  let renamedFrom: string | null = null;
  if (opts.fileName && isDefaultProjectName(up.project.name)) {
    renamedFrom = up.project.name;
    up.project.name = nameFromFileName(opts.fileName);
  }
  // a card from before pictures were kept without camera notes: they are cut out as it opens, so the next save is clean
  const pictures: [AssetMeta, Blob][] = [];
  for (const [id, a] of up.assets) pictures.push([up.project.assets[id], await pictureOf(a)]);
  // the saved undo history: never blocks opening (reading it does not throw; problems only shorten it)
  const hist = await inSteps(readFileHistorySteps(up.raw, up.project, { renamedFrom, isRegistered: (id) => up.assets.has(id) }));
  for (const x of hist.extraAssets) pictures.push([x.meta as unknown as AssetMeta, await pictureOf(x)]);
  const { whenRimsReady } = await import('../crumple/maps');
  const shifted = shiftHistoryClamped<Project>(hist.past, hist.future, up.project, offset ?? 0);
  // (on the disk before the card is drawn: one that brings the browser down is told at the next start. Before the old card is let go: it
  // keeps its pictures that long)
  await cardComing({ id: shifted.project.id, name: shifted.project.name, layers: shifted.project.layers.length, savedName: opts.savedName, fileName: opts.fileName ?? null, kind: 'open', offset: shifted.offset, past: shifted.past as HistoryEntryV2<Project>[], future: shifted.future });
  // (the card that goes was worked on while the new one was being read: that is kept too)
  if (hasUnautosavedChanges()) await checkpointBeforeOpening();

  clearAssets();
  for (const [meta, blob] of pictures) registerAsset(meta, blob);
  // a crumpled card has its own outline from the first picture (crumple/maps.ts)
  await whenRimsReady();
  const st = useStore.getState();
  // opened "without the last change": not the file's state (that step is in Redo) until the user redoes it
  const saved = shifted.offset !== 0 ? { project: up.project, redo: hist.future } : undefined;
  st.installHistory(shifted.project, { past: shifted.past as HistoryEntryV2<Project>[], future: shifted.future as HistoryEntryV2<Project>[] }, { savedName: opts.savedName, left: hist.left, kind: 'open', fileName: opts.fileName ?? null, offset: shifted.offset, saved });
  st.closeDialog();
  fitCardInView();
  const msg = `Opened “${up.project.name}” — ${up.project.layers.length} piece(s)`;
  log.info('io', `opened “${up.project.name}” (${up.project.layers.length} pieces, ${up.assets.size} pictures, ${formatBytes(bytes.length)})${up.warnings.length ? ` with ${up.warnings.length} problem(s)` : ''}`, up.warnings.length ? { problems: up.warnings.slice(0, 5) } : undefined);
  status(up.warnings.length ? `${msg}; ${up.warnings.length} problem(s): ${up.warnings[0]}` : msg);
  if (up.warnings.length) toast(`Opened with ${up.warnings.length} problem(s): ${up.warnings.slice(0, 2).join(' ')}`, 'warn', 9000);
  return shifted.project;
}

const OPEN_GUARD_WARNED_KEY = 'gluesday.openGuardWarned';
const warnedInMemory = new Set<string>();

/** Whether the open guard already asked about this card + step in this browser session (sessionStorage, memory as a fallback). */
export function openGuardWarned(key: string): boolean {
  if (warnedInMemory.has(key)) return true;
  try {
    const raw = sessionStorage.getItem(OPEN_GUARD_WARNED_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) && list.includes(key);
  } catch {
    return false;
  }
}

function rememberOpenGuardWarned(key: string): void {
  warnedInMemory.add(key);
  try {
    const raw = sessionStorage.getItem(OPEN_GUARD_WARNED_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    const next = (Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []).concat(key).slice(-20);
    sessionStorage.setItem(OPEN_GUARD_WARNED_KEY, JSON.stringify(next));
  } catch {
    /* no storage: the in-memory set still holds it for this page */
  }
}

/**
 * The open guard's question: when the guard is armed for this card and its saved history has a step to leave out, asks
 * "Open without the last change?" and returns the offset to open at (the redo list keeps the step). 0 / undefined = as saved.
 */
async function guardedOffset(card: string, name: string, summary: () => RecoverySummary | null): Promise<number | undefined> {
  const g = takeOpenGuard(card);
  if (!g) return undefined;
  const plan = planCrashRestore(g.marker, summary(), g.ctx);
  if (!plan.without) return undefined;
  // once per session (DOC-022): the same card and step is not asked about twice
  const warnKey = `${card}|${g.marker.head.id}|${g.marker.did.t}`;
  if (openGuardWarned(warnKey)) return undefined;
  rememberOpenGuardWarned(warnKey);
  const what = plan.without.label ? ` The change was “${plan.without.label}”.` : '';
  const yes = await confirmBox({
    title: 'Open without the last change?',
    message: `Gluesday closed unexpectedly while “${name}” was open.${what} Open it without that change? The change stays in Redo.`,
    confirmLabel: 'Open without the last change',
    cancelLabel: 'Open as saved',
  });
  log.info('io', `open guard for “${name}”: ${yes ? 'opened without the last change' : 'opened as saved'}`);
  return yes ? plan.without.offset : 0;
}

/** Fetches a saved card's file without the busy overlay (the crash note's peek); rejects after `timeoutMs`. */
export async function fetchSavedCardBytes(name: string, opts: { timeoutMs?: number } = {}): Promise<Uint8Array> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? SAVED_CARD_PEEK_TIMEOUT_MS);
  try {
    const r = await backendFetch(projectUrl(name), { signal: ctrl.signal });
    return new Uint8Array(await r.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

/** The card in a file and its pictures, as opening it would have them, without opening it (project/openAhead.ts). */
export async function cardForBuilding(bytes: Uint8Array): Promise<{ project: Project; pictures: [AssetMeta, Blob][] }> {
  const { project, assets } = await inSteps(unpackSteps(bytes)), pictures: [AssetMeta, Blob][] = [];
  for (const [id, a] of assets) if (a.mime.startsWith('image/')) pictures.push([project.assets[id], await pictureOf(a)]);
  return { project, pictures };
}

/** A picture out of a card file, as the asset store keeps it. */
const pictureOf = async (a: { mime: string; bytes: Uint8Array }): Promise<Blob> => new Blob([(await cleanedBeside(a.bytes)) as Uint8Array<ArrayBuffer>], { type: a.mime });

/** The step list of a saved card's bytes without decoding any snapshot (null: no readable history, or not a card). */
export function peekCardHistory(bytes: Uint8Array): RecoverySummary | null {
  try {
    return peekFileHistory(unpackProject(bytes).raw);
  } catch {
    return null;
  }
}

/** Open a .gluesday / .xmascard file chosen by the user. Asks first if the current card has unsaved changes. */
export async function openProjectFile(file: File, opts: { skipConfirm?: boolean } = {}): Promise<void> {
  if (!opts.skipConfirm && !(await confirmDiscardChanges())) return;
  log.info('io', `opening the file “${file.name}” (${formatBytes(file.size)})`);
  await checkpointBeforeOpening();
  busy('Opening card…');
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    await openProjectBytes(bytes, { savedName: null, fileName: file.name });
    rememberCard('file', file.name, file.lastModified);
  } catch (e) {
    const msg = e instanceof ProjectFileError ? e.message : `Could not open ${file.name}: ${(e as Error).message}`;
    log.error('io', `opening “${file.name}” failed: ${msg}`, e);
    status(msg);
    toast(msg, 'error', 9000);
    throw e;
  } finally {
    busy(null);
  }
}

/** Shows the OS file picker for a .gluesday (or older .xmascard) file and opens it. */
export function pickAndOpenProjectFile(): Promise<void> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = PROJECT_FILE_ACCEPT;
    input.onchange = () => {
      const f = input.files?.[0];
      if (f) openProjectFile(f).then(resolve, () => resolve());
      else resolve();
    };
    input.click();
  });
}

export async function loadProjectFromBackend(name: string, opts: { skipConfirm?: boolean; offset?: number; bytes?: Uint8Array } = {}): Promise<void> {
  if (!opts.skipConfirm && !(await confirmDiscardChanges())) return;
  log.info('io', `opening the saved card “${name}”`);
  await checkpointBeforeOpening();
  busy(`Opening “${name}”…`);
  try {
    const bytes = opts.bytes ?? new Uint8Array(await (await backendFetch(projectUrl(name))).arrayBuffer());
    // fileName: a never-named card (e.g. an old "Christmas card" .xmascard copied into projects\) takes its file's name
    await openProjectBytes(bytes, { savedName: name, fileName: `${name}${PROJECT_EXT}`, offset: opts.offset });
    rememberCard('saved', name);
  } catch (e) {
    const msg = e instanceof BackendUnavailableError ? 'The part of Gluesday that keeps saved cards isn’t running. Restart Gluesday, or use File ▸ Open project file… for a downloaded card.' : `Could not open “${name}”: ${(e as Error).message}`;
    log.error('io', `opening the saved card “${name}” failed: ${msg}`, e);
    status(msg);
    toast(msg, 'error', 9000);
    throw e;
  } finally {
    busy(null);
  }
}

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

/**
 * Import photos (files from a picker, drag&drop or paste) as source assets of the project.
 * Returns their metas. Callers usually open the cutting mat on the first one.
 * A dropped project file (.gluesday / .xmascard) is opened as a project instead.
 */
export async function importPhotos(files: File[]): Promise<AssetMeta[]> {
  const list = [...files];
  const proj = list.find(isProjectFile);
  if (proj) {
    await openProjectFile(proj).catch(() => {});
    return [];
  }
  const out: AssetMeta[] = [];
  const problems: string[] = [];
  const images = list.filter((f) => isImageFile(f) || isHeic(f));
  const skipped = list.length - images.length;
  if (!images.length) {
    if (skipped) toast(`Nothing to import — ${skipped === 1 ? 'that file is' : 'those files are'} not a picture.`, 'warn');
    return out;
  }
  // big photos are decoded and downscaled now: keep what is there first
  void checkpoint(`before importing ${images.length} photo(s)`);
  log.info('io', `importing ${images.length} photo(s)`, { sizes: images.slice(0, 10).map((f) => formatBytes(f.size)) });
  busy(images.length > 1 ? `Importing ${images.length} photos…` : 'Importing photo…');
  // the photos belong to the card they were dropped on
  const still = sameCard();
  try {
    for (const f of images) {
      if (!still()) break;
      try {
        const blob = await preparePhoto(f);
        if (!still()) break;
        out.push(await putAsset(blob, 'source', photoName(f.name)));
      } catch (e) {
        problems.push(`${f.name || 'pasted image'}: ${(e as Error).message}`);
      }
    }
  } finally {
    busy(null);
  }
  if (!still()) {
    log.info('io', `${images.length} photo(s) not imported: another card was opened meanwhile`);
    toast('The photos were not added: another card was opened before they were ready.', 'warn', 9000);
    return [];
  }
  if (out.length) {
    useStore.getState().updateProject(
      (d) => {
        for (const m of out) d.assets[m.id] = m;
      },
      { label: out.length > 1 ? `Import ${out.length} photos` : 'Import photo' },
    );
    status(out.length > 1 ? `Imported ${out.length} photos` : `Imported “${out[0].name}” (${out[0].width}×${out[0].height})`);
    log.info('io', `imported ${out.length} photo(s)`, { sizes: out.slice(0, 10).map((m) => `${m.width}x${m.height}`) });
  }
  if (problems.length) {
    log.warn('io', `${problems.length} photo(s) could not be imported`, { problems: problems.slice(0, 5) });
    toast(problems.join(' · '), 'error', 9000);
  }
  if (skipped) toast(`${skipped} file(s) skipped (not pictures).`, 'warn');
  return out;
}
