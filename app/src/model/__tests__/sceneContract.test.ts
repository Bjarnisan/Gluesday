/**
 * CONTRACT v1 checks for the render-environment data (sceneData.ts) and the pure helpers in
 * scene.ts that renderer code relies on. The UI's own behaviour tests live in scene.test.ts.
 */
import { describe, expect, it } from 'vitest';
import {
  ENVIRONMENTS,
  FAR_MM,
  GRADE_CHIPS,
  LEGACY_STYLE_LIGHTING,
  LIGHT_KINDS,
  LIGHT_KIND_ORDER,
  MAX_FILLS,
  SCENE_PRESET_DATA,
  STYLE_FINISH_EXTRA,
  STYLE_SCENES,
} from '../sceneData';
import {
  SCENE_PRESETS,
  cardUnevenness,
  envYawDeg,
  falloffCap,
  getPreset,
  kelvinToWarmth,
  legacyWarmth,
  presetLighting,
  resolveRig,
  rigFromLegacy,
  sceneLights,
  warmthToKelvin,
} from '../scene';
import { DEFAULT_FINISH, DEFAULT_LIGHTING, createProject } from '../factory';
import { STYLES } from '../styles';
import { normalizeProject } from '../../project/zip';

const CARD_5X7 = { widthPx: 1500, heightPx: 2100, dpi: 300 };

describe('sceneData (contract section 2)', () => {
  it('light kinds are in contract order and ids match keys', () => {
    expect(LIGHT_KIND_ORDER).toEqual(['lamp', 'softbox', 'window', 'sun', 'candle', 'fairy', 'fire']);
    for (const [k, d] of Object.entries(LIGHT_KINDS)) expect(d.id).toBe(k);
    expect(LIGHT_KINDS.fairy.canShadow).toBe(false);
    expect(LIGHT_KINDS.sun.distanceMm).toBe(FAR_MM);
  });

  it('every preset is valid: known room and kinds, <= 3 fills, at most one shadow fill, never a fairy shadow', () => {
    const envIds = new Set(ENVIRONMENTS.map((e) => e.id));
    expect(SCENE_PRESET_DATA.map((p) => p.id)).toEqual(['warm-evening', 'christmas-evening', 'cosy-fireside', 'candlelight', 'daylight-window', 'snowy-day', 'kitchen-table', 'studio', 'scanner']);
    for (const p of SCENE_PRESET_DATA) {
      expect(envIds.has(p.environmentId)).toBe(true);
      expect(p.main.kind in LIGHT_KINDS).toBe(true);
      expect(p.fills.length).toBeLessThanOrEqual(MAX_FILLS);
      expect(p.fills.filter((f) => f.shadows).length).toBeLessThanOrEqual(1);
      for (const f of p.fills) {
        expect(f.kind in LIGHT_KINDS).toBe(true);
        if (f.kind === 'fairy') expect(f.shadows).toBeFalsy();
      }
    }
  });

  it('lead decisions: photographer on in photo presets except Studio; multicolour fairy lights only in Christmas evening', () => {
    for (const p of SCENE_PRESET_DATA) {
      expect(p.photographer).toBe(p.camera.mode === 'photo' && p.id !== 'studio');
      expect(p.fairyPalette).toBe(p.id === 'christmas-evening' ? 'multi' : 'warm');
    }
  });

  // changed (lead): the program is for all occasions, so these styles keep the warm grade but start in a room with nothing of Christmas
  it('lead decision: the warm styles start at grade 0.5 with no tree or coloured lights in the room, the rest Neutral', () => {
    for (const id of ['diorama', 'victorian', 'rustic']) {
      const p = SCENE_PRESET_DATA.find((q) => q.id === STYLE_SCENES[id].preset)!;
      expect(p.fairyPalette, id).toBe('warm');
      expect(p.fills.map((f) => f.kind), id).not.toContain('fairy');
      expect(p.environmentId, id).not.toBe('christmas-evening');
    }
    const warm = GRADE_CHIPS.find((c) => c.label === 'Christmas warm')!.grade;
    for (const [id, s] of Object.entries(STYLE_SCENES)) expect(s.grade).toBe(['diorama', 'victorian', 'rustic'].includes(id) ? warm : 0);
  });

  it('every style has a scene, finish extras and its legacy lighting', () => {
    for (const s of STYLES) {
      expect(STYLE_SCENES[s.id], s.id).toBeDefined();
      expect(STYLE_FINISH_EXTRA[s.id], s.id).toBeDefined();
      expect(LEGACY_STYLE_LIGHTING[s.id], s.id).toBeDefined();
    }
  });
});

