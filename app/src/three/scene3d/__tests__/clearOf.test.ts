/** A sheet over the raised rim of another: wherever the corners of its mesh fall, no triangle cuts through what lies below (heightfield.ts clearOf). */
import { describe, expect, it } from 'vitest';
import { finish } from '../../../util/steps';
import { clearOf, makeGrid, sampleGrid } from '../heightfield';

const STEP = 1.3, SIDE = 12;

/** The deepest place, mm, of a mesh with corners 1.3 mm apart on `z` in a step of 1.4 mm; `at` moves the corners against the step. */
function deepest(at: number, clear: boolean): { deep: number; high: number } {
  const under = makeGrid(0, 0, SIDE, SIDE, 0, 0.2), b = makeGrid(0, 0, SIDE, SIDE, 0, 0.2), n = Math.floor((SIDE - 1) / STEP) + 1, xy = new Float32Array(2 * n * n), index: number[] = [];
  // (the sheet lies 0.02 mm over what is there and goes down as steeply as that does)
  for (let k = 0; k < under.z.length; k++) b.z[k] = (under.z[k] = (k % under.w) * under.cell > 6 ? 0 : 1.4) + 0.02;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) xy.set([i * STEP + at, j * STEP + 0.5], 2 * (j * n + i));
  for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) { const k = j * n + i; index.push(k, k + 1, k + n, k + 1, k + n + 1, k + n); }
  if (clear) finish(clearOf(b, under, xy, index, 0.08));
  const z = (k: number): number => sampleGrid(b, xy[2 * k], xy[2 * k + 1]);
  let deep = 0;
  for (let t = 0; t < index.length; t += 3) for (let u = 0; u <= 1; u += 0.05) for (let v = 0; u + v <= 1; v += 0.05) {
    const [p, q, r] = [index[t], index[t + 1], index[t + 2]], mix = (f: (k: number) => number): number => f(p) + u * (f(q) - f(p)) + v * (f(r) - f(p));
    deep = Math.max(deep, sampleGrid(under, mix((k) => xy[2 * k]), mix((k) => xy[2 * k + 1])) - mix(z));
  }
  return { deep, high: sampleGrid(b, 0.4, 6) };
}

describe('a sheet over a step', () => {
  it('is cut by it without this, and never with it', () => {
    const at = Array.from({ length: 13 }, (_, i) => i * 0.1);
    expect(Math.max(...at.map((a) => deepest(a, false).deep))).toBeGreaterThan(0.5);
    for (const a of at) expect(deepest(a, true).deep).toBeLessThan(0.12);
  });

  it('stays where it was away from the step', () => {
    for (const a of [0.2, 0.7]) expect(deepest(a, true).high).toBeLessThan(1.42 + 1.4 - 0.12 * 4);
    const flat = makeGrid(0, 0, 5, 5, 0, 0.2), b = makeGrid(0, 0, 5, 5, 0.02, 0.2), before = b.z.slice();
    expect(finish(clearOf(b, flat, Float32Array.of(0, 0, 5, 0, 0, 5), [0, 1, 2], 0.08))).toBe(0);
    expect(b.z).toEqual(before);
  });
});
