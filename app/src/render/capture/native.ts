/**
 * [A8] The native raster capture's parameter vectors (CAPTURE design 1.1 "2000s digicam", 2.2). Pure: no GL.
 * OWNER: render agent.
 *
 * Digicam numbers (refs 19 compact-flash__*, 21 webcam-cctv__1999-webcam-selfie-640x480,
 * 21 jpeg-compression__progressive-quality-loss-wildcat; all GT):
 *   Poisson-Gaussian noise sigma^2 = a y + b per channel, a = 4e-3 (0.5 + noise) g, b = 4e-5 g^2 (linear; g = 0.4 with
 *   the flash: base ISO)
 *   chroma blotches at quarter resolution, B-G / R-G sd 3.6 (8.3 / 2.3, Coolpix ISO 2000)
 *   purple fringe (0.5, 0.1, 0.9) * 0.35 in a 1-2 native px band; unsharp r 1 px amount 0.8; saturation 1.15
 *   highlights clip per channel; the webcam (0.3 MP) clips at 243 / 255
 *   JPEG q = 95 - 70 jpeg, IJG tables, 4:2:0, 8 x 8 blocks on the native grid
 * [RV4] No white-balance error of its own: the digicam's cast is DEVICE_WB['camera-compact'], applied once through
 * finishWb (finishGains: the grade under 'Keep my mood').
 */
import type { CaptureSettings } from '../../model/types';
import { finishGains, type CaptureFrameInfo } from './uniforms';

type V3 = [number, number, number];
type V4 = [number, number, number, number];

export const DIGICAM = {
  noiseA: 4e-3,
  noiseB: 4e-5,
  /** Chroma blotch sd (x the luma sd): R-G and B-G (ratio 3.6). */
  chromaR: 0.3,
  chromaB: 0.3 * 3.6,
  fringe: 0.35,
  unsharp: 0.8,
  sat: 1.15,
  /** Lateral CA, native px at the frame corner per unit Lens character. */
  caPx: 1.2,
  webcamClip: 243 / 255,
  /**
   * R6: sensor gain with the flash on, relative to the no-flash indoor ISO (auto ISO drops toward base ISO: 0.4).
   * Shot noise variance (a) scales with the gain, read noise (b) with its square. Calibrated on ground truth at the
   * ref's own size (960 px; ref 19 compact-flash__coolpix2000-painted-board-tree-flash: grey board HP 1.7, green paint
   * 3.0-3.8, chroma 0.7-1.0): see the fixer hand-off for the measured values.
   */
  flashGain: 0.4,
} as const;

/** IJG baseline quantisation tables (ITU-T T.81 Annex K), index v * 8 + u. */
export const JPEG_LUMA: readonly number[] = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
];
export const JPEG_CHROMA: readonly number[] = [
  17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99,
  ...new Array<number>(32).fill(99),
];

/** JPEG quality (1..100) of the JPEG slider: q = 95 - 70 jpeg. */
export function jpegQuality(jpeg: number): number {
  return Math.min(100, Math.max(1, Math.round(95 - 70 * jpeg)));
}

/** IJG quality scaling of a base table. */
export function jpegTable(base: readonly number[], q: number): number[] {
  const s = q < 50 ? 5000 / q : 200 - 2 * q;
  return base.map((t) => Math.min(255, Math.max(1, Math.floor((t * s + 50) / 100))));
}

export interface DigicamUniforms {
  /** finishWb: white balance x mood grade (linear). */
  wb: V3;
  /** noise a, noise b, chroma R sd, chroma B sd. */
  sens: V4;
  /** CA px at r = 1, fringe amount, unsharp amount, saturation. */
  sens2: V4;
  /** clip (linear), vignette, 0, 0. */
  sens3: V4;
  quality: number;
  qY: number[];
  qC: number[];
}

export function digicamUniforms(c: CaptureSettings, fi: Pick<CaptureFrameInfo, 'sceneWhite' | 'mWhite' | 'classic' | 'finishWbS' | 'lightDir'>): DigicamUniforms {
  const cam = c.camera;
  const { wb, grade } = finishGains(c, fi);
  const clip = cam.megapixels === 0.3 ? Math.pow(DIGICAM.webcamClip, 2.2) : 1;
  const q = jpegQuality(cam.jpeg);
  const gain = cam.flash ? DIGICAM.flashGain : 1;
  return {
    wb: [wb[0] * grade[0], wb[1] * grade[1], wb[2] * grade[2]],
    sens: [DIGICAM.noiseA * (0.5 + cam.noise) * gain, DIGICAM.noiseB * gain * gain, DIGICAM.chromaR, DIGICAM.chromaB],
    sens2: [DIGICAM.caPx * cam.lens, DIGICAM.fringe * Math.min(1.5, cam.lens / 0.5), DIGICAM.unsharp, DIGICAM.sat],
    sens3: [clip, 0.75 * cam.vignette, 0, 0],
    quality: q,
    qY: jpegTable(JPEG_LUMA, q),
    qC: jpegTable(JPEG_CHROMA, q),
  };
}

export function digicamKey(u: DigicamUniforms): string {
  const r = (x: number) => (Math.round(x * 1e6) / 1e6).toString();
  return [...u.wb, ...u.sens, ...u.sens2, ...u.sens3, u.quality].map(r).join(',');
}
