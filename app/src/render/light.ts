/**
 * Lighting setup: project lighting -> LightInfo + RigGpu (CONTRACT v1 section 6). OWNER: LIGHTS
 * (ENVIRONMENT extends: env hookup, grade).
 *
 * Two paths, ONE shader path:
 *  - classic (no project.lighting.rig: old projects, harness rig=0): legacyRig, an exactly equivalent
 *    1-light rig of the old single lamp (old lightColor / ambientColor / lightNorm / finish white balance);
 *  - rig: the main light + up to 3 fills, each a blackbody of its Kelvin (Krystek + Bradford), seeded
 *    colour / intensity jitter, finite distance with inverse-square falloff, tempered only where the flat-white
 *    luminance range over the card would pass the main light's cap (model/scene.ts falloffCap), the photographer's soft near-edge shade (photo finish),
 *    the camera white balance and the exposure folded into the light colours on the CPU. A flat,
 *    unshadowed paper at the card centre reproduces its albedo (lightNorm promise).
 *  - ENVIRONMENT (opts.env, a rig in a baked room): the room's SH9 is the ambient's colour and
 *    direction, envOn / shRefl switch the shaders to the baked room's reflections, the scan finish
 *    gets the orthographic scanner camera; every rig gets the mood grade (gradeRgb) in the finish.
 *  - CAPTURE [A4] (what the project's RENDERED capture asks for: captureLighting): the scanner / copier lamp
 *    replaces the room, a hand-held capture (camera, phone, film, ...) has the photographer, and an on-camera
 *    flash is one more light (classic: light 2; rig: replaces the dimmest fill when 4 are on [RV8]), taking
 *    shadow slot B. M stays the mood / manual matrix (auto-neutral at the card centre, flash included); the
 *    device white balance is NOT folded into M: RigGpu.sceneWhite / mWhite let the capture pass apply it as
 *    linear gains (capture/uniforms.ts finishGains), so a film-stock switch never re-renders the scene.
 *
 * Canvas space: x right, y DOWN, z up (mm). Azimuth 0 = light from the right, 90 = from the top.
 */
import type { CaptureMode, CaptureSettings, EnvironmentId, LightKind, Lighting, Project } from '../model/types';
import type { EnvAmbient, LightInfo, RigGpu } from './contracts';
import { AUTHOR_KEY_AZ, FAR_MM, LIGHT_KINDS, LIGHT_KIND_ORDER, environmentMeta } from '../model/sceneData';
import { envYawDeg, falloffCap, lightSourceTan } from '../model/scene';
import { getPaperType } from '../model/papers';
import { hash01 } from './util';
import { captureLighting, type CaptureLightingRequest } from '../model/capture';
import { renderedCapture } from './capture/caps';

// =====================================================================================================
// what the capture asks of the lights [A4]
// =====================================================================================================

/** Captures held by a person above the card (the photographer's soft shade): the legacy 'photo' family. */
const HANDHELD: ReadonlySet<CaptureMode> = new Set<CaptureMode>(['camera', 'phone', 'film', 'vhs', 'crt', 'antique']);

/** RigGpu.emit alpha of the camera flash: no LIGHT_KINDS entry, so the room bake paints it as a plain disc and never links it. */
export const FLASH_KIND_INDEX = LIGHT_KIND_ORDER.length;

export interface CaptureLightRole {
  /** The capture's own lamp replaces the room's lights (flatbed scanner / copier). */
  lamp: 'scanner' | 'copier' | null;
  /** Flat light (90s computer art, captureLighting 'flat'): even ambient from everywhere, no lamp, no shadow. Absent = off. */
  flat?: true;
  /** The photographer's soft shade from the near edge (hand-held captures; rig projects only). */
  photographer: boolean;
  /** On-camera flash (captureLighting().cameraFlash). */
  flash: CaptureLightingRequest['cameraFlash'];
}

/** What a capture asks of the lights (pure in c). */
export function captureLightRole(c: CaptureSettings): CaptureLightRole {
  const req = captureLighting(c);
  const lamp = req.replaceWith === 'scanner-lamp' ? 'scanner' : req.replaceWith === 'copier-lamp' ? 'copier' : null;
  if (req.replaceWith === 'flat') return { lamp: null, flat: true, photographer: false, flash: null };
  return { lamp, photographer: lamp === null && HANDHELD.has(c.mode), flash: lamp ? null : req.cameraFlash };
}

/** The light role of the capture a project is DRAWN with (renderedCapture: unshipped features fall back). */
export function lightRoleOf(project: Pick<Project, 'finish'>): CaptureLightRole {
  return captureLightRole(renderedCapture(project));
}

/** Value key of a role (computeLight memo, Renderer scene key). */
export function lightRoleKey(r: CaptureLightRole): string {
  const f = r.flash;
  return `${r.lamp ?? (r.flat ? 'flat' : '-')}|${r.photographer ? 1 : 0}|${f ? `${f.kelvin},${f.sizeMm},${f.intensity},${f.offsetMm}` : '-'}`;
}

/**
 * Canvas-mm position of the on-camera flash: the camera above the card centre (Renderer cameraFor: 1.4 x the
 * card diagonal up) moved offsetMm toward screen-up (-y), so its hard shadows fall just below the pieces (C5).
 */
export function flashPosMm(project: Project, offsetMm: number): V3 {
  const pxPerMm = project.canvas.dpi / 25.4;
  const W = project.canvas.widthPx / pxPerMm;
  const H = project.canvas.heightPx / pxPerMm;
  return [W / 2, H / 2 - offsetMm, 1.4 * Math.hypot(W, H)];
}

/** Shadow penumbra slope of a source of size sizeMm at distance D (>= 0.02: the shader's hardest edge). */
const penumbraOf = (sizeMm: number, D: number) => Math.max(0.02, sizeMm / (2 * Math.max(D, 1)));
/** Highlight half-angle (rad) and glow k of the flash in glossy paper: a small hard disc. */
const FLASH_SHAPE = { half: 0.03, glowK: 12 } as const;

