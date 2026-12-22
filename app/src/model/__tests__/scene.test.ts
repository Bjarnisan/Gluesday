/**
 * Render-tab model behaviour (model/scene.ts editing ops, sections, style switch, file validation)
 * and the style scenes (model/styles.ts). Contract-level data checks: sceneContract.test.ts.
 */
import { describe, expect, it } from 'vitest';
import type { Lighting, SceneRig } from '../types';
import { ENVIRONMENTS, FAR_MM, LEGACY_STYLE_LIGHTING, LIGHT_KINDS, MAX_FILLS, SCENE_PRESET_DATA, STYLE_FINISH_EXTRA, STYLE_SCENES } from '../sceneData';
import {
  SCENE_PRESETS,
  addFill,
  cardUnevenness,
  changedSections,
  copySection,
  duplicateLight,
  falloffCap,
  getPreset,
  legacyWarmth,
  makeMain,
  matchingPreset,
  normalizeRig,
  patchLight,
  presetLighting,
  presetStatus,
  removeFill,
  restyleScene,
  rigFromLegacy,
  sceneLights,
  sectionEquals,
  setLightKind,
  type SceneState,
} from '../scene';
import { DEFAULT_LIGHTING, applyStyle, createProject, projectScene, styleScene } from '../factory';
import { LEGACY_PALETTES, LEGACY_STYLE_FINISH, STYLES, STYLE_CAPTURE, getStyle, legacyStyleFinish, letteringRestylePatch } from '../styles';
import { captureWhiteBalance, withCapture, withWhiteBalance } from '../capture';

const CARD_5X7 = { widthPx: 1500, heightPx: 2100, dpi: 300 };
const classic = (): Lighting => ({ ...DEFAULT_LIGHTING });
const christmas = (): Lighting => structuredClone(getPreset('christmas-evening').lighting);
const shadowCount = (l: Lighting) => (l.rig?.fills ?? []).filter((f) => f.shadows).length;

