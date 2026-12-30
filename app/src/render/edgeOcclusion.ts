/**
 * Edge shadow (the soft shadow where one piece lies on another): the pure half of docs/EDGE_OCCLUSION.md sections 3 to 5.
 * No GL, no DOM. The constants live HERE once; render/shaders/shadow.ts (lane E1) interpolates them into the shader text
 * through edgeOcclusionGlsl(), and the unit tests, the harness (tests/edgeao) and the UI read the same functions.
 *
 * What it is: a height-aware occlusion of the AMBIENT share of the light on the receiving sheet,
 *   f = 1 - cast shadow - (1 - sTint) * ao,     ao = min(O0(h) * shape(c)^GAMMA * K, AO_CAP)
 * where h is the step height (mm) of the piece over what lies under it, c the disc-filtered coverage of the piece around
 * the pixel (centre shifted toward the key light) and K the project's Edge shadow setting (Finish.edgeOcclusion).
 * Everything here is in millimetres; the shader converts with u_pxPerMm, so the ring is the same size at every zoom.
 */
import type { CaptureSettings, Finish, RenderVariant, TapeKind } from '../model/types';
import { tapeThicknessMm } from './edgeFibres';

// ---- constants (docs/EDGE_OCCLUSION.md 3.1 to 3.3 and 4.2). Starting values: calibration step B3 may move them.
/** Edge standoff (mm): a hand-glued edge is not on the surface. Enters ONLY the width law R(h). */
export const EO_E0 = 0.08;
/** Width law R(h) = clamp(EO_RMIN + EO_RK * sqrt(h + EO_E0), EO_RMIN, EO_RCAP), mm. */
export const EO_RMIN = 0.35; // was 0.5, 1.1, 2.0: darker and quicker fade (owner note edge-shadow-strength, EDGE_OCCLUSION.md 12)
export const EO_RK = 0.8;
export const EO_RCAP = 1.4;
/** Strength law O0(h) = EO_OMAX * (1 - exp(-h / EO_H0)) * (1 - exp(-h / EO_G0)). */
export const EO_OMAX = 1.0;
export const EO_H0 = 0.3;
export const EO_G0 = 0.05;
/** Shift of the filter centre toward the key: (EO_SHIFT0 + EO_SHIFTR * R / EO_RCAP) * (1 - EO_SOFTK * soft) * min(tl, 1) * R. */
export const EO_SHIFT0 = 0.45;
export const EO_SHIFTR = 0.15;
export const EO_SOFTK = 0.55;
/** The rig's softness 0..1 from the penumbra slope par.x = EO_SOFT_LO + EO_SOFT_SPAN * softness. */
export const EO_SOFT_LO = 0.06;
export const EO_SOFT_SPAN = 0.26;
/** Profile shape: n = min(2 c, EO_TOP) / EO_TOP, then n^EO_GAMMA (steep foot, slow tail). */
export const EO_TOP = 1.5;
export const EO_GAMMA = 1.8; // was 1.3: a steeper foot and a shorter tail (d90/d50 about 1.6)
/** The ambient is never fully removed by this term (a K of 2 would otherwise draw a black outline). */
export const AO_CAP = 0.9;
/**
 * Omnidirectional floor (owner request of 20 Dec: ambient occlusion in ALL directions, not only away from the key): the
 * UNSHIFTED ring (filter centre on the pixel, so symmetric on every side whatever the light does) times this fraction, taken as
 * the larger of it and the key-shifted ring (max, never a sum: the shadow side keeps its look exactly). Scales with K, 0 at K 0.
 */
export const EO_FLOOR = 1.0; // owner 20 Dec: a clear ring on every side; 0.3-0.5 only lengthened the tail, the ring AT the lit edge barely moved (EDGE_OCCLUSION.md 13)
/** Guard of the horizontal reach per mm of height (overhead light: tl = 0). */
export const EO_DIR_EPS = 1e-4;
/** Below this step (mm) nothing is underneath: no ring (the shader's discard). */
export const EO_DH_MIN = 0.005;
/** The largest reach on the shadow side is RCAP + shift(RCAP, soft 0, tl 1) = 2.24 mm (was 3.2), plus the filter taps' margin; the shadow quad margin is fixed. */
export const EDGE_AO_REACH_MM = 2.34;
/** The margin (mm) of EDGE_AO_REACH_MM over the exact reach R + shift: the filter's outer taps sit at 1.03 R and the mip footprint adds a little. */
export const EO_REACH_PAD = 0.1;
/** The export tile apron (Renderer SCENE_REACH_MM = FROST_MAX_MM): the ring must stay inside it, so no apron change. */
export const EO_SCENE_REACH_MM = 3.5;
/** Capture-variant trims (only while capture.mode === 'render'): clay a little deeper, early 3D none. Studio is 1. */
export const EO_VARIANT_TRIM: Readonly<Record<RenderVariant, number>> = { studio: 1, clay: 1.3, early3d: 0 };

/**
 * Receiver tint (owner answer edge-shadow-colour, "Tinted by nearby colour"): the ring takes some colour from the paper it falls on.
 * The occlusion of each channel's ambient share is scaled by 1 - EO_TINT_K * dev, dev = that channel's deviation from the receiver's
 * mean, relative to the mean, clamped to +-EO_TINT_LIM (so the multiplier stays within 1 +- K * LIM: saturation-limited). The
 * deviation is faded in between EO_TINT_DEAD0 and EO_TINT_DEAD1 of the receiver's max - min, so a neutral paper (and a nearly
 * neutral one) gets exactly the multiplier 1: no hue shift, the old look unchanged. A red receiver loses less red, so its shadow is a deeper red.
 */
export const EO_TINT_K = 0.4;
export const EO_TINT_LIM = 0.6;
export const EO_TINT_DEAD0 = 0.03;
export const EO_TINT_DEAD1 = 0.15;

/** The setting's range and step (the Paper section slider). */
export const EDGE_SHADOW_MAX = 2;
export const EDGE_SHADOW_STEP = 0.05;

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

// ---- the two laws, pure functions of the step height h (mm)
/** Width of the filter disc (mm): rises with h, never falls, 0.50 .. 2.00. */
export function edgeOcclusionR(h: number): number {
  return clamp(EO_RMIN + EO_RK * Math.sqrt(Math.max(h, 0) + EO_E0), EO_RMIN, EO_RCAP);
}

/** Peak occlusion of the ambient share, 0 at h = 0, rising to EO_OMAX: the second factor makes a vanishing step vanish smoothly. */
export function edgeOcclusionO0(h: number): number {
  const x = Math.max(h, 0);
  return EO_OMAX * (1 - Math.exp(-x / EO_H0)) * (1 - Math.exp(-x / EO_G0));
}

/** The rig's softness 0..1 from the shadow slot's penumbra slope (par.x = 0.06 + 0.26 softness). */
export function edgeOcclusionSoft(parX: number): number {
  return clamp((parX - EO_SOFT_LO) / EO_SOFT_SPAN, 0, 1);
}

/** Shift (mm) of the filter centre toward the key light. tl = the key's horizontal reach per mm of height (0 overhead). */
export function edgeOcclusionShift(h: number, soft: number, tl: number): number {
  const R = edgeOcclusionR(h);
  return (EO_SHIFT0 + (EO_SHIFTR * R) / EO_RCAP) * (1 - EO_SOFTK * clamp(soft, 0, 1)) * Math.min(Math.max(tl, 0), 1) * R;
}

/** Unit direction toward the key from tau = (key reach per mm of height). An overhead light (or a lamp straight above) gives (0, 0), never NaN. */
export function edgeOcclusionDir(tau: readonly [number, number]): [number, number] {
  const tl = Math.hypot(tau[0], tau[1]);
  const d = Math.max(tl, EO_DIR_EPS);
  return [tau[0] / d, tau[1] / d];
}

/** Farthest distance (mm) from the piece edge the ring reaches on the shadow side. */
export function edgeOcclusionReach(h: number, soft: number, tl: number): number {
  return edgeOcclusionR(h) + edgeOcclusionShift(h, soft, tl);
}

