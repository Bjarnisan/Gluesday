/**
 * [A7] [A8] Idle capture programs, marks and the native digicam's CPU side:
 *  - the first-frame programs are in the warm list (RENDER_PROGRAMS), the idle programs are not;
 *  - marks are seeded, tile-independent, within the design's ranges;
 *  - the JPEG tables follow the IJG scaling; the band layout covers the native grid once.
 */
import { describe, expect, it } from 'vitest';
import { RENDER_PROGRAMS } from '../Renderer';
import { CAPTURE_IDLE_PROGRAMS_SRC, CAPTURE_PROGRAMS_SRC, idleProgramsFor } from '../capture/CaptureStage';
import { MARK_DUST, MARK_FLOATS, MARK_SPECK, MARK_STREAK, SCAN_DUST_TONE, SPECK_MM, captureMarks, marksKey } from '../capture/marks';
import { DIGICAM, JPEG_LUMA, digicamUniforms, jpegQuality, jpegTable } from '../capture/native';
import { NATIVE_BAND_PX, NATIVE_ONE_BAND_PX, nativeBands } from '../capture/NativeStage';
import { captureFor } from '../../model/capture';

describe('capture programs: warm list vs idle list', () => {
  const warm = new Set(RENDER_PROGRAMS.map((p) => p[0]));
  it('every first-frame capture program is warmed with the first frame', () => {
    for (const [n] of CAPTURE_PROGRAMS_SRC) expect(warm.has(n), n).toBe(true);
  });
  it('no idle program is in the warm list', () => {
    for (const [n] of CAPTURE_IDLE_PROGRAMS_SRC) expect(warm.has(n), n).toBe(false);
    expect(CAPTURE_IDLE_PROGRAMS_SRC.map((p) => p[0]).sort()).toEqual(['render-capture-marks', 'render-capture-native', 'render-present-look', 'render-present-view-look', 'render-raster', 'render-video']);
  });
  it('idle programs follow the warm-list rules (one output, constant loop bounds)', () => {
    for (const [name, , fs] of CAPTURE_IDLE_PROGRAMS_SRC) {
      const outs = fs.match(/^\s*(layout\s*\([^)]*\)\s*)?out\s+\w+\s+\w+\s*;/gm) ?? [];
      expect(outs.length, name).toBe(1);
      const loops = fs.match(/for\s*\(\s*int\s+\w+\s*=\s*[^;]+;\s*\w+\s*<=?\s*[^;]+;/g) ?? [];
      for (const l of loops) {
        const bound = /<=?\s*([^;]+);/.exec(l)![1].trim();
        expect(/^(-?\d+|[A-Z_][A-Z0-9_]*)$/.test(bound), `${name}: ${l}`).toBe(true);
      }
    }
  });
  it('features name the idle programs they need', () => {
    expect(idleProgramsFor('camera.compact')).toEqual(['render-raster', 'render-video', 'render-capture-native']);
    expect(idleProgramsFor('scanner.photocopy')).toEqual(['render-capture-marks']);
    expect(idleProgramsFor('camera')).toEqual([]);
    expect(idleProgramsFor('film')).toEqual([]);
  });
});

describe('digicam sensor noise [A8]', () => {
  it('drops toward base ISO with the flash on (R6): shot noise x gain, read noise x gain^2', () => {
    const fi = { sceneWhite: [1, 1, 1] as [number, number, number], mWhite: [1, 1, 1] as [number, number, number], classic: true, finishWbS: [1, 1, 1] as [number, number, number], lightDir: [0, 0, 1] as [number, number, number] };
    const on = digicamUniforms(captureFor('camera', { camera: { body: 'compact', flash: true } }), fi);
    const off = digicamUniforms(captureFor('camera', { camera: { body: 'compact', flash: false } }), fi);
    expect(on.sens[0] / off.sens[0]).toBeCloseTo(DIGICAM.flashGain, 9);
    expect(on.sens[1] / off.sens[1]).toBeCloseTo(DIGICAM.flashGain * DIGICAM.flashGain, 9);
    expect(off.sens[1]).toBe(DIGICAM.noiseB);
  });
});

describe('marks [A7]', () => {
  const frame = [0, 0, 1500, 2100];
  const ppm = 300 / 25.4;
  const copy = (grit: number, generations: 1 | 2 | 3 | 4, dust = 0) =>
    captureFor('scanner', { scanner: { kind: 'photocopy', grit, generations, dust } });

  it('none outside the scanner, none for a clean scan', () => {
    expect(captureMarks(captureFor('camera'), frame, ppm, 1).length).toBe(0);
    expect(captureMarks(captureFor('scanner', { scanner: { dust: 0 } }), frame, ppm, 1).length).toBe(0);
  });

  it('dust on a colour scan is pale (lit by the lamp: shows on dark paper, UI-M3); a copier prints it dark', () => {
    const tones = (c: ReturnType<typeof copy>) => {
      const m = captureMarks(c, frame, ppm, 5);
      const t: number[] = [];
      for (let i = 0; i < m.length; i += MARK_FLOATS) if (m[i + 4] === MARK_DUST) t.push(m[i + 7]);
      return t;
    };
    const scan = tones(captureFor('scanner', { scanner: { kind: 'colour', dust: 1 } }));
    expect(scan.length).toBeGreaterThan(0);
    expect(scan.every((v) => Math.abs(v - SCAN_DUST_TONE) < 1e-6)).toBe(true);
    const cp = tones(copy(0, 1, 1));
    expect(cp.length).toBeGreaterThan(0);
    expect(cp.every((v) => v < 0.3)).toBe(true);
  });

  it('is seeded: same seed same marks, another seed other marks', () => {
    const a = captureMarks(copy(0.5, 1), frame, ppm, 7);
    expect(captureMarks(copy(0.5, 1), frame, ppm, 7)).toEqual(a);
    expect(captureMarks(copy(0.5, 1), frame, ppm, 8)).not.toEqual(a);
    expect(marksKey(copy(0.5, 1), frame, ppm, 7)).not.toBe(marksKey(copy(0.5, 2), frame, ppm, 7));
  });

  it('specks: 0.5 .. 3 per cm2, 0.05 .. 0.3 mm, +40 % per generation; 1 .. 3 drum streaks along y', () => {
    const area = (1500 / ppm / 10) * (2100 / ppm / 10);
    const count = (m: Float32Array, kind: number) => {
      let n = 0;
      for (let i = 0; i < m.length; i += MARK_FLOATS) if (m[i + 4] === kind) n++;
      return n;
    };
    const lo = captureMarks(copy(0, 1), frame, ppm, 3);
    expect(count(lo, MARK_SPECK)).toBe(0); // grit 0: no specks, no streaks
    const g1 = captureMarks(copy(1, 1), frame, ppm, 3);
    expect(count(g1, MARK_SPECK) / area).toBeCloseTo(3, 1);
    const g4 = captureMarks(copy(1, 4), frame, ppm, 3);
    expect(count(g4, MARK_SPECK) / count(g1, MARK_SPECK)).toBeCloseTo(1.4 ** 3, 1);
    for (let i = 0; i < g1.length; i += MARK_FLOATS) {
      if (g1[i + 4] === MARK_SPECK) {
        const mm = g1[i + 2] / ppm;
        expect(mm).toBeGreaterThanOrEqual(SPECK_MM.min - 1e-6);
        expect(mm).toBeLessThanOrEqual(SPECK_MM.max + 1e-6);
      }
    }
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const m = captureMarks(copy(0.8, 2), frame, ppm, seed);
      const ns = count(m, MARK_STREAK);
      expect(ns).toBeGreaterThanOrEqual(1);
      expect(ns).toBeLessThanOrEqual(3);
      for (let i = 0; i < m.length; i += MARK_FLOATS) if (m[i + 4] === MARK_STREAK) expect(m[i + 3]).toBeCloseTo(Math.PI / 2, 6);
    }
  });

  it('marks are canvas positions: the same for every zoom / tile (only pxPerMm of the CANVAS enters)', () => {
    const a = captureMarks(copy(0.6, 2, 0.5), frame, ppm, 11);
    expect(a.length % MARK_FLOATS).toBe(0);
    for (let i = 0; i < a.length; i += MARK_FLOATS) {
      if (a[i + 4] === MARK_STREAK) continue;
      expect(a[i]).toBeGreaterThanOrEqual(0);
      expect(a[i]).toBeLessThanOrEqual(1500);
      expect(a[i + 1]).toBeGreaterThanOrEqual(0);
      expect(a[i + 1]).toBeLessThanOrEqual(2100);
    }
  });
});

describe('native digicam CPU side [A8]', () => {
  it('JPEG quality and IJG table scaling', () => {
    expect([jpegQuality(0), jpegQuality(0.5), jpegQuality(1)]).toEqual([95, 60, 25]);
    expect(jpegTable(JPEG_LUMA, 50)).toEqual(JPEG_LUMA.map((t) => Math.max(1, t)));
    expect(jpegTable(JPEG_LUMA, 100).every((t) => t === 1)).toBe(true);
    const q25 = jpegTable(JPEG_LUMA, 25);
    expect(q25[0]).toBe(32);
    expect(q25.every((t) => t >= 1 && t <= 255)).toBe(true);
  });

  it('bands cover the native rows once, on whole 16-row MCUs; small grids are one band', () => {
    expect(nativeBands(343, 480, 3, 100)).toEqual([{ r0: 0, r1: 480, apron: 0, sceneH: 1440 }]);
    for (const [w, h, ss, apron] of [[857, 1200, 2, 90], [1224, 1632, 2, 128], [1000, 1000, 3, 30]]) {
      const b = nativeBands(w, h, ss, apron);
      expect(b[0].r0).toBe(0);
      expect(b[b.length - 1].r1).toBe(h);
      for (let i = 1; i < b.length; i++) expect(b[i].r0).toBe(b[i - 1].r1);
      for (const x of b) {
        if (x.r1 !== h) expect(x.r0 % 16 === 0 && (x.r1 - x.r0) % 16 === 0).toBe(true);
        expect(x.apron % ss).toBe(0);
        expect(x.apron).toBeGreaterThanOrEqual(apron);
        expect(w * ss * (x.r1 - x.r0) * ss).toBeLessThanOrEqual(b.length > 1 ? NATIVE_BAND_PX : NATIVE_ONE_BAND_PX);
      }
    }
  });
});
