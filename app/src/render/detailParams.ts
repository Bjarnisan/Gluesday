/**
 * Detail pass parameters (docs/ZOOM_TEXTURES.md 3.3 and 3.6, amendments Z1 to Z4, Z6, Z12, Z13 Q12). Lane N4.
 * Pure TypeScript, no DOM, no WebGL: everything the `render-detail` post pass (shaders/detail.ts) needs per draw, and
 * the CPU side of its gates. Nothing here is registered in the renderer yet (wave Z2 does that); the integration lane
 * reads the exports below.
 *
 *  - Gating (the pass draws only when a pixel is under 0.08 mm): `wFoot`, `kMag`, `detailDraws`, `detailGate`.
 *  - RGBA8 fallback (Z12): `detailPassAvailable(floatTargets)`: the pass needs RGBA16F targets (a multiplier above 1 must
 *    not clamp), without them it is off and nothing else changes.
 *  - The effective slope-light vector (first order Lambert identity, 3.3): `slopeLightVector`, `slopeLightFromLightInfo`.
 *  - Per paper parameters derived from papers.ts: `detailParamsFor`, packed by `detailUniformValues` into the exact
 *    uniform names of DETAIL_UNIFORMS (shaders/detail.ts).
 *  - Loose edge hairs: lengths from `tearFiberMm / 2.3` (Q12): `hairParamsFor`.
 *
 * Amplitudes: every gain below is a named constant so calibration is one place. They were fitted against the two REAL
 * macro photographs (printer paper microscope view, construction paper cut edge) and then checked on the other papers,
 * see tests/zoom/detail-harness.mjs (contact sheets, E_fine gate). Mean preserving by construction: every term is zero
 * mean, so the multiplier averages to 1 and there is no brightness pop where the pass starts.
 */
import { getPaperSurface, getPaperType, paleness, toothOf, isWatercolour } from '../model/papers';
import type { CutToolId, PaperTypeId } from '../model/types';
import type { LightInfo, RigGpu } from './contracts';

// ---------------------------------------------------------------------------------------------- footprint gates

/** The pass is at full weight below this pixel size (mm per target pixel) ... */
export const DETAIL_PIX_FULL = 0.04;
/** ... and is off at and above this one (every scale <= 1 render has 0.0847 mm). */
export const DETAIL_PIX_OFF = 0.08;
/** wFoot below this is "off": nothing is drawn (so S <= 1.06 draws nothing: wFoot(0.0799) is 3e-5). */
export const DETAIL_DRAW_EPS = 1e-3;
/** Baked paper tile: 1024 texels over fibScale * 48 mm (shaders/paper.ts paperSurf). */
export const BAKE_TEXELS = 1024;
export const BAKE_TILE_PER_FIB_MM = 48;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** mm per target pixel of a render at `scale` (target px per canvas px) and `pxPerMm` (canvas px per mm). */
export const pixMmOf = (scale: number, pxPerMm: number): number => 1 / (scale * pxPerMm);

/** Footprint weight: 1 below 0.04 mm, 0 from 0.08 mm, smooth between. */
export const wFoot = (pixMm: number): number => 1 - smoothstep(DETAIL_PIX_FULL, DETAIL_PIX_OFF, pixMm);

/** mm per texel of the baked paper tile of a paper with this fibre scale. */
export const texelMmOf = (fibScaleMm: number): number => (fibScaleMm * BAKE_TILE_PER_FIB_MM) / BAKE_TEXELS;

/**
 * Handover from the baked tile to the analytic detail: 0 while a baked texel is under 0.8 pixel (the bake is sharp, nothing
 * to add), 1 from 2 pixels per texel (the bake is magnified and soft). 0 for every default view (kraft from zoom 1.6,
 * construction 2.2, cardstock 3.2, glossy 5.6 at 300 dpi).
 */
export const kMag = (texelMm: number, pixMm: number): number => smoothstep(0.8, 2.0, texelMm / pixMm);

/** Z12: the pass needs float render targets (RGBA16F keeps a multiplier above 1); without them it is off. */
export const detailPassAvailable = (floatTargets: boolean): boolean => floatTargets === true;

