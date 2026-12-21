/**
 * Capture settings (model/capture.ts, model/captureLayout.ts, model/captureStyles.ts): the contract's self test
 * (CAPTURE CONTRACT PART 8) plus normalisation fuzz, key stability, layout invariants, white balance, migration,
 * renderable fallbacks, the scene keys and the A0 bridge the renderer / Render tab read until FINISH_FS retires.
 * (The tile-grid checks of PART 8 move to render/capture/plan.ts with alignFor / apronFor / tileGrid, step A1.)
 */
import { describe, expect, it } from 'vitest';
import type { CaptureSettings, Finish } from '../types';
import { CAPTURE_MODES } from '../types';
import {
  DEFAULT_CAPTURE,
  LEGACY_PHOTO,
  LEGACY_SCAN_DEPTH_BLUR,
  VHS_STAMP_DEFAULT,
  RETRO_PALETTES,
  cameraSectionKey,
  captureFeatures,
  captureFinish,
  captureFor,
  captureFromLegacy,
  captureKey,
  captureLighting,
  captureSceneKey,
  captureWhiteBalance,
  copyCamera,
  featuresThrough,
  finishFor,
  finishPassFields,
  finishSceneKey,
  grainScale,
  isStampDate,
  legacyCameraEdit,
  legacyMirror,
  legacyMode,
  migrateFinish,
  normalizeCapture,
  renderableCapture,
  resolveCapture,
  scannerBlur,
  stampLines,
  wbTarget,
  whiteBalanceChoice,
  whiteBalancePatch,
  withCapture,
  withWhiteBalance,
} from '../capture';
import { captureLayout, nativeGrid as captureRaster, captureShowsTable, osdNominalHeight, osdRect, outputSize, stampTextHeight } from '../captureLayout';
import {
  DEFAULT_STYLE_ID,
  LEGACY_STYLE_FINISH,
  STYLE_CAPTURE,
  cameraSectionValue,
  isCameraFromStyle,
  legacyStyleFinish,
  styleCapture,
  type StyleId,
} from '../captureStyles';
import { STYLES } from '../styles';
import { DEFAULT_FINISH, createProject, styleScene } from '../factory';

const STYLE_IDS = Object.keys(LEGACY_STYLE_FINISH) as StyleId[];
const CARD = { widthPx: 1500, heightPx: 2100, dpi: 300 };
const plain = (showSurface = false): Finish => ({ mode: 'photo', vignette: 0, grain: 0, showSurface });