/**
 * The reach the VIEW PLAN keeps for the ring in a scene (docs/ZOOM_TEXTURES.md Z19, the remedy of W2c): the farthest the ring can
 * reach from the tallest step the scene really has (hMaxMm: the highest piece top over the card plus the largest lift, mm) under
 * the key's softness `soft` (0..1) with the key at its worst (tl 1: a low key shifts the disc the farthest), plus EO_REACH_PAD
 * for the filter taps beyond the disc. 2.34 mm (EDGE_AO_REACH_MM) only from a step of about 1 mm; about 1.2 to 1.6 mm for the
 * 0.1 to 0.5 mm sheets of a flat card. 0 when no piece stands above anything (no ring at all). Never above EDGE_AO_REACH_MM.
 */
export function edgeOcclusionSceneReach(hMaxMm: number, soft: number): number {
  if (!(hMaxMm > EO_DH_MIN)) return 0;
  return Math.min(EDGE_AO_REACH_MM, edgeOcclusionReach(hMaxMm, soft, 1) + EO_REACH_PAD);
}

/** Fraction of a disc of radius r (centre s mm outside a straight edge; s < 0 = inside the piece) that lies on the piece. */
export function discCoverage(s: number, r: number): number {
  if (!(r > 0)) return s < 0 ? 1 : 0;
  const t = s / r;
  if (t >= 1) return 0;
  if (t <= -1) return 1;
  return (Math.acos(t) - t * Math.sqrt(1 - t * t)) / Math.PI;
}

/** The profile shape n^GAMMA from the coverage c (0..1, 0.5 at the edge when the shift is 0). */
export function edgeOcclusionShape(c: number): number {
  const n = Math.min(2 * clamp(c, 0, 1), EO_TOP) / EO_TOP;
  return Math.pow(n, EO_GAMMA);
}

/**
 * `ao` for one receiver pixel: 0 where nothing is underneath (dh <= 5 micrometres) or beyond the card edge with the table
 * shown (insideCard false); otherwise min(O0(h) * shape(c) * K, AO_CAP) with h = dh + lift (NOT dh alone: a lifted corner is a bigger step).
 */
export function edgeOcclusionAo(c: number, dh: number, lift: number, K: number, insideCard = true): number {
  if (!(dh > EO_DH_MIN) || !insideCard || !(K > 0)) return 0;
  return clamp(Math.min(edgeOcclusionO0(dh + Math.max(lift, 0)) * edgeOcclusionShape(c) * K, AO_CAP), 0, AO_CAP);
}

/**
 * The ring the renderer draws: the key-shifted ring `ao` (edgeOcclusionAo of the shifted coverage) or the omnidirectional floor
 * EO_FLOOR * edgeOcclusionAo(c0, ...) of the unshifted coverage c0, whichever is larger. Never above AO_CAP (both terms are capped).
 */
export function edgeOcclusionAoWithFloor(cShifted: number, cCentred: number, dh: number, lift: number, K: number, insideCard = true): number {
  const shifted = edgeOcclusionAo(cShifted, dh, lift, K, insideCard);
  return Math.max(shifted, EO_FLOOR * edgeOcclusionAo(cCentred, dh, lift, K, insideCard));
}

/** Per-channel multiplier (about 0.76 .. 1.24, exactly 1 for a neutral receiver) of the ring's ambient occlusion for a receiver colour (the colour target's values). */
export function edgeOcclusionTint(rgb: readonly [number, number, number]): [number, number, number] {
  const mx = Math.max(rgb[0], rgb[1], rgb[2]);
  const mn = Math.min(rgb[0], rgb[1], rgb[2]);
  const mean = (rgb[0] + rgb[1] + rgb[2]) / 3;
  const x = clamp((mx - mn - EO_TINT_DEAD0) / (EO_TINT_DEAD1 - EO_TINT_DEAD0), 0, 1);
  const gate = x * x * (3 - 2 * x);
  const k = (v: number): number => 1 - EO_TINT_K * gate * clamp((v - mean) / Math.max(mean, 0.1), -EO_TINT_LIM, EO_TINT_LIM);
  return [k(rgb[0]), k(rgb[1]), k(rgb[2])];
}

