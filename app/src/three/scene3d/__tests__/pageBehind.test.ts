/** One page of a card that opens, with a hole through it: in 3D paper and photos the page behind lies under it, as Standard shows it. */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createProject } from '../../../model/factory';
import { SceneBuilder } from '..';

let E: typeof import('../../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  vi.stubGlobal('OffscreenCanvas', class {
    getContext() {
      return { drawImage: () => {}, getImageData: (_x: number, _y: number, width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(4 * width * height) }) };
    }
  });
}, 90000);
afterAll(() => vi.unstubAllGlobals());

it('there is a sheet under the card for the page behind, and only when there is a picture of one', () => {
  const input = E.engine.renderInput(createProject({ dpi: 100 }));
  const behind = (underImage: ImageBitmap | null) => new SceneBuilder().build({ ...input, underImage }, {}).sheets.find((s) => s.id === 'page-behind');
  expect(behind(null)).toBeUndefined();
  const sheet = behind({ width: 4, height: 6 } as ImageBitmap)!;
  expect(sheet.material.albedo?.width).toBe(4);
  // (at the very bottom of the card's thickness: under a punched dot that still hangs)
  expect(sheet.material.thicknessMm).toBeLessThan(0.05);
});