/** Seeded PRNG (mulberry32): the fuzz is the same on every run. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('contract self test (PART 8)', () => {
  it('stamps [L6]', () => {
    expect(stampLines({ show: true, date: '1998-12-24', time: '' }, 'film')).toEqual(["'98 12 24"]);
    expect(stampLines({ show: true, date: '1994-12-24', time: '' }, 'vhs-ntsc')).toEqual(['DEC 24 1994']);
    expect(stampLines({ show: true, date: '1994-12-24', time: '19:42' }, 'vhs-ntsc')).toEqual(['DEC 24 1994', '7:42 PM']);
    expect(stampLines({ show: true, date: '1994-12-24', time: '00:05' }, 'vhs-pal')).toEqual(['24.12.1994', '00:05']);
    expect([isStampDate('1994-02-30'), isStampDate('1994-13-01'), isStampDate('2000-02-29'), isStampDate('1899-12-31')]).toEqual([false, false, true, false]);
  });

  it('migration [R1][L5]: no style capture leaks into an old file; new files round-trip', () => {
    for (const id of STYLE_IDS) {
      const L = LEGACY_STYLE_FINISH[id];
      const def: Finish = { ...L, paperTexture: 1, handling: 0.35, ...finishFor(STYLE_CAPTURE[id]) };
      const old = { mode: L.mode, vignette: L.vignette, grain: L.grain, showSurface: L.showSurface };
      const m = migrateFinish(def, old, legacyStyleFinish(id));
      expect(m.capture, id).toBeUndefined();
      const rc = resolveCapture(m);
      expect(legacyMirror(rc).mode, id).toBe(L.mode);
      expect(resolveCapture(m), `${id}: memoised`).toBe(rc);
      expect(isCameraFromStyle(m, id), `${id}: untouched old file`).toBe(true);
      const nf = withCapture(m, STYLE_CAPTURE[id]);
      const back = migrateFinish(def, JSON.parse(JSON.stringify(nf)));
      expect(captureKey(resolveCapture(back)), id).toBe(captureKey(STYLE_CAPTURE[id]));
      expect(isCameraFromStyle(back, id), `${id}: new card`).toBe(true);
    }
  });

  it('an old build edit wins; a moved legacy slider goes to the active block', () => {
    const film = withCapture({ mode: 'photo', vignette: 0.3, grain: 0.1, showSurface: false }, captureFor('film'));
    expect(resolveCapture(migrateFinish(film, { ...film, mode: 'scan' })).mode).toBe('scanner');
    expect(resolveCapture({ ...film, vignette: 0.7 }).film.vignette).toBe(0.7);
  });

  it("legacy numbers, zine's colour scan, normalisation fallbacks", () => {
    expect(scannerBlur(LEGACY_SCAN_DEPTH_BLUR).capMm.toFixed(3)).toBe('0.550');
    expect(scannerBlur(LEGACY_SCAN_DEPTH_BLUR).kMmPerMm).toBeCloseTo(0.07, 6);
    // depth blur 0 is sharp (the old formula had a 0.02 floor); the new default is a hint (cap 0.029 mm)
    expect(scannerBlur(0)).toEqual({ kMmPerMm: 0, capMm: 0 });
    expect(scannerBlur(DEFAULT_CAPTURE.scanner.depthBlur).capMm).toBeCloseTo(0.0286, 4);
    // from the legacy value up it is the old 0.02 + 0.13 x depthBlur: the slider's top and stored values >= .385
    // (e.g. the old new-card default .5) blur exactly as before; continuous and increasing over the whole range
    for (const d of [0.385, 0.5, 0.75, 1]) expect(scannerBlur(d).kMmPerMm, `${d}`).toBeCloseTo(0.02 + 0.13 * d, 3);
    expect(scannerBlur(1).kMmPerMm).toBeCloseTo(0.15, 3);
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const k = scannerBlur(i / 100).kMmPerMm;
      expect(k).toBeGreaterThan(prev);
      expect(k - Math.max(prev, 0)).toBeLessThan(0.003);
      prev = k;
    }
    expect([grainScale(0), grainScale(0.5), grainScale(1)]).toEqual([0, 1, 3]);
    // the zine is a colour scan again (the legacy zine was one; the photocopy lost the content)
    expect([STYLE_CAPTURE.zine.mode, STYLE_CAPTURE.zine.scanner.kind, STYLE_CAPTURE.zine.scanner.depthBlur]).toEqual(['scanner', 'colour', 0.02]);
    const n = normalizeCapture({ mode: 'retro', retro: { variant: 'onebit', palette: 'adaptive' }, crt: { screen: 'trinitron' } }, DEFAULT_CAPTURE);
    expect(n.retro.palette).toBe('mono');
    expect(n.crt.screen).toBe('flat');
  });

  it('layout [L2][L4]: framing, instant border, native grids, OSD', () => {
    const card = captureLayout(CARD, plain(), captureFor('vhs'));
    expect(outputSize(card, 1)).toEqual({ w: 1500, h: 2100 });
    const whole = captureLayout(CARD, plain(), captureFor('vhs', { vhs: { framing: 'frame' } }));
    const ws = outputSize(whole, 1);
    expect(Math.abs(ws.w / ws.h - 4 / 3)).toBeLessThanOrEqual(0.002);
    expect(whole.surround).toBe('black');
    const inst = captureLayout(CARD, plain(true), captureFor('film', { film: { stock: 'instant' } }));
    expect(inst.frameRect[3] - inst.imageRect[3]).toBeGreaterThan(inst.imageRect[1] - inst.frameRect[1]);
    const vr = captureRaster(card, captureFor('vhs'));
    expect(vr ? [vr.nativeW, vr.nativeH] : null).toEqual([343, 480]);
    const osd = osdRect(card);
    expect(osd[0] >= 0 && osd[1] >= 0 && osd[2] <= 1500 && osd[3] <= 2100).toBe(true);
    const wosd = osdRect(whole);
    expect(wosd[0]).toBeGreaterThan(whole.frameRect[0]);
    expect(wosd[3]).toBeLessThan(whole.frameRect[3]);
    const rr = captureRaster(whole, captureFor('retro', { retro: { framing: 'frame', resolution: 'low' } }));
    expect(rr ? [rr.nativeW, rr.nativeH] : null).toEqual([320, 200]);
    // the 90s computer art default is the crisper medium resolution
    const rm = captureRaster(whole, captureFor('retro', { retro: { framing: 'frame' } }));
    expect(rm ? [rm.nativeW, rm.nativeH] : null).toEqual([640, 480]);
  });

  it('white balance [L3]: one control, device opt-in', () => {
    expect(whiteBalanceChoice(DEFAULT_CAPTURE, { autoWhiteBalance: true })).toBe('mood');
    expect(whiteBalanceChoice(DEFAULT_CAPTURE, { autoWhiteBalance: false })).toBe('manual');
    expect(wbTarget(DEFAULT_CAPTURE, [1.2, 1, 0.6])).toBeNull();
    const sc = wbTarget(captureFor('scanner', { whiteBalance: 'device' }), [1.2, 1, 0.6]);
    expect(sc ? sc.map((x) => x.toFixed(3)) : null).toEqual(['1.000', '1.000', '1.000']);
  });

  it('review additions [RV1][RV2]: legacy style finish for missing fields, corrupt capture ignored, legacy scan / photo', () => {
    const zineDef: Finish = { ...LEGACY_STYLE_FINISH.zine, paperTexture: 1, handling: 0.35, ...finishFor(STYLE_CAPTURE.zine) };
    const noFin = migrateFinish(zineDef, undefined, legacyStyleFinish('zine'));
    expect([noFin.mode, noFin.vignette, noFin.grain, !!noFin.capture]).toEqual(['scan', 0.1, 0.35, false]);
    const corrupt = migrateFinish(zineDef, { mode: 'scan', vignette: 0.1, grain: 0.35, showSurface: false, capture: null }, legacyStyleFinish('zine'));
    expect(corrupt.capture).toBeUndefined();
    const oldScan: Finish = { mode: 'scan', vignette: 0.1, grain: 0.35, showSurface: true };
    expect([resolveCapture(oldScan).scanner.sharpening, resolveCapture(oldScan).scanner.dust]).toEqual([0, 0]);
    expect(resolveCapture({ mode: 'photo', vignette: 0.3, grain: 0.12, showSurface: false }).camera.glow).toBe(LEGACY_PHOTO.glow);
    expect(captureLayout(CARD, oldScan, resolveCapture(oldScan)).surround).toBe('table');
    expect(legacyStyleFinish('no-such-style')).toEqual(LEGACY_STYLE_FINISH[DEFAULT_STYLE_ID]);
    expect(DEFAULT_STYLE_ID).toBe('cutglue');
  });

  it("[RV3] white balance is the Mood section's: device WB on an old file is not a camera change", () => {
    const oldZine: Finish = { mode: 'scan', vignette: 0.1, grain: 0.35, showSurface: false, paperTexture: 1, handling: 0 };
    expect(withWhiteBalance(oldZine, 'mood')).toBe(oldZine);
    const zDev = withWhiteBalance(oldZine, 'device');
    expect([captureWhiteBalance(zDev), !!zDev.capture, zDev.mode]).toEqual(['device', true, 'scan']);
    expect(isCameraFromStyle(zDev, 'zine')).toBe(true);
    const nz = withCapture(oldZine, STYLE_CAPTURE.zine);
    expect(cameraSectionValue(withWhiteBalance(nz, 'device'))).toBe(cameraSectionValue(nz));
    expect(cameraSectionValue(oldZine)).toBe(cameraSectionValue(withCapture(oldZine, resolveCapture(oldZine))));
  });

  it('[RV5][RV9] scene keys: a capture slider moves the mirror, never the scene key; clay is a scene override', () => {
    const oldZine: Finish = { mode: 'scan', vignette: 0.1, grain: 0.35, showSurface: false, paperTexture: 1, handling: 0 };
    const f1 = withCapture(oldZine, captureFor('film'));
    const f2 = withCapture(f1, { ...f1.capture!, film: { ...f1.capture!.film, vignette: 0.7 } });
    expect(f2.vignette).not.toBe(f1.vignette); // premise
    expect(finishSceneKey(f2)).toBe(finishSceneKey(f1));
    expect(captureSceneKey(CARD, f2, f2.capture!)).toBe(captureSceneKey(CARD, f1, f1.capture!));
    expect(captureSceneKey(CARD, f1, captureFor('render'))).not.toBe(captureSceneKey(CARD, f1, captureFor('render', { render: { variant: 'clay' } })));
    // the table flag and the paper look ARE scene inputs
    expect(finishSceneKey({ ...f1, showSurface: true })).not.toBe(finishSceneKey(f1));
    expect(finishSceneKey({ ...f1, handling: 0.5 })).not.toBe(finishSceneKey(f1));
  });

  it('[RV6] renderableCapture: cut / unshipped sub-types fall back inside their mode', () => {
    const A = featuresThrough('A');
    const C = featuresThrough('C');
    expect(renderableCapture(captureFor('retro'), A).mode).toBe('clean');
    expect(renderableCapture(captureFor('vhs'), A).mode).toBe('camera');
    expect(renderableCapture(captureFor('film', { film: { stock: 'toy' } }), A).film.stock).toBe('colour');
    const noE3d = new Set(C);
    noE3d.delete('render.early3d');
    const e3 = renderableCapture(captureFor('render', { render: { variant: 'early3d' } }), noE3d);
    expect([e3.mode, e3.render.variant]).toEqual(['render', 'studio']);
    const noPix = new Set(C);
    noPix.delete('retro.pixel');
    const px = renderableCapture(captureFor('retro', { retro: { variant: 'pixel', palette: 'shades4' } }), noPix);
    expect([px.mode, px.retro.variant, px.retro.palette]).toEqual(['retro', 'colours256', 'adaptive']);
    const noCrtRetro = new Set(C);
    noCrtRetro.delete('crt.content.retro');
    expect(renderableCapture(captureFor('crt', { crt: { content: 'retro' } }), noCrtRetro).crt.content).toBe('card');
    for (const m of CAPTURE_MODES) {
      const r = renderableCapture(captureFor(m, { vhs: { framing: 'frame' } }), A);
      expect(captureFeatures(r).every((x) => A.has(x)), `renderable ${m}`).toBe(true);
    }
    // everything shipped: unchanged
    for (const m of CAPTURE_MODES) expect(captureKey(renderableCapture(captureFor(m), C))).toBe(captureKey(captureFor(m)));
  });

  it('[RV7] stampTextHeight: the OSD date fits a narrow 600 x 2100 card; 5x7 keeps the nominal height', () => {
    const narrow = { widthPx: 600, heightPx: 2100, dpi: 300 };
    const nl = captureLayout(narrow, plain(), captureFor('vhs'));
    const no = osdRect(nl);
    const lines = stampLines(VHS_STAMP_DEFAULT, 'vhs-ntsc');
    const th = stampTextHeight(no, lines, osdNominalHeight(nl));
    expect(th).toBeGreaterThan(0);
    expect(th * 0.72 * lines[0].length).toBeLessThanOrEqual(no[2] - no[0]);
    expect(th).toBeLessThan(osdNominalHeight(nl));
    const card = captureLayout(CARD, plain(), captureFor('vhs'));
    expect(stampTextHeight(osdRect(card), lines, osdNominalHeight(card))).toBe(osdNominalHeight(card));
  });

  it('[RV8] the compact flash offset is part of the lighting request', () => {
    const fl = captureLighting(captureFor('camera', { camera: { body: 'compact', flash: true } }));
    expect(fl.cameraFlash ? [fl.cameraFlash.sizeMm, fl.cameraFlash.offsetMm] : null).toEqual([8, 40]);
  });
});

describe('normalizeCapture (fuzz x500)', () => {
  const r = rng(0x5eed);
  const junkValues = (): unknown[] => [undefined, null, true, false, -1, 0, 0.5, 1, 2, NaN, Infinity, -0.3, 'x', '', 'auto', '#12ab9f', '#zzzzzz', [], {}, [1, 2], { a: 1 }];
  const pick = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)];
  /** Random junk shaped like a capture: real keys with random values, real enum values, unknown keys. */
  function junk(depth: number, like: unknown): unknown {
    if (like && typeof like === 'object' && !Array.isArray(like) && depth < 3) {
      if (r() < 0.1) return pick(junkValues());
      const o: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(like)) if (r() < 0.8) o[k] = junk(depth + 1, v);
      if (r() < 0.2) o.extra = pick(junkValues());
      return o;
    }
    const x = r();
    if (x < 0.3) return pick(junkValues());
    if (typeof like === 'number') return x < 0.7 ? r() : r() * 4 - 2;
    if (typeof like === 'string') return x < 0.6 ? like : pick(['tv', 'flat', 'monitor', 'trinitron', 'pal', 'ntsc', 'SP', 'EP', 'retro', 'mono', 'shades4', 'colour', 'bw', '1994-12-24', '19:42', '25:00']);
    return like;
  }
  const allModes = CAPTURE_MODES.map((m) => captureFor(m));

  it('is total, valid, idempotent and key-stable on 500 random inputs', () => {
    for (let i = 0; i < 500; i++) {
      const like = pick(allModes);
      const input = junk(0, { ...like, mode: pick([...CAPTURE_MODES, 'nope', 3]) });
      const fb = pick(allModes);
      const n = normalizeCapture(input, fb);
      // complete: every key of the default, same order
      expect(Object.keys(n)).toEqual(Object.keys(DEFAULT_CAPTURE));
      for (const k of Object.keys(DEFAULT_CAPTURE) as (keyof CaptureSettings)[]) {
        const d = DEFAULT_CAPTURE[k];
        if (d && typeof d === 'object') expect(Object.keys(n[k] as object), `${i}:${k}`).toEqual(Object.keys(d));
      }
      expect(CAPTURE_MODES).toContain(n.mode);
      expect(Number.isInteger(n.seed) && n.seed >= 0 && n.seed < 65536).toBe(true);
      // every number finite and in 0..1 except the enum numbers (megapixels, push, generations)
      const walk = (o: object, path: string): void => {
        for (const [k, v] of Object.entries(o)) {
          if (v && typeof v === 'object') walk(v, `${path}.${k}`);
          else if (typeof v === 'number' && !['seed', 'megapixels', 'push', 'generations', 'stampScale'].includes(k)) {
            expect(Number.isFinite(v) && v >= 0 && v <= 1,`${i}${path}.${k}=${v}`).toBe(true);
          }
        }
      };
      walk(n, '');
      expect(RETRO_PALETTES[n.retro.variant]).toContain(n.retro.palette);
      expect(isStampDate(n.film.stamp.date) && isStampDate(n.vhs.stamp.date)).toBe(true);
      // idempotent, and the key does not depend on the fallback once complete
      const again = normalizeCapture(n, DEFAULT_CAPTURE);
      expect(again).toEqual(n);
      expect(captureKey(again)).toBe(captureKey(n));
      // survives a JSON round trip unchanged
      expect(normalizeCapture(JSON.parse(JSON.stringify(n)), fb)).toEqual(n);
    }
  });
});

