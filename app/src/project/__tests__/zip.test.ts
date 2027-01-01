import { describe, expect, it } from 'vitest';
import { strFromU8, strToU8, zipSync, unzipSync } from 'fflate';
import { createProject, createImageLayer, createTextLayer, createShapeLayer, createTapeLayer, createGlueLayer } from '../../model/factory';
import type { AssetMeta, Project } from '../../model/types';
import { DEFAULT_FINISH, DEFAULT_PROJECT_NAME, PROJECT_FORMAT } from '../../model/factory';
import { DEFAULT_STYLE_ID, LEGACY_STYLE_FINISH, STYLES, STYLE_CAPTURE, isCameraFromStyle, legacyStyleFinish } from '../../model/styles';
import { LEGACY_SCAN_DEPTH_BLUR, captureFor, captureKey, resolveCapture, withCapture } from '../../model/capture';
import {
  assetPath,
  extForMime,
  formatBytes,
  isDefaultProjectName,
  isProjectFileName,
  mimeForExt,
  nameFromFileName,
  normalizeProject,
  packProject,
  PROJECT_EXT,
  PROJECT_EXTS,
  PROJECT_FILE_ACCEPT,
  projectFileExt,
  ProjectFileError,
  referencedAssetIds,
  sanitizeProjectName,
  stripProjectExt,
  THUMBNAIL_PATH,
  unpackProject,
} from '../zip';
import { isProjectFile } from '../photos';
import { validateGroups, type GroupSet } from '../../model/groups';
import { foldCard, pageContent, switchPage } from '../../model/pages';
import { useStore } from '../../state/store';
import { showPage } from '../../ui/pages/pageOps';
import { createCraftLayer } from '../../craftbox/model';
import { createGlitterLayer, depositMeta } from '../../glitter/model';
import type { GlitterLayer, TapeLayer } from '../../model/types';
import { DAMAGED_GROUPS_WARNING, NEWER_GROUPS_WARNING } from '../../model/groupsHeal';

function meta(id: string, kind: AssetMeta['kind'], mime: string, w = 10, h = 10): AssetMeta {
  return { id, kind, name: `${kind} ${id}`, mime, width: w, height: h, createdAt: 1 };
}

function bytes(n: number, seed = 1): Uint8Array {
  const b = new Uint8Array(n);
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 1103515245 + 12345) >>> 0;
    b[i] = s >>> 24;
  }
  return b;
}

function sampleProject(): Project {
  const p = createProject({ name: 'Test card', styleId: 'zine' });
  p.assets.a_src = meta('a_src', 'source', 'image/jpeg', 800, 600);
  p.assets.a_mask = meta('a_mask', 'mask', 'image/png', 800, 600);
  p.assets.a_ref = { ...meta('a_ref', 'reference', 'image/webp'), source: { category: '03-torn-edges', file: 'x.jpg', license: 'CC0' } } as AssetMeta;
  p.referenceAssetIds = ['a_ref'];
  const img = createImageLayer(p, { sourceAssetId: 'a_src', maskAssetId: 'a_mask', crop: { x: 0, y: 0, w: 800, h: 600 } });
  img.look = { cut: { tool: 'torn', skill: 0.3 }, glue: { type: 'pva', mess: 0.8 } };
  const txt = createTextLayer(p, 'MERRY\nXMAS');
  txt.colorMode = 'custom';
  txt.letterColors = ['#ff0000', null, '#00ff00'];
  const shp = createShapeLayer(p, 'star', '#e8b23a');
  const tape = createTapeLayer(p, 100, 200, 0.3);
  const glue = createGlueLayer(p);
  glue.strokes = [{ points: [[1, 2], [3, 4], [5.5, 6.25]], widthMm: 12 }];
  p.layers.push(img, txt, shp, tape, glue);
  return p;
}

