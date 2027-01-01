import { expect, it } from 'vitest';
import { counted } from '../../util/__tests__/workOf';
import { bleedSubject } from '../marginBleed';

const W = 120, H = 90, MM = 6;

/** A subject (what `inside` says) of one colour in front of a blue wall; the outline is `slack` texels too wide. */
function scene(inside: (x: number, y: number) => boolean, colour: (x: number, y: number) => number[], slack = 0) {
  const data = new Uint8ClampedArray(W * H * 4), mask = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      data.set([...(inside(x, y) ? colour(x, y) : [20, 40, 220]), 77], 4 * i);
      let on = false;
      for (let v = -slack; v <= slack && !on; v++) for (let u = -slack; u <= slack; u++) on ||= inside(x + u, y + v);
      if (on) mask[i] = 255;
    }
  return { data, mask, at: (x: number, y: number) => [...data.slice(4 * (y * W + x), 4 * (y * W + x) + 4)] };
}
const disc = (x: number, y: number): boolean => Math.hypot(x - 60, y - 45) < 22;

it('shows nothing of the background around the subject, nor in an outline drawn a little too wide', () => {
  const s = scene(disc, () => [200, 60, 40], 1);
  bleedSubject(s.data, s.mask, W, H, MM);
  for (let i = 0; i < W * H; i++) expect([...s.data.slice(4 * i, 4 * i + 4)]).toEqual([200, 60, 40, 77]);
});

it('leaves the subject itself alone, and mirrors it at its edge', () => {
  const s = scene((x) => x < 60, (x) => [100 + 2 * x, 10, 10]);
  bleedSubject(s.data, s.mask, W, H, MM);
  expect(s.at(40, 40)).toEqual([180, 10, 10, 77]);
  // darker and darker away from the edge, as it is inside; never deeper than 3 mm
  expect(s.at(66, 40)[0]).toBeLessThan(s.at(61, 40)[0]);
  expect(s.at(110, 40)[0]).toBeGreaterThanOrEqual(100 + 2 * (59 - 2 - 3 * MM - 1));
});

it('something thin keeps its own colours', () => {
  const s = scene((x, y) => disc(x, y) || (y === 45 && x > 60), (x, y) => (disc(x, y) ? [200, 60, 40] : [250, 250, 250]));
  bleedSubject(s.data, s.mask, W, H, MM);
  expect(s.at(105, 45)).toEqual([250, 250, 250, 77]);
});

it('nothing to go by: the picture stays as it was', () => {
  const s = scene(() => false, () => [0, 0, 0]);
  bleedSubject(s.data, s.mask, W, H, MM);
  expect(s.at(5, 5)).toEqual([20, 40, 220, 77]);
});

it('is quick enough for a large piece', async () => {
  // (rounds of its loops for each place of the picture, not seconds: util/__tests__/workOf.ts. 43 when written, and no more of them in a larger picture)
  await counted(() => import('../marginBleed'), (m, workOf) => {
    for (const w of [400, 800]) {
      const mask = new Uint8Array(w * w);
      for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) if (Math.hypot(x - w / 2, y - w / 2) < 0.375 * w) mask[y * w + x] = 255;
      expect(workOf(() => m.bleedSubject(new Uint8ClampedArray(w * w * 4), mask, w, w, 12)) / (w * w), `${w} px wide`).toBeLessThan(65);
    }
  });
});