describe('captureKey', () => {
  it('is stable: independent of key order, unchanged by inactive blocks, changed by the active one', () => {
    const c = captureFor('film');
    const reversed = (o: object): object => Object.fromEntries(Object.entries(o).reverse().map(([k, v]) => [k, v && typeof v === 'object' ? reversed(v) : v]));
    const shuffled = reversed(c);
    expect(Object.keys(shuffled)[0]).toBe('antique'); // premise: a different key order
    expect(captureKey(normalizeCapture(shuffled, DEFAULT_CAPTURE))).toBe(captureKey(c));
    expect(captureKey({ ...c, vhs: { ...c.vhs, wear: 0.99 } })).toBe(captureKey(c)); // vhs inactive
    expect(captureKey({ ...c, film: { ...c.film, grain: 0.1 } })).not.toBe(captureKey(c));
    expect(captureKey({ ...c, seed: 7 })).not.toBe(captureKey(c));
    expect(captureKey({ ...c, whiteBalance: 'device' })).not.toBe(captureKey(c));
    // CRT borrows the VHS block for a VHS signal
    const crt = captureFor('crt', { crt: { signal: 'vhs' } });
    expect(captureKey({ ...crt, vhs: { ...crt.vhs, wear: 0.99 } })).not.toBe(captureKey(crt));
    expect(captureKey({ ...crt, film: { ...crt.film, grain: 0.01 } })).toBe(captureKey(crt));
  });

  it("the legacy derivation's camera key is pinned to HEAD e5443d1 (old files' 'untouched camera' compare)", () => {
    // literal keys computed with the e5443d1 code: a change of the new-card defaults must never move them
    // (captureFromLegacy writes every field it relies on; isCameraFromStyle compares with cameraSectionKey of it)
    expect(cameraSectionKey(captureFromLegacy({ mode: 'photo', vignette: 0.3, grain: 0.2 }))).toBe(
      '{"mode":"camera","seed":0,"wb":"mood","camera":{"body":"dslr","noise":0.2265625,"vignette":0.3,"depthOfField":0,"focus":"front","glow":0.1,"lens":0.3,"megapixels":2,"jpeg":0.45,"flash":true}}',
    );
    expect(cameraSectionKey(captureFromLegacy({ mode: 'scan', vignette: 0.1, grain: 0.2 }))).toBe(
      '{"mode":"scanner","seed":0,"wb":"mood","scanner":{"kind":"colour","depthBlur":0.385,"dust":0,"lid":"closed","showBed":false,"sharpening":0,"noise":0.2,"copier":"bw","toner":0.5,"grit":0.35,"generations":1}}',
    );
    expect(cameraSectionKey(captureFromLegacy({ mode: 'clean', vignette: 0.05, grain: 0.05 }))).toBe(
      '{"mode":"clean","seed":0,"wb":"mood","clean":{"vignette":0.05,"grain":0.05}}',
    );
  });
});