describe('optional layer fields in files (cutScale, photoAdjust, grainAngle)', () => {
  const pack = (p: Project) => unpackProject(packProject(p, [], new Uint8Array(0)));

  it('round-trips layers carrying cutScale, photoAdjust and grainAngle', () => {
    const p = sampleProject();
    const img = p.layers.find((l) => l.kind === 'image')!;
    Object.assign(img, { cutScale: 1.4, grainAngle: 0.3, photoAdjust: { v: 1, brightness: 20, warmth: -15 } });
    const shp = p.layers.find((l) => l.kind === 'shape')!;
    Object.assign(shp, { cutScale: 0.8, grainAngle: -1.2 });
    const up = pack(p);
    const gi = up.project.layers.find((l) => l.id === img.id) as typeof img;
    const gs = up.project.layers.find((l) => l.id === shp.id) as typeof shp;
    expect(gi.cutScale).toBe(1.4);
    expect(gi.grainAngle).toBeCloseTo(0.3, 12);
    expect(gi.photoAdjust).toEqual({ v: 1, brightness: 20, warmth: -15 });
    expect(gs.cutScale).toBe(0.8);
    expect(gs.grainAngle).toBeCloseTo(-1.2, 12);
  });

  it('keeps the white border of a print, and a card saved before has none', () => {
    const p = sampleProject();
    const img = p.layers.find((l) => l.kind === 'image')!;
    expect('printBorderMm' in pack(p).project.layers.find((l) => l.id === img.id)!).toBe(false);
    Object.assign(img, { printBorderMm: 3.5 });
    expect(pack(p).project.layers.find((l) => l.id === img.id)).toMatchObject({ printBorderMm: 3.5 });
    Object.assign(img, { printBorderMm: -1 });
    expect('printBorderMm' in pack(p).project.layers.find((l) => l.id === img.id)!).toBe(false);
  });

  it('keeps the letter height a line had before a wider font made it smaller, and only a possible one', () => {
    const p = sampleProject(), txt = p.layers.find((l) => l.kind === 'text')!, shp = p.layers.find((l) => l.kind === 'shape')!;
    const back = (id: string) => pack(p).project.layers.find((l) => l.id === id)!;
    expect('fontFit' in back(txt.id)).toBe(false);
    Object.assign(txt, { sizeMm: 10, fontFit: { chosenMm: 13, mm: 10, more: 1 } });
    expect((back(txt.id) as typeof txt & { fontFit?: object }).fontFit).toEqual({ chosenMm: 13, mm: 10 });
    for (const bad of [{ chosenMm: 9, mm: 10 }, { chosenMm: 13, mm: 11 }, { chosenMm: 900, mm: 10 }, { chosenMm: 'x', mm: 10 }, { mm: 10 }, 5, null]) {
      Object.assign(txt, { fontFit: bad });
      expect('fontFit' in back(txt.id), JSON.stringify(bad)).toBe(false);
    }
    Object.assign(shp, { sizeMm: 10, fontFit: { chosenMm: 13, mm: 10 } });
    expect('fontFit' in back(shp.id)).toBe(false);
  });

  it('drops or clamps bad values and leaves absent fields absent', () => {
    const p = sampleProject();
    const img = p.layers.find((l) => l.kind === 'image')!;
    const shp = p.layers.find((l) => l.kind === 'shape')!;
    const txt = p.layers.find((l) => l.kind === 'text')!;
    Object.assign(img, { cutScale: -2, grainAngle: Math.PI / 2 + Math.PI, photoAdjust: { v: 1, brightness: 900, contrast: Number.NaN } });
    Object.assign(shp, { cutScale: 1e9, grainAngle: 'x' });
    Object.assign(txt, { photoAdjust: { v: 1, brightness: 5 } });
    const json = JSON.parse(strFromU8(unzipSync(packProject(p, [], new Uint8Array(0)))['project.json']!));
    const L = (id: string) => json.layers.find((l: { id: string }) => l.id === id);
    L(img.id).cutScale = -2;
    L(shp.id).grainAngle = 'x';
    L(img.id).photoAdjustBypass = true; // "Show original" left on when the file was written
    const n = normalizeProject(json, []);
    const gi = n.layers.find((l) => l.id === img.id) as typeof img;
    const gs = n.layers.find((l) => l.id === shp.id) as typeof shp;
    const gt = n.layers.find((l) => l.id === txt.id) as unknown as Record<string, unknown>;
    expect(gi.cutScale).toBeUndefined();
    expect(gi.grainAngle).toBeCloseTo(Math.PI / 2, 9);
    expect(gi.photoAdjust).toEqual({ v: 1, brightness: 100 });
    expect(gi.photoAdjustBypass).toBeUndefined();
    expect(gs.cutScale).toBe(1000);
    expect(gs.grainAngle).toBeUndefined();
    expect(gt.photoAdjust).toBeUndefined();
    const plain = p.layers.find((l) => l.kind === 'tape')!;
    const gp = n.layers.find((l) => l.id === plain.id) as unknown as Record<string, unknown>;
    expect('cutScale' in gp).toBe(false);
    expect('grainAngle' in gp).toBe(false);
  });
  it('round-trips a valid sticker attribute and drops bad ones (image/shape/text only)', () => {
    const p = sampleProject();
    const img = p.layers.find((l) => l.kind === 'image')!;
    const shp = p.layers.find((l) => l.kind === 'shape')!;
    const txt = p.layers.find((l) => l.kind === 'text')!;
    Object.assign(img, { sticker: { outlineMm: 2, backing: 'clear', gloss: 0.5 } });
    Object.assign(shp, { sticker: { outlineMm: 11, backing: 'white', gloss: 0.5 } });
    Object.assign(txt, { sticker: { outlineMm: 1, backing: 'white', gloss: 0.5 } });
    const n = pack(p).project;
    const get = (id: string) => n.layers.find((l) => l.id === id) as unknown as Record<string, unknown>;
    expect(get(img.id).sticker).toEqual({ outlineMm: 2, backing: 'clear', gloss: 0.5 });
    expect(get(shp.id).sticker).toBeUndefined();
    expect(get(txt.id).sticker).toEqual({ outlineMm: 1, backing: 'white', gloss: 0.5 }); // text layers: one sticker per letter
    for (const bad of [{ outlineMm: Number.NaN, backing: 'white', gloss: 0 }, { outlineMm: 1, backing: 'red', gloss: 0 }, { outlineMm: 1, backing: 'white', gloss: 2 }, 'x', null]) {
      Object.assign(img, { sticker: bad });
      const m = pack(p).project.layers.find((l) => l.id === img.id) as unknown as Record<string, unknown>;
      expect(m.sticker).toBeUndefined();
    }
  });
  it('keeps a sticker of an older card on the old look, and a new one on the new', () => {
    const p = sampleProject();
    const img = p.layers.find((l) => l.kind === 'image')!;
    const shp = p.layers.find((l) => l.kind === 'shape')!;
    Object.assign(img, { sticker: { outlineMm: 1.5, backing: 'white', gloss: 0.8 } });
    Object.assign(shp, { sticker: { outlineMm: 2.5, backing: 'white', gloss: 0.7, v: 2 } });
    const back = pack(p).project.layers;
    expect((back.find((l) => l.id === img.id) as unknown as { sticker: object }).sticker).toEqual({ outlineMm: 1.5, backing: 'white', gloss: 0.8 });
    expect((back.find((l) => l.id === shp.id) as unknown as { sticker: object }).sticker).toEqual({ outlineMm: 2.5, backing: 'white', gloss: 0.7, v: 2 });
  });
});

