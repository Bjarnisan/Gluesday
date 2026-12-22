/**
 * Render environment model helpers (CONTRACT v1 section 3). Pure: no DOM, GL, React or immer;
 * render code may import from here.
 *
 * OWNER: UI. This first version (written by the contract step) holds the pure, read-only part
 * other engineers rely on: kelvin <-> warmth, the legacy bridge (rigFromLegacy / legacyWarmth /
 * resolveRig), envYawDeg, sceneLights, cardUnevenness and the presets (SCENE_PRESETS, getPreset,
 * presetLighting). The UI engineer adds the editing ops (patchLight, setLightKind, addFill,
 * removeFill, duplicateLight, makeMain), sections (sectionEquals, copySection, restyleScene),
 * normalizeRig and matchingPreset on top of it. Keep the signatures below stable.
 */
import type { CanvasSpec, EnvironmentId, FairyPalette, FillLight, Finish, LightKind, Lighting, SceneRig, SurfaceKind } from './types';
import {
  AUTHOR_KEY_AZ,
  ENVIRONMENTS,
  FALLOFF_CAP,
  FAR_MM,
  GRADE_MAX,
  GRADE_MIN,
  K_MAX,
  K_MIN,
  LIGHT_KINDS,
  LIGHT_SOURCE_MM,
  MAX_DIST_MM,
  MAX_FILLS,
  MIN_DIST_MM,
  MIN_SOURCE_TAN,
  PRESET_RIG_CONSTANTS,
  SCENE_PRESET_DATA,
  SUN_TAN,
  WB_K_MIN,
} from './sceneData';
import { captureWhiteBalance, copyCamera, withWhiteBalance } from './capture';
import { cameraSectionValue, isCameraFromStyle } from './captureStyles';
import { newId } from '../util/random';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const wrap360 = (a: number) => ((a % 360) + 360) % 360;

// ---- colour temperature

/** Legacy warmth (-1..1 relative to a 6500 K camera) -> kelvin, linear in mired (lightColor fit). */
export function warmthToKelvin(w: number): number {
  return clamp(1e6 / (154 + 95 * clamp(w, -1, 1)), K_MIN, K_MAX);
}
/** Kelvin -> legacy warmth (-1..1). */
export function kelvinToWarmth(k: number): number {
  return clamp((1e6 / k - 154) / 95, -1, 1);
}
/** Blackbody sRGB 0..1 (Tanner Helland fit) for UI swatches only; the renderer uses its own exact kelvinRgb. */
export function kelvinToRgb(k: number): [number, number, number] {
  const t = clamp(k, 1000, 40000) / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255];
}

// ---- legacy bridge

/** Rig created on the FIRST Render-tab edit of an old project (user-initiated; close to classic, not exact). */
export function rigFromLegacy(l: Pick<Lighting, 'warmth'>): SceneRig {
  return {
    presetId: null,
    key: { kind: 'lamp', kelvin: warmthToKelvin(l.warmth), distanceMm: FAR_MM },
    fills: [],
    unevenness: 0,
    environmentId: 'plain',
    envRotationDeg: null,
    reflection: 1,
    fairyLights: 1,
    fairyPalette: 'warm',
    photographer: false,
    autoWhiteBalance: true,
    whiteBalanceK: 6500,
    grade: clamp(0.55 * l.warmth, GRADE_MIN, GRADE_MAX),
    exposureEv: 0,
  };
}

/** Derived legacy warmth for old readers (Lighting.warmth while a rig exists). */
export function legacyWarmth(r: SceneRig): number {
  return clamp(r.grade / 0.55 + (r.autoWhiteBalance ? 0 : kelvinToWarmth(r.key.kelvin) - kelvinToWarmth(r.whiteBalanceK)), -1, 1);
}

/** l.rig ?? rigFromLegacy(l). UI display only; the renderer uses render/light.ts legacyRig when the rig is absent. */
export function resolveRig(l: Lighting): SceneRig {
  return l.rig ?? rigFromLegacy(l);
}

/** Room yaw in degrees: r.envRotationDeg ?? (main azimuth - AUTHOR_KEY_AZ). Not wrapped. */
export function envYawDeg(l: Lighting): number {
  return resolveRig(l).envRotationDeg ?? l.azimuthDeg - AUTHOR_KEY_AZ;
}

// ---- uniform light list (main light = 'key', always on, casts the key shadow)

export interface SceneLightView {
  id: string;
  main: boolean;
  kind: LightKind;
  on: boolean;
  kelvin: number;
  intensity: number;
  softness: number;
  azimuthDeg: number;
  elevationDeg: number;
  distanceMm: number;
  shadows: boolean;
}