describe('captureLayout invariants', () => {
  const canvases = [CARD, { widthPx: 2100, heightPx: 1500, dpi: 300 }, { widthPx: 600, heightPx: 2100, dpi: 300 }, { widthPx: 1200, heightPx: 1200, dpi: 150 }];
  const contains = (a: number[], b: number[]) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];
  const captures: CaptureSettings[] = [];
  for (const m of CAPTURE_MODES) {
    captures.push(captureFor(m));
    captures.push(captureFor(m, { vhs: { framing: 'frame' }, crt: { framing: 'frame' }, retro: { framing: 'frame' } }));
  }
  captures.push(captureFor('film', { film: { stock: 'instant' } }), captureFor('antique', { antique: { border: true } }));
  captures.push(captureFor('scanner', { scanner: { showBed: true } }), captureFor('render', { render: { backdrop: 'table' } }));

  it('rects are integer, nested and contain the card; the frame framing is 4:3; the OSD is inside the picture', () => {
    for (const cv of canvases)
      for (const c of captures)
        for (const table of [false, true]) {
          const L = captureLayout(cv, plain(table), c);
          const tag = `${cv.widthPx}x${cv.heightPx} ${captureKey(c)} table=${table}`;
          for (const r of [L.sceneRect, L.frameRect, L.imageRect]) expect(r.every(Number.isInteger), tag).toBe(true);
          expect(L.imageRect, tag).toEqual(L.sceneRect);
          expect(contains(L.frameRect, L.imageRect), tag).toBe(true);
          expect(contains(L.sceneRect, [0, 0, cv.widthPx, cv.heightPx]), tag).toBe(true);
          const o = outputSize(L, 2);
          expect(o.w > 0 && o.h > 0, tag).toBe(true);
          if (L.framing === 'frame') {
            const fw = L.frameRect[2] - L.frameRect[0];
            const fh = L.frameRect[3] - L.frameRect[1];
            expect(Math.abs(fw / fh - 4 / 3), tag).toBeLessThan(0.01);
          }
          if (L.framing === 'card' && L.surround === 'none') expect(L.sceneRect.map((v) => v + 0), tag).toEqual([0, 0, cv.widthPx, cv.heightPx]);
          const osd = osdRect(L);
          expect(contains(L.imageRect, osd), tag).toBe(true);
          const ras = captureRaster(L, c);
          if (ras) {
            expect(ras.rect, tag).toEqual(L.sceneRect);
            expect(ras.nativeW >= 8 && ras.nativeH >= 8 && Math.max(ras.nativeW, ras.nativeH) <= 4096, tag).toBe(true);
          }
        }
  });

  it("[A0] the legacy table flag: every capture-less file shows the table exactly when showSurface (today's renderRect)", () => {
    for (const mode of ['clean', 'scan', 'photo'] as const)
      for (const showSurface of [false, true]) {
        const f: Finish = { mode, vignette: 0.2, grain: 0.2, showSurface };
        expect(captureShowsTable(f)).toBe(showSurface);
        const L = captureLayout(CARD, f, resolveCapture(f));
        const m = showSurface ? Math.round(1500 * 0.09) : 0;
        expect(L.sceneRect.map((v) => v + 0)).toEqual([-m + 0, -m + 0, 1500 + m, 2100 + m]); // = Renderer.renderRect today
      }
    for (const id of STYLE_IDS) expect(captureShowsTable({ ...DEFAULT_FINISH, ...finishFor(STYLE_CAPTURE[id], LEGACY_STYLE_FINISH[id].showSurface) })).toBe(LEGACY_STYLE_FINISH[id].showSurface);
  });
});

