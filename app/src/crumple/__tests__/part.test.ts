/** A part of a crumpled card as plain data (heights.ts part): the heights and the folds in it are those of the whole card, to the bit, however the card was turned. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import type { Project } from '../../model/types';
import { foldIn, foldsOf } from '../../raytrace/shape/creases';
import type { Folds } from '../../three/scene3d/photo';
import { finish } from '../../util/steps';
import { encodeSheet } from '../format';
import { heightIn } from '../heights';
import { startBake } from '../maps';
import { CREASE_MIME } from '../record';
import { makeSheet } from '../sim';

let W = 0, H = 0;
const turned: Folds[] = [];
beforeAll(async () => {
  const p = createProject({ dpi: 100 });
  W = (p.canvas.widthPx * 25.4) / p.canvas.dpi;
  H = (p.canvas.heightPx * 25.4) / p.canvas.dpi;
  const s = makeSheet(W, H, 4, 1), N = s.mat.length / 2, n = s.bend.length / 4, z = new Float32Array(N);
  for (let i = 0; i < N; i++) z[i] = Math.abs(((s.mat[i * 2] + 0.5 * s.mat[i * 2 + 1] + 500) % 22) - 11) * 0.4;
  await startBake('cr_part', new Blob([encodeSheet({ ...s, z, off: new Float32Array(N * 2), peak: new Float32Array(n), rest: new Float32Array(n), core: { w: 1, h: 1, data: new Uint8Array(1) } }) as Uint8Array<ArrayBuffer>], { type: CREASE_MIME }));
  for (const page of ['front', 'back']) turned.push(finish(foldsOf({ ...p, crease: { v: 1, sheets: ['cr_part'], relief: 1, page, at: {} } as unknown as Project['crease'] }))!);
}, 60_000);

describe('a part of a crumpled card', () => {
  it('has the heights and the folds of the whole card, in the middle, at a corner and beyond the edge', () => {
    for (const whole of turned) {
      let sharp = 0;
      for (const [x0, y0, x1, y1] of [[20.3, 31.7, 44.1, 50.2], [-3, -2, 15, 12], [W - 12, H - 20, W + 4, H + 3], [60, 40, 60.2, 40.1]]) {
        const part = whole.piece!(x0, y0, x1, y1), at = heightIn(structuredClone(part.heights)), fold = foldIn(structuredClone(part.folds));
        for (let j = 0; j <= 60; j++) for (let i = 0; i <= 60; i++) {
          const x = x0 + ((x1 - x0) * i) / 60, y = y0 + ((y1 - y0) * j) / 60;
          if (!Object.is(at(x, y), whole.at(x, y)) || fold(x, y) !== whole.sharp(x, y)) expect.fail(`at ${x} ${y}`);
          if (fold(x, y)) sharp++;
        }
      }
      expect(sharp).toBeGreaterThan(200);
    }
  });
  it('is small, and says so where it has nothing', () => {
    const { heights, folds } = turned[0].piece!(20, 30, 40, 50);
    expect(heights.layers[0].z.length).toBeLessThan((heights.layers[0].width * heights.layers[0].height) / 10);
    expect(heightIn(heights)(80, 40)).toBeNaN();
    expect(heightIn(heights)(30, 90)).toBeNaN();
    expect(heightIn(heights)(10, 40)).toBeNaN();
    expect(foldIn(folds)(80, 40)).toBe(false);
  });
});
