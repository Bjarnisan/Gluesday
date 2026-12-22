/**
 * captureUniforms: a capture's parameter vector for render-capture / render-capture-util (CAPTURE design 2.1). A
 * mode or sub-type is a set of NUMBERS here, never shader code: adding one = a case in this file (and, for a new
 * tone, a curve in toneLut.ts). Pure: no GL. OWNER: render agent.
 *
 * Phase A2 ports today's three looks exactly where the model can express them:
 *   clean   <- FINISH_FS clean (vignette on encoded values -> linear factor ^2.2, shoulder, uniform luma noise)
 *   camera  <- FINISH_FS photo (CA, corner softness, lamp hot spot, vignette, S-curve + lift + shoulder, noise with
 *              the legacy luma tent) + the new DOF / glow / lens of the Modern camera
 *   scanner <- FINISH_FS scan (depth blur via scannerBlur, depth falloff, levels, saturation 0.96, noise, streak)
 */
import type { CaptureSettings, FilmStock } from '../../model/types';
import { LEGACY_PHOTO, LEGACY_SCAN_NOISE_BASE, activeStamp, fallbackEnvInfo, gradeApplies, grainScale, scannerBlur, stampLines, wbTarget } from '../../model/capture';
import { INSTANT_BORDER, filmStampPlacement, stampTextHeight, type CaptureLayout } from '../../model/captureLayout';
import { mulberry32 } from '../../util/random';
import { kelvinRgb as lightKelvinRgb } from '../light';
import { NO_TONE_PARAMS, WHITE_EXPOSURE, type ToneCurve, type ToneParams } from './toneLut';
import { FORMAT_GRAIN, GRAIN_TEXELS_35MM } from './grain';
import { ADVANCE, glyphCodes } from './glyphs';
import {
  COARSEST_LEVEL, COPY, COPY_EDGE_LOSS, COPY_EDGE_MM, CORNER_SOFT_PX, DOF_RADIUS_W, DOF_REF_MM, GLOW_LEVELS, GLOW_NEAR, GLOW_WIDE, HALATION_AMOUNT,
  HALATION_NEAR, HALATION_TINT, HALATION_WIDE, PHONE_NR_SIGMA_MM, PHONE_NR_SIGMA_R, PHONE_SHARP_W, copyGenBlurMm, levelTexel, phoneNr,
} from './plan';

type V2 = [number, number];
type V3 = [number, number, number];
type V4 = [number, number, number, number];
type Rect = [number, number, number, number];

/** What the frame being captured looks like (all from the scene render; nothing here depends on the tile). */
export interface CaptureFrameInfo {
  /** Target px per canvas px. */
  scale: number;
  /** Canvas px per mm. */
  pxPerMm: number;
  /** Frame width in target px (the whole picture, not the tile). */
  frameW: number;
  /** Highest surface (mm above the table) and the card surface. */
  maxH: number;
  cardH: number;
  /** Classic projects: the photo lamp hot spot (1); rig: 0 (the rig's own falloff is physical). */
  lampFalloff: number;
  /** The rig's mood grade on display values (gradeRgb^(1/2.2)); classic 1. */
  finishWbS: readonly number[];
  /** Light direction (canvas space, towards the light), xy used for the lamp hot spot. */
  lightDir: readonly number[];
  /** [A4] RigGpu.sceneWhite: pre-M centre white (luminance 1, flash included). */
  sceneWhite: readonly number[];
  /** [A4] RigGpu.mWhite: sceneWhite after M (neutral under auto white balance). */
  mWhite: readonly number[];
  /** [A4] Classic project (no rig, no M): white balance through wbGains. */
  classic: boolean;
  /** [A5] Canvas px rects of the layout: the delivered frame (the rendered region) and the picture inside it. */
  frameRect?: readonly number[];
  imageRect?: readonly number[];
  /** [A5] The capture seed (grain offset, light leaks). */
  seed?: number;
  /**
   * A capture-less (old) file: model/capture.ts legacyLook (its stored vignette and grain). Gate P parity: the scan
   * vignette and a photo grain above 1 / noisePerGrain come from here (CP-04), and such a file keeps the old scan
   * levels (R3) and the old clean finish without dither (CP-07). Absent / null: a capture block (new cards).
   */
  legacy?: { mode: string; vignette: number; grain: number } | null;
}