describe('white balance', () => {
  const oldCard: Finish = { mode: 'photo', vignette: 0.3, grain: 0.12, showSurface: false, paperTexture: 1, handling: 0 };

  it('withWhiteBalance: mood on a capture-less file is a no-op; device creates the block; back to mood keeps it equal', () => {
    expect(withWhiteBalance(oldCard, 'mood')).toBe(oldCard);
    const dev = withWhiteBalance(oldCard, 'device');
    expect(dev.capture?.whiteBalance).toBe('device');
    // only the choice changed: block = the derivation, legacy fields unchanged
    expect({ ...dev.capture!, whiteBalance: 'mood' }).toEqual(resolveCapture(oldCard));
    expect([dev.mode, dev.vignette, dev.grain, dev.showSurface]).toEqual([oldCard.mode, oldCard.vignette, oldCard.grain, oldCard.showSurface]);
    const back = withWhiteBalance(dev, 'mood');
    expect(captureWhiteBalance(back)).toBe('mood');
    expect(cameraSectionValue(back)).toBe(cameraSectionValue(oldCard));
    // a no-op write on a block returns the same object (no needless undo step / re-render)
    expect(withWhiteBalance(back, 'mood')).toBe(back);
  });

  it('round-trips every choice through whiteBalancePatch / whiteBalanceChoice', () => {
    for (const mode of CAPTURE_MODES) {
      for (const choice of ['mood', 'device', 'manual'] as const) {
        const p = whiteBalancePatch(choice);
        const c = { ...captureFor(mode), whiteBalance: p.captureWhiteBalance };
        const got = whiteBalanceChoice(c, { autoWhiteBalance: p.autoWhiteBalance });
        // Clean has no device: 'device' reads as 'mood' there
        expect(got, `${mode} ${choice}`).toBe(mode === 'clean' && choice === 'device' ? 'mood' : choice);
      }
    }
  });

  it('survives a file round trip', () => {
    const def: Finish = { ...LEGACY_STYLE_FINISH.diorama, paperTexture: 1, handling: 0.35, ...finishFor(STYLE_CAPTURE.diorama) };
    const dev = withWhiteBalance(oldCard, 'device');
    const back = migrateFinish(def, JSON.parse(JSON.stringify(dev)), legacyStyleFinish('diorama'));
    expect(captureWhiteBalance(back)).toBe('device');
    expect(back).toEqual(dev);
  });
});

