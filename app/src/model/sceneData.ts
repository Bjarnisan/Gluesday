/**
 * Render environment data ("Render" tab): light kinds, colour-temperature stops, grade chips,
 * rooms (environments), scene presets and the per-style scenes. CONTRACT v1 section 2.
 *
 * PURE DATA: type-only imports, no DOM, React or immer. Read by model/scene.ts, model/styles.ts,
 * the UI and the RENDERER (render code reads LIGHT_KINDS and ENVIRONMENTS).
 * Logic on top of this data (presetLighting, rigFromLegacy, ...) lives in model/scene.ts.
 */
import type {
  EnvironmentId,
  FairyPalette,
  FillLight,
  Finish,
  LightKind,
  Lighting,
  ScenePresetId,
  SurfaceKind,
} from './types';

export const K_MIN = 1800,
  K_MAX = 10000,
  WB_K_MIN = 2000;
export const MIN_DIST_MM = 300,
  MAX_DIST_MM = 8000,
  FAR_MM = 1e9;
export const MAX_FILLS = 3;
export const GRADE_MIN = -0.5,
  GRADE_MAX = 1;
/** Rooms are authored for a main light at this azimuth (envRotationDeg null = yaw follows the key: az - 120). */
export const AUTHOR_KEY_AZ = 120;

export interface LightKindDef {
  id: LightKind;
  name: string;
  icon: string;
  // UI defaults
  kelvin: number;
  softness: number;
  distanceMm: number;
  elevationDeg: number;
  fillIntensity: number;
  /** +- seeded colour-temperature jitter, K (render). */
  jitterK: number;
  /** +- seeded intensity jitter, fraction (render). */
  jitterI: number;
  /** May take a shadow slot. */
  canShadow: boolean;
  /** Mirror shape in the env-off path (rect aspect: window 0.8, fire 2.0). */
  highlight: 'disc' | 'rect' | 'dot';
  /** Spill-glow falloff of the highlight. */
  glowK: number;
}

/** In this key order: the renderer uses the index of a kind in this order (RigGpu.emit alpha). */
export const LIGHT_KINDS: Record<LightKind, LightKindDef> = {
  lamp:    { id: 'lamp',    name: 'Lamp',        icon: 'light',        kelvin: 2700, softness: 0.55, distanceMm: 2500,   elevationDeg: 45, fillIntensity: 0.35, jitterK: 120, jitterI: 0,    canShadow: true,  highlight: 'disc', glowK: 7 },
  softbox: { id: 'softbox', name: 'Softbox',     icon: 'light',        kelvin: 5200, softness: 0.85, distanceMm: 1500,   elevationDeg: 45, fillIntensity: 0.35, jitterK: 80,  jitterI: 0,    canShadow: true,  highlight: 'disc', glowK: 5 },
  window:  { id: 'window',  name: 'Window',      icon: 'window',       kelvin: 6500, softness: 0.9,  distanceMm: 3000,   elevationDeg: 30, fillIntensity: 0.4,  jitterK: 100, jitterI: 0,    canShadow: true,  highlight: 'rect', glowK: 5 },
  sun:     { id: 'sun',     name: 'Sun',         icon: 'sun',          kelvin: 5600, softness: 0.1,  distanceMm: FAR_MM, elevationDeg: 35, fillIntensity: 0.8,  jitterK: 60,  jitterI: 0,    canShadow: true,  highlight: 'disc', glowK: 12 },
  candle:  { id: 'candle',  name: 'Candle',      icon: 'candle',       kelvin: 1850, softness: 0.35, distanceMm: 1000,   elevationDeg: 25, fillIntensity: 0.15, jitterK: 100, jitterI: 0.04, canShadow: true,  highlight: 'disc', glowK: 10 },
  fairy:   { id: 'fairy',   name: 'Tree lights', icon: 'fairy-lights', kelvin: 2300, softness: 0.95, distanceMm: 1300,   elevationDeg: 25, fillIntensity: 0.25, jitterK: 180, jitterI: 0.04, canShadow: false, highlight: 'dot',  glowK: 14 },
  fire:    { id: 'fire',    name: 'Fireplace',   icon: 'flame',        kelvin: 1900, softness: 0.6,  distanceMm: 2200,   elevationDeg: 20, fillIntensity: 0.5,  jitterK: 150, jitterI: 0.04, canShadow: true,  highlight: 'rect', glowK: 6 },
};
/**
 * Physical half-size (mm) of a light at softness 0 and 1, in equal ratios between (scene.ts lightSourceTan). It sets the shadow
 * penumbra and the highlight together (RND-061). Lamp: a bare bulb to a big shade; window: a small pane to a wide window; candle:
 * the flame; fairy: one bulb. Estimates of ordinary objects, not measurements.
 */
export const LIGHT_SOURCE_MM: Readonly<Record<Exclude<LightKind, 'sun'>, readonly [number, number]>> = {
  lamp: [40, 400],
  softbox: [100, 400],
  window: [120, 450],
  candle: [4, 14],
  fairy: [3, 3],
  fire: [100, 400],
};
/** The sun has an angle, not a size: the clear disc (0.27 degrees half-angle) to thin cloud. */
export const SUN_TAN: readonly [number, number] = [0.0047, 0.12];
/** No shadow is sharper than a source of 2.3 degrees unless the source really is tiny (RND-061; Rademacher et al. 2001). */
export const MIN_SOURCE_TAN = 0.02;
/** The window's cap (owner, 22 Dec: "Raise it to 25 %", was 15). Above 0.2 the daylight window also moves to 500 mm, or the light would not use it. */
export const WINDOW_CAP: number = 0.25;
/** Largest card-wide luminance range at unevenness 1, by the kind of the main light (owner, U071: candle 50, lamp and fire 25; window 25 since 22 Dec). */
export const FALLOFF_CAP: Readonly<Record<LightKind, number>> = { lamp: 0.25, fire: 0.25, fairy: 0.25, candle: 0.5, window: WINDOW_CAP, softbox: 0.15, sun: 0.15 };
/** LIGHT_KINDS keys in order (index = kind index for the renderer). */
export const LIGHT_KIND_ORDER = Object.keys(LIGHT_KINDS) as LightKind[];

export const KELVIN_STOPS = [
  { label: 'Candle', kelvin: 1900 },
  { label: 'Tungsten', kelvin: 2700 },
  { label: 'Warm white', kelvin: 3000 },
  { label: 'Daylight', kelvin: 5500 },
  { label: 'Overcast', kelvin: 6500 },
  { label: 'Shade', kelvin: 8000 },
] as const;

export const GRADE_CHIPS = [
  { label: 'Frosty', grade: -0.35 },
  { label: 'Neutral', grade: 0 },
  { label: 'Cosy', grade: 0.25 },
  { label: 'Christmas warm', grade: 0.5 },
] as const;

export interface EnvironmentMeta {
  id: EnvironmentId;
  name: string;
  description: string;
  /** Show the Fairy-lights controls. */
  hasFairy: boolean;
  /** Render fallback dome colour until the env bake exists (null = classic formula). */
  ambientK: number | null;
  /** CSS colours for EnvThumb (top, middle, highlight). */
  swatch: [string, string, string];
}