/** Translucent sheets (u_transmit): no ring inside the sheet's own footprint (own 0..1), scaled by 1 - Tw outside. */
export function edgeOcclusionTranslucent(ao: number, own: number, Tw: number): number {
  return ao * (1 - clamp(own, 0, 1)) * (1 - clamp(Tw, 0, 1));
}

/** The light factor of one channel: the cast shadow `rem` removes direct light, the ambient share (1 - sTint) is removed by `ao`. */
export function edgeOcclusionFactor(rem: number, tq: number, sTint: number, ao: number): number {
  return clamp(1 - rem * (1 - tq) - (1 - sTint) * ao, 0, 1);
}

export interface EdgeProfileInput {
  /** Step height (mm), lift included. */
  h: number;
  /** Distance from the piece edge, mm, positive outward onto the receiver. */
  x: number;
  /** 'shadow' = the side away from the key (centre shifted toward the piece), 'lit' = the side toward the key. */
  side: 'shadow' | 'lit';
  /** The setting K (0..2, times the variant trim). */
  K: number;
  /** The ambient share 1 - sTint of the light (0..1). */
  ambient: number;
  /** The rig's softness 0..1. */
  soft: number;
  /** The key's horizontal reach per mm of height (0 overhead; 1 at 45 degrees; capped at 1 in the shift). */
  tl: number;
}

/** `ao` of a straight edge at distance x (mm): the half-plane disc-coverage profile, the same quantity the shader samples. */
export function edgeOcclusionProfileAo(p: EdgeProfileInput): number {
  const R = edgeOcclusionR(p.h);
  const shift = edgeOcclusionShift(p.h, p.soft, p.tl);
  const s = p.side === 'shadow' ? p.x - shift : p.x + shift;
  const c = discCoverage(s, R);
  return edgeOcclusionAo(c, p.h, 0, p.K);
}

/** The factor on open paper (1 = no darkening) of the key-shifted term alone at distance x (no floor). */
export function edgeOcclusionProfile(p: EdgeProfileInput): number {
  return 1 - clamp(p.ambient, 0, 1) * edgeOcclusionProfileAo(p);
}

/** `ao` of a straight edge at distance x WITH the omnidirectional floor (what the shader draws): max(shifted ring, EO_FLOOR * centred ring). */
export function edgeOcclusionProfileAoFloored(p: EdgeProfileInput): number {
  const c0 = discCoverage(p.x, edgeOcclusionR(p.h));
  return Math.max(edgeOcclusionProfileAo(p), EO_FLOOR * edgeOcclusionAo(c0, p.h, 0, p.K));
}

/** The factor on open paper (1 = no darkening) with the floor, as drawn. */
export function edgeOcclusionProfileFloored(p: EdgeProfileInput): number {
  return 1 - clamp(p.ambient, 0, 1) * edgeOcclusionProfileAoFloored(p);
}

// ---- the setting
/**
 * The effective strength K the renderer uses: clamp(finish.edgeOcclusion ?? 1, 0, 2) times the capture-variant trim.
 * The trim applies ONLY while capture.mode === 'render' (the render block, with its variant, persists in the stored capture
 * while another mode is active). Pass the capture the renderer draws (renderedCapture(project)); with no capture (the
 * working view's plain look) the trim is 1. The layer opacity is applied by the caller.
 */
export function edgeOcclusionStrength(finish: Pick<Finish, 'edgeOcclusion'>, capture?: Pick<CaptureSettings, 'mode' | 'render'> | null): number {
  const raw = finish.edgeOcclusion;
  const base = typeof raw === 'number' && Number.isFinite(raw) ? clamp(raw, 0, 2) : 1;
  const trim = capture && capture.mode === 'render' ? (EO_VARIANT_TRIM[capture.render.variant] ?? 1) : 1;
  return base * trim;
}

/** True when the ring draws at all (the shadow pass gate: strength > 0.001 || edgeK > 0.001). */
export function edgeOcclusionOn(k: number): boolean {
  return k > 0.001;
}