describe('migrateFinish', () => {
  const def: Finish = { ...LEGACY_STYLE_FINISH.zine, paperTexture: 1, handling: 0.35, ...finishFor(STYLE_CAPTURE.zine) };

  it('keeps capture-less files capture-less, with exactly their legacy fields', () => {
    const old = { mode: 'photo', vignette: 0.42, grain: 0.77, showSurface: true, paperTexture: 1.3, handling: 0.2 };
    const m = migrateFinish(def, old, legacyStyleFinish('zine'));
    expect(m).toEqual(old);
    // photo grain above 0.5 is out of the camera's reach: the stored mirror is what the finish pass reads
    expect(finishPassFields(m)).toEqual({ mode: 'photo', vignette: 0.42, grain: 0.77 });
  });

  it('fills missing legacy fields from the style as it was (not from the new capture), clamps junk', () => {
    const m = migrateFinish(def, { vignette: 7, grain: 'x', mode: 'film' }, legacyStyleFinish('zine'));
    expect([m.mode, m.vignette, m.grain, m.showSurface, m.capture]).toEqual(['scan', 1, 0.35, false, undefined]);
    expect(m.paperTexture).toBe(1); // zip.ts applies the old-file paper look after this
  });

  it('a new-build file: block normalised, mirror rewritten from the block', () => {
    const c = captureFor('film', { film: { grain: 0.5, vignette: 0.4 } });
    const nf = withCapture({ ...plain(), paperTexture: 1, handling: 0.35 }, c);
    const json = JSON.parse(JSON.stringify(nf));
    json.capture.film.grain = 9; // junk inside the block: clamped
    json.grain = 0.6; // mirror of the junk value (an old build would not touch the block)
    const m = migrateFinish(def, json);
    expect(m.capture!.film.grain).toBe(1);
    expect(m.grain).toBeCloseTo(legacyMirror(m.capture!).grain, 9);
  });

  it('an old build switched the mode: its edit wins and the stale block is dropped', () => {
    const nf = withCapture({ ...plain(), paperTexture: 1, handling: 0.35 }, captureFor('vhs'));
    const m = migrateFinish(def, { ...JSON.parse(JSON.stringify(nf)), mode: 'clean', vignette: 0.1, grain: 0.05 });
    expect(m.capture).toBeUndefined();
    expect(resolveCapture(m)).toEqual(captureFromLegacy({ mode: 'clean', vignette: 0.1, grain: 0.05 }));
  });

  it('an old build moved a legacy slider: routed to the active block', () => {
    const nf = withCapture({ ...plain(), paperTexture: 1, handling: 0.35 }, captureFor('phone'));
    const m = migrateFinish(def, { ...JSON.parse(JSON.stringify(nf)), vignette: 0.55 });
    expect(m.capture!.phone.vignette).toBe(0.55);
    expect(m.vignette).toBe(0.55);
  });
});

