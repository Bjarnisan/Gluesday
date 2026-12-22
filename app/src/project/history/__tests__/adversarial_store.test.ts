/**
 * h1-verify (adversarial): seeded random sessions through the REAL store (state/store.ts
 * updateProject / undo / redo) and the REAL edit functions (layerOps, sceneOps, styleSwitch,
 * assetActions), on a realistic card with every layer kind and pictures of every kind. For every
 * reachable step on both sides: encode -> history.json (in a real zip, deflated) -> open -> decode
 * equals normalizeProject(JSON(in-session state)); the same through the autosave record
 * (structured clone). Plus: picture invariants, privacy of the default, structural sharing (G6),
 * and a second generation (open -> edit -> save -> open).
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { useStore, type HistoryEntry } from '../../../state/store';
import { createGlueLayer, createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../../model/factory';
import type { AssetMeta, Project } from '../../../model/types';
import { mulberry32, setSeededRandom } from '../../../util/random';
import { deleteSelection, duplicateSelection, editLayers, nudgeSelection, recutLayers, resetLook, restackSelection, setLook, addLettering, moveLayerRelative } from '../../../ui/panels/layerOps';
import { addLight, applyScenePreset, newCaptureVariation, remove as removeLight, resetScene, setCamera, setCapture, setLight, setMood, setPaperLook, setRoom, setWhiteBalance } from '../../../ui/panels/scene/sceneOps';
import { shuffledLetterColors } from '../../../ui/panels/letterColorOps';
import { applyProjectStyle } from '../../styleSwitch';
import { removePictureAsset, setCardBackground } from '../../../ui/ai/assetActions';
import { normalizeProject, unpackProject, type PackedAsset } from '../../zip';
import { countDistinct, deepEqualJson } from '../diff';
import { GATES, type FileEncodeOptions, type HistoryEntryV2 } from '../format';
import { encodeFileHistory, peekFileHistory, projectNeeds, readFileHistory } from '../file';
import { encodeRecordHistory, restoreRecordHistory as restoreRecordHistoryNow, summarizeRecordHistory } from '../record';
import { shiftHistory } from '../nav';
import { deepFreeze, fakeBytes, jsonClone, makeRaw, zipWithHistory } from './helpers';

/**
 * These tests are about WHAT is restored. With the real clock a busy computer runs into the 1.5 s restore budget and leaves
 * older steps out, which is right in the app and noise here. The budget has its own fake-clock tests (file, restore, hostile).
 */
const FIXED_CLOCK = (): number => 0;
const restoreRecordHistory: typeof restoreRecordHistoryNow = (...a) => {
  const spy = vi.spyOn(performance, 'now').mockReturnValue(0);
  try {
    return restoreRecordHistoryNow(...a);
  } finally {
    spy.mockRestore();
  }
};

const st = () => useStore.getState();

const PAPERS = ['cardstock', 'construction', 'printer', 'magazine', 'newspaper', 'kraft', 'tissue', 'watercolor', 'foil', 'glitter', 'wrapping'] as const;
const CUTS = ['scissors', 'knife', 'torn', 'burned', 'pinking', 'deckle', 'laser'] as const;
const STYLES = ['diorama', 'cartoon', 'kindergarten', 'zine', 'scrapbook', 'victorian', 'rustic', 'matisse', 'silhouette', 'tissue'];
const PRESETS = ['cosy-fireside', 'candlelight', 'snowy-day', 'kitchen-table', 'studio', 'scanner', 'plain'];
const MODES = ['clean', 'camera', 'phone', 'film', 'vhs', 'crt', 'scanner', 'render', 'retro', 'antique'] as const;

/** Every picture that ever existed in the session has a blob (assetStore keeps them all). */
const metas = new Map<string, AssetMeta>();
const sizeOf = (id: string): number | null => (metas.has(id) ? 2000 + (id.length % 7) * 100 : null);
let assetSeq = 0;

function meta(kind: AssetMeta['kind'], name: string, extra: Partial<AssetMeta> = {}): AssetMeta {
  const m: AssetMeta = { id: `a_${kind}${++assetSeq}`, kind, name, mime: kind === 'mask' ? 'image/png' : 'image/jpeg', width: 640, height: 480, createdAt: 1_797_000_000_000, ...extra };
  metas.set(m.id, m);
  return m;
}