export const ENVIRONMENTS: EnvironmentMeta[] = [
  { id: 'warm-evening',      name: 'Warm evening',    description: 'Evening, warm lamps, dusk window',                                    hasFairy: false, ambientK: 2700, swatch: ['#3a2418', '#c27a3a', '#ffd9a0'] },
  { id: 'christmas-evening', name: 'Living room',     description: 'Evening, warm lamps, a Christmas tree with fairy lights, dusk window', hasFairy: true,  ambientK: 2700, swatch: ['#3a2418', '#c27a3a', '#ffd9a0'] },
  { id: 'fireside',          name: 'Fireside',        description: 'Dim warm room, fire glow low on one side, mantel garland',             hasFairy: true,  ambientK: 2050, swatch: ['#1c120c', '#7a3412', '#ff9a3c'] },
  { id: 'candles',           name: 'Candles',         description: 'Night, a few candles, warm garland, black window',                      hasFairy: true,  ambientK: 1900, swatch: ['#0e0a08', '#3a2010', '#ffb347'] },
  { id: 'daylight-window',   name: 'Daylight window', description: 'White room, big window, wood furniture',                               hasFairy: false, ambientK: 6000, swatch: ['#d9dee4', '#f7f3ea', '#9a7b5a'] },
  { id: 'snowy-daylight',    name: 'Snowy day',       description: 'Bright cool snow light, pale room',                                    hasFairy: false, ambientK: 7000, swatch: ['#cfd9e6', '#f4f8ff', '#8fa3bf'] },
  { id: 'kitchen-morning',   name: 'Kitchen',         description: 'Morning sun through a window, tiles and wood',                         hasFairy: false, ambientK: 5800, swatch: ['#e8e2d6', '#fff6e0', '#b08a5a'] },
  { id: 'studio',            name: 'Studio',          description: 'Grey backdrop, softboxes, an overhead strip light',                    hasFairy: false, ambientK: 5600, swatch: ['#3a3d42', '#8a8f96', '#f4f6f8'] },
  { id: 'scanner',           name: 'Scanner lid',     description: 'Dark lid and a lamp bar: foil scans dark',                             hasFairy: false, ambientK: 6000, swatch: ['#141414', '#2a2a2a', '#e8f0ff'] },
  { id: 'plain',             name: 'Plain grey',      description: 'Even neutral grey: the classic look, no reflections of a room',        hasFairy: false, ambientK: null, swatch: ['#9a9a9a', '#bdbdbd', '#e0e0e0'] },
];

/** Environment meta by id ('plain' for unknown ids). */
export function environmentMeta(id: string): EnvironmentMeta {
  return ENVIRONMENTS.find((e) => e.id === id) ?? ENVIRONMENTS[ENVIRONMENTS.length - 1];
}

export interface ScenePresetData {
  id: ScenePresetId;
  name: string;
  description: string;
  main: { kind: LightKind; kelvin: number; azimuthDeg: number; elevationDeg: number; distanceMm: number; intensity: number; softness: number };
  fills: FillLight[];
  ambient: number;
  environmentId: EnvironmentId;
  reflection: number;
  unevenness: number;
  grade: number;
  photographer: boolean;
  fairyPalette: FairyPalette;
  /** showSurface is the user's framing: untouched. */
  camera: Pick<Finish, 'mode' | 'vignette' | 'grain'>;
  /** Table; absent = keep. */
  surface?: SurfaceKind;
}

const F = (id: string, kind: LightKind, kelvin: number, az: number, el: number, d: number, i: number, s: number, shadows = false): FillLight => ({
  id,
  kind,
  on: true,
  kelvin,
  intensity: i,
  softness: s,
  azimuthDeg: az,
  elevationDeg: el,
  distanceMm: d,
  ...(shadows ? { shadows } : {}),
});

/**
 * Every preset uses autoWhiteBalance true, whiteBalanceK 6500, exposureEv 0, envRotationDeg null,
 * fairyLights 1, seed 0 (PRESET_RIG_CONSTANTS).
 * Light falls off with the inverse square of the distance; the range over the card is capped by FALLOFF_CAP x unevenness.
 * Lead decisions: the photographer is on in photo presets except Studio; fairy lights are multicolour
 * only in "Christmas evening". Presets change lights, room and mood; `camera`/`surface` are kept
 * as data for the Camera section but applying a preset does not change camera or table.
 */