describe('editing ops', () => {
  it('clamp every value to the contract ranges', () => {
    const l = christmas();
    patchLight(l, 'key', { kelvin: 500, intensity: 9, softness: -1, elevationDeg: 120, azimuthDeg: -30, distanceMm: 10 });
    expect(l.rig!.key.kelvin).toBe(1800);
    expect(l.intensity).toBe(2);
    expect(l.softness).toBe(0);
    expect(l.elevationDeg).toBe(90);
    expect(l.azimuthDeg).toBe(330);
    expect(l.rig!.key.distanceMm).toBe(300);
    patchLight(l, 'key', { kelvin: 99999, intensity: 0, elevationDeg: 0, distanceMm: 9000 });
    expect(l.rig!.key.kelvin).toBe(10000);
    expect(l.intensity).toBe(0.2);
    expect(l.elevationDeg).toBe(5);
    expect(l.rig!.key.distanceMm).toBe(8000);
    patchLight(l, 'key', { distanceMm: 5e6 });
    expect(l.rig!.key.distanceMm).toBe(FAR_MM);
    patchLight(l, 'f_tree', { intensity: 3 });
    expect(l.rig!.fills[0].intensity).toBe(1);
    patchLight(l, 'f_tree', { intensity: -3, azimuthDeg: 725 });
    expect(l.rig!.fills[0].intensity).toBe(0);
    expect(l.rig!.fills[0].azimuthDeg).toBe(5);
    expect(l.warmth).toBeCloseTo(legacyWarmth(l.rig!), 9);
  });

  it('the first edit of an old card creates its rig from the classic lamp', () => {
    const l = classic();
    patchLight(l, 'key', { softness: 0.4 });
    expect(l.rig).toEqual(rigFromLegacy(DEFAULT_LIGHTING));
    expect(l.softness).toBe(0.4);
    expect(l.warmth).toBeCloseTo(DEFAULT_LIGHTING.warmth, 9);
  });

  it('at most one fill casts a shadow; never tree lights', () => {
    const l = christmas(); // f_win has the shadow
    expect(shadowCount(l)).toBe(1);
    patchLight(l, 'f_tree', { shadows: true }); // tree lights: refused
    expect(l.rig!.fills.find((f) => f.id === 'f_tree')!.shadows).toBeUndefined();
    const id = addFill(l, 'lamp')!;
    patchLight(l, id, { shadows: true });
    expect(shadowCount(l)).toBe(1);
    expect(l.rig!.fills.find((f) => f.id === id)!.shadows).toBe(true);
    expect(l.rig!.fills.find((f) => f.id === 'f_win')!.shadows).toBeUndefined();
    setLightKind(l, id, 'fairy'); // becoming tree lights drops the shadow
    expect(shadowCount(l)).toBe(0);
    patchLight(l, 'f_win', { shadows: true });
    patchLight(l, 'f_win', { shadows: false });
    expect(shadowCount(l)).toBe(0);
  });

  it('setLightKind: typical colour and softness; sun goes far, leaving sun comes back; the main light is never tree lights', () => {
    const l = christmas();
    setLightKind(l, 'key', 'sun');
    expect(l.rig!.key).toEqual({ kind: 'sun', kelvin: LIGHT_KINDS.sun.kelvin, distanceMm: FAR_MM });
    expect(l.softness).toBe(LIGHT_KINDS.sun.softness);
    setLightKind(l, 'key', 'window');
    expect(l.rig!.key.distanceMm).toBe(LIGHT_KINDS.window.distanceMm);
    setLightKind(l, 'key', 'fairy');
    expect(l.rig!.key.kind).toBe('window');
    patchLight(l, 'key', { kind: 'fairy' });
    expect(l.rig!.key.kind).toBe('window');
  });

  it('addFill caps at 3 extra lights, from the far side of the main light', () => {
    const l = classic();
    const ids = [addFill(l), addFill(l, 'candle'), addFill(l, 'window')];
    expect(ids.every((x) => typeof x === 'string')).toBe(true);
    expect(new Set(ids).size).toBe(3);
    expect(addFill(l)).toBeNull();
    expect(l.rig!.fills).toHaveLength(MAX_FILLS);
    expect(l.rig!.fills[0]).toMatchObject({ kind: 'lamp', on: true, azimuthDeg: (DEFAULT_LIGHTING.azimuthDeg + 150) % 360, intensity: LIGHT_KINDS.lamp.fillIntensity });
    expect(l.rig!.fills[0].shadows).toBeUndefined();
    expect(duplicateLight(l, 'key')).toBeNull();
    removeFill(l, ids[1]!);
    expect(l.rig!.fills.map((f) => f.id)).toEqual([ids[0], ids[2]]);
    removeFill(l, 'key');
    expect(sceneLights(l)).toHaveLength(3);
  });

  it('duplicateLight: 30 degrees round, half strength from the main light, no shadow', () => {
    const l = christmas();
    const id = duplicateLight(l, 'key')!;
    const f = l.rig!.fills.find((x) => x.id === id)!;
    expect(f).toMatchObject({ kind: 'lamp', kelvin: 2800, intensity: 0.5, azimuthDeg: 165, elevationDeg: 42, distanceMm: 1400 });
    expect(f.shadows).toBeUndefined();
    expect(duplicateLight(l, 'f_win')).toBeNull(); // 3 extra lights already
    const l2 = christmas();
    const id2 = duplicateLight(l2, 'f_win')!;
    expect(l2.rig!.fills.find((x) => x.id === id2)).toMatchObject({ kind: 'window', intensity: 0.12, azimuthDeg: 280 });
  });

  it('makeMain swaps position, colour and kind; the old main takes the second shadow if free', () => {
    const l = christmas();
    patchLight(l, 'f_win', { shadows: false });
    const key = { ...sceneLights(l)[0] };
    const win = { ...sceneLights(l).find((s) => s.id === 'f_win')! };
    makeMain(l, 'f_win');
    const [m] = sceneLights(l);
    expect(m).toMatchObject({ kind: 'window', kelvin: win.kelvin, azimuthDeg: win.azimuthDeg, elevationDeg: win.elevationDeg, distanceMm: win.distanceMm, softness: win.softness, intensity: key.intensity });
    const old = l.rig!.fills.find((f) => f.id === 'f_win')!;
    expect(old).toMatchObject({ kind: 'lamp', kelvin: key.kelvin, azimuthDeg: key.azimuthDeg, elevationDeg: key.elevationDeg, softness: key.softness, intensity: win.intensity, on: true, shadows: true });
    // tree lights can't become the main light
    makeMain(l, 'f_tree');
    expect(sceneLights(l)[0].kind).toBe('window');
    // another fill already casting the second shadow keeps it
    const l2 = christmas();
    const id = addFill(l2, 'lamp')!;
    makeMain(l2, id);
    expect(l2.rig!.fills.find((f) => f.id === 'f_win')!.shadows).toBe(true);
    expect(l2.rig!.fills.find((f) => f.id === id)!.shadows).toBeUndefined();
  });

  it('rigFromLegacy / legacyWarmth round trip for w in [-0.9, 1] (the grade clamps at -0.5)', () => {
    for (let w = -0.9; w <= 1.0001; w += 0.025) expect(Math.abs(w - legacyWarmth(rigFromLegacy({ warmth: w })))).toBeLessThan(1e-6);
  });
});