/** A realistic card: every layer kind, a photo cut-out with a mask, a picture-filled shape, a card background picture and a mood-board reference. */
function realisticCard(): Project {
  const p = createProject({ name: 'Family', styleId: 'zine' });
  const src = meta('source', 'IMG_2034.jpg');
  const mask = meta('mask', 'IMG_2034 mask', { parentId: src.id });
  const tex = meta('generated', 'Snow texture', { prompt: 'snow' });
  const ref = meta('reference', 'Old card scan.jpg');
  const bg = meta('generated', 'Night sky', { prompt: 'stars' });
  for (const m of [src, mask, tex, ref, bg]) p.assets[m.id] = m;
  p.referenceAssetIds = [ref.id];
  p.background = { ...p.background, imageAssetId: bg.id };
  p.layers.push(createImageLayer(p, { sourceAssetId: src.id, maskAssetId: mask.id, crop: { x: 0, y: 0, w: 640, h: 480 }, name: 'Photo' }));
  const star = createShapeLayer(p, 'star', '#e8b23a');
  star.fill = { kind: 'image', assetId: tex.id };
  p.layers.push(star, createTextLayer(p, 'Merry Christmas'), createTapeLayer(p, 300, 200, 0.2), createShapeLayer(p, 'heart'));
  const glue = createGlueLayer(p);
  glue.strokes = [{ points: [[10, 20], [30, 40], [50, 45]], widthMm: 9 }];
  p.layers.push(glue);
  return p;
}