/** The CPU gate of one draw. `draw` false means the draw call is SKIPPED (not multiplied by zero). */
export interface DetailGate {
  draw: boolean;
  pixMm: number;
  wFoot: number;
  kMag: number;
  reason: 'off' | 'footprint' | 'no-float-targets' | 'draw';
}
export function detailGate(scale: number, pxPerMm: number, fibScaleMm: number, floatTargets = true): DetailGate {
  const pixMm = pixMmOf(scale, pxPerMm);
  const w = wFoot(pixMm);
  const k = kMag(texelMmOf(fibScaleMm), pixMm);
  if (!detailPassAvailable(floatTargets)) return { draw: false, pixMm, wFoot: w, kMag: k, reason: 'no-float-targets' };
  if (w < DETAIL_DRAW_EPS) return { draw: false, pixMm, wFoot: w, kMag: k, reason: 'footprint' };
  return { draw: true, pixMm, wFoot: w, kMag: k, reason: 'draw' };
}
/** Whether `render-detail` is drawn at all at this render scale (pure; the draw-count gate G19 tests it). */
export const detailDraws = (scale: number, pxPerMm: number, floatTargets = true): boolean => detailGate(scale, pxPerMm, 0.3, floatTargets).draw;

// ---------------------------------------------------------------------------------------------- slope light (3.3)

type V3 = readonly [number, number, number];
const luma3 = (a: ArrayLike<number>, o = 0): number => 0.2126 * a[o] + 0.7152 * a[o + 1] + 0.0722 * a[o + 2];

/** One light as the diffuse shading sees it: unit direction TOWARDS the light (canvas x right, y down, z up) and its flat irradiance. */
export interface SlopeLight {
  dir: V3;
  e: number;
}
export interface SlopeLightInput {
  lights: readonly SlopeLight[];
  /** Flat irradiance of the ambient (SH) on an upward normal. */
  ambient: number;
  /** Ambient irradiance change per unit of normal tilt: d E / d n.x and d E / d n.y (the SH linear terms). */
  ambientGrad?: readonly [number, number];
}

/**
 * First-order lit-relief identity. A Lambert sheet under lights i with flat irradiance e_i and a tilted normal
 * n = normalize(-g, 1) (g = the height gradient, canvas frame) is lit
 *     E(g) = A(n) + sum_i e_i (n . L_i) / L_iz  ~  T + (-sum_i e_i L_i.xy / L_iz - a) . g      (T = A + sum_i e_i)
 * so the relative change of the lit colour is  dot(g, S)  with
 *     S = -(sum_i e_i L_i.xy / L_iz + a) / T.
 * Ambient and sky light flatten the relief through the denominator. The shader multiplies this by the (zero mean)
 * relief gradient, so the pass adds the relief shading without touching the mean.
 */
export function slopeLightVector(inp: SlopeLightInput): [number, number] {
  let sx = 0;
  let sy = 0;
  let tot = Math.max(0, inp.ambient);
  for (const l of inp.lights) {
    const lz = Math.max(l.dir[2], 0.05);
    sx += (l.e * l.dir[0]) / lz;
    sy += (l.e * l.dir[1]) / lz;
    tot += l.e;
  }
  sx += inp.ambientGrad?.[0] ?? 0;
  sy += inp.ambientGrad?.[1] ?? 0;
  tot = Math.max(tot, 1e-6);
  return [-sx / tot, -sy / tot];
}

/**
 * The slope-light vector of a light rig (RigGpu): its directional / positional lights (`at` = the point the directions are
 * taken at, canvas mm x, y, height; the card centre by default), and the ambient SH9 (folded polynomial: coefficients
 * 0 = constant, 1 = y, 2 = z, 3 = x, 6 = 3z^2 - 1).
 */