describe('presets', () => {
  it('cardUnevenness of every preset on a 127 x 178 mm card stays in 0 .. half the falloff cap of its main light', () => {
    const card = { widthPx: 1500, heightPx: 2102, dpi: 300 };
    for (const p of SCENE_PRESETS) {
      const u = cardUnevenness(p.lighting, card);
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThanOrEqual(falloffCap(p.lighting.rig.key.kind, p.lighting.rig.unevenness) / 2 + 1e-9);
    }
  });

  it('presetLighting rotates the fills with the main light', () => {
    const base = getPreset('kitchen-table').lighting;
    const l = presetLighting('kitchen-table', { azimuthDeg: base.azimuthDeg - 40 });
    expect(l.rig.fills[0].azimuthDeg).toBe((base.rig.fills[0].azimuthDeg - 40 + 360) % 360);
  });

  it('every preset room exists', () => {
    const ids = new Set(ENVIRONMENTS.map((e) => e.id));
    for (const p of SCENE_PRESET_DATA) expect(ids.has(p.environmentId)).toBe(true);
  });

  it('matchingPreset / presetStatus', () => {
    const s: SceneState = { lighting: christmas(), finish: styleScene('diorama').finish, surface: 'wood' };
    expect(matchingPreset(s)?.id).toBe('christmas-evening');
    expect(presetStatus(s)).toEqual({ id: 'christmas-evening', changed: false });
    patchLight(s.lighting, 'key', { kelvin: 3300 });
    expect(matchingPreset(s)).toBeNull();
    expect(presetStatus(s)).toEqual({ id: 'christmas-evening', changed: true });
    // a style's own scene (its preset with the style's main light) counts as unchanged
    const def = styleScene('diorama');
    expect(presetStatus(def, def)).toEqual({ id: 'christmas-evening', changed: false });
    expect(presetStatus({ ...def, lighting: classic() }, def)).toEqual({ id: null, changed: false });
  });
});