export function sceneLights(l: Lighting): SceneLightView[] {
  const r = resolveRig(l);
  return [
    {
      id: 'key',
      main: true,
      on: true,
      shadows: true,
      kind: r.key.kind,
      kelvin: r.key.kelvin,
      distanceMm: r.key.distanceMm,
      intensity: l.intensity,
      softness: l.softness,
      azimuthDeg: l.azimuthDeg,
      elevationDeg: l.elevationDeg,
    },
    ...r.fills.map((f) => ({
      id: f.id,
      main: false,
      on: f.on,
      shadows: f.shadows ?? false,
      kind: f.kind,
      kelvin: f.kelvin,
      distanceMm: f.distanceMm,
      intensity: f.intensity,
      softness: f.softness,
      azimuthDeg: f.azimuthDeg,
      elevationDeg: f.elevationDeg,
    })),
  ];
}

// ---- the physical size of a light, and how much it may fall off (shared by the renderer: render/light.ts)

/**
 * Tangent of the half-angle a light is seen under from the card: its physical size (sceneData LIGHT_SOURCE_MM, by softness, in
 * equal ratios) over its distance. The ONE number behind the shadow penumbra AND the highlight size. A light at infinity has no
 * size in mm: its softness is the angle itself. Nothing but a flame or a bulb is sharper than MIN_SOURCE_TAN (a 2.3 degree source).
 */
export function lightSourceTan(kind: LightKind, softness: number, distanceMm: number): number {
  const s = clamp(softness, 0, 1);
  if (kind === 'sun') return clamp(SUN_TAN[0] * Math.pow(SUN_TAN[1] / SUN_TAN[0], s), MIN_SOURCE_TAN, 0.6);
  if (!(distanceMm < 1e6)) return clamp(0.06 + 0.26 * s, MIN_SOURCE_TAN, 0.6);
  const [lo, hi] = LIGHT_SOURCE_MM[kind] ?? LIGHT_SOURCE_MM.lamp;
  const tiny = kind === 'candle' || kind === 'fairy';
  return clamp((lo * Math.pow(hi / lo, s)) / Math.max(distanceMm, 1), tiny ? 0.001 : MIN_SOURCE_TAN, 0.6);
}

/** Largest luminance range (max - min) / mean over the card the main light may cause: its kind's cap (U071) x the unevenness. */
export function falloffCap(kind: LightKind, unevenness: number): number {
  return (FALLOFF_CAP[kind] ?? FALLOFF_CAP.lamp) * clamp(unevenness, 0, 1);
}

// ---- unevenness readout (the SAME tempered model as the renderer; equals RigGpu.flatRange/2 within 0.005)

/**
 * +- fraction of the mean flat-white luminance across the card (5x5 grid incl. corners), after the
 * unevenness cap (range <= falloffCap of the main light). Classic (no rig): 0.
 */
export function cardUnevenness(l: Lighting, canvas: Pick<CanvasSpec, 'widthPx' | 'heightPx' | 'dpi'>): number {
  const r = l.rig;
  if (!r) return 0;
  const W = (canvas.widthPx / canvas.dpi) * 25.4;
  const H = (canvas.heightPx / canvas.dpi) * 25.4;
  const C: [number, number, number] = [W / 2, H / 2, 0];
  const lights = sceneLights(l)
    .filter((s) => s.on)
    .map((s) => {
      const I = s.main ? l.intensity : s.intensity * l.intensity;
      const az = (s.azimuthDeg * Math.PI) / 180;
      const el = (clamp(s.elevationDeg, 5, 90) * Math.PI) / 180;
      const dir: [number, number, number] = [Math.cos(el) * Math.cos(az), -Math.cos(el) * Math.sin(az), Math.sin(el)];
      const D = s.distanceMm;
      const far = D >= 1e6;
      const pos: [number, number, number] = [C[0] + dir[0] * D, C[1] + dir[1] * D, C[2] + dir[2] * D];
      const a = far ? 0 : D * lightSourceTan(s.kind, s.softness, D);
      return { I, sinEl: Math.sin(el), far, pos, D2a2: D * D + a * a, a2: a * a, lzC: Math.max(dir[2], 1e-3) };
    });
  const ys: number[] = [];
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 4; j++) {
      const P = [(i / 4) * W, (j / 4) * H, 0];
      let y = l.ambient;
      for (const s of lights) {
        let f = 1;
        if (!s.far) {
          const v = [s.pos[0] - P[0], s.pos[1] - P[1], s.pos[2] - P[2]];
          const d2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
          const lz = Math.max(v[2] / Math.sqrt(d2), 1e-3);
          f = (lz / s.lzC) * (s.D2a2 / (d2 + s.a2));
        }
        y += s.I * s.sinEl * f;
      }
      ys.push(y);
    }
  }
  const mean = ys.reduce((a, b) => a + b, 0) / ys.length;
  if (!(mean > 0)) return 0;
  const raw = (Math.max(...ys) - Math.min(...ys)) / mean;
  const capped = Math.min(raw, falloffCap(r.key.kind, r.unevenness));
  return capped / 2;
}

