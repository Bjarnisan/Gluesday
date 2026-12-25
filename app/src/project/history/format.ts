/**
 * Undo history in the .gluesday file and the autosave: formats, constants, shared types and the
 * small pure helpers every history module uses (hashes, sizes, history.json text, step metas).
 *
 * Split from the design contract (historydesign/designer/contract.ts, revision 2): names and
 * semantics are kept. DOM-free and project-field-agnostic: the codec only knows that arrays whose
 * elements all carry a unique string `id` are matched by id.
 *
 * Store semantics this relies on (state/store.ts):
 *   past[i].project   = the state BEFORE step past[i]; the state after it is past[i+1].project or,
 *                       for the top entry, the current project
 *   future[j].project = the state AFTER step future[j]
 * Offsets: 0 = a given state, -n = n undos from it, +n = n redos from it.
 */

import { MAX_JSON_DEPTH, nestedDeeperThan } from '../limits';

// ===========================================================================
// Constants
// ===========================================================================

/** In-memory undo depth (store.ts MAX_HISTORY, unchanged). Also the most steps decoded per side. */
export const MAX_HISTORY = 150;

/** Zip entry holding the saved history. Never `…/project.json` (the reader's folder fallback would open it as the card). */
export const HISTORY_FILE_NAME = 'history.json';
export const HISTORY_FORMAT = 'gluesday-history';
/** history.json `v`. A reader that finds a higher v ignores the history (the card still opens). project.json `version` stays 1. */
export const HISTORY_VERSION = 1;

/** localStorage key of the "Saved cards keep" preference: '0' | '20' | '50' | '150'. */
export const FILE_HISTORY_PREF_KEY = 'gluesday.historyInFile';
export const FILE_HISTORY_STEP_CHOICES: readonly number[] = [0, 20, 50, 150];
/** Owner answer 19 Dec 2026 (docs/DECISIONS.md, history-steps): the last 150 undo steps (and up to 150 redo steps) go into saved cards by default. */
export const DEFAULT_FILE_HISTORY_STEPS = 150;
/**
 * localStorage key of the opt-in "Also keep photos you removed" ('1' = on). Default OFF: a saved
 * file never carries a picture the card itself no longer has, unless the user turned this on.
 * The redo side never carries such pictures, whatever this says.
 */
export const FILE_HISTORY_KEEP_REMOVED_PREF_KEY = 'gluesday.historyKeepsRemovedPhotos';
export const DEFAULT_FILE_HISTORY_KEEP_REMOVED = false;

/**
 * Write cap: the raw UTF-8 size of history.json. Older steps are left out beyond it, oldest first (undo in the open session is
 * never trimmed by it). Owner answer history-steps (default 150 steps): 4 MB, was 1 MB. Measured: 150 ordinary steps on the
 * heavy demo card are 48 KB raw (10 KB deflated), so only bulky steps (a long lettering edited again and again, about 52 KB
 * each) ever reach it: at 1 MB those kept 19 steps, at 4 MB they keep about 76. It matches AUTOSAVE_HISTORY_MAX_BYTES and is
 * far under FILE_HISTORY_READ_MAX_BYTES (16 MiB). The text repeats heavily, so the deflated file grows by a fraction of it.
 */
export const FILE_HISTORY_MAX_JSON_BYTES = 4_000_000;
/** Read cap: a bigger history.json is not parsed (checked before inflating, and again on the text). */
export const FILE_HISTORY_READ_MAX_BYTES = 16 * 1024 * 1024;
/** Removed photos kept for undo (only with the opt-in, undo side only): at most this many bytes per file. */
export const FILE_HISTORY_PICTURE_BUDGET_BYTES = 8 * 1024 * 1024;
/** Pictures only the autosave's history needs (local only; protects the browser storage quota). */
export const AUTOSAVE_HISTORY_PICTURE_BUDGET_BYTES = 64 * 1024 * 1024;
/** The autosave record's history: at most this many step-JSON bytes (long lettering edits). */
export const AUTOSAVE_HISTORY_MAX_BYTES = 4_000_000;

/** Reader limits for untrusted history (file or record). */
export const MAX_STEPS_PER_SIDE_DECODE = MAX_HISTORY;
export const MAX_DIFF_DEPTH = 64;
export const MAX_DECODE_NODES_PER_STEP = 500_000;
export const MAX_LABEL_CHARS = 200;
export const MAX_INDEX_LENGTH = 10_000_000;
export const STEP_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
/**
 * Restoring stops after this much WORK, never after some time: a computer that was busy for a moment must not cost anybody
 * their steps. One unit is one piece looked at; a piece that changed and is read anew counts RESTORE_NEW_PIECE_UNITS.
 * Nothing Gluesday writes comes near it: the 4 MB of steps in a file hold at most about 115,000 changed pieces (35 bytes
 * each, 2.9 million units). So only a damaged or made-up file meets this limit.
 */