describe('sections and style switch', () => {
  it('sectionEquals ignores fill ids and compares per section', () => {
    const a = styleScene('diorama');
    const b = styleScene('diorama');
    b.lighting.rig!.fills[0].id = 'other';
    for (const sec of ['lights', 'room', 'mood', 'camera', 'paper'] as const) expect(sectionEquals(a, b, sec)).toBe(true);
    b.lighting.rig!.grade = 0;
    expect(changedSections(b, a)).toEqual(['mood']);
    b.finish = { ...b.finish, handling: 0.9 };
    b.surface = 'felt';
    expect(changedSections(b, a)).toEqual(['mood', 'camera', 'paper']);
    copySection(b, a, 'mood');
    copySection(b, a, 'paper');
    expect(changedSections(b, a)).toEqual(['camera']);
  });

  it('an untouched card follows the new style completely; hand-set sections stay (incl. paper)', () => {
    const from = styleScene('diorama');
    const to = styleScene('zine');
    const same = restyleScene(styleScene('diorama'), from, to);
    for (const sec of ['lights', 'room', 'mood', 'camera', 'paper'] as const) expect(sectionEquals(same, to, sec)).toBe(true);
    expect(same.lighting.rig!.presetId).toBe(to.lighting.rig!.presetId);

    const cur = styleScene('diorama');
    cur.lighting.rig!.environmentId = 'snowy-daylight'; // room by hand
    cur.finish.handling = 0.95; // paper by hand
    const out = restyleScene(cur, from, to);
    expect(sectionEquals(out, to, 'lights')).toBe(true);
    expect(sectionEquals(out, to, 'mood')).toBe(true);
    expect(sectionEquals(out, to, 'camera')).toBe(true);
    expect(out.lighting.rig!.environmentId).toBe('snowy-daylight');
    expect(out.finish.handling).toBe(0.95);
    expect(out.finish.paperTexture).toBe(from.finish.paperTexture); // the paper section stays as a whole
    // lights from the new style, room by hand: no preset describes the result (critic light-L5: the
    // old style's preset id stayed and the grid showed a stale "Christmas evening - changed")
    expect(out.lighting.rig!.presetId).toBeNull();
    expect(cur.lighting.rig!.environmentId).toBe('snowy-daylight'); // input untouched
  });

  it('old cards (no rig): an untouched classic lamp follows the style, an edited one is kept exactly', () => {
    const from = styleScene('diorama');
    const to = styleScene('victorian');
    // an old card: the style's legacy camera WITHOUT a capture block, old paper look (handling 0)
    const old: SceneState = { lighting: { ...LEGACY_STYLE_LIGHTING.diorama }, finish: { ...LEGACY_STYLE_FINISH.diorama, paperTexture: 1, handling: 0 }, surface: from.surface };
    const out = restyleScene(old, from, to, LEGACY_STYLE_LIGHTING.diorama, 'diorama');
    expect(out.lighting).toEqual(to.lighting);
    // [RV3] its untouched (legacy) camera is the old style's: it follows the new style
    expect(out.finish.capture).toEqual(to.finish.capture);
    expect(sectionEquals(out, to, 'camera')).toBe(true);
    const edited: SceneState = { ...old, lighting: { ...LEGACY_STYLE_LIGHTING.diorama, azimuthDeg: 33 } };
    const kept = restyleScene(edited, from, to, LEGACY_STYLE_LIGHTING.diorama, 'diorama');
    expect(kept.lighting).toEqual(edited.lighting);
    expect(kept.lighting.rig).toBeUndefined();
    // the paper look of an old card (handling 0) is its own: kept
    expect(kept.finish.handling).toBe(0);
    // a hand-set legacy camera stays, still without a capture block
    const cam: SceneState = { ...old, finish: { ...old.finish, vignette: 0.5 } };
    const camKept = restyleScene(cam, from, to, LEGACY_STYLE_LIGHTING.diorama, 'diorama');
    expect(camKept.finish).toEqual(cam.finish);
    expect(camKept.finish.capture).toBeUndefined();
  });

  it('applyStyle keeps a preset picked by hand and the table, follows otherwise', () => {
    const p = createProject({ styleId: 'diorama' });
    p.lighting = structuredClone(getPreset('snowy-day').lighting);
    p.background = { ...p.background, surface: 'felt' };
    const q = applyStyle(p, 'kindergarten');
    expect(q.lighting.rig!.presetId).toBe('snowy-day');
    expect(q.background.surface).toBe('felt');
    const r = applyStyle(createProject({ styleId: 'diorama' }), 'kindergarten');
    expect(projectScene(r)).toEqual(styleScene('kindergarten'));
  });
});