// =====================================================================================================
// classic single lamp (unchanged)
// =====================================================================================================

/** Effective lighting: a flatbed scanner (or copier) replaces the room light with its own lamp. */
export function effectiveLighting(project: Project): Lighting {
  const l = project.lighting;
  const role = lightRoleOf(project);
  // flat light: the lamp is off and straight overhead, the ambient alone lights the card
  if (role.flat) return { azimuthDeg: 90, elevationDeg: 90, intensity: 0, ambient: 1, warmth: 0, softness: 1 };
  if (role.lamp) {
    // Scanner lamp: a bar sweeping under the glass. Light comes from one side of the bar
    // (screen top), fairly steep, quite soft, neutral-cool white.
    return { azimuthDeg: 90, elevationDeg: 58, intensity: 1, ambient: 0.62, warmth: -0.08, softness: 0.4 };
  }
  return l;
}

export function lightColor(warmth: number): [number, number, number] {
  const w = Math.max(-1, Math.min(1, warmth));
  // tungsten-ish at +1, overcast/sky at -1 (linear RGB, roughly unit luminance)
  if (w >= 0) return [1 + 0.1 * w, 1 - 0.04 * w, 1 - 0.3 * w];
  const c = -w;
  return [1 - 0.16 * c, 1 - 0.03 * c, 1 + 0.2 * c];
}

/** Ambient (fill) colour: slightly cooler than the key light, like a room. */
export function ambientColor(warmth: number): [number, number, number] {
  const c = lightColor(-warmth * 0.35);
  return c;
}

/**
 * Normalisation so that a flat, unshadowed surface reproduces its albedo exactly
 * (users pick colours; lighting should only add relief and shadow).
 */
export function lightNorm(li: LightInfo): number {
  return 1 / Math.max(0.05, li.ambient + li.intensity * li.dir[2]);
}

/** Fraction of the light on a flat surface that comes from the key light (what a shadow removes). */
export function directFraction(li: LightInfo): number {
  const d = li.intensity * li.dir[2];
  return d / Math.max(0.05, li.ambient + d);
}

/**
 * How much of the lamp's light a cast shadow removes (R-01). The rig's shadow tint already holds the lamp's share of the light, so
 * an opaque sheet removes all of it; the style's shadow strength is only a +-20 % artistic trim (0 still turns the shadow off).
 */
export function castShadowStrength(styleStrength: number, opacity = 1): number {
  const s = clamp(styleStrength, 0, 1);
  return s <= 0.001 ? 0 : (0.8 + 0.2 * s) * opacity;
}
/** The style's shadow softness as a +-20 % trim of the penumbra, whose width belongs to the light (R-02). */
export function castShadowSoftTrim(styleSoftness: number): number {
  return 0.8 + 0.2 * clamp(styleSoftness, 0, 2);
}

/**
 * (R-11) No glued piece lies perfectly flat: a seeded tilt of |N(0, 1 degree)|, at most 3, in any direction, as a slope for the
 * shading normal. It gives equal sheets slightly different tones. keep = 0 (beyond-human skill): dead flat.
 */
export function pieceTilt(seed: number | string, key: string, keep = 1): [number, number] {
  const u = Math.max(1e-6, hash01(seed, key, 'tilt'));
  const n = Math.abs(Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * hash01(seed, key, 'tilt2')));
  const s = Math.tan((Math.min(n, 3) * keep * Math.PI) / 180);
  const a = 2 * Math.PI * hash01(seed, key, 'tilta');
  return [s * Math.cos(a), s * Math.sin(a)];
}

/** Unit vector towards a light at azimuth / elevation (degrees; elevation clamped 5..90). */
function lightDir(azimuthDeg: number, elevationDeg: number): V3 {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (Math.max(5, Math.min(90, elevationDeg)) * Math.PI) / 180;
  return [Math.cos(el) * Math.cos(az), -Math.cos(el) * Math.sin(az), Math.sin(el)];
}

/** The old computeLight: the single lamp of a Lighting (no rig). */
function classicLight(l: Lighting): LightInfo {
  return {
    dir: lightDir(l.azimuthDeg, l.elevationDeg),
    color: lightColor(l.warmth),
    ambient: Math.max(0, l.ambient),
    intensity: Math.max(0, l.intensity),
    softness: Math.max(0, Math.min(1, l.softness)),
  };
}

// =====================================================================================================
// colour science (linear rec.709; row-major 3x3)
// =====================================================================================================