export function slopeLightFromRig(rig: Pick<RigGpu, 'n' | 'pos' | 'col' | 'sh'>, at: V3 = [0, 0, 0]): [number, number] {
  const lights: SlopeLight[] = [];
  for (let i = 0; i < rig.n; i++) {
    let d: [number, number, number] = [rig.pos[4 * i], rig.pos[4 * i + 1], rig.pos[4 * i + 2]];
    if (rig.pos[4 * i + 3] > 0.5) d = [d[0] - at[0], d[1] - at[1], d[2] - at[2]];
    const len = Math.hypot(d[0], d[1], d[2]) || 1;
    lights.push({ dir: [d[0] / len, d[1] / len, d[2] / len], e: luma3(rig.col, 4 * i) });
  }
  const sh = rig.sh;
  const amb = (c: number): number => sh[c] + sh[6 + c] + 2 * sh[18 + c];
  const ambient = 0.2126 * amb(0) + 0.7152 * amb(1) + 0.0722 * amb(2);
  const gx = luma3(sh, 9); // coefficient 3 multiplies n.x
  const gy = luma3(sh, 3); // coefficient 1 multiplies n.y
  return slopeLightVector({ lights, ambient, ambientGrad: [gx, gy] });
}

/** The slope-light vector of a LightInfo: its rig when it has one, else the classic single lamp + ambient. */
export function slopeLightFromLightInfo(li: Pick<LightInfo, 'dir' | 'intensity' | 'ambient'> & { rig?: Pick<RigGpu, 'n' | 'pos' | 'col' | 'sh'> }, at: V3 = [0, 0, 0]): [number, number] {
  if (li.rig) return slopeLightFromRig(li.rig, at);
  return slopeLightVector({ lights: [{ dir: li.dir, e: li.intensity * li.dir[2] }], ambient: li.ambient });
}

/**
 * How much of the fine relief the DIFFUSE shading sees (rig.ts shadePaper): `sc = 0.35 + 0.65 sqrt(albedo / 0.9)` of the
 * paper colour sees the diffusion-smoothed relief, which keeps at least half of it (Renderer.setPaper mtf floor 0.5);
 * the absorbed rest sees all of it. 1 for a black sheet, 0.5 for a white one.
 */
export function reliefVisibility(baseLinLuma: number): number {
  const sc = 0.35 + 0.65 * Math.sqrt(clamp01(baseLinLuma / 0.9));
  return 1 - 0.5 * sc;
}

// ---------------------------------------------------------------------------------------------- paper classes

export type DetailClass = 'uncoated' | 'felt' | 'long-fibre' | 'coated' | 'metal' | 'none';
const CLASS_OF: Record<PaperTypeId, DetailClass> = {
  cardstock: 'uncoated',
  'cardstock-ribbed': 'uncoated',
  'cardstock-canvas': 'uncoated',
  printer: 'uncoated',
  newspaper: 'uncoated',
  watercolor: 'uncoated',
  handmade: 'uncoated',
  parchment: 'uncoated',
  tissue: 'uncoated',
  construction: 'felt',
  felt: 'felt',
  kraft: 'long-fibre',
  cardboard: 'long-fibre',
  'glossy-photo': 'coated',
  'matte-photo': 'coated',
  magazine: 'coated',
  wrapping: 'coated',
  vellum: 'coated',
  foil: 'metal',
  glitter: 'none',
  recycled: 'uncoated',
  crepe: 'uncoated',
  washi: 'uncoated',
  laid: 'uncoated',
  linen: 'uncoated',
  greyboard: 'uncoated',
  'watercolor-smooth': 'uncoated',
  'watercolor-rough': 'uncoated',
};
export const detailClassOf = (id: PaperTypeId): DetailClass => CLASS_OF[id] ?? 'uncoated';