describe('capture modes and the camera / mood sections [RV3]', () => {
  /** The style's scene as an old card has it: the LEGACY camera, no capture block. */
  const oldScene = (id: string): SceneState => {
    const s = styleScene(id);
    const { capture: _c, ...rest } = s.finish;
    void _c;
    return { ...s, finish: { ...rest, ...legacyStyleFinish(id) } };
  };

  it('an untouched old card of every style shows no changed section, also after device white balance (a Mood change)', () => {
    for (const s of STYLES) {
      const old = oldScene(s.id);
      const def = styleScene(s.id);
      expect(old.finish.capture).toBeUndefined();
      expect(changedSections(old, def, s.id), s.id).toEqual([]);
      const dev: SceneState = { ...old, finish: withWhiteBalance(old.finish, 'device') };
      expect(dev.finish.capture, s.id).toBeDefined();
      expect(changedSections(dev, def, s.id), s.id).toEqual(['mood']);
      // a new card of the style: nothing changed either
      expect(changedSections(styleScene(s.id), def, s.id), s.id).toEqual([]);
      // a hand-set camera (or table) is a change
      expect(changedSections({ ...old, finish: { ...old.finish, grain: old.finish.grain + 0.1 } }, def, s.id), s.id).toEqual(['camera']);
      expect(changedSections({ ...old, surface: old.surface === 'felt' ? 'linen' : 'felt' }, def, s.id), s.id).toEqual(['camera']);
    }
  });

  it("copySection: the camera keeps the destination's white balance, the mood carries it", () => {
    const d = styleScene('diorama');
    d.finish = withWhiteBalance(d.finish, 'device');
    copySection(d, styleScene('rustic'), 'camera');
    expect(d.finish.capture).toEqual({ ...STYLE_CAPTURE.rustic, whiteBalance: 'device' });
    expect(d.finish.showSurface).toBe(LEGACY_STYLE_FINISH.rustic.showSurface);
    copySection(d, styleScene('rustic'), 'mood');
    expect(captureWhiteBalance(d.finish)).toBe('mood');
    expect(d.finish.capture).toEqual(STYLE_CAPTURE.rustic);
    // an old card's mood copy leaves it capture-less
    const old = oldScene('zine');
    copySection(old, styleScene('cartoon'), 'mood');
    expect(old.finish.capture).toBeUndefined();
    // ... and the camera of an old card copied into a new one: the legacy camera, no stale block
    const n = styleScene('cartoon');
    copySection(n, oldScene('zine'), 'camera');
    expect(n.finish.capture).toBeUndefined();
    expect([n.finish.mode, n.finish.vignette, n.finish.grain]).toEqual(['scan', 0.1, 0.35]);
  });

  it('restyleScene: an untouched camera (old or new) follows for every style pair; a touched one stays', () => {
    for (const a of STYLES)
      for (const b of STYLES) {
        if (a.id === b.id) continue;
        const from = styleScene(a.id);
        const to = styleScene(b.id);
        const outOld = restyleScene(oldScene(a.id), from, to, LEGACY_STYLE_LIGHTING[a.id], a.id);
        expect(outOld.finish.capture, `${a.id}->${b.id}`).toEqual(to.finish.capture);
        expect(sectionEquals(outOld, to, 'camera'), `${a.id}->${b.id}`).toBe(true);
        const outNew = restyleScene(styleScene(a.id), from, to, LEGACY_STYLE_LIGHTING[a.id], a.id);
        expect(outNew.finish, `${a.id}->${b.id}`).toEqual(to.finish);
      }
    const touched = oldScene('diorama');
    touched.finish = { ...touched.finish, vignette: 0.7 };
    const out = restyleScene(touched, styleScene('diorama'), styleScene('zine'), LEGACY_STYLE_LIGHTING.diorama, 'diorama');
    expect([out.finish.mode, out.finish.vignette, out.finish.capture]).toEqual(['photo', 0.7, undefined]);
  });

  it('presets compare lights, room and mood only: a capture never makes a preset "changed"', () => {
    const s = styleScene('diorama');
    const film: SceneState = { ...s, finish: withCapture(s.finish, STYLE_CAPTURE.scrapbook) };
    expect(presetStatus(film, s)).toEqual(presetStatus(s, s));
  });
});