describe('styles', () => {
  it("the styles' legacy finish fields equal the frozen LEGACY_STYLE_FINISH", () => {
    expect(STYLES.map((s) => s.id).sort()).toEqual([...STYLE_IDS].sort());
    for (const s of STYLES) {
      const f = s.finish ?? {};
      expect({ mode: f.mode, vignette: f.vignette, grain: f.grain, showSurface: f.showSurface }, s.id).toEqual(LEGACY_STYLE_FINISH[s.id as StyleId]);
      expect(s.finish?.capture, s.id).toBeUndefined();
    }
  });

  it('a new card of every style carries its STYLE_CAPTURE (a copy) and the matching mirror', () => {
    for (const id of STYLE_IDS) {
      const p = createProject({ styleId: id });
      expect(p.finish.capture, id).toEqual(STYLE_CAPTURE[id]);
      expect(p.finish.capture, id).not.toBe(STYLE_CAPTURE[id]);
      expect({ mode: p.finish.mode, vignette: p.finish.vignette, grain: p.finish.grain }, id).toEqual(legacyMirror(STYLE_CAPTURE[id]));
      expect(p.finish.showSurface, id).toBe(LEGACY_STYLE_FINISH[id].showSurface);
      expect(resolveCapture(p.finish), id).toBe(p.finish.capture); // block and mirror agree
      expect(isCameraFromStyle(p.finish, id), id).toBe(true);
      expect(styleScene(id).finish, id).toEqual(p.finish);
      expect(styleScene(id).finish.capture, id).not.toBe(p.finish.capture);
    }
    expect(DEFAULT_FINISH.capture).toBeUndefined();
    expect(styleCapture('no-such-style')).toBe(STYLE_CAPTURE[DEFAULT_STYLE_ID]);
    expect(createProject({ styleId: 'no-such-style' }).finish.capture).toEqual(STYLE_CAPTURE[DEFAULT_STYLE_ID]);
    expect(styleScene('no-such-style').finish.capture).toEqual(STYLE_CAPTURE[DEFAULT_STYLE_ID]);
    expect(isCameraFromStyle(createProject({ styleId: 'no-such-style' }).finish, 'no-such-style')).toBe(true);
  });

  it("isCameraFromStyle: the legacy camera, the new capture and the legacy derivation are the style's; edits are not", () => {
    for (const id of STYLE_IDS) {
      const L = LEGACY_STYLE_FINISH[id];
      const old: Finish = { ...L, paperTexture: 1, handling: 0 };
      expect(isCameraFromStyle(old, id), id).toBe(true);
      expect(isCameraFromStyle(withCapture(old, resolveCapture(old)), id), id).toBe(true);
      expect(isCameraFromStyle(withCapture(old, STYLE_CAPTURE[id]), id), id).toBe(true);
      expect(isCameraFromStyle({ ...old, vignette: L.vignette + 0.2 }, id), id).toBe(false);
      expect(isCameraFromStyle({ ...old, showSurface: !L.showSurface }, id), id).toBe(false);
      expect(isCameraFromStyle(withCapture(old, captureFor('crt')), id), id).toBe(false);
    }
  });
});