export interface CaptureUniforms {
  curve: ToneCurve;
  /** [A5] Parameters of the film / instant / phone curves. */
  tone: ToneParams;
  /** Linear per-channel gain folded into the tone LUT (the mood grade). */
  grade: V3;
  /** 0 off; 1 the CoC gather from the linear 'lin' mips; 2 an old scan's depth blur (FINISH_FS disc, encoded: CP-03). */
  gather: number;
  ca: number;
  coc: V4;
  coc2: V4;
  /** [A6] Edge-aware smoothing (bilateral from the lin mips): strength, height step (mm) that blocks it, tap spacing (target px), lin lod. */
  edge: V4;
  /** [A6] Its range sigma (encoded). */
  edgeR: number;
  /** [A6] The util 'lin' alpha holds the height (mm) instead of the CoC (edge-aware smoothing without a gather). */
  linH: boolean;
  sharp: number;
  /** [A6] lin lod the unsharp mask blurs with (0: the scanner's half-res image; phone halos: 0.35 % of the width). */
  sharpLod: number;
  /** [A6] The phone ISP's sharpening: encoded luma, undershoot limited (false: linear per channel, the scanner's). */
  sharpEnc: boolean;
  glowAmt: number;
  /** Per pyramid level 1..GLOW_LEVELS: weight of that level in the glare (sums to glowAmt). */
  glowWeights: number[];
  /** [A5] Linear tint of the glare (1, 1, 1: lens glare; film halation red-orange). */
  glowTint: V3;
  vig: V4;
  vigG: number;
  lamp: V4;
  depthDark: number;
  wb: V3;
  mat: number[];
  satEnc: number;
  noise: V4;
  nShape: V4;
  nOff: V3;
  /** RND-120 camera noise: red and blue noise gain (x green), read / shot variance ratio b / a (0 = off), norm. */
  pg: V4;
  /** [A5] Texture grain (film grain, phone sensor noise): sd at mid-grey (encoded), grain texels per target px, lod, shadow clump weight. */
  fg: V4;
  /** [A5] Chroma of the grain: R-G ratio, B-G ratio, luma shape (1: k L (1 - L); 0: flat), shadow toe exposure (R5; 0 off). */
  fgC: V4;
  /** R7: instant development mottle: amplitude (encoded, x (1 - L)^2), cell (target px). 0: off. */
  mottle: V2;
  /** [A5] Light leaks: 3 x (centre xy in frame c units, sigma across, sigma along), 3 x (inward normal xy, amount, 0). */
  leakA: number[];
  leakB: number[];
  /** [A5] Film date stamp: anchor xy (frame px, bottom-right of the text box; rotated: its top-right), glyph height px, rotated 90 deg. */
  stamp: V4;
  /** chars, advance, intensity, 0. */
  stampB: V4;
  stampC: number[];
  /** [A5] Border paint outside the picture: encoded rgb, on. */
  border: V4;
  /** [A5] The picture inside the frame, frame target px (x0, y0, x1, y1): centre and aspect of vignette, lens and leaks. */
  imgRect: V4;
  dither: number;
  /** [A7] Photocopy: 0 off / 1 black and white / 2 colour copier, threshold t, half-width (noise averaging included), solid-area loss. */
  copy: V4;
  /** [A7] Pre-threshold noise sd (encoded), toner coverage noise sd, lin lod of the solid-area box, colour copier saturation. */
  copyB: V4;
  /** [A7] Blur radius (target px) added to every surface's CoC: the photocopy generation blur. */
  cocBase: number;
  /** Needs the util 'lin' image (gather, unsharp or glow input). */
  needsLin: boolean;
}

/** Modern camera noise: Noise 1.0 = luma sd 7.6/255 at mid-grey (design 1.1), chroma sd 6.5 % of luma (0.05-0.08). */
export const CAMERA_NOISE_SD = 7.6 / 255;
export const CAMERA_CHROMA_RATIO = 0.065;
/** Today's photo noise gain over the encoded luma L (FINISH_FS `mid`): 0.6 + 0.8 * (1 - 1.4 |L - 0.45|). */
const TENT = { base: 0.6, amp: 0.8, slope: 1.4, centre: 0.45 } as const;
const tentAt = (L: number) => TENT.base + TENT.amp * Math.max(0, 1 - TENT.slope * Math.abs(L - TENT.centre));
/** sd of (h1 + h2 - 1) and of (h - 0.5) for uniform h. */
const SD_TRI = 1 / Math.sqrt(6);
const SD_UNI = 1 / Math.sqrt(12);
/** Scanner unsharp gain per unit sharpening. */
const SHARPEN_GAIN = 1.5;
/** Scanner: light lost with depth below the glass (the retired FINISH_FS). */
const SCAN_DEPTH_DARK = 0.28;
const SCAN_STREAK = 0.006;
/** Today's scanner vignette (the legacy mirror's constant 0.1, FINISH_FS 0.25 * v). */
const SCAN_VIGNETTE = 0.1;
const IDENTITY: number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** Statistical noise sd -> amount of dither still needed (none once the noise itself dithers). */
function ditherFor(lumaSd: number): number {
  const lsb = 1 / 255;
  return 0.5 * lsb * (1 - Math.min(1, lumaSd / (0.5 * lsb)));
}

/**
 * Glare weights per pyramid level (1..GLOW_LEVELS) for a frame `frameW` target px wide: the near and the wide
 * Gaussian (design 1.1: 0.3 % and 1.5 % of the width) each spread over the levels whose blur matches it (log-normal
 * in the level sigma), scaled by its amount. Level l's sigma after the down13 / up9 chain ~ 0.75 * texel.
 */
