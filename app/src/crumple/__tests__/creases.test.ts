import { expect, it } from 'vitest';
import { runStory } from '../story';
import { temperOf, wavesOf } from '../temper';

const mean = (z: readonly number[]) => z.reduce((s, v) => s + v, 0) / z.length;

/** How high (mm) the creases alone hold a finished sheet: what its broad waves lift is taken off, by least squares. */
function heldUp(seed: number, w = 60, h = 84): number {
  let last: ArrayLike<number> = [], mat: Float32Array = new Float32Array();
  runStory({ w, h, seed, solid: () => 0 }, (f) => (last = f.pos), { sheet: (s) => (mat = s.mat) });
  const end = Array.from(last).filter((_, i) => i % 3 === 2), wave = Array.from(wavesOf(temperOf(seed, w, h), seed, mat)), e = mean(end), v = mean(wave);
  const through = mean(end.map((z, i) => (z - e) * (wave[i] - v))) / mean(wave.map((q) => (q - v) ** 2));
  return e - through * v;
}

// One card says little: they differ from 0.3 to 1.9 mm. The owner, 27 Dec 2026, asked whether twelve may be counted: "Yes, use 12 cards and
// keep the 0.4 mm". The twelve were chosen before they were measured. When written: 1.15 on average, the lowest 0.31 (before the big folds came
// first: 1.22 and 0.56).
it('a finished sheet stands on its creases, twelve cards counted together, and none of them lies flat', () => {
  const high = Array.from({ length: 12 }, (_, k) => heldUp(k + 1));
  expect(mean(high)).toBeGreaterThan(0.4);
  expect(Math.min(...high)).toBeGreaterThan(0.2);
}, 600_000);