/**
 * Pure (DOM-free) project file logic: the .gluesday zip layout, validation/migration of
 * project.json, file-name helpers. Unit-tested in node (src/project/__tests__/zip.test.ts).
 *
 * Layout of a .gluesday file (a plain zip):
 *   project.json             the Project document (model/types.ts)
 *   assets/<assetId>.<ext>   one file per entry in project.assets (originals, masks, generated, references)
 *   assets/thumbnail.png     small rendered preview (optional; not listed in project.assets)
 *
 * Gluesday used to be called "Cut & Paste Christmas": its files are `.xmascard` with format
 * 'xmascard' in project.json. They have the same layout and are still listed, opened and
 * imported everywhere; new files are always written as `.gluesday` / format 'gluesday'.
 */
import { normalizeSheets } from '../papermill/sheets';
import { TAPE_LAID_VERSION } from '../glue/tapeSkill';
import { normalizeSnow } from '../snowflake/geometry';
import { strFromU8, strToU8, unzipSync, type Zippable } from 'fflate';
import { listZip, PROJECT_JSON, zipCard } from './zipFile';
import type { AssetMeta, CraftKind, CraftLayer, ID, Layer, PhotoAdjust, Project, ShapeKind, Vec2 } from '../model/types';
import { CRAFT_DEFAULTS, CRAFT_KINDS, isPipe, sizeRange } from '../craftbox/model';
import { HANDLE_MM, LEAN_MAX } from '../craftbox/handle';
import { PIECES } from '../craftbox/goldBreak';
import { MOST_HOLES } from '../craftbox/pins';
import { normalizeMoveTag } from '../mech/tag';
import { normalizeAdjust } from '../color/adjust';
import { printBorderMm } from '../build/printBorder';
import { wrapGrainAngle } from '../model/grain';
import { canBeSticker, normalizeSticker } from '../model/sticker';
import { USED_PRINTS } from '../model/usedPrint';
import { normalizeAdvent } from '../model/advent';
import { isHand } from '../fonts/handwriting/hands';
import { normalizeCandle, sanitizeCandleFields } from '../model/candle';
import { normalizeShow } from '../model/show';
import { createGlueLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer, NEW_PIECE_MARKS, DEFAULT_PROJECT_NAME, PROJECT_FORMAT } from '../model/factory';
import { normalizeRig, rigFromLegacy } from '../model/scene';
import { normalizeFraming } from '../model/cardFraming';
import { migrateFinish } from '../model/capture';
import { legacyStyleFinish } from '../model/captureStyles';
import { DEFAULT_STYLE_ID } from '../model/styleIds';
import { normalizePieceDefaults } from '../model/pieceDefaults';
import { normalizePeels } from '../model/peelMarks';
import { normalizeBurn } from '../model/burn';
import { readBackgroundColours, readLayerColours } from '../model/fileColours';
import { canvasTooLarge, LimitError, MAX_DPI, MAX_JSON_DEPTH, MAX_PROJECT_JSON_BYTES, nestedDeeperThan } from './limits';
import { normalizeSpill } from '../model/spill';
import { normalizePokes } from '../model/pokes';
import { normalizePinches } from '../model/pinches';
import { CREASE_MIME, normalizeCrease } from '../crumple/record';
import { normalizeOverEdge, normalizeShape } from '../model/cardShapes';
import { readSpots } from '../glitter/spots/record';
import { normalizeDesk } from '../desk/log';
import { normalizeFromDesk } from '../model/fromDesk';
import { normalizePuppet } from '../puppet/model';
import { normalizeDryFitMoves, recordedMoves, setRecordedMoves } from '../state/moveRecorder';
import { DAMAGED_GROUPS_WARNING, groupsDamaged, normalizeGroups } from '../model/groupsHeal';
import type { GroupSet } from '../model/groups';
import { newId } from '../util/random';
import { finish } from '../util/steps';
import { allLayers, OPENING_VERSION, PAGE_IDS, PAGE_MARKS, PAGE_PARTS, type Opening, type PageContent, type PageId, type PageMark } from '../model/pages';
import { ASPECT_MAX, ASPECT_MIN } from '../engine/layerGeometry';
import { createGlitterLayer, GLITTER_MIME, normalizeGlitterLayer } from '../glitter/model';
import type { UnpackedRaw, ZipHooks } from './history/format';

/** Extension of the project files Gluesday writes. */
export const PROJECT_EXT = '.gluesday';
/** Extensions of older project files that are still opened (from before the rename). */
export const LEGACY_PROJECT_EXTS: readonly string[] = ['.xmascard'];
/** Every project file extension the app opens, new one first. */
export const PROJECT_EXTS: readonly string[] = [PROJECT_EXT, ...LEGACY_PROJECT_EXTS];
/** `accept` list for file pickers that open a project file. */
export const PROJECT_FILE_ACCEPT = `${PROJECT_EXTS.join(',')},.zip,application/zip,application/json`;
/** project.json `format` ids that are read ('xmascard' = files from before the rename); PROJECT_FORMAT is written. */
export const PROJECT_FORMATS: readonly string[] = [PROJECT_FORMAT, 'xmascard'];
/**
 * Names a card gets when the user never named it: the current default and the one from before
 * the rename. Opening a file whose card still has one of these takes the file's name instead.
 */
export const DEFAULT_PROJECT_NAMES: readonly string[] = [DEFAULT_PROJECT_NAME, 'Christmas card'];

/** The project file extension `fileName` ends with ('.gluesday' / '.xmascard', lower case), or null. */
export function projectFileExt(fileName: string): string | null {
  const lower = (fileName ?? '').toLowerCase();
  return PROJECT_EXTS.find((e) => lower.endsWith(e)) ?? null;
}

/** Whether a file name is a Gluesday project file (.gluesday, or the older .xmascard). */
export function isProjectFileName(fileName: string): boolean {
  return projectFileExt(fileName) !== null;
}

/** "Family.gluesday" / "Family.xmascard" -> "Family" (other names are returned unchanged). */
export function stripProjectExt(fileName: string): string {
  const ext = projectFileExt(fileName);
  return ext ? fileName.slice(0, -ext.length) : fileName;
}

export { PROJECT_JSON, zipCard };
export const THUMBNAIL_PATH = 'assets/thumbnail.png';
export const CURRENT_VERSION = 1;

export class ProjectFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProjectFileError';
  }
}

const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
  'application/json': 'json',
  'text/plain': 'txt',
  'audio/wav': 'wav',
  [GLITTER_MIME]: 'glitter',
  [CREASE_MIME]: 'creases',
};

export function extForMime(mime: string | undefined): string {
  if (!mime) return 'bin';
  return MIME_EXT[mime.toLowerCase().split(';')[0].trim()] ?? 'bin';
}

export function mimeForExt(ext: string): string {
  const e = ext.toLowerCase().replace(/^\./, '');
  if (e === 'jpeg') return 'image/jpeg';
  for (const [m, x] of Object.entries(MIME_EXT)) if (x === e) return m;
  return 'application/octet-stream';
}

/** Already-compressed formats are stored, everything else deflated. */
function levelFor(ext: string): 0 | 6 {
  return ['png', 'jpg', 'webp', 'gif', 'avif'].includes(ext) ? 0 : 6;
}

export interface PackedAsset {
  id: ID;
  mime: string;
  bytes: Uint8Array;
}

/** An asset's id is also its file name in the zip: letters, digits, _ - and . (not first), never a path. */
const ASSET_ID = /^[\w-][\w.-]{0,99}$/;

export function assetPath(id: ID, mime: string): string {
  return `assets/${id}.${extForMime(mime)}`;
}