export function glowWeights(glow: number, frameW: number): number[] {
  return partWeights([GLOW_NEAR, GLOW_WIDE].map((p) => ({ amount: p.amount * glow, sigmaW: p.sigmaW })), frameW);
}

/** Pyramid weights of glare parts (amount = linear fraction of all light, sigmaW = sigma / frame width). */
export function partWeights(parts: readonly { amount: number; sigmaW: number }[], frameW: number): number[] {
  const w = new Array<number>(GLOW_LEVELS).fill(0);
  for (const part of parts) {
    if (part.amount <= 0) continue;
    const sigma = Math.max(0.5, part.sigmaW * frameW);
    const k: number[] = [];
    for (let l = 1; l <= GLOW_LEVELS; l++) {
      const d = Math.log2((0.75 * levelTexel(l)) / sigma);
      k.push(Math.exp(-(d * d) / (2 * 0.6 * 0.6)));
    }
    const sum = k.reduce((a, b) => a + b, 0) || 1;
    for (let l = 0; l < GLOW_LEVELS; l++) w[l] += (part.amount * k[l]) / sum;
  }
  return w;
}

/**
 * [A5] Film stocks (design 1.3 [R12]): nominal grain k (sd = k L (1 - L), 0..255 units at a 1920 px wide frame, at
 * grain 0.5), print curve, saturation (linear), shadow clumps, colour grain. The stock's colour temperature lives
 * only in DEVICE_WB (no stock-made cast under 'Keep my mood').
 */
export const FILM_STOCKS: Record<FilmStock, { k: number; s: number; black: number; sat: number; mono: boolean; clump: number }> = {
  colour: { k: 35, s: 0.2, black: 0.012, sat: 1.05, mono: false, clump: 0.45 },
  tungsten: { k: 38, s: 0.2, black: 0.012, sat: 1.0, mono: false, clump: 0.45 },
  bw: { k: 45, s: 0.26, black: 0.008, sat: 1, mono: true, clump: 0.55 },
  highspeed: { k: 55, s: 0.14, black: 0.03, sat: 0.9, mono: false, clump: 0.6 },
  disposable: { k: 45, s: 0.3, black: 0.01, sat: 1.12, mono: false, clump: 0.5 },
  instant: { k: 12, s: 0.15, black: 0, sat: 0.85, mono: false, clump: 0 },
  toy: { k: 45, s: 0.22, black: 0.01, sat: 1.1, mono: false, clump: 0.5 },
};
/**
 * Colour grain (ref 19 colour-neg: luma HP 15-19, chroma 2-5; critic F2: 20-30 % of the luma, B-G > R-G): R-G 21 %,
 * B-G 28 % of the luma sd (measured on the render = the setting: flat grey at 1920, r2 patch hpRG / hpL).
 */
export const FILM_CHROMA: readonly [number, number] = [0.21, 0.28];
/**
 * R5: film grain's shadow toe, as a pre-tone linear exposure: below it the grain fades as q (2 - q), q = Y / toe
 * (thin negative, few developed grains). Mid-grey (Y about 0.2) keeps the full grain (F1, F1b). Calibrated on the
 * ground-truth film refs of references/19 (HP5 rink: HP 9.2 at luma 52; Neopan 1600: 3.1 at luma 16-31): the steps
 * card's darkest band (luma about 59) went from HP 23 to the measured value in the fixer hand-off.
 */
export const FILM_GRAIN_TOE = 0.15;
/**
 * R7: instant film's development mottle (the reagent spreads unevenly): a smooth two-octave blotch pattern on the
 * encoded print, strongest in the dark (x (1 - L)^2), cell = cellW x the picture width. Ground truth: ref 21
 * sx70-film-black-frame-blue-cast's dark areas read luma sd 2.6-3.1 (HP 0.7-1.1) at 841 px; the flat dark window
 * around a card read sd 0.30 before (critic R7).
 */
export const INSTANT_MOTTLE = { amount: 0.06, cellW: 0.06 } as const;
/** Panchromatic B&W film (a little more red-sensitive than the eye). */
export const BW_WEIGHTS: V3 = [0.3, 0.6, 0.1];
/**
 * [A5] k is defined like the references' (ref 19 NOTES): the HIGH-PASS sd (pixel minus its 5 x 5 box mean) of the
 * luma at 1920 px. The texture grain's HP sd at lod 0 is GRAIN_CAL^-1 of fg.x (the 5 x 5 high-pass removes the
 * clumps' low frequencies; bilinear sampling): measured on the render (harness scene=capture card=steps ptex=0
 * scale=1.28, r2 hpcurve: Highspeed / Colour / B&W 155 / 50.3 / 71.5 at GRAIN_CAL 1.88 = 1.12-1.15 x nominal).
 */
