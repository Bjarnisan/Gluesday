/** The hairs of a white pipe cleaner are one soft ground to the noise filter of a photo; those of a coloured one are not. */
import { expect, it } from 'vitest';
import { traceWgsl } from '../../shaders';
import { isPale, PALE_FUR } from '../pipe';

it('pale hairs are known by their thickness, and no other fibre is as thick as they are', () => {
  expect(isPale([0.9, 0.88, 0.85])).toBe(true);
  expect(isPale([0.5, 0.02, 0.03])).toBe(false);
  expect(isPale([0.9, 0.8, 0.1])).toBe(false);
  for (const other of [0.012, 0.0187, 0.03]) expect(Math.abs(other - PALE_FUR)).toBeGreaterThan(1e-4);
  const text = traceWgsl('photo').split('\n').filter((l) => l.includes(String(PALE_FUR)));
  expect(text).toHaveLength(1);
  expect(text[0]).toContain('sN +='); // (what the filter goes by, and nothing of the light)
  expect(text[0]).not.toMatch(/thr|s\.n|sA/);
});