/** One random action through the real edit functions (or undo / redo). */
function randomAction(r: () => number, step: number): void {
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(r() * a.length)];
  const s = st();
  const layers = s.project.layers;
  const someIds = (): string[] => (layers.length ? [...new Set([pick(layers).id, ...(r() < 0.3 ? [pick(layers).id] : [])])] : []);
  const op = Math.floor(r() * 34);
  try {
    switch (op) {
      case 0:
      case 1:
      case 2:
        s.undo();
        break;
      case 3:
        s.redo();
        break;
      case 4: {
        s.select(someIds());
        for (let i = 0; i < 4; i++) nudgeSelection(3, -2);
        break;
      }
      case 5:
        s.select(someIds());
        duplicateSelection();
        break;
      case 6:
        if (layers.length > 3) {
          s.select([pick(layers).id]);
          deleteSelection();
        }
        break;
      case 7:
        s.select(someIds());
        restackSelection(pick([1, -1, 'top', 'bottom'] as const));
        break;
      case 8:
        setLook(someIds(), 'paper', { type: pick(PAPERS) });
        break;
      case 9:
        setLook(someIds(), 'cut', { tool: pick(CUTS) });
        break;
      case 10:
        setLook(someIds(), 'cut', { tool: undefined });
        break;
      case 11:
        resetLook(someIds(), r() < 0.5 ? null : 'paper');
        break;
      case 12:
        recutLayers(someIds());
        break;
      case 13: {
        const ids = someIds();
        for (let i = 0; i < 6; i++) editLayers(ids, (l) => void (l.transform.rotation += 0.05), 'Rotate', `rot${step}`);
        break;
      }
      case 14: {
        const t = layers.find((l) => l.kind === 'text');
        if (!t) break;
        const word = pick(['Joy', 'Peace on Earth', 'Ho ho ho', 'Noël 2027 ✨ 🎄', 'Love from us all']);
        for (let i = 0; i <= word.length; i++) s.updateLayer(t.id, (l) => void (l.kind === 'text' && (l.text = word.slice(0, i))), { label: 'Edit text', coalesce: `text:${t.id}:${step}` });
        break;
      }
      case 15: {
        const t = layers.find((l) => l.kind === 'text');
        if (t && t.kind === 'text') s.updateLayer(t.id, (l) => void (l.kind === 'text' && (l.letterColors = shuffledLetterColors(l.text, ['#b3202a', '#1f6b3a', '#e8b23a'], step))), { label: 'Letter colours' });
        break;
      }
      case 16:
        addLettering([100 + step, 200], pick(['Hi', 'Merry', 'Seasons greetings']));
        break;
      case 17:
        s.addLayer(createShapeLayer(s.project, pick(['rect', 'circle', 'star', 'heart', 'tree', 'snowflake'] as const), pick(['#b3202a', '#1f6f3f'])));
        break;
      case 18:
        s.addLayer(createTapeLayer(s.project, r() * 1000, r() * 700, r()));
        break;
      case 19: {
        const g = layers.find((l) => l.kind === 'glue');
        if (!g) break;
        const key = `glue:${step}`;
        for (let i = 0; i < 10; i++)
          s.updateLayer(
            g.id,
            (l) => {
              if (l.kind !== 'glue') return;
              if (i === 0) l.strokes.push({ points: [[i, i * 2]], widthMm: 9 });
              else l.strokes[l.strokes.length - 1].points.push([i * 3, i * 2 + 1]);
            },
            { label: 'Glue stroke', coalesce: key },
          );
        break;
      }
      case 20:
        if (layers.length > 1) moveLayerRelative(pick(layers).id, pick(layers).id, r() < 0.5);
        break;
      case 21: {
        const id = addLight(pick(['lamp', 'softbox', 'window', 'candle', 'fairy', 'fire'] as const));
        if (id && r() < 0.3) removeLight(id);
        break;
      }
      case 22:
        for (let k = 2000; k <= 4000; k += 500) setLight('key', { kelvin: k }, 'Light colour', `scene:light:key:kelvin:${step}`);
        break;
      case 23:
        setRoom({ reflection: Math.round(r() * 100) / 100 }, 'Reflections');
        setMood({ grade: Math.round((r() - 0.5) * 60) / 100 }, 'Warmth');
        break;
      case 24:
        setCamera({ showSurface: r() < 0.5, surface: pick(['felt', 'linen'] as const) } as never, 'Camera');
        break;
      case 25:
        setCapture({ mode: pick(MODES) } as never, 'Camera mode');
        break;
      case 26:
        setPaperLook({ handling: Math.round(r() * 100) / 100, paperTexture: 1 + Math.round(r() * 50) / 100 }, 'Paper');
        break;
      case 27:
        applyScenePreset(pick(PRESETS));
        break;
      case 28:
        if (r() < 0.5) resetScene(pick(['lights', 'room', 'mood', 'camera', 'paper', 'all'] as const));
        else if (r() < 0.5) newCaptureVariation();
        else setWhiteBalance(pick(['mood', 'device', 'manual'] as const));
        break;
      case 29:
        applyProjectStyle(pick(STYLES));
        break;
      case 30: {
        // import a photo with a cut-out (like io.importPhotos + commitCutout)
        const src = meta('source', `IMG_${3000 + step}.jpg`);
        const mask = meta('mask', `IMG_${3000 + step} mask`, { parentId: src.id });
        s.updateProject(
          (d) => {
            d.assets[src.id] = src;
            d.assets[mask.id] = mask;
            d.layers.push(createImageLayer(s.project, { sourceAssetId: src.id, maskAssetId: mask.id, crop: { x: 0, y: 0, w: 640, h: 480 }, name: 'Photo' }) as never);
          },
          { label: `Import IMG_${3000 + step}.jpg` },
        );
        break;
      }
      case 31: {
        const pics = Object.values(s.project.assets).filter((a) => a.kind !== 'mask');
        if (pics.length) removePictureAsset(pick(pics).id, true);
        break;
      }
      case 32: {
        const pics = Object.values(s.project.assets).filter((a) => a.kind === 'generated' || a.kind === 'source');
        setCardBackground(r() < 0.3 || !pics.length ? null : pick(pics).id);
        break;
      }
      default: {
        // mood board: add a reference, or remove one (moodboard.ts removeFromMoodBoard does exactly this)
        const refs = s.project.referenceAssetIds;
        if (refs.length && r() < 0.5) {
          const id = pick(refs);
          s.updateProject(
            (d) => {
              delete d.assets[id];
              d.referenceAssetIds = d.referenceAssetIds.filter((x) => x !== id);
            },
            { label: 'Remove from mood board' },
          );
        } else {
          const m = meta('reference', `Pin ${step}.jpg`, { source: { category: 'cards', file: `pin${step}.jpg`, author: 'Someone' } });
          s.updateProject(
            (d) => {
              d.assets[m.id] = m;
              d.referenceAssetIds.push(m.id);
            },
            { label: 'Add to mood board' },
          );
        }
      }
    }
  } catch (e) {
    // an edit function refusing a random input is not the codec's business
    if (!(e instanceof Error)) throw e;
  }
}