export const GRAIN_CAL = 1.66;
/** [A5] Film vignette per unit (Flash snapshot 0.6 + the flash's own falloff: about -0.8 EV in the corners). */
export const FILM_VIG = 0.8;
/** [A5] Date-stamp LED: linear emission of the core (#FF7A1A) and its glow. */
export const STAMP_INTENSITY = 1.4;
/** [A6] Phone sensor noise: luma sd at mid-grey (encoded) = base + perLowLight * lowLight; chroma ratios; blotch size. */
export const PHONE_NOISE = { base: 0.4 / 255, perLowLight: 2.2 / 255, chroma: [0.5, 0.6] as const, texelsPer1920: 0.7, texelsDim: 0.2 } as const;

/** RND-120: read noise over shot noise, b / a in the raw model var = a y + b (linear signal y). */
export const CAMERA_READ_RATIO = 0.02;
/** Darkest linear signal the noise curve is taken at (below it the encoded slope runs away). */
export const CAMERA_NOISE_FLOOR = 0.004;

/** Encoded noise sd (arbitrary units) at encoded luma L: sqrt(a y + b) through the slope of the 1 / 2.2 encode. */
export function cameraNoiseCurve(L: number): number {
  const y = Math.max(Math.pow(Math.max(L, 0), 2.2), CAMERA_NOISE_FLOOR);
  return Math.sqrt(y + CAMERA_READ_RATIO) * Math.pow(y, -0.5455);
}

/**
 * [R, B channel gain, b / a, norm] of the camera noise. The channel gains are what the raw white balance multiplies
 * each channel by (the scene white's cast): shot noise grows with sqrt(gain), so blue is noisiest under lamp light.
 * norm makes the sd at mid-grey equal the Noise control's (CAMERA_NOISE_SD).
 */
export function cameraNoise(sceneWhite: ArrayLike<number>): V4 {
  const gain = (i: number) => Math.sqrt(Math.min(3, Math.max(0.5, Math.max(sceneWhite[1], 1e-4) / Math.max(sceneWhite[i], 1e-4))));
  return [gain(0), gain(2), CAMERA_READ_RATIO, 1 / cameraNoiseCurve(0.5)];
}

const LUMA_W: V3 = [0.2126, 0.7152, 0.0722];
/** Saturation s in linear light (mat3, column-major as GL expects). */
function satMat(s: number): number[] {
  const m: number[] = [];
  for (let col = 0; col < 3; col++) for (let row = 0; row < 3; row++) m.push((row === col ? s : 0) + (1 - s) * LUMA_W[col]);
  return m;
}
/** All three outputs = w . rgb. */
function monoMat(w: V3): number[] {
  const m: number[] = [];
  for (let col = 0; col < 3; col++) for (let row = 0; row < 3; row++) m.push(w[col]);
  return m;
}

/** [A5] 1..3 light leaks of a seed, entering from the frame edges (frame c units: long side -1..1). */
export function lightLeaks(amount: number, seed: number, asp: readonly [number, number]): { a: number[]; b: number[] } {
  const a = new Array<number>(12).fill(0);
  const b = new Array<number>(12).fill(0);
  if (amount <= 0) return { a, b };
  const r = mulberry32((seed * 2654435761) ^ 0x1ea4);
  const n = 1 + Math.floor(r() * 2.6);
  for (let k = 0; k < n; k++) {
    const edge = Math.floor(r() * 4);
    const t = 0.15 + 0.7 * r();
    const [ax, ay] = asp;
    const P = edge === 0 ? [-ax, (2 * t - 1) * ay] : edge === 1 ? [ax, (2 * t - 1) * ay] : edge === 2 ? [(2 * t - 1) * ax, -ay] : [(2 * t - 1) * ax, ay];
    const N = edge === 0 ? [1, 0] : edge === 1 ? [-1, 0] : edge === 2 ? [0, 1] : [0, -1];
    a.splice(k * 4, 4, P[0], P[1], 0.12 + 0.22 * r(), 0.3 + 0.45 * r());
    b.splice(k * 4, 4, N[0], N[1], amount * (k === 0 ? 1 : 0.4 + 0.5 * r()), 0);
  }
  return { a, b };
}

const luma3 = (v: readonly number[]) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
const normLum = (v: readonly number[]): V3 => {
  const l = luma3(v);
  return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : [1, 1, 1];
};
/** Gains g with g * from ~ target, normalised so luma(g * from) = 1 (model/capture.ts wbGains). */
function relGain(target: readonly number[], from: readonly number[]): V3 {
  const g = [0, 1, 2].map((i) => target[i] / Math.max(from[i], 1e-6));
  const l = luma3(g.map((v, i) => v * from[i])) || 1;
  return [g[0] / l, g[1] / l, g[2] / l];
}

/**
 * [A4] [RV4] The ONE white-balance gain the capture applies (linear, before the matrix and the tone) and the grade
 * folded into the tone LUT (after the tone curve, as before A4):
 *  - classic (no M): wbGains(c, fallbackEnvInfo(sceneWhite)) -- photo-like modes keep 40 % of the lamp's cast,
 *    clean / scanner 100 % (today's looks); 'Like the real device' the device's own keep (scanner: neutral);
 *  - rig, 'Keep my mood' / 'Set by hand': 1 (M balanced the light) and the mood grade;
 *  - rig, 'Like the real device' (gradeApplies false): wbTarget(c, sceneWhite) relative to what M made of the
 *    scene white (neutral under auto), no grade ("the device decides the colour").
 * light.ts kelvinRgb is passed to wbTarget so DEVICE_WB.refK and the rig share one colour science.
 */