export const RESTORE_WORK_MAX = 4_000_000;
export const RESTORE_NEW_PIECE_UNITS = 25;
/** The only object key the codec refuses (it would set a prototype through plain assignment). */
export const FORBIDDEN_KEY = '__proto__';

/** Same window as diag/session.ts CRASH_LOOP_MS: a crash this soon after loading a card (restore OR open) blames the card. */
export const CRASH_LOOP_MS = 90_000;
/** A last action this close to the crash may be its cause; older ones are mentioned but not recommended. */
export const RECENT_CHANGE_MS = 60_000;
/** The crash note fetches the saved card to read its history; after this it falls back to "Open it again". */
export const SAVED_CARD_PEEK_TIMEOUT_MS = 4_000;

/** Acceptance gates for the review stage (design.md section 10). Times are main-thread ms. */
export const GATES = {
  /** history.json, deflated, for 50 steps, on the demo / empty / heavy measurement cards. */
  fileHistoryDeflatedMaxBytes50: 16 * 1024,
  /** … and for 150 steps. */
  fileHistoryDeflatedMaxBytes150: 48 * 1024,
  /** File growth caused by history (default settings: no removed photos), relative to the file without history. */
  fileGrowthMaxRatioWithoutPictures: 0.02,
  /** Save: capture + diff + stringify + trimming for 150 steps on the heavy card (deflate is in zipSync). */
  saveEncodeMaxMs150Heavy: 20,
  /** Open: parse + decode + normalize + reshare, heavy card. */
  openRestoreMaxMs50Heavy: 120,
  openRestoreMaxMs150Heavy: 300,
  /** Autosave: extra main-thread time per write with 150 steps (median of 10 writes, heavy card). */
  autosaveExtraMaxMsMedian150Heavy: 5,
  /** Autosave record history, step-JSON bytes (enforced by trimming). */
  autosaveHistoryMaxBytes: AUTOSAVE_HISTORY_MAX_BYTES,
  /** Distinct objects of all restored snapshots vs. the same history built in-session (sharing rebuilt). */
  distinctObjectsMaxRatioAfterRestore: 1.2,
  /** Extra cost of a history push (id + timestamp), per edit. */
  pushOverheadMaxMicros: 20,
  /** Session step-marker write (localStorage read-modify-write), per step. */
  markerWriteMaxMicros: 100,
  /** Crash note, saved card: GET + unzip + parse history metas, heavy card. */
  savedCardPeekMaxMsHeavy: 500,
} as const;

// ===========================================================================
// Formats
// ===========================================================================

/** What the user did last (session marker). Forget-the-history is written as 'load'. */
export type StepAction = 'edit' | 'undo' | 'redo' | 'jump' | 'load';
/** How the current card got into the editor (store `loaded.kind`). */
export type LoadKind = 'new' | 'open' | 'restore' | 'demo';

export interface StepMeta {
  /** Stable step id, minted at push (`newId('h_')`), kept through undo / redo / save / reopen. */
  id: string;
  /** The undo label as today ("Move", "Add Star", "Style: Zine"). May contain user content. */
  label: string;
  /** Wall-clock ms when the step was made (its first edit; coalesced gestures keep the start). 0 = unknown. */
  at: number;
}

/** store.ts HistoryEntry after this change (P = Project). */
export interface HistoryEntryV2<P> extends StepMeta {
  project: P;
}

/** Object node: s = keys set to new values, x = keys removed, c = keys changed (child nodes). */
export interface ObjNode {
  t?: undefined;
  s?: Record<string, unknown>;
  x?: string[];
  c?: Record<string, DiffNode>;
}
/** Array whose elements all have unique string ids (layers, rig fills): k = new id order (only if order or membership changed). */
export interface KeyedNode {
  t: 'k';
  k?: string[];
  s?: Record<string, unknown>;
  c?: Record<string, DiffNode>;
}
/** Array that only grew at the end, with the old elements unchanged: v = the appended elements. */
export interface AppendNode {
  t: 'a';
  v: unknown[];
}
/** Any other array, by index: n = new length (if changed). */
export interface IndexNode {
  t: 'i';
  n?: number;
  s?: Record<string, unknown>;
  c?: Record<string, DiffNode>;
}
/** Whole replacement (root, or where the types differ). */
export interface ReplaceNode {
  r: unknown;
}
export type DiffNode = ObjNode | KeyedNode | AppendNode | IndexNode | ReplaceNode;