describe('project zip', () => {
  it('round-trips project.json and every asset byte-for-byte', () => {
    const p = sampleProject();
    const assets = [
      { id: 'a_src', mime: 'image/jpeg', bytes: bytes(5000, 1) },
      { id: 'a_mask', mime: 'image/png', bytes: bytes(3000, 2) },
      { id: 'a_ref', mime: 'image/webp', bytes: bytes(100, 3) },
    ];
    const thumb = bytes(77, 4);
    const zip = packProject(p, assets, thumb);
    const up = unpackProject(zip);
    expect(up.project).toEqual(p);
    expect(up.warnings).toEqual([]);
    expect(up.thumbnail).toEqual(thumb);
    for (const a of assets) {
      const got = up.assets.get(a.id)!;
      expect(got.mime).toBe(a.mime);
      expect(got.bytes).toEqual(a.bytes);
    }
    // extra JSON fields on asset metas (mood-board source info) survive
    expect((up.project.assets.a_ref as AssetMeta & { source?: { license?: string } }).source?.license).toBe('CC0');
  });

  it('keeps a layer\'s width / height stretch (transform.aspect); a file without it loads without it', () => {
    const p = sampleProject();
    const [img, txt, shp, tape] = p.layers;
    img.transform = { ...img.transform, aspect: 1.75 };
    shp.transform = { ...shp.transform, aspect: 0.4, rotation: 0.3, flipX: true };
    const up = unpackProject(packProject(p, []));
    expect(up.project.layers[0].transform.aspect).toBe(1.75);
    expect(up.project.layers[2].transform.aspect).toBe(0.4);
    expect(up.project).toEqual(p);
    // layers that were never stretched have no aspect field at all (not even undefined): the file stays as it was
    for (const l of [txt, tape]) expect('aspect' in up.project.layers[p.layers.indexOf(l)].transform).toBe(false);
    expect(JSON.stringify(up.project.layers[1].transform)).toBe(JSON.stringify(txt.transform));
    const json = JSON.parse(JSON.stringify(sampleProject()));
    expect(JSON.stringify(json)).not.toContain('aspect');
    const old = normalizeProject(json);
    for (const l of old.layers) expect('aspect' in l.transform).toBe(false);
  });

  it('keeps the card picture zoom and place (card-picture-move); a file without them is the centred cover', () => {
    const p = sampleProject();
    p.background.imageZoom = 2.5;
    p.background.imageOffset = [0.25, -0.5];
    const up = unpackProject(packProject(p, []));
    expect(up.project.background.imageZoom).toBe(2.5);
    expect(up.project.background.imageOffset).toEqual([0.25, -0.5]);
    const plain = unpackProject(packProject(sampleProject(), [])).project.background;
    expect('imageZoom' in plain).toBe(false);
    expect('imageOffset' in plain).toBe(false);
    const junk = JSON.parse(JSON.stringify(p));
    junk.background.imageZoom = 99;
    junk.background.imageOffset = [5, 'x'];
    const fixed = normalizeProject(junk).background;
    expect(fixed.imageZoom).toBe(4);
    expect(fixed.imageOffset).toEqual([1, 0]);
  });

  it('clamps a stored aspect to its limits and drops values that are not a stretch', () => {
    const json = JSON.parse(JSON.stringify(sampleProject()));
    const set = (i: number, v: unknown) => (json.layers[i].transform.aspect = v);
    set(0, 100);
    set(1, 0.001);
    set(2, 1);
    set(3, 'wide');
    set(4, null);
    const p = normalizeProject(json);
    expect(p.layers[0].transform.aspect).toBe(20);
    expect(p.layers[1].transform.aspect).toBe(0.05);
    for (const i of [2, 3, 4]) expect('aspect' in p.layers[i].transform).toBe(false);
    set(0, Number.NaN);
    set(1, Infinity);
    const q = normalizeProject(json);
    expect('aspect' in q.layers[0].transform).toBe(false);
    expect('aspect' in q.layers[1].transform).toBe(false);
  });

  it('uses the documented layout', () => {
    const p = sampleProject();
    const zip = packProject(p, [{ id: 'a_src', mime: 'image/jpeg', bytes: bytes(10) }], bytes(5));
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual(['assets/a_src.jpg', THUMBNAIL_PATH, 'project.json'].sort());
    expect(assetPath('x', 'image/png')).toBe('assets/x.png');
  });

  it('reports missing asset files but still opens', () => {
    const p = sampleProject();
    const zip = packProject(p, [{ id: 'a_src', mime: 'image/jpeg', bytes: bytes(10) }]);
    const up = unpackProject(zip);
    expect(up.assets.size).toBe(1);
    expect(up.warnings.length).toBe(2);
    expect(up.thumbnail).toBeNull();
  });

  it('accepts a zip with everything inside one folder, and a bare project.json', () => {
    const p = sampleProject();
    const nested = zipSync({ 'My card/project.json': strToU8(JSON.stringify(p)), 'My card/assets/a_src.jpg': bytes(9) });
    const up = unpackProject(nested);
    expect(up.project.name).toBe('Test card');
    expect(up.assets.get('a_src')?.bytes.length).toBe(9);
    const bare = unpackProject(strToU8(JSON.stringify(p)));
    expect(bare.project.layers.length).toBe(5);
  });

  it('rejects junk, wrong formats and newer versions with a friendly error', () => {
    expect(() => unpackProject(strToU8('hello'))).toThrow(ProjectFileError);
    expect(() => unpackProject(zipSync({ 'readme.txt': strToU8('x') }))).toThrow(/no project.json/);
    expect(() => unpackProject(zipSync({ 'project.json': strToU8('{bad json') }))).toThrow(/not valid JSON/);
    expect(() => unpackProject(strToU8('hello'))).toThrow(/not a Gluesday file \(\.gluesday or \.xmascard\)/);
    expect(() => normalizeProject({ format: 'psd', version: 1 })).toThrow(/Unknown file format/);
    expect(() => normalizeProject({ format: 'xmascard', version: 99, layers: [] })).toThrow(/newer version of Gluesday/);
    expect(() => normalizeProject({ format: 'gluesday', version: 99, layers: [] })).toThrow(/newer version/);
    expect(() => normalizeProject([1, 2])).toThrow(ProjectFileError);
  });

  it("writes format 'gluesday' and still reads 'xmascard' files from before the rename", () => {
    const p = sampleProject();
    expect(p.format).toBe('gluesday');
    expect(PROJECT_FORMAT).toBe('gluesday');
    const json = (zip: Uint8Array) => JSON.parse(new TextDecoder().decode(unzipSync(zip)['project.json']));
    expect(json(packProject(p, [])).format).toBe('gluesday');
    // a card restored from an old autosave may still carry the old id: saving writes the new one
    const old = { ...p, format: 'xmascard' as const };
    expect(json(packProject(old, [])).format).toBe('gluesday');
    expect(old.format).toBe('xmascard'); // the in-memory document is not mutated
    // an old .xmascard file (format 'xmascard') opens, comes back as 'gluesday', content intact
    const oldZip = zipSync({ 'project.json': strToU8(JSON.stringify(old)), 'assets/a_src.jpg': bytes(12) });
    const up = unpackProject(oldZip);
    expect(up.project.format).toBe('gluesday');
    expect(up.project).toEqual(p);
    expect(up.assets.get('a_src')?.bytes.length).toBe(12);
    expect(normalizeProject({ format: 'xmascard', version: 1, layers: [] }).format).toBe('gluesday');
    expect(normalizeProject({ format: 'gluesday', version: 1, layers: [] }).format).toBe('gluesday');
    expect(normalizeProject({ version: 1, layers: [] }).format).toBe('gluesday'); // no format id at all (very old/bare)
  });

  it('fills gaps in partial/old project files', () => {
    const warnings: string[] = [];
    const p = normalizeProject(
      {
        format: 'xmascard',
        version: 1,
        name: 'Old',
        canvas: { widthPx: 1000 },
        lighting: { azimuthDeg: 33, intensity: 'bright' },
        layers: [
          { kind: 'text', text: 'Hi', id: 'l1' },
          { kind: 'text', text: 'dup id', id: 'l1' },
          { kind: 'hologram', id: 'l2' },
          { kind: 'image', name: 'no source' },
          { kind: 'tape', transform: { x: 5 } },
        ],
        assets: { a1: { kind: 'source', mime: 'image/png' }, junk: 5 },
        referenceAssetIds: ['a1', 'nope', 7],
      },
      warnings,
    );
    expect(p.canvas.widthPx).toBe(1000);
    expect(p.canvas.heightPx).toBeGreaterThan(0);
    expect(p.lighting.azimuthDeg).toBe(33);
    expect(typeof p.lighting.intensity).toBe('number'); // wrong type ignored
    expect(p.layers.map((l) => l.kind)).toEqual(['text', 'text', 'tape']);
    expect(new Set(p.layers.map((l) => l.id)).size).toBe(3);
    const t = p.layers[0];
    expect(t.kind === 'text' && Array.isArray(t.palette) && typeof t.fontId === 'string').toBe(true);
    expect(p.layers[2].transform).toMatchObject({ x: 5, rotation: 0, scale: 1 });
    expect(p.layers[2].look).toEqual({});
    expect(p.assets.a1.name).toBe('a1');
    expect(p.referenceAssetIds).toEqual(['a1']);
    expect(warnings.length).toBe(2);
  });

  it('render environment: old files stay classic, new files keep their rig, junk rigs are repaired', () => {
    // (a) a file from before scenes (no rig, no handling / paper texture) with a style that has a rig
    const old = sampleProject() as unknown as Record<string, unknown>;
    old.styleId = 'diorama';
    old.lighting = { azimuthDeg: 125, elevationDeg: 45, intensity: 1, ambient: 0.35, warmth: 0.15, softness: 0.5 };
    old.finish = { mode: 'photo', vignette: 0.3, grain: 0.12, showSurface: false };
    const a = unpackProject(zipSync({ 'project.json': strToU8(JSON.stringify(old)) })).project;
    expect(a.lighting.rig).toBeUndefined();
    expect(a.lighting).toEqual(old.lighting);
    expect(a.finish.handling).toBe(0);
    expect(a.finish.paperTexture).toBe(1);

    // (b) a round trip keeps an edited rig exactly
    const p = sampleProject();
    expect(p.lighting.rig).toBeDefined();
    p.lighting.rig!.environmentId = 'snowy-daylight';
    p.lighting.rig!.fills[0].kelvin = 3100;
    p.lighting.rig!.grade = 0.35;
    p.finish = { ...p.finish, handling: 0.7, paperTexture: 1.6 };
    const b = unpackProject(packProject(p, []));
    expect(b.project.lighting).toEqual(p.lighting);
    expect(b.project.finish).toEqual(p.finish);

    // junk inside a stored rig: clamped / replaced, with warnings
    const junk = JSON.parse(JSON.stringify(p));
    junk.lighting.rig.environmentId = 'moon';
    junk.lighting.rig.grade = 40;
    const warnings: string[] = [];
    const c = normalizeProject(junk, warnings);
    expect(c.lighting.rig!.environmentId).toBe('plain');
    expect(c.lighting.rig!.grade).toBe(1);
    expect(warnings.some((w) => /room/i.test(w))).toBe(true);
  });

  it('collects referenced asset ids', () => {
    const p = sampleProject();
    p.background.imageAssetId = 'bg';
    expect([...referencedAssetIds(p)].sort()).toEqual(['a_mask', 'a_ref', 'a_src', 'bg']);
  });
});