export function unevennessWord(u: number): 'even' | 'subtle' | 'noticeable' | 'strong' {
  return u < 0.02 ? 'even' : u <= 0.07 ? 'subtle' : u <= 0.15 ? 'noticeable' : 'strong';
}

/** Render-tab sections (per-section "changed" dots, reset and style follow). */
export type SceneSection = 'lights' | 'room' | 'mood' | 'camera' | 'paper';

// ---- presets

export interface ScenePreset {
  id: string;
  name: string;
  description: string;
  /** Full main light + rig (warmth derived with legacyWarmth). */
  lighting: Lighting & { rig: SceneRig };
  /** Data for the Camera section; applying a preset does NOT change the camera (lead decision 6). */
  camera: Pick<Finish, 'mode' | 'vignette' | 'grain'>;
  /** Table; absent = keep. Applying a preset does NOT change the table (lead decision 6). */
  surface?: SurfaceKind;
}

export const SCENE_PRESETS: ScenePreset[] = SCENE_PRESET_DATA.map((d) => {
  const rig: SceneRig = {
    presetId: d.id,
    key: { kind: d.main.kind, kelvin: d.main.kelvin, distanceMm: d.main.distanceMm },
    fills: d.fills.map((f) => ({ ...f })),
    unevenness: d.unevenness,
    environmentId: d.environmentId,
    envRotationDeg: PRESET_RIG_CONSTANTS.envRotationDeg,
    reflection: d.reflection,
    fairyLights: PRESET_RIG_CONSTANTS.fairyLights,
    fairyPalette: d.fairyPalette,
    photographer: d.photographer,
    autoWhiteBalance: PRESET_RIG_CONSTANTS.autoWhiteBalance,
    whiteBalanceK: PRESET_RIG_CONSTANTS.whiteBalanceK,
    grade: d.grade,
    exposureEv: PRESET_RIG_CONSTANTS.exposureEv,
    seed: PRESET_RIG_CONSTANTS.seed,
  };
  return {
    id: d.id,
    name: d.name,
    description: d.description,
    lighting: {
      azimuthDeg: d.main.azimuthDeg,
      elevationDeg: d.main.elevationDeg,
      intensity: d.main.intensity,
      softness: d.main.softness,
      ambient: d.ambient,
      warmth: legacyWarmth(rig),
      rig,
    },
    camera: { ...d.camera },
    ...(d.surface ? { surface: d.surface } : {}),
  };
});

export function isScenePresetId(id: string): boolean {
  return SCENE_PRESETS.some((p) => p.id === id);
}

/** The preset with this id; unknown ids give the plain default ('daylight-window', the default style's scene). */
export function getPreset(id: string): ScenePreset {
  return SCENE_PRESETS.find((p) => p.id === id) ?? SCENE_PRESETS.find((p) => p.id === 'daylight-window')!;
}

export interface PresetLightingOver {
  azimuthDeg?: number;
  elevationDeg?: number;
  intensity?: number;
  softness?: number;
  ambient?: number;
  grade?: number;
  unevenness?: number;
}

/**
 * Deep copy of a preset's lighting with a style's own main light / ambient (+ grade, unevenness).
 * The fills rotate by the same azimuth change, so the arrangement is kept. warmth is re-derived.
 */
export function presetLighting(id: string, over: PresetLightingOver = {}): Lighting & { rig: SceneRig } {
  const l = structuredClone(getPreset(id).lighting);
  const dAz = over.azimuthDeg != null ? over.azimuthDeg - l.azimuthDeg : 0;
  for (const k of ['azimuthDeg', 'elevationDeg', 'intensity', 'softness', 'ambient'] as const) {
    const v = over[k];
    if (v != null) l[k] = v;
  }
  for (const f of l.rig.fills) f.azimuthDeg = wrap360(f.azimuthDeg + dAz);
  if (over.grade != null) l.rig.grade = clamp(over.grade, GRADE_MIN, GRADE_MAX);
  if (over.unevenness != null) l.rig.unevenness = clamp(over.unevenness, 0, 1);
  l.warmth = legacyWarmth(l.rig);
  return l;
}

// =====================================================================================================
// Editing ops (UI). They mutate a Lighting in place, so they work on plain objects and on immer
// drafts alike (Draft<Lighting> is structurally a Lighting). The first edit of an old card creates
// its rig from the classic lamp (rigFromLegacy); every op re-derives the legacy `warmth`.
// =====================================================================================================

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A light edit through the uniform list ('key' = the main light). */
export type LightPatch = Partial<Omit<SceneLightView, 'id' | 'main'>>;