/** The card exactly as packProject writes it to project.json (current format id, no empty group set). */
export function docForWrite(project: Project): Project {
  // always write the current format id (a card restored from an old autosave may still say 'xmascard')
  let doc: Project = project.format === PROJECT_FORMAT ? project : { ...project, format: PROJECT_FORMAT };
  if (doc.groups && !doc.groups.list?.length) doc = Object.assign({}, doc, { groups: undefined }); // (never write an empty set)
  // the move recorder's dry-fit moves travel with the card (DOC-089); none = the key is left off
  const moves = recordedMoves(doc.id);
  if (moves.length) doc = { ...doc, dryFitMoves: moves.slice() };
  else if (doc.dryFitMoves) doc = Object.assign({}, doc, { dryFitMoves: undefined });
  return doc;
}

/**
 * What goes into the file, in its order: project.json, the extra entries, the assets, the small picture. `from` is what `assets` has them
 * as: bytes for packProject, blobs where the file is put together beside the page (io.ts, pack.ts).
 */
export function cardParts<B>(
  project: Project,
  assets: readonly { id: ID; mime: string; bytes: B }[],
  thumbnail?: Uint8Array | null,
  extraEntries?: ZipHooks['extraEntries'],
): { path: string; level: 0 | 6; from: Uint8Array | B }[] {
  const doc = docForWrite(project);
  const projectJson = strToU8(JSON.stringify(doc));
  const parts: { path: string; level: 0 | 6; from: Uint8Array | B }[] = [{ path: PROJECT_JSON, level: 6, from: projectJson }];
  if (extraEntries) {
    for (const [path, from] of Object.entries(extraEntries(projectJson))) {
      if (path !== PROJECT_JSON && !path.startsWith('assets/')) parts.push({ path, level: 6, from });
    }
  }
  for (const a of assets) {
    const ext = extForMime(a.mime);
    parts.push({ path: `assets/${a.id}.${ext}`, level: levelFor(ext), from: a.bytes });
  }
  if (thumbnail && thumbnail.length) parts.push({ path: THUMBNAIL_PATH, level: 0, from: thumbnail });
  return parts;
}

/**
 * Builds the zip bytes. `assets` should contain one entry per project.assets id (missing ones are skipped).
 * `extraEntries` (generic hook, zip.ts knows nothing about history) receives the exact project.json bytes and
 * returns more entries to store, e.g. `{ 'history.json': bytes }`.
 */
export function packProject(
  project: Project,
  assets: PackedAsset[],
  thumbnail?: Uint8Array | null,
  extraEntries?: ZipHooks['extraEntries'],
): Uint8Array {
  const files: Zippable = {};
  for (const p of cardParts(project, assets, thumbnail, extraEntries)) files[p.path] = [p.from, { level: p.level }];
  return zipCard(files);
}

export interface UnpackedProject {
  project: Project;
  /** Asset bytes by asset id (mime taken from the asset meta, else from the extension). */
  assets: Map<ID, { mime: string; bytes: Uint8Array }>;
  thumbnail: Uint8Array | null;
  /** Human-readable problems that did not prevent opening (missing assets...). */
  warnings: string[];
  /** The rest of the file, for readers of extra entries (the saved undo history). */
  raw: UnpackedRaw;
}

function isZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 3 || bytes[2] === 5) && (bytes[3] === 4 || bytes[3] === 6);
}

export interface TooBig {
  /** For the person: what is too large, and the limit. */
  why: string;
  /** What they can do about it. */
  advice: string;
  /** What takes the most room, largest first. */
  largest: { name: string; bytes: number }[];
}

const THE_PIECES = 'the pieces themselves';

/** Whether the finished file would open again: the reader's own rules, without unpacking anything. null = it opens. */
export function tooBigToOpen(bytes: Uint8Array, project: Project): TooBig | null {
  const canvas = canvasTooLarge(project.canvas.widthPx, project.canvas.heightPx);
  if (canvas) return { why: canvas, advice: 'Start a card of a smaller size, and copy your pieces over.', largest: [] };
  try {
    listZip(bytes, () => false);
    return null;
  } catch (e) {
    if (!(e instanceof LimitError)) throw e;
    const all: { name: string; bytes: number }[] = [];
    unzipSync(bytes, {
      filter: (f) => {
        const id = /^assets\/(.+)\.[^.]+$/.exec(f.name)?.[1];
        const name = f.name === PROJECT_JSON ? THE_PIECES : id ? `“${project.assets[id]?.name || id}”` : '';
        if (name) all.push({ name, bytes: f.originalSize });
        return false;
      },
    });
    const largest = all.sort((a, b) => b.bytes - a.bytes).slice(0, 3);
    const advice =
      largest[0]?.name === THE_PIECES && largest[0].bytes > MAX_PROJECT_JSON_BYTES
        ? 'Take away pieces with very much drawing, glue or cutting on them.'
        : 'Take away pictures you do not need: the bin on a picture, in the Assets tab.';
    return { why: e.message, advice, largest };
  }
}

/** Parses a .gluesday / .xmascard file (zip) — or a bare project.json — into a validated project + asset bytes. */
export function unpackProject(bytes: Uint8Array): UnpackedProject {
  return finish(unpackSteps(bytes));
}

/** Pictures unpacked between two pauses. */
const UNPACK_AT_ONCE_BYTES = 8 * 1024 ** 2;

