/**
 * Capture settings (CAPTURE CONTRACT PART 2 and PART 4): defaults, presets, policy numbers, normalisation,
 * migration, the legacy mirror, white balance (ONE control) and the lighting requests of a capture.
 * Pure: no DOM, no GL. Geometry is in model/captureLayout.ts, the style captures in model/captureStyles.ts.
 *
 * The A0 bridge (end of PART 2: legacyMode, finishPassFields, captureFinish, copyCamera, legacyCameraEdit) is what
 * the renderer, light rig and Render tab read / write while FINISH_FS is still the finish pass; it is retired with
 * FINISH_FS (step A2) and the Camera section (panels).
 * OWNER: lead.
 */
import type {
  AntiqueCapture,
  AntiqueProcess,
  CameraBody,
  CameraCapture,
  CaptureMode,
  CaptureProjectView,
  CaptureSettings,
  CaptureStamp,
  CrtCapture,
  FilmCapture,
  FilmStock,
  Finish,
  InstantFormat,
  LegacyFinish,
  RenderCapture,
  RenderLight,
  RenderVariant,
  RetroCapture,
  RetroPalette,
  RetroVariant,
  RGB3,
  RigWhite,
  ScannerCapture,
  VideoSystem,
} from './types';
import { CAPTURE_MODES } from './types';
import { captureBackdrop, captureLayout, captureRaster, framingOf, setFraming } from './captureLayout';

// ============================================================================ PART 2: model/capture.ts

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const clamp01 = (v: number): number => clamp(v, 0, 1);
const luma = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const normLum = (c: readonly number[]): RGB3 => {
  const l = luma(c) || 1;
  return [c[0] / l, c[1] / l, c[2] / l];
};

/** The camcorder's REC marker (a red dot and "REC", top left; it takes the PLAY marker's place). Belongs in types.ts. */
declare module './types' {
  interface VhsCapture {
    recOsd: boolean;
  }
}

/** [L6] Nostalgic defaults, editable, can be turned off. */
export const VHS_STAMP_DEFAULT: CaptureStamp = { show: true, date: '1994-12-24', time: '' };
export const FILM_STAMP_DEFAULT: CaptureStamp = { show: false, date: '1998-12-24', time: '' };

/**
 * The generic blocks: what a mode falls back to when it is picked in the Camera section, and the normalizeCapture
 * fallback for files. These are the Weekend crafter (ladder 0.5) values; model/defaultsSkill.ts captureDefaults(s)
 * nudges a few of them with skill (captureDefaults(0.5) deep-equals this). Blur policy (render defaults design A):
 * no default adds more than a very subtle blur, so depthOfField is 0 and focus is on the card, the scanner's depth
 * blur is a hint (scannerBlur: cap 0.029 mm), glow / lens / phone processing / grain sit at the calm end. Looks whose
 * softness is the point (VHS, CRT, 90s computer art) keep their character at the crisp end of their range.
 */
export const DEFAULT_CAPTURE: CaptureSettings = {
  mode: 'camera',
  seed: 0,
  whiteBalance: 'mood',
  clean: { vignette: 0, grain: 0 },
  camera: {
    body: 'dslr', noise: 0.2, vignette: 0.2, depthOfField: 0, focus: 'card', glow: 0.15, lens: 0.1,
    megapixels: 2, jpeg: 0.45, flash: true,
  },
  phone: { processing: 0.25, lowLight: 0.1, flash: false, vignette: 0.1, handheld: 0 },
  film: {
    stock: 'colour', grain: 0.45, format: '35mm', push: 0, halation: 0.15, fade: 0.1, vignette: 0.3, lightLeak: 0,
    crossProcess: 0, flash: false, stamp: { ...FILM_STAMP_DEFAULT }, instant: 'auto',
  },
  vhs: {
    wear: 0.15, colourBleed: 0.3, sharpening: 0.4, tracking: 0.22, tape: 'SP', system: 'ntsc',
    stamp: { ...VHS_STAMP_DEFAULT }, playOsd: false, recOsd: false, stampCorner: 'bottom-right', stampScale: 1, stampFit: true, animate: false, framing: 'card',
  },
  crt: {
    screen: 'tv', signal: 'rgb', scanlines: 0.55, mask: 0.45, curvature: 0.35, glow: 0.25, reflections: 0.25,
    refreshBand: false, framing: 'card', content: 'card',
  },
  scanner: {
    kind: 'colour', depthBlur: 0.02, dust: 0.1, lid: 'closed', showBed: false, sharpening: 0.2, noise: 0.15,
    copier: 'bw', toner: 0.5, grit: 0.35, generations: 1,
  },
  render: {
    variant: 'studio', light: 'mine', backdrop: 'cove', backdropColour: '#d8dde3', cleanliness: 0.4,
    depthOfField: 0, focus: 'card', shininess: 0.5, colourDepth: 'thousands',
  },
  retro: {
    variant: 'colours256', resolution: 'medium', pixelShape: 'tall', palette: 'adaptive', dither: 'diffusion',
    ditherAmount: 0.5, outlines: false, framing: 'card', surround: 'black', light: 'flat',
  },
  antique: { process: 'sepia', toning: 0.7, age: 0.4, marks: 0.3, border: false, vignette: 0.4, sensitivity: 1 },
};

/**
 * Picking a stock chip applies its preset (one undo step); sliders stay editable. Stamp only changes where listed.
 * ABSOLUTE: a chip gives the same values at every skill. Grain sits at the calm end; the tungsten halo and the
 * disposable's dark corners were lowered (veiling glare and dark corners, the tone gate of the render defaults).
 */
export const FILM_STOCK_PRESETS: Record<FilmStock, Partial<FilmCapture>> = {
  colour: { grain: 0.45, push: 0, halation: 0.15, vignette: 0.3, lightLeak: 0, crossProcess: 0, flash: false, format: '35mm' },
  tungsten: { grain: 0.45, push: 0, halation: 0.35, vignette: 0.35, lightLeak: 0, crossProcess: 0, flash: false, format: '35mm' },
  bw: { grain: 0.5, push: 0, halation: 0.05, vignette: 0.3, lightLeak: 0, crossProcess: 0, flash: false, format: '35mm' },
  highspeed: { grain: 0.7, push: 1, halation: 0.25, vignette: 0.35, lightLeak: 0, crossProcess: 0, flash: false, format: '35mm' },
  disposable: {
    grain: 0.55, push: 0, halation: 0.2, vignette: 0.45, lightLeak: 0.1, crossProcess: 0, flash: true, format: '35mm',
    stamp: { show: true, date: '1998-12-24', time: '' },
  },
  instant: { grain: 0.3, push: 0, halation: 0.05, vignette: 0.35, lightLeak: 0, crossProcess: 0, flash: true, format: '120' },
  toy: { grain: 0.7, push: 0, halation: 0.2, vignette: 0.8, lightLeak: 0.45, crossProcess: 0.7, flash: false, format: '120' },
};

/**
 * Camera body chips (ABSOLUTE, like the film stocks). The modern camera is sharp all over (depthOfField 0); the
 * 2000s pocket camera is a lo-fi look the user picks on purpose, at the crisp end of its range.
 */
export const CAMERA_BODY_PRESETS: Record<CameraBody, Partial<CameraCapture>> = {
  dslr: { noise: 0.2, vignette: 0.2, depthOfField: 0, glow: 0.15, lens: 0.1 },
  compact: { noise: 0.35, vignette: 0.25, depthOfField: 0, glow: 0.2, lens: 0.3, megapixels: 2, jpeg: 0.35, flash: true },
};