export const SCENE_PRESET_DATA: ScenePresetData[] = [
  // "Christmas evening" without anything of Christmas: the same lamp, window and mood, a plain lamp where the tree lights were
  { id: 'warm-evening', name: 'Warm evening', description: 'Table lamp and dusk window on a quiet evening.',
    main: { kind: 'lamp', kelvin: 2800, azimuthDeg: 135, elevationDeg: 42, distanceMm: 1400, intensity: 1.0, softness: 0.5 },
    fills: [F('f_side', 'lamp', 2300, 20, 25, 1300, 0.25, 0.95), F('f_win', 'window', 4000, 250, 30, 3000, 0.12, 1.0, true)],
    ambient: 0.32, environmentId: 'warm-evening', reflection: 1, unevenness: 0.8, grade: 0.5, photographer: true, fairyPalette: 'warm',
    camera: { mode: 'photo', vignette: 0.3, grain: 0.14 }, surface: 'wood' },
  { id: 'christmas-evening', name: 'Christmas evening', description: 'Table lamp and tree lights on a winter evening.',
    main: { kind: 'lamp', kelvin: 2800, azimuthDeg: 135, elevationDeg: 42, distanceMm: 1400, intensity: 1.0, softness: 0.5 },
    fills: [F('f_tree', 'fairy', 2300, 20, 25, 1300, 0.25, 0.95), F('f_win', 'window', 4000, 250, 30, 3000, 0.12, 1.0, true)],
    ambient: 0.32, environmentId: 'christmas-evening', reflection: 1, unevenness: 0.8, grade: 0.5, photographer: true, fairyPalette: 'multi',
    camera: { mode: 'photo', vignette: 0.3, grain: 0.14 }, surface: 'wood' },
  { id: 'cosy-fireside', name: 'Cosy fireside', description: 'Fire glow low from the side, a candle nearby.',
    main: { kind: 'fire', kelvin: 1900, azimuthDeg: 160, elevationDeg: 24, distanceMm: 1700, intensity: 1.05, softness: 0.6 },
    fills: [F('f_candle', 'candle', 1850, 30, 35, 1100, 0.2, 0.35)],
    ambient: 0.26, environmentId: 'fireside', reflection: 1, unevenness: 0.9, grade: 0.6, photographer: true, fairyPalette: 'warm',
    camera: { mode: 'photo', vignette: 0.45, grain: 0.2 }, surface: 'wood' },
  { id: 'candlelight', name: 'Candlelight', description: 'Two candles at night: two soft shadows.',
    main: { kind: 'candle', kelvin: 1900, azimuthDeg: 150, elevationDeg: 28, distanceMm: 700, intensity: 1.0, softness: 0.35 },
    fills: [F('f_candle2', 'candle', 1850, 60, 30, 800, 0.45, 0.35, true)],
    ambient: 0.2, environmentId: 'candles', reflection: 1, unevenness: 1, grade: 0.7, photographer: true, fairyPalette: 'warm',
    camera: { mode: 'photo', vignette: 0.4, grain: 0.18 }, surface: 'wood' },
  { id: 'daylight-window', name: 'Daylight window', description: 'Soft daylight from a big window, white walls.',
    // 1.2 m: a card near the window, so the light falls off visibly over it; the bounce is the warm room (REALISM_GAPS.md G1, brief 2)
    main: { kind: 'window', kelvin: 6000, azimuthDeg: 165, elevationDeg: 35, distanceMm: WINDOW_CAP > 0.2 ? 500 : 1200, intensity: 1.0, softness: 0.85 },
    fills: [F('f_bounce', 'window', 4000, 340, 30, 900, 0.3, 1.0)],
    ambient: 0.45, environmentId: 'daylight-window', reflection: 1, unevenness: 0.7, grade: 0.1, photographer: true, fairyPalette: 'warm',
    camera: { mode: 'photo', vignette: 0.15, grain: 0.08 }, surface: 'linen' },
  { id: 'snowy-day', name: 'Snowy day', description: 'Cold snow light, a warm lamp opposite.',
    main: { kind: 'window', kelvin: 7500, azimuthDeg: 120, elevationDeg: 30, distanceMm: 2000, intensity: 1.0, softness: 0.9 },
    fills: [F('f_lamp', 'lamp', 2700, 330, 45, 2000, 0.2, 0.6)],
    ambient: 0.5, environmentId: 'snowy-daylight', reflection: 1, unevenness: 0.7, grade: -0.15, photographer: true, fairyPalette: 'warm',
    camera: { mode: 'photo', vignette: 0.12, grain: 0.08 }, surface: 'linen' },
  { id: 'kitchen-table', name: 'Kitchen table', description: 'Ceiling lamp and a morning window.',
    main: { kind: 'lamp', kelvin: 3300, azimuthDeg: 100, elevationDeg: 68, distanceMm: 1400, intensity: 0.9, softness: 0.6 },
    fills: [F('f_win', 'window', 5000, 200, 30, 3000, 0.35, 0.9, true)],
    ambient: 0.42, environmentId: 'kitchen-morning', reflection: 1, unevenness: 0.6, grade: 0.15, photographer: true, fairyPalette: 'warm',
    camera: { mode: 'photo', vignette: 0.2, grain: 0.12 }, surface: 'wood' },
  { id: 'studio', name: 'Studio', description: 'Two softboxes on a grey backdrop.',
    main: { kind: 'softbox', kelvin: 5000, azimuthDeg: 125, elevationDeg: 50, distanceMm: 1800, intensity: 1.0, softness: 0.8 },
    fills: [F('f_fill', 'softbox', 5000, 315, 40, 2600, 0.35, 0.9)],
    ambient: 0.4, environmentId: 'studio', reflection: 0.9, unevenness: 0.6, grade: 0, photographer: false, fairyPalette: 'warm',
    camera: { mode: 'photo', vignette: 0.08, grain: 0.05 }, surface: 'none' },
  { id: 'scanner', name: 'Scanner lamp', description: 'Even lamp bar and dark lid: foil goes dark.',
    main: { kind: 'lamp', kelvin: 6600, azimuthDeg: 90, elevationDeg: 58, distanceMm: FAR_MM, intensity: 1.0, softness: 0.4 },
    fills: [],
    ambient: 0.62, environmentId: 'scanner', reflection: 1, unevenness: 0, grade: 0, photographer: false, fairyPalette: 'warm',
    camera: { mode: 'scan', vignette: 0.05, grain: 0.1 } },
];