describe('capture modes in files [R1][RV2]', () => {
  const projectJson = (zip: Uint8Array) => new TextDecoder().decode(unzipSync(zip)['project.json']);
  /** A card as the build before capture modes saved it: the style's legacy finish (and paper look), no capture. */
  function oldCard(styleId: string): Project {
    const p = sampleProject();
    p.styleId = styleId;
    const { capture: _c, ...rest } = createProject({ styleId }).finish;
    void _c;
    p.finish = { ...rest, ...legacyStyleFinish(styleId) };
    return p;
  }

  it('an old file of every style loads with NO capture block and re-saves identically', () => {
    for (const s of STYLES) {
      const old = oldCard(s.id);
      // exactly what the old build wrote: its style finish = DEFAULT_FINISH + the style's (legacy) finish
      expect(old.finish, s.id).toEqual({ ...DEFAULT_FINISH, ...s.finish });
      const text = JSON.stringify(old);
      const up = unpackProject(zipSync({ 'project.json': strToU8(text) })).project;
      expect(up.finish.capture, s.id).toBeUndefined();
      expect(up, s.id).toEqual(old);
      expect(isCameraFromStyle(up.finish, s.id), s.id).toBe(true);
      // the re-saved finish is byte-identical (key order included); the whole document re-saves stably
      const saved = projectJson(packProject(up, []));
      expect(JSON.stringify(JSON.parse(saved).finish), s.id).toBe(JSON.stringify(old.finish));
      expect(JSON.parse(saved), s.id).toEqual(JSON.parse(text));
      expect(projectJson(packProject(unpackProject(strToU8(saved)).project, [])), s.id).toBe(saved);
      // the same card as an .xmascard file (format id from before the rename)
      const xmas = unpackProject(zipSync({ 'project.json': strToU8(JSON.stringify({ ...old, format: 'xmascard' })) })).project;
      expect(xmas.finish, s.id).toEqual(old.finish);
      expect(xmas.finish.capture, s.id).toBeUndefined();
    }
  });

  it('an old file from before the paper look differs only by paperTexture 1 / handling 0', () => {
    for (const s of STYLES) {
      const old = oldCard(s.id) as unknown as { finish: Record<string, unknown> };
      delete old.finish.paperTexture;
      delete old.finish.handling;
      const up = unpackProject(zipSync({ 'project.json': strToU8(JSON.stringify(old)) })).project;
      expect(up.finish, s.id).toEqual({ ...old.finish, paperTexture: 1, handling: 0 });
      expect(up.finish.capture, s.id).toBeUndefined();
    }
  });

  it('a file without a finish gets the style finish as it was (zine stays a plain scan), without a capture', () => {
    for (const s of STYLES) {
      const json = JSON.parse(JSON.stringify(oldCard(s.id)));
      delete json.finish;
      const f = normalizeProject(json).finish;
      expect(f.capture, s.id).toBeUndefined();
      expect({ mode: f.mode, vignette: f.vignette, grain: f.grain, showSurface: f.showSurface }, s.id).toEqual(legacyStyleFinish(s.id));
    }
  });

  it("an old zine file stays its legacy scan, not the new card's scanner", () => {
    const up = unpackProject(packProject(oldCard('zine'), [])).project;
    expect([up.finish.mode, up.finish.vignette, up.finish.grain]).toEqual(['scan', 0.1, 0.35]);
    const c = resolveCapture(up.finish);
    expect([c.mode, c.scanner.kind, c.scanner.dust, c.scanner.sharpening, c.scanner.depthBlur]).toEqual(['scanner', 'colour', 0, 0, LEGACY_SCAN_DEPTH_BLUR]);
    // a new zine card is a colour scan too, with the new defaults (dust, sharpening, a hint of depth blur)
    expect([STYLE_CAPTURE.zine.scanner.kind, STYLE_CAPTURE.zine.scanner.depthBlur]).toEqual(['colour', 0.02]);
    expect(STYLE_CAPTURE.zine.scanner.dust).toBeGreaterThan(0);
  });

  it('a new file of every style round-trips its capture exactly', () => {
    for (const s of STYLES) {
      const p = sampleProject();
      p.styleId = s.id;
      p.finish = createProject({ styleId: s.id }).finish;
      expect(p.finish.capture, s.id).toEqual(STYLE_CAPTURE[s.id as keyof typeof STYLE_CAPTURE]);
      const up = unpackProject(packProject(p, [])).project;
      expect(up, s.id).toEqual(p);
      const saved = projectJson(packProject(up, []));
      expect(JSON.stringify(JSON.parse(saved).finish), s.id).toBe(JSON.stringify(p.finish));
      expect(projectJson(packProject(unpackProject(strToU8(saved)).project, [])), s.id).toBe(saved);
    }
    // an edited capture (VHS with its date stamp off, device white balance) round-trips too
    const p = sampleProject();
    p.finish = withCapture(p.finish, captureFor('vhs', { whiteBalance: 'device', vhs: { stamp: { show: false }, tape: 'EP' } }));
    const up = unpackProject(packProject(p, [])).project;
    expect(up.finish).toEqual(p.finish);
    expect(captureKey(resolveCapture(up.finish))).toBe(captureKey(p.finish.capture!));
  });

  it("an old build's edit wins: it switched a new file's mode (the stale block is dropped)", () => {
    const p = sampleProject();
    p.finish = withCapture(p.finish, captureFor('film', { film: { stock: 'tungsten' } }));
    const json = JSON.parse(projectJson(packProject(p, [])));
    json.finish.mode = 'scan'; // the old build's Camera chips write the legacy fields and keep unknown ones
    const f = normalizeProject(json).finish;
    expect(f.mode).toBe('scan');
    expect(f.capture).toBeUndefined();
    expect(resolveCapture(f).mode).toBe('scanner');
  });

  it('a legacy slider moved by an old build goes to the active block', () => {
    const p = sampleProject();
    p.finish = withCapture(p.finish, captureFor('film'));
    const json = JSON.parse(projectJson(packProject(p, [])));
    json.finish.vignette = 0.8;
    const f = normalizeProject(json).finish;
    expect(f.capture!.mode).toBe('film');
    expect(f.capture!.film.vignette).toBe(0.8);
    expect(f.vignette).toBe(0.8);
    expect(resolveCapture(f)).toBe(f.capture);
  });

  it('an unknown style id loads with the default style (Cut & Glue) defaults, without a capture', () => {
    const json = JSON.parse(JSON.stringify(sampleProject()));
    json.styleId = 'no-such-style';
    delete json.finish;
    const f = normalizeProject(json).finish;
    expect(f.capture).toBeUndefined();
    expect({ mode: f.mode, vignette: f.vignette, grain: f.grain, showSurface: f.showSurface }).toEqual(LEGACY_STYLE_FINISH[DEFAULT_STYLE_ID]);
    // a file without a style id takes the default style
    const json2 = JSON.parse(JSON.stringify(sampleProject()));
    delete json2.styleId;
    expect(normalizeProject(json2).styleId).toBe(DEFAULT_STYLE_ID);
  });

  it('a corrupt capture block is ignored: the file stays capture-less', () => {
    for (const capture of [null, 5, 'vhs', [1, 2]]) {
      const json = JSON.parse(JSON.stringify(oldCard('cartoon')));
      json.finish.capture = capture;
      const f = normalizeProject(json).finish;
      expect(f.capture).toBeUndefined();
      expect(f).toEqual(oldCard('cartoon').finish);
    }
  });
});