export const RENDER_VARIANT_PRESETS: Record<RenderVariant, Partial<RenderCapture>> = {
  studio: { light: 'mine', backdrop: 'cove', cleanliness: 0.4, depthOfField: 0 },
  clay: { light: 'softbox', backdrop: 'cove', cleanliness: 1, depthOfField: 0 },
  early3d: { light: 'mine', backdrop: 'checker', cleanliness: 1, depthOfField: 0, shininess: 0.5, colourDepth: 'thousands' },
};

/** Palettes offered per variant; the first is the variant's default. */
export const RETRO_PALETTES: Record<RetroVariant, readonly RetroPalette[]> = {
  colours256: ['adaptive', 'system256', 'web216'],
  colours16: ['desktop16', 'classic16'],
  paint: ['paintbox28', 'desktop16'],
  onebit: ['mono', 'paper'],
  pixel: ['console', 'shades4'],
};

export const RETRO_VARIANT_PRESETS: Record<RetroVariant, Partial<RetroCapture>> = {
  colours256: { resolution: 'medium', pixelShape: 'tall', palette: 'adaptive', dither: 'diffusion', ditherAmount: 0.5, outlines: false },
  colours16: { resolution: 'medium', pixelShape: 'square', palette: 'desktop16', dither: 'ordered', ditherAmount: 1, outlines: false },
  paint: { resolution: 'medium', pixelShape: 'square', palette: 'paintbox28', dither: 'none', ditherAmount: 0, outlines: true },
  onebit: { resolution: 'medium', pixelShape: 'square', palette: 'mono', dither: 'ordered', ditherAmount: 1, outlines: false },
  pixel: { resolution: 'medium', pixelShape: 'square', palette: 'console', dither: 'none', ditherAmount: 0, outlines: true },
};

/** Native long-edge pixels per variant and resolution (low, medium, high). */
export const RETRO_LONG_PX: Record<RetroVariant, readonly [number, number, number]> = {
  colours256: [320, 640, 800],
  colours16: [320, 640, 800],
  paint: [320, 640, 800],
  onebit: [384, 512, 720],
  pixel: [160, 256, 320],
};

export const ANTIQUE_PRESETS: Record<AntiqueProcess, Partial<AntiqueCapture>> = {
  sepia: { toning: 0.7, age: 0.4, marks: 0.3, vignette: 0.4 },
  cyanotype: { toning: 0, age: 0.2, marks: 0.2, vignette: 0.15 },
  tintype: { toning: 0.5, age: 0.3, marks: 0.4, vignette: 0.6, sensitivity: 1 },
};

/** [R12] Film grain amplitude relative to the stock's nominal granularity: 0 -> 0, 0.5 -> 1, 1 -> 3. */
export function grainScale(g: number): number {
  const x = clamp01(g);
  return x <= 0.5 ? 2 * x : Math.pow(3, (x - 0.5) * 2);
}

/** k = 0.070 mm/mm, cap 0.55 mm: exactly today's FINISH_FS scan blur (old scan files, captureFromLegacy). */
export const LEGACY_SCAN_DEPTH_BLUR = 0.385;
/**
 * [R5] Scanner depth blur radius = min(capMm, k * max(0, depth - 0.25 mm)); cap scales with k.
 * Below LEGACY_SCAN_DEPTH_BLUR k is proportional to depthBlur, so 0 is sharp (the old 0.02 floor alone was 1.8x
 * Clean's edge width on a deep card); from it up k is the old 0.02 + 0.13 x depthBlur (as 0.07 + 0.13 x (d - 0.385)),
 * so the top of the slider (k 0.15 mm/mm, cap 1.18 mm) and every stored value >= 0.385 blur exactly as before.
 * LEGACY_SCAN_DEPTH_BLUR gives k 0.07 mm/mm and cap 0.55 mm. render/capture/plan.ts captureReachMm calls this too
 * (never restate the formula).
 */
export function scannerBlur(depthBlur: number): { kMmPerMm: number; capMm: number } {
  const d = clamp01(depthBlur);
  const k = d <= LEGACY_SCAN_DEPTH_BLUR ? (0.07 / LEGACY_SCAN_DEPTH_BLUR) * d : 0.07 + 0.13 * (d - LEGACY_SCAN_DEPTH_BLUR);
  return { kMmPerMm: k, capMm: Math.min(1.2, (0.55 / 0.07) * k) };
}

/** [R9] Lines the photographed CRT raster shows. */
export function crtLines(c: CrtCapture, system: VideoSystem): number {
  if (c.screen === 'monitor') return 600;
  const field = system === 'pal' ? 288 : 240;
  return c.signal === 'rgb' || c.refreshBand ? field : 2 * field;
}