/** One step as stored. `d` turns the neighbour nearer to the current state into this step's state (null = identical). */
export interface StepRecord extends StepMeta {
  d: DiffNode | null;
}

/** Identifies the exact project.json bytes the history was diffed from. */
export interface HistoryBase {
  len: number;
  /** FNV-1a 32 of the project.json bytes, 8 hex digits. */
  fnv: string;
  /** djb2-xor 32 of the same bytes, 8 hex digits. */
  djb: string;
  /** For logs and humans only (the hash decides). */
  id: string;
  updatedAt: number;
}

/** Meta of a picture only the history needs (a subset of model AssetMeta; unknown fields are kept). */
export interface HistoryAssetMeta {
  id: string;
  mime: string;
  name: string;
  [k: string]: unknown;
}

export type TrimReason = 'steps' | 'bytes' | 'pictures' | 'missing-picture' | 'unreadable' | 'work';
export const TRIM_REASONS: readonly TrimReason[] = ['steps', 'bytes', 'pictures', 'missing-picture', 'unreadable', 'work'];

export interface HistoryLeftOut {
  undo: number;
  redo: number;
  reason: TrimReason | null;
}

/**
 * history.json inside the .gluesday zip (deflate level 6).
 *   undo[0] = the most recent step (store past top); undo[i].d turns S_i into S_{i+1}, S_0 = project.json,
 *            S_{i+1} = the state BEFORE step undo[i]
 *   redo[0] = store future[0]; redo[j].d turns R_j into R_{j+1}, R_0 = project.json, R_{j+1} = the state AFTER step redo[j]
 * Pictures only the history needs (removed photos, with the opt-in) are written like any other
 * asset, as assets/<id>.<ext>, and listed in `assets`.
 */
export interface HistoryFileV1 {
  format: typeof HISTORY_FORMAT;
  v: 1;
  base: HistoryBase;
  writtenAt: number;
  /** Build id of the app that wrote it (diag/buildInfo), for the log. */
  build?: string;
  undo: StepRecord[];
  redo: StepRecord[];
  assets: Record<string, HistoryAssetMeta>;
  /** Steps that existed in the editor but were not written, and why. */
  left?: HistoryLeftOut;
}

/**
 * AutosaveRecord.history (IndexedDB; structured clone, not JSON). Same chain as the file, with
 * base = record.project. Absent in old records and in clean records. The record keeps `v: 1`.
 */
export interface AutosaveHistoryV1 {
  v: 1;
  undo: StepRecord[];
  redo: StepRecord[];
  left?: HistoryLeftOut;
}

/**
 * SessionRecord.step (localStorage marker, diag/session.ts; written by diag/stepMarker.ts).
 * Written synchronously whenever the history head, the redo head, `loaded` or `nav` changes.
 */
export interface MarkerStep {
  /** project.id of the card it belongs to. */
  card: string;
  /** The card's name (the crash note names it; session.project may still describe the previous card). */
  name: string;
  /** Where the card is saved in the projects folder (store savedName), else null. */
  savedName: string | null;
  /** The file it was opened from (Open file…), when not saved in the projects folder; else null. */
  fileName: string | null;
  /** The card differed from what was last saved or opened (store dirty). Absent in older markers: not known. */
  unsaved?: boolean;
  /** The newest step contained in the editor's state (past top), or id null when past is empty. */
  head: { id: string | null; label: string | null; at: number | null; depth: number; redo: number };
  /**
   * What the user did last. label: the new step (edit), the undone step (undo), the redone step
   * (redo), the step jumped to (jump), null (load). from: the head id BEFORE the action (null =
   * the origin; absent = unknown, then nothing is guessed for undo / jump).
   */
  did: { action: StepAction; label: string | null; t: number; from?: string | null };
  /** The last load: its kind, when, the offset it was opened / restored at, and how many steps it brought. */
  load: { kind: LoadKind; t: number; offset: number; steps: number } | null;
}

/** A place in the history: the origin (state before the oldest kept step) or "after step X". */
export type HistoryTarget = { kind: 'origin' } | { kind: 'after'; stepId: string };

/** One row of the Edit → History list and the crash note's "Go back further…" list (newest first). */
export interface HistoryRow {
  key: string;
  /** Jump distance from the current state: 0 = current, -n = n undos, +n = n redos. */
  offset: number;
  label: string;
  at: number | null;
  state: 'undone' | 'current' | 'done' | 'origin';
}