/** Distance as stored: >= 1e6 means "far away" (FAR_MM), else 300..8000 mm. */
export function clampDistance(mm: number): number {
  return mm >= 1e6 ? FAR_MM : clamp(mm, MIN_DIST_MM, MAX_DIST_MM);
}

/** The rig to edit; an old card (no rig) gets one built from its classic lamp. */
export function rigOf(d: Lighting): SceneRig {
  if (!d.rig) d.rig = rigFromLegacy(d);
  return d.rig;
}

/** May this kind take a shadow slot (fills) / be the main light (which always casts the key shadow)? */
export function kindCanShadow(kind: LightKind): boolean {
  return LIGHT_KINDS[kind]?.canShadow !== false;
}

function cleanPatch(p: LightPatch): LightPatch {
  const o: LightPatch = {};
  if (p.kind && p.kind in LIGHT_KINDS) o.kind = p.kind;
  if (p.on != null) o.on = !!p.on;
  if (isNum(p.kelvin)) o.kelvin = clamp(p.kelvin, K_MIN, K_MAX);
  if (isNum(p.intensity)) o.intensity = p.intensity;
  if (isNum(p.softness)) o.softness = clamp(p.softness, 0, 1);
  if (isNum(p.azimuthDeg)) o.azimuthDeg = wrap360(p.azimuthDeg);
  if (isNum(p.elevationDeg)) o.elevationDeg = clamp(p.elevationDeg, 5, 90);
  if (isNum(p.distanceMm)) o.distanceMm = clampDistance(p.distanceMm);
  if (p.shadows != null) o.shadows = !!p.shadows;
  return o;
}

function setShadows(r: SceneRig, f: FillLight, on: boolean): void {
  if (on && kindCanShadow(f.kind)) {
    for (const o of r.fills) if (o !== f && o.shadows) delete o.shadows;
    f.shadows = true;
  } else if (f.shadows !== undefined) delete f.shadows;
}

/**
 * Edits one light ('key' = main light: direction / strength / softness live in the Lighting fields).
 * Clamps: kelvin 1800..10000, main strength 0.2..2, fill strength 0..1, softness 0..1, height 5..90,
 * azimuth wrapped, distance 300..8000 or far. The main light cannot be tree lights (it always casts
 * the key shadow). At most one fill casts a shadow: turning it on for one turns it off for the others;
 * never for tree lights (a fill switched to tree lights loses its shadow).
 */
export function patchLight(d: Lighting, id: string, patch: LightPatch): void {
  const r = rigOf(d);
  const p = cleanPatch(patch);
  if (id === 'key') {
    if (p.azimuthDeg != null) d.azimuthDeg = p.azimuthDeg;
    if (p.elevationDeg != null) d.elevationDeg = p.elevationDeg;
    if (p.intensity != null) d.intensity = clamp(p.intensity, 0.2, 2);
    if (p.softness != null) d.softness = p.softness;
    if (p.kind && kindCanShadow(p.kind)) r.key.kind = p.kind;
    if (p.kelvin != null) r.key.kelvin = p.kelvin;
    if (p.distanceMm != null) r.key.distanceMm = p.distanceMm;
  } else {
    const f = r.fills.find((x) => x.id === id);
    if (f) {
      if (p.kind) f.kind = p.kind;
      if (p.on != null) f.on = p.on;
      if (p.kelvin != null) f.kelvin = p.kelvin;
      if (p.intensity != null) f.intensity = clamp(p.intensity, 0, 1);
      if (p.softness != null) f.softness = p.softness;
      if (p.azimuthDeg != null) f.azimuthDeg = p.azimuthDeg;
      if (p.elevationDeg != null) f.elevationDeg = p.elevationDeg;
      if (p.distanceMm != null) f.distanceMm = p.distanceMm;
      if (!kindCanShadow(f.kind)) setShadows(r, f, false);
      else if (p.shadows != null) setShadows(r, f, p.shadows);
    }
  }
  d.warmth = legacyWarmth(r);
}

/**
 * Kind switch = the kind + its typical colour and softness (the user tweaks afterwards). 'sun' goes
 * far away; leaving 'sun' comes back to the new kind's typical distance. 'fairy' loses its shadow
 * (and is refused for the main light).
 */
export function setLightKind(d: Lighting, id: string, kind: LightKind): void {
  const k = LIGHT_KINDS[kind];
  if (!k) return;
  if (id === 'key' && !kindCanShadow(kind)) return;
  const cur = sceneLights(d).find((s) => s.id === id);
  if (!cur) return;
  const patch: LightPatch = { kind, kelvin: k.kelvin, softness: k.softness };
  if (kind === 'sun') patch.distanceMm = FAR_MM;
  else if (cur.distanceMm >= 1e6) patch.distanceMm = k.distanceMm;
  patchLight(d, id, patch);
}