export function finishGains(c: CaptureSettings, fi: Pick<CaptureFrameInfo, 'sceneWhite' | 'mWhite' | 'classic' | 'finishWbS' | 'lightDir'>): { wb: V3; grade: V3 } {
  // (a candle-only room's white can have blue <= 0 in rec.709: keep it positive for the power laws of wbTarget)
  const sw = normLum(fi.sceneWhite.slice(0, 3).map((v) => Math.max(v, 1e-4)));
  if (fi.classic) {
    const env = fallbackEnvInfo(sw, c, [fi.lightDir[0], fi.lightDir[1], fi.lightDir[2]]);
    return { wb: relGain(wbTarget(c, sw, lightKelvinRgb) ?? env.moodWhite, sw), grade: [1, 1, 1] };
  }
  if (gradeApplies(c)) return { wb: [1, 1, 1], grade: fi.finishWbS.slice(0, 3).map((v) => Math.pow(Math.max(v, 0), 2.2)) as V3 };
  return { wb: relGain(wbTarget(c, sw, lightKelvinRgb) ?? [1, 1, 1], normLum(fi.mWhite)), grade: [1, 1, 1] };
}

export function captureUniforms(c: CaptureSettings, fi: CaptureFrameInfo): CaptureUniforms {
  const sq = Math.sqrt(Math.min(1, Math.max(0.05, fi.scale)));
  const pxPerMmT = fi.pxPerMm * fi.scale;
  const { wb, grade } = finishGains(c, fi);
  // the picture inside the frame, in frame target px (== the whole frame unless bordered: instant)
  const fr = fi.frameRect ?? [0, 0, fi.frameW / fi.scale, 0];
  const im = fi.imageRect ?? fr;
  const imgRect: V4 = fi.imageRect && fi.frameRect
    ? [(im[0] - fr[0]) * fi.scale, (im[1] - fr[1]) * fi.scale, (im[2] - fr[0]) * fi.scale, (im[3] - fr[1]) * fi.scale]
    : [0, 0, fi.frameW, 0];
  const imgW = imgRect[2] - imgRect[0];
  const u: CaptureUniforms = {
    curve: 'clean',
    tone: NO_TONE_PARAMS,
    grade,
    gather: 0,
    ca: 0,
    coc: [0, 0, 0, 1],
    coc2: [fi.maxH, fi.maxH, 0, pxPerMmT],
    edge: [0, 1, 1, 0],
    edgeR: 0.05,
    linH: false,
    sharp: 0,
    sharpLod: 0,
    sharpEnc: false,
    glowAmt: 0,
    glowWeights: new Array<number>(GLOW_LEVELS).fill(0),
    glowTint: [1, 1, 1],
    vig: [0, 0.5, 1.5, 1],
    vigG: 1,
    lamp: [0, 0, 0, 0],
    depthDark: 0,
    wb,
    mat: IDENTITY,
    satEnc: 1,
    noise: [0, 0, 0, 0],
    nShape: [1, 0, 1, 0.5],
    nOff: [3.1, 7.7, 9.9],
    pg: [1, 1, 0, 0],
    fg: [0, 1, 0, 0],
    fgC: [0, 0, 1, 0],
    mottle: [0, 1],
    leakA: new Array<number>(12).fill(0),
    leakB: new Array<number>(12).fill(0),
    stamp: [0, 0, 0, 0],
    stampB: [0, ADVANCE, 0, 0],
    stampC: new Array<number>(12).fill(0),
    border: [0, 0, 0, 0],
    imgRect,
    dither: 0,
    copy: [0, 0.5, 0.12, 0],
    copyB: [0, 0, 0, 1],
    cocBase: 0,
    needsLin: false,
  };
  let lumaSd = 0;
  if (c.mode === 'camera') {
    const cam = c.camera;
    u.curve = 'camera';
    // lens: today's CA (0.3 r^2 px at lens 0.3, scale 1) and corner softness (1.6 px), both per unit lens
    u.ca = cam.lens * fi.scale;
    const corner = CORNER_SOFT_PX * cam.lens * Math.max(fi.scale, 0.35);
    const dof = DOF_RADIUS_W * fi.frameW * cam.depthOfField;
    const focus = cam.focus === 'front' ? fi.maxH : cam.focus === 'card' ? fi.cardH : 0.5 * (fi.maxH + fi.cardH);
    u.coc = [0, 0, dof, DOF_REF_MM];
    u.coc2 = [focus, fi.maxH, corner, pxPerMmT];
    u.gather = dof > 0 || corner > 0 ? 1 : 0;
    u.glowWeights = glowWeights(cam.glow, fi.frameW);
    u.glowAmt = u.glowWeights.reduce((a, b) => a + b, 0);
    // today's photo: vignette in linear, the classic lamp hot spot, the partial white balance
    u.vig = [0.75 * cam.vignette, 0.3, 1.55, 1.4];
    u.vigG = 1;
    const ll = Math.hypot(fi.lightDir[0], fi.lightDir[1]) || 1;
    u.lamp = [(fi.lightDir[0] / ll) * 0.45, (fi.lightDir[1] / ll) * 0.45, 0.16 * (0.4 + cam.vignette), fi.lampFalloff];
    // noise: luma triangular + chroma uniform, gain over L = today's tent normalised at mid-grey. An old file's photo
    // grain maps to noise grain * noisePerGrain WITHOUT the 0..1 clamp of the noise control (CP-04: grain 1 = 1.13)
    const noise = fi.legacy && fi.legacy.mode === 'photo' ? fi.legacy.grain * LEGACY_PHOTO.noisePerGrain : cam.noise;
    const t5 = tentAt(0.5);
    const lsd = noise * CAMERA_NOISE_SD * sq;
    u.noise = [0, lsd / SD_TRI, (CAMERA_CHROMA_RATIO * lsd) / SD_UNI, 0];
    u.nShape = [TENT.base / t5, TENT.amp / t5, TENT.slope, TENT.centre];
    lumaSd = lsd;
    // RND-120: Poisson-Gaussian noise instead of the midtone tent (an old file keeps the tent: gate P)
    if (!fi.legacy) u.pg = cameraNoise(fi.sceneWhite);
  } else if (c.mode === 'scanner') {
    const s = c.scanner;
    const old = fi.legacy && fi.legacy.mode === 'scan' ? fi.legacy : null;
    // R3: a real flatbed's levels clip paper white (ref 19 hp-cream-card-clipped-white); an old file keeps the old
    // scan levels + shoulder (gate P), the photocopy keeps them too (its threshold is calibrated on them)
    u.curve = old || s.kind === 'photocopy' ? 'scanner' : 'scanClip';
    const b = scannerBlur(s.depthBlur);
    u.coc = [b.kMmPerMm, b.capMm, 0, 1];
    u.coc2 = [fi.maxH, fi.maxH, 0, pxPerMmT];
    // CP-03: an old file keeps FINISH_FS's depth blur (gather 2: a 12-tap disc of the full-res ENCODED scene, mixed
    // encoded, no lin pass); new cards gather in linear light (gather 1)
    u.gather = old ? 2 : 1;
    u.sharp = SHARPEN_GAIN * s.sharpening;
    u.depthDark = SCAN_DEPTH_DARK;
    // FINISH_FS: 0.25 * vignette * smoothstep(0.6, 1.5, r) on encoded values; an old file keeps its own (CP-04)
    u.vig = [0.25 * (old ? old.vignette : SCAN_VIGNETTE), 0.6, 1.5, 1];
    u.vigG = 2.2;
    u.satEnc = 0.96;
    const gs = (LEGACY_SCAN_NOISE_BASE + 0.03 * s.noise) * sq;
    u.noise = [gs, 0, 0.6 * gs, SCAN_STREAK];
    u.nOff = [1.7, 2.9, 4.3];
    lumaSd = gs * SD_UNI;
    if (s.kind === 'photocopy') lumaSd = photocopyUniforms(c, u, imgW, pxPerMmT);
  } else if (c.mode === 'film') {
    lumaSd = filmUniforms(c, fi, u, imgW);
  } else if (c.mode === 'phone') {
    lumaSd = phoneUniforms(c, u, imgW, pxPerMmT);
  } else {
    // clean (and, until their phases ship, nothing else reaches here: renderableCapture maps them)
    const v = c.mode === 'clean' ? c.clean.vignette : 0;
    const gr = c.mode === 'clean' ? c.clean.grain : 0;
    u.vig = [0.45 * v, 0.5, 1.5, 1];
    u.vigG = 2.2;
    const a = gr * 0.025 * sq;
    u.noise = [a, 0, 0, 0];
    lumaSd = a * SD_UNI;
  }
  // the curves that keep the shading of white paper (toneLut.ts whiteShoulder) get it a little darker
  if (u.curve === 'clean' || u.curve === 'camera' || u.curve === 'phone') u.wb = u.wb.map((v) => v * WHITE_EXPOSURE) as V3;
  // (CP-07) the retired FINISH_FS had no dither: an old (capture-less) file keeps its exact noise (gate P noise +-10 %)
  u.dither = fi.legacy ? 0 : ditherFor(lumaSd);
  u.needsLin = u.gather === 1 || u.sharp > 0 || u.glowAmt > 0 || u.edge[0] > 0;
  return u;
}

/** Grain texels per target px and its lod for a picture `imgW` target px wide (texels fixed to the film frame). */
function grainScaleFor(texelsPerFrame: number, imgW: number): { tpp: number; lod: number } {
  const tpp = texelsPerFrame / Math.max(1, imgW);
  return { tpp, lod: Math.log2(Math.max(tpp, 1e-6)) };
}

/** [A5] Film: stock curve, halation, vignette, grain, light leaks, date stamp, instant border. Returns the luma sd. */
function filmUniforms(c: CaptureSettings, fi: CaptureFrameInfo, u: CaptureUniforms, imgW: number): number {
  const f = c.film;
  const st = FILM_STOCKS[f.stock];
  u.curve = f.stock === 'instant' ? 'instant' : 'film';
  u.tone = { s: st.s, black: st.black, push: f.push, fade: f.fade, cross: f.crossProcess, lift: 0 };
  u.mat = st.mono ? monoMat(BW_WEIGHTS) : satMat(st.sat);
  const a = HALATION_AMOUNT * f.halation;
  u.glowWeights = partWeights([{ amount: HALATION_NEAR.share * a, sigmaW: HALATION_NEAR.sigmaW }, { amount: HALATION_WIDE.share * a, sigmaW: HALATION_WIDE.sigmaW }], imgW);
  u.glowAmt = u.glowWeights.reduce((x, y) => x + y, 0);
  u.glowTint = [...HALATION_TINT];
  u.vig = [FILM_VIG * f.vignette, 0.25, 1.35, 1.6];
  u.vigG = 1;
  // grain: sd = k L (1 - L) at 1920 px (k scaled by grainScale and x1.3 per push stop); texels fixed to the frame
  const k = st.k * grainScale(f.grain) * Math.pow(1.3, f.push);
  const g = grainScaleFor(GRAIN_TEXELS_35MM / FORMAT_GRAIN[f.format], imgW);
  const sd = (k * 0.25 * GRAIN_CAL) / 255;
  u.fg = [sd, g.tpp, g.lod, st.clump];
  // (the shadow toe is a negative's: the instant print is a positive whose shadows show mottle, not grain)
  const toe = f.stock === 'instant' ? 0 : FILM_GRAIN_TOE;
  u.fgC = st.mono ? [0, 0, 1, toe] : [FILM_CHROMA[0], FILM_CHROMA[1], 1, toe];
  // light leaks (seeded, frame c units: the picture's long side spans -1..1)
  const ir = u.imgRect;
  const ih = ir[3] - ir[1];
  if (ih > 0 && f.lightLeak > 0) {
    const m = Math.max(imgW, ih);
    const L = lightLeaks(f.lightLeak, fi.seed ?? 0, [imgW / m, ih / m]);
    u.leakA = L.a;
    u.leakB = L.b;
  }
  // date stamp (film date back): bottom-right of the picture; portrait: top-right reading upward (R8)
  const s = activeStamp(c);
  if (s && s.device === 'film' && fi.imageRect && fi.frameRect) {
    const lines = stampLines(s.stamp, 'film');
    const im = fi.imageRect as Rect;
    const pl = filmStampPlacement({ imageRect: im } as CaptureLayout);
    const w = im[2] - im[0];
    const h = im[3] - im[1];
    const hPx = stampTextHeight(pl.rotate90 ? [0, 0, h, w] : [0, 0, w, h], lines, pl.heightPx, ADVANCE) * fi.scale;
    const codes = glyphCodes(lines[0]).slice(0, 12);
    u.stamp = [(pl.x - fi.frameRect[0]) * fi.scale, (pl.y - fi.frameRect[1]) * fi.scale, hPx, pl.rotate90 ? 1 : 0];
    u.stampB = [codes.length, ADVANCE, STAMP_INTENSITY, 0];
    u.stampC = [...codes, ...new Array<number>(12 - codes.length).fill(0)];
  }
  if (f.stock === 'instant') {
    u.border = [INSTANT_BORDER[0], INSTANT_BORDER[1], INSTANT_BORDER[2], 1];
    u.mottle = [INSTANT_MOTTLE.amount, INSTANT_MOTTLE.cellW * imgW];
  }
  // luma sd on mid-grey after the texture's own sampling (for the dither)
  return sd / GRAIN_CAL;
}