/** Instant frame: 'auto' -> tall for portrait cards, wide for landscape, square in between. */
export function instantFormatFor(f: InstantFormat, cardW: number, cardH: number): Exclude<InstantFormat, 'auto'> {
  if (f !== 'auto') return f;
  const a = cardW / cardH;
  return a < 0.87 ? 'tall' : a > 1.25 ? 'wide' : 'square';
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

export function captureFor(mode: CaptureMode, over: DeepPartial<CaptureSettings> = {}): CaptureSettings {
  return normalizeCapture({ ...over, mode }, DEFAULT_CAPTURE);
}

/**
 * [RV1] Constants of the legacy 'photo' -> Modern camera mapping. They are CALIBRATED in step A2 against gate P
 * (parity with today's FINISH_FS) and then FROZEN before phase A ships: legacyMirror / applyLegacyEdit use
 * noisePerGrain, so changing it later would make files saved by an earlier build look like legacy slider edits.
 *   glow: today's photo bloom has a hard 1.0 threshold, so matte paper gets NO glare. The R14 glow is a linear
 *         fraction of ALL light; at 0.35 (the new-card default when A2 was calibrated; 0.15 since the render
 *         defaults) it lifts blacks next to white paper by ~10 levels (sRGB 16 -> 27), which fails gate P. 0.1
 *         keeps a little glow on foil and glitter, <= 1 dE on matte.
 *   noisePerGrain: today's photo noise is luma sd 0.0338 * grain at mid-grey per target px at scale 1 (8.6 / 255
 *         per unit grain); render-capture's Noise 1.0 is 7.6 / 255 there (same sqrt(scale) law, same luma tent),
 *         so 8.6 / 7.6 = 1.134. A2 (as built): 145 / 128 = 1.1328125, a dyadic value so the mirror round trip
 *         grain -> noise -> grain is exact for the style grains (0.06, 0.1, 0.12, 0.2); measured in gate P.
 *   lens: 0.3 (corner softness + CA of today's photo).
 * FROZEN (A2): gate P passed with these values (finish + style-gallery sets, scale 1 and 0.5; the FINISH_FS
 * reference retired afterwards). Do not change them.
 */
export const LEGACY_PHOTO = { glow: 0.1, lens: 0.3, noisePerGrain: 1.1328125 } as const;
/**
 * [RV1] Today's scan noise: luma (h - 0.5) * gs, chroma 0.6 * gs per channel, gs = (base + 0.03 * grain) * sqrt(scale).
 * The render-capture scanner keeps that model (render/capture/uniforms.ts); `base` was calibrated in A2 against
 * gate P and is FROZEN with LEGACY_PHOTO.
 */
export const LEGACY_SCAN_NOISE_BASE = 0.006;

/** Legacy {mode, vignette, grain} -> capture, lossless w.r.t. today's FINISH_FS where the model can express it. */
export function captureFromLegacy(f: Pick<Finish, 'mode' | 'vignette' | 'grain'>): CaptureSettings {
  const v = clamp01(f.vignette);
  const g = clamp01(f.grain);
  if (f.mode === 'clean') return captureFor('clean', { clean: { vignette: v, grain: g } });
  // [RV1] today's scan has no sharpening and no dust: both must be 0 (the new-card scanner defaults are 0.2 / 0.1).
  // Every field the legacy look relies on is set here, never inherited from DEFAULT_CAPTURE (whose new-card values
  // change with the render defaults): old files keep their look and their derivation.
  if (f.mode === 'scan') {
    return captureFor('scanner', {
      scanner: { kind: 'colour', noise: g, dust: 0, sharpening: 0, depthBlur: LEGACY_SCAN_DEPTH_BLUR, lid: 'closed', showBed: false },
    });
  }
  return captureFor('camera', {
    camera: {
      body: 'dslr', vignette: v, noise: clamp01(g * LEGACY_PHOTO.noisePerGrain), depthOfField: 0, focus: 'front',
      glow: LEGACY_PHOTO.glow, lens: LEGACY_PHOTO.lens, megapixels: 2, jpeg: 0.45, flash: true,
    },
  });
}

/**
 * The legacy fields an OLD build reads. New modes map to the closest legacy look:
 * render/retro -> clean, vhs/crt/antique -> photo. Deterministic in c (resolveCapture relies on it).
 */
export function legacyMirror(c: CaptureSettings): Pick<Finish, 'mode' | 'vignette' | 'grain'> {
  switch (c.mode) {
    case 'clean': return { mode: 'clean', vignette: c.clean.vignette, grain: c.clean.grain };
    case 'scanner': return { mode: 'scan', vignette: 0.1, grain: c.scanner.noise };
    case 'camera': return { mode: 'photo', vignette: c.camera.vignette, grain: c.camera.noise / LEGACY_PHOTO.noisePerGrain };
    case 'phone': return { mode: 'photo', vignette: c.phone.vignette, grain: 0.1 + 0.2 * c.phone.lowLight };
    case 'film': return { mode: 'photo', vignette: c.film.vignette, grain: c.film.grain * 0.6 };
    case 'render': return { mode: 'clean', vignette: 0, grain: 0 };
    case 'retro': return { mode: 'clean', vignette: 0, grain: 0 };
    case 'antique': return { mode: 'photo', vignette: c.antique.vignette, grain: 0.1 };
    default: return { mode: 'photo', vignette: 0.2, grain: 0.2 };
  }
}

/** The ONE way to write a capture: sets the block AND the legacy mirror. */
export function withCapture(f: Finish, c: CaptureSettings): Finish {
  return { ...f, ...legacyMirror(c), capture: c };
}

/** Style / preset form (Partial<Finish>). */
export function finishFor(c: CaptureSettings, showSurface?: boolean): Partial<Finish> {
  return { ...legacyMirror(c), capture: c, ...(showSurface === undefined ? {} : { showSurface }) };
}

/** [R1] A legacy slider moved while the mirror's mode still matches: route the edit to the active block. */
export function applyLegacyEdit(c: CaptureSettings, f: Pick<Finish, 'vignette' | 'grain'>): CaptureSettings {
  const v = clamp01(f.vignette);
  const g = clamp01(f.grain);
  switch (c.mode) {
    case 'clean': return { ...c, clean: { vignette: v, grain: g } };
    case 'camera': return { ...c, camera: { ...c.camera, vignette: v, noise: clamp01(g * LEGACY_PHOTO.noisePerGrain) } };
    case 'phone': return { ...c, phone: { ...c.phone, vignette: v, lowLight: clamp01((g - 0.1) / 0.2) } };
    case 'film': return { ...c, film: { ...c.film, vignette: v, grain: clamp01(g / 0.6) } };
    case 'scanner': return { ...c, scanner: { ...c.scanner, noise: g } };
    case 'antique': return { ...c, antique: { ...c.antique, vignette: v } };
    default: return c; // vhs / crt / render / retro have constant mirrors: a legacy slider has nothing to move
  }
}

/**
 * [R1] What the renderer, light rig and UI read. Never mutates. MEMOISED per Finish object, so a capture-less
 * project yields the SAME CaptureSettings object on every call (caches compare by identity, then captureKey).
 *   capture absent                         -> derived from the legacy fields
 *   legacy mode differs from the mirror    -> a legacy writer / older build switched modes: derived from legacy
 *   legacy vignette/grain differ           -> a legacy slider moved: applied to the active block
 */
const resolvedMemo = new WeakMap<Finish, CaptureSettings>();
export function resolveCapture(f: Finish): CaptureSettings {
  const hit = resolvedMemo.get(f);
  if (hit) return hit;
  let c: CaptureSettings;
  if (!f.capture) c = captureFromLegacy(f);
  else {
    const m = legacyMirror(f.capture);
    if (m.mode !== f.mode) c = captureFromLegacy(f);
    else if (m.vignette === f.vignette && m.grain === f.grain) c = f.capture;
    else c = applyLegacyEdit(f.capture, f);
  }
  resolvedMemo.set(f, c);
  return c;
}

/** Which blocks shape the picture (CRT borrows the VHS block for signal 'vhs' and the retro block for content 'retro'). */
export function activeBlocks(c: CaptureSettings): Array<Exclude<keyof CaptureSettings, 'mode' | 'seed' | 'whiteBalance'>> {
  if (c.mode === 'crt') {
    const out: Array<'crt' | 'vhs' | 'retro'> = ['crt'];
    if (c.crt.signal === 'vhs') out.push('vhs');
    if (c.crt.content === 'retro') out.push('retro');
    return out;
  }
  return [c.mode];
}

/** [R8] Value key of everything that changes the picture. Inactive blocks are left out (no needless re-runs). */
export function captureKey(c: CaptureSettings): string {
  const parts: Record<string, unknown> = { mode: c.mode, seed: c.seed, wb: c.whiteBalance };
  for (const b of activeBlocks(c)) parts[b] = c[b];
  return JSON.stringify(parts);
}

/**
 * [RV3] The Camera SECTION's value (changed marks, reset, style-follow). It leaves out whiteBalance: that choice
 * is made in the Mood section ([L3]), so it belongs to the Mood section's value (see captureWhiteBalance).
 */
export function cameraSectionKey(c: CaptureSettings): string {
  return captureKey({ ...c, whiteBalance: 'mood' });
}

/** [RV3] The white-balance choice stored in capture, for scene.ts sectionValue('mood') (appended to its array). */
export function captureWhiteBalance(f: Finish): 'mood' | 'device' {
  return f.capture ? resolveCapture(f).whiteBalance : 'mood';
}

/**
 * [RV3] Writes ONLY the white-balance choice (copySection('mood'), presets, the Mood control). A capture-less
 * (old) file stays capture-less when the choice is 'mood'; 'device' creates the block (a user action).
 * Presets set the Mood, so applyScenePreset writes 'mood'.
 */
export function withWhiteBalance(f: Finish, wb: 'mood' | 'device'): Finish {
  if (!f.capture && wb === 'mood') return f;
  const c = resolveCapture(f);
  if (f.capture && c === f.capture && c.whiteBalance === wb) return f;
  return withCapture(f, { ...c, whiteBalance: wb });
}

/** [RV3] 'Like the real device' is offered only where a device exists (Clean has none: the option is disabled). */
export function deviceWhiteBalanceAvailable(c: CaptureSettings): boolean {
  return c.mode !== 'clean';
}

/** Numbers equal within 1e-6 (the section compares of model/scene.ts). */
export const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

/**
 * [RV5] The finish part of the Renderer's SCENE cache key. It must NOT contain finish.mode / vignette / grain:
 * withCapture() rewrites those legacy mirrors on EVERY capture slider step (film vignette -> finish.vignette),
 * so a key with them re-renders every piece on every capture drag (gate G2 fails by construction).
 * Scene key = every project field except `finish` (by identity) + finishSceneKey(f) + captureSceneKey(...).
 */
export function finishSceneKey(f: Finish): string {
  return `${f.showSurface}|${f.paperTexture ?? 1}|${f.handling ?? 0}|${f.edgeOcclusion ?? 1}|${f.edgeFibres ?? 1}${f.pressed ? '|pressed' : ''}`;
}

export const STAMP_CORNERS = ['bottom-right', 'bottom-left', 'top-right', 'top-left'] as const;

// ---- normalisation of untrusted JSON (file load, clipboard, harness params)
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function oneOf<T extends string>(v: unknown, opts: readonly T[], d: T): T {
  return typeof v === 'string' && (opts as readonly string[]).includes(v) ? (v as T) : d;
}
function oneOfNum<T extends number>(v: unknown, opts: readonly T[], d: T): T {
  return typeof v === 'number' && (opts as readonly number[]).includes(v) ? (v as T) : d;
}
function num01(v: unknown, d: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? clamp01(v) : d;
}
function bool(v: unknown, d: boolean): boolean {
  return typeof v === 'boolean' ? v : d;
}
export function isHexColour(s: unknown): s is string {
  return typeof s === 'string' && /^#[0-9a-fA-F]{6}$/.test(s);
}
/** [R10] Real calendar dates only, 1900..2099. */
export function isStampDate(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const y = +m[1];
  const mo = +m[2];
  const d = +m[3];
  if (y < 1900 || y > 2099 || mo < 1 || mo > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
}
export function isStampTime(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  if (s === '') return true;
  const m = /^(\d{2}):(\d{2})$/.exec(s);
  return !!m && +m[1] < 24 && +m[2] < 60;
}
function stamp(v: unknown, d: CaptureStamp): CaptureStamp {
  const o = isObj(v) ? v : {};
  return { show: bool(o.show, d.show), date: isStampDate(o.date) ? o.date : d.date, time: isStampTime(o.time) ? o.time : d.time };
}
function block<T extends object>(v: unknown, d: T, fix: (o: Record<string, unknown>, d: T) => T): T {
  return fix(isObj(v) ? v : {}, d);
}

/** Total: any input -> a complete, valid CaptureSettings with stable key order (captureKey relies on it). */
export function normalizeCapture(v: unknown, fb: CaptureSettings): CaptureSettings {
  const o = isObj(v) ? v : {};
  const retroVariant = (x: Record<string, unknown>, d: RetroCapture): RetroVariant =>
    oneOf(x.variant, ['colours256', 'colours16', 'paint', 'onebit', 'pixel'] as const, d.variant);
  return {
    mode: oneOf(o.mode, CAPTURE_MODES, fb.mode),
    seed: typeof o.seed === 'number' && Number.isFinite(o.seed) ? Math.max(0, Math.floor(o.seed)) % 65536 : fb.seed,
    whiteBalance: oneOf(o.whiteBalance, ['mood', 'device'] as const, fb.whiteBalance),
    clean: block(o.clean, fb.clean, (x, d) => ({ vignette: num01(x.vignette, d.vignette), grain: num01(x.grain, d.grain) })),
    camera: block(o.camera, fb.camera, (x, d) => ({
      body: oneOf(x.body, ['dslr', 'compact'] as const, d.body),
      noise: num01(x.noise, d.noise),
      vignette: num01(x.vignette, d.vignette),
      depthOfField: num01(x.depthOfField, d.depthOfField),
      focus: oneOf(x.focus, ['front', 'middle', 'card'] as const, d.focus),
      glow: num01(x.glow, d.glow),
      lens: num01(x.lens, d.lens),
      megapixels: oneOfNum(x.megapixels, [0.3, 1, 2, 5] as const, d.megapixels),
      jpeg: num01(x.jpeg, d.jpeg),
      flash: bool(x.flash, d.flash),
    })),
    phone: block(o.phone, fb.phone, (x, d) => ({
      processing: num01(x.processing, d.processing),
      lowLight: num01(x.lowLight, d.lowLight),
      flash: bool(x.flash, d.flash),
      vignette: num01(x.vignette, d.vignette),
      handheld: num01(x.handheld, d.handheld),
    })),
    film: block(o.film, fb.film, (x, d) => ({
      stock: oneOf(x.stock, ['colour', 'tungsten', 'bw', 'highspeed', 'disposable', 'instant', 'toy'] as const, d.stock),
      grain: num01(x.grain, d.grain),
      format: oneOf(x.format, ['120', '35mm', '110'] as const, d.format),
      push: oneOfNum(x.push, [0, 1, 2] as const, d.push),
      halation: num01(x.halation, d.halation),
      fade: num01(x.fade, d.fade),
      vignette: num01(x.vignette, d.vignette),
      lightLeak: num01(x.lightLeak, d.lightLeak),
      crossProcess: num01(x.crossProcess, d.crossProcess),
      flash: bool(x.flash, d.flash),
      stamp: stamp(x.stamp, d.stamp),
      instant: oneOf(x.instant, ['auto', 'square', 'tall', 'wide'] as const, d.instant),
    })),
    vhs: block(o.vhs, fb.vhs, (x, d) => ({
      wear: num01(x.wear, d.wear),
      colourBleed: num01(x.colourBleed, d.colourBleed),
      sharpening: num01(x.sharpening, d.sharpening),
      tracking: num01(x.tracking, d.tracking),
      tape: oneOf(x.tape, ['SP', 'LP', 'EP'] as const, d.tape),
      system: oneOf(x.system, ['ntsc', 'pal'] as const, d.system),
      stamp: stamp(x.stamp, d.stamp),
      playOsd: bool(x.playOsd, d.playOsd),
      recOsd: bool(x.recOsd, d.recOsd),
      stampCorner: oneOf(x.stampCorner, STAMP_CORNERS, d.stampCorner),
      stampScale: typeof x.stampScale === 'number' && Number.isFinite(x.stampScale) ? Math.min(2, Math.max(0.5, x.stampScale)) : d.stampScale,
      stampFit: bool(x.stampFit, d.stampFit),
      animate: bool(x.animate, d.animate),
      framing: oneOf(x.framing, ['card', 'frame'] as const, d.framing),
    })),
    crt: block(o.crt, fb.crt, (x, d) => ({
      // 'trinitron' was the draft's id: read it as 'flat' (files written by a pre-release build)
      screen: x.screen === 'trinitron' ? 'flat' : oneOf(x.screen, ['tv', 'flat', 'monitor'] as const, d.screen),
      signal: oneOf(x.signal, ['rgb', 'composite', 'vhs'] as const, d.signal),
      scanlines: num01(x.scanlines, d.scanlines),
      mask: num01(x.mask, d.mask),
      curvature: num01(x.curvature, d.curvature),
      glow: num01(x.glow, d.glow),
      reflections: num01(x.reflections, d.reflections),
      refreshBand: bool(x.refreshBand, d.refreshBand),
      framing: oneOf(x.framing, ['card', 'frame'] as const, d.framing),
      content: oneOf(x.content, ['card', 'retro'] as const, d.content),
    })),
    scanner: block(o.scanner, fb.scanner, (x, d) => ({
      kind: oneOf(x.kind, ['colour', 'photocopy'] as const, d.kind),
      depthBlur: num01(x.depthBlur, d.depthBlur),
      dust: num01(x.dust, d.dust),
      lid: oneOf(x.lid, ['closed', 'open'] as const, d.lid),
      showBed: bool(x.showBed, d.showBed),
      sharpening: num01(x.sharpening, d.sharpening),
      noise: num01(x.noise, d.noise),
      copier: oneOf(x.copier, ['bw', 'colour'] as const, d.copier),
      toner: num01(x.toner, d.toner),
      grit: num01(x.grit, d.grit),
      generations: oneOfNum(x.generations, [1, 2, 3, 4] as const, d.generations),
    })),
    render: block(o.render, fb.render, (x, d) => ({
      variant: oneOf(x.variant, ['studio', 'clay', 'early3d'] as const, d.variant),
      light: oneOf(x.light, ['softbox', 'three-point', 'overhead', 'mine'] as const, d.light),
      backdrop: oneOf(x.backdrop, ['cove', 'colour', 'table', 'checker', 'sky', 'black'] as const, d.backdrop),
      backdropColour: isHexColour(x.backdropColour) ? x.backdropColour.toLowerCase() : d.backdropColour,
      cleanliness: num01(x.cleanliness, d.cleanliness),
      depthOfField: num01(x.depthOfField, d.depthOfField),
      focus: oneOf(x.focus, ['front', 'card'] as const, d.focus),
      shininess: num01(x.shininess, d.shininess),
      colourDepth: oneOf(x.colourDepth, ['thousands', '256'] as const, d.colourDepth),
    })),
    retro: block(o.retro, fb.retro, (x, d) => {
      const variant = retroVariant(x, d);
      const pals = RETRO_PALETTES[variant];
      // a palette that does not belong to the variant falls back to the variant's default (first) palette
      const palette = oneOf(x.palette, pals, pals.includes(d.palette) ? d.palette : pals[0]);
      return {
        variant,
        resolution: oneOf(x.resolution, ['low', 'medium', 'high'] as const, d.resolution),
        pixelShape: oneOf(x.pixelShape, ['tall', 'square'] as const, d.pixelShape),
        palette,
        dither: oneOf(x.dither, ['diffusion', 'ordered', 'none'] as const, d.dither),
        ditherAmount: num01(x.ditherAmount, d.ditherAmount),
        outlines: bool(x.outlines, d.outlines),
        framing: oneOf(x.framing, ['card', 'frame'] as const, d.framing),
        surround: oneOf(x.surround, ['black', 'teal'] as const, d.surround),
        light: oneOf(x.light, ['flat', 'mine'] as const, d.light),
      };
    }),
    antique: block(o.antique, fb.antique, (x, d) => ({
      process: oneOf(x.process, ['sepia', 'cyanotype', 'tintype'] as const, d.process),
      toning: num01(x.toning, d.toning),
      age: num01(x.age, d.age),
      marks: num01(x.marks, d.marks),
      border: bool(x.border, d.border),
      vignette: num01(x.vignette, d.vignette),
      sensitivity: num01(x.sensitivity, d.sensitivity),
    })),
  };
}

/**
 * [R1][L5] project/zip.ts normalizeProject: `finish: migrateFinish(def.finish, json.finish, legacy)` REPLACES
 * `mergeObj(def.finish, json.finish)`.
 *   - the style default contributes LEGACY fields only, never its capture block (no style default leaks);
 *   - a file without `capture` stays without it (resolveCapture derives it; a re-save writes no capture block);
 *   - legacy mode != mirror mode (saved by a new build, edited by an old one): the old build's edit wins;
 *   - a moved legacy slider is applied to the active block.
 * paperTexture / handling keep their existing migration in zip.ts (old files: handling 0, paperTexture 1),
 * applied after this.
 * [RV2] `legacy` = legacyStyleFinish(styleId): a file that lacks a legacy field (or has no finish at all) gets
 * TODAY's style value, as mergeObj gave it, not the new style capture's mirror (zine: grain .35, not .2).
 * Call: `finish: migrateFinish(def.finish, json.finish, legacyStyleFinish(styleId))`.
 * A `capture` that is not an object (null, corrupt) is ignored: the file stays capture-less.
 */
export function migrateFinish(def: Finish, json: unknown, legacy?: LegacyFinish): Finish {
  const o = isObj(json) ? json : {};
  const { capture: _styleCapture, ...defLegacy } = def;
  void _styleCapture;
  const d: LegacyFinish = legacy ?? def;
  const fin: Finish = {
    ...defLegacy,
    mode: oneOf(o.mode, ['clean', 'scan', 'photo'] as const, d.mode),
    vignette: num01(o.vignette, d.vignette),
    grain: num01(o.grain, d.grain),
    showSurface: bool(o.showSurface, d.showSurface),
  };
  if (typeof o.paperTexture === 'number' && Number.isFinite(o.paperTexture)) fin.paperTexture = clamp(o.paperTexture, 0, 2);
  if (typeof o.handling === 'number' && Number.isFinite(o.handling)) fin.handling = clamp01(o.handling);
  if (typeof o.edgeOcclusion === 'number' && Number.isFinite(o.edgeOcclusion)) fin.edgeOcclusion = clamp(o.edgeOcclusion, 0, 2);
  if (typeof o.edgeFibres === 'number' && Number.isFinite(o.edgeFibres)) fin.edgeFibres = clamp(o.edgeFibres, 0, 2);
  if (!isObj(o.capture)) return fin;
  // (a tape saved before the stamp was sized to a narrow picture keeps the size it was saved with)
  const cap = o.capture as Record<string, unknown>;
  const vhs = isObj(cap.vhs) && cap.vhs.stampFit === undefined ? { ...cap, vhs: { ...cap.vhs, stampFit: false } } : cap;
  const c = normalizeCapture(vhs, captureFromLegacy(fin));
  if (legacyMirror(c).mode !== fin.mode) return fin;
  return withCapture(fin, resolveCapture({ ...fin, capture: c }));
}

// ---- stamp text (inputs validated by isStampDate / isStampTime)
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export type StampDevice = 'vhs-ntsc' | 'vhs-pal' | 'film';
/** Lines of the stamp: film "'98 12 24"; VHS NTSC "DEC 24 1994" (+ "7:42 PM"); VHS PAL "24.12.1994" (+ "19:42"). */
export function stampLines(s: CaptureStamp, device: StampDevice): string[] {
  const fallback = device === 'film' ? FILM_STAMP_DEFAULT.date : VHS_STAMP_DEFAULT.date;
  const date = isStampDate(s.date) ? s.date : fallback;
  const [y, m, d] = date.split('-').map(Number);
  if (device === 'film') return [`'${String(y % 100).padStart(2, '0')} ${String(m).padStart(2, ' ')} ${String(d).padStart(2, ' ')}`];
  const lines = device === 'vhs-ntsc'
    ? [`${MONTHS[m - 1]} ${d} ${y}`]
    : [`${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`];
  if (s.time && isStampTime(s.time)) {
    const [hh, mm] = s.time.split(':').map(Number);
    if (device === 'vhs-ntsc') lines.push(`${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`);
    else lines.push(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`);
  }
  return lines;
}

/** The stamp the picture shows (null = none). */
export function activeStamp(c: CaptureSettings): { stamp: CaptureStamp; device: StampDevice } | null {
  if (c.mode === 'film' && c.film.stamp.show) return { stamp: c.film.stamp, device: 'film' };
  const vhs = c.mode === 'vhs' || (c.mode === 'crt' && c.crt.signal === 'vhs');
  if (vhs && c.vhs.stamp.show) return { stamp: c.vhs.stamp, device: c.vhs.system === 'pal' ? 'vhs-pal' : 'vhs-ntsc' };
  return null;
}

/** Features gated by phase. The UI hides a chip / tile whose feature the renderer does not report as shipped. */
export type CaptureFeature =
  | CaptureMode
  | `camera.${CameraBody}`
  | `film.${FilmStock}`
  | `scanner.${ScannerCapture['kind']}`
  | `render.${RenderVariant}`
  | `retro.${RetroVariant}`
  | `antique.${AntiqueProcess}`
  | 'framing.frame'
  | 'crt.content.retro'
  | 'antique.border';

export const CAPTURE_PHASE: Record<CaptureFeature, 'A' | 'B' | 'C'> = {
  clean: 'A', camera: 'A', phone: 'A', film: 'A', scanner: 'A',
  vhs: 'B', crt: 'B',
  render: 'C', retro: 'C', antique: 'C',
  'camera.dslr': 'A', 'camera.compact': 'A',
  'film.colour': 'A', 'film.tungsten': 'A', 'film.bw': 'A', 'film.highspeed': 'A', 'film.disposable': 'A', 'film.instant': 'A',
  'film.toy': 'C',
  'scanner.colour': 'A', 'scanner.photocopy': 'A',
  'render.studio': 'C', 'render.clay': 'C', 'render.early3d': 'C',
  'retro.colours256': 'C', 'retro.colours16': 'C', 'retro.paint': 'C', 'retro.onebit': 'C', 'retro.pixel': 'C',
  'antique.sepia': 'C', 'antique.cyanotype': 'C', 'antique.tintype': 'C',
  'framing.frame': 'B', 'crt.content.retro': 'C', 'antique.border': 'C',
};

/** Features one capture uses (the UI / renderer check all of them against the shipped set). */
export function captureFeatures(c: CaptureSettings): CaptureFeature[] {
  const f: CaptureFeature[] = [c.mode];
  if (c.mode === 'camera') f.push(`camera.${c.camera.body}`);
  if (c.mode === 'film') f.push(`film.${c.film.stock}`);
  if (c.mode === 'scanner') f.push(`scanner.${c.scanner.kind}`);
  if (c.mode === 'render') f.push(`render.${c.render.variant}`);
  if (c.mode === 'retro') f.push(`retro.${c.retro.variant}`);
  if (c.mode === 'antique') {
    f.push(`antique.${c.antique.process}`);
    if (c.antique.border) f.push('antique.border');
  }
  if (framingOf(c) === 'frame') f.push('framing.frame');
  if (c.mode === 'crt' && c.crt.content === 'retro') f.push('crt.content.retro', 'retro', `retro.${c.retro.variant}`);
  return f;
}

/** Every feature of phases up to and including `p` (tests, and CAPTURE_CAPS while a phase is in progress). */
export function featuresThrough(p: 'A' | 'B' | 'C'): Set<CaptureFeature> {
  return new Set((Object.keys(CAPTURE_PHASE) as CaptureFeature[]).filter((f) => CAPTURE_PHASE[f] <= p));
}

/** [RV6] The first shipped sub-type of c's mode when c's own sub-type is not shipped (null = nothing to change). */
function shippedSubType(c: CaptureSettings, shipped: ReadonlySet<CaptureFeature>): CaptureSettings | null {
  const pick = <T extends string>(cur: T, order: readonly T[], prefix: string): T | null => {
    if (shipped.has(`${prefix}.${cur}` as CaptureFeature)) return null;
    return order.find((x) => shipped.has(`${prefix}.${x}` as CaptureFeature)) ?? null;
  };
  switch (c.mode) {
    case 'camera': { const v = pick(c.camera.body, ['dslr', 'compact'], 'camera'); return v ? { ...c, camera: { ...c.camera, body: v } } : null; }
    case 'film': { const v = pick(c.film.stock, ['colour', 'tungsten', 'bw', 'highspeed', 'disposable', 'instant', 'toy'], 'film'); return v ? { ...c, film: { ...c.film, stock: v } } : null; }
    case 'scanner': { const v = pick(c.scanner.kind, ['colour', 'photocopy'], 'scanner'); return v ? { ...c, scanner: { ...c.scanner, kind: v } } : null; }
    case 'render': { const v = pick(c.render.variant, ['studio', 'clay', 'early3d'], 'render'); return v ? { ...c, render: { ...c.render, variant: v } } : null; }
    case 'antique': { const v = pick(c.antique.process, ['sepia', 'cyanotype', 'tintype'], 'antique'); return v ? { ...c, antique: { ...c.antique, process: v } } : null; }
    case 'retro': {
      const v = pick(c.retro.variant, ['colours256', 'colours16', 'onebit', 'paint', 'pixel'], 'retro');
      if (!v) return null;
      const pals = RETRO_PALETTES[v];
      return { ...c, retro: { ...c.retro, variant: v, palette: pals.includes(c.retro.palette) ? c.retro.palette : pals[0] } };
    }
    default: return null;
  }
}

/**
 * What the renderer draws when a file asks for a feature this build has not shipped (a file from a newer build, or
 * a phase still in progress, or a CUT feature): the nearest shipped look. The file itself is NOT changed (lossless).
 * [RV6] A cut sub-type falls back inside its own mode (Early 3D -> Studio, Pixel art -> 256 colours, Photocopy ->
 * Colour scan), never straight to Clean. Terminates: every step removes a missing feature or moves toward Clean.
 */
export function renderableCapture(c: CaptureSettings, shipped: ReadonlySet<CaptureFeature>): CaptureSettings {
  if (captureFeatures(c).every((x) => shipped.has(x))) return c;
  if (c.mode === 'crt' && c.crt.content === 'retro') {
    const chain: CaptureFeature[] = ['crt.content.retro', 'retro', `retro.${c.retro.variant}`];
    if (!chain.every((x) => shipped.has(x))) return renderableCapture({ ...c, crt: { ...c.crt, content: 'card' } }, shipped);
  }
  if (framingOf(c) === 'frame' && !shipped.has('framing.frame')) return renderableCapture(setFraming(c, 'card'), shipped);
  if (c.mode === 'antique' && c.antique.border && !shipped.has('antique.border')) return renderableCapture({ ...c, antique: { ...c.antique, border: false } }, shipped);
  if (shipped.has(c.mode)) {
    const sub = shippedSubType(c, shipped);
    if (sub) return renderableCapture(sub, shipped);
  }
  if (c.mode === 'clean') return c; // Clean is phase A and has no sub-types: nothing nearer exists
  const fb: CaptureMode = c.mode === 'render' || c.mode === 'retro' || c.mode === 'scanner' ? 'clean' : 'camera';
  const next: CaptureMode = fb !== c.mode && shipped.has(fb) ? fb : 'clean';
  return renderableCapture({ ...c, mode: next }, shipped);
}

// ---- [A0] bridge: what FINISH_FS, the light rig and the Render tab read / write until step A2 and the Camera
// section land. Not in the contract (see the hand-off): every legacy finish read goes through these.

/**
 * [A0] The legacy finish mode a project renders as: legacyMirror(resolveCapture(f)).mode. resolveCapture keeps it
 * equal to the stored mirror (a mode the mirror disagrees with is re-derived from the legacy fields), so it is
 * exactly today's finish.mode. FINISH_FS u_mode, the scan lamp / ortho camera and the photographer read it.
 */
export function legacyMode(f: Finish): Finish['mode'] {
  return legacyMirror(resolveCapture(f)).mode;
}

/**
 * [A0] The fields FINISH_FS reads (retired in A2). Mode = legacyMode(f). Vignette and grain are the STORED mirror
 * values, not legacyMirror(resolveCapture(f)): withCapture keeps them equal to legacyMirror(capture), and for a
 * capture-less file they are exactly today's values, whereas the derivation of a capture-less file loses two
 * things (gate P items for A2): the scan vignette (legacyMirror gives a constant 0.1; silhouette has 0.05, tissue
 * 0.04) and photo grain above 0.5 (camera noise clamps at 1, so the mirror reads 0.5).
 */
export function finishPassFields(f: Finish): Pick<Finish, 'mode' | 'vignette' | 'grain'> {
  return { mode: legacyMode(f), vignette: f.vignette, grain: f.grain };
}

/**
 * The look of a capture-less (old) file as the renderer must reproduce it (gate P): null when the finish has a capture
 * block (new cards and every capture edit). The derived capture (captureFromLegacy) cannot carry two of the old fields:
 * the scan vignette (the scanner has no vignette control; FINISH_FS darkened scan corners by 0.25 * vignette) and a
 * photo grain above 1 / noisePerGrain (camera noise is 0..1). The capture stage reads them from here (CP-04), and it
 * keeps the old scan white point, dither and look for these files only (R3, CP-07).
 */
export function legacyLook(f: Finish): { mode: Finish['mode']; vignette: number; grain: number } | null {
  if (f.capture) return null;
  return { mode: f.mode, vignette: clamp01(f.vignette), grain: clamp01(f.grain) };
}

/** [A0] A complete Finish for a capture (harness scenes, tests, font previews): block + mirror + table flag. */
export function captureFinish(c: CaptureSettings, showSurface: boolean, paper: Pick<Finish, 'paperTexture' | 'handling' | 'edgeOcclusion' | 'edgeFibres'> = {}): Finish {
  return { ...legacyMirror(c), showSurface, ...paper, capture: c };
}

/**
 * [RV3] copySection('camera'): the camera of `src` (capture block, legacy mirror, table flag) with the
 * destination's white-balance choice (that choice belongs to the Mood section). A capture-less source copies its
 * legacy fields and leaves no block (unless the destination's choice is 'device', which needs one).
 */
export function copyCamera(dst: Finish, src: Finish): Finish {
  const wb = captureWhiteBalance(dst);
  const { capture: _old, ...rest } = dst;
  void _old;
  const out: Finish = { ...rest, mode: src.mode, vignette: src.vignette, grain: src.grain, showSurface: src.showSurface };
  if (src.capture) out.capture = src.capture;
  return withWhiteBalance(out, wb);
}

/**
 * [A0] The legacy camera controls (mode chips, vignette, grain: the Render tab until the capture gallery lands).
 * A capture-less finish stays capture-less (the legacy fields are written as before). With a block, the edit goes
 * through the one writer (withCapture), so block and mirror never disagree: a mode change derives the new block
 * from the legacy fields (captureFromLegacy, keeping seed and white balance), a vignette / grain change goes to the
 * active block (applyLegacyEdit; a scanner has no vignette, a camera's grain stops at 0.5).
 */
export function legacyCameraEdit(f: Finish, patch: Partial<Pick<Finish, 'mode' | 'vignette' | 'grain'>>): Finish {
  const leg = { mode: patch.mode ?? legacyMode(f), vignette: clamp01(patch.vignette ?? f.vignette), grain: clamp01(patch.grain ?? f.grain) };
  if (!f.capture) return { ...f, ...leg };
  const cur = resolveCapture(f);
  const next = leg.mode !== legacyMirror(cur).mode ? captureFromLegacy(leg) : applyLegacyEdit(cur, leg);
  return withCapture(f, { ...next, seed: cur.seed, whiteBalance: cur.whiteBalance });
}

// ============================================================================ PART 4: white balance, lighting

/**
 * [L3][R6] ONE white-balance control, in the Mood section (it replaces the "Keep white paper white" toggle):
 *   White balance:  Keep my mood (default) | Like the real device | Set by hand (+ Kelvin slider)
 * Data: 'device' lives in capture.whiteBalance; 'Set by hand' is rig.autoWhiteBalance = false + rig.whiteBalanceK.
 * The Camera section shows a one-line read-only hint with a link to the Mood control. No second control anywhere.
 */
export type WhiteBalanceChoice = 'mood' | 'device' | 'manual';

export function whiteBalanceChoice(c: CaptureSettings, rig: Pick<RigWhite, 'autoWhiteBalance'> | null | undefined): WhiteBalanceChoice {
  if (c.whiteBalance === 'device' && c.mode !== 'clean') return 'device';
  if (rig && !rig.autoWhiteBalance) return 'manual';
  return 'mood';
}

/** What the UI setter writes (both fields, one undo step). 'manual' needs a rig (classic projects hide it). */
export function whiteBalancePatch(choice: WhiteBalanceChoice): { captureWhiteBalance: 'mood' | 'device'; autoWhiteBalance: boolean } {
  return { captureWhiteBalance: choice === 'device' ? 'device' : 'mood', autoWhiteBalance: choice !== 'manual' };
}

/** Under 'device' the Mood grade (Warmth) is ignored and its slider shows "The device decides the colour". */
export function gradeApplies(c: CaptureSettings): boolean {
  return c.whiteBalance !== 'device' || c.mode === 'clean';
}

export function kelvinRgb(T: number): RGB3 {
  const planck = (t: number): number[] => {
    t = Math.min(15000, Math.max(1000, t));
    const u = (0.860117757 + 1.54118254e-4 * t + 1.28641212e-7 * t * t) / (1 + 8.42420235e-4 * t + 7.08145163e-7 * t * t);
    const v = (0.317398726 + 4.22806245e-5 * t + 4.20481691e-8 * t * t) / (1 - 2.89741816e-5 * t + 1.61456053e-7 * t * t);
    const dd = 2 * u - 8 * v + 4;
    const x = (3 * u) / dd;
    const y = (2 * v) / dd;
    const X = x / y;
    const Z = (1 - x - y) / y;
    return [3.2404542 * X - 1.5371385 - 0.4985314 * Z, -0.969266 * X + 1.8760108 + 0.041556 * Z, 0.0556434 * X - 0.2040259 + 1.0572252 * Z]
      .map((ch) => Math.max(ch, 1e-4));
  };
  const ref = planck(6504);
  return normLum(planck(T).map((v, i) => v / ref[i]));
}

export type DeviceKey =
  | 'clean' | 'camera-dslr' | 'camera-compact' | 'phone' | `film-${FilmStock}` | 'vhs' | 'crt' | 'scanner' | 'render' | 'retro' | 'antique';
/**
 * 'Like the real device': picture white = (sceneWhite / ref)^keep. refK null = auto WB (ref = scene white
 * partially). keep 0 = fully neutral, 1 = the full cast. Calibrate keep on real refs (critic_checklist.md, WB).
 */
export const DEVICE_WB: Record<DeviceKey, { refK: number | null; keep: number }> = {
  clean: { refK: null, keep: 0 },
  'camera-dslr': { refK: null, keep: 0.25 },
  'camera-compact': { refK: null, keep: 0.4 },
  phone: { refK: null, keep: 0.3 },
  'film-colour': { refK: 5500, keep: 0.6 },
  'film-tungsten': { refK: 3200, keep: 0.7 },
  'film-bw': { refK: null, keep: 1 },
  'film-highspeed': { refK: 5500, keep: 0.6 },
  'film-disposable': { refK: 5500, keep: 0.65 },
  'film-instant': { refK: 5500, keep: 0.9 },
  'film-toy': { refK: 5500, keep: 0.65 },
  vhs: { refK: null, keep: 0.45 },
  crt: { refK: null, keep: 0.45 },
  scanner: { refK: null, keep: 0 },
  render: { refK: null, keep: 0 },
  retro: { refK: null, keep: 0 },
  antique: { refK: null, keep: 1 },
};

export function deviceKey(c: CaptureSettings): DeviceKey {
  switch (c.mode) {
    case 'camera': return c.camera.body === 'compact' ? 'camera-compact' : 'camera-dslr';
    case 'film': return `film-${c.film.stock}`;
    default: return c.mode;
  }
}

/**
 * The picture white of 'Like the real device', or null for 'mood' / 'manual'.
 * [RV4] It is applied as LINEAR GAINS IN THE CAPTURE PASS, never folded into the light matrix M:
 *   - light.ts builds M exactly as for 'mood' (auto neutral at the card centre; 'manual' = the K slider), so the
 *     WB choice, the capture mode and the film stock never change the SCENE (no scene re-render when the stock
 *     changes under 'device'; "M toward the target" left a stale scene, because captureSceneKey has no WB);
 *   - FINISH (optical 'render-capture', native 'downsample') multiplies by
 *     gains = gradeApplies(c) ? grade gains : wbTarget(c, sceneWhite)  (the post-M white is neutral);
 *   - sceneWhite = the PRE-M white at the card centre (luminance 1), incl. a requested flash (CaptureContext).
 * One white balance and one grade, each applied once: no double white balance. The scanner under 'device' is
 * neutral (keep 0). `kelvin`: light.ts passes ITS kelvinRgb (Krystek + Bradford, environment design) so
 * DEVICE_WB.refK and the light rig share one colour science; the local kelvinRgb is a stand-in for tests.
 */
export function wbTarget(c: CaptureSettings, sceneWhite: RGB3, kelvin: (k: number) => RGB3 = kelvinRgb): RGB3 | null {
  if (c.whiteBalance !== 'device' || c.mode === 'clean') return null;
  const d = DEVICE_WB[deviceKey(c)];
  const ref: RGB3 = d.refK === null ? [1, 1, 1] : kelvin(d.refK);
  return normLum(sceneWhite.map((v, i) => Math.pow(v / ref[i], d.keep)));
}

/** Provided to the capture stage in CLASSIC projects (no rig). */
export interface CaptureEnvInfo {
  /** Linear RGB, luminance 1: all light on flat white paper at the card centre, INCLUDING a requested flash. */
  sceneWhite: RGB3;
  /** Linear RGB, luminance 1: the picture white under 'mood'. */
  moodWhite: RGB3;
  /** True when the rig itself produces spatial falloff: capture then adds no lamp gradient. */
  physicalFalloff: boolean;
  keyDir: [number, number, number];
}

/**
 * [R6] Classic projects reproduce today exactly: photo keeps 40 % of the cast (wbK 0.6), clean and scan keep 100 %.
 * [RV4] For that, the classic sceneWhite MUST be normLum(lightColor(effectiveLighting(p).warmth)) (today's u_wb
 * basis: the KEY colour only, not the key + ambient mix), mixed with the flash colour only when a flash is on.
 * wbGains then equals today's lc^-0.6 / luma(lc^-0.6) within 0.15 % (checked at warmth 0.5).
 */
export function fallbackEnvInfo(sceneWhite: RGB3, c: CaptureSettings, keyDir: [number, number, number]): CaptureEnvInfo {
  const keep = c.mode === 'clean' || c.mode === 'scanner' || c.mode === 'render' || c.mode === 'retro' ? 1 : 0.4;
  return { sceneWhite, moodWhite: normLum(sceneWhite.map((v) => Math.pow(v, keep))), physicalFalloff: false, keyDir };
}

/** Classic path: linear WB gains on the lit scene (luminance 1). The rig path never calls this. */
export function wbGains(c: CaptureSettings, env: CaptureEnvInfo): RGB3 {
  const ch = env.sceneWhite;
  const target = wbTarget(c, ch) ?? env.moodWhite;
  const g = target.map((v, i) => v / ch[i]);
  const l = luma(g.map((v, i) => v * ch[i])) || 1;
  return [g[0] / l, g[1] / l, g[2] / l];
}

/** Light replacements a capture asks light.ts for (each is a fixed rig, owned by the lights agent). */
export type LightingOverride =
  | 'scanner-lamp' | 'copier-lamp' | 'studio-softbox' | 'studio-three-point' | 'studio-overhead' | 'hard-point' | 'flat';

export interface CaptureLightingRequest {
  replaceWith: LightingOverride | null;
  /**
   * On-camera flash added to (not replacing) the room; it dominates. Position = camera (cameraFor()) moved
   * `offsetMm` toward screen-up (the flash sits above the lens), so hard shadows fall just below pieces (C5).
   * [RV8] The rig shader loop is bounded at RIG_N = 4 lights (key + 3 fills). When the rig already has 4 active
   * lights, light.ts drops the DIMMEST fill (flat irradiance at the centre) for the render only (the file keeps
   * it) and the Lights section notes "The flash uses one light slot: <fill> is off while it is on". The flash
   * takes shadow slot B (a fill's own slot-B shadow is suspended meanwhile). Classic projects: legacyRig n = 1,
   * so the flash is light 2.
   */
  cameraFlash: null | { kelvin: number; sizeMm: number; intensity: number; offsetMm: number };
  /** UI note under the mode ("Uses its own lighting"), null when the user's lights are used. */
  note: string | null;
}

export function captureLighting(c: CaptureSettings): CaptureLightingRequest {
  const own = 'Uses its own lighting';
  if (c.mode === 'scanner') return { replaceWith: c.scanner.kind === 'photocopy' ? 'copier-lamp' : 'scanner-lamp', cameraFlash: null, note: 'Scanner lamp and lid light the card' };
  if (c.mode === 'render') {
    if (c.render.light === 'mine') return { replaceWith: c.render.variant === 'early3d' ? 'hard-point' : null, cameraFlash: null, note: c.render.variant === 'early3d' ? own : null };
    const map: Record<Exclude<RenderLight, 'mine'>, LightingOverride> = { softbox: 'studio-softbox', 'three-point': 'studio-three-point', overhead: 'studio-overhead' };
    return { replaceWith: c.render.variant === 'early3d' ? 'hard-point' : map[c.render.light], cameraFlash: null, note: own };
  }
  if (c.mode === 'retro') return c.retro.light === 'flat' ? { replaceWith: 'flat', cameraFlash: null, note: own } : { replaceWith: null, cameraFlash: null, note: null };
  const flash =
    (c.mode === 'phone' && c.phone.flash) ||
    (c.mode === 'film' && c.film.flash) ||
    (c.mode === 'camera' && c.camera.body === 'compact' && c.camera.flash);
  const sizeMm = c.mode === 'phone' ? 3 : c.mode === 'camera' ? 8 : 12;
  const offsetMm = c.mode === 'phone' ? 10 : c.mode === 'camera' ? 40 : 50;
  return { replaceWith: null, cameraFlash: flash ? { kelvin: 5600, sizeMm, intensity: 1.4, offsetMm } : null, note: null };
}

/**
 * [RV9] Changes the capture makes to the SCENE render besides lights. Clay must be a scene override: the capture
 * pass only sees the lit colour (acc), not albedo, so "mix acc toward clay" cannot remove printed images and keep
 * the cast shadows. With `clay`, PIECE_FS / TABLE_FS / the card draw use albedo #D9D7D3, no print, no foil,
 * gloss 0.1 (one uniform-guarded mix; coordinate the 1-line PIECE_FS edit with the paper/light engineers).
 */
export function captureSceneOverride(c: CaptureSettings): { clay: boolean } {
  return { clay: c.mode === 'render' && c.render.variant === 'clay' };
}

/**
 * [R8] The part of the capture that changes the SCENE render (lights, surround, backdrop, native raster, layout).
 * Scene cache key = project WITHOUT finish.capture + this string. Every other capture edit re-runs only the capture
 * passes on the cached scene.
 */
export function captureSceneKey(cv: CaptureProjectView['canvas'], f: Finish, c: CaptureSettings): string {
  const L = captureLighting(c);
  const layout = captureLayout(cv, f, c);
  const r = captureRaster(layout, c);
  const bd = captureBackdrop(c);
  return [
    layout.surround, layout.sceneRect.join(','), L.replaceWith ?? '-', L.cameraFlash ? `flash${L.cameraFlash.sizeMm}o${L.cameraFlash.offsetMm}` : '-',
    bd ? `${bd.kind}${bd.colour}` : '-', r ? `${r.kind}:${r.nativeW}x${r.nativeH}s${r.supersample}${r.downsample}` : '-',
    captureSceneOverride(c).clay ? 'clay' : '-',
  ].join('|');
}