/** Adds a fill of `kind` (typical values, from the far side of the main light). Null when 3 fills exist. */
export function addFill(d: Lighting, kind: LightKind = 'lamp'): string | null {
  const r = rigOf(d);
  if (r.fills.length >= MAX_FILLS) return null;
  const k = LIGHT_KINDS[kind] ?? LIGHT_KINDS.lamp;
  const f: FillLight = {
    id: uniqueFillId(r),
    kind: k.id,
    on: true,
    kelvin: k.kelvin,
    intensity: k.fillIntensity,
    softness: k.softness,
    azimuthDeg: wrap360(d.azimuthDeg + 150),
    elevationDeg: k.elevationDeg,
    distanceMm: k.distanceMm,
  };
  r.fills.push(f);
  d.warmth = legacyWarmth(r);
  return f.id;
}

function uniqueFillId(r: SceneRig): string {
  for (;;) {
    const id = newId('f_');
    if (!r.fills.some((f) => f.id === id)) return id;
  }
}

/** Removes a fill (the main light cannot be removed). */
export function removeFill(d: Lighting, id: string): void {
  if (id === 'key') return;
  const r = rigOf(d);
  r.fills = r.fills.filter((f) => f.id !== id);
  d.warmth = legacyWarmth(r);
}

/** Copies a light as a new fill, 30 degrees round (half strength when copying the main light). Null when full. */
export function duplicateLight(d: Lighting, id: string): string | null {
  const src = sceneLights(d).find((s) => s.id === id);
  const r = rigOf(d);
  if (!src || r.fills.length >= MAX_FILLS) return null;
  const f: FillLight = {
    id: uniqueFillId(r),
    kind: src.kind,
    on: true,
    kelvin: src.kelvin,
    intensity: src.main ? 0.5 : src.intensity,
    softness: src.softness,
    azimuthDeg: wrap360(src.azimuthDeg + 30),
    elevationDeg: src.elevationDeg,
    distanceMm: src.distanceMm,
  };
  r.fills.push(f);
  d.warmth = legacyWarmth(r);
  return f.id;
}

/**
 * The chosen fill becomes the main light (casts the key shadow). Position, colour, kind and softness
 * swap; strengths stay with their role. The old main light becomes a fill that casts the second
 * shadow unless another fill already does. Tree lights cannot become the main light.
 */
export function makeMain(d: Lighting, id: string): void {
  const r = rigOf(d);
  const f = r.fills.find((x) => x.id === id);
  if (!f || !kindCanShadow(f.kind)) return;
  const old = { kind: r.key.kind, kelvin: r.key.kelvin, distanceMm: r.key.distanceMm, softness: d.softness, azimuthDeg: d.azimuthDeg, elevationDeg: d.elevationDeg };
  r.key = { kind: f.kind, kelvin: f.kelvin, distanceMm: f.distanceMm };
  d.softness = f.softness;
  d.azimuthDeg = f.azimuthDeg;
  d.elevationDeg = f.elevationDeg;
  Object.assign(f, old, { on: true });
  const otherShadow = r.fills.some((x) => x !== f && x.shadows);
  setShadows(r, f, !otherShadow);
  d.warmth = legacyWarmth(r);
}

// =====================================================================================================
// Sections: per-section "changed" marks, per-section reset and the style-switch rule.
//   lights: azimuth, elevation, intensity, softness, rig.key, rig.fills, rig.unevenness
//   room:   ambient, environmentId, envRotationDeg, reflection, fairyLights, fairyPalette, rig.photographer
//   mood:   autoWhiteBalance, whiteBalanceK, grade, exposureEv, the capture's white-balance choice [RV3]
//   camera: the capture (resolved, without its white-balance choice) + table flag (cameraSectionValue),
//           background.surface
//   paper:  finish.paperTexture, finish.handling, finish.edgeOcclusion, finish.edgeFibres
// (the photographer is part of the room: presets set it (lead decision 8) and presets never touch the
// camera (lead decision 6), so a preset must not make the camera look hand-picked)
// A camera is compared with a STYLE's through isCameraFromStyle (model/captureStyles.ts), never through
// sectionEquals with styleScene(): an untouched old card has the style's LEGACY camera, styleScene the new one.
// =====================================================================================================

/** What the Render tab edits: the lighting, the finish and the table the card lies on. */
export interface SceneState {
  lighting: Lighting;
  finish: Finish;
  surface: SurfaceKind;
}

export const SCENE_SECTIONS: readonly SceneSection[] = ['lights', 'room', 'mood', 'camera', 'paper'];

const fillValue = (f: FillLight) => [f.kind, f.on, f.kelvin, f.intensity, f.softness, f.azimuthDeg, f.elevationDeg, f.distanceMm, !!f.shadows];

