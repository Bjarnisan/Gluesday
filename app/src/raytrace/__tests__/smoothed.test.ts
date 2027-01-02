import { describe, expect, it } from 'vitest';
import { MATERIAL_FLOATS, traceWgsl } from '../shaders';
import { SMOOTHED_SLOPE, smoothedOf, smoothedPicture, smoothedTexels, turned } from '../smoothed';

describe('paper that was crumpled and smoothed out again', () => {
  it('flat paper has nothing of it', () => {
    expect(smoothedOf(undefined, [0, 0, 100, 100], 1)).toBeUndefined();
    expect(smoothedOf(0, [0, 0, 100, 100], 1)).toBeUndefined();
  });
  it('until the picture has come the sheet is flat, in every place', () => {
    const px = smoothedPicture();
    expect(px.length).toBe(1024 * 1024 * 4);
    expect(px.every((v, i) => v === ((i & 3) < 2 ? 128 : 0))).toBe(true);
  });
  it('every sheet is cut out of the large one, wherever it lies on the table', () => {
    for (let seed = 1; seed < 60; seed++) {
      const box = [20, -190, 20 + 4 * seed, -40] as const, { at: [x, y, turn, k] } = smoothedOf(1, box, seed)!;
      for (const [a, b] of [[box[0], box[1]], [box[2], box[3]]]) {
        const [u, v] = turned(turn, a, -b);
        for (const w of [u * k + x, v * k + y]) {
          expect(w).toBeGreaterThan(-1e-6);
          expect(w).toBeLessThan(1 + 1e-6);
        }
      }
    }
  });
  it('more of it is steeper, and only paper that was crumpled hard is broken', () => {
    const [little, much] = [0.2, 1].map((w) => smoothedOf(w, [0, 0, 100, 150], 5)!);
    expect(little.slope).toBeCloseTo(0.2 * SMOOTHED_SLOPE, 6);
    expect(much.slope).toBeCloseTo(SMOOTHED_SLOPE, 6);
    expect(little.torn).toBe(0);
    expect(much.torn).toBe(1);
  });
  it('is read as the other textures of paper are: slopes and their square', () => {
    const [x, y, square, torn] = smoothedTexels([128, 191, 40, 255]);
    expect([x, y, torn]).toEqual([128, 191, 40]);
    expect((square / 255) * 8).toBeCloseTo(((63 * 4) / 127) ** 2, 1);
  });
  it('a row of a material is as long as the shader reads it', () => {
    const fields = /struct Mat \{([^}]*)\}/.exec(traceWgsl('live'))![1].split(',').map((f) => f.trim()).filter(Boolean);
    expect(fields.reduce((n, f) => n + (f.includes('vec4f') ? 4 : f.includes('vec3f') ? 3 : 1), 0)).toBe(MATERIAL_FLOATS);
  });
});