describe('names and mimes', () => {
  it('sanitizes project names for file systems', () => {
    expect(sanitizeProjectName('  Grandma <2026>: "best"?  ')).toBe('Grandma 2026 best');
    expect(sanitizeProjectName('a/b\\c')).toBe('a b c');
    expect(sanitizeProjectName('My card.xmascard')).toBe('My card');
    expect(sanitizeProjectName('My card.gluesday')).toBe('My card');
    expect(sanitizeProjectName('Party.GLUESDAY ')).toBe('Party');
    expect(sanitizeProjectName('...')).toBe('');
    expect(sanitizeProjectName('con')).toBe('con card');
    expect(sanitizeProjectName('x'.repeat(200)).length).toBe(80);
    expect(sanitizeProjectName('Jul 🎄 kort')).toBe('Jul 🎄 kort');
    expect(nameFromFileName('C:\\x\\Family 2026.xmascard')).toBe('Family 2026');
    expect(nameFromFileName('C:\\x\\Family 2026.gluesday')).toBe('Family 2026');
    expect(nameFromFileName('/home/x/Party invite.GLUESDAY')).toBe('Party invite');
    expect(nameFromFileName('.gluesday')).toBe(DEFAULT_PROJECT_NAME);
  });

  it('knows the new .gluesday and the older .xmascard project files', () => {
    expect(PROJECT_EXT).toBe('.gluesday');
    expect(PROJECT_EXTS).toEqual(['.gluesday', '.xmascard']);
    for (const n of ['Family.gluesday', 'Family.xmascard', 'FAMILY.GlueSday', 'a.b.XMASCARD']) {
      expect(isProjectFileName(n)).toBe(true);
      expect(isProjectFile({ name: n })).toBe(true);
    }
    for (const n of ['photo.jpg', 'Family.gluesday.zip', 'gluesday', 'Family.xmascard.part', '']) {
      expect(isProjectFileName(n)).toBe(false);
      expect(isProjectFile({ name: n })).toBe(false);
    }
    expect(projectFileExt('Family.XmasCard')).toBe('.xmascard');
    expect(projectFileExt('Family.gluesday')).toBe('.gluesday');
    expect(projectFileExt('Family.png')).toBeNull();
    expect(stripProjectExt('Family.gluesday')).toBe('Family');
    expect(stripProjectExt('Family.xmascard')).toBe('Family');
    expect(stripProjectExt('Family.png')).toBe('Family.png');
    // file pickers offer both
    expect(PROJECT_FILE_ACCEPT.split(',')).toEqual(expect.arrayContaining(['.gluesday', '.xmascard', '.zip']));
  });

  it("treats both the new default 'My card' and the old 'Christmas card' as an unnamed card", () => {
    expect(DEFAULT_PROJECT_NAME).toBe('My card');
    expect(createProject().name).toBe('My card');
    expect(isDefaultProjectName('My card')).toBe(true);
    expect(isDefaultProjectName('Christmas card')).toBe(true);
    expect(isDefaultProjectName('Family 2026')).toBe(false);
    expect(isDefaultProjectName('my card')).toBe(false); // typed by the user: keep it
  });

  it('maps mimes and extensions', () => {
    expect(extForMime('image/jpeg')).toBe('jpg');
    expect(extForMime('image/png; charset=binary')).toBe('png');
    expect(extForMime('weird/thing')).toBe('bin');
    expect(mimeForExt('JPEG')).toBe('image/jpeg');
    expect(mimeForExt('webp')).toBe('image/webp');
    expect(mimeForExt('zzz')).toBe('application/octet-stream');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(25 * 1024 * 1024)).toBe('25 MB');
  });
});