/** Steps of a recovery record OR a saved file, read without decoding snapshots. */
export interface RecoverySummary {
  /** project.id of the record's / file's card. */
  card: string;
  /** When the record was written (autosave savedAt) / the file was written (history.writtenAt, else 0). */
  savedAt: number;
  /** The session that wrote the record (absent for files and older records). */
  session?: string;
  /** Nearest first (undo[0] = the newest step). */
  undo: StepMeta[];
  /** Nearest first. */
  redo: StepMeta[];
  /** Steps that were left out when it was written (a trimmed history: its origin is not the user's origin). */
  left?: HistoryLeftOut;
}

/** What the crash note leads with (pure decision: crashSubject). */
export type CrashSubject =
  /** The autosave record ('recovery') is the card the user was working on. */
  | { kind: 'record' }
  /** A card saved in the projects folder: fetch it, plan against its saved history. card null = unknown id (older marker). */
  | { kind: 'saved'; card: string | null; savedName: string; name: string }
  /** A card opened from a file on disk: Gluesday can't reopen it; [Choose the file…] + the open guard. */
  | { kind: 'file'; card: string; fileName: string; name: string; steps: number }
  | { kind: 'none' };

export interface CrashContext {
  /** diag/session.ts isCrashLoop: crashed < 90 s after restoring an autosave. */
  loop: boolean;
  /** CrashReport.stoppedAt. */
  stoppedAt: number;
  /** 'render' when the error boundary marked the crash (session.crashedAt set), else 'process'. */
  crashKind: 'render' | 'process';
}

/**
 * Which state "without the last change" is: always the state BEFORE the user's last action.
 *   last-change  after an edit or a redo: one step back
 *   step-back    right after loading (open / restore): one step back from what was loaded
 *   before-undo  after an undo: as it was before the undo (the undone step comes back)
 *   before-jump  after a jump in the History list: as it was before the jump
 */
export type WithoutKind = 'last-change' | 'step-back' | 'before-undo' | 'before-jump';

/** What the crash note offers (pure decision, see planCrashRestore). Offsets are relative to the summary's own state. */
export interface CrashRestorePlan {
  /** [Restore my card] / [Open it again] at this offset: where the user really was (0 = as autosaved / as saved). */
  restoreOffset: number;
  /** [… without the last change]: null = not offered. label/at: the step that is left out (or comes back, for undo). */
  without: { offset: number; kind: WithoutKind; label: string | null; at: number | null } | null;
  /** The user's last action happened after the record / file was written (time test). */
  lastNotAutosaved: { action: StepAction; label: string | null; at: number } | null;
  /** What the user did last (the note's "The last thing you did was …"). */
  last: { action: StepAction; label: string | null; t: number } | null;
  /** The last action was ≤ RECENT_CHANGE_MS before the crash. */
  recent: boolean;
  /** The last action was loading this card (open / restore), < CRASH_LOOP_MS before the crash. */
  justLoaded: boolean;
  /** Lead with "without": a crash loop, a crash right after loading, or a render error right after the action. */
  recommendWithout: boolean;
  /** "Go back further…" is offered. */
  canChoose: boolean;
  /** The marker belonged to this card and its step was found in the summary. */
  markerMatched: boolean;
}

/** ui/diag/types.ts additions (role H3b). CrashNoteInfo gains `steps?: CrashNoteSteps | null`. */
export interface CrashNoteSteps {
  /** 'record': restore the autosave; 'saved': open the saved card; 'file': choose the file again. */
  subject: 'record' | 'saved' | 'file';
  /** The card the note leads with. */
  cardName: string;
  /** 'file' subject: the file name to choose again. */
  fileName?: string | null;
  /** 'saved' / 'file': the card file has saved steps (else it can only open as saved). */
  hasSavedSteps: boolean;
  last: CrashRestorePlan['last'];
  lastNotAutosaved: CrashRestorePlan['lastNotAutosaved'];
  without: { kind: WithoutKind; label: string | null; at: number | null } | null;
  recent: boolean;
  justLoaded: boolean;
  /** ms between the load and the crash (justLoaded), for "4 seconds after opening". */
  loadedAgoMs: number | null;
  recommendWithout: boolean;
  canChoose: boolean;
  /** An unsaved autosave of ANOTHER card (or an older one) is also available: "Restore the unsaved “X” instead". */
  alsoRecord: { name: string; savedAt: number } | null;
}
/** CrashNoteChoice after this change (the old five stay). */
export type CrashNoteChoiceV2 =
  | 'restore'
  | 'restore-earlier'
  | 'fresh'
  | 'discard'
  | 'reopen-saved'
  | 'restore-without-last'
  | 'choose-step'
  | 'open-without-last'
  | 'open-choose-step'
  | 'choose-file';

// ===========================================================================
// APIs per role (interfaces; the implementations live in the app)
// ===========================================================================

/** One redo step as far as the clean rule cares: which step, and the card it leads to. */
export interface RedoStep<P> {
  id?: string;
  project: P;
}

