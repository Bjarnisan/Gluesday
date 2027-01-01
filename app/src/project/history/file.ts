/**
 * history.json in the .gluesday zip: writing (encodeFileHistory, called by io.ts buildProjectZip),
 * reading (readFileHistory, called by io.ts openProjectBytes before installHistory) and peeking
 * at the step metas without decoding snapshots (peekFileHistory: the crash note's plan).
 *
 * Privacy by default: a saved file never carries a picture the card itself no longer has. Only
 * with the "Also keep photos you removed" opt-in may the UNDO side carry removed photos (8 MiB);
 * the redo side ends at the first step that would bring a picture in (an import the user undid).
 *
 * None of these throw: a failure is logged and the card is saved / opened without (some) history.
 * Never logs snapshots, diffs or picture bytes.
 */
import { log } from '../../diag/log';
import type { Project } from '../../model/types';
import { newId } from '../../util/random';
import { finish } from '../../util/steps';
import { mimeForExt, normalizeProject, referencedAssetIds, type LayerMemo } from '../zip';
import { encodeHistorySides } from './diff';
import {
  FILE_HISTORY_MAX_JSON_BYTES,
  FILE_HISTORY_PICTURE_BUDGET_BYTES,
  FILE_HISTORY_READ_MAX_BYTES,
  HISTORY_FILE_NAME,
  assembleHistoryFile,
  errText,
  historyBaseOf,
  isPlainObject,
  mergeLeft,
  parseHistoryFile,
  stepJson,
  summarizeSteps,
  utf8Length,
  type FileEncodeOptions,
  type FileEncodeResult,
  type HistoryAssetMeta,
  type HistoryEntryV2,
  type HistoryLeftOut,
  type RecoverySummary,
  type RestoreDeps,
  type StepRecord,
  type TrimAccumulator,
  type TrimReason,
  type TrimStep,
  type UnpackedRaw,
} from './format';
import { CARD_LAYER_KINDS, makeOpenRenameFixup, makePictureCheck, neededAssetIds, pinRawSnapshot, restoreHistorySteps } from './restore';
import { planTrim } from './trim';

const nowMs = (): number => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

const neededCache = new WeakMap<object, string[]>();

/** The asset ids a card state needs (its metas plus what it references), cached per snapshot. */
export function projectNeeds(p: Project): string[] {
  const hit = neededCache.get(p);
  if (hit) return hit;
  const ids = neededAssetIds(p, referencedAssetIds);
  neededCache.set(p, ids);
  return ids;
}

const NO_LEFT: HistoryLeftOut = { undo: 0, redo: 0, reason: null };
/** Room kept for history.json's head (format, base, writtenAt, build, assets, left) on the first trimming pass. */
const HEAD_RESERVE_BYTES = 1024;

function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function decodeText(bytes: Uint8Array): string {
  const t = new TextDecoder().decode(bytes);
  return t.charCodeAt(0) === 0xfeff ? t.slice(1) : t;
}

/** Each step's text and trimming input; a step whose JSON cannot be written (absurd nesting) ends its side. */
function sideTexts(steps: readonly StepRecord[], snapshotOf: (i: number) => Project): { json: string[]; trim: TrimStep[]; stopped: string | null } {
  const json: string[] = [];
  const trim: TrimStep[] = [];
  for (let i = 0; i < steps.length; i++) {
    let text: string;
    let needs: string[];
    try {
      text = stepJson(steps[i]);
      needs = projectNeeds(snapshotOf(i));
    } catch (e) {
      return { json, trim, stopped: `step ${i + 1}: ${errText(e, 'could not be stored')}` };
    }
    json.push(text);
    trim.push({ bytes: utf8Length(text) + 1, needs });
  }
  return { json, trim, stopped: null };
}

/**
 * Prepares history.json for a save. `doc` is the exact card written as project.json (after the
 * save rename), `past` / `future` the store's lists read in the same tick. null when maxSteps is 0
 * or there are no steps at all. Never throws (a failure logs and returns null). io.ts packs
 * `extraAssetIds` (opt-in removed photos) and passes `finish` as packProject's `extra` hook.
 */
