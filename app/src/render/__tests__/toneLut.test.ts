/**
 * [A10] Tone LUT shape: every curve is monotonic per channel (except cross-process, whose blue channel is meant to
 * bend), and the instant print's range is lifted / rolled off (ref 21 instant-film, checklist F6).
 */
import { describe, expect, it } from 'vitest';
import { INSTANT_LO, LOG2_MIN, LUT_SIZE, NO_TONE_PARAMS, buildToneLut, lutLookup, toneEncoded, type ToneCurve, type ToneParams } from '../capture/toneLut';

const CURVES: ToneCurve[] = ['clean', 'camera', 'scanner', 'film', 'instant', 'phone'];
const GRADE: [number, number, number] = [1, 1, 1];

/** Tone parameter sets (cross 0): defaults, strong S, crushed blacks, pushed, faded, lifted shadows. */
const PARAMS: ToneParams[] = [
  NO_TONE_PARAMS,
  { ...NO_TONE_PARAMS, s: 0.6 },
  { ...NO_TONE_PARAMS, s: 0.3, black: 0.05 },
  { ...NO_TONE_PARAMS, s: 0.3, push: 1 },
  { ...NO_TONE_PARAMS, s: 0.3, push: 2 },
  { ...NO_TONE_PARAMS, s: 0.2, fade: 0.5 },
  { ...NO_TONE_PARAMS, s: 0.2, fade: 1 },
  { ...NO_TONE_PARAMS, s: 0.25, black: 0.02, lift: 0.4 },
];

describe('tone LUT [A10]', () => {
  it('is monotonic per channel for every curve and parameter set (cross-process excluded)', () => {
    for (const curve of CURVES) {
      for (const p of PARAMS) {
        const lut = buildToneLut(curve, GRADE, p);
        for (let ch = 0; ch < 3; ch++) {
          let prev = -Infinity;
          for (let i = 0; i < LUT_SIZE; i++) {
            const v = lut.data[i * 4 + ch];
            expect(v, `${curve} ${JSON.stringify(p)} ch${ch} i${i}`).toBeGreaterThanOrEqual(prev - 1e-7);
            prev = v;
          }
          // the sub-LUT segment (linear blend from T(0)) joins the table without a step back
          const lo = Math.pow(2, LOG2_MIN);
          const xs = [0, lo / 64, lo / 8, lo / 2, lo * 0.999, lo, lo * 1.01];
          const ys = xs.map((x) => lutLookup(lut, x, ch as 0 | 1 | 2));
          for (let k = 1; k < ys.length; k++) expect(ys[k], `${curve} ch${ch} sub-lut ${k}`).toBeGreaterThanOrEqual(ys[k - 1] - 1e-6);
        }
      }
    }
  });

  it('cross-process keeps red and green monotonic (only blue is shaped)', () => {
    const lut = buildToneLut('film', GRADE, { ...NO_TONE_PARAMS, s: 0.3, cross: 1 });
    for (const ch of [0, 1]) {
      for (let i = 1; i < LUT_SIZE; i++) expect(lut.data[i * 4 + ch]).toBeGreaterThanOrEqual(lut.data[(i - 1) * 4 + ch] - 1e-7);
    }
  });

  it('instant: out(0) ~ 0.07, white <= 0.93 (encoded; luma of the tinted white)', () => {
    const lo = [0, 1, 2].map((c) => toneEncoded('instant', 0, c as 0 | 1 | 2));
    expect(Math.min(...lo)).toBeCloseTo(INSTANT_LO, 3);
    expect(INSTANT_LO).toBeCloseTo(0.07, 6);
    for (const e of [1, 1.5, Math.pow(8, 1 / 2.2)]) {
      const hi = [0, 1, 2].map((c) => toneEncoded('instant', e, c as 0 | 1 | 2));
      const luma = 0.2126 * hi[0] + 0.7152 * hi[1] + 0.0722 * hi[2];
      expect(luma, `e=${e}`).toBeLessThanOrEqual(0.93);
      expect(toneEncoded('instant', e, 1)).toBeLessThanOrEqual(0.93);
    }
  });
});