/** A capsule fibre layer shape: cell C, median length Lm (mm, capped 1.9 C by the shader), width W (mm). */
export interface FibreShape {
  C: number;
  Lm: number;
  W: number;
}
export type ShapeId = 'paper-A' | 'paper-B' | 'felt-A' | 'felt-B' | 'long-A' | 'long-B' | 'crack-A' | 'off';
export const FIBRE_SHAPES: Readonly<Record<ShapeId, FibreShape>> = {
  'paper-A': { C: 0.6, Lm: 0.4, W: 0.03 }, // coarse sparse ribbons 30 um, 0.4 mm (the real microscope photo: 20-40 um)
  'paper-B': { C: 0.15, Lm: 0.08, W: 0.012 }, // fine dense 12 um
  'felt-A': { C: 0.35, Lm: 0.2, W: 0.028 },
  'felt-B': { C: 0.12, Lm: 0.07, W: 0.014 },
  'long-A': { C: 0.9, Lm: 0.9, W: 0.036 },
  'long-B': { C: 0.25, Lm: 0.14, W: 0.014 },
  'crack-A': { C: 0.45, Lm: 0.28, W: 0.009 }, // coated paper micro cracks 9 um
  off: { C: 0.6, Lm: 0.1, W: 0.01 },
};
/**
 * MEAN coverage of each shape (area fraction of the max-combined capsule field), measured on the GPU by
 * `node tests/zoom/detail-harness.mjs --calibrate` (4 mm^2 of sharp field per shape, 0.002 mm per pixel) and checked by
 * the harness against the shader. A faded layer returns exactly this value so the multiplier averages to 1.
 */
export const FIBRE_MEAN: Readonly<Record<ShapeId, number>> = {
  'paper-A': 0.0595,
  'paper-B': 0.0783,
  'felt-A': 0.084,
  'felt-B': 0.1237,
  'long-A': 0.063,
  'long-B': 0.0586,
  'crack-A': 0.023,
  off: 0,
};

/** RMS of the band limited value noise sum that the shader's tooth call returns (bandFbm4: 4 octaves visible, gain 0.64; measured on the GPU by the harness). */
export const TOOTH_NOISE_SD = 0.292;
/** Hurst 0.65: amplitude ratio of successive octaves. */
export const TOOTH_GAIN = 0.64;

// ---- calibration (one place). Fitted against the two REAL macro photographs and the E_fine gate (see the header).
/** Height of the analytic tooth relative to the baked tooth height SD (u_surfH.x * 0.18). */
export const K_TOOTH_H = 1.0;
/** Albedo modulation of the analytic tooth relative to the baked one. */
export const K_TOOTH_ALB = 0.8;
/** Fibre albedo (light ribbons / dark fibres) relative to the baked inclusions. */
export const K_FIB_ALB = 1.0;
/** Fibre relief height relative to u_surfH.y. */
export const K_FIB_H_A = 1.6;
export const K_FIB_H_B = 0.7;
/** Translucent ribbons: the darkening a fibre cover gives a white sheet by layering (relative, per unit coverage). */
export const K_RIBBON = 0.03;

/**
 * Per class calibration against the REAL macro photographs (reflected light; the multiplier SD at full footprint, zoom 16 at 300 dpi):
 * the factors scale the fibre / tooth albedo and relief of a class so its multiplier SD lands at about printer 0.03, cardstock 0.04,
 * newspaper 0.06, construction 0.07, kraft 0.09, watercolor 0.11 (soft felt, not rice grains). One place to retune.
 */
export const CLASS_CAL: Readonly<Record<DetailClass, { alb: number; h: number; tooth: number }>> = {
  uncoated: { alb: 1, h: 0.6, tooth: 0.6 },
  felt: { alb: 0.3, h: 0.3, tooth: 0.5 },
  'long-fibre': { alb: 0.4, h: 0.35, tooth: 0.5 },
  coated: { alb: 1, h: 1, tooth: 1 },
  metal: { alb: 1, h: 1, tooth: 1 },
  none: { alb: 1, h: 1, tooth: 1 },
};

/** Per paper trim on top of the class factors (fitted with the E_fine band of gate G3: the pass must land between 1.0 and 1.4 x the zoom-1 energy). */
export const PAPER_GAIN: Partial<Record<PaperTypeId, number>> = {
  printer: 1.5,
  construction: 1.6,
  felt: 1.4,
  cardstock: 0.67,
  'cardstock-ribbed': 0.67,
  'cardstock-canvas': 0.67,
  newspaper: 0.75,
  magazine: 0.64,
  'glossy-photo': 0.64,
  'matte-photo': 0.7,
  parchment: 0.64,
  watercolor: 0.5,
  recycled: 0.5,
  crepe: 0.25,
  washi: 0.7,
  laid: 0.6,
  linen: 0.5,
  greyboard: 0.5,
  'watercolor-smooth': 0.5,
  'watercolor-rough': 0.5,
};

