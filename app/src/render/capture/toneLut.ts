/**
 * The capture chain's tone LUT (CAPTURE design 2.1 step 10): per-channel curves in the log2 domain, LINEAR in,
 * display-referred LINEAR out (render-capture sRGB-encodes once after it). Pure: no GL. OWNER: render agent.
 *
 * Texel i (of LUT_SIZE) holds T(2^(LOG2_MIN + (LOG2_MAX - LOG2_MIN) * i / (LUT_SIZE - 1))); the shader reads it at
 * u = (log2 x - LOG2_MIN) / (LOG2_MAX - LOG2_MIN), texel coordinate (0.5 + (LUT_SIZE - 1) u) / LUT_SIZE, LINEAR
 * filtered. Below 2^LOG2_MIN it blends linearly from T(0) (u_toneZero) to texel 0; above 2^LOG2_MAX it clamps.
 *
 * Phase A curves are the retired FINISH_FS tone stages, which work on sRGB-ENCODED values (codebase gamma: pure 2.2);
 * here they are wrapped as lin -> lin: T(x) = dec(curve(enc(x))). The mood grade (rig.finishWbS: a per-channel
 * multiply on the finished display values) is a per-channel gain on the linear output: grade_c * T(x) with
 * grade = finishWbS^2.2, folded into the LUT (exactly today's order: grade after the tone curve).
 */
/** (1024: the legacy shoulder has a kink at encoded 0.86, right where paper white sits; 256 texels miss it by 0.4 level) */
export const LUT_SIZE = 1024;
/**
 * (as built: -14, not the design's -10: below 2^LOG2_MIN the shader blends linearly from T(0), which bends the
 * scanner's black clip and the camera's lifted black by 1-2 levels at 2^-12; from 2^-14 (encoded 3 / 255) it is
 * < 0.25 level everywhere, tested)
 */
export const LOG2_MIN = -14;
export const LOG2_MAX = 3;

/**
 * 'clean' = the white shoulder only; 'camera' = today's photo S-curve + lifted blacks + the white shoulder; 'scanner' = the scan
 * levels + shoulder (old files, photocopy); 'scanClip' = a colour scan's levels clipping paper white (R3); [A5] 'film' = a stock's print curve (ToneParams); 'instant' = the instant print; [A6] 'phone' =
 * the phone's tone mapping (lifted shadows, bright shoulder).
 */
export type ToneCurve = 'clean' | 'camera' | 'scanner' | 'scanClip' | 'film' | 'instant' | 'phone';

/**
 * [A5] [A6] Parameters of the film / instant / phone curves (ignored by the legacy three). All in the ENCODED domain.
 * Stock curves are grey-balanced: only push (green-cyan blacks), cross-process and the instant tints differ per channel.
 */
export interface ToneParams {
  /** S-curve strength (smoothstep mix). */
  s: number;
  /** Black level (encoded) before the push / fade lifts. */
  black: number;
  /** Push stops (0..2): +12 % contrast per stop around 0.42, blacks toward #091210 at 2. */
  push: number;
  /** Fade (0..1): lifted milky blacks, lowered whites. */
  fade: number;
  /** Cross-process (0..1): blue shadows, yellow highlights, harder red / green. */
  cross: number;
  /** Shadow lift (phone local tone mapping). */
  lift: number;
}
export const NO_TONE_PARAMS: ToneParams = { s: 0, black: 0, push: 0, fade: 0, cross: 0, lift: 0 };

/** #091210 encoded: the green-cyan blacks of pushed night film (ref 19 Dresden NOTES), reached at push 2. */
export const PUSH_BLACK: readonly [number, number, number] = [9 / 255, 18 / 255, 16 / 255];
/** Instant print: out = INSTANT_LO + INSTANT_SPAN * in (ref 21 instant-film: lifted blacks, rolled-off whites). */
export const INSTANT_LO = 0.07;
/** (as built: 0.84, not the design's 0.86: with the highlight tint the white's luma stays <= 0.93, checklist F6) */
export const INSTANT_SPAN = 0.84;

const enc = (x: number) => Math.pow(Math.max(x, 0), 1 / 2.2);
const dec = (e: number) => Math.pow(Math.max(e, 0), 2.2);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * Clean, camera and phone: the shoulder starts above white card, so the shading ON white paper stays (docs/research/REALISM_GAPS.md
 * G1: the old one below took more than half of it: a white card varied 4 % from corner to corner, real photos 13 to 30 %).
 * WHITE_EXPOSURE goes with it (linear, before the curve; captureUniforms): white card keeps the brightness it had, Y about 0.78.
 */
