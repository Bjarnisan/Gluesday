/**
 * The autosave record's history (AutosaveRecord.history, IndexedDB structured clone): the same
 * diff chain as the file, with base = record.project. Used by autosave.ts (role H3b).
 *
 * The record keeps the full in-memory history (local and private, so removed photos are kept):
 * up to 150 steps per side, 4 MB of step JSON across both sides and 64 MiB of pictures only the
 * history needs. Encoding is incremental: a module-level DiffCache means a push costs one new diff
 * (an undo or redo two), and a StepByteCache means each diff is stringified once.
 *
 * None of these throw. Never logs snapshots, diffs or picture bytes.
 */
import { log } from '../../diag/log';
import type { Project } from '../../model/types';
import { newId } from '../../util/random';
import { finish } from '../../util/steps';
import { normalizeProject, type LayerMemo } from '../zip';
import { encodeHistorySides } from './diff';
import { logWarnings, projectNeeds } from './file';
import {
  AUTOSAVE_HISTORY_MAX_BYTES,
  AUTOSAVE_HISTORY_PICTURE_BUDGET_BYTES,
  MAX_HISTORY,
  errText,
  isPlainObject,
  mergeLeft,
  parseLeft,
  stepBytes,
  summarizeSteps,
  type AutosaveHistoryV1,
  type DiffCache,
  type DiffNode,
  type HistoryEntryV2,
  type HistoryLeftOut,
  type RecoverySummary,
  type RestoreDeps,
  type StepByteCache,
  type StepRecord,
  type TrimAccumulator,
  type TrimBudget,
  type TrimReason,
  type TrimStep,
} from './format';
import { shiftHistoryClamped } from './nav';
import { CARD_LAYER_KINDS, makePictureCheck, pinRawSnapshot, restoreHistorySteps } from './restore';
import { planTrim } from './trim';

const nowMs = (): number => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

/** WeakMap that counts its writes (each write is one cache miss: a diff computed / a diff stringified). */
class CountingWeakMap<K extends object, V> extends WeakMap<K, V> {
  writes = 0;
  override set(key: K, value: V): this {
    this.writes++;
    return super.set(key, value);
  }
}

const diffCache = new CountingWeakMap<object, { near: unknown; d: DiffNode | null }>();
const byteCache = new CountingWeakMap<object, number>();

/** How many diffs were computed and how many diffs were stringified since the page loaded (tests and perf checks). */
export function recordHistoryCacheStats(): { diffs: number; sizes: number } {
  return { diffs: diffCache.writes, sizes: byteCache.writes };
}

const NO_LEFT: HistoryLeftOut = { undo: 0, redo: 0, reason: null };

function sideSizes(steps: readonly StepRecord[], snapshotOf: (i: number) => Project, cache: StepByteCache): { trim: TrimStep[]; stopped: string | null } {
  const trim: TrimStep[] = [];
  for (let i = 0; i < steps.length; i++) {
    let bytes: number;
    let needs: string[];
    try {
      bytes = stepBytes(cache, steps[i]);
      needs = projectNeeds(snapshotOf(i));
    } catch (e) {
      return { trim, stopped: `step ${i + 1}: ${errText(e, 'could not be stored')}` };
    }
    trim.push({ bytes, needs });
  }
  return { trim, stopped: null };
}

/**
 * The history for an unclean autosave record. `assetIds` = the card's ids that have a blob plus
 * the history-only ids the kept steps need (all with blobs), which keeps blob GC safe. history is
 * undefined when there are no steps at all; when steps exist but none could be kept it is
 * `{ v: 1, undo: [], redo: [], left }`, so a restore can still say the history was cut (as the
 * file does). Never throws: an unencodable step ends its side, and an unexpected error gives
 * `history: undefined` and a warning in the log.
 */
export function encodeRecordHistory(
  project: Project,
  past: readonly HistoryEntryV2<Project>[],
  future: readonly HistoryEntryV2<Project>[],
  deps: { assetSize(id: string): number | null },
): { history: AutosaveHistoryV1 | undefined; assetIds: string[]; ms: number } {
  const t0 = nowMs();
  const packed = new Set<string>();
  const brokenOk = new Set<string>();
  try {
    for (const id of projectNeeds(project)) (deps.assetSize(id) !== null ? packed : brokenOk).add(id);
    if (!past.length && !future.length) return { history: undefined, assetIds: [...packed], ms: nowMs() - t0 };
    const enc = encodeHistorySides(project, past, future, { maxUndo: MAX_HISTORY, maxRedo: MAX_HISTORY, cache: diffCache as DiffCache });
    const u = sideSizes(enc.undo, (i) => past[past.length - 1 - i].project, byteCache);
    const r = sideSizes(enc.redo, (j) => future[j].project, byteCache);
    const budget: TrimBudget = {
      maxSteps: MAX_HISTORY,
      maxBytes: AUTOSAVE_HISTORY_MAX_BYTES,
      pictureBudget: AUTOSAVE_HISTORY_PICTURE_BUDGET_BYTES,
      allowExtra: true,
      assetSize: deps.assetSize,
      packed,
      brokenOk,
    };
    const acc: TrimAccumulator = { bytes: 0, pictureBytes: 0, extra: new Set() };
    const tu = planTrim(u.trim, budget, acc);
    const tr = planTrim(r.trim, budget, acc);
    const reasonU: TrimReason | null = tu.reason ?? (enc.stopped.undo || u.stopped ? 'unreadable' : past.length > tu.keep ? 'steps' : null);
    const reasonR: TrimReason | null = tr.reason ?? (enc.stopped.redo || r.stopped ? 'unreadable' : future.length > tr.keep ? 'steps' : null);
    const leftU = past.length - tu.keep;
    const leftR = future.length - tr.keep;
    const assetIds = [...packed, ...acc.extra];
    // kept 0 + 0 still records `left` (as the file does): the History end row then says the
    // history was cut, not "Start of the undo history". (Unreachable today: steps exist here.)
    if (!tu.keep && !tr.keep && !leftU && !leftR) return { history: undefined, assetIds, ms: nowMs() - t0 };
    const history: AutosaveHistoryV1 = { v: 1, undo: enc.undo.slice(0, tu.keep), redo: enc.redo.slice(0, tr.keep) };
    if (leftU || leftR) history.left = { undo: leftU, redo: leftR, reason: (leftU > 0 ? reasonU : null) ?? (leftR > 0 ? reasonR : null) };
    return { history, assetIds, ms: nowMs() - t0 };
  } catch (e) {
    log.warn('autosave', `the undo history could not be added to the autosave: ${errText(e)}`);
    return { history: undefined, assetIds: [...packed], ms: nowMs() - t0 };
  }
}