export interface DetailLayer {
  shape: ShapeId;
  C: number;
  Lm: number;
  W: number;
  /** Angle spread about the machine direction (rad; 3 = no preferred direction). */
  sig: number;
  /** Albedo gain per unit coverage above the mean (relative, linear light; negative darkens). */
  albedo: number;
  /** Relief height of a full coverage (mm; negative = a groove). */
  heightMm: number;
  mean: number;
}
export interface DetailEdgeHairs {
  /** Cell along the edge (mm). */
  C: number;
  /** Probability that a cell sheds a hair. */
  shed: number;
  /** Median length (mm). */
  Lmed: number;
  /** Length cap (mm). */
  Lcap: number;
  /** Width (mm). */
  W: number;
  /** Largest lean from the edge normal (rad). */
  maxAng: number;
  /** Peak opacity (translucent). */
  opacity: number;
  /** Hair colour, linear (the paper core colour, a little darker). */
  colourLin: [number, number, number];
  /** Probability factor 0..1 of this edge tool (0: no hairs). */
  enabled: boolean;
}
export interface DetailParams {
  paperId: PaperTypeId;
  cls: DetailClass;
  /** Fibre scale of the paper (mm) and the mm per baked texel it gives (kMag handover). */
  fibScaleMm: number;
  texelMm: number;
  /** Texture strength (finish.paperTexture) the albedo terms follow; relief follows it at 70 %. */
  strength: number;
  tooth: {
    lam0: number;
    /** mm of height per unit of the shader's noise sum. */
    heightPerUnit: number;
    /** Relative albedo per unit of the noise sum. */
    albedoPerUnit: number;
    /** Stretch along the machine direction (1 = isotropic). */
    aspect: number;
    gain: number;
  };
  fibA: DetailLayer;
  fibB: DetailLayer;
  specks: { C: number; dens: number; rMm: number; depth: number; mean: number };
  /** The share of the relief the diffuse shading sees (0.5 white .. 1 black sheet). */
  reliefVis: number;
  /** Fibre / tooth handover applies (false for coated: cracks have no baked counterpart). */
  handover: boolean;
}

const toLin = (c: number): number => Math.pow(Math.max(0, c), 2.2);
function hexLin(hex: string): [number, number, number] {
  const h = (hex || '#000000').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  return [toLin(((n >> 16) & 255) / 255), toLin(((n >> 8) & 255) / 255), toLin((n & 255) / 255)];
}

const SIG_MACHINE = 0.51;
const SIG_HAND = 0.95;
const SIG_NONE = 3.0;
/** Papers whose fibres follow the machine direction (the tooth is stretched along it too). */
const MACHINE_GRAIN = new Set<PaperTypeId>(['printer', 'cardstock', 'cardstock-ribbed', 'cardstock-canvas', 'newspaper', 'kraft']);

export interface DetailInput {
  paperId: PaperTypeId;
  /** Paper colour (sRGB 0..1) when the layer tints it; default the paper's own base colour. */
  base?: readonly [number, number, number];
  /** Project texture strength (finish.paperTexture), default 1. */
  strength?: number;
}