/** The state that equals the saved / opened file: the project identity AND the whole redo list. */
export interface CleanMark<P> {
  project: P;
  /** The redo list (nearest first) when the file was saved / opened. null = the file keeps no redo steps: not compared. */
  redo: readonly RedoStep<P>[] | null;
}

/** state/store.ts (role H2). P = Project. */
export interface StoreHistoryApi<P> {
  past: HistoryEntryV2<P>[];
  future: HistoryEntryV2<P>[];
  /** Bumped by setProject and installHistory: "a card was just loaded" (styleFollow, History panel divider, marker). */
  loaded: { seq: number; at: number; kind: LoadKind; fileName: string | null; offset: number; left: HistoryLeftOut | null };
  /** Bumped by undo / redo / jumpBy / jumpTo / clearHistory and by loads: project changes that are not edits. */
  nav: { seq: number; action: Exclude<StepAction, 'edit'>; at: number };
  /** null = unknown (a restored autosave, a new card that was never saved). dirty = !isCleanState(...). */
  clean: CleanMark<P> | null;
  setProject(p: P, opts?: { savedName?: string | null; resetHistory?: boolean; kind?: LoadKind; fileName?: string | null }): void;
  installHistory(
    p: P,
    h: { past: HistoryEntryV2<P>[]; future: HistoryEntryV2<P>[] },
    opts: { savedName: string | null; fileName: string | null; kind: LoadKind; clean: CleanMark<P> | null; offset: number; left: HistoryLeftOut | null },
  ): void;
  jumpBy(offset: number): boolean;
  jumpTo(target: HistoryTarget): boolean;
  clearHistory(): void;
  renameInHistory(fromName: string, toName: string): void;
  markClean(project: P): void;
}

/** project/zip.ts (role H3a): generic hooks, zip.ts never learns about history. */
export interface ZipHooks {
  /** packProject(project, assets, thumbnail?, extra?): extra receives the exact project.json bytes it wrote and returns more entries (deflate 6). */
  extraEntries?: (projectJson: Uint8Array) => Record<string, Uint8Array>;
}

/** UnpackedProject.raw (role H3a): the rest of the file. A picture is unpacked when it is asked for. */
export interface UnpackedRaw {
  prefix: string;
  /** The project.json bytes exactly as stored (before BOM stripping). */
  projectJson: Uint8Array;
  /** BOM-stripped text (the history decoder re-parses it: normalizeProject may share objects with its input). */
  projectJsonText: string;
  entry(path: string): Uint8Array | null;
  /** assets/<id>.<ext> by id (any id, listed in project.assets or not). */
  assetFile(id: string): { ext: string; bytes: Uint8Array } | null;
  /** Entries that are neither project.json nor assets/* and were NOT inflated because originalSize > FILE_HISTORY_READ_MAX_BYTES. */
  skipped: string[];
}

export interface FileEncodeOptions {
  /** Preference value (0 = do not write history). Applies to undo and redo separately. */
  maxSteps: number;
  /** Opt-in: the undo side may carry pictures the card no longer has (removed photos). The redo side never does. */
  keepRemovedPictures: boolean;
  maxJsonBytes?: number;
  pictureBudget?: number;
  /** Asset ids the card's own save packs (project.assets ∪ referenced, with a blob). */
  packedAssetIds: ReadonlySet<string>;
  /** Asset ids the card's own save reports missing (a snapshot needing them is no worse than the card). */
  missingAssetIds: ReadonlySet<string>;
  /** Blob size (assetStore), null = no blob in memory. */
  assetSize(id: string): number | null;
  /** Meta for a history-only picture: from the newest kept snapshot that lists it, else assetStore. */
  assetMeta(id: string): HistoryAssetMeta | null;
  build?: string;
  cache?: DiffCache | null;
  now: number;
}
export interface FileEncodeResult {
  /** Called by packProject's extra hook with the exact project.json bytes: returns history.json bytes. */
  finish(projectJson: Uint8Array): Uint8Array;
  /** History-only picture ids io.ts must pack as assets/<id>.<ext> (empty unless keepRemovedPictures). */
  extraAssetIds: string[];
  extraPictureBytes: number;
  kept: { undo: number; redo: number };
  left: HistoryLeftOut;
  jsonBytes: number;
  ms: number;
}