function sectionValue(s: SceneState, sec: SceneSection, withPhotographer: boolean): unknown[] {
  const l = s.lighting;
  const r = resolveRig(l);
  switch (sec) {
    case 'lights':
      return [l.azimuthDeg, l.elevationDeg, l.intensity, l.softness, r.key.kind, r.key.kelvin, r.key.distanceMm, r.fills.map(fillValue), r.unevenness];
    case 'room':
      return [l.ambient, r.environmentId, r.envRotationDeg, r.reflection, r.fairyLights, r.fairyPalette, withPhotographer ? r.photographer : null];
    case 'mood':
      return [r.autoWhiteBalance, r.whiteBalanceK, r.grade, r.exposureEv, captureWhiteBalance(s.finish)];
    case 'camera':
      return [cameraSectionValue(s.finish), s.surface];
    case 'paper':
      return [s.finish.paperTexture ?? 1, s.finish.handling ?? 0, s.finish.edgeOcclusion ?? 1, s.finish.edgeFibres ?? 1];
  }
}

function near(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-6;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => near(x, b[i]));
  return a === b;
}

/**
 * Whether two scenes agree on one section (numbers within 1e-6, fill ids ignored). The room's
 * photographer only counts when both have a rig: an old card (no rig) still matches its style's room.
 */
export function sectionEquals(a: SceneState, b: SceneState, sec: SceneSection): boolean {
  const ph = !!a.lighting.rig && !!b.lighting.rig;
  return near(sectionValue(a, sec, ph), sectionValue(b, sec, ph));
}

/**
 * Copies one section of `src` into `d` (a mutable scene / immer draft). Lights, room and mood create the rig.
 * [RV3] The camera copies the capture but keeps the destination's white-balance choice (a Mood setting); the mood
 * copies that choice (withWhiteBalance: a capture-less card stays capture-less under 'mood').
 */
export function copySection(d: SceneState, src: SceneState, sec: SceneSection): void {
  if (sec === 'camera') {
    d.finish = copyCamera(d.finish, src.finish);
    d.surface = src.surface;
    return;
  }
  if (sec === 'paper') {
    d.finish.paperTexture = src.finish.paperTexture ?? 1;
    d.finish.handling = src.finish.handling ?? 0;
    d.finish.edgeOcclusion = src.finish.edgeOcclusion ?? 1;
    d.finish.edgeFibres = src.finish.edgeFibres ?? 1;
    return;
  }
  const s = resolveRig(src.lighting);
  const r = rigOf(d.lighting);
  if (sec === 'lights') {
    d.lighting.azimuthDeg = src.lighting.azimuthDeg;
    d.lighting.elevationDeg = src.lighting.elevationDeg;
    d.lighting.intensity = src.lighting.intensity;
    d.lighting.softness = src.lighting.softness;
    r.key = { ...s.key };
    r.fills = structuredClone(s.fills);
    r.unevenness = s.unevenness;
  } else if (sec === 'room') {
    d.lighting.ambient = src.lighting.ambient;
    r.environmentId = s.environmentId;
    r.envRotationDeg = s.envRotationDeg;
    r.reflection = s.reflection;
    r.fairyLights = s.fairyLights;
    r.fairyPalette = s.fairyPalette;
    r.photographer = s.photographer;
  } else {
    r.autoWhiteBalance = s.autoWhiteBalance;
    r.whiteBalanceK = s.whiteBalanceK;
    r.grade = s.grade;
    r.exposureEv = s.exposureEv;
    d.finish = withWhiteBalance(d.finish, captureWhiteBalance(src.finish));
  }
  d.lighting.warmth = legacyWarmth(r);
}

/**
 * [RV3] Whether the camera section of `cur` is its style's: the capture through isCameraFromStyle (the frozen
 * legacy finish, the new STYLE_CAPTURE, or the legacy derivation), the table (background.surface) as before.
 * Without a style id: the generic compare with `def`. `skill`: the ladder skill the style's camera is made for
 * (default: the defaults seam, model/defaultsSkill.ts).
 */
export function cameraIsStyles(cur: SceneState, def: SceneState, styleId?: string, skill?: number): boolean {
  if (styleId === undefined) return sectionEquals(cur, def, 'camera');
  // (an undefined skill takes isCameraFromStyle's default)
  return isCameraFromStyle(cur.finish, styleId, skill) && cur.surface === def.surface;
}

const LEGACY_KEYS = ['azimuthDeg', 'elevationDeg', 'intensity', 'ambient', 'warmth', 'softness'] as const;

function sameLegacyLamp(a: Lighting, b: Omit<Lighting, 'rig'>): boolean {
  return LEGACY_KEYS.every((k) => Math.abs(a[k] - b[k]) < 1e-6);
}

/**
 * Scene after a style switch from -> to (the lettering rule of project/styleFollow.ts, per section):
 * a section that still equals the OLD style's default follows the new style; a section set by hand
 * (or by picking a preset) is kept. An old card without a rig whose lamp equals the old style's lamp
 * (`legacyFrom`: the style lamps as they were before scenes existed) follows completely; an edited
 * classic lamp is kept exactly, without a rig. Camera and paper follow the same per-section rule; the camera
 * is compared with the old style through isCameraFromStyle when `fromStyleId` is given [RV3] (an untouched old
 * card has the old style's LEGACY camera, which `from` = styleScene() no longer carries), at `fromSkill` (the skill
 * `from` was made for; default: the defaults seam).
 * Returns a new scene; `cur` is not modified.
 */
export function restyleScene(cur: SceneState, from: SceneState, to: SceneState, legacyFrom?: Omit<Lighting, 'rig'>, fromStyleId?: string, fromSkill?: number): SceneState {
  const out: SceneState = { lighting: structuredClone(cur.lighting), finish: { ...cur.finish }, surface: cur.surface };
  if (!cur.lighting.rig) {
    if ((legacyFrom && sameLegacyLamp(cur.lighting, legacyFrom)) || sameLegacyLamp(cur.lighting, from.lighting)) out.lighting = structuredClone(to.lighting);
  } else {
    const follows = { lights: false, room: false, mood: false };
    for (const sec of ['lights', 'room', 'mood'] as const) {
      follows[sec] = sectionEquals(cur, from, sec);
      if (follows[sec]) copySection(out, to, sec);
    }
    // the preset the result is made from: an exact preset match; else the new style's preset when its
    // lights and room came along (the hand-picked mood shows as "changed"); else the old preset when
    // lights and room were both kept; mixed lights / room of two presets: none
    const r = out.lighting.rig;
    if (r) {
      const toId = to.lighting.rig?.presetId ?? null;
      const curId = cur.lighting.rig?.presetId ?? null;
      r.presetId = matchingPreset(out)?.id ?? (follows.lights && follows.room ? toId : !follows.lights && !follows.room ? curId : null);
    }
  }
  if (cameraIsStyles(cur, from, fromStyleId, fromSkill)) copySection(out, to, 'camera');
  if (sectionEquals(cur, from, 'paper')) copySection(out, to, 'paper');
  return out;
}

/**
 * Sections of `cur` that differ from `def` (e.g. the ones a style switch keeps). With `styleId` (`def` is that
 * style's scene) the camera is compared through isCameraFromStyle [RV3].
 */
export function changedSections(cur: SceneState, def: SceneState, styleId?: string): SceneSection[] {
  return SCENE_SECTIONS.filter((sec) => (sec === 'camera' ? !cameraIsStyles(cur, def, styleId) : !sectionEquals(cur, def, sec)));
}

// ---- presets: which one the card uses, and whether it was changed since

const PRESET_SECTIONS = ['lights', 'room', 'mood'] as const;

function equalsLighting(s: SceneState, l: Lighting): boolean {
  const ref: SceneState = { lighting: l, finish: s.finish, surface: s.surface };
  return PRESET_SECTIONS.every((sec) => sectionEquals(s, ref, sec));
}

/** The preset whose lights, room and mood the scene equals exactly (presets leave camera and table alone). */
export function matchingPreset(s: SceneState): ScenePreset | null {
  if (!s.lighting.rig) return null;
  return SCENE_PRESETS.find((p) => equalsLighting(s, p.lighting)) ?? null;
}

/**
 * The preset the card's rig was made from (rig.presetId) and whether its lights / room / mood were
 * changed since. A style's own scene (its preset with the style's main light and grade, `styleDef`)
 * counts as unchanged too. Old cards (no rig) and custom rigs: id null.
 */
export function presetStatus(s: SceneState, styleDef?: SceneState): { id: string | null; changed: boolean } {
  const id = s.lighting.rig?.presetId ?? null;
  if (!id || !isScenePresetId(id)) return { id: null, changed: false };
  if (equalsLighting(s, getPreset(id).lighting)) return { id, changed: false };
  if (styleDef?.lighting.rig?.presetId === id && equalsLighting(s, styleDef.lighting)) return { id, changed: false };
  return { id, changed: true };
}

// =====================================================================================================
// File validation (project/zip.ts)
// =====================================================================================================

/** Room ids of the render-tab design drafts -> contract ids ('blue-hour' was cut). */
const ENV_ALIASES: Record<string, EnvironmentId> = {
  'living-room': 'christmas-evening',
  window: 'daylight-window',
  'snowy-window': 'snowy-daylight',
  kitchen: 'kitchen-morning',
  'scanner-lid': 'scanner',
  'blue-hour': 'plain',
};
const ENV_IDS = new Set<string>(ENVIRONMENTS.map((e) => e.id));
const FAIRY_PALETTES = new Set<string>(['warm', 'multi', 'cool']);