/** Per paper detail parameters, derived from papers.ts (PaperType + PaperSurface). */
export function detailParamsFor(inp: DetailInput): DetailParams {
  const paper = getPaperType(inp.paperId);
  const surf = getPaperSurface(inp.paperId);
  const cls = detailClassOf(inp.paperId);
  const ts = Math.min(2, Math.max(0, inp.strength ?? 1));
  const rs = 1 + (ts - 1) * 0.7;
  const f = paper.fiberScaleMm;
  const baseSrgb = inp.base ?? ((): [number, number, number] => {
    const h = hexLin(paper.baseColor);
    return [Math.pow(h[0], 1 / 2.2), Math.pow(h[1], 1 / 2.2), Math.pow(h[2], 1 / 2.2)];
  })();
  const baseLin: [number, number, number] = [toLin(baseSrgb[0]), toLin(baseSrgb[1]), toLin(baseSrgb[2])];
  const baseL = luma3(baseLin);
  const texel = texelMmOf(f);

  // ---- tooth: continues the baked tooth below its texel (4 texels and finer)
  const hT = surf.bump[0] * f * (0.5 + paper.roughness) * rs; // = u_surfH.x
  const hF = surf.bump[1] * f * (0.2 + 0.5 * paper.fiberStrength) * rs; // = u_surfH.y
  const toothSdHeight = 0.18 * hT * K_TOOTH_H;
  const a2x = toothOf(surf, paleness(...baseLin)) * ts;
  const smoothW = smoothstep(0.3, 0.8, baseL);
  const toothSdAlb = a2x * (0.108 * smoothW + 0.18 * (1 - Math.min(1, baseL))) * K_TOOTH_ALB;
  const machine = MACHINE_GRAIN.has(inp.paperId);
  const sig = machine ? SIG_MACHINE : isWatercolour(inp.paperId) || inp.paperId === 'parchment' ? SIG_HAND : SIG_NONE;
  const toothOn = cls === 'uncoated' || cls === 'felt' || cls === 'long-fibre' || cls === 'coated' || cls === 'metal';
  const tooth = {
    lam0: Math.min(0.28, Math.max(0.05, 4 * texel)),
    heightPerUnit: toothOn ? toothSdHeight / TOOTH_NOISE_SD : 0,
    albedoPerUnit: toothOn ? toothSdAlb / TOOTH_NOISE_SD : 0,
    aspect: machine ? 1.8 : 1,
    gain: TOOTH_GAIN,
  };

  // ---- fibre layers
  const lightC = [0, 1, 2].map((i) => Math.min(1, (baseLin[i] + (1 - baseLin[i]) * 0.45) * (surf.fibreTint[i] ?? 1)));
  const lightRel = Math.min(2.5, Math.max(0, luma3(lightC) / Math.max(baseL, 1e-3) - 1));
  const darkRel = 1 - luma3(surf.fleckTint);
  const mk = (shape: ShapeId, s: number, albedo: number, heightMm: number): DetailLayer => {
    const sh = FIBRE_SHAPES[shape];
    return { shape, C: sh.C, Lm: sh.Lm, W: sh.W, sig: s, albedo, heightMm, mean: FIBRE_MEAN[shape] };
  };
  let fibA: DetailLayer;
  let fibB: DetailLayer;
  const ribbon = K_RIBBON * (1 - 0.6 * Math.min(1, 1 - baseL)); // white sheets layer visibly, dark ones do not
  if (cls === 'uncoated') {
    fibA = mk('paper-A', sig, (surf.albedo[1] * ts * lightRel * K_FIB_ALB) - ribbon * paper.fiberStrength, hF * K_FIB_H_A);
    fibB = mk('paper-B', sig, -(surf.albedo[2] * ts * darkRel * 0.5 * K_FIB_ALB) - ribbon * 0.5 * paper.fiberStrength, hF * K_FIB_H_B);
  } else if (cls === 'felt') {
    fibA = mk('felt-A', sig, surf.albedo[1] * ts * lightRel * K_FIB_ALB * 2.5, hF * K_FIB_H_A * 1.4);
    fibB = mk('felt-B', sig, -(surf.albedo[2] * ts * darkRel * 0.5 * K_FIB_ALB), hF * K_FIB_H_B * 1.4);
  } else if (cls === 'long-fibre') {
    fibA = mk('long-A', paper.id === 'kraft' ? SIG_MACHINE : 0.7, surf.albedo[1] * ts * lightRel * K_FIB_ALB, hF * K_FIB_H_A);
    fibB = mk('long-B', paper.id === 'kraft' ? SIG_MACHINE : 0.7, -(surf.albedo[2] * ts * darkRel * 0.5 * K_FIB_ALB), hF * K_FIB_H_B);
  } else if (cls === 'coated') {
    // micro cracks of the coating (dark hairlines, 9 um): by how brittle the coat is, scaled with the peel it already has
    const brittle = { 'glossy-photo': 0.5, 'matte-photo': 0.35, magazine: 0.5, wrapping: 0.5, vellum: 0.15 }[inp.paperId as 'glossy-photo'] ?? 0.3;
    fibA = mk('crack-A', SIG_NONE, -0.22 * brittle * ts, -0.004 * brittle);
    fibB = mk('off', SIG_NONE, 0, 0);
  } else {
    fibA = mk('off', SIG_NONE, 0, 0);
    fibB = mk('off', SIG_NONE, 0, 0);
  }
  const cal = CLASS_CAL[cls];
  const pg = PAPER_GAIN[inp.paperId] ?? 1;
  for (const L of [fibA, fibB]) { L.albedo *= cal.alb * pg; L.heightMm *= cal.h * pg; }
  tooth.heightPerUnit *= cal.tooth * pg;
  tooth.albedoPerUnit *= cal.tooth * pg;
  if (cls === 'metal' || cls === 'none') {
    fibA.albedo = fibA.heightMm = fibB.albedo = fibB.heightMm = 0;
  }

  // ---- specks: pores of every paper; flecks of the coarse papers (dark inclusions)
  let specks: DetailParams['specks'];
  if (cls === 'long-fibre') specks = { C: 0.3, dens: 8, rMm: 0.025, depth: Math.min(0.3, surf.albedo[2] * ts * darkRel * 0.8), mean: 0 };
  else if (cls === 'felt') specks = { C: 0.3, dens: 6, rMm: 0.035, depth: Math.min(0.5, surf.albedo[2] * ts * darkRel), mean: 0 };
  else if (cls === 'coated') specks = { C: 0.25, dens: 10, rMm: 0.006, depth: 0.3, mean: 0 };
  else if (cls === 'uncoated') specks = { C: 0.25, dens: 12, rMm: 0.016, depth: Math.min(0.5, 0.1 + surf.albedo[2] * ts * darkRel * 0.6), mean: 0 };
  else specks = { C: 0.25, dens: 0, rMm: 0.01, depth: 0, mean: 0 };
  const P = Math.min(1, specks.dens * specks.C * specks.C);
  specks.mean = (P * 1.5419 * specks.rMm * specks.rMm) / (specks.C * specks.C);

  return {
    paperId: inp.paperId,
    cls,
    fibScaleMm: f,
    texelMm: texel,
    strength: ts,
    tooth,
    fibA,
    fibB,
    specks,
    reliefVis: reliefVisibility(baseL),
    handover: cls !== 'coated',
  };
}