/** project/history/file.ts (role H1). */
export interface FileHistoryApi<P> {
  encodeFileHistory(doc: P, past: readonly HistoryEntryV2<P>[], future: readonly HistoryEntryV2<P>[], opts: FileEncodeOptions): FileEncodeResult | null;
  readFileHistory(
    raw: UnpackedRaw,
    main: P,
    opts: { renamedFrom: string | null; isRegistered(id: string): boolean },
  ): {
    past: HistoryEntryV2<P>[];
    future: HistoryEntryV2<P>[];
    extraAssets: { meta: HistoryAssetMeta; mime: string; bytes: Uint8Array }[];
    problems: string[];
    left: HistoryLeftOut;
    writtenAt: number;
  };
  peekFileHistory(raw: UnpackedRaw): RecoverySummary | null;
}

/** project/history/record.ts (role H1), used by autosave.ts (role H3b). */
export interface RecordHistoryApi<P> {
  encodeRecordHistory(
    project: P,
    past: readonly HistoryEntryV2<P>[],
    future: readonly HistoryEntryV2<P>[],
    deps: { assetSize(id: string): number | null },
  ): { history: AutosaveHistoryV1 | undefined; assetIds: string[]; ms: number };
  summarizeRecordHistory(rec: { project: P; history?: unknown; savedAt: number; session?: string }): RecoverySummary | null;
  restoreRecordHistory(
    rec: { project: P; history?: unknown },
    offset: number,
    deps: { isRegistered(id: string): boolean },
  ): { project: P; past: HistoryEntryV2<P>[]; future: HistoryEntryV2<P>[]; problems: string[]; offset: number; clamped: boolean; left: HistoryLeftOut };
}

/** project/io.ts additions (role H3a). Existing exports keep their signatures (new options are optional). */
export interface IoHistoryApi<P> {
  fetchSavedCardBytes(name: string, opts?: { timeoutMs?: number }): Promise<Uint8Array>;
  peekCardHistory(bytes: Uint8Array): RecoverySummary | null;
  loadProjectFromBackend(name: string, opts?: { skipConfirm?: boolean; offset?: number; bytes?: Uint8Array }): Promise<void>;
  openProjectBytes(bytes: Uint8Array, opts: { savedName: string | null; fileName?: string; offset?: number }): Promise<P>;
  downloadProjectFile(opts?: { withHistory?: boolean }): Promise<void>;
}

/** project/autosave.ts additions (role H3b). Existing exports keep their signatures. */
export interface AutosaveApiAdditions {
  getRecoveryHistory(which: 'recovery' | 'recovery-prev'): Promise<RecoverySummary | null>;
  restoreRecoveryNow(which?: 'recovery' | 'recovery-prev', opts?: { offset?: number }): Promise<boolean>;
}

/** ui/history (role H2) and the crash step picker (role H3b uses H2's HistoryList). */
export interface HistoryUiApi {
  toggleHistoryPanel(open?: boolean): void;
  isHistoryPanelOpen(): boolean;
  pickRecoveryStep(rows: HistoryRow[], opts: { cardName: string; confirmLabel: string; tags?: Record<string, string> }): Promise<number | null>;
}

// ===========================================================================
// Types of the pure core (diff.ts, restore.ts, trim.ts)
// ===========================================================================

export type Obj = Record<string, unknown>;

/** Cache of diffs keyed by the FAR state, remembering which NEAR state it was diffed from (only new neighbours cost a diff). */
export type DiffCache = WeakMap<object, { near: unknown; d: DiffNode | null }>;

/** Step-JSON byte sizes cached per diff object (the autosave's byte cap without re-stringifying every write). */
export type StepByteCache = WeakMap<object, number>;

export interface EncodedSides {
  undo: StepRecord[];
  redo: StepRecord[];
  /** Why a side ended early (an unencodable step, e.g. a "__proto__" key or absurd nesting), else null. Never thrown. */
  stopped: { undo: string | null; redo: string | null };
}

export interface RestoreDeps<P> {
  /** zip.ts normalizeProject (migrations for every snapshot; it builds fresh objects). */
  normalize(raw: unknown, warnings: string[]): P;
  /** Usually pinRawSnapshot with the main card's raw id and zip.ts LAYER_KINDS. */
  pin(raw: unknown): { raw: Obj } | { problem: string };
  /** Per-snapshot fix-ups that the main card got at open (makeOpenRenameFixup: only when the main card was renamed). */
  fixup?(snap: P, main: P): P;
  /** Last check of a migrated snapshot: makePictureCheck(...). A problem ends the side here. */
  check?(snap: P): string | null;
  newStepId(): string;
  /** Tests only: another limit than RESTORE_WORK_MAX. */
  maxWork?: number;
}

export interface RestoredHistory<P> {
  /** Store order: oldest first. */
  past: HistoryEntryV2<P>[];
  /** Store order: nearest first. */
  future: HistoryEntryV2<P>[];
  problems: string[];
  warnings: string[];
  left: HistoryLeftOut;
}