/** The store lacks ids / times until H2: give each entry a stable id from its position. */
function v2(entries: readonly HistoryEntry[], tag: string): HistoryEntryV2<Project>[] {
  return entries.map((e, i) => ({ id: `h_${tag}${i}`, label: e.label, at: 1_797_581_000_000 + i * 1000, project: e.project }));
}

/** The realistic card as an OLD build saved it (xmascard, no scene rig, no capture block, no paper texture / handling), opened (normalized) by this build. */
function oldCard(): Project {
  const j = jsonClone(realisticCard()) as unknown as Record<string, Record<string, unknown>>;
  (j as Record<string, unknown>).format = 'xmascard';
  delete j.lighting.rig;
  delete j.finish.capture;
  delete j.finish.paperTexture;
  delete j.finish.handling;
  return normalizeProject(j);
}

function session(seed: number, actions: number, card: () => Project = realisticCard): { project: Project; past: HistoryEntryV2<Project>[]; future: HistoryEntryV2<Project>[] } {
  setSeededRandom(seed);
  st().setProject(card(), { resetHistory: true });
  const r = mulberry32(seed);
  for (let i = 0; i < actions; i++) randomAction(r, i);
  // end with some undos so the redo side is exercised too
  const undos = 3 + Math.floor(r() * 30);
  for (let i = 0; i < undos; i++) st().undo();
  const s = st();
  return { project: s.project, past: v2(s.past, 'p'), future: v2(s.future, 'f') };
}

function fileOpts(doc: Project, o: Partial<FileEncodeOptions> = {}): FileEncodeOptions {
  const needs = projectNeeds(doc);
  return {
    maxSteps: 150,
    keepRemovedPictures: false,
    packedAssetIds: new Set(needs.filter((id) => sizeOf(id) !== null)),
    missingAssetIds: new Set(needs.filter((id) => sizeOf(id) === null)),
    assetSize: sizeOf,
    assetMeta: (id) => (metas.get(id) as never) ?? null,
    now: 1_797_581_300_000,
    build: 'verify',
    maxJsonBytes: 50_000_000,
    pictureBudget: 1e12,
    ...o,
  };
}

const packed = (ids: Iterable<string>): PackedAsset[] => [...ids].map((id) => ({ id, mime: metas.get(id)?.mime ?? 'image/png', bytes: fakeBytes(sizeOf(id) ?? 10, id.length) }));

/** Saves (encode + real packProject + history.json) and opens (unpackProject + readFileHistory) like io.ts will. */
function saveAndOpen(doc: Project, past: HistoryEntryV2<Project>[], future: HistoryEntryV2<Project>[], o: Partial<FileEncodeOptions> = {}) {
  const opts = fileOpts(doc, o);
  const enc = encodeFileHistory(doc, past, future, opts);
  const bytes = zipWithHistory(doc, packed(opts.packedAssetIds), enc, { extraAssets: packed(enc?.extraAssetIds ?? []) });
  const up = unpackProject(bytes);
  const raw = makeRaw(bytes);
  const registered = new Set(up.assets.keys());
  const res = readFileHistory(raw, up.project, { renamedFrom: null, isRegistered: (id) => registered.has(id), now: FIXED_CLOCK });
  for (const a of res.extraAssets) registered.add(a.meta.id);
  return { enc, bytes, up, raw, res, registered, opts };
}

function compareSide(got: HistoryEntryV2<Project>[], want: HistoryEntryV2<Project>[], n: number, base: (p: Project) => Project, where: string): string[] {
  const bad: string[] = [];
  if (got.length !== n) bad.push(`${where}: ${got.length} restored, ${n} expected`);
  for (let i = 0; i < Math.min(n, got.length); i++) {
    if (got[i].id !== want[i].id || got[i].label !== want[i].label || got[i].at !== want[i].at) bad.push(`${where} ${i}: meta differs`);
    if (!deepEqualJson(got[i].project, base(want[i].project))) bad.push(`${where} ${i} (${want[i].label}): state differs`);
    if (!deepEqualJson(normalizeProject(jsonClone(got[i].project)), got[i].project)) bad.push(`${where} ${i}: not stable under normalizeProject`);
  }
  return bad;
}

const nearFirst = <T,>(past: readonly T[]): T[] => [...past].reverse();
const viaJson = (p: Project): Project => normalizeProject(jsonClone(p));
const viaClone = (p: Project): Project => normalizeProject(structuredClone(p));

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 11, 42];

beforeEach(() => {
  assetSeq = 0;
});
afterAll(() => setSeededRandom(null));

describe.skipIf(!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.H1V_DEBUG)('h1-verify: session stats (debug)', () => {
  it('prints what the sessions contain', () => {
    for (const seed of SEEDS) {
      const s = session(seed, 260);
      const labels = new Map<string, number>();
      for (const e of [...s.past, ...s.future]) labels.set(e.label.replace(/\d+/g, '#'), (labels.get(e.label.replace(/\d+/g, '#')) ?? 0) + 1);
      const def = encodeFileHistory(s.project, s.past, s.future, fileOpts(s.project, { maxJsonBytes: undefined, pictureBudget: undefined }));
      const opt = encodeFileHistory(s.project, s.past, s.future, fileOpts(s.project, { keepRemovedPictures: true }));
      console.log(`seed ${seed}: past ${s.past.length} future ${s.future.length} layers ${s.project.layers.length} assets ${Object.keys(s.project.assets).length}; default kept ${JSON.stringify(def?.kept)} left ${JSON.stringify(def?.left)}; opt-in kept ${JSON.stringify(opt?.kept)} extra ${opt?.extraAssetIds.length}; labels ${[...labels].map(([k, v]) => `${k}:${v}`).join(', ')}`);
    }
  });
});

describe('h1-verify: real store sessions, file round trip (every step, both sides)', () => {
  for (const seed of SEEDS)
    it(`seed ${seed}: opt-in on, generous caps -> every step restores exactly`, () => {
      const s = session(seed, 260);
      expect(s.past.length + s.future.length).toBeGreaterThan(20);
      const { enc, res, registered, up } = saveAndOpen(s.project, s.past, s.future, { keepRemovedPictures: true });
      expect(enc).not.toBeNull();
      const bad = [
        ...compareSide(res.past.slice().reverse(), nearFirst(s.past), enc!.kept.undo, viaJson, 'undo'),
        ...compareSide(res.future, s.future, enc!.kept.redo, viaJson, 'redo'),
      ];
      // with the opt-in and no caps the undo side is complete; the redo side may end only at an undone import
      expect(enc!.kept.undo).toBe(s.past.length);
      expect(res.problems).toEqual([]);
      expect(bad.slice(0, 6)).toEqual([]);
      // every restored snapshot's pictures are registered, handed back to register, or already missing from the card
      const broken = new Set(projectNeeds(up.project).filter((id) => !registered.has(id)));
      for (const e of [...res.past, ...res.future]) for (const id of projectNeeds(e.project)) expect(registered.has(id) || broken.has(id)).toBe(true);
    });

  for (const seed of SEEDS)
    it(`seed ${seed}: defaults (no removed photos) -> what is written restores exactly, and the file never names a picture the card lacks`, () => {
      const s = session(seed, 260);
      const { enc, res, bytes, opts } = saveAndOpen(s.project, s.past, s.future, { maxJsonBytes: undefined, pictureBudget: undefined });
      expect(enc).not.toBeNull();
      expect(enc!.extraAssetIds).toEqual([]);
      const bad = [
        ...compareSide(res.past.slice().reverse(), nearFirst(s.past), enc!.kept.undo, viaJson, 'undo'),
        ...compareSide(res.future, s.future, enc!.kept.redo, viaJson, 'redo'),
      ];
      expect(res.problems).toEqual([]);
      expect(bad.slice(0, 6)).toEqual([]);
      // privacy: every picture id and picture name history.json mentions belongs to the card as saved
      const text = strFromU8(unzipSync(bytes)['history.json']);
      const mentioned = new Set(text.match(/a_(source|mask|generated|reference)\d+/g) ?? []);
      for (const id of mentioned) expect(opts.packedAssetIds.has(id) || opts.missingAssetIds.has(id)).toBe(true);
      for (const m of metas.values()) if (!opts.packedAssetIds.has(m.id)) expect(text.includes(`"${m.name}"`)).toBe(false);
    });
});