type V3 = [number, number, number];
const XYZ2RGB = [3.2404542, -1.5371385, -0.4985314, -0.969266, 1.8760108, 0.041556, 0.0556434, -0.2040259, 1.0572252];
const RGB2XYZ = [0.4124564, 0.3575761, 0.1804375, 0.2126729, 0.7151522, 0.072175, 0.0193339, 0.119192, 0.9503041];
const BRAD = [0.8951, 0.2664, -0.1614, -0.7502, 1.7135, 0.0367, 0.0389, -0.0685, 1.0296];
const BRAD_I = [0.9869929, -0.1470543, 0.1599627, 0.4323053, 0.5183603, 0.0492912, -0.0085287, 0.0400428, 0.9684867];
const D65: V3 = [0.95047, 1, 1.08883];

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const mv = (m: number[], v: readonly number[]): V3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
function mm(a: number[], b: number[]): number[] {
  const o = new Array<number>(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return o;
}
const diag = (g: readonly number[]) => [g[0], 0, 0, 0, g[1], 0, 0, 0, g[2]];
/** Luminance with the shaders' luma weights. */
const lum = (v: readonly number[]) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
const scale3 = (v: readonly number[], s: number): V3 => [v[0] * s, v[1] * s, v[2] * s];
const add3 = (a: readonly number[], b: readonly number[]): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Planckian locus, Krystek 1985 (1000..15000 K), XYZ with Y = 1. */
function planckXYZ(T: number): V3 {
  T = clamp(T, 1000, 15000);
  const u = (0.860117757 + 1.54118254e-4 * T + 1.28641212e-7 * T * T) / (1 + 8.42420235e-4 * T + 7.08145163e-7 * T * T);
  const v = (0.317398726 + 4.22806245e-5 * T + 4.20481691e-8 * T * T) / (1 - 2.89741816e-5 * T + 1.61456053e-7 * T * T);
  const d = 2 * u - 8 * v + 4;
  const x = (3 * u) / d;
  const y = (2 * v) / d;
  return [x / y, 1, (1 - x - y) / y];
}
const LMS_D65 = mv(BRAD, D65);
const LMS_P65 = mv(BRAD, planckXYZ(6504));

/** Light of a blackbody at T K, XYZ (Y ~ 1), pre-adapted so that 6504 K is exactly D65 (= neutral). */
export function kelvinXYZ(T: number): V3 {
  const l = mv(BRAD, planckXYZ(T));
  return mv(BRAD_I, [(l[0] * LMS_D65[0]) / LMS_P65[0], (l[1] * LMS_D65[1]) / LMS_P65[1], (l[2] * LMS_D65[2]) / LMS_P65[2]]);
}

/**
 * Camera white balance as a linear-rec.709 3x3 (row-major): partial von Kries in Bradford LMS,
 * geometric in `keep`. keep 0: the scene white (whiteXYZ) maps exactly to D65 (always used with 0).
 */
export function cameraMatrix(whiteXYZ: readonly number[], keep: number): number[] {
  const y = Math.abs(whiteXYZ[1]) > 1e-9 ? whiteXYZ[1] : 1;
  const lw = mv(BRAD, [whiteXYZ[0] / y, 1, whiteXYZ[2] / y]);
  const g = [0, 1, 2].map((i) => LMS_D65[i] / (Math.pow(Math.max(lw[i], 1e-6), 1 - keep) * Math.pow(LMS_D65[i], keep)));
  return mm(XYZ2RGB, mm(BRAD_I, mm(diag(g), mm(BRAD, RGB2XYZ))));
}

/** Light of a blackbody at K kelvin: linear rec.709, luminance 1, 6504 K = (1, 1, 1). (Blue < 0 below ~1900 K.) */
export function kelvinRgb(K: number): [number, number, number] {
  const v = mv(XYZ2RGB, kelvinXYZ(K));
  return scale3(v, 1 / lum(v));
}

/** Folded polynomial SH9 (27 floats) at unit normal n, as the shader's shIrr. */
function shEval(sh: ArrayLike<number>, n: readonly number[]): V3 {
  const b = [1, n[1], n[2], n[0], n[0] * n[1], n[1] * n[2], 3 * n[2] * n[2] - 1, n[0] * n[2], n[0] * n[0] - n[1] * n[1]];
  const e: V3 = [0, 0, 0];
  for (let i = 0; i < 9; i++) for (let c = 0; c < 3; c++) e[c] += sh[i * 3 + c] * b[i];
  for (let c = 0; c < 3; c++) e[c] = Math.max(e[c], sh[c] * 0.05);
  return e;
}

// =====================================================================================================
// the rig
// =====================================================================================================

/** Transmission (real see-through copy) only for sheets with T >= this (tissue, vellum, newspaper, parchment). */
export { TRANSMIT_MIN_T } from '../model/papers';

interface RigLightIn {
  id: string;
  kind: LightKind;
  K: number;
  az: number;
  el: number;
  soft: number;
  I: number;
  D: number;
  /** no seeded jitter (the scanner lamp, the flash) */
  exact?: boolean;
  /** [A4] the on-camera flash: source radius a (mm), own penumbra, true inverse-square (tau 1), shape FLASH_SHAPE */
  flash?: { aMm: number; penumbra: number };
}

/** Ambient dome (folded SH9) of a room until the environment bake supplies its own: c0 = 0.55 A, c2 = 0.45 A. */
/**
 * Unused light slots (n..3): a black light straight overhead. rigLight (shaders/rig.ts) runs all four
 * slots without a break (straight-line code compiles faster on ANGLE / D3D11); a black light adds
 * exactly 0, and these values keep every term finite (all-zero slots would give 0 * inf = NaN).
 */
function padLights(n: number, pos: Float32Array, col: Float32Array, fall: Float32Array, shape: Float32Array): void {
  for (let i = n; i < 4; i++) {
    pos.set([0, 0, 1, 0], i * 4);
    col.set([0, 0, 0, 1], i * 4);
    fall.set([1, 0, 1, 0], i * 4);
    shape.set([0.1, 9, 0, 1], i * 4);
  }
}

function domeSh(rgbA: readonly number[]): Float32Array {
  const sh = new Float32Array(27);
  for (let c = 0; c < 3; c++) {
    sh[c] = 0.55 * Math.max(0, rgbA[c]);
    sh[6 + c] = 0.45 * Math.max(0, rgbA[c]);
  }
  return sh;
}

/**
 * Share of the room's ambient that is the main light itself, bounced off the walls. The baked room leaves the main light's own
 * element out (the rig lights the card with it), and with it this bounce: without it a warm lamp left lilac shadows on cream paper.
 */
export const KEY_BOUNCE = 0.7;
/** The ambient SH with KEY_BOUNCE of it in the main light's colour; the luminance in every direction is unchanged. */
export function withKeyBounce(sh: ArrayLike<number>, keyK: number): Float32Array {
  const kc = kelvinRgb(keyK).map((v) => Math.max(0, v)); // (blue < 0 below ~1900 K: the lights clip it too)
  const kl = Math.max(lum(kc), 1e-6);
  const out = new Float32Array(27);
  for (let i = 0; i < 9; i++) {
    const y = lum([sh[i * 3], sh[i * 3 + 1], sh[i * 3 + 2]]);
    for (let c = 0; c < 3; c++) out[i * 3 + c] = (1 - KEY_BOUNCE) * sh[i * 3 + c] + (KEY_BOUNCE * y * kc[c]) / kl;
  }
  return out;
}

/** Folded SH9 of light that is the same from every direction (flat light): no normal is lit differently from another. */
function evenSh(rgbA: readonly number[]): Float32Array {
  const sh = new Float32Array(27);
  for (let c = 0; c < 3; c++) sh[c] = Math.max(0, rgbA[c]);
  return sh;
}

/**
 * The exact classic mapping of the old single lamp (CONTRACT v1 section 6, brief LIGHTS 3.3). Old
 * projects (no rig) render through it unchanged; scan finish uses the old scanner lamp.
 * [A4] A capture's on-camera flash is light 2 (inverse-square from the flash position, tau 1) with
 * flat irradiance flash.intensity x the lamp + ambient at the centre; lightNorm is renormalised over all
 * three, so a flat white sheet at the centre still shows its albedo. The flash takes shadow slot B.
 */
export function legacyRig(project: Project): RigGpu {
  const l = effectiveLighting(project);
  const li = classicLight(l);
  const amb = ambientColor(l.warmth);
  const { flash, flat: flatLight } = lightRoleOf(project);
  const L = li.dir;
  const Lz = L[2];
  const Lz2 = li.intensity * Lz;
  // the flash: flat irradiance (luminance) at the centre = intensity x the classic total (ambient + lamp)
  const Ef = flash ? flash.intensity * Math.max(0.05, li.ambient + Lz2) : 0;
  const ln = 1 / Math.max(0.05, li.ambient + Lz2 + Ef);
  const soft = li.softness;
  const pos = new Float32Array(16);
  const col = new Float32Array(16);
  const fall = new Float32Array(16);
  const shape = new Float32Array(16);
  const emit = new Float32Array(16);
  pos.set([L[0], L[1], L[2], 0]);
  col.set([li.color[0] * li.intensity * Lz * ln, li.color[1] * li.intensity * Lz * ln, li.color[2] * li.intensity * Lz * ln, 1 / (Lz * ln)]);
  fall.set([1, 0, 1 / Lz, 0]);
  shape.set([0.1 + 0.3 * soft, 9 - 5 * soft, 0, 1]);
  emit.set([li.color[0] * li.intensity, li.color[1] * li.intensity, li.color[2] * li.intensity, LIGHT_KIND_ORDER.indexOf('lamp')]);
  const fc = flash ? kelvinRgb(flash.kelvin) : ([0, 0, 0] as V3);
  let n = 1;
  let fD = 1;
  if (flash) {
    const C = cardCentreMm(project);
    const P = flashPosMm(project, flash.offsetMm);
    const v = [P[0] - C[0], P[1] - C[1], P[2] - C[2]];
    fD = Math.hypot(v[0], v[1], v[2]);
    const lzF = v[2] / fD;
    const a = flash.sizeMm / 2;
    pos.set([P[0], P[1], P[2], 1], 4);
    col.set([fc[0] * Ef * ln, fc[1] * Ef * ln, fc[2] * Ef * ln, 1 / (lzF * ln)], 4);
    fall.set([fD * fD + a * a, a * a, 1 / lzF, 1], 4);
    shape.set([FLASH_SHAPE.half, FLASH_SHAPE.glowK, 0, 1], 4);
    emit.set([(fc[0] * Ef) / lzF, (fc[1] * Ef) / lzF, (fc[2] * Ef) / lzF, FLASH_KIND_INDEX], 4);
    n = 2;
  }
  padLights(n, pos, col, fall, shape);
  const sh = (flatLight ? evenSh : domeSh)(scale3(amb, li.ambient * ln));
  const tint = new Float32Array(6);
  const tot = (c: number) => Math.max(1e-3, amb[c] * li.ambient + li.color[c] * Lz2 + fc[c] * Ef);
  for (let c = 0; c < 3; c++) tint[c] = (li.color[c] * Lz2) / tot(c);
  const sPos = new Float32Array(8);
  sPos.set([L[0], L[1], L[2], 0]);
  const sPar = new Float32Array(8);
  sPar[0] = sPar[1] = 0.06 + 0.26 * soft;
  if (flash) {
    sPos.set(pos.subarray(4, 8), 4);
    sPar[4] = sPar[5] = penumbraOf(flash.sizeMm, fD);
    for (let c = 0; c < 3; c++) tint[3 + c] = clamp((fc[c] * Ef) / tot(c), 0, 1);
  }
  // photo finish: the old camera white balance keeps 40 % of the lamp's cast (reference value: the capture pass
  // applies the same through wbGains(fallbackEnvInfo(sceneWhite)), capture/uniforms.ts finishGains)
  let finishWb: [number, number, number] = [1, 1, 1];
  if (lightRoleOf(project).photographer) {
    const wb = lightColor(l.warmth).map((c) => Math.pow(c, -0.6));
    const wl = lum(wb);
    finishWb = [wb[0] / wl, wb[1] / wl, wb[2] / wl];
  }
  // [RV4] the classic scene white: the lamp's colour only (today's u_wb basis), mixed with the flash when one is on
  const lc = normLum3(li.color);
  const sceneWhite = flash ? normLum3(add3(scale3(lc, Lz2), scale3(fc, Ef))) : lc;
  return {
    n,
    pos,
    col,
    fall,
    shape,
    sh,
    occ: [0, 0, 0, 0],
    roomWin: flatLight ? 0 : 1,
    envGain: 1,
    emit,
    envM: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
    lumEc: lum(add3(add3(scale3(amb, li.ambient), scale3(li.color, Lz2)), scale3(fc, Ef))) * ln,
    shRefl: 0,
    envOn: 0,
    envId: 'plain',
    envYawRad: 0,
    shadow: { n: flash ? 2 : 1, pos: sPos, par: sPar, tint },
    finishWb,
    finishWbS: [1, 1, 1],
    lampFalloff: flatLight ? 0 : 1,
    orthoCamera: false,
    classic: true,
    k: ln,
    tau: 0,
    flatRange: 0,
    physRange: 0,
    sceneWhite,
    mWhite: sceneWhite,
    flashDropped: null,
  };
}

/** Card centre (canvas mm, z = 0: the classic rig has no card thickness in its geometry). */
function cardCentreMm(project: Project, z = 0): V3 {
  const pxPerMm = project.canvas.dpi / 25.4;
  return [project.canvas.widthPx / pxPerMm / 2, project.canvas.heightPx / pxPerMm / 2, z];
}

const normLum3 = (v: readonly number[]): V3 => {
  const l = lum(v);
  return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : [1, 1, 1];
};

/**
 * Radians of the room yaw (envYawDeg); 0 for classic projects. Scan finish (the scanner room): the room
 * follows the scanner's own lamp bar (az 90), whatever the main light says.
 */
export function envYawRad(project: Project): number {
  if (!project.lighting.rig) return 0;
  if (lightRoleOf(project).lamp) return ((SCAN_LAMP_AZ - AUTHOR_KEY_AZ) * Math.PI) / 180;
  return (envYawDeg(project.lighting) * Math.PI) / 180;
}

/** Azimuth of the flatbed scanner's lamp bar (rigLights, scan finish). */
const SCAN_LAMP_AZ = 90;

/** sRGB 0..1 -> linear (exact curve). */
const srgbLin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** Helland's blackbody fit: sRGB 0..1 of a light at k kelvin (used by the calibrated grade only). */
function hellandSrgb(k: number): V3 {
  const t = clamp(k, 1000, 40000) / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255];
}