/** Rig fields every preset shares (see SCENE_PRESET_DATA). */
export const PRESET_RIG_CONSTANTS = {
  autoWhiteBalance: true,
  whiteBalanceK: 6500,
  exposureEv: 0,
  envRotationDeg: null,
  fairyLights: 1,
  seed: 0,
} as const;

/**
 * Per-style scene: preset + today's main light (so shadows look as before) + grade (+ optional unevenness).
 * Lead decision: the warm styles (diorama, victorian, rustic) start at grade 0.5 (the "Christmas warm"
 * chip); every other style starts Neutral (grade 0). The program is for all occasions, so no style starts
 * with anything of Christmas in the room.
 */
export const STYLE_SCENES: Record<string, { preset: ScenePresetId; az: number; el: number; int: number; soft: number; amb: number; grade: number; unevenness?: number }> = {
  // Cut & Glue (the default style): natural, even daylight
  cutglue:      { preset: 'daylight-window',   az: 120, el: 55, int: 1,    soft: 0.8,  amb: 0.5,  grade: 0, unevenness: 1 },
  diorama:     { preset: 'warm-evening',      az: 125, el: 45, int: 1,    soft: 0.5,  amb: 0.35, grade: 0.5 },
  cartoon:      { preset: 'studio',            az: 115, el: 68, int: 0.95, soft: 0.75, amb: 0.55, grade: 0, unevenness: 0.2 },
  kindergarten: { preset: 'kitchen-table',     az: 110, el: 55, int: 1,    soft: 0.6,  amb: 0.45, grade: 0 },
  zine:         { preset: 'studio',            az: 100, el: 70, int: 1,    soft: 0.8,  amb: 0.5,  grade: 0 }, // scan finish: scanner rig while in scan
  scrapbook:    { preset: 'daylight-window',   az: 130, el: 50, int: 1,    soft: 0.6,  amb: 0.4,  grade: 0 },
  victorian:    { preset: 'warm-evening',      az: 120, el: 50, int: 1,    soft: 0.5,  amb: 0.4,  grade: 0.5 },
  // unevenness 0.55 (the fireside preset has 0.8): with the film vignette the corners do not go dark
  rustic:       { preset: 'cosy-fireside',     az: 140, el: 38, int: 1.05, soft: 0.45, amb: 0.33, grade: 0.5, unevenness: 0.55 },
  matisse:      { preset: 'daylight-window',   az: 110, el: 60, int: 1,    soft: 0.8,  amb: 0.5,  grade: 0 },
  silhouette:   { preset: 'studio',            az: 120, el: 65, int: 1,    soft: 0.75, amb: 0.5,  grade: 0 }, // scan finish
  tissue:       { preset: 'daylight-window',   az: 115, el: 60, int: 1,    soft: 0.8,  amb: 0.55, grade: 0 }, // scan finish
};