describe('h1-verify: sessions on a card an OLD build saved (classic lighting, no capture block)', () => {
  for (const seed of [3, 9, 21])
    it(`seed ${seed}: file and record round trips are exact`, () => {
      const s = session(seed, 200, oldCard);
      const { enc, res } = saveAndOpen(s.project, s.past, s.future, { keepRemovedPictures: true });
      const bad = [
        ...compareSide(res.past.slice().reverse(), nearFirst(s.past), enc!.kept.undo, viaJson, 'file undo'),
        ...compareSide(res.future, s.future, enc!.kept.redo, viaJson, 'file redo'),
      ];
      const out = encodeRecordHistory(s.project, s.past, s.future, { assetSize: sizeOf });
      const ids = new Set(out.assetIds);
      const got = restoreRecordHistory(structuredClone({ project: s.project, history: out.history }), 0, { isRegistered: (id) => ids.has(id) });
      bad.push(...compareSide(got.past.slice().reverse(), nearFirst(s.past), s.past.length, viaClone, 'record undo'), ...compareSide(got.future, s.future, s.future.length, viaClone, 'record redo'));
      expect(res.problems).toEqual([]);
      expect(got.problems).toEqual([]);
      expect(bad.slice(0, 6)).toEqual([]);
    });
});

describe('h1-verify: real store sessions, autosave record round trip', () => {
  for (const seed of SEEDS)
    it(`seed ${seed}: every step, then random offsets`, () => {
      const s = session(seed, 260);
      const out = encodeRecordHistory(s.project, s.past, s.future, { assetSize: sizeOf });
      const rec = structuredClone({ project: s.project, history: out.history });
      const ids = new Set(out.assetIds);
      const got = restoreRecordHistory(rec, 0, { isRegistered: (id) => ids.has(id) });
      const bad = [
        ...compareSide(got.past.slice().reverse(), nearFirst(s.past), s.past.length, viaClone, 'undo'),
        ...compareSide(got.future, s.future, s.future.length, viaClone, 'redo'),
      ];
      expect(got.problems).toEqual([]);
      expect(bad.slice(0, 6)).toEqual([]);
      const r = mulberry32(seed + 99);
      for (let k = 0; k < 5; k++) {
        const off = Math.floor(r() * (s.past.length + s.future.length + 1)) - s.past.length;
        const at = restoreRecordHistory(structuredClone(rec), off, { isRegistered: (id) => ids.has(id) });
        const want = shiftHistory(s.past, s.future, s.project, off)!;
        expect(at.offset).toBe(off);
        expect(deepEqualJson(at.project, viaClone(want.project))).toBe(true);
        expect(at.past.map((e) => e.id)).toEqual(want.past.map((e) => e.id));
        expect(at.future.map((e) => e.id)).toEqual(want.future.map((e) => e.id));
      }
    });
});

describe('h1-verify: the crash note reads the same steps the open restores (peek / summary ids)', () => {
  for (const seed of SEEDS)
    it(`seed ${seed}`, () => {
      const s = session(seed, 260);
      const { res, raw, enc } = saveAndOpen(s.project, s.past, s.future, { maxJsonBytes: undefined, pictureBudget: undefined });
      const peek = peekFileHistory(raw);
      if (enc!.kept.undo + enc!.kept.redo === 0) expect(peek).toBeNull();
      else {
        expect(peek!.undo.map((m) => m.id)).toEqual(res.past.map((e) => e.id).reverse());
        expect(peek!.redo.map((m) => m.id)).toEqual(res.future.map((e) => e.id));
        expect(peek!.left ?? { undo: 0, redo: 0, reason: null }).toEqual(res.left);
      }
      const out = encodeRecordHistory(s.project, s.past, s.future, { assetSize: sizeOf });
      const rec = structuredClone({ project: s.project, history: out.history, savedAt: 5 });
      const sum = summarizeRecordHistory(rec)!;
      const ids = new Set(out.assetIds);
      const got = restoreRecordHistory(rec, 0, { isRegistered: (id) => ids.has(id) });
      expect(sum.undo.map((m) => m.id)).toEqual(got.past.map((e) => e.id).reverse());
      expect(sum.redo.map((m) => m.id)).toEqual(got.future.map((e) => e.id));
    });
});

