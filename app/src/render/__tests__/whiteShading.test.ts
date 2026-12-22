/**
 * The shading of white paper survives the tone curve (docs/research/REALISM_GAPS.md G1): clean, camera and phone. The scanner and
 * the film stocks keep their own curves.
 */
import { describe, expect, it } from 'vitest';
import { NO_TONE_PARAMS, WHITE_EXPOSURE, WHITE_KNEE, shoulder, toneEncoded, toneLinear, whiteShoulder, type ToneCurve } from '../capture/toneLut';
import { captureUniforms, type CaptureFrameInfo } from '../capture/uniforms';
import { captureFor } from '../../model/capture';
import { DESK_FS } from '../shaders/desk';

const enc = (x: number) => Math.pow(x, 1 / 2.2);
/** White card at the card centre under the calibrated light, linear, before the curve. */
const WHITE = 0.85;
const shown = (curve: ToneCurve, x: number) => toneLinear(curve, x * WHITE_EXPOSURE);

describe('white paper keeps its shading', () => {
  it('a 10 % darker corner stays at least 8.5 % darker on clean, camera and phone (the old curve left under 6 %)', () => {
    for (const c of ['clean', 'camera', 'phone'] as const) expect(1 - shown(c, WHITE * 0.9) / shown(c, WHITE), c).toBeGreaterThan(0.085);
    const old = (x: number) => Math.pow(shoulder(enc(x)), 2.2);
    expect(1 - old(WHITE * 0.9) / old(WHITE)).toBeLessThan(0.06);
  });

  it('white card stays as bright as it was: Y 0.76 to 0.82', () => {
    for (const c of ['clean', 'camera', 'phone'] as const) {
      expect(shown(c, WHITE), c).toBeGreaterThan(0.76);
      expect(shown(c, WHITE), c).toBeLessThan(0.82);
    }
  });

  it('the shoulder has no kink, never reaches 1 and always rises', () => {
    const h = 1e-5;
    expect((whiteShoulder(WHITE_KNEE + h) - whiteShoulder(WHITE_KNEE - h)) / (2 * h)).toBeCloseTo(1, 3);
    let prev = -1;
    for (let e = 0; e <= 1.4; e += 0.01) {
      expect(whiteShoulder(e)).toBeGreaterThan(prev);
      expect(whiteShoulder(e)).toBeLessThan(1);
      prev = whiteShoulder(e);
    }
  });

  it('the exposure goes with the curve: not on the scanner, not on film', () => {
    const fi: CaptureFrameInfo = { scale: 1, pxPerMm: 12, frameW: 1000, maxH: 1, cardH: 0.3, lampFalloff: 0, finishWbS: [1, 1, 1], lightDir: [0, 0, 1], sceneWhite: [1, 1, 1], mWhite: [1, 1, 1], classic: false };
    for (const m of ['clean', 'camera', 'phone'] as const) for (const v of captureUniforms(captureFor(m), fi).wb) expect(v, m).toBeCloseTo(WHITE_EXPOSURE, 9);
    for (const m of ['scanner', 'film'] as const) for (const v of captureUniforms(captureFor(m), fi).wb) expect(v, m).toBeCloseTo(1, 9);
    expect(toneEncoded('scanner', 0.955)).toBeCloseTo(shoulder(1), 12);
    expect(toneEncoded('film', 0.95, 1, NO_TONE_PARAMS)).toBeCloseTo(shoulder(0.95), 12);
  });

  it('the desk shader has the same knee', () => {
    expect(DESK_FS).toContain(`vec2(${WHITE_KNEE}, ${(1 / (1 - WHITE_KNEE)).toFixed(1)})`);
  });
});