/** [A6] Phone: tone mapping, bilateral noise reduction, halos, vignette, blotchy low-light noise. Returns the luma sd. */
function phoneUniforms(c: CaptureSettings, u: CaptureUniforms, imgW: number, pxPerMmT: number): number {
  const p = c.phone;
  u.curve = 'phone';
  u.tone = { s: 0.06 + 0.06 * p.processing, black: 0.004, push: 0, fade: 0, cross: 0, lift: 0.5 * p.processing + 0.3 * p.lowLight };
  u.mat = satMat(1 + 0.12 * p.processing);
  // noise reduction: bilateral of the lin mips, sigma_s 0.6 mm, sigma_r 0.06 at full strength (a dim room: wider)
  const nr = phoneNr(p.processing, p.lowLight);
  if (nr > 0) {
    const sigmaPx = PHONE_NR_SIGMA_MM * Math.max(nr, 0.25) * (1 + 0.5 * p.lowLight) * pxPerMmT;
    u.edge = [1, 0.35, sigmaPx, Math.max(0, Math.log2(sigmaPx / 1.5) - 1)];
    u.edgeR = PHONE_NR_SIGMA_R * nr;
    u.linH = true;
  }
  // halos: unsharp mask, radius 0.35 % of the width, amount 0.6 * processing
  u.sharp = 0.6 * p.processing;
  u.sharpLod = Math.max(0, Math.log2(PHONE_SHARP_W * imgW) - 1);
  u.sharpEnc = true;
  u.vig = [0.6 * p.vignette, 0.3, 1.45, 1.5];
  u.vigG = 1;
  // sensor noise left after the phone's own noise reduction: soft grains, with less colour than brightness (real phones: REALISM_GAPS.md G6)
  const sd = PHONE_NOISE.base + PHONE_NOISE.perLowLight * p.lowLight;
  const g = grainScaleFor((PHONE_NOISE.texelsPer1920 + (PHONE_NOISE.texelsDim - PHONE_NOISE.texelsPer1920) * p.lowLight) * 1920, imgW);
  u.fg = [sd * GRAIN_CAL, g.tpp, g.lod, 0];
  u.fgC = [PHONE_NOISE.chroma[0], PHONE_NOISE.chroma[1], 0.5, 0];
  return sd;
}