// ---------------------------------------------------------------------------------------------- edge hairs (Q12)

/** Q12: edge hairs of torn and deckle edges are `tearFiberMm / 2.3` long (median). */
export const HAIR_TEAR_DIVISOR = 2.3;
/** Median hair length of the clean cuts (scissors, knife), mm. */
export const HAIR_CUT_MEDIAN_MM = 0.09;

const HAIR_SHED: Partial<Record<CutToolId | 'clean', number>> = { scissors: 0.3, knife: 0.15, torn: 0.65, deckle: 0.6, pinking: 0.3 };

/** Median hair length of an edge tool on a paper (mm); 0 where no hairs grow (burned, laser, folded, clean). */
export function hairMedianMm(paperId: PaperTypeId, tool: CutToolId | 'clean'): number {
  const shed = HAIR_SHED[tool] ?? 0;
  if (shed <= 0) return 0;
  const tear = getPaperType(paperId).tearFiberMm;
  return tool === 'torn' || tool === 'deckle' ? tear / HAIR_TEAR_DIVISOR : HAIR_CUT_MEDIAN_MM;
}

export function hairParamsFor(paperId: PaperTypeId, tool: CutToolId | 'clean'): DetailEdgeHairs {
  const paper = getPaperType(paperId);
  const shed = HAIR_SHED[tool] ?? 0;
  const Lmed = hairMedianMm(paperId, tool);
  const rough = tool === 'torn' || tool === 'deckle';
  const Lcap = rough ? Math.min(2.2, Math.max(0.3, paper.tearFiberMm)) : 0.3;
  const maxAng = rough ? 0.5 : 0.7;
  // cell: wide enough that three cells cover the leaning hair (shader cap = 0.95 C / (sin maxAng + 0.25))
  const C = Math.max(0.15, (Lcap * (Math.sin(maxAng) + 0.25)) / 0.95);
  // the torn / cut fibres show the CORE of the sheet (what the base edge fringe shows), a touch darker than the lit surface
  // (dyed-through sheets fray to lighter fibres than their dyed surface: pulled halfway to white, like the base's edge fringe)
  const core0 = hexLin(paper.coreColor);
  const core = paper.dyedThrough ? (core0.map((c) => c + (1 - c) * 0.5) as [number, number, number]) : core0;
  const k = 0.96;  return {
    C,
    shed,
    Lmed,
    Lcap,
    W: rough ? 0.014 : 0.01,
    maxAng,
    opacity: rough ? 0.6 : 0.5,
    colourLin: [Math.min(1, core[0] * k), Math.min(1, core[1] * k), Math.min(1, core[2] * k)],
    enabled: shed > 0 && !(paper.id === 'foil' || paper.id === 'glitter'),
  };
}