export function encodeFileHistory(doc: Project, past: readonly HistoryEntryV2<Project>[], future: readonly HistoryEntryV2<Project>[], opts: FileEncodeOptions): FileEncodeResult | null {
  const t0 = nowMs();
  try {
    const maxSteps = Number.isFinite(opts.maxSteps) ? Math.floor(opts.maxSteps) : 0;
    if (maxSteps <= 0) return null;
    if (!past.length && !future.length) return null;
    const maxJson = opts.maxJsonBytes ?? FILE_HISTORY_MAX_JSON_BYTES;
    const pictureBudget = opts.pictureBudget ?? FILE_HISTORY_PICTURE_BUDGET_BYTES;

    const enc = encodeHistorySides(doc, past, future, { maxUndo: maxSteps, maxRedo: maxSteps, cache: opts.cache });
    const u = sideTexts(enc.undo, (i) => past[past.length - 1 - i].project);
    const r = sideTexts(enc.redo, (j) => future[j].project);

    let reserve = HEAD_RESERVE_BYTES;
    let acc: TrimAccumulator = { bytes: 0, pictureBytes: 0, extra: new Set() };
    let keepU = 0;
    let keepR = 0;
    let reasonU: TrimReason | null = null;
    let reasonR: TrimReason | null = null;
    let assets: Record<string, HistoryAssetMeta> = {};
    let left: HistoryLeftOut = NO_LEFT;
    let headBytes = 0;
    for (let pass = 0; pass < 4; pass++) {
      acc = { bytes: 0, pictureBytes: 0, extra: new Set() };
      const common = { maxSteps, maxBytes: Math.max(0, maxJson - reserve), pictureBudget, assetSize: opts.assetSize, packed: opts.packedAssetIds, brokenOk: opts.missingAssetIds };
      const tu = planTrim(u.trim, { ...common, allowExtra: opts.keepRemovedPictures }, acc);
      const tr = planTrim(r.trim, { ...common, allowExtra: false }, acc);
      keepU = tu.keep;
      keepR = tr.keep;
      // why each side ended: trimming, else a step that could not be stored ('unreadable'), else the step count
      reasonU = tu.reason ?? (enc.stopped.undo || u.stopped ? 'unreadable' : past.length > keepU ? 'steps' : null);
      reasonR = tr.reason ?? (enc.stopped.redo || r.stopped ? 'unreadable' : future.length > keepR ? 'steps' : null);
      const leftU = past.length - keepU;
      const leftR = future.length - keepR;
      left = { undo: leftU, redo: leftR, reason: (leftU > 0 ? reasonU : null) ?? (leftR > 0 ? reasonR : null) };
      assets = {};
      for (const id of acc.extra) assets[id] = metaFor(id, past, keepU, opts);
      // the head with the widest possible base, to know the real room the steps have
      const head = { base: { len: 9_999_999_999, fnv: '00000000', djb: '00000000', id: doc.id, updatedAt: doc.updatedAt }, writtenAt: opts.now, build: opts.build, assets, left };
      headBytes = utf8Length(assembleHistoryFile(head, [], []));
      if (headBytes <= reserve) break;
      reserve = headBytes; // removed-photo metas made the head bigger than the room kept for it: trim again
    }
    const undoJson = u.json.slice(0, keepU);
    const redoJson = r.json.slice(0, keepR);
    const finalLeft = left;
    const finalAssets = assets;
    if (finalLeft.undo || finalLeft.redo) {
      const why = [enc.stopped.undo ?? u.stopped, enc.stopped.redo ?? r.stopped].filter(Boolean).join('; ');
      log.info('io', `saved undo history: kept ${keepU} undo and ${keepR} redo steps, left out ${finalLeft.undo} and ${finalLeft.redo} (${finalLeft.reason ?? 'steps'})${why ? `: ${why}` : ''}`);
    }
    const finish = (projectJson: Uint8Array): Uint8Array => {
      const head = { base: historyBaseOf(projectJson, doc.id, doc.updatedAt), writtenAt: opts.now, build: opts.build };
      try {
        return utf8(assembleHistoryFile({ ...head, assets: finalAssets, left: finalLeft }, undoJson, redoJson));
      } catch (e) {
        log.warn('io', `the undo history could not be written: ${errText(e)}`);
        return utf8(assembleHistoryFile({ ...head, assets: {}, left: { undo: past.length, redo: future.length, reason: 'unreadable' } }, [], []));
      }
    };
    const stepBytesTotal = undoJson.reduce((n, s) => n + utf8Length(s) + 1, 0) + redoJson.reduce((n, s) => n + utf8Length(s) + 1, 0);
    return {
      finish,
      extraAssetIds: [...acc.extra],
      extraPictureBytes: acc.pictureBytes,
      kept: { undo: keepU, redo: keepR },
      left: finalLeft,
      jsonBytes: headBytes + stepBytesTotal,
      ms: nowMs() - t0,
    };
  } catch (e) {
    log.warn('io', `the undo history could not be prepared for saving: ${errText(e)}`);
    return null;
  }
}

/** Meta of a history-only picture: the newest kept undo snapshot that lists it, else the asset store. */
function metaFor(id: string, past: readonly HistoryEntryV2<Project>[], keepU: number, opts: FileEncodeOptions): HistoryAssetMeta {
  for (let i = 0; i < keepU; i++) {
    const m = past[past.length - 1 - i].project.assets?.[id];
    if (m) return { ...(m as unknown as HistoryAssetMeta), id, mime: m.mime, name: m.name };
  }
  const m = opts.assetMeta(id);
  if (m) return { ...m, id };
  return { id, mime: 'application/octet-stream', name: id };
}

export interface FileHistoryRead {
  past: HistoryEntryV2<Project>[];
  future: HistoryEntryV2<Project>[];
  /** History-only pictures to registerAsset before installHistory. Ids the card already registered are never included. */
  extraAssets: { meta: HistoryAssetMeta; mime: string; bytes: Uint8Array }[];
  problems: string[];
  /** What was left out: by the writer (file.left) plus what this reader could not restore. */
  left: HistoryLeftOut;
  /** history.json writtenAt (0 when absent). */
  writtenAt: number;
}

/**
 * Reads history.json of an unpacked card. `main` is the card as unpackProject normalized it; its
 * own pictures are registered before this runs. Never throws: problems come back as text and the
 * history is shortened or empty.
 */
export function readFileHistory(raw: UnpackedRaw, main: Project, opts: { renamedFrom: string | null; isRegistered(id: string): boolean }): FileHistoryRead {
  return finish(readFileHistorySteps(raw, main, opts));
}

