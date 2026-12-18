/**
 * Lighting setup: project lighting -> LightInfo + RigGpu (CONTRACT v1 section 6). OWNER: LIGHTS
 * (ENVIRONMENT extends: env hookup, grade).
 *
 * Two paths, ONE shader path:
 *  - classic (no project.lighting.rig: old projects, harness rig=0): legacyRig, an exactly equivalent
 *    1-light rig of the old single lamp (old lightColor / ambientColor / lightNorm / finish white balance);
 *  - rig: the main light + up to 3 fills, each a blackbody of its Kelvin (Krystek + Bradford), seeded
 *    colour / intensity jitter, finite distance with a falloff tempered so the flat-white luminance range
 *    over the card stays <= 12 % x unevenness, the photographer's soft near-edge shade (photo finish),
 *    the camera white balance and the exposure folded into the light colours on the CPU. A flat,
 *    unshadowed paper at the card centre reproduces its albedo (lightNorm promise).
 *  - ENVIRONMENT (opts.env, a rig in a baked room): the room's SH9 is the ambient's colour and
 *    direction, envOn / shRefl switch the shaders to the baked room's reflections, the scan finish
 *    gets the orthographic scanner camera; every rig gets the mood grade (gradeRgb) in the finish.
 *
 * Canvas space: x right, y DOWN, z up (mm). Azimuth 0 = light from the right, 90 = from the top.
 */
import type { EnvironmentId, LightKind, Lighting, Project } from '../model/types';
import type { EnvAmbient, LightInfo, RigGpu } from './contracts';
import { AUTHOR_KEY_AZ, FAR_MM, LIGHT_KINDS, LIGHT_KIND_ORDER, environmentMeta } from '../model/sceneData';
import { envYawDeg } from '../model/scene';
import { getPaperType } from '../model/papers';
import { hash01 } from './util';

// =====================================================================================================
// classic single lamp (unchanged)
// =====================================================================================================