/**
 * [A7] Photocopy (design 1.9; plan.ts COPY): the scanner chain (copier lamp, depth blur, sharpening) feeding a
 * threshold on the encoded luma (colour copier: per channel, after saturation 1.25) with a pre-threshold perturbation
 * from the grain texture at COPY.cellMm per texel, toner #151515 on paper white 254, toner coverage noise, the
 * solid-area edge effect, and per generation x1.15 contrast + 0.05 mm blur. Specks and drum streaks: the marks pass.
 * The texture's mips average sub-pixel cells (the viewport): the averaged-out variance widens the threshold instead,
 * so the mean coverage of a mid-tone is the same at every zoom. Returns the luma sd (dither).
 */
function photocopyUniforms(c: CaptureSettings, u: CaptureUniforms, imgW: number, pxPerMmT: number): number {
  const s = c.scanner;
  const colour = s.copier === 'colour';
  const k = Math.pow(COPY.contrastPerGen, s.generations - 1);
  const w = (colour ? COPY.wColour : COPY.w) / k;
  const g = grainScaleFor(imgW / (COPY.cellMm * Math.max(pxPerMmT, 1e-6)), imgW);
  const kept = Math.min(1, Math.pow(2, -Math.max(0, g.lod)));
  const nsd = COPY.noiseSd * kept;
  // smoothstep(t - w, t + w) ~ a CDF of variance w^2 / 5: add the variance the mips averaged away
  const wEff = Math.sqrt(w * w + 5 * COPY.noiseSd * COPY.noiseSd * (1 - kept * kept));
  const edgeLod = Math.min(COARSEST_LEVEL, Math.max(0, Math.log2(COPY_EDGE_MM * pxPerMmT) - 1));
  u.copy = [colour ? 2 : 1, COPY.t0 + COPY.tPerToner * s.toner, wEff, COPY_EDGE_LOSS];
  u.copyB = [nsd, COPY.coverSd * kept, edgeLod, colour ? COPY.satColour : 1];
  u.fg = [0, g.tpp, Math.max(0, g.lod), 0];
  u.cocBase = 2 * copyGenBlurMm(s.generations) * pxPerMmT;
  u.gather = 1;
  // (a copier has no unsharp mask: its overshoot, thresholded, drew a second line along every edge)
  u.sharp = 0;
  u.noise = [0, 0, 0, 0];
  u.satEnc = 1;
  return nsd;
}

/** Stable key of everything the capture passes read (capture-only edits re-run only them). */
export function captureUniformsKey(u: CaptureUniforms): string {
  const r = (x: number) => (Math.round(x * 1e6) / 1e6).toString();
  const t = u.tone;
  return [
    u.curve, t.s, t.black, t.push, t.fade, t.cross, t.lift, ...u.grade, u.gather, u.ca, ...u.coc, ...u.coc2, ...u.edge, u.edgeR, u.linH ? 1 : 0,
    u.sharp, u.sharpLod, u.sharpEnc ? 1 : 0, u.glowAmt, ...u.glowWeights, ...u.glowTint, ...u.vig, u.vigG, ...u.lamp, u.depthDark, ...u.wb, ...u.mat, u.satEnc,
    ...u.noise, ...u.nShape, ...u.nOff, ...u.pg, ...u.fg, ...u.fgC, ...u.mottle, ...u.leakA, ...u.leakB, ...u.stamp, ...u.stampB, ...u.stampC, ...u.border, ...u.imgRect, u.dither,
    ...u.copy, ...u.copyB, u.cocBase,
  ]
    .map((x) => (typeof x === 'number' ? r(x) : x))
    .join(',');
}

/** The tile-independent parts the plan's reach needs (exported for tests). */
export function cameraCornerPx(lens: number, scale: number): number {
  return CORNER_SOFT_PX * lens * Math.max(scale, 0.35);
}