// ---- plain words for the slider (Paper section)
/** none below 0.05, faint below 0.6, natural up to 1.25, deep above. */
export function edgeShadowWord(v: number): 'none' | 'faint' | 'natural' | 'deep' {
  return v < 0.05 ? 'none' : v < 0.6 ? 'faint' : v <= 1.25 ? 'natural' : 'deep';
}
/** The slider's value text: "none", "faint 0.40×", "natural 0.85×", "deep 1.50×". */
export function edgeShadowText(v: number): string {
  const w = edgeShadowWord(v);
  return w === 'none' ? w : `${w} ${v.toFixed(2)}×`;
}

// ---- the tape's edge shadow (docs/EDGE_FIBRES.md section 9, owner request U069): the same laws, the receiver is what the strip lies on
/** Tape kind ids in the glue shaders' order (glue/tapeLook.TAPE_KIND_ID: clear 0, masking 1, washi 2, duct 3, electrical 4, glitter 5). */
export const TAPE_RING_KINDS: readonly TapeKind[] = ['clear', 'masking', 'washi', 'duct', 'electrical', 'glitter'];

/** The step height (mm) a tape of this kind makes over what it lies on: its thickness (film plus adhesive, edgeFibres.TAPE_THICKNESS_MM). */
export function tapeRingStepMm(kind: TapeKind | number): number {
  const k = typeof kind === 'number' ? TAPE_RING_KINDS[kind] ?? 'clear' : kind;
  return tapeThicknessMm(k);
}

/**
 * The step a tape strip adds to the SCENE reach of the ring: its thickness, its largest lifted end (mm) and what it drapes over
 * (`belowMm`: the tallest piece the tent can bridge; 0 for tape on the bare card). The Renderer takes the maximum of this and
 * the pieces' steps as hMax of edgeOcclusionSceneReach, so the view plan and the export tile apron keep the tape ring's reach.
 */
export function edgeOcclusionTapeStepMm(kind: TapeKind | number, liftMm = 0, belowMm = 0): number {
  return tapeRingStepMm(kind) + Math.max(liftMm, 0) + Math.max(belowMm, 0);
}

/** The thickest tape (duct): the step used when the kind is not known on the CPU (tape corners drawn from the style's roll). */
export const TAPE_RING_MAX_STEP_MM = Math.max(...TAPE_RING_KINDS.map((k) => tapeThicknessMm(k)));

/** Per-axis ramp of the tape ring: the coverage of a disc of radius r centred s mm outside an edge (the 1-D factor of the strip's disc coverage). */
export const tapeRingRamp = discCoverage;

/**
 * `ao` of a tape strip at a point of its x-axis profile (a straight long edge): distance x mm outside the edge, step h = thickness
 * (+ gap), the key's shift toward the strip on the shadow side. The GPU row of tests/edgeao/tape.mjs compares the shader with this.
 */
export function tapeRingAo(kind: TapeKind | number, x: number, side: 'shadow' | 'lit', K: number, soft: number, tl: number, gapMm = 0, across = 1): number {
  const h = tapeRingStepMm(kind) + gapMm;
  // `across` = cosine of the angle between the key's horizontal direction and the edge normal (1: the key is perpendicular to the edge)
  const shift = edgeOcclusionShift(h, soft, tl) * clamp(across, -1, 1);
  const s = side === 'shadow' ? x - shift : x + shift;
  return edgeOcclusionAo(discCoverage(s, edgeOcclusionR(h)), h, 0, K);
}