describe('h1-verify: structural sharing after restore (G6) on real sessions', () => {
  for (const seed of [1, 4, 42])
    it(`seed ${seed}: distinct objects after open <= 1.2x in-session`, () => {
      const s = session(seed, 260);
      const { res, up } = saveAndOpen(s.project, s.past, s.future, { keepRemovedPictures: true });
      const inSession = countDistinct([s.project, ...s.past.map((e) => e.project), ...s.future.map((e) => e.project)]);
      const restored = countDistinct([up.project, ...res.past.map((e) => e.project), ...res.future.map((e) => e.project)]);
      expect(restored / inSession).toBeLessThanOrEqual(GATES.distinctObjectsMaxRatioAfterRestore);
      // the autosave restore too
      const out = encodeRecordHistory(s.project, s.past, s.future, { assetSize: sizeOf });
      const ids = new Set(out.assetIds);
      const got = restoreRecordHistory(structuredClone({ project: s.project, history: out.history }), 0, { isRegistered: (id) => ids.has(id) });
      const fromRecord = countDistinct([got.project, ...got.past.map((e) => e.project), ...got.future.map((e) => e.project)]);
      expect(fromRecord / inSession).toBeLessThanOrEqual(GATES.distinctObjectsMaxRatioAfterRestore);
    });
});

describe('h1-verify: trimming at the byte, step and picture caps (random caps, missing blobs)', () => {
  for (const seed of SEEDS)
    it(`seed ${seed}: the writer's cut is the reader's cut, caps hold, no kept step needs an absent picture`, () => {
      const s = session(seed, 260);
      const r = mulberry32(seed * 31);
      const problems: string[] = [];
      for (let k = 0; k < 8; k++) {
        const ids = [...metas.keys()];
        const noBlob = new Set(ids.filter(() => r() < 0.15));
        const size = (id: string): number | null => (noBlob.has(id) ? null : sizeOf(id));
        const keep = r() < 0.6;
        const maxJson = 2_000 + Math.floor(r() * 120_000);
        const budget = Math.floor(r() * 20_000);
        const maxSteps = [20, 50, 150][Math.floor(r() * 3)];
        const needs = projectNeeds(s.project);
        const o = fileOpts(s.project, {
          maxSteps,
          keepRemovedPictures: keep,
          maxJsonBytes: maxJson,
          pictureBudget: budget,
          assetSize: size,
          packedAssetIds: new Set(needs.filter((id) => size(id) !== null)),
          missingAssetIds: new Set(needs.filter((id) => size(id) === null)),
        });
        const enc = encodeFileHistory(s.project, s.past, s.future, o);
        if (!enc) {
          problems.push(`case ${k}: no history`);
          continue;
        }
        const tag = `case ${k} (keep ${keep}, json ${maxJson}, pics ${budget}, steps ${maxSteps})`;
        const bytes = zipWithHistory(s.project, packed(o.packedAssetIds), enc, { extraAssets: packed(enc.extraAssetIds) });
        const files = unzipSync(bytes);
        if (files['history.json'].length > maxJson) problems.push(`${tag}: history.json ${files['history.json'].length} B > ${maxJson}`);
        if (enc.extraPictureBytes > budget) problems.push(`${tag}: pictures ${enc.extraPictureBytes} > ${budget}`);
        if (!keep && enc.extraAssetIds.length) problems.push(`${tag}: extra pictures without the opt-in`);
        if (enc.kept.undo > maxSteps || enc.kept.redo > maxSteps) problems.push(`${tag}: too many steps`);
        if (enc.left.undo !== s.past.length - enc.kept.undo || enc.left.redo !== s.future.length - enc.kept.redo) problems.push(`${tag}: left ${JSON.stringify(enc.left)} does not add up`);
        const extra = new Set(enc.extraAssetIds);
        const ok = (id: string) => o.packedAssetIds.has(id) || o.missingAssetIds.has(id) || extra.has(id);
        nearFirst(s.past)
          .slice(0, enc.kept.undo)
          .forEach((e, i) => projectNeeds(e.project).forEach((id) => !ok(id) && problems.push(`${tag}: undo ${i} needs ${id}`)));
        s.future.slice(0, enc.kept.redo).forEach((e, i) => projectNeeds(e.project).forEach((id) => !ok(id) && problems.push(`${tag}: redo ${i} needs ${id}`)));
        // the reader keeps exactly what the writer kept
        const up = unpackProject(bytes);
        const reg = new Set(up.assets.keys());
        const res = readFileHistory(makeRaw(bytes), up.project, { renamedFrom: null, isRegistered: (id) => reg.has(id), now: FIXED_CLOCK });
        if (res.past.length !== enc.kept.undo || res.future.length !== enc.kept.redo) problems.push(`${tag}: reader kept ${res.past.length}+${res.future.length}, writer ${enc.kept.undo}+${enc.kept.redo}: ${res.problems[0]}`);
        if (res.left.undo !== enc.left.undo || res.left.redo !== enc.left.redo) problems.push(`${tag}: reader left ${JSON.stringify(res.left)} vs writer ${JSON.stringify(enc.left)}`);
      }
      expect(problems.slice(0, 6)).toEqual([]);
    });
});