/** The same with pauses (util/stepRunner.ts): the page lives on while a large card is read. */
export function* unpackSteps(bytes: Uint8Array): Generator<void, UnpackedProject> {
  let files: Record<string, Uint8Array>;
  const skipped: string[] = [];
  /** Every asset file in the zip; one is unpacked when the card (or its undo history) names it. */
  const assetPaths: string[] = [];
  const sizes = new Map<string, number>();
  const damaged = <T>(run: () => T): T => {
    try {
      return run();
    } catch (e) {
      if (e instanceof LimitError) throw new ProjectFileError(e.message);
      throw new ProjectFileError(`The file is damaged (could not unzip: ${(e as Error).message}).`);
    }
  };
  if (isZip(bytes)) {
    // the limits are looked at for the whole file first: nothing is unpacked from one that passes them
    const rest = new Set<string>();
    damaged(() => listZip(bytes, (f) => (/(^|\/)assets\//.test(f.name) ? (assetPaths.push(f.name), sizes.set(f.name, f.originalSize)) : rest.add(f.name), false), skipped));
    files = damaged(() => unzipSync(bytes, { filter: (f) => rest.has(f.name) }));
  } else if (bytes.length && (bytes[0] === 0x7b || (bytes[0] === 0xef && bytes[3] === 0x7b))) {
    // a bare project.json ("{")
    files = { [PROJECT_JSON]: bytes };
  } else {
    throw new ProjectFileError('This is not a Gluesday file (.gluesday or .xmascard).');
  }
  // Tolerate zips that wrap everything in one folder (e.g. re-zipped by hand).
  let prefix = '';
  if (!files[PROJECT_JSON]) {
    const pj = Object.keys(files).find((k) => k.endsWith('/' + PROJECT_JSON));
    if (!pj) throw new ProjectFileError('The file has no project.json — it is not a card file.');
    prefix = pj.slice(0, -PROJECT_JSON.length);
  }
  yield;
  let json: unknown;
  let projectJsonText = '';
  try {
    let text = strFromU8(files[prefix + PROJECT_JSON]);
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    projectJsonText = text;
    if (nestedDeeperThan(text, MAX_JSON_DEPTH)) throw new ProjectFileError(`This card cannot be opened: its description is nested more than ${MAX_JSON_DEPTH} levels deep, and a card never is.`);
    yield;
    json = JSON.parse(text);
  } catch (e) {
    if (e instanceof ProjectFileError) throw e;
    throw new ProjectFileError(`project.json is not valid JSON (${(e as Error).message}).`);
  }
  yield;
  const warnings: string[] = [];
  const project = normalizeProject(json, warnings);
  yield;
  setRecordedMoves(project.id, project.dryFitMoves); // the saved dry-fit moves go back into the recorder (DOC-089)

  // index asset files by id
  const byId = new Map<string, { path: string; ext: string }>();
  for (const path of assetPaths) {
    if (!path.startsWith(prefix + 'assets/') || path.endsWith('/')) continue;
    const base = path.slice((prefix + 'assets/').length);
    const dot = base.lastIndexOf('.');
    const id = dot > 0 ? base.slice(0, dot) : base;
    byId.set(id, { path, ext: dot > 0 ? base.slice(dot + 1) : '' });
  }
  const named = new Set([prefix + THUMBNAIL_PATH, ...Object.keys(project.assets).flatMap((id) => byId.get(id)?.path ?? [])]);
  const some = new Set<string>();
  let size = 0;
  for (const path of [...new Set(assetPaths)].filter((x) => named.has(x))) {
    some.add(path);
    size += sizes.get(path)!;
    if (size < UNPACK_AT_ONCE_BYTES) continue;
    Object.assign(files, damaged(() => unzipSync(bytes, { filter: (f) => some.has(f.name) })));
    some.clear();
    size = 0;
    yield;
  }
  if (some.size) Object.assign(files, damaged(() => unzipSync(bytes, { filter: (f) => some.has(f.name) })));
  const assets = new Map<ID, { mime: string; bytes: Uint8Array }>();
  for (const [id, meta] of Object.entries(project.assets)) {
    const f = byId.get(id);
    if (!f) {
      warnings.push(meta.kind === 'crease' ? 'The creases of this card are missing; it is shown smooth.' : meta.kind === 'glitter' ? `Missing glitter data (${id}); that glitter is not shown.` : `Missing picture "${meta.name || id}" (${id}).`);
      continue;
    }
    const mime = meta.mime && meta.mime !== 'application/octet-stream' ? meta.mime : mimeForExt(f.ext);
    assets.set(id, { mime, bytes: files[f.path] });
  }
  const thumb = files[prefix + THUMBNAIL_PATH] ?? null;
  const raw: UnpackedRaw = {
    prefix,
    projectJson: files[prefix + PROJECT_JSON],
    projectJsonText,
    entry: (path) => files[path] ?? null,
    assetFile: (id) => {
      const f = byId.get(id);
      if (f && !files[f.path]) {
        try {
          Object.assign(files, unzipSync(bytes, { filter: (x) => x.name === f.path }));
        } catch {
          return null; // (damaged: the undo steps that need it are cut)
        }
      }
      return f && files[f.path] ? { ext: f.ext, bytes: files[f.path] } : null;
    },
    skipped,
  };
  return { project, assets, thumbnail: thumb, warnings, raw };
}

// ---------------------------------------------------------------------------
// Validation / migration
// ---------------------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d);

/**
 * Optional per-layer fields that arrive with the raw spread: never trusted. A bad value is dropped (the key goes), so the
 * layer loads as one written before the field existed. look.glue.pressing: finite, clamped 0..1. cutScale: finite > 0, clamped to a sane scale range. grainAngle:
 * finite, wrapped to (-pi/2, pi/2]. photoAdjust: normalised (each slider clamped, neutral = absent; only picture layers).
 */
export function sanitizeLayerOptionals(layer: Layer): void {
  const l = layer as unknown as Record<string, unknown>;
  if (l.sibling !== undefined && l.sibling !== 1) delete l.sibling;
  if (l.overEdge !== undefined && !normalizeOverEdge(l.overEdge)) delete l.overEdge;
  if (l.cutScale !== undefined) {
    const v = l.cutScale;
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) l.cutScale = Math.min(1000, Math.max(0.001, v));
    else delete l.cutScale;
  }
  if (l.grainAngle !== undefined) {
    const v = l.grainAngle;
    if (typeof v === 'number' && Number.isFinite(v)) l.grainAngle = wrapGrainAngle(v);
    else delete l.grainAngle;
  }
  if (l.moves !== undefined) {
    const m = normalizeMoveTag(l.moves);
    if (m) l.moves = m;
    else delete l.moves;
  }
  if (l.paintSubject !== undefined) {
    const s = l.paintSubject as Record<string, unknown>;
    if (layer.kind === 'image' && isObj(s) && typeof s.of === 'string' && typeof s.mask === 'string') l.paintSubject = { of: s.of, mask: s.mask };
    else delete l.paintSubject;
  }
  delete l.photoAdjustBypass; // "Show original" is never a saved state
  if (l.fromDesk !== undefined) {
    const f = normalizeFromDesk(l.fromDesk);
    if (f) l.fromDesk = f;
    else delete l.fromDesk;
  }
  if (l.burn !== undefined) {
    const b = normalizeBurn(l.burn);
    if (b) l.burn = b;
    else delete l.burn;
  }
  if (l.spill !== undefined) {
    const s = normalizeSpill(l.spill);
    if (s) l.spill = s;
    else delete l.spill;
  }
  if (l.pokes !== undefined) {
    const h = normalizePokes(l.pokes);
    if (h) l.pokes = h;
    else delete l.pokes;
  }
  if (l.pinches !== undefined) {
    const q = normalizePinches(l.pinches);
    if (q) l.pinches = q;
    else delete l.pinches;
  }
  if (l.printBorderMm !== undefined) {
    const mm = layer.kind === 'image' ? printBorderMm(l.printBorderMm) : undefined;
    if (mm !== undefined) l.printBorderMm = mm;
    else delete l.printBorderMm;
  }
  if (l.photoAdjust !== undefined) {
    const n = layer.kind === 'image' && isObj(l.photoAdjust) ? normalizeAdjust(l.photoAdjust as PhotoAdjust) : undefined;
    if (n) l.photoAdjust = n;
    else delete l.photoAdjust;
  }
  const glue = isObj(l.look) && isObj((l.look as Record<string, unknown>).glue) ? ((l.look as Record<string, unknown>).glue as Record<string, unknown>) : undefined;
  if (glue && glue.pressing !== undefined) {
    const v = glue.pressing;
    if (typeof v === 'number' && Number.isFinite(v)) glue.pressing = Math.min(1, Math.max(0, v));
    else delete glue.pressing;
  }
  // the mark of the hand that writes now (flow.ts): any other value is dropped (= written as before)
  if (isObj(l.written) && l.written.flow !== undefined && l.written.flow !== 1 && l.written.flow !== 2 && l.written.flow !== 3) delete l.written.flow;
  // (and of writing that takes hold of its sheet: absent = drawn as before, the same on every sheet)
  if (isObj(l.written) && l.written.bite !== undefined && l.written.bite !== 1 && l.written.bite !== 2) delete l.written.bite;
  // (and each stroke of a drawing)
  if (isObj(l.written) && Array.isArray(l.written.strokes)) for (const s of l.written.strokes) if (isObj(s) && s.bite !== undefined && s.bite !== 1) delete s.bite;
  // (and of a pen that presses its sheet, on writing and on each stroke of a drawing: absent = colour only)
  if (isObj(l.written) && l.written.dent !== undefined && l.written.dent !== 1 && l.written.dent !== 2) delete l.written.dent;
  if (isObj(l.written) && Array.isArray(l.written.strokes)) for (const s of l.written.strokes) if (isObj(s) && s.dent !== undefined && s.dent !== 1 && s.dent !== 2) delete s.dent;
  // (big letters drawn round and coloured in: any other value is dropped (= written))
  if (isObj(l.written) && l.written.block !== undefined && l.written.block !== 1) delete l.written.block;
  // (whose handwriting: one this version does not know is written as the one there was before)
  if (isObj(l.written) && l.written.hand !== undefined && !isHand(l.written.hand)) delete l.written.hand;
  // (the mark of paint that waves its sheet, on a hand-drawn stroke: any other value is dropped (= painted before: flat))
  if (isObj(l.written) && Array.isArray(l.written.strokes)) for (const s of l.written.strokes) if (isObj(s) && s.wave !== undefined && s.wave !== 1) delete s.wave;
  if ('edgeV' in l && ((l as { kind?: string }).kind !== 'tape' || (l as { edgeV?: unknown }).edgeV !== 1)) delete (l as { edgeV?: unknown }).edgeV;
  if ('flakeV' in l && ((l as { kind?: string }).kind !== 'tape' || (l as { flakeV?: unknown }).flakeV !== 2)) delete (l as { flakeV?: unknown }).flakeV;
  if (l.bentV !== undefined && l.bentV !== 1) delete l.bentV;
  if (l.handV !== undefined && l.handV !== 1 && l.handV !== 2 && l.handV !== 3 && l.handV !== 4) delete l.handV;
  if (l.clipV !== undefined && !(layer.kind === 'text' && l.clipV === 2)) delete l.clipV;
  // (the letter height a line had before a wider font made it smaller, fonts/fitFont.ts: kept only while it can be right)
  if (l.fontFit !== undefined) {
    const f = l.fontFit, mm = isObj(f) ? f.mm : 0, chosenMm = isObj(f) ? f.chosenMm : 0;
    if (layer.kind === 'text' && mm === l.sizeMm && typeof chosenMm === 'number' && chosenMm > (mm as number) && chosenMm <= 200) l.fontFit = { chosenMm, mm };
    else delete l.fontFit;
  }
  if (l.coreV !== undefined && l.coreV !== 1) delete l.coreV;
  if (l.charV !== undefined && !(layer.kind === 'tape' && l.charV === 1)) delete l.charV;
  if (l.drawV !== undefined && l.drawV !== 2 && l.drawV !== 3 && l.drawV !== 4 && l.drawV !== 5 && l.drawV !== 6 && l.drawV !== 7 && l.drawV !== 8 && l.drawV !== 9 && l.drawV !== 10 && l.drawV !== 11 && l.drawV !== 12 && l.drawV !== 13) delete l.drawV;
  if (glue && glue.pressingV !== undefined && glue.pressingV !== 2) delete glue.pressingV;
  if (glue && glue.sewV !== undefined && glue.sewV !== 2) delete glue.sewV;
  if (glue && glue.holeV !== undefined && glue.holeV !== 2) delete glue.holeV;
  if (glue && glue.fitV !== undefined && glue.fitV !== 1) delete glue.fitV;
  if (glue && glue.threadV !== undefined && glue.threadV !== 1) delete glue.threadV;
  if (glue && glue.wet !== undefined && glue.wet !== true) delete glue.wet;
  if (l.wet !== undefined && !(layer.kind === 'glue' && l.wet === true)) delete l.wet;
  const paper = isObj(l.look) && isObj((l.look as Record<string, unknown>).paper) ? ((l.look as Record<string, unknown>).paper as Record<string, unknown>) : undefined;
  if (paper && paper.inkBleed !== undefined) {
    const v = paper.inkBleed;
    if (typeof v === 'number' && Number.isFinite(v)) paper.inkBleed = Math.min(1, Math.max(0, v));
    else delete paper.inkBleed;
  }
  // (what gift wrap has printed on it: one this version does not know is the usual one again; and the mark of shapes that have one by themselves)
  if (paper && paper.used !== undefined && !(USED_PRINTS as readonly unknown[]).includes(paper.used)) delete paper.used;
  if (l.usedV !== undefined && !(layer.kind === 'shape' && l.usedV === 1)) delete l.usedV;
  if (l.pageV !== undefined && !(layer.kind === 'shape' && l.pageV === 1)) delete l.pageV;
  // the hand that laid a tape strip or squeezed a glue smear (skill ladder value): a bad value is dropped (= the project's default)
  if (l.laid !== undefined) {
    const v = l.laid;
    // a smear has one version of the record; tape has had TAPE_LAID_VERSION of them (glue/tapeSkill.ts)
    const known = isObj(v) && (layer.kind === 'glue' ? v.v === 1 : layer.kind === 'tape' && typeof v.v === 'number' && Number.isInteger(v.v) && v.v >= 1 && v.v <= TAPE_LAID_VERSION);
    if (known && isObj(v) && typeof v.skill === 'number' && Number.isFinite(v.skill)) l.laid = { v: v.v as 1 | 2 | 3 | 4, skill: Math.min(1, Math.max(0, v.skill)), ...(layer.kind === 'glue' && v.over === 1 ? { over: 1 } : {}), ...(layer.kind === 'glue' && v.meet === 1 ? { meet: 1 } : {}), ...(layer.kind === 'glue' && v.foot === 1 ? { foot: 1 } : {}), ...(layer.kind === 'glue' && v.shade === 1 ? { shade: 1 } : {}), ...(layer.kind === 'glue' && (v.gel === 1 || v.gel === 2) ? { gel: v.gel as 1 | 2 } : {}), ...(layer.kind === 'glue' && v.film === 1 ? { film: 1 } : {}), ...(layer.kind === 'glue' && v.thread === 1 ? { thread: 1 } : {}), ...(layer.kind === 'glue' && v.bridge === 1 ? { bridge: 1 } : {}) };
    else delete l.laid;
  }
  sanitizeCandleFields(layer);
  // the spots a made dab of glue was laid on (glitter/spots): only a sound record of this version passes
  if (l.spots !== undefined) {
    const spots = layer.kind === 'glue' ? readSpots(l.spots) : null;
    if (spots) l.spots = spots;
    else delete l.spots;
  }
  if (l.holds !== undefined) {
    const v = l.holds;
    if (layer.kind === 'tape' && isObj(v) && v.v === 1 && Array.isArray(v.ids)) l.holds = { v: 1, ids: v.ids.filter((id): id is string => typeof id === 'string'), card: v.card === true };
    else delete l.holds;
  }
  if (l.sticker !== undefined) {
    const s = canBeSticker(layer.kind) ? normalizeSticker(l.sticker) : undefined;
    if (s) l.sticker = s;
    else delete l.sticker;
  }
}

const LAYER_KINDS = new Set(['image', 'text', 'shape', 'tape', 'glue', 'glitter', 'craft']);

/**
 * Pieces already read, by the raw piece: the steps of a card's history share most of their pieces, so reading them again for
 * every step was nearly all of the time it took to open a card. A piece is taken from here only when everything else its
 * reading depends on (style, card size, and the pictures for the two kinds that look at them) is the same.
 */
export type LayerMemo = WeakMap<object, { style: string; w: number; h: number; assets: unknown; layer: Layer }>;

/**
 * Validates an untrusted project.json value and fills anything missing with defaults, so
 * older/partial files still open. Throws ProjectFileError if it is not a card project at all
 * or comes from a newer, incompatible version.
 */
export function normalizeProject(json: unknown, warnings: string[] = [], read?: LayerMemo): Project {
  if (!isObj(json)) throw new ProjectFileError('project.json does not contain a card project.');
  if (json.format !== undefined && !PROJECT_FORMATS.includes(json.format as string)) throw new ProjectFileError(`Unknown file format "${String(json.format)}".`);
  const version = num(json.version, 1);
  if (version > CURRENT_VERSION) {
    throw new ProjectFileError(`This card was saved by a newer version of Gluesday (file version ${version}, this app reads up to ${CURRENT_VERSION}).`);
  }
  if (json.format === undefined && !Array.isArray(json.layers)) throw new ProjectFileError('project.json does not contain a card project.');

  const def = createProject({ styleId: str(json.styleId, DEFAULT_STYLE_ID) });
  const canvas = isObj(json.canvas) ? json.canvas : {};
  const tooLarge = canvasTooLarge(num(canvas.widthPx, def.canvas.widthPx), num(canvas.heightPx, def.canvas.heightPx));
  if (tooLarge) throw new ProjectFileError(tooLarge);
  const p: Project = {
    ...def,
    format: PROJECT_FORMAT,
    version: 1,
    id: str(json.id, def.id),
    name: str(json.name, def.name),
    createdAt: num(json.createdAt, def.createdAt),
    updatedAt: num(json.updatedAt, def.updatedAt),
    styleId: str(json.styleId, def.styleId),
    canvas: {
      widthPx: Math.max(16, num(canvas.widthPx, def.canvas.widthPx)),
      heightPx: Math.max(16, num(canvas.heightPx, def.canvas.heightPx)),
      dpi: Math.min(MAX_DPI, Math.max(30, num(canvas.dpi, def.canvas.dpi))),
      presetId: str(canvas.presetId, def.canvas.presetId),
    },
    background: mergeObj(def.background, json.background) as Project['background'],
    lighting: mergeObj(def.lighting, json.lighting) as Project['lighting'],
    // capture modes [RV2]: the style default gives LEGACY fields only (today's style finish); a file without a
    // capture block stays without one; an old build's mode edit wins; a moved legacy slider goes to the block
    finish: migrateFinish(def.finish, json.finish, legacyStyleFinish(str(json.styleId, def.styleId))),
    layers: [],
    assets: {},
    referenceAssetIds: [],
  };
  if (isObj(json.background) && isObj(json.background.paper)) {
    p.background.paper = { ...def.background.paper, ...(json.background.paper as object) };
  }
  p.background = readBackgroundColours(p.background, def.background);
  // the card picture's zoom and place (card-picture-move): absent = centred cover; anything odd is cleaned (model/cardFraming.ts)
  delete p.background.imageZoom;
  delete p.background.imageOffset;
  Object.assign(p.background, normalizeFraming(json.background));
  // the card's shape (model/cardShapes.ts): absent, or one we do not know = a rectangle
  const shape = isObj(json.background) ? normalizeShape(json.background.shape) : undefined;
  if (shape) p.background.shape = shape;
  else delete p.background.shape;
  if (p.background.overEdge !== undefined && !normalizeOverEdge(p.background.overEdge)) delete p.background.overEdge;
  // Render environment migration (CONTRACT v1 section 4; CURRENT_VERSION stays 1).
  if (isObj(json.lighting) && !isObj(json.lighting.rig)) delete p.lighting.rig; // pre-scene file: stay classic
  else if (p.lighting.rig) p.lighting.rig = normalizeRig(p.lighting.rig, def.lighting.rig ?? rigFromLegacy(p.lighting), warnings);
  if (isObj(json.finish)) {
    if (typeof json.finish.handling !== 'number') p.finish.handling = 0; // old file: no handling marks
    if (typeof json.finish.paperTexture !== 'number') p.finish.paperTexture = 1; // old file: calibrated texture
  }

  // sheets of handmade paper (papermill/sheets.ts): never trusted
  const sheets = normalizeSheets(json.sheets);
  if (sheets) p.sheets = sheets;

  // the quick card's own note: kept as it is; quick/meta.ts reads it and trusts nothing in it
  if (isObj(json.quick) && json.quick.v === 1) p.quick = json.quick as { v: number };
  // (the marks of new cards: `def` is a new card, a file has them only if it says so)
  delete p.burnedAs;
  delete p.edgeSeen;
  delete p.foldedAs;
  if (json.foldedAs === 1 || json.foldedAs === 2) p.foldedAs = json.foldedAs;
  delete p.easedAs;
  if (json.easedAs === 1) p.easedAs = 1;
  delete p.printedAs;
  if (json.printedAs === 1) p.printedAs = 1;
  delete p.softFold;
  if (json.softFold === 1) p.softFold = 1;
  delete p.finishedAs;
  if (json.finishedAs === 1) p.finishedAs = 1;
  delete p.dustedAs;
  if (json.dustedAs === 1 || json.dustedAs === 2) p.dustedAs = json.dustedAs;
  delete p.curledAs;
  if (json.curledAs === 1) p.curledAs = 1;
  delete p.rimmedAs;
  if (json.rimmedAs === 1 || json.rimmedAs === 2) p.rimmedAs = json.rimmedAs;
  delete p.mirroredAs;
  if (json.mirroredAs === 1 || json.mirroredAs === 2 || json.mirroredAs === 3) p.mirroredAs = json.mirroredAs;
  delete p.fibredAs;
  if (json.fibredAs === 1) p.fibredAs = 1;
  delete p.measuredAs;
  if (json.measuredAs === 1 || json.measuredAs === 2 || json.measuredAs === 3 || json.measuredAs === 4) p.measuredAs = json.measuredAs;
  delete p.tracedAs;
  if (json.tracedAs === 1) p.tracedAs = 1;
  delete p.crackedAs;
  if (json.crackedAs === 1 || json.crackedAs === 2) p.crackedAs = json.crackedAs;
  delete p.pokedAs;
  if (json.pokedAs === 1) p.pokedAs = 1;
  delete p.rubbedAs;
  if (json.rubbedAs === 1) p.rubbedAs = 1;
  delete p.foiledAs;
  if (json.foiledAs === 1 || json.foiledAs === 2) p.foiledAs = json.foiledAs;
  delete p.leggedAs;
  if (json.leggedAs === 1 || json.leggedAs === 2) p.leggedAs = json.leggedAs;
  delete p.creasedAs;
  if (json.creasedAs === 1) p.creasedAs = 1;
  delete p.crossedAs;
  if (json.crossedAs === 1) p.crossedAs = 1;
  delete p.liesAs;
  if (json.liesAs === 1) p.liesAs = 1;
  delete p.snippedAs;
  if (json.snippedAs === 1) p.snippedAs = 1;
  delete p.woodAs;
  if (json.woodAs === 1 || json.woodAs === 2) p.woodAs = json.woodAs;
  delete p.backedAs;
  if (json.backedAs === 1) p.backedAs = 1;
  delete p.sheenAs;
  if (json.sheenAs === 1) p.sheenAs = 1;
  delete p.markedAs;
  if (json.markedAs === 1) p.markedAs = 1;
  if (json.burnedAs === 2 || json.burnedAs === 3) p.burnedAs = json.burnedAs;
  if (json.edgeSeen === 1) p.edgeSeen = 1;

  if (isObj(json.assets)) {
    for (const [id, m] of Object.entries(json.assets)) {
      if (!isObj(m)) continue;
      if (!ASSET_ID.test(id)) {
        warnings.push(`A picture was left out: its name in the file (${id.slice(0, 40)}) cannot be used.`);
        continue;
      }
      const meta: AssetMeta = {
        ...(m as object),
        id,
        kind: (str(m.kind, 'source') as AssetMeta['kind']),
        name: str(m.name, id),
        mime: str(m.mime, 'application/octet-stream'),
        width: num(m.width, 0),
        height: num(m.height, 0),
        createdAt: num(m.createdAt, p.createdAt),
      };
      p.assets[id] = meta;
    }
  }

  const layers = Array.isArray(json.layers) ? json.layers : [];
  const seen = new Set<string>();
  for (const raw of layers) {
    if (!isObj(raw) || !LAYER_KINDS.has(raw.kind as string)) {
      warnings.push(`Skipped an unknown layer${isObj(raw) && raw.kind ? ` of kind "${String(raw.kind)}"` : ''}.`);
      continue;
    }
    if (raw.kind === 'image' && typeof raw.sourceAssetId !== 'string') {
      warnings.push(`Skipped picture layer "${str(raw.name, '?')}" without a source picture.`);
      continue;
    }
    if (raw.kind === 'craft' && !CRAFT_KINDS.includes(raw.craft as CraftKind)) {
      warnings.push('Skipped an unknown craft box thing.');
      continue;
    }
    let id = str(raw.id, '');
    const before = id && !seen.has(id) ? read?.get(raw) : undefined;
    if (before && before.style === def.styleId && before.w === p.canvas.widthPx && before.h === p.canvas.heightPx && (before.assets === json.assets || (raw.kind !== 'image' && raw.kind !== 'glitter'))) {
      seen.add(id);
      p.layers.push(before.layer);
      continue;
    }
    const own = !!id && !seen.has(id);
    if (!own) id = newId('l_');
    seen.add(id);
    const t = isObj(raw.transform) ? raw.transform : {};
    const fresh = kindDefaults(def, raw);
    // (how a new piece is cut, glued and clipped is not a gap to fill: a piece saved without these marks was made before them, and looks it)
    for (const mark of Object.keys(NEW_PIECE_MARKS)) delete fresh[mark];
    let layer = {
      ...fresh,
      ...raw,
      id,
      name: str(raw.name, String(raw.kind)),
      visible: raw.visible !== false,
      locked: raw.locked === true,
      transform: {
        x: num(t.x, p.canvas.widthPx / 2),
        y: num(t.y, p.canvas.heightPx / 2),
        rotation: num(t.rotation, 0),
        scale: num(t.scale, 1),
        // width / height stretch: kept (within its limits) when the file has one, absent otherwise, so a file written
        // before it existed loads exactly as it was
        ...(typeof t.aspect === 'number' && Number.isFinite(t.aspect) && t.aspect !== 1 ? { aspect: Math.min(ASPECT_MAX, Math.max(ASPECT_MIN, t.aspect)) } : {}),
        flipX: t.flipX === true,
      },
      elevationMm: num(raw.elevationMm, 0),
      opacity: num(raw.opacity, 1),
      look: isObj(raw.look) ? raw.look : {},
      seed: num(raw.seed, 1) >>> 0,
    } as unknown as Layer;
    sanitizeLayerOptionals(layer);
    if (layer.kind === 'craft') sanitizeCraft(layer);
    layer = readLayerColours(layer, fresh); // (model/fileColours.ts: only colours pass)
    if (layer.pricked !== true) delete layer.pricked;
    if (layer.punctures !== undefined) {
      const kept = isObj(layer.punctures) ? Object.entries(layer.punctures).slice(0, 200).map(([k, v]) => [k, sanitizeHoles(v)] as const).filter(([, v]) => v.length) : [];
      if (kept.length) layer.punctures = Object.fromEntries(kept);
      else delete layer.punctures;
    }
    if (layer.kind === 'shape' && layer.snow !== undefined) {
      const snow = normalizeSnow(layer.snow);
      if (snow) layer.snow = snow;
      else delete layer.snow;
    }
    // a shape this version does not have (the removed second gift shape among them) opens as the gift
    if (layer.kind === 'shape' && !Object.prototype.hasOwnProperty.call(SHAPE_KINDS, layer.shape)) layer.shape = 'gift';
    // glitter: clamped on the ASSEMBLED layer (the spread above lets the raw fields override kindDefaults), after
    // p.assets is filled, so a deposit the file does not describe is dropped
    const done = layer.kind === 'glitter' ? normalizeGlitterLayer(layer, p.assets) : layer;
    if (own) read?.set(raw, { style: def.styleId, w: p.canvas.widthPx, h: p.canvas.heightPx, assets: json.assets, layer: done });
    p.layers.push(done);
  }

  // layer groups: never trusted. A damaged set loads repaired (and a warning); no `groups` in the file = none in the project.
  const g = normalizeGroups(json.groups, p.layers, warnings);
  if (groupsDamaged(json.groups, g.groups, g.layers !== p.layers)) warnings.push(DAMAGED_GROUPS_WARNING);
  p.layers = g.layers;
  if (g.groups) p.groups = g.groups;

  const candle = normalizeCandle(json.candle);
  if (candle) p.candle = candle;

  // piece defaults (skill, attachment): never trusted; an empty or garbage set leaves the key off the project
  const pd = normalizePieceDefaults(json.pieceDefaults);
  if (pd) p.pieceDefaults = pd;

  // what was done to the paper itself (peels, fire, cocoa, holes, creases by hand): never trusted; nothing valid leaves the key off
  for (const mark of PAGE_MARKS) readMark(p, mark, json[mark]);
  // creases (crumple/record.ts): never trusted; without its sheet the card is smooth. A piece that fell off is read as a piece on the card is
  // (a piece that is kept off the card, read by the same rules as one on it)
  const readLayer = (l: unknown) => normalizeProject({ ...json, crease: undefined, opening: undefined, desk: undefined, groups: undefined, peels: undefined, layers: [l] }, []).layers[0] ?? null;
  const crease = normalizeCrease(json.crease, (id) => p.assets[id]?.kind === 'crease', readLayer);
  if (crease) p.crease = crease;
  // scraps on the desk (desk/log.ts, DOC-201): never trusted; nothing valid leaves the key off
  if (isObj(json.opening)) p.opening = readOpening(p, json, json.opening, warnings, read);
  // pop-up choices: never trusted; none valid, or a newer version, leaves the key off (the program chooses again)
  if (isObj(json.popup) && json.popup.v === 1 && isObj(json.popup.stand)) {
    const stand: Record<string, boolean> = {};
    for (const [id, v] of Object.entries(json.popup.stand)) if (typeof v === 'boolean') stand[id] = v;
    if (Object.keys(stand).length) p.popup = { v: 1, stand };
  }
  const show = normalizeShow(json.show);
  if (show) p.show = show;
  const puppet = normalizePuppet(json.puppet, p.assets);
  if (puppet) p.puppet = puppet;
  const advent = normalizeAdvent(json.advent, p.assets);
  if (advent) p.advent = advent;
  const desk = normalizeDesk(json.desk, new Set(allLayers(p).map((l) => l.id)), readLayer);
  if (desk) p.desk = desk;
  // dry-fit moves kept with the card (DOC-089): never trusted; none valid leaves the key off
  const dry = normalizeDryFitMoves(json.dryFitMoves);
  if (dry) p.dryFitMoves = dry;
  // the working mode the owner chose (state/mode.ts); anything else leaves it off (derived from the glue)
  if (json.editMode === 'dry-fit' || json.editMode === 'stuck' || json.editMode === 'keeps') p.editMode = json.editMode;

  if (Array.isArray(json.referenceAssetIds)) {
    p.referenceAssetIds = (json.referenceAssetIds as unknown[]).filter((x): x is string => typeof x === 'string' && x in p.assets);
  }
  return p;
}

/** How each mark on the paper is read (model/pages.ts PAGE_MARKS): undefined when there is nothing valid. */
const READ_MARK: { [K in PageMark]: (raw: unknown) => Project[K] } = {
  peels: normalizePeels,
  burn: normalizeBurn,
  spill: normalizeSpill,
  pokes: normalizePokes,
  pinches: normalizePinches,
};
function readMark<K extends PageMark>(p: Project, mark: K, raw: unknown): void {
  const v = READ_MARK[mark](raw);
  if (v) p[mark] = v;
}

/**
 * The other pages of a card that opens. Each parked page is read by the same rules as a single card, by reading a card
 * that has that page's pieces. A newer version is refused: half reading it would lose pages at the next save.
 */
function readOpening(p: Project, json: Record<string, unknown>, raw: Record<string, unknown>, warnings: string[], read?: LayerMemo): Opening {
  if (num(raw.v, 0) > OPENING_VERSION) throw new ProjectFileError('This card was folded by a newer version of Gluesday.');
  const open = PAGE_IDS.includes(raw.open as PageId) ? (raw.open as PageId) : 'front';
  const parked: Opening['parked'] = {};
  const taken = new Set(p.layers.map((l) => l.id));
  const pages = isObj(raw.parked) ? raw.parked : {};
  for (const id of PAGE_IDS) {
    const page = pages[id];
    if (id === open || !isObj(page)) continue;
    const face = isObj(page.face) ? page.face : {};
    const bg = { ...(isObj(json.background) ? json.background : {}), imageAssetId: null, imageZoom: undefined, imageOffset: undefined, ...face };
    const one = normalizeProject({ ...json, opening: undefined, crease: undefined, desk: undefined, layers: page.layers, ...Object.fromEntries(PAGE_PARTS.map((k) => [k, page[k]])), background: bg }, warnings, read);
    const { layers, groups } = renamePieces(one.layers, one.groups, new Map(one.layers.filter((l) => taken.has(l.id)).map((l) => [l.id, newId('l_')])));
    const content: PageContent = { face: { color: one.background.color, imageAssetId: one.background.imageAssetId, ...normalizeFraming(bg) }, layers };
    for (const l of content.layers) taken.add(l.id);
    if (groups) content.groups = groups;
    for (const k of PAGE_MARKS) if (one[k]) Object.assign(content, { [k]: one[k] });
    parked[id] = content;
  }
  return { v: OPENING_VERSION, fold: raw.fold === 'top' ? 'top' : 'side', open, parked };
}

/** One page's pieces with ids renamed (`to`: old -> new) everywhere the page names a piece: groups, tape holding it, glitter on its glue, pin holes. */
function renamePieces(layers: Layer[], groups: GroupSet | undefined, to: ReadonlyMap<string, string>): { layers: Layer[]; groups: GroupSet | undefined } {
  if (!to.size) return { layers, groups };
  const r = (id: string): string => to.get(id) ?? id;
  const keys = <T>(o: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(o).map(([k, v]) => [r(k), v]));
  return {
    layers: layers.map((l) => {
      const n = { ...l, id: r(l.id) };
      if (n.punctures) n.punctures = keys(n.punctures);
      if (n.kind === 'tape' && n.holds) n.holds = { ...n.holds, ids: n.holds.ids.map(r) };
      if (n.kind === 'glitter' && n.follow) n.follow = { ...n.follow, glue: n.follow.glue.map(r) };
      return n;
    }),
    groups: groups && { ...groups, parent: keys(groups.parent) },
  };
}

/** Every shape there is (the type checker keeps this list whole). */
const SHAPE_KINDS: Record<ShapeKind, true> = {
  rect: true, circle: true, star: true, heart: true, tree: true, snowflake: true, ornament: true, stocking: true, bell: true,
  'candy-cane': true, gift: true, moon: true, polygon: true, balloon: true, cake: true, flower: true, leaf: true, egg: true,
  rabbit: true, pumpkin: true, bat: true, sun: true, cloud: true, house: true, bird: true, boat: true, 'star-hole': true,
  crescent: true, lantern: true, diya: true, mortarboard: true, dreidel: true, hanukkiah: true,
};

/** Kind-specific fields a layer of this kind needs (used to fill gaps in old/partial files). */
function kindDefaults(p: Project, raw: Record<string, unknown>): Record<string, unknown> {
  switch (raw.kind) {
    case 'text': {
      const { id: _i, name: _n, transform: _t, look: _l, seed: _s, ...rest } = createTextLayer(p, '');
      return rest;
    }
    case 'shape': {
      const { id: _i, name: _n, transform: _t, look: _l, seed: _s, ...rest } = createShapeLayer(p, 'star');
      return rest;
    }
    case 'tape': {
      const { id: _i, name: _n, transform: _t, look: _l, seed: _s, flakeV: _f, edgeV: _e, ...rest } = createTapeLayer(p, 0, 0);
      return rest;
    }
    case 'glue': {
      const { id: _i, name: _n, transform: _t, look: _l, seed: _s, ...rest } = createGlueLayer(p);
      return rest;
    }
    case 'glitter': {
      const { id: _i, name: _n, transform: _t, look: _l, seed: _s, ...rest } = createGlitterLayer(p);
      return rest;
    }
    case 'image': {
      const meta = p.assets[raw.sourceAssetId as string];
      return { maskAssetId: null, crop: { x: 0, y: 0, w: meta?.width || 1000, h: meta?.height || 1000 }, sourceScale: 1 };
    }
    case 'craft':
      return { v: 1 };
    default:
      return {};
  }
}

/** Pin holes of an untrusted file: whole triples of finite numbers, not too many. */
function sanitizeHoles(v: unknown): number[] {
  const a = Array.isArray(v) ? v.slice(0, MOST_HOLES * 3) : [];
  const out: number[] = [];
  for (let i = 0; i + 2 < a.length; i += 3) if (a.slice(i, i + 3).every((n) => typeof n === 'number' && Number.isFinite(n)) && a[i + 2] > 0 && a[i + 2] < 100) out.push(a[i], a[i + 1], a[i + 2]);
  return out;
}

/** A craft layer of an untrusted file: its size, colour and drawn line within sane bounds. */
/** The cracks of a mended card; nothing where they cannot be read (then its main crack, `path`, is still there). */
function readMend(v: unknown): CraftLayer['mend'] {
  if (!isObj(v) || v.v !== 2 || !Array.isArray(v.cracks)) return undefined;
  const line = (l: unknown): Vec2[] => (Array.isArray(l) ? (l.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) as Vec2[]).slice(0, 2000) : []);
  const cracks = v.cracks.slice(0, 40).flatMap((c: unknown) => (isObj(c) && line(c.line).length > 1 ? [{ ...c, w: Math.min(3, Math.max(0.05, num(c.w, 1))), line: line(c.line) }] : []));
  if (!cracks.length) return undefined;
  const from = line(v.from);
  return { ...v, v: 2, pieces: Math.min(PIECES.max, Math.max(PIECES.min, Math.round(num(v.pieces, PIECES.start)))), from: from.length ? from : [cracks[0].line[Math.floor(cracks[0].line.length / 2)]], cracks, chips: (Array.isArray(v.chips) ? v.chips : []).slice(0, 40).map(line).filter((l) => l.length > 2) };
}

function sanitizeCraft(l: CraftLayer): void {
  const d = CRAFT_DEFAULTS[l.craft];
  l.v = 1;
  if (l.sewV !== undefined && ((l.craft !== 'thread' && l.craft !== 'yarn') || l.sewV !== 2)) delete l.sewV;
  if (l.cordSim !== undefined && (l.craft !== 'yarn' || l.cordSim !== 1)) delete l.cordSim;
  if (l.underV !== undefined && (l.cordSim !== 1 || (l.underV !== 1 && l.underV !== 2 && l.underV !== 3))) delete l.underV;
  if (l.roundV !== undefined && (l.cordSim !== 1 || (l.roundV !== 1 && (l.roundV !== 2 || (l.yarn ?? 'wool') !== 'wool')))) delete l.roundV;
  if (l.knotV !== undefined && ((l.craft !== 'button' && (l.craft !== 'yarn' || l.yarn === 'pipe' || l.yarn === 'tinsel')) || l.knotV !== 1)) delete l.knotV;
  if (l.cordV !== undefined && (l.craft !== 'yarn' || l.cordV !== 2)) delete l.cordV;
  if (l.pipeV !== undefined && (l.craft !== 'yarn' || (l.yarn !== 'pipe' && l.yarn !== 'tinsel') || l.pipeV !== 2)) delete l.pipeV;
  if (l.cottonV !== undefined && (l.craft !== 'cotton' || l.cottonV !== 2)) delete l.cottonV;
  if (l.bodyV !== undefined && ((l.craft !== 'eyes' && l.craft !== 'pompom' && (l.craft !== 'yarn' || l.yarn !== 'tinsel')) || (l.bodyV !== 1 && (l.craft !== 'eyes' || l.bodyV !== 2)))) delete l.bodyV;
  if (l.furV !== undefined && (l.craft !== 'yarn' || (l.yarn !== 'pipe' && l.yarn !== 'tinsel') || l.furV !== 1)) delete l.furV;
  if (l.stemV !== undefined && (l.craft !== 'yarn' || (l.yarn !== 'pipe' && l.yarn !== 'tinsel') || (l.stemV !== 1 && (l.yarn !== 'tinsel' || l.stemV !== 2)))) delete l.stemV;
  if (l.holeV !== undefined && (l.craft !== 'thread' || l.holeV !== 2)) delete l.holeV;
  if (l.fitV !== undefined && (l.craft !== 'thread' || l.fitV !== 1)) delete l.fitV;
  // (the kind of yarn first: a pipe cleaner is thicker than yarn may be)
  if (l.craft === 'yarn') l.yarn = l.yarn === 'cord' || l.yarn === 'pipe' || l.yarn === 'tinsel' ? l.yarn : 'wool';
  else delete l.yarn;
  const h = l.handle;
  if (h !== undefined) {
    if (!isPipe(l.yarn) || !isObj(h)) delete l.handle;
    else l.handle = { heightMm: Math.min(HANDLE_MM.max, Math.max(HANDLE_MM.min, num(h.heightMm, 40))), lean: Math.min(LEAN_MAX, Math.max(-LEAN_MAX, num(h.lean, 40))), ends: h.ends === 'flat' ? 'flat' : 'twisted', ...(h.endsV === 1 ? { endsV: 1 as const } : {}), ...(Array.isArray(h.holes) && h.holes.some(Number.isFinite) ? { holes: h.holes.filter(Number.isFinite).slice(0, 8).map((n) => n >>> 0) } : {}) };
  }
  if (l.craft === 'pompom') l.pom = l.pom === 'fluffy' ? 'fluffy' : 'tinsel';
  else delete l.pom;
  const [least, most] = sizeRange(l.craft, l.yarn);
  l.sizeMm = Math.min(most, Math.max(least, num(l.sizeMm, isPipe(l.yarn) ? 6 : d.sizeMm)));
  if (typeof l.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(l.color)) l.color = d.color;
  if (l.craft === 'thread') l.stitch = l.stitch === 'running' || l.stitch === 'cross' ? l.stitch : 'back';
  else delete l.stitch;
  if (l.craft === 'thread' && typeof l.word === 'string' && l.word.trim()) l.word = l.word.slice(0, 40);
  else delete l.word;
  if (l.craft === 'pins') l.holes = sanitizeHoles(l.holes);
  else delete l.holes;
  const mend = l.craft === 'gold' ? readMend(l.mend) : undefined;
  if (mend) l.mend = mend;
  else delete l.mend;
  if (!(l.craft === 'button' && typeof l.sewn === 'string' && /^#[0-9a-f]{6}$/i.test(l.sewn))) delete l.sewn;
  const path = Array.isArray(l.path) ? l.path.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).slice(0, 2000) : [];
  if (path.length > 1 && !l.word && (l.craft === 'yarn' || l.craft === 'cotton' || l.craft === 'thread' || l.craft === 'gold')) l.path = path;
  else delete l.path;
  if (l.craft === 'post') {
    l.trip = Math.min(1, Math.max(0, num(l.trip, 0.5)));
    if (typeof l.sheet !== 'string') delete l.sheet;
  } else {
    delete l.trip;
    delete l.sheet;
  }
}

function mergeObj<T extends object>(def: T, v: unknown): T {
  if (!isObj(v)) return { ...def };
  const out: Record<string, unknown> = { ...(def as Record<string, unknown>) };
  for (const [k, val] of Object.entries(v)) {
    if (val === undefined) continue;
    const d = (def as Record<string, unknown>)[k];
    // keep types sane: don't let a string replace a number etc.
    if (d !== undefined && d !== null && val !== null && typeof d !== typeof val) continue;
    out[k] = val;
  }
  return out as T;
}

/** Asset ids the project's layers/background/mood board reference, on every page. */
export function referencedAssetIds(p: Project): Set<ID> {
  const ids = new Set<ID>();
  for (const id of p.crease?.sheets ?? []) ids.add(id);
  // (pieces on the desk can be fetched back: their pictures stay in the file until the desk is cleaned)
  const onDesk = (p.desk?.events ?? []).flatMap((e) => (e.k === 'discard' && e.src ? [e.src] : []));
  for (const l of [...allLayers(p), ...(p.crease?.fell ?? []).map((f) => f.layer), ...onDesk]) {
    if (l.kind === 'image') {
      ids.add(l.sourceAssetId);
      if (l.maskAssetId) ids.add(l.maskAssetId);
      if (l.paintSubject?.of === l.sourceAssetId) ids.add(l.paintSubject.mask);
    } else if (l.kind === 'shape' && l.fill.kind === 'image') ids.add(l.fill.assetId);
    else if (l.kind === 'glitter' && l.depositId) ids.add(l.depositId);
  }
  if (p.background.imageAssetId) ids.add(p.background.imageAssetId);
  if (p.puppet?.mine) ids.add(p.puppet.mine.assetId); // the pet's barks, for the singing film
  for (const b of Object.values(p.advent?.behind ?? {})) if (b.kind === 'photo') ids.add(b.assetId); // behind the advent doors
  for (const page of Object.values(p.opening?.parked ?? {})) if (page.face.imageAssetId) ids.add(page.face.imageAssetId);
  for (const r of p.referenceAssetIds) ids.add(r);
  return ids;
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

/**
 * Makes a project name safe as a file name on Windows/backends: removes path separators and
 * reserved characters, trims dots/spaces, limits length. Returns '' if nothing usable is left.
 */
export function sanitizeProjectName(name: string): string {
  let s = (name ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  s = stripProjectExt(s).trim();
  s = s.replace(/^[.\s]+|[.\s]+$/g, '');
  if (s.length > 80) s = s.slice(0, 80).trim();
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s)) s = `${s} card`;
  return s;
}

/** A project name derived from a file name ("Family.gluesday" / "Family.xmascard" -> "Family"). */
export function nameFromFileName(fileName: string): string {
  const base = fileName.replace(/^.*[\\/]/, '');
  const dot = base.lastIndexOf('.');
  return sanitizeProjectName(dot > 0 ? base.slice(0, dot) : base) || DEFAULT_PROJECT_NAME;
}

/** Whether a card name is one the app gave it (the user never named the card). */
export function isDefaultProjectName(name: string): boolean {
  return DEFAULT_PROJECT_NAMES.includes(name);
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '?';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}