export interface TrimStep {
  /** UTF-8 bytes of this step's JSON (stepJson length for files, stepBytes for the autosave). */
  bytes: number;
  /** Asset ids the state this step leads to needs (neededAssetIds of that snapshot). */
  needs: readonly string[];
}
export interface TrimBudget {
  maxSteps: number;
  maxBytes: number;
  pictureBudget: number;
  /**
   * May this side carry pictures the card itself does not pack? Files: undo side only with the
   * keep-removed opt-in, redo side never. Autosave: both sides.
   */
  allowExtra: boolean;
  assetSize(id: string): number | null;
  packed: ReadonlySet<string>;
  brokenOk: ReadonlySet<string>;
}
/** Shared by the undo side and then the redo side of one file / record. */
export interface TrimAccumulator {
  bytes: number;
  pictureBytes: number;
  extra: Set<string>;
}

// ===========================================================================
// Small helpers
// ===========================================================================

export class HistoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HistoryError';
  }
}

export const isPlainObject = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);
export const own = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
/** A short message for a caught error (never a stack, never data). */
export const errText = (e: unknown, fallback = 'not readable'): string => (e instanceof Error ? e.message.slice(0, 200) : fallback);

/** UTF-8 byte length of a string (trimming by bytes without encoding twice). */
export function utf8Length(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        n += 4;
        i++;
      } else n += 3;
    } else n += 3;
  }
  return n;
}

const hex8 = (h: number): string => (h >>> 0).toString(16).padStart(8, '0');

export function fnv1a32(bytes: Uint8Array): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function djb2x32(bytes: Uint8Array): number {
  let h = 5381;
  for (let i = 0; i < bytes.length; i++) h = (Math.imul(h, 33) ^ bytes[i]) | 0;
  return h >>> 0;
}

/** Base identity of the exact project.json bytes (not a security hash: it catches edits and mix-ups). */
export function historyBaseOf(projectJson: Uint8Array, id: string, updatedAt: number): HistoryBase {
  return { len: projectJson.length, fnv: hex8(fnv1a32(projectJson)), djb: hex8(djb2x32(projectJson)), id, updatedAt };
}

export function historyBaseMatches(base: HistoryBase, projectJson: Uint8Array): boolean {
  return base.len === projectJson.length && base.fnv === hex8(fnv1a32(projectJson)) && base.djb === hex8(djb2x32(projectJson));
}

/** Approximate UTF-8 size of a step in JSON (the diff exactly, the meta estimated). JSON.stringify may throw on absurd nesting: callers catch per step. */
export function stepBytes(cache: StepByteCache | null | undefined, r: StepRecord): number {
  const meta = utf8Length(r.label) + 64;
  const d = r.d;
  if (d === null) return meta + 4;
  const hit = cache ? cache.get(d) : undefined;
  if (hit !== undefined) return meta + hit;
  const n = utf8Length(JSON.stringify(d));
  if (cache) cache.set(d, n);
  return meta + n;
}

/** One step's JSON text in history.json (its byte size is what trimming counts). */
export function stepJson(r: StepRecord): string {
  return JSON.stringify({ id: r.id, label: r.label, at: r.at, d: r.d });
}

/** history.json text from already-stringified steps (no second stringify of the diffs). */
export function assembleHistoryFile(
  head: { base: HistoryBase; writtenAt: number; build?: string; assets: Record<string, HistoryAssetMeta>; left?: HistoryLeftOut },
  undoJson: readonly string[],
  redoJson: readonly string[],
): string {
  const meta: Obj = { format: HISTORY_FORMAT, v: HISTORY_VERSION, base: head.base, writtenAt: head.writtenAt };
  if (head.build) meta.build = head.build;
  meta.assets = head.assets;
  if (head.left && (head.left.undo || head.left.redo)) meta.left = head.left;
  const m = JSON.stringify(meta);
  return `${m.slice(0, -1)},"undo":[${undoJson.join(',')}],"redo":[${redoJson.join(',')}]}`;
}

/** An untrusted `left` value (file or record): counts clamped, reason one of TRIM_REASONS. undefined = nothing left out. */
export function parseLeft(l: unknown): HistoryLeftOut | undefined {
  if (!isPlainObject(l)) return undefined;
  const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), 1_000_000) : 0);
  const reason = TRIM_REASONS.find((r) => r === l.reason) ?? null;
  const out = { undo: count(l.undo), redo: count(l.redo), reason };
  return out.undo || out.redo ? out : undefined;
}