/** The same with pauses (util/stepRunner.ts): a hundred steps take a fifth of a second. */
export function* readFileHistorySteps(raw: UnpackedRaw, main: Project, opts: { renamedFrom: string | null; isRegistered(id: string): boolean }): Generator<void, FileHistoryRead> {
  const problems: string[] = [];
  const empty = (writtenAt = 0): FileHistoryRead => ({ past: [], future: [], extraAssets: [], problems, left: { ...NO_LEFT }, writtenAt });
  try {
    const path = raw.prefix + HISTORY_FILE_NAME;
    if (raw.skipped.includes(path)) {
      problems.push('the saved history is too big to read');
      return done(empty());
    }
    const bytes = raw.entry(path);
    if (!bytes) return empty();
    if (bytes.length > FILE_HISTORY_READ_MAX_BYTES) {
      problems.push('the saved history is too big to read');
      return done(empty());
    }
    const parsed = parseHistoryFile(decodeText(bytes), raw.projectJson);
    if (parsed.problem !== null) {
      problems.push(parsed.problem);
      return done(empty());
    }
    const file = parsed.file;
    yield;
    const rawBase: unknown = JSON.parse(raw.projectJsonText);
    yield;
    const inFile = (id: string): boolean => Object.prototype.hasOwnProperty.call(file.assets, id) && raw.assetFile(id) !== null;
    const available = (id: string): boolean => opts.isRegistered(id) || inFile(id);
    const brokenAtOpen = new Set(projectNeeds(main).filter((id) => !available(id)));
    const read: LayerMemo = new WeakMap();
    const deps: RestoreDeps<Project> = {
      normalize: (r, warnings) => normalizeProject(r, warnings, read),
      pin: (r) => pinRawSnapshot(r, main.id, CARD_LAYER_KINDS),
      fixup: makeOpenRenameFixup<Project>(opts.renamedFrom),
      check: makePictureCheck(projectNeeds, available, brokenAtOpen),
      newStepId: () => newId('h_'),
    };
    const restored = yield* restoreHistorySteps(rawBase, main, file.undo, file.redo, deps);
    problems.push(...restored.problems);
    logWarnings(restored.warnings);
    // history-only pictures the kept snapshots need, from this file, never over a registered id
    const extraAssets: FileHistoryRead['extraAssets'] = [];
    const seen = new Set<string>();
    for (const e of [...restored.past, ...restored.future])
      for (const id of projectNeeds(e.project)) {
        if (seen.has(id)) continue;
        seen.add(id);
        if (opts.isRegistered(id) || !Object.prototype.hasOwnProperty.call(file.assets, id)) continue;
        const f = raw.assetFile(id);
        if (!f) continue;
        const meta = file.assets[id];
        const mime = meta.mime && meta.mime !== 'application/octet-stream' ? meta.mime : mimeForExt(f.ext);
        extraAssets.push({ meta, mime, bytes: f.bytes });
      }
    return done({ past: restored.past, future: restored.future, extraAssets, problems, left: mergeLeft(restored.left, file.left), writtenAt: file.writtenAt });
  } catch (e) {
    problems.push(`the saved history could not be read (${errText(e)})`);
    return done(empty());
  }
}

function done(r: FileHistoryRead): FileHistoryRead {
  if (r.problems.length) {
    const kept = r.past.length + r.future.length;
    log.warn('io', `the saved undo history could not be read fully: ${r.problems[0]}; kept ${kept} steps`);
  }
  return r;
}

/** normalizeProject's notes about restored snapshots: deduplicated, once, at debug level, names left out. */
export function logWarnings(warnings: readonly string[], source: 'io' | 'autosave' = 'io'): void {
  if (!warnings.length) return;
  const unique = [...new Set(warnings.map((w) => w.replace(/"[^"]*"/g, '"…"')))];
  log.debug(source, `updating the saved undo steps: ${unique.length} note(s)`, unique.slice(0, 10));
}

/**
 * The step metas of a card's history.json, without decoding any snapshot (crash note: plan and
 * "Go back further…" rows). null when the card has no readable history or no steps.
 */
export function peekFileHistory(raw: UnpackedRaw): RecoverySummary | null {
  try {
    const path = raw.prefix + HISTORY_FILE_NAME;
    if (raw.skipped.includes(path)) return null;
    const bytes = raw.entry(path);
    if (!bytes || bytes.length > FILE_HISTORY_READ_MAX_BYTES) return null;
    const parsed = parseHistoryFile(decodeText(bytes), raw.projectJson);
    if (parsed.problem !== null) return null;
    let card = '';
    try {
      const j: unknown = JSON.parse(raw.projectJsonText);
      if (isPlainObject(j) && typeof j.id === 'string') card = j.id;
    } catch {
      return null;
    }
    const f = parsed.file;
    const s = summarizeSteps(card, f.writtenAt, f.undo, f.redo, f.left);
    return s.undo.length || s.redo.length ? s : null;
  } catch {
    return null;
  }
}
