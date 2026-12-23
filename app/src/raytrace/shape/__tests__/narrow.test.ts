/** Narrow and small pieces come down like wide ones: a strip with one end on another piece does not hover along its whole length. */
import { describe, expect, it } from 'vitest';
import { makeGrid, sampleGrid, type Grid } from '../../../three/scene3d/heightfield';
import { finish } from '../../../util/steps';
import { asPaper, layOn } from '../plate';

const STEP = 0.5, O = { thicknessMm: 0.25, seed: 4 };
const ground = (w: number, h: number, upTo: number): Grid => { const g = makeGrid(0, 0, w, h, 0, 0.2); for (let k = 0; k < g.z.length; k++) g.z[k] = (k % g.w) * g.cell < upTo ? STEP : 0; return g; };
/** How far over the ground the sheet lies at x, mm. */
const gap = (w: number, h: number, upTo: number, x: number, glue: number): number => { const g = ground(w, h, upTo); return sampleGrid(finish(layOn(g, { ...O, held: () => glue })), x, h / 2) - sampleGrid(g, x, h / 2); };

describe('a piece with one end on a step of 0.5 mm', () => {
  for (const glue of [0, 1]) it(`lies on the ground two centimetres on, however narrow it is, ${glue ? 'glued' : 'loose'}`, () => {
    for (const wide of [3, 5, 8, 9.4, 12, 20, 40]) for (const x of [32, 45, 58]) expect(gap(60, wide, 12, x, glue), `${wide} mm wide, at ${x}`).toBeLessThan(0.03);
  });

  it('small pieces lean on the step with one end and touch the ground with the other', () => {
    for (const side of [5, 9]) expect(gap(side, side, 0.3 * side, side - 0.4, 1), `${side} mm`).toBeLessThan(0.2);
    expect(gap(9, 9, 0, 4, 1)).toBeCloseTo(0.02, 3);
  });

  it('what is meant to stand up on a narrow piece still does', () => {
    for (const [w, h] of [[40, 4], [40, 30], [8, 8]]) {
      const g = ground(w, h, 0), b = ground(w, h, 0);
      for (let k = 0; k < b.z.length; k++) b.z[k] = 0.02 + 0.8 * Math.max(0, ((k % b.w) * b.cell - (w - 8)) / 8) ** 2;
      finish(asPaper(b, g, { ...O, held: () => 1 }));
      expect(sampleGrid(b, w - 0.4, h / 2), `${w} x ${h}`).toBeGreaterThan(0.65);
    }
  });
});