/** The steps of a record (autosave.ts getRecoveryHistory), without decoding any snapshot. null = not a readable record. */
export function summarizeRecordHistory(rec: { project: Project; history?: unknown; savedAt: number; session?: string } | null | undefined): RecoverySummary | null {
  try {
    if (!rec) return null;
    const p: unknown = rec.project;
    if (!isPlainObject(p) || typeof p.id !== 'string') return null;
    const savedAt = typeof rec.savedAt === 'number' && Number.isFinite(rec.savedAt) ? rec.savedAt : 0;
    const session = typeof rec.session === 'string' ? rec.session : undefined;
    const h = rec.history;
    if (!isPlainObject(h) || h.v !== 1 || !Array.isArray(h.undo) || !Array.isArray(h.redo)) return summarizeSteps(p.id, savedAt, [], [], undefined, session);
    return summarizeSteps(p.id, savedAt, h.undo, h.redo, parseLeft(h.left), session);
  } catch {
    return null;
  }
}

export interface RecordHistoryRestored {
  project: Project;
  past: HistoryEntryV2<Project>[];
  future: HistoryEntryV2<Project>[];
  problems: string[];
  /** The offset actually applied (clamped into what could be restored). */
  offset: number;
  clamped: boolean;
  left: HistoryLeftOut;
}

/**
 * Restores a record: normalize rec.project (on failure: the raw project, no history), rebuild the
 * chain with the picture check (`isRegistered`: the record's blobs are registered first), then
 * shift by `offset` (clamped). Never throws, not even for a missing record (null / undefined, as
 * IndexedDB returns one): that restores as the raw value with no history and a problem.
 */
export function restoreRecordHistory(rec: { project: Project; history?: unknown } | null | undefined, offset: number, deps: { isRegistered(id: string): boolean }): RecordHistoryRestored {
  return finish(restoreRecordHistorySteps(rec, offset, deps));
}

/** The same with a pause after every undo step it reads (util/stepRunner.ts). */
export function* restoreRecordHistorySteps(rec: { project: Project; history?: unknown } | null | undefined, offset: number, deps: { isRegistered(id: string): boolean }): Generator<void, RecordHistoryRestored> {
  const problems: string[] = [];
  let main: Project;
  const warnings: string[] = [];
  const rawProject = rec?.project as Project;
  try {
    main = normalizeProject(rawProject, warnings);
  } catch (e) {
    problems.push(`the autosaved card could not be updated (${errText(e)})`);
    log.warn('autosave', `restoring the autosave without its undo history: ${problems[0]}`);
    return { project: rawProject, past: [], future: [], problems, offset: 0, clamped: offset !== 0, left: { ...NO_LEFT } };
  }
  const without = (): RecordHistoryRestored => ({ project: main, past: [], future: [], problems, offset: 0, clamped: offset !== 0, left: { ...NO_LEFT } });
  try {
    const h = rec?.history;
    if (h === undefined || h === null) return without();
    if (!isPlainObject(h) || h.v !== 1 || !Array.isArray(h.undo) || !Array.isArray(h.redo)) {
      problems.push(isPlainObject(h) && typeof h.v === 'number' && h.v > 1 ? 'the autosaved history was written by a newer version of Gluesday' : 'the autosaved history is not readable');
      return report(without());
    }
    const brokenAtOpen = new Set(projectNeeds(main).filter((id) => !deps.isRegistered(id)));
    const read: LayerMemo = new WeakMap();
    const rdeps: RestoreDeps<Project> = {
      normalize: (r, w) => normalizeProject(r, w, read),
      pin: (r) => pinRawSnapshot(r, main.id, CARD_LAYER_KINDS),
      check: makePictureCheck(projectNeeds, (id) => deps.isRegistered(id), brokenAtOpen),
      newStepId: () => newId('h_'),
    };
    yield;
    const restored = yield* restoreHistorySteps(rawProject, main, h.undo, h.redo, rdeps);
    problems.push(...restored.problems);
    logWarnings([...warnings, ...restored.warnings], 'autosave');
    const s = shiftHistoryClamped(restored.past, restored.future, main, offset);
    return report({ project: s.project, past: s.past, future: s.future, problems, offset: s.offset, clamped: s.clamped, left: mergeLeft(restored.left, parseLeft(h.left)) });
  } catch (e) {
    problems.push(`the autosaved history could not be read (${errText(e)})`);
    return report(without());
  }
}

function report(r: RecordHistoryRestored): RecordHistoryRestored {
  if (r.problems.length) log.warn('autosave', `the autosaved undo history could not be read fully: ${r.problems[0]}; kept ${r.past.length + r.future.length} steps`);
  return r;
}