describe('scene.ts pure helpers (contract section 3)', () => {
  it('warmth <-> kelvin are inverse over the unclamped range (K_MAX 10000 clamps below w = -0.568)', () => {
    for (let w = -0.55; w <= 1.0001; w += 0.05) expect(kelvinToWarmth(warmthToKelvin(w))).toBeCloseTo(w, 6);
    expect(warmthToKelvin(-1)).toBe(10000);
  });

  it('rigFromLegacy / legacyWarmth round trip (grade clamps at -0.5, so w >= -0.5/0.55)', () => {
    for (let w = -0.9; w <= 1.0001; w += 0.05) expect(legacyWarmth(rigFromLegacy({ warmth: w }))).toBeCloseTo(w, 6);
    const r = rigFromLegacy({ warmth: 0.1 });
    expect(r).toMatchObject({ presetId: null, environmentId: 'plain', unevenness: 0, reflection: 1, photographer: false, autoWhiteBalance: true, fills: [] });
    expect(r.key.distanceMm).toBe(FAR_MM);
  });

  it('resolveRig / sceneLights / envYawDeg on a classic card', () => {
    const l = { ...DEFAULT_LIGHTING };
    expect(l.rig).toBeUndefined();
    expect(resolveRig(l)).toEqual(rigFromLegacy(l));
    const v = sceneLights(l);
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ id: 'key', main: true, on: true, shadows: true, azimuthDeg: 120 });
    expect(envYawDeg(l)).toBe(0);
    expect(cardUnevenness(l, CARD_5X7)).toBe(0);
  });

  it('presets: derived warmth, fixed fill ids, sceneLights lists main + fills with shadows', () => {
    const p = getPreset('christmas-evening');
    expect(p.lighting.rig.presetId).toBe('christmas-evening');
    expect(p.lighting.warmth).toBeCloseTo(legacyWarmth(p.lighting.rig), 9);
    const v = sceneLights(p.lighting);
    expect(v.map((s) => s.id)).toEqual(['key', 'f_tree', 'f_win']);
    expect(v.map((s) => s.shadows)).toEqual([true, false, true]);
    // changed (lead): an unknown preset id gives the plain default, not Christmas evening (the program is for all occasions)
    expect(getPreset('nope').id).toBe('daylight-window');
  });

  it('presetLighting deep-copies, applies the style main light and rotates the fills', () => {
    const base = getPreset('christmas-evening').lighting;
    const l = presetLighting('christmas-evening', { azimuthDeg: base.azimuthDeg + 30, ambient: 0.35, grade: 0.25, unevenness: 0.2 });
    expect(l.azimuthDeg).toBe(base.azimuthDeg + 30);
    expect(l.ambient).toBe(0.35);
    expect(l.rig.grade).toBe(0.25);
    expect(l.rig.unevenness).toBe(0.2);
    expect(l.rig.fills.map((f) => f.azimuthDeg)).toEqual(base.rig.fills.map((f) => (f.azimuthDeg + 30) % 360));
    expect(l.warmth).toBeCloseTo(legacyWarmth(l.rig), 9);
    l.rig.fills[0].kelvin = 1;
    expect(getPreset('christmas-evening').lighting.rig.fills[0].kelvin).toBe(2300);
  });

  it('cardUnevenness of every preset on a 5x7 card is inside the cap of its main light', () => {
    for (const p of SCENE_PRESETS) {
      const u = cardUnevenness(p.lighting, CARD_5X7);
      expect(u, p.id).toBeGreaterThanOrEqual(0);
      expect(u, p.id).toBeLessThanOrEqual(falloffCap(p.lighting.rig.key.kind, p.lighting.rig.unevenness) / 2 + 1e-9);
    }
  });
});

describe('defaults and migration (contract section 4)', () => {
  it('DEFAULT_FINISH carries paperTexture 1 and handling 0.35; DEFAULT_LIGHTING has no rig', () => {
    expect(DEFAULT_FINISH).toEqual({ mode: 'photo', vignette: 0.25, grain: 0.15, showSurface: false, paperTexture: 1, handling: 0.35 });
    expect('rig' in DEFAULT_LIGHTING).toBe(false);
  });

  it('an old file (no rig, no handling, no paperTexture) stays classic with handling 0 and texture 1', () => {
    const old = createProject({ styleId: 'diorama' }) as unknown as Record<string, unknown>;
    old.lighting = { azimuthDeg: 125, elevationDeg: 45, intensity: 1, ambient: 0.35, warmth: 0.15, softness: 0.5 };
    old.finish = { mode: 'photo', vignette: 0.3, grain: 0.12, showSurface: false };
    const p = normalizeProject(JSON.parse(JSON.stringify(old)));
    expect(p.lighting.rig).toBeUndefined();
    expect(p.finish.handling).toBe(0);
    expect(p.finish.paperTexture).toBe(1);
  });

  it('a new file keeps its handling and paperTexture', () => {
    const cur = createProject({ styleId: 'diorama' });
    cur.finish = { ...cur.finish, handling: 0.6, paperTexture: 1.4 };
    const p = normalizeProject(JSON.parse(JSON.stringify(cur)));
    expect(p.finish.handling).toBe(0.6);
    expect(p.finish.paperTexture).toBe(1.4);
  });
});