export const WHITE_KNEE = 0.9;
export const WHITE_EXPOSURE = 0.92;
export const whiteShoulder = (e: number): number => shoulderFrom(e, WHITE_KNEE);

/** FINISH_FS tone(), kept by the scanner and the film stocks: filmic shoulder on encoded values above 0.86 (asymptote 1.0). */
export function shoulder(e: number): number {
  const x = Math.max(e, 0);
  return x < 0.86 ? x : 0.86 + (1 - Math.exp(-(x - 0.86) * 4)) * 0.14;
}

/**
 * R3: the colour scan's white point (encoded pre-tone). Under the scanner lamp a #ffffff card arrives at about 0.998
 * and a cream card (#fbf8ec) at 0.984 / 0.972 / 0.927 (R / G / B: flat-card harness renders through the inverse of
 * the legacy curve, which showed them at 238 and 237 / 236 / 232). Ref 19 hp-cream-card-clipped-white (a real scan)
 * reads R 255, G 253-254, B 227 on its cream card: the scanner's levels clip the paper's two bright channels and
 * keep its colour in the third. 0.94 does that: the cream card scans at 255 / 255 / 251, white at 255.
 */
export const SCAN_WHITE = 0.94;

/** Identity up to 0.97, then a quadratic knee that reaches 1 (slope 0) at 1.03: a clip without a hard kink. */
export function scanKnee(x: number): number {
  if (x <= 0.97) return Math.max(x, 0);
  if (x >= 1.03) return 1;
  return x - ((x - 0.97) * (x - 0.97)) / 0.12;
}

/** Shoulder from `k` with asymptote 1 (C1 at k). */
function shoulderFrom(e: number, k: number): number {
  const x = Math.max(e, 0);
  return x < k ? x : k + (1 - Math.exp(-(x - k) / (1 - k))) * (1 - k);
}

/** Monotonic S-curve: e + (smoothstep(e) - e) * s below 1, identity above (s < 1). */
function sCurve(e: number, s: number): number {
  if (e >= 1 || e <= 0) return e;
  return e + (e * e * (3 - 2 * e) - e) * s;
}

/** The encoded-domain curve of each tone (the retired FINISH_FS, mode by mode). Channel ch for the tinted curves. */
export function toneEncoded(curve: ToneCurve, e: number, ch: 0 | 1 | 2 = 1, p: ToneParams = NO_TONE_PARAMS): number {
  if (curve === 'camera') {
    // slight S curve (stopped at 1.5: the cubic turns negative above it) + lifted blacks, then the shoulder
    const cs = Math.min(e, 1.5);
    const s = e + (cs * cs * (3 - 2 * cs) - e) * 0.18;
    return whiteShoulder(s * 0.975 + 0.012);
  }
  // scanner white / black point (clips paper white); the saturation 0.96 is render-capture's u_satEnc
  if (curve === 'scanner') return shoulder((e - 0.015) / (0.955 - 0.015));
  // R3: a flatbed's auto levels CLIP paper white (the legacy shoulder above never reaches 1: a white card scanned
  // at 235). White point = a paper of albedo ~0.89 under the scanner lamp; a C1 knee over the last 4 %
  if (curve === 'scanClip') return scanKnee((e - 0.015) / (SCAN_WHITE - 0.015));
  if (curve === 'film') return filmEncoded(e, ch, p);
  if (curve === 'instant') return instantEncoded(e, ch, p);
  if (curve === 'phone') {
    // local tone mapping lifts the shadows (e (1 - e)^2 bump), a gentle S, a bright shoulder
    const x = Math.max(e, 0);
    const l = x < 1 ? x + p.lift * x * (1 - x) * (1 - x) : x;
    return whiteShoulder(p.black + (1 - p.black) * sCurve(l, p.s));
  }
  return whiteShoulder(e);
}