// ---------------------------------------------------------------------------------------------- uniform packing

/** Per draw inputs of `detailUniformValues` besides the paper parameters. */
export interface DetailDrawInput {
  scale: number;
  pxPerMm: number;
  /** Slope-light vector (canvas frame) from `slopeLightFromLightInfo`. */
  slope: readonly [number, number];
  tool: CutToolId | 'clean';
  /** The piece seed offset (mm), as u_seedOff of render-piece (hash seeds only). */
  seedOff: readonly [number, number];
  /** Flat light colour the hair colour is scaled by (rig eflat); default white. */
  hairScale?: readonly [number, number, number];
}

/** Integer seed of a piece for the hash lattices (the shader mixes it into cell ids, never into lattice coordinates). */
export const seedOf = (seedOff: readonly [number, number]): number => (Math.floor(seedOff[0] * 0.5) + 401 * Math.floor(seedOff[1] * 0.5)) % 4093;

/**
 * Every detail uniform of shaders/detail.ts DETAIL_UNIFORMS as a flat number list, for a draw. (The geometry uniforms of
 * the piece program, u_view, u_piece, u_texSize, u_quad*, u_pieceScale, u_pieceRotV, u_pxPerMm, u_scale, u_seedOff,
 * u_grainV, u_clip and the samplers, are set by the integration exactly as for render-piece.)
 */
export function detailUniformValues(dp: DetailParams, d: DetailDrawInput): Record<string, number[]> {
  const gate = detailGate(d.scale, d.pxPerMm, dp.fibScaleMm);
  const hair = hairParamsFor(dp.paperId, d.tool);
  const hs = d.hairScale ?? [1, 1, 1];
  const kFib = dp.handover ? gate.kMag : 1;
  const sp = dp.specks;
  return {
    u_dGate: [gate.wFoot, kFib, 1, seedOf(d.seedOff)],
    u_dTooth: [dp.tooth.lam0, dp.tooth.heightPerUnit, dp.tooth.aspect, dp.tooth.gain],
    u_dToothA: [dp.tooth.albedoPerUnit, dp.reliefVis, 0, 0],
    u_dFibA: [dp.fibA.C, dp.fibA.Lm, dp.fibA.W, dp.fibA.sig],
    u_dFibB: [dp.fibB.C, dp.fibB.Lm, dp.fibB.W, dp.fibB.sig],
    u_dFibG: [dp.fibA.albedo, dp.fibB.albedo, dp.fibA.heightMm, dp.fibB.heightMm],
    u_dMean: [dp.fibA.mean, dp.fibB.mean, sp.mean, 0],
    u_dSpeck: [sp.C, sp.dens, sp.rMm, sp.depth],
    u_dHair: [hair.C, hair.enabled ? hair.shed : 0, hair.Lmed, hair.Lcap],
    u_dHair2: [hair.W, hair.maxAng, hair.opacity, hair.enabled ? 1 : 0],
    u_dHairC: [hair.colourLin[0] * hs[0], hair.colourLin[1] * hs[1], hair.colourLin[2] * hs[2]],
    u_dSlope: [d.slope[0], d.slope[1]],
  };
}