// ---- GLSL: the same constants and laws as shader text (interpolated like HEADER; lane E1 appends the covAt call)
const glf = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/** [GLSL name, value] of every constant the shader needs (the unit test reads them back from the shader text). */
export const EDGE_GLSL_CONSTANTS: ReadonlyArray<readonly [string, number]> = [
  ['EO_E0', EO_E0], ['EO_RMIN', EO_RMIN], ['EO_RK', EO_RK], ['EO_RCAP', EO_RCAP], ['EO_OMAX', EO_OMAX], ['EO_H0', EO_H0],
  ['EO_G0', EO_G0], ['EO_SHIFT0', EO_SHIFT0], ['EO_SHIFTR', EO_SHIFTR], ['EO_SOFTK', EO_SOFTK], ['EO_SOFT_LO', EO_SOFT_LO],
  ['EO_SOFT_SPAN', EO_SOFT_SPAN], ['EO_TOP', EO_TOP], ['EO_GAMMA', EO_GAMMA], ['EO_CAP', AO_CAP], ['EO_FLOOR', EO_FLOOR], ['EO_DIR_EPS', EO_DIR_EPS],
  ['EO_REACH_MM', EDGE_AO_REACH_MM], ['EO_TINT_K', EO_TINT_K], ['EO_TINT_LIM', EO_TINT_LIM], ['EO_TINT_DEAD0', EO_TINT_DEAD0],
  ['EO_TINT_DEAD1', EO_TINT_DEAD1],
];

/**
 * GLSL ES 3.00 text: the constants and the pure laws (eoR, eoO0, eoSoft, eoShiftMm, eoDir, eoAo). The shadow shader
 * adds only the covAt call and the combine of section 3.7. Mirrors edgeOcclusionR / O0 / Shift / Dir / Ao above.
 */
export function edgeOcclusionGlsl(): string {
  const consts = EDGE_GLSL_CONSTANTS.map(([n, v]) => `const float ${n} = ${glf(v)};`).join('\n');
  return `${consts}
float eoR(float h) { return clamp(EO_RMIN + EO_RK * sqrt(max(h, 0.0) + EO_E0), EO_RMIN, EO_RCAP); }
float eoO0(float h) { float x = max(h, 0.0); return EO_OMAX * (1.0 - exp(-x / EO_H0)) * (1.0 - exp(-x / EO_G0)); }
float eoSoft(float parX) { return clamp((parX - EO_SOFT_LO) / EO_SOFT_SPAN, 0.0, 1.0); }
float eoShiftMm(float h, float soft, float tl) {
  float R = eoR(h);
  return (EO_SHIFT0 + EO_SHIFTR * R / EO_RCAP) * (1.0 - EO_SOFTK * clamp(soft, 0.0, 1.0)) * min(max(tl, 0.0), 1.0) * R;
}
vec2 eoDir(vec2 tau) { return tau / max(length(tau), EO_DIR_EPS); }
float eoAo(float c, float h, float k) {
  float n = min(2.0 * clamp(c, 0.0, 1.0), EO_TOP) / EO_TOP;
  return min(eoO0(h) * pow(n, EO_GAMMA) * k, EO_CAP);
}
float eoAoFloor(float aoShifted, float cCentred, float h, float k) { return max(aoShifted, EO_FLOOR * eoAo(cCentred, h, k)); }`;
}

/** GLSL text of the receiver tint (TS twin: edgeOcclusionTint); follows edgeOcclusionGlsl() (its constants) in the shadow and tape shaders. */
export function edgeOcclusionTintGlsl(): string {
  return `vec3 eoTint(vec3 rec) {
  float mx = max(rec.r, max(rec.g, rec.b));
  float mn = min(rec.r, min(rec.g, rec.b));
  float mean = (rec.r + rec.g + rec.b) / 3.0;
  float gate = smoothstep(EO_TINT_DEAD0, EO_TINT_DEAD1, mx - mn);
  return vec3(1.0) - EO_TINT_K * gate * clamp((rec - vec3(mean)) / max(mean, 0.1), -EO_TINT_LIM, EO_TINT_LIM);
}`;
}

/**
 * GLSL text of the tape ring's one extra law: the coverage of a disc of radius R centred s outside a straight edge (the exact
 * half-plane profile, TS twin: discCoverage). The tape shader multiplies it across the width and at both ends, so a long edge
 * reads the same profile as a piece edge and a corner gets the quarter-plane value 0.25.
 */
export function edgeOcclusionRampGlsl(): string {
  return `float eoRamp(float s, float R) {
  float t = clamp(s / max(R, 1e-4), -1.0, 1.0);
  return (acos(t) - t * sqrt(max(1.0 - t * t, 0.0))) / 3.14159265;
}`;
}