describe('layer groups in files', () => {
  /** A card with three pieces, the lower two in the group "Sleigh" (hidden, so every flag is exercised). */
  function groupedProject(): { p: Project; ids: string[] } {
    const p = createProject({ name: 'Grouped' });
    const a = createShapeLayer(p, 'star');
    const b = createShapeLayer(p, 'rect');
    const c = createTextLayer(p, 'HO');
    p.layers.push(a, b, c);
    p.groups = { v: 1, list: [{ id: 'g_1', name: 'Sleigh', visible: false, locked: true }], parent: { [a.id]: 'g_1', [b.id]: 'g_1' } };
    return { p, ids: [a.id, b.id, c.id] };
  }
  const projectJson = (bytes: Uint8Array): Record<string, unknown> => JSON.parse(strFromU8(unzipSync(bytes)['project.json']));

  it('a project with a group saves and loads with identical groups, in the same order, and no warning', () => {
    const { p } = groupedProject();
    const back = unpackProject(packProject(p, []));
    expect(back.project.groups).toEqual(p.groups);
    expect(back.project.layers.map((l) => l.id)).toEqual(p.layers.map((l) => l.id));
    expect(validateGroups(back.project)).toBeNull();
    expect(back.warnings).toEqual([]);
  });

  it('writes `groups` only when the card has a non-empty set; a card without groups loads without the key', () => {
    const { p } = groupedProject();
    expect(projectJson(packProject(p, [])).groups).toBeTruthy();
    const plain = createProject({ name: 'Plain' });
    plain.layers.push(createShapeLayer(plain, 'star'));
    expect('groups' in projectJson(packProject(plain, []))).toBe(false);
    // an empty set is never written (and a card with one still loads, ungrouped)
    const empty: Project = { ...plain, groups: { v: 1, list: [], parent: {} } };
    expect('groups' in projectJson(packProject(empty, []))).toBe(false);
    expect('groups' in unpackProject(packProject(plain, [])).project).toBe(false);
    expect('groups' in unpackProject(packProject(empty, [])).project).toBe(false);
  });

  it('a file with garbage groups loads with VALID groups and a warning', () => {
    const { p, ids } = groupedProject();
    const raw = JSON.parse(JSON.stringify(p)) as Record<string, unknown>;
    // a duplicate id, a cycle, a stale key, a link to no group, and a member split by another piece
    raw.groups = {
      v: 1,
      list: [
        { id: 'g_1', name: '  Sleigh  ', visible: 'yes', locked: 7 },
        { id: 'g_1', name: 'twin', visible: true, locked: false },
        { id: ids[0], name: 'steals a piece id', visible: true, locked: false },
        { id: 'g_2', name: 'Nobody home', visible: true, locked: false },
        42,
        null,
      ],
      parent: { [ids[0]]: 'g_1', [ids[2]]: 'g_1', ghost: 'g_1', [ids[1]]: 'nowhere', g_2: 'g_2' },
    };
    // (an OWN __proto__ key, as JSON.parse makes one)
    Object.defineProperty((raw.groups as { parent: object }).parent, '__proto__', { value: 'g_1', enumerable: true, configurable: true, writable: true });
    const warnings: string[] = [];
    const out = normalizeProject(raw, warnings);
    expect(validateGroups(out)).toBeNull();
    expect(out.layers.map((l) => l.id).sort()).toEqual([...ids].sort()); // no piece lost
    expect(out.groups!.list.map((g) => g.id)).toEqual(['g_1']);
    expect(out.groups!.list[0]).toEqual({ id: 'g_1', name: 'Sleigh', visible: true, locked: true });
    expect(warnings).toContain(DAMAGED_GROUPS_WARNING);

    // the whole value garbage: no groups, one warning
    for (const junk of ['group!', 7, [], [1, 2], { v: 1, list: 'x', parent: 3 }, { list: [], parent: {} }]) {
      const w: string[] = [];
      const o = normalizeProject({ ...raw, groups: junk }, w);
      expect('groups' in o, JSON.stringify(junk)).toBe(false);
      expect(w, JSON.stringify(junk)).toEqual([DAMAGED_GROUPS_WARNING]);
    }
    // null counts as garbage too (a file that says `"groups": null`)
    const wn: string[] = [];
    expect('groups' in normalizeProject({ ...raw, groups: null }, wn)).toBe(false);
    expect(wn).toEqual([DAMAGED_GROUPS_WARNING]);
  });

  it('a newer grouping version gives its own warning (once) and ungrouped pieces', () => {
    const { p } = groupedProject();
    const raw = JSON.parse(JSON.stringify(p)) as Record<string, unknown>;
    (raw.groups as { v: number }).v = 2;
    const w: string[] = [];
    const out = normalizeProject(raw, w);
    expect('groups' in out).toBe(false);
    expect(out.layers).toHaveLength(3);
    expect(w).toEqual([NEWER_GROUPS_WARNING]);
  });

  it('members split by another piece come back in one run, nothing deleted, and the file version stays 1', () => {
    const { p, ids } = groupedProject();
    const raw = JSON.parse(JSON.stringify(p)) as Record<string, unknown>;
    raw.layers = [(raw.layers as unknown[])[0], (raw.layers as unknown[])[2], (raw.layers as unknown[])[1]]; // a, c, b: Sleigh is split by c
    const w: string[] = [];
    const out = normalizeProject(raw, w);
    expect(validateGroups(out)).toBeNull();
    expect(out.layers).toHaveLength(3);
    expect(new Set(out.layers.map((l) => l.id))).toEqual(new Set(ids));
    expect(w).toContain(DAMAGED_GROUPS_WARNING);
    expect(out.version).toBe(1);
  });

  it('the type of the stored set is the model\'s GroupSet', () => {
    const gs: GroupSet | undefined = groupedProject().p.groups;
    expect(gs?.v).toBe(1);
  });

  it('a grouped piece on a parked page whose id is taken on the open page is renamed in its group as well', () => {
    const { p, ids } = groupedProject();
    let q = switchPage(foldCard(p, 'side'), 'back');
    // (a damaged or merged file: the back's grouped pieces have the ids of pieces on the front)
    q = switchPage({ ...q, layers: p.layers.map((l) => ({ ...l })), groups: p.groups }, 'front');
    expect(q.layers.map((l) => l.id)).toEqual(ids);
    const loaded = normalizeProject(JSON.parse(JSON.stringify(q)));
    const back = pageContent(loaded, 'back');
    const [a, b] = back.layers.map((l) => l.id);
    expect([a, b]).not.toContain(ids[0]);
    expect(validateGroups({ layers: back.layers, groups: back.groups })).toBeNull();
    expect(back.groups?.parent).toEqual({ [a]: 'g_1', [b]: 'g_1' });
    // turned to and edited, the heal keeps the group whole
    useStore.getState().setProject(loaded);
    showPage('back');
    useStore.getState().updateProject((d) => void (d.layers[2].name = 'edited'));
    expect(useStore.getState().project.groups?.parent).toEqual({ [a]: 'g_1', [b]: 'g_1' });
  });

  it('a renamed piece on a parked page is renamed wherever its page names it: tape holding it, glitter on its glue, pin holes', () => {
    const p = createProject({ name: 'Pinned' });
    const star = createShapeLayer(p, 'star'), glue = createGlueLayer(p), pins = createCraftLayer('pins', 10, 10, { holes: [1, 1, 1] });
    p.layers.push(star, glue, pins);
    const dep = 'gd0123456789abcdef';
    p.assets[dep] = depositMeta(dep, 1);
    const tape: TapeLayer = { ...createTapeLayer(p, 0, 0), holds: { v: 1, ids: [star.id], card: false } };
    const glitter: GlitterLayer = { ...createGlitterLayer(p), depositId: dep, follow: { glue: [glue.id], m: [1, 0, 0, 1, 0, 0] } };
    let q = switchPage(foldCard(p, 'side'), 'back');
    // (a damaged or merged file: the back has pieces with the front's ids, and things that name them)
    q = switchPage({ ...q, layers: [{ ...star, punctures: { [pins.id]: [5, 5, 1] } }, { ...glue }, { ...pins }, tape, glitter] }, 'front');
    const back = pageContent(normalizeProject(JSON.parse(JSON.stringify(q))), 'back').layers;
    const [s, g, n, t, gl] = back;
    expect([s.id, g.id, n.id]).not.toContain(star.id);
    expect([s.id, g.id, n.id]).not.toContain(glue.id);
    expect([s.id, g.id, n.id]).not.toContain(pins.id);
    expect(Object.keys(s.punctures ?? {})).toEqual([n.id]);
    expect((t as TapeLayer).holds?.ids).toEqual([s.id]);
    expect((gl as GlitterLayer).follow?.glue).toEqual([g.id]);
  });
});