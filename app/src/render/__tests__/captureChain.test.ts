/**
 * The capture chain's CPU side (render/capture/toneLut.ts, uniforms.ts): the tone LUT reproduces the retired FINISH_FS
 * tone stages within a fraction of an 8-bit level, and the legacy-derived captures get today's parameters.
 */
import { describe, expect, it } from 'vitest';
import { INSTANT_LO, LOG2_MAX, LOG2_MIN, NO_TONE_PARAMS, PUSH_BLACK, WHITE_EXPOSURE, buildToneLut, lutLookup, shoulder, toneEncoded, toneLinear, type ToneParams } from '../capture/toneLut';
import { BW_WEIGHTS, CAMERA_NOISE_SD, FILM_CHROMA, FILM_GRAIN_TOE, FILM_STOCKS, GRAIN_CAL, INSTANT_MOTTLE, PHONE_NOISE, captureUniforms, glowWeights, lightLeaks, type CaptureFrameInfo } from '../capture/uniforms';
import { GLOW_NEAR, GLOW_WIDE, HALATION_AMOUNT, HALATION_TINT, captureReachMm, glowAmounts, phoneNr } from '../capture/plan';
import { ATLAS_H, ATLAS_W, CELL_W, GLYPHS, glyphAtlas, glyphCodes } from '../capture/glyphs';
import { DEFAULT_CAPTURE, FILM_STOCK_PRESETS, LEGACY_PHOTO, LEGACY_SCAN_NOISE_BASE, captureFor, captureFromLegacy, grainScale } from '../../model/capture';
import { INSTANT_BORDER } from '../../model/captureLayout';
import type { FilmStock } from '../../model/types';

const enc = (x: number) => Math.pow(Math.max(x, 0), 1 / 2.2);

/** A classic project lit by a warm lamp (lightColor(0.15), luminance 1). */
const LAMP: [number, number, number] = (() => {
  const c = [1.015, 0.994, 0.955];
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return [c[0] / l, c[1] / l, c[2] / l];
})();
const FI: CaptureFrameInfo = {
  scale: 1, pxPerMm: 300 / 25.4, frameW: 1500, maxH: 4, cardH: 0.3, lampFalloff: 1, finishWbS: [1, 1, 1], lightDir: [-0.4, -0.5, 0.77],
  sceneWhite: LAMP, mWhite: LAMP, classic: true,
};

describe('tone LUT', () => {
  it('reproduces the FINISH_FS curves (encoded domain) within 0.15 of an 8-bit level from 0 to 8', () => {
    for (const curve of ['clean', 'camera', 'scanner'] as const) {
      const lut = buildToneLut(curve, [1, 1, 1]);
      let worst = 0;
      let at = 0;
      for (let k = 0; k <= 1200; k++) {
        const x = k === 0 ? 0 : Math.pow(2, -20 + (23 * k) / 1200);
        const got = enc(lutLookup(lut, x, 1));
        const want = Math.max(0, toneEncoded(curve, enc(x)));
        if (Math.abs(got - want) > worst) [worst, at] = [Math.abs(got - want), x];
      }
      expect(worst * 255, `${curve} at x = ${at}`).toBeLessThan(0.15);
    }
  });

  it('clean is the identity below the shoulder; camera lifts black and bends like the legacy photo', () => {
    for (const x of [0.001, 0.05, 0.2, 0.5, 0.7]) expect(toneLinear('clean', x)).toBeCloseTo(x, 10);
    expect(shoulder(0.86)).toBeCloseTo(0.86, 12);
    expect(shoulder(5)).toBeLessThan(1);
    // legacy photo: e -> mix(e, smoothstep-like cubic, 0.18) * 0.975 + 0.012, then the shoulder
    const e = 0.4;
    expect(toneEncoded('camera', e)).toBeCloseTo((e + (e * e * (3 - 2 * e) - e) * 0.18) * 0.975 + 0.012, 12);
    expect(toneEncoded('camera', 0)).toBeCloseTo(0.012, 12);
    expect(toneEncoded('scanner', 0.955)).toBeCloseTo(shoulder(1), 12);
  });

  it('the mood grade is a linear gain on the output (= the legacy multiply on display values)', () => {
    const g: [number, number, number] = [1.05 ** 2.2, 1, 0.95 ** 2.2];
    const lut = buildToneLut('camera', g);
    const ref = buildToneLut('camera', [1, 1, 1]);
    for (const x of [0.01, 0.2, 0.9]) {
      expect(enc(lutLookup(lut, x, 0))).toBeCloseTo(1.05 * enc(lutLookup(ref, x, 0)), 6);
      expect(enc(lutLookup(lut, x, 2))).toBeCloseTo(0.95 * enc(lutLookup(ref, x, 2)), 6);
    }
    expect(LOG2_MAX - LOG2_MIN).toBe(17);
  });
});

describe('phone noise', () => {
  it('has less colour than brightness and small grains: no coloured clouds (REALISM_GAPS.md G6)', () => {
    expect(Math.max(...PHONE_NOISE.chroma)).toBeLessThanOrEqual(0.6);
    expect(PHONE_NOISE.texelsPer1920).toBeGreaterThanOrEqual(0.7);
    // a dim room: weak, and in blotches (what the phone's noise reduction leaves), not grain
    expect(PHONE_NOISE.perLowLight).toBeCloseTo(2.2 / 255, 9);
    expect(PHONE_NOISE.texelsDim).toBeCloseTo(0.2, 9);
  });
});

describe('captureUniforms: legacy looks on the new chain', () => {
  it('Modern camera from a legacy photo: today\'s lens, lamp, vignette and noise level', () => {
    const c = captureFromLegacy({ mode: 'photo', vignette: 0.35, grain: 0.2 });
    const u = captureUniforms(c, { ...FI, legacy: { mode: 'photo', vignette: 0.35, grain: 0.2 } });
    expect(u.curve).toBe('camera');
    expect(u.ca).toBeCloseTo(0.3, 12); // 0.3 r^2 px at scale 1
    expect(u.coc[2]).toBe(0); // no DOF
    expect(u.coc2[2]).toBeCloseTo(1.6, 12); // corner softness 1.6 px
    expect(u.vig).toEqual([0.75 * 0.35, 0.3, 1.55, 1.4]);
    expect(u.lamp[2]).toBeCloseTo(0.16 * (0.4 + 0.35), 12);
    // [A4] classic: wbGains(fallbackEnvInfo) = today's lamp^-0.6 / lum within 0.15 %
    const old = LAMP.map((v) => Math.pow(v, -0.6));
    const ol = 0.2126 * old[0] + 0.7152 * old[1] + 0.0722 * old[2];
    u.wb.forEach((v, i) => expect(Math.abs(v / WHITE_EXPOSURE / (old[i] / ol) - 1)).toBeLessThan(0.0015));
    // luma sd at mid-grey: legacy 0.0338 * grain (triangular luma 0.8 + uniform chroma 0.35, tent 1.344 at L 0.5)
    const legacy = Math.hypot(0.8 / Math.sqrt(6), (0.35 / Math.sqrt(12)) * Math.hypot(0.2126, 0.7152, 0.0722)) * 0.075 * 1.344 * 0.2;
    const shape = u.nShape[0] + u.nShape[1] * Math.max(0, 1 - u.nShape[2] * Math.abs(0.5 - u.nShape[3]));
    const luma = Math.hypot(u.noise[1] / Math.sqrt(6), (u.noise[2] / Math.sqrt(12)) * Math.hypot(0.2126, 0.7152, 0.0722)) * shape;
    expect(shape).toBeCloseTo(1, 12);
    expect(luma / legacy).toBeGreaterThan(0.95);
    expect(luma / legacy).toBeLessThan(1.05);
    expect(u.noise[1] / Math.sqrt(6)).toBeCloseTo(0.2 * LEGACY_PHOTO.noisePerGrain * CAMERA_NOISE_SD, 12);
    expect(u.glowAmt).toBeCloseTo((GLOW_NEAR.amount + GLOW_WIDE.amount) * LEGACY_PHOTO.glow, 12);
    expect(u.dither).toBe(0);
  });

  it('Colour scan from a legacy scan: depth blur, falloff, levels, saturation, noise and streak of today', () => {
    const u = captureUniforms(captureFromLegacy({ mode: 'scan', vignette: 0.1, grain: 0.3 }), { ...FI, scale: 0.25, legacy: { mode: 'scan', vignette: 0.1, grain: 0.3 } });
    expect(u.curve).toBe('scanner');
    expect(u.coc[0]).toBeCloseTo(0.07, 3);
    expect(u.coc[1]).toBeCloseTo(0.55, 3);
    expect(u.depthDark).toBe(0.28);
    expect([u.vig[0], u.vig[1], u.vig[2], u.vigG]).toEqual([0.025, 0.6, 1.5, 2.2]);
    expect(u.satEnc).toBe(0.96);
    const gs = (LEGACY_SCAN_NOISE_BASE + 0.03 * 0.3) * 0.5;
    expect(u.noise[0]).toBeCloseTo(gs, 12);
    expect(u.noise[2]).toBeCloseTo(0.6 * gs, 12);
    expect(u.noise[3]).toBe(0.006);
    expect(u.nOff).toEqual([1.7, 2.9, 4.3]);
    expect([u.sharp, u.glowAmt, u.ca]).toEqual([0, 0, 0]);
    // CP-03: an old scan keeps FINISH_FS's encoded disc blur (gather 2, no lin pass); a new scan gathers linearly
    expect(u.gather).toBe(2);
    expect(u.needsLin).toBe(false);
    expect(captureUniforms(captureFor('scanner'), FI).gather).toBe(1);
  });

  it('Clean: vignette as a linear factor of today\'s encoded one, uniform luma noise, dither only without noise', () => {
    const u = captureUniforms(captureFromLegacy({ mode: 'clean', vignette: 0.2, grain: 0.1 }), { ...FI, legacy: { mode: 'clean', vignette: 0.2, grain: 0.1 } });
    expect([u.vig[0], u.vig[1], u.vig[2], u.vig[3], u.vigG]).toEqual([0.45 * 0.2, 0.5, 1.5, 1, 2.2]);
    expect(u.noise).toEqual([0.025 * 0.1, 0, 0, 0]);
    expect(u.needsLin).toBe(false);
    // a NEW clean card dithers 0.5 LSB without noise; an old (capture-less) one keeps FINISH_FS's no dither (CP-07)
    const quiet = captureUniforms(captureFromLegacy({ mode: 'clean', vignette: 0, grain: 0 }), FI);
    expect(quiet.dither).toBeCloseTo(0.5 / 255, 12);
    expect(captureUniforms(captureFromLegacy({ mode: 'clean', vignette: 0, grain: 0 }), { ...FI, legacy: { mode: 'clean', vignette: 0, grain: 0 } }).dither).toBe(0);
    expect(u.dither).toBe(0);
  });

  it('old files keep their scan vignette and a photo grain above 1 / noisePerGrain (CP-04)', () => {
    const scan = (v: number) => captureUniforms(captureFromLegacy({ mode: 'scan', vignette: v, grain: 0.1 }), { ...FI, legacy: { mode: 'scan', vignette: v, grain: 0.1 } });
    expect(scan(0.8).vig[0]).toBeCloseTo(0.25 * 0.8, 12);
    expect(scan(0.05).vig[0]).toBeCloseTo(0.25 * 0.05, 12);
    const photo = (g: number) => captureUniforms(captureFromLegacy({ mode: 'photo', vignette: 0.3, grain: g }), { ...FI, legacy: { mode: 'photo', vignette: 0.3, grain: g } });
    expect(photo(1).noise[1] / Math.sqrt(6)).toBeCloseTo(LEGACY_PHOTO.noisePerGrain * CAMERA_NOISE_SD, 12);
    expect(photo(1).noise[1]).toBeGreaterThan(photo(0.88).noise[1]);
    // a capture block (new card) is never read as legacy
    expect(captureUniforms(captureFor('scanner'), FI).vig[0]).toBeCloseTo(0.25 * 0.1, 12);
  });

  it('a new colour scan clips paper white (R3); old scans and the photocopy keep the legacy levels', () => {
    expect(captureUniforms(captureFor('scanner'), FI).curve).toBe('scanClip');
    expect(captureUniforms(captureFor('scanner', { scanner: { kind: 'photocopy' } }), FI).curve).toBe('scanner');
    // pre-tone: a #ffffff card about 0.998, a cream card (#fbf8ec) 0.984 / 0.972 / 0.927 (R / G / B): its two bright
    // channels and the white card clip to 255, the cream's blue stays below (ref 19: 255 / 253 / 227)
    expect(toneEncoded('scanClip', 0.972)).toBe(1);
    expect(toneEncoded('scanClip', 0.998)).toBe(1);
    expect(toneEncoded('scanClip', 0.927) * 255).toBeGreaterThan(248);
    expect(toneEncoded('scanClip', 0.927)).toBeLessThan(0.995);
    expect(toneEncoded('scanner', 0.998)).toBeLessThan(0.94); // the legacy shoulder never clips
    // black point and mid-tones as before (within 1 %)
    expect(toneEncoded('scanClip', 0.015)).toBe(0);
    expect(Math.abs(toneEncoded('scanClip', 0.5) - toneEncoded('scanner', 0.5))).toBeLessThan(0.01);
    const lut = buildToneLut('scanClip', [1, 1, 1]);
    for (const x of [0.05, 0.3, 0.8]) expect(Math.abs(enc(lutLookup(lut, x, 1)) - toneEncoded('scanClip', enc(x))) * 255).toBeLessThan(0.15);
  });

  it('glow weights: near and wide parts spread over the pyramid, summing to their amounts', () => {
    const w = glowWeights(0.35, 1500);
    expect(w).toHaveLength(5);
    expect(w.every((x) => x >= 0)).toBe(true);
    expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(0.35 * (GLOW_NEAR.amount + GLOW_WIDE.amount), 12);
    // the wide glare (sigma 22 px) sits in the coarse levels, the near one (3.75 px) in the fine ones
    expect(w[4]).toBeGreaterThan(w[0] * 0.5);
    expect(glowWeights(0, 1500)).toEqual([0, 0, 0, 0, 0]);
  });
});

// ---------------------------------------------------------------------------------------------- [A5] [A6]

const filmTone = (stock: FilmStock, over: Partial<ToneParams> = {}): ToneParams => ({ ...NO_TONE_PARAMS, s: FILM_STOCKS[stock].s, black: FILM_STOCKS[stock].black, ...over });
const luma = (v: readonly number[]) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
/** A portrait 5 x 7 card at 300 dpi, no table: frame = image = the card. */
const CARD: [number, number, number, number] = [0, 0, 1500, 2100];
const FIF: CaptureFrameInfo = { ...FI, classic: false, frameRect: CARD, imageRect: CARD, seed: 1234 };
const film = (stock: FilmStock, over: Partial<typeof DEFAULT_CAPTURE.film> = {}) =>
  captureFor('film', { film: { ...FILM_STOCK_PRESETS[stock], stock, ...over } });

describe('[A5] film tone curves', () => {
  it('are monotonic per channel; the plain stocks are grey-balanced', () => {
    const cases: [ReturnType<typeof filmTone>, 'film' | 'instant'][] = [
      ...(['colour', 'tungsten', 'bw', 'highspeed', 'disposable'] as FilmStock[]).map((s) => [filmTone(s), 'film'] as [ToneParams, 'film']),
      [filmTone('highspeed', { push: 2 }), 'film'], [filmTone('colour', { fade: 1 }), 'film'], [filmTone('colour', { cross: 1 }), 'film'],
      [filmTone('instant'), 'instant'],
    ];
    for (const [p, curve] of cases) {
      for (const ch of [0, 1, 2] as const) {
        let prev = -1;
        for (let k = 0; k <= 400; k++) {
          const e = (1.4 * k) / 400;
          const y = toneEncoded(curve, e, ch, p);
          expect(y, `${curve} ${JSON.stringify(p)} ch ${ch} at ${e}`).toBeGreaterThanOrEqual(prev - 1e-12);
          prev = y;
        }
      }
    }
    for (const s of ['colour', 'tungsten', 'bw', 'highspeed', 'disposable'] as FilmStock[])
      for (const e of [0, 0.2, 0.5, 0.9]) {
        const p = filmTone(s);
        expect(toneEncoded('film', e, 0, p)).toBeCloseTo(toneEncoded('film', e, 1, p), 12);
        expect(toneEncoded('film', e, 2, p)).toBeCloseTo(toneEncoded('film', e, 1, p), 12);
      }
  });

  it('push 2 lifts the blacks to the green-cyan #091210; fade lifts them milky', () => {
    const p = filmTone('highspeed', { push: 2, black: 0 });
    const black = [0, 1, 2].map((c) => toneEncoded('film', 0, c as 0 | 1 | 2, p));
    black.forEach((v, i) => expect(v).toBeCloseTo(PUSH_BLACK[i], 3));
    expect(black[1]).toBeGreaterThan(black[2]);
    expect(black[2]).toBeGreaterThan(black[0]);
    expect(toneEncoded('film', 0, 1, filmTone('colour', { fade: 1 }))).toBeGreaterThan(0.1);
    expect(toneEncoded('film', 1, 1, filmTone('colour', { fade: 1 }))).toBeLessThan(0.93);
  });

  it('instant: blacks lifted >= 0.07, white luma <= 0.93, cyan-green shadows, warm highlights (F6)', () => {
    const p = filmTone('instant');
    const at = (e: number) => [0, 1, 2].map((c) => toneEncoded('instant', e, c as 0 | 1 | 2, p));
    const b = at(0);
    const w = at(4);
    expect(Math.min(...b)).toBeGreaterThanOrEqual(INSTANT_LO - 1e-12);
    expect(luma(w)).toBeLessThanOrEqual(0.93);
    expect(b[2]).toBeGreaterThan(b[0]); // shadows blue-green
    expect(b[1]).toBeGreaterThan(b[0]);
    expect(w[0]).toBeGreaterThan(w[2]); // highlights warm
    // the LUT carries the per-channel curves and its key the parameters
    const lut = buildToneLut('instant', [1, 1, 1], p);
    expect(Math.pow(lutLookup(lut, 1, 2), 1 / 2.2)).toBeLessThan(Math.pow(lutLookup(lut, 1, 0), 1 / 2.2));
    expect(buildToneLut('film', [1, 1, 1], filmTone('colour')).key).not.toBe(buildToneLut('film', [1, 1, 1], filmTone('colour', { push: 1 })).key);
  });
});

describe('[A5] film uniforms', () => {
  it('Lots of grain: k = 55 x grainScale(0.7) x 1.3 (push 1) = 111 at 1920, colour grain B-G > R-G', () => {
    const u = captureUniforms(film('highspeed'), FIF);
    expect(u.curve).toBe('film');
    expect(FILM_STOCK_PRESETS.highspeed.grain).toBe(0.7); // calmer than before (0.8), still a lot of grain
    const k = 55 * grainScale(0.7) * 1.3;
    expect(k).toBeGreaterThan(100);
    expect(k).toBeLessThan(140);
    expect(u.fg[0]).toBeCloseTo((k * 0.25 * GRAIN_CAL) / 255, 12);
    expect(u.fgC[2]).toBe(1); // k L (1 - L)
    expect([u.fgC[0], u.fgC[1]]).toEqual([...FILM_CHROMA]);
    expect(u.fgC[1]).toBeGreaterThan(u.fgC[0]);
    expect(u.dither).toBe(0);
    // grain in frame coordinates: texels per target px scale with 1 / frame width, the lod follows (Selwyn)
    const half = captureUniforms(film('highspeed'), { ...FIF, scale: 0.5 });
    expect(half.fg[1]).toBeCloseTo(2 * u.fg[1], 9);
    expect(half.fg[2]).toBeCloseTo(u.fg[2] + 1, 9);
    // grain size: Fine (120) has more texels per px (finer), Coarse (110) fewer
    expect(captureUniforms(film('highspeed', { format: '120' }), FIF).fg[1]).toBeCloseTo(u.fg[1] / 0.64, 9);
    expect(captureUniforms(film('highspeed', { format: '110' }), FIF).fg[1]).toBeCloseTo(u.fg[1] / 2.1, 9);
  });

  it('B&W: one mono matrix, no colour grain; B&W at grain 1 reaches k >= 130 (F1b)', () => {
    const u = captureUniforms(film('bw', { grain: 1 }), FIF);
    expect(u.fgC[0]).toBe(0);
    expect(u.fgC[1]).toBe(0);
    for (let col = 0; col < 3; col++) for (let row = 0; row < 3; row++) expect(u.mat[col * 3 + row]).toBe(BW_WEIGHTS[col]);
    expect(45 * grainScale(1)).toBeGreaterThanOrEqual(130);
  });

  it('halation: red-orange, 0.04 x halation of all light, no threshold', () => {
    const c = film('tungsten');
    const u = captureUniforms(c, FIF);
    expect(u.glowTint).toEqual([...HALATION_TINT]);
    expect(u.glowAmt).toBeCloseTo(HALATION_AMOUNT * c.film.halation, 12);
    const g = glowAmounts(c);
    expect(g.near + g.wide).toBeCloseTo(HALATION_AMOUNT * c.film.halation, 12);
    expect(captureUniforms(film('colour', { halation: 0 }), FIF).glowAmt).toBe(0);
  });

  it("Flash snapshot: date stamp \"'98 12 24\", portrait: rotated, top-right, reading upward (R8)", () => {
    const u = captureUniforms(film('disposable'), FIF);
    expect(u.stampB[0]).toBe(9);
    expect(u.stampC.slice(0, 9).map((i) => GLYPHS[i]).join('')).toBe("'98 12 24");
    expect(u.stamp[3]).toBe(1);
    const s = 1500;
    expect(u.stamp[0]).toBeCloseTo(1500 - 0.04 * s, 9);
    expect(u.stamp[1]).toBeCloseTo(0.04 * s, 9); // the top end of the upward text
    expect(u.stamp[2]).toBeCloseTo(0.022 * s, 9);
    expect(u.stampB[2]).toBeGreaterThan(0);
    // landscape: not rotated; other stocks: off by default
    const land = captureUniforms(film('disposable'), { ...FIF, frameRect: [0, 0, 2100, 1500], imageRect: [0, 0, 2100, 1500] });
    expect(land.stamp[3]).toBe(0);
    expect(land.stamp[1]).toBeCloseTo(1500 - 0.04 * 1500, 9);
    expect(captureUniforms(film('colour'), FIF).stampB[2]).toBe(0);
    expect(u.leakB[2]).toBeGreaterThan(0); // the preset's light leak 0.1
  });

  it('film grain fades in the shadows (R5 toe); the instant print mottles instead (R7)', () => {
    expect(captureUniforms(film('highspeed'), FIF).fgC[3]).toBe(FILM_GRAIN_TOE);
    expect(captureUniforms(film('bw'), FIF).fgC[3]).toBe(FILM_GRAIN_TOE);
    const inst = captureUniforms(film('instant'), FIF);
    expect(inst.fgC[3]).toBe(0);
    expect(inst.mottle[0]).toBe(INSTANT_MOTTLE.amount);
    expect(inst.mottle[1]).toBeCloseTo(INSTANT_MOTTLE.cellW * (inst.imgRect[2] - inst.imgRect[0]), 9);
    expect(captureUniforms(film('colour'), FIF).mottle[0]).toBe(0);
  });

  it('instant: the print border outside the picture, lifted blacks, frame #F6F5F3', () => {
    const frame: [number, number, number, number] = [-50, -60, 1550, 2300];
    const u = captureUniforms(film('instant'), { ...FIF, frameRect: frame, imageRect: [-10, -20, 1510, 2120] });
    expect(u.curve).toBe('instant');
    expect(u.border).toEqual([...INSTANT_BORDER, 1]);
    expect(u.imgRect).toEqual([40, 40, 1560, 2180]);
  });

  it('light leaks: seeded, deterministic, entering from an edge', () => {
    const a = lightLeaks(0.5, 77, [0.714, 1]);
    expect(lightLeaks(0.5, 77, [0.714, 1])).toEqual(a);
    expect(lightLeaks(0.5, 78, [0.714, 1])).not.toEqual(a);
    for (let k = 0; k < 3; k++) {
      if (a.b[k * 4 + 2] <= 0) continue;
      const [x, y] = [a.a[k * 4], a.a[k * 4 + 1]];
      expect(Math.abs(Math.abs(x) - 0.714) < 1e-9 || Math.abs(Math.abs(y) - 1) < 1e-9).toBe(true);
    }
    expect(lightLeaks(0, 77, [1, 1]).b.every((v) => v === 0)).toBe(true);
  });

  it('glyph atlas: 7-segment digits and the apostrophe have LED cores and glows; the blank cell is empty', () => {
    const at = glyphAtlas();
    expect(at.length).toBe(ATLAS_W * ATLAS_H * 4);
    const cell = (i: number, ch: 0 | 1) => {
      let s = 0;
      for (let y = 0; y < ATLAS_H; y++) for (let x = 0; x < CELL_W; x++) s += at[(y * ATLAS_W + i * CELL_W + x) * 4 + ch];
      return s / 255;
    };
    for (let i = 0; i < 11; i++) {
      expect(cell(i, 0), GLYPHS[i]).toBeGreaterThan(5);
      expect(cell(i, 1), GLYPHS[i]).toBeGreaterThan(cell(i, 0) * 0.5);
    }
    expect(cell(GLYPHS.length - 1, 0)).toBe(0);
    expect(cell(8, 0)).toBeGreaterThan(cell(1, 0) * 2); // '8' lights all 7 segments, '1' two
    expect(glyphCodes("'98")).toEqual([10, 9, 8]);
  });
});

describe('[A6] phone uniforms', () => {
  it('noise reduction (bilateral, height-blocked), halos 0.35 % of the width, blotchy low-light noise', () => {
    const c = captureFor('phone', { phone: { processing: 0.55, lowLight: 0.2 } });
    const u = captureUniforms(c, FIF);
    expect(u.curve).toBe('phone');
    expect(u.edge[0]).toBe(1);
    expect(u.linH).toBe(true);
    expect(u.edgeR).toBeCloseTo(0.06 * phoneNr(0.55, 0.2), 12);
    expect(u.sharp).toBeCloseTo(0.6 * 0.55, 12);
    expect(u.sharpEnc).toBe(true); // ISP sharpening (encoded luma); the scanner's stays linear
    expect(captureUniforms(captureFor('scanner'), FIF).sharpEnc).toBe(false);
    expect(Math.pow(2, u.sharpLod + 1)).toBeCloseTo(0.0035 * 1500, 6); // lin texel at that lod = the halo radius
    expect(u.needsLin).toBe(true);
    expect(u.fgC[1]).toBeGreaterThan(u.fgC[0]); // blue-dominant chroma
    const dim = captureUniforms(captureFor('phone', { phone: { processing: 0.55, lowLight: 1 } }), FIF);
    expect(dim.fg[0]).toBeGreaterThan(3 * u.fg[0]);
    expect(dim.edge[2]).toBeGreaterThan(u.edge[2]);
    expect(captureReachMm(c, 1500, 300 / 25.4)).toBeGreaterThan(0.5);
  });
});