describe('A0 bridge (legacy finish pass)', () => {
  it('legacyMode / finishPassFields give exactly the stored legacy fields of every old and new card', () => {
    const olds: Finish[] = [];
    for (const mode of ['clean', 'scan', 'photo'] as const) for (const v of [0, 0.04, 0.3, 1]) for (const g of [0, 0.12, 0.6, 1]) olds.push({ mode, vignette: v, grain: g, showSurface: false });
    for (const f of olds) expect(finishPassFields(f)).toEqual({ mode: f.mode, vignette: f.vignette, grain: f.grain });
    for (const id of STYLE_IDS) {
      const f = createProject({ styleId: id }).finish;
      expect(finishPassFields(f), id).toEqual({ mode: f.mode, vignette: f.vignette, grain: f.grain });
      expect(legacyMode(f)).toBe(f.mode);
    }
    // a legacy writer that switched the mode under a block: the legacy mode wins (resolveCapture re-derives)
    const nf = withCapture(plain(), captureFor('film'));
    expect(legacyMode({ ...nf, mode: 'scan' })).toBe('scan');
  });

  it('captureFinish builds a complete finish (harness, previews)', () => {
    const f = captureFinish(captureFor('clean'), true);
    expect(f).toEqual({ mode: 'clean', vignette: 0, grain: 0, showSurface: true, capture: captureFor('clean') });
    expect(captureShowsTable(f)).toBe(true);
    expect(finishPassFields(f)).toEqual({ mode: 'clean', vignette: 0, grain: 0 });
  });

  it("copyCamera copies the camera and the table flag, keeps the destination's white balance and paper look", () => {
    const dst = withWhiteBalance({ ...plain(), paperTexture: 1.4, handling: 0.6 }, 'device');
    const src = withCapture({ ...plain(true), paperTexture: 0.5, handling: 0 }, STYLE_CAPTURE.scrapbook);
    const out = copyCamera(dst, src);
    expect(out.capture).toEqual({ ...STYLE_CAPTURE.scrapbook, whiteBalance: 'device' });
    expect([out.showSurface, out.paperTexture, out.handling]).toEqual([true, 1.4, 0.6]);
    expect(cameraSectionValue(out)).toBe(cameraSectionValue(src));
    // a capture-less source onto a capture-less 'mood' destination: no block appears
    const old: Finish = { mode: 'scan', vignette: 0.1, grain: 0.35, showSurface: false };
    const plainDst: Finish = { ...plain(), paperTexture: 1, handling: 0 };
    const o2 = copyCamera(plainDst, old);
    expect(o2).toEqual({ ...old, paperTexture: 1, handling: 0 });
    // ... and onto a 'device' destination: the derived block, with 'device'
    const o3 = copyCamera(dst, old);
    expect(o3.capture).toEqual({ ...resolveCapture(old), whiteBalance: 'device' });
    expect(o3.vignette).toBe(0.1);
  });

  it('legacyCameraEdit: capture-less stays capture-less; a block is rewritten through withCapture', () => {
    const old: Finish = { mode: 'photo', vignette: 0.3, grain: 0.12, showSurface: false, paperTexture: 1, handling: 0 };
    expect(legacyCameraEdit(old, { mode: 'scan' })).toEqual({ ...old, mode: 'scan' });
    expect(legacyCameraEdit(old, { vignette: 2 })).toEqual({ ...old, vignette: 1 });
    const nf = withWhiteBalance(withCapture(old, { ...STYLE_CAPTURE.diorama, seed: 77 }), 'device');
    const v = legacyCameraEdit(nf, { vignette: 0.6 });
    expect(v.capture!.camera.vignette).toBe(0.6);
    expect(v.vignette).toBe(0.6);
    expect(resolveCapture(v)).toBe(v.capture);
    const s = legacyCameraEdit(nf, { mode: 'scan' });
    expect(s.capture!.mode).toBe('scanner');
    expect([s.capture!.seed, s.capture!.whiteBalance, s.mode]).toEqual([77, 'device', 'scan']);
    expect(resolveCapture(s)).toBe(s.capture);
    // a camera grain above 1 / noisePerGrain (0.8828) stops at the mirror of noise 1
    expect(legacyCameraEdit(nf, { grain: 0.9 }).grain).toBe(1 / LEGACY_PHOTO.noisePerGrain);
  });
});