/** Top-level check of history.json. Steps are validated lazily, one by one, while restoring. */
export function parseHistoryFile(text: string, projectJson: Uint8Array): { file: HistoryFileV1; problem: null } | { file: null; problem: string } {
  if (text.length > FILE_HISTORY_READ_MAX_BYTES) return { file: null, problem: 'the saved history is too big to read' };
  if (nestedDeeperThan(text, MAX_JSON_DEPTH)) return { file: null, problem: 'the saved history is damaged (nested too deeply)' };
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return { file: null, problem: 'the saved history is damaged (not JSON)' };
  }
  if (!isPlainObject(j) || j.format !== HISTORY_FORMAT) return { file: null, problem: 'the saved history has an unknown format' };
  if (typeof j.v !== 'number' || j.v > HISTORY_VERSION) return { file: null, problem: 'the saved history was written by a newer version of Gluesday' };
  if (j.v < 1) return { file: null, problem: 'the saved history has an unknown version' };
  const b = j.base;
  if (!isPlainObject(b) || typeof b.len !== 'number' || typeof b.fnv !== 'string' || typeof b.djb !== 'string') return { file: null, problem: 'the saved history has no base' };
  if (!historyBaseMatches(b as unknown as HistoryBase, projectJson)) return { file: null, problem: 'the saved history belongs to another version of this card (project.json was changed)' };
  if (!Array.isArray(j.undo) || !Array.isArray(j.redo)) return { file: null, problem: 'the saved history has no steps' };
  const assets: Record<string, HistoryAssetMeta> = {};
  if (isPlainObject(j.assets))
    for (const k of Object.keys(j.assets)) {
      const m = j.assets[k];
      if (k === FORBIDDEN_KEY || !isPlainObject(m) || typeof m.mime !== 'string') continue;
      assets[k] = { ...m, id: k, mime: m.mime, name: typeof m.name === 'string' ? m.name : k };
    }
  return {
    file: {
      format: HISTORY_FORMAT,
      v: 1,
      base: b as unknown as HistoryBase,
      writtenAt: typeof j.writtenAt === 'number' && Number.isFinite(j.writtenAt) ? j.writtenAt : 0,
      build: typeof j.build === 'string' ? j.build.slice(0, 100) : undefined,
      undo: j.undo as StepRecord[],
      redo: j.redo as StepRecord[],
      assets,
      left: parseLeft(j.left),
    },
    problem: null,
  };
}

/** Label / time / id of an untrusted step, made safe (ids unique, labels short). Also exported from restore.ts. */
export function sanitizeStepMeta(r: unknown, seen: Set<string>, newStepId: () => string): StepMeta {
  const o = isPlainObject(r) ? r : {};
  const label = typeof o.label === 'string' && o.label.trim() ? o.label.slice(0, MAX_LABEL_CHARS) : 'Edit';
  const at = typeof o.at === 'number' && Number.isFinite(o.at) && o.at > 0 ? o.at : 0;
  let id = typeof o.id === 'string' && STEP_ID_RE.test(o.id) && !seen.has(o.id) ? o.id : '';
  while (!id || seen.has(id)) id = newStepId();
  seen.add(id);
  return { id, label, at };
}

/**
 * Metas of a parsed history (file or record) without decoding any snapshot (peekFileHistory,
 * summarizeRecordHistory). Ids are sanitized in the same order restoreHistory uses (undo side
 * first), so a valid id here is the same id after restoring.
 */
export function summarizeSteps(card: string, savedAt: number, undo: readonly unknown[], redo: readonly unknown[], left?: HistoryLeftOut, session?: string): RecoverySummary {
  const seen = new Set<string>();
  let k = 0;
  const meta = (r: unknown): StepMeta => sanitizeStepMeta(r, seen, () => `h_peek${k++}`);
  const u = Array.isArray(undo) ? undo.slice(0, MAX_STEPS_PER_SIDE_DECODE).map(meta) : [];
  const r = Array.isArray(redo) ? redo.slice(0, MAX_STEPS_PER_SIDE_DECODE).map(meta) : [];
  const out: RecoverySummary = { card, savedAt, undo: u, redo: r };
  if (left) out.left = left;
  if (session) out.session = session;
  return out;
}

/**
 * What a reader left out, merged with what the writer had already left out (file.left /
 * record.left): counts add per side; the reason is the one nearest to the current card (the
 * reader's cut on the undo side, else the writer's, then the same for the redo side).
 */
export function mergeLeft(read: HistoryLeftOut, written: HistoryLeftOut | null | undefined): HistoryLeftOut {
  const w = written ?? { undo: 0, redo: 0, reason: null };
  const reason = (read.undo > 0 ? read.reason : null) ?? (w.undo > 0 ? w.reason : null) ?? (read.redo > 0 ? read.reason : null) ?? (w.redo > 0 ? w.reason : null);
  return { undo: read.undo + w.undo, redo: read.redo + w.redo, reason };
}