describe('h1-verify: frozen inputs (the store freezes; normalizeProject shares)', () => {
  it('readFileHistory and restoreRecordHistory never mutate a deep-frozen card, record or history', () => {
    const s = session(13, 200);
    const opts = fileOpts(s.project, { keepRemovedPictures: true });
    const enc = encodeFileHistory(s.project, s.past, s.future, opts)!;
    const bytes = zipWithHistory(s.project, packed(opts.packedAssetIds), enc, { extraAssets: packed(enc.extraAssetIds) });
    const up = unpackProject(bytes);
    const main = deepFreeze(up.project);
    const before = JSON.stringify(main);
    const reg = new Set(up.assets.keys());
    const res = readFileHistory(makeRaw(bytes), main, { renamedFrom: null, isRegistered: (id) => reg.has(id), now: FIXED_CLOCK });
    expect(res.problems).toEqual([]);
    expect(res.past.length).toBe(enc.kept.undo);
    expect(JSON.stringify(main)).toBe(before);
    const out = encodeRecordHistory(s.project, s.past, s.future, { assetSize: sizeOf });
    const rec = deepFreeze(structuredClone({ project: s.project, history: out.history }));
    const recBefore = JSON.stringify(rec);
    const ids = new Set(out.assetIds);
    const got = restoreRecordHistory(rec, -3, { isRegistered: (id) => ids.has(id) });
    expect(got.problems).toEqual([]);
    expect(JSON.stringify(rec)).toBe(recBefore);
  });
});

describe('h1-verify: second generation (open -> edit -> save -> open)', () => {
  for (const seed of [2, 5, 11])
    it(`seed ${seed}`, () => {
      const s = session(seed, 200);
      const g1 = saveAndOpen(s.project, s.past, s.future, { keepRemovedPictures: true });
      // install the opened card and its history in the real store, then keep editing
      useStore.setState({ project: g1.up.project, past: g1.res.past.map((e) => ({ project: e.project, label: e.label })), future: g1.res.future.map((e) => ({ project: e.project, label: e.label })), dirty: false, selection: [] });
      const r = mulberry32(seed * 3);
      for (let i = 0; i < 80; i++) randomAction(r, 1000 + i);
      const st2 = st();
      const past2 = v2(st2.past, 'q');
      const future2 = v2(st2.future, 'g');
      const g2 = saveAndOpen(st2.project, past2, future2, { keepRemovedPictures: true });
      const bad = [
        ...compareSide(g2.res.past.slice().reverse(), nearFirst(past2), g2.enc!.kept.undo, viaJson, 'undo'),
        ...compareSide(g2.res.future, future2, g2.enc!.kept.redo, viaJson, 'redo'),
      ];
      expect(g2.res.problems).toEqual([]);
      expect(bad.slice(0, 6)).toEqual([]);
    });
});