/** Linear rgb of a blackbody at k relative to 6500 K (6500 K = (1, 1, 1)), unit luminance (Helland fit, design appendix E 6.3). */
export function kelvinToLinear(k: number): [number, number, number] {
  const a = hellandSrgb(k).map(srgbLin);
  const w = hellandSrgb(6500).map(srgbLin);
  const c = a.map((v, i) => v / w[i]);
  const y = lum(c);
  return [c[0] / y, c[1] / y, c[2] / y];
}

/**
 * The bounded "mood" grade (CONTRACT v1: -0.5 frosty .. 0 neutral .. 0.5 "Christmas warm" .. 1 very
 * warm): a luminance-preserving tint of a blackbody (kelvinRgb: Krystek + Bradford, the same colour
 * science as the lights; 6504 K = neutral) at 6504 / (1 + a grade) K, applied after the camera white
 * balance. White paper (albedo .85): b* 0 at 0, ~ +9.6 at 0.5, +19 at the cap 1, -7.7 at -0.15
 * (calibrated: uncorrected tungsten photos read orange at b* 35-40). The Planckian hue keeps warm
 * whites cream (hue ~83 deg, real lamp-lit whites 72-87 deg) and cool ones blue (a* <= ~0), where the
 * old Helland fit read salmon / lilac. Separate warm / cool factors keep the calibrated b* on both sides.
 */