describe('style scenes', () => {
  it('every style has a rig from its preset, a known room and the paper extras', () => {
    const envs = new Set(ENVIRONMENTS.map((e) => e.id));
    for (const s of STYLES) {
      const rig = s.lighting.rig as SceneRig;
      expect(rig, s.id).toBeDefined();
      expect(rig.presetId).toBe(STYLE_SCENES[s.id].preset);
      expect(envs.has(rig.environmentId)).toBe(true);
      expect(rig.grade).toBe(STYLE_SCENES[s.id].grade);
      expect(s.lighting.azimuthDeg).toBe(STYLE_SCENES[s.id].az);
      expect(s.lighting.warmth).toBeCloseTo(legacyWarmth(rig), 9);
      expect([s.finish.paperTexture, s.finish.handling, s.finish.edgeOcclusion, s.finish.edgeFibres]).toEqual(STYLE_FINISH_EXTRA[s.id]);
    }
  });

  it('LEGACY_STYLE_LIGHTING is exactly the lamp every style had before scenes (frozen copy)', () => {
    const FROZEN = {
      diorama: [125, 45, 1, 0.35, 0.15, 0.5],
      cartoon: [115, 68, 0.95, 0.55, 0, 0.75],
      kindergarten: [110, 55, 1, 0.45, 0.1, 0.6],
      zine: [100, 70, 1, 0.5, 0, 0.8],
      scrapbook: [130, 50, 1, 0.4, 0.35, 0.6],
      victorian: [120, 50, 1, 0.4, 0.25, 0.5],
      rustic: [140, 38, 1.05, 0.33, 0.5, 0.45],
      matisse: [110, 60, 1, 0.5, 0.05, 0.8],
      silhouette: [120, 65, 1, 0.5, 0.1, 0.75],
      tissue: [115, 60, 1, 0.55, 0.05, 0.8],
    };
    for (const [id, [az, el, int, amb, warm, soft]] of Object.entries(FROZEN)) {
      expect(LEGACY_STYLE_LIGHTING[id]).toEqual({ azimuthDeg: az, elevationDeg: el, intensity: int, ambient: amb, warmth: warm, softness: soft });
      // the style keeps its main light (so shadows fall as before)
      const s = getStyle(id);
      expect([s.lighting.azimuthDeg, s.lighting.elevationDeg, s.lighting.intensity, s.lighting.ambient, s.lighting.softness]).toEqual([az, el, int, amb, soft]);
    }
  });

  it('createProject deep-copies the style rig (editing a card never changes the style)', () => {
    const p = createProject({ styleId: 'diorama' });
    p.lighting.rig!.fills[0].kelvin = 1;
    expect(getStyle('diorama').lighting.rig!.fills[0].kelvin).not.toBe(1);
    expect(p.lighting.rig).not.toBe(getStyle('diorama').lighting.rig);
  });

  it('silhouette style: shapes are plain paper (a picture-filled shape never shows the photo)', () => {
    expect(getStyle('silhouette').lookByKind?.shape?.paper?.printMode).toBe('silhouette');
  });

  it('dark-paper palettes read on their card (luminance contrast >= 3)', () => {
    const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : Math.pow((c / 255 + 0.055) / 1.055, 2.4));
    const lum = (h: string) => {
      const n = parseInt(h.slice(1), 16);
      return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
    };
    const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    for (const id of ['silhouette', 'diorama']) {
      const s = getStyle(id);
      const card = s.background.color!;
      for (const c of s.palette) expect(contrast(c, card), `${id} ${c} on ${card}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('old lettering palettes (critic light-L2)', () => {
  it('lettering in the pre-contrast Diorama / Silhouette palette follows a style switch like the current one', () => {
    for (const [id, pals] of Object.entries(LEGACY_PALETTES)) {
      const from = getStyle(id);
      for (const pal of pals) {
        const patch = letteringRestylePatch({ fontId: from.fontId, palette: pal }, id, 'cartoon');
        expect(patch?.palette).toEqual(getStyle('cartoon').palette);
        // a prefix of it (a layer that took the first colours only) maps slot by slot
        expect(letteringRestylePatch({ fontId: 'ransom', palette: pal.slice(0, 2) }, id, 'cartoon')?.palette).toEqual(getStyle('cartoon').palette.slice(0, 2));
      }
    }
    // colours picked by hand stay
    expect(letteringRestylePatch({ fontId: 'ransom', palette: ['#123456'] }, 'diorama', 'cartoon')).toBeNull();
  });
});
describe('normalizeRig (project files)', () => {
  const fb = rigFromLegacy({ warmth: 0.2 });

  it('keeps a valid preset rig exactly', () => {
    for (const p of SCENE_PRESETS) expect(normalizeRig(structuredClone(p.lighting.rig), fb)).toEqual(p.lighting.rig);
  });

  it('turns junk into valid values with warnings', () => {
    const warnings: string[] = [];
    const r = normalizeRig(
      {
        presetId: 'disco',
        key: { kind: 'fairy', kelvin: 'hot', distanceMm: -5 },
        fills: [
          { id: 'a', kind: 'laser', kelvin: 99999, intensity: 7, azimuthDeg: 400, elevationDeg: -9, distanceMm: 2e9, shadows: true },
          { id: 'a', kind: 'fairy', shadows: true },
          { kind: 'lamp', shadows: true },
          { kind: 'lamp' },
          'junk',
        ],
        unevenness: 4,
        environmentId: 'moon',
        envRotationDeg: 'x',
        reflection: -1,
        fairyLights: 9,
        fairyPalette: 'rainbow',
        photographer: 'yes',
        autoWhiteBalance: false,
        whiteBalanceK: 100,
        grade: 5,
        exposureEv: -7,
        seed: 3.7,
      },
      fb,
      warnings,
    );
    expect(r.presetId).toBeNull();
    expect(r.key).toEqual({ kind: 'lamp', kelvin: fb.key.kelvin, distanceMm: 300 });
    expect(r.fills).toHaveLength(3);
    expect(new Set(r.fills.map((f) => f.id)).size).toBe(3);
    expect(r.fills[0]).toMatchObject({ id: 'a', kind: 'lamp', kelvin: 10000, intensity: 1, azimuthDeg: 40, elevationDeg: 5, distanceMm: FAR_MM, shadows: true });
    expect(r.fills[1].kind).toBe('fairy');
    expect(r.fills[1].shadows).toBeUndefined();
    expect(r.fills.filter((f) => f.shadows)).toHaveLength(1);
    expect(r).toMatchObject({ unevenness: 1, environmentId: 'plain', envRotationDeg: null, reflection: 0, fairyLights: 1.5, fairyPalette: 'warm', photographer: true, autoWhiteBalance: false, whiteBalanceK: 2000, grade: 1, exposureEv: -1, seed: 3 });
    expect(warnings).toHaveLength(2); // unknown room + extra lights
  });

  it('maps the design drafts room names and fills missing fields', () => {
    const r = normalizeRig({ environmentId: 'living-room' }, fb);
    expect(r.environmentId).toBe('christmas-evening');
    expect(normalizeRig({ environmentId: 'scanner-lid' }, fb).environmentId).toBe('scanner');
    expect(normalizeRig({ environmentId: 'blue-hour' }, fb).environmentId).toBe('plain');
    expect(r).toMatchObject({ unevenness: 0.5, fairyLights: 1, fairyPalette: 'warm', photographer: true, fills: [], grade: fb.grade, key: fb.key });
    expect(normalizeRig(null, fb)).toMatchObject({ environmentId: fb.environmentId, presetId: null });
  });
});