/** [A5] Film print curve: push contrast, S-curve, black level, cross-process, shoulder, push / fade lifts. */
function filmEncoded(e: number, ch: 0 | 1 | 2, p: ToneParams): number {
  // push: +12 % contrast per stop around the mid-tone
  let x = 0.42 + (Math.max(e, 0) - 0.42) * (1 + 0.12 * p.push);
  // cross-process: harder red / green, blue lifted in the shadows and held down in the highlights
  const s = p.s + p.cross * (ch === 0 ? 0.25 : ch === 1 ? 0.15 : -0.05);
  x = sCurve(Math.max(x, 0), s);
  if (ch === 2 && p.cross > 0) x = 0.15 * p.cross + (1 - 0.27 * p.cross) * x;
  let y = shoulder(p.black + (1 - p.black) * x);
  // push lifts the blacks toward the green-cyan of pushed night film; fade lifts them milky and lowers the white
  const pb = (Math.min(2, p.push) / 2) * PUSH_BLACK[ch];
  y = pb + (1 - pb) * y;
  return 0.1 * p.fade + (1 - 0.18 * p.fade) * y;
}

/** [A5] Instant print: S-curve, shoulder from 0.75, lifted / rolled-off range, cyan-green shadows, warm highlights. */
function instantEncoded(e: number, ch: 0 | 1 | 2, p: ToneParams): number {
  const x = shoulderFrom(sCurve(Math.max(e, 0), 0.15), 0.75);
  const y = INSTANT_LO + INSTANT_SPAN * Math.min(x, 1);
  const sh = (1 - clamp01(x)) ** 2;
  const hi = clamp01(x) ** 2;
  const tint = sh * [0, 0.02, 0.04][ch] + hi * [0.03, 0.02, -0.03][ch];
  return 0.1 * p.fade + (1 - 0.18 * p.fade) * (y + tint);
}

/** lin -> lin. */
export function toneLinear(curve: ToneCurve, x: number, ch: 0 | 1 | 2 = 1, p: ToneParams = NO_TONE_PARAMS): number {
  return dec(toneEncoded(curve, enc(x), ch, p));
}

/** Per-channel curves (film / instant / phone); the legacy three are one curve for all channels. */
const perChannel = (curve: ToneCurve) => curve === 'film' || curve === 'instant' || curve === 'phone';

export interface ToneLut {
  /** LUT_SIZE RGBA texels (float32; uploaded to RGBA16F). */
  data: Float32Array;
  /** T(0) per channel, graded, ENCODED (render-capture u_toneZero). */
  zero: [number, number, number];
  key: string;
}

export function lutX(i: number): number {
  return Math.pow(2, LOG2_MIN + ((LOG2_MAX - LOG2_MIN) * i) / (LUT_SIZE - 1));
}

export function buildToneLut(curve: ToneCurve, grade: readonly [number, number, number], p: ToneParams = NO_TONE_PARAMS): ToneLut {
  const data = new Float32Array(LUT_SIZE * 4);
  const pc = perChannel(curve);
  for (let i = 0; i < LUT_SIZE; i++) {
    const x = lutX(i);
    const t = toneLinear(curve, x, 1, p);
    data[i * 4] = grade[0] * (pc ? toneLinear(curve, x, 0, p) : t);
    data[i * 4 + 1] = grade[1] * t;
    data[i * 4 + 2] = grade[2] * (pc ? toneLinear(curve, x, 2, p) : t);
    data[i * 4 + 3] = t;
  }
  const t0 = [0, 1, 2].map((c) => toneLinear(curve, 0, (pc ? c : 1) as 0 | 1 | 2, p));
  const pk = pc ? `|${[p.s, p.black, p.push, p.fade, p.cross, p.lift].map((v) => v.toFixed(5)).join(',')}` : '';
  return { data, zero: [enc(grade[0] * t0[0]), enc(grade[1] * t0[1]), enc(grade[2] * t0[2])], key: `${curve}|${grade.map((g) => g.toFixed(5)).join(',')}${pk}` };
}

/** CPU mirror of render-capture's toneEncode() for one channel, returned LINEAR (tests). */
export function lutLookup(lut: ToneLut, x: number, ch: 0 | 1 | 2): number {
  const lo = Math.pow(2, LOG2_MIN);
  const at = (u: number) => {
    const p = Math.min(Math.max(u, 0), 1) * (LUT_SIZE - 1);
    const i = Math.min(LUT_SIZE - 2, Math.floor(p));
    const f = p - i;
    return lut.data[i * 4 + ch] * (1 - f) + lut.data[(i + 1) * 4 + ch] * f;
  };
  if (x < lo) return dec(lut.zero[ch] + (enc(lut.data[ch]) - lut.zero[ch]) * (enc(x) / enc(lo)));
  return at((Math.log2(x) - LOG2_MIN) / (LOG2_MAX - LOG2_MIN));
}