export function gradeRgb(grade: number): [number, number, number] {
  const g = clamp(grade, -0.5, 1);
  const c = kelvinRgb(6504 / (1 + (g >= 0 ? 0.3633 : 0.9572) * g));
  const n = kelvinRgb(6504); // (1, 1, 1) to ~1e-8: divided out so grade 0 is exactly neutral
  return [c[0] / n[0], c[1] / n[1], c[2] / n[2]];
}

/** The lights of a rig project (main first, at most 4), or the scanner lamp in scan finish. */
function rigLights(project: Project, role: CaptureLightRole): { lights: RigLightIn[]; ambient: number; unevenness: number; photographer: boolean; envId: EnvironmentId } {
  const l = project.lighting;
  const r = l.rig!;
  if (role.flat) {
    // flat light: the lamp is off (its shadow removes nothing), the ambient is all there is; no room to reflect
    return {
      lights: [{ id: 'key', kind: 'lamp', K: 6504, az: 90, el: 90, soft: 1, I: 0, D: FAR_MM, exact: true }],
      ambient: 1,
      unevenness: 0,
      photographer: false,
      envId: 'plain',
    };
  }
  if (role.lamp) {
    // a flatbed scanner: its own lamp bar (directional, steep, neutral), even, no photographer
    return {
      lights: [{ id: 'key', kind: 'lamp', K: 6600, az: 90, el: 58, soft: 0.4, I: 1, D: FAR_MM, exact: true }],
      ambient: 0.62,
      unevenness: 0,
      photographer: false,
      envId: 'scanner',
    };
  }
  const lights: RigLightIn[] = [
    { id: 'key', kind: r.key.kind, K: r.key.kelvin, az: l.azimuthDeg, el: l.elevationDeg, soft: l.softness, I: Math.max(0, l.intensity), D: r.key.distanceMm },
  ];
  for (const f of r.fills) {
    if (!f.on || lights.length >= 4) continue;
    lights.push({ id: f.id, kind: f.kind, K: f.kelvin, az: f.azimuthDeg, el: f.elevationDeg, soft: f.softness, I: Math.max(0, f.intensity) * Math.max(0, l.intensity), D: f.distanceMm });
  }
  return { lights, ambient: Math.max(0, l.ambient), unevenness: clamp(r.unevenness, 0, 1), photographer: role.photographer && r.photographer, envId: r.environmentId };
}

/**
 * GPU rig of a project with `lighting.rig` (brief LIGHTS 3.2): flat irradiance per light at the card
 * centre after the camera white balance M and the exposure k, falloff tempered by tau so the flat-white
 * range over the card (5x5 grid) is <= falloffCap(main light, unevenness), photographer occluder, ambient SH, 2 shadow slots.
 */