/** Effective lighting: a flatbed scanner replaces the room light with its own lamp. */
export function effectiveLighting(project: Project): Lighting {
  const l = project.lighting;
  if (project.finish.mode === 'scan') {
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
export const TRANSMIT_MIN_T = 0.18;

interface RigLightIn {
  id: string;
  kind: LightKind;
  K: number;
  az: number;
  el: number;
  soft: number;
  I: number;
  D: number;
  /** no seeded jitter (the scanner lamp) */
  exact?: boolean;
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
 * The exact classic mapping of the old single lamp (CONTRACT v1 section 6, brief LIGHTS 3.3). Old
 * projects (no rig) render through it unchanged; scan finish uses the old scanner lamp.
 */
export function legacyRig(project: Project): RigGpu {
  const l = effectiveLighting(project);
  const li = classicLight(l);
  const amb = ambientColor(l.warmth);
  const ln = lightNorm(li);
  const L = li.dir;
  const Lz = L[2];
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
  padLights(1, pos, col, fall, shape);
  const sh = domeSh(scale3(amb, li.ambient * ln));
  const Lz2 = li.intensity * Lz;
  const tint = new Float32Array(6);
  for (let c = 0; c < 3; c++) tint[c] = (li.color[c] * Lz2) / Math.max(1e-3, amb[c] * li.ambient + li.color[c] * Lz2);
  const sPos = new Float32Array(8);
  sPos.set([L[0], L[1], L[2], 0]);
  const sPar = new Float32Array(8);
  sPar[0] = 0.06 + 0.26 * soft;
  // photo finish: the old camera white balance keeps 40 % of the lamp's cast
  let finishWb: [number, number, number] = [1, 1, 1];
  if (project.finish.mode === 'photo') {
    const wb = lightColor(l.warmth).map((c) => Math.pow(c, -0.6));
    const wl = lum(wb);
    finishWb = [wb[0] / wl, wb[1] / wl, wb[2] / wl];
  }
  return {
    n: 1,
    pos,
    col,
    fall,
    shape,
    sh,
    occ: [0, 0, 0, 0],
    roomWin: 1,
    envGain: 1,
    emit,
    envM: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
    lumEc: lum(add3(scale3(amb, li.ambient), scale3(li.color, Lz2))) * ln,
    shRefl: 0,
    envOn: 0,
    envId: 'plain',
    envYawRad: 0,
    shadow: { n: 1, pos: sPos, par: sPar, tint },
    finishWb,
    finishWbS: [1, 1, 1],
    lampFalloff: 1,
    orthoCamera: false,
    classic: true,
    k: ln,
    tau: 0,
    flatRange: 0,
  };
}

/**
 * Radians of the room yaw (envYawDeg); 0 for classic projects. Scan finish (the scanner room): the room
 * follows the scanner's own lamp bar (az 90), whatever the main light says.
 */
export function envYawRad(project: Project): number {
  if (!project.lighting.rig) return 0;
  if (project.finish.mode === 'scan') return ((SCAN_LAMP_AZ - AUTHOR_KEY_AZ) * Math.PI) / 180;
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
function rigLights(project: Project): { lights: RigLightIn[]; ambient: number; unevenness: number; photographer: boolean; envId: EnvironmentId } {
  const l = project.lighting;
  const r = l.rig!;
  if (project.finish.mode === 'scan') {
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
  return { lights, ambient: Math.max(0, l.ambient), unevenness: clamp(r.unevenness, 0, 1), photographer: project.finish.mode === 'photo' && r.photographer, envId: r.environmentId };
}

/**
 * GPU rig of a project with `lighting.rig` (brief LIGHTS 3.2): flat irradiance per light at the card
 * centre after the camera white balance M and the exposure k, falloff tempered by tau so the flat-white
 * range over the card (5x5 grid) is <= 12 % x unevenness, photographer occluder, ambient SH, 2 shadow slots.
 */
function computeRig(project: Project, cardThickMm: number, env?: EnvAmbient): { rig: RigGpu; li: LightInfo } {
  const l = project.lighting;
  const r = l.rig!;
  const seed = r.seed ?? 0;
  const { lights: lin, ambient, unevenness, photographer, envId } = rigLights(project);
  const pxPerMm = project.canvas.dpi / 25.4;
  const W = project.canvas.widthPx / pxPerMm;
  const H = project.canvas.heightPx / pxPerMm;
  const C: V3 = [W / 2, H / 2, cardThickMm];

  // ---- per light: jittered colour / intensity, geometry
  const L = lin.map((s) => {
    const kd = LIGHT_KINDS[s.kind] ?? LIGHT_KINDS.lamp;
    const jK = s.exact ? 0 : kd.jitterK * (2 * hash01(project.id, s.id, seed, 'K') - 1);
    const jI = s.exact ? 0 : kd.jitterI * (2 * hash01(project.id, s.id, seed, 'I') - 1);
    const K = clamp(s.K + jK, 1800, 10000);
    const I = s.I * (1 + jI);
    const dir = lightDir(s.az, s.el);
    const soft = clamp(s.soft, 0, 1);
    const finite = s.D < 1e6;
    const D = finite ? Math.max(1, s.D) : 0;
    const a = D * (0.06 + 0.26 * soft);
    const pos: V3 = finite ? [C[0] + dir[0] * D, C[1] + dir[1] * D, C[2] + dir[2] * D] : dir;
    const lz = dir[2];
    return { s, kd, K, I, rgb: kelvinRgb(K), dir, soft, finite, D2a2: D * D + a * a, a2: a * a, pos, lz };
  });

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
  const cap = 0.12 * unevenness;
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
    sh9N = domeSh(kelvinRgb(aK));
  }
  const ambUp = shEval(sh9N, [0, 0, 1]);

  // ---- centre irradiance (pre-camera) -> camera white balance M, exposure k. The shader shades the
  // ambient AND the lights with the photographer's occluder, so the centre's occ is in Ec too. (The
  // flat factors are 1 at the centre: M and k do not depend on the falloff tempering below.)
  const occC = occAt(C);
  let Ec: V3 = scale3(ambUp, ambient);
  for (const x of L) Ec = add3(Ec, scale3(x.rgb, x.I * x.lz));
  Ec = scale3(Ec, occC);
  const M = r.autoWhiteBalance || project.finish.mode === 'scan' ? cameraMatrix(mv(RGB2XYZ, Ec), 0) : cameraMatrix(kelvinXYZ(r.whiteBalanceK), 0);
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
      for (let kk = 0; kk < L.length; kk++) y += wL[kk] * Math.pow(g.f[kk], tau);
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
  let flatRange = range(1);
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
    fall.set(x.finite ? [x.D2a2, x.a2, 1 / x.lz, tau] : [1, 0, 1 / x.lz, 0], i * 4);
    const half = x.s.kind === 'fairy' ? 0.04 : x.s.kind === 'candle' ? 0.05 : 0.1 + 0.3 * x.soft;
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

  // ---- shadow slots: the key, plus the first fill that casts a shadow
  const shUp = shEval(sh, [0, 0, 1]);
  let Etot: V3 = shUp;
  for (const c of colV) Etot = add3(Etot, c);
  const slots = [0];
  if (project.finish.mode !== 'scan') {
    const fi = L.findIndex((x, i) => i > 0 && x.kd.canShadow && !!r.fills.find((f) => f.id === x.s.id)?.shadows);
    if (fi > 0) slots.push(fi);
  }
  const sPos = new Float32Array(8);
  const sPar = new Float32Array(8);
  const sTint = new Float32Array(6);
  slots.forEach((i, kk) => {
    sPos.set(pos.subarray(i * 4, i * 4 + 4), kk * 4);
    sPar[kk * 4] = clamp(0.06 + 0.26 * L[i].soft, 0.02, 0.6);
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
    roomWin: envOn || L.some((x) => x.s.kind === 'window') ? 0 : 1,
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
    orthoCamera: envOn && project.finish.mode === 'scan',
    classic: false,
    k,
    tau,
    flatRange,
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
  const key = `${JSON.stringify(project.lighting)}|${project.finish.mode}|${c.widthPx}x${c.heightPx}@${c.dpi}|${project.id}|${thick}|${ek}`;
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