/**
 * Style finish additions: [paperTexture, handling, edgeOcclusion (the Edge shadow, docs/EDGE_OCCLUSION.md section 5),
 * edgeFibres (the loose fibres at every edge, docs/EDGE_FIBRES.md section 7)].
 */
export const STYLE_FINISH_EXTRA: Record<string, [number, number, number, number]> = {
  cutglue: [0.8, 0.25, 1.0, 1.0], // calm paper texture, few handling marks; Edge shadow 1.0 (owner: darker, quicker fade; was 0.7, EDGE_OCCLUSION.md 12)
  diorama: [0.9, 0.35, 1.75, 0.8], // the Edge shadow of every style below is the old value times about 1.4 (owner: darker)
  cartoon: [0.6, 0.2, 0.85, 0.3],
  kindergarten: [1.35, 0.8, 1.55, 1.4],
  zine: [1.1, 0.55, 1.25, 1.0],
  scrapbook: [1.0, 0.5, 1.4, 1.1],
  victorian: [0.8, 0.45, 1.25, 0.9],
  rustic: [1.0, 0.4, 1.4, 1.2], // (was 1.25 / 0.6: about twice the texture of a real tea-stained parchment scan, critic F4)
  matisse: [0.75, 0.3, 1.1, 0.8], // (was 1.1: the white ground read grey and mottled)
  silhouette: [0.8, 0.25, 1.1, 0.6],
  tissue: [0.75, 0.3, 1.1, 0.8], // (was 1.1, as matisse)
};

/** EXACT lighting each style had before scenes existed (copied from styles.ts); used to recognise untouched legacy cards. */
export const LEGACY_STYLE_LIGHTING: Record<string, Omit<Lighting, 'rig'>> = {
  // new with the render defaults (no old card uses it): its own main light, for type completeness
  cutglue:      { azimuthDeg: 120, elevationDeg: 55, intensity: 1,    ambient: 0.5,  warmth: 0,    softness: 0.8 },
  diorama:     { azimuthDeg: 125, elevationDeg: 45, intensity: 1,    ambient: 0.35, warmth: 0.15, softness: 0.5 },
  cartoon:      { azimuthDeg: 115, elevationDeg: 68, intensity: 0.95, ambient: 0.55, warmth: 0,    softness: 0.75 },
  kindergarten: { azimuthDeg: 110, elevationDeg: 55, intensity: 1,    ambient: 0.45, warmth: 0.1,  softness: 0.6 },
  zine:         { azimuthDeg: 100, elevationDeg: 70, intensity: 1,    ambient: 0.5,  warmth: 0,    softness: 0.8 },
  scrapbook:    { azimuthDeg: 130, elevationDeg: 50, intensity: 1,    ambient: 0.4,  warmth: 0.35, softness: 0.6 },
  victorian:    { azimuthDeg: 120, elevationDeg: 50, intensity: 1,    ambient: 0.4,  warmth: 0.25, softness: 0.5 },
  rustic:       { azimuthDeg: 140, elevationDeg: 38, intensity: 1.05, ambient: 0.33, warmth: 0.5,  softness: 0.45 },
  matisse:      { azimuthDeg: 110, elevationDeg: 60, intensity: 1,    ambient: 0.5,  warmth: 0.05, softness: 0.8 },
  silhouette:   { azimuthDeg: 120, elevationDeg: 65, intensity: 1,    ambient: 0.5,  warmth: 0.1,  softness: 0.75 },
  tissue:       { azimuthDeg: 115, elevationDeg: 60, intensity: 1,    ambient: 0.55, warmth: 0.05, softness: 0.8 },
};