function computeRig(project: Project, cardThickMm: number, env?: EnvAmbient): { rig: RigGpu; li: LightInfo } {
  const l = project.lighting;
  const r = l.rig!;
  const seed = r.seed ?? 0;
  const role = lightRoleOf(project);
  const { lights: lin, ambient, unevenness, photographer, envId } = rigLights(project, role);
  const pxPerMm = project.canvas.dpi / 25.4;
  const W = project.canvas.widthPx / pxPerMm;
  const H = project.canvas.heightPx / pxPerMm;
  const C: V3 = [W / 2, H / 2, cardThickMm];

  // ---- per light: jittered colour / intensity, geometry
  const light = (s: RigLightIn) => {
    const kd = LIGHT_KINDS[s.kind] ?? LIGHT_KINDS.lamp;
    const jK = s.exact ? 0 : kd.jitterK * (2 * hash01(project.id, s.id, seed, 'K') - 1);
    const jI = s.exact ? 0 : kd.jitterI * (2 * hash01(project.id, s.id, seed, 'I') - 1);
    const K = clamp(s.K + jK, 1800, 10000);
    const I = s.I * (1 + jI);
    const dir = lightDir(s.az, s.el);
    const soft = clamp(s.soft, 0, 1);
    const finite = s.D < 1e6;
    const D = finite ? Math.max(1, s.D) : 0;
    // (R-02) one physical source size: the shadow penumbra, the highlight and the near-field falloff all come from it
    const srcTan = s.flash ? s.flash.penumbra : lightSourceTan(s.kind, soft, s.D);
    const a = s.flash ? s.flash.aMm : D * srcTan;
    const pos: V3 = finite ? [C[0] + dir[0] * D, C[1] + dir[1] * D, C[2] + dir[2] * D] : dir;
    const lz = dir[2];
    return { s, kd, K, I, rgb: kelvinRgb(K), dir, soft, srcTan, finite, D2a2: D * D + a * a, a2: a * a, pos, lz };
  };
  const L = lin.map(light);

  // ---- [A4] [RV8] the on-camera flash: with 4 lights on, it replaces the dimmest fill (flat irradiance at the
  // centre) for this render only; the file keeps the fill (flashDropped: the Lights section's note)
  let flashDropped: string | null = null;
  if (role.flash && L.length >= 4) {
    let di = 1;
    for (let i = 2; i < L.length; i++) if (lum(scale3(L[i].rgb, L[i].I * L[i].lz)) < lum(scale3(L[di].rgb, L[di].I * L[di].lz))) di = i;
    flashDropped = L[di].s.id;
    L.splice(di, 1);
  }
  /** Room lights (the falloff tempering and the fill shadow slot see only these); the flash, if any, is L[nRoom]. */
  const nRoom = L.length;

  // ---- flat factor of light i at P (1 at the card centre; 1 for directional lights)
  const flat = (i: number, P: readonly number[]): number => {
    const x = L[i];
    if (!x.finite) return 1;
    const v = [x.pos[0] - P[0], x.pos[1] - P[1], x.pos[2] - P[2]];
    const r2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
    const lzP = Math.max(v[2] / Math.sqrt(r2), 1e-3);
    return (lzP / x.lz) * (x.D2a2 / (r2 + x.a2));
  };

  // ---- photographer: a soft shade from beyond the near (bottom) edge, inside the cap
  const cap = falloffCap(lin[0].kind, unevenness);
  let occ: [number, number, number, number] = [0, 0, 0, 0];
  if (photographer && cap > 0) {
    // just beyond the near edge (0.15 H), sigma 0.3 H: the near edge is ~2-3 % darker than the centre
    // (0.79 x depth), fading out over ~35 % of the card height; the centre is exact (Ec includes occC).
    // (A wide, far shade (sigma 0.9 H) darkened the centre almost as much as the edge: ~0.5 % visible.)
    const h = hash01(project.id, 'ph', seed);
    const sigma = 0.3 * H;
    occ = [W / 2 + 0.15 * W * (2 * h - 1), 1.15 * H, 1 / (2 * sigma * sigma), Math.min(0.026 + 0.012 * h, 0.6 * cap)];
  }
  const occAt = (P: readonly number[]) => 1 - occ[3] * Math.exp(-((P[0] - occ[0]) ** 2 + (P[1] - occ[1]) ** 2) * occ[2]);

  // ---- ambient (pre-camera, folded SH9, lum(E(up)) = 1): the baked room's (render/environment.ts),
  // or a dome in the room's Kelvin ('plain', and before the first bake)
  const envOn = !!env && envId !== 'plain';
  let sh9N: ArrayLike<number>;
  if (envOn) sh9N = env!.sh9;
  else {
    const meta = environmentMeta(envId);
    const aK = meta.ambientK ?? clamp(1e6 / (154 - 0.35 * (1e6 / clamp(lin[0].K, 1000, 15000) - 154)), 1800, 12000);
    sh9N = role.flat ? evenSh([1, 1, 1]) : domeSh(kelvinRgb(aK));
  }
  if (!role.lamp && !role.flat) sh9N = withKeyBounce(sh9N, lin[0].K);
  const ambUp = shEval(sh9N, [0, 0, 1]);

  // ---- centre irradiance (pre-camera) -> camera white balance M, exposure k. The shader shades the
  // ambient AND the lights with the photographer's occluder, so the centre's occ is in Ec too. (The
  // flat factors are 1 at the centre: M and k do not depend on the falloff tempering below.)
  const occC = occAt(C);
  let Ec: V3 = scale3(ambUp, ambient);
  for (const x of L) Ec = add3(Ec, scale3(x.rgb, x.I * x.lz));
  // [A4] the flash: flat irradiance (luminance) at the centre = flash.intensity x the room's, so it dominates
  // (1.4: ~58 % of the light on the card) in every room; inverse-square from the flash position, never tempered
  if (role.flash) {
    const f = role.flash;
    const P = flashPosMm(project, f.offsetMm);
    const v = [P[0] - C[0], P[1] - C[1], P[2] - C[2]];
    const D = Math.hypot(v[0], v[1], v[2]);
    const el = (Math.asin(clamp(v[2] / D, -1, 1)) * 180) / Math.PI;
    const az = (Math.atan2(-v[1], v[0]) * 180) / Math.PI;
    const lzF = v[2] / D;
    const If = (f.intensity * Math.max(lum(Ec), 1e-3)) / Math.max(lzF, 1e-3);
    const x = light({ id: 'flash', kind: 'softbox', K: f.kelvin, az, el, soft: 0, I: If, D, exact: true, flash: { aMm: f.sizeMm / 2, penumbra: penumbraOf(f.sizeMm, D) } });
    // (exact position: lightDir clamps nothing at el ~ 80-89 deg, but keep the flash exactly where it was asked)
    x.pos = P;
    L.push(x);
    Ec = add3(Ec, scale3(x.rgb, x.I * x.lz));
  }
  Ec = scale3(Ec, occC);
  // M: the mood / manual matrix (auto: neutral at the card centre, flash included). The device white balance is
  // NOT in M [RV4]: the capture pass applies it to sceneWhite (pre-M) as linear gains.
  const M = r.autoWhiteBalance || role.lamp || role.flat ? cameraMatrix(mv(RGB2XYZ, Ec), 0) : cameraMatrix(kelvinXYZ(r.whiteBalanceK), 0);
  const lumEc = Math.max(lum(Ec), 1e-6);
  const k = Math.pow(2, clamp(r.exposureEv, -1, 1)) / Math.max(lum(mv(M, Ec)), 1e-6);

  // ---- flat-white luminance on a 5x5 grid (incl. corners); temper the falloff to the cap. Measured
  // as the camera sees it (luminance after M, with the room's own ambient colour): a warm key and a
  // cool room weigh differently after the white balance (critic light-L9: +0.5 % over the cap)
  const wAmb = lum(mv(M, scale3(ambUp, ambient)));
  const wL = L.map((x) => lum(mv(M, scale3(x.rgb, x.I * x.lz))));
  const grid: { P: V3; f: number[]; o: number }[] = [];
  for (let i = 0; i <= 4; i++)
    for (let j = 0; j <= 4; j++) {
      const P: V3 = [(i / 4) * W, (j / 4) * H, cardThickMm];
      grid.push({ P, f: L.map((_, kk) => flat(kk, P)), o: occAt(P) });
    }
  const range = (tau: number): number => {
    let mn = Infinity, mx = -Infinity, sum = 0;
    for (const g of grid) {
      let y = wAmb;
      for (let kk = 0; kk < nRoom; kk++) y += wL[kk] * Math.pow(g.f[kk], tau);
      y *= g.o;
      mn = Math.min(mn, y);
      mx = Math.max(mx, y);
      sum += y;
    }
    const mean = sum / grid.length;
    return mean > 0 ? (mx - mn) / mean : 0;
  };
  // (a small margin under the cap: the rendered card also has points between the grid nodes)
  const capFit = cap * 0.96;
  let tau = 1;
  const physRange = range(1);
  let flatRange = physRange;
  if (flatRange > capFit) {
    let lo = 0, hi = 1;
    for (let it = 0; it < 24; it++) {
      const m = 0.5 * (lo + hi);
      if (range(m) > capFit) hi = m;
      else lo = m;
    }
    tau = lo;
    flatRange = range(tau);
  }

  // ---- GPU arrays
  const n = L.length;
  const pos = new Float32Array(16);
  const col = new Float32Array(16);
  const fall = new Float32Array(16);
  const shape = new Float32Array(16);
  const emit = new Float32Array(16);
  const colV: V3[] = [];
  for (let i = 0; i < n; i++) {
    const x = L[i];
    const c = mv(M, scale3(x.rgb, x.I * x.lz)).map((v) => Math.max(0, k * v)) as V3;
    colV.push(c);
    pos.set(x.finite ? [x.pos[0], x.pos[1], x.pos[2], 1] : [x.dir[0], x.dir[1], x.dir[2], 0], i * 4);
    col.set([c[0], c[1], c[2], 1 / x.lz], i * 4);
    fall.set(x.finite ? [x.D2a2, x.a2, 1 / x.lz, x.s.flash ? 1 : tau] : [1, 0, 1 / x.lz, 0], i * 4);
    if (x.s.flash) {
      shape.set([FLASH_SHAPE.half, FLASH_SHAPE.glowK, 0, 1], i * 4);
      emit.set([(x.I * x.rgb[0]) / lumEc, (x.I * x.rgb[1]) / lumEc, (x.I * x.rgb[2]) / lumEc, FLASH_KIND_INDEX], i * 4);
      continue;
    }
    const half = Math.atan(x.srcTan);
    const rect = x.kd.highlight === 'rect';
    shape.set([half, x.kd.glowK, rect ? 1 : 0, x.s.kind === 'window' ? 0.8 : x.s.kind === 'fire' ? 2 : 1], i * 4);
    emit.set([(x.I * x.rgb[0]) / lumEc, (x.I * x.rgb[1]) / lumEc, (x.I * x.rgb[2]) / lumEc, Math.max(0, LIGHT_KIND_ORDER.indexOf(x.s.kind))], i * 4);
  }
  padLights(n, pos, col, fall, shape);
  const sh = new Float32Array(27);
  for (let j = 0; j < 9; j++) {
    const c = mv(M, [sh9N[j * 3], sh9N[j * 3 + 1], sh9N[j * 3 + 2]]);
    for (let ch = 0; ch < 3; ch++) sh[j * 3 + ch] = k * ambient * c[ch];
  }
  // env-unit radiance -> output: k * lum(Ec) * M (column-major mat3)
  const s = k * lumEc;
  const envM = new Float32Array([M[0] * s, M[3] * s, M[6] * s, M[1] * s, M[4] * s, M[7] * s, M[2] * s, M[5] * s, M[8] * s]);

  // ---- shadow slots: the key, plus the flash [RV8] (a fill's own slot-B shadow is suspended meanwhile) or the
  // first fill that casts a shadow
  const shUp = shEval(sh, [0, 0, 1]);
  let Etot: V3 = shUp;
  for (const c of colV) Etot = add3(Etot, c);
  const slots = [0];
  if (L.length > nRoom) slots.push(nRoom);
  else if (!role.lamp && !role.flat) {
    const fi = L.findIndex((x, i) => i > 0 && x.kd.canShadow && !!r.fills.find((f) => f.id === x.s.id)?.shadows);
    if (fi > 0) slots.push(fi);
  }
  const sPos = new Float32Array(8);
  const sPar = new Float32Array(8);
  const sTint = new Float32Array(6);
  slots.forEach((i, kk) => {
    sPos.set(pos.subarray(i * 4, i * 4 + 4), kk * 4);
    sPar[kk * 4] = L[i].s.flash ? L[i].s.flash!.penumbra : L[i].srcTan;
    // y: the edge ring's softness (edgeOcclusionSoft): the light's softness setting, not its size in mm
    sPar[kk * 4 + 1] = L[i].s.flash ? L[i].s.flash!.penumbra : 0.06 + 0.26 * L[i].soft;
    for (let c = 0; c < 3; c++) sTint[kk * 3 + c] = clamp(colV[i][c] / Math.max(Etot[c], 1e-6), 0, 1);
  });

  // ---- the grade (every rig, 'plain' included: the Mood section always takes effect): u_wbS, on the
  // finished display values of every mode (after the tone shoulder, so paper white gets the calibrated
  // b*). The camera white balance is already in the light colours: u_wb (photo, linear) stays 1.
  const wb = gradeRgb(r.grade);
  const rig: RigGpu = {
    n,
    pos,
    col,
    fall,
    shape,
    sh,
    occ,
    roomWin: envOn || role.flat || L.some((x) => x.s.kind === 'window') ? 0 : 1,
    envGain: clamp(r.reflection, 0, 1.5),
    emit,
    envM,
    lumEc,
    // matte reflections (no texture tap): shIrr(R) * shRefl = the room's radiance around R, env units
    // through envM (shIrr carries ambient x k x M, the room's own level is env.avg)
    shRefl: envOn && ambient > 1e-3 ? (lumEc * env!.avg) / ambient : 0,
    envOn: envOn ? 1 : 0,
    envId,
    envYawRad: envYawRad(project),
    shadow: { n: slots.length, pos: sPos, par: sPar, tint: sTint },
    finishWb: [1, 1, 1],
    finishWbS: [Math.pow(wb[0], 1 / 2.2), Math.pow(wb[1], 1 / 2.2), Math.pow(wb[2], 1 / 2.2)],
    lampFalloff: 0,
    // a flatbed's line sensor looks straight down everywhere: flat foil mirrors the dark lid
    orthoCamera: envOn && !!role.lamp,
    classic: false,
    k,
    tau,
    flatRange,
    physRange,
    // [RV4] pre-M centre white (flash included) and what M makes of it (neutral under auto white balance)
    sceneWhite: normLum3(Ec),
    mWhite: normLum3(mv(M, Ec)),
    flashDropped,
  };

  // ---- collapsed key for single-lamp consumers (glue, present pass, envRoom, glints): the flat
  // irradiance the shader gives the card centre (photographer included), split key / rest. The exposure
  // rides in the colours (lum 2^ev), so intensity + ambient = 1 and lightNorm(li) == 1 for every rig.
  const ex = Math.pow(2, clamp(r.exposureEv, -1, 1));
  const Ekey = scale3(colV[0], occC);
  const Erest = scale3(add3(Etot, scale3(colV[0], -1)), occC);
  const lk = Math.max(lum(Ekey), 1e-6);
  const lr = Math.max(lum(Erest), 1e-6);
  const dir = L[0].dir;
  const li: LightInfo = {
    dir,
    color: scale3(Ekey, ex / lk),
    intensity: lk / ex / dir[2],
    ambient: lr / ex,
    ambientColor: scale3(Erest, ex / lr),
    softness: L[0].soft,
    rig,
  };
  return { rig, li };
}

// =====================================================================================================
// public entry
// =====================================================================================================

const memo = new Map<string, LightInfo>();
const envKeys = new WeakMap<EnvAmbient, number>();
let envKeyN = 0;

/**
 * The project's light: classic single lamp (no rig) or the collapsed key of its rig, always with
 * `rig` filled (memoised). cardThickMm defaults to the card paper's thickness.
 */
export function computeLight(project: Project, opts: { env?: EnvAmbient; cardThickMm?: number } = {}): LightInfo {
  const bg = project.background.paper;
  const thick = opts.cardThickMm ?? bg.thicknessMm ?? getPaperType(bg.type).thicknessMm;
  let ek = '';
  if (opts.env) {
    let id = envKeys.get(opts.env);
    if (id === undefined) envKeys.set(opts.env, (id = ++envKeyN));
    ek = String(id);
  }
  const c = project.canvas;
  const key = `${JSON.stringify(project.lighting)}|${lightRoleKey(lightRoleOf(project))}|${c.widthPx}x${c.heightPx}@${c.dpi}|${project.id}|${thick}|${ek}`;
  const hit = memo.get(key);
  if (hit) return hit;
  let li: LightInfo;
  if (!project.lighting.rig) {
    const rig = legacyRig(project);
    li = { ...classicLight(effectiveLighting(project)), ambientColor: ambientColor(effectiveLighting(project).warmth), rig };
  } else {
    li = computeRig(project, thick, opts.env).li;
  }
  if (memo.size > 48) memo.clear();
  memo.set(key, li);
  return li;
}

/**
 * [RV8] The fill (id) the capture's flash replaces for the render, or null. For the Lights section's note "The flash
 * uses one light slot: <fill> is off while it is on" (the file keeps the fill).
 */
export function flashDisplacedFill(project: Project): string | null {
  if (!project.lighting.rig || !lightRoleOf(project).flash) return null;
  return computeLight(project).rig?.flashDropped ?? null;
}