/**
 * Validates an untrusted rig (project files): every number clamped to the contract range, unknown
 * kinds -> lamp, unknown rooms -> Plain grey (with a warning), old draft room names mapped, at most 3
 * fills (extra dropped with a warning), unique fill ids, at most one shadow fill (never tree lights),
 * unknown preset ids -> null. Missing fields: `fb`, except unevenness 0.5, fairy lights 1, warm
 * palette and the photographer on (a stored rig is a "new" card).
 */
export function normalizeRig(raw: unknown, fb: SceneRig, warnings: string[] = []): SceneRig {
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  const o = isObj(raw) ? raw : {};
  const n = (v: unknown, d: number, lo: number, hi: number) => (isNum(v) ? clamp(v, lo, hi) : clamp(d, lo, hi));
  const dist = (v: unknown, d: number) => clampDistance(isNum(v) ? v : d);
  const kind = (v: unknown, d: LightKind): LightKind => (typeof v === 'string' && v in LIGHT_KINDS ? (v as LightKind) : d);
  const key = isObj(o.key) ? o.key : {};

  let env: EnvironmentId = fb.environmentId;
  if (typeof o.environmentId === 'string' && ENV_IDS.has(o.environmentId)) env = o.environmentId as EnvironmentId;
  else if (typeof o.environmentId === 'string' && o.environmentId in ENV_ALIASES) env = ENV_ALIASES[o.environmentId];
  else if (o.environmentId !== undefined) {
    warnings.push(`Unknown room "${String(o.environmentId)}" replaced by Plain grey.`);
    env = 'plain';
  }

  const fills: FillLight[] = [];
  const seen = new Set<string>();
  let shadowTaken = false;
  const rawFills = Array.isArray(o.fills) ? o.fills.filter(isObj) : [];
  if (rawFills.length > MAX_FILLS) warnings.push(`Only ${MAX_FILLS} extra lights are supported; the rest were dropped.`);
  for (const f of rawFills.slice(0, MAX_FILLS)) {
    let id = typeof f.id === 'string' && f.id ? f.id : '';
    if (!id || seen.has(id)) {
      do id = newId('f_');
      while (seen.has(id));
    }
    seen.add(id);
    const k = kind(f.kind, 'lamp');
    const def = LIGHT_KINDS[k];
    const fill: FillLight = {
      id,
      kind: k,
      on: f.on !== false,
      kelvin: n(f.kelvin, def.kelvin, K_MIN, K_MAX),
      intensity: n(f.intensity, def.fillIntensity, 0, 1),
      softness: n(f.softness, def.softness, 0, 1),
      azimuthDeg: wrap360(isNum(f.azimuthDeg) ? f.azimuthDeg : 0),
      elevationDeg: n(f.elevationDeg, def.elevationDeg, 5, 90),
      distanceMm: dist(f.distanceMm, def.distanceMm),
    };
    if (f.shadows === true && def.canShadow && !shadowTaken) {
      fill.shadows = true;
      shadowTaken = true;
    }
    fills.push(fill);
  }

  const keyKind = kind(key.kind, fb.key.kind);
  const rig: SceneRig = {
    presetId: typeof o.presetId === 'string' && isScenePresetId(o.presetId) ? o.presetId : null,
    key: {
      kind: kindCanShadow(keyKind) ? keyKind : 'lamp',
      kelvin: n(key.kelvin, fb.key.kelvin, K_MIN, K_MAX),
      distanceMm: dist(key.distanceMm, fb.key.distanceMm),
    },
    fills,
    unevenness: n(o.unevenness, 0.5, 0, 1),
    environmentId: env,
    envRotationDeg: o.envRotationDeg === null ? null : isNum(o.envRotationDeg) ? wrap360(o.envRotationDeg) : fb.envRotationDeg,
    reflection: n(o.reflection, fb.reflection, 0, 1.5),
    fairyLights: n(o.fairyLights, 1, 0, 1.5),
    fairyPalette: typeof o.fairyPalette === 'string' && FAIRY_PALETTES.has(o.fairyPalette) ? (o.fairyPalette as FairyPalette) : 'warm',
    photographer: typeof o.photographer === 'boolean' ? o.photographer : true,
    autoWhiteBalance: typeof o.autoWhiteBalance === 'boolean' ? o.autoWhiteBalance : fb.autoWhiteBalance,
    whiteBalanceK: n(o.whiteBalanceK, fb.whiteBalanceK, WB_K_MIN, K_MAX),
    grade: n(o.grade, fb.grade, GRADE_MIN, GRADE_MAX),
    exposureEv: n(o.exposureEv, fb.exposureEv, -1, 1),
  };
  if (isNum(o.seed)) rig.seed = Math.max(0, Math.floor(o.seed)) >>> 0;
  return rig;
}
