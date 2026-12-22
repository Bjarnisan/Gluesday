/** The tilted view starts where the straight-down view ends. */
import { describe, expect, it } from 'vitest';
import { eyeProjector } from '../../pages/card3d/project';
import { between, straightDown } from '../tiltMove';

const canvas = { widthPx: 1240, heightPx: 1748, dpi: 300 }, mm = 25.4 / 300;

describe('straightDown', () => {
  for (const [name, view] of Object.entries({
    'the whole card': { zoom: 0.4, panX: 400, panY: 60, viewportW: 1200, viewportH: 850 },
    'close up, aside': { zoom: 3.2, panX: -900, panY: -2500, viewportW: 1200, viewportH: 850 },
    'a tall window': { zoom: 0.3, panX: 20, panY: 200, viewportW: 500, viewportH: 900 },
  })) it(`shows every point of the table where the straight-down view has it: ${name}`, () => {
    const eye = { target: [canvas.widthPx * mm / 2, (-canvas.heightPx * mm) / 2, 0] as [number, number, number], widthMm: canvas.widthPx * mm, heightMm: canvas.heightPx * mm, orbit: straightDown(view, canvas), viewW: view.viewportW, viewH: view.viewportH };
    const seen = eyeProjector(eye);
    for (const [x, y] of [[0, 0], [1240, 0], [0, 1748], [-900, 300], [2400, 2000]]) {
      const [sx, sy] = seen([x * mm, -y * mm, 0]);
      expect(sx).toBeCloseTo(view.panX + x * view.zoom, 3);
      expect(sy).toBeCloseTo(view.panY + y * view.zoom, 3);
    }
  });
});

it('between: begins and ends where it says, and the last view has no shift', () => {
  const a = straightDown({ zoom: 1, panX: 10, panY: 20, viewportW: 900, viewportH: 700 }, canvas), b = { yawDeg: -24, tiltDeg: 48, zoom: 1 };
  expect(between(a, b, 0).zoom).toBeCloseTo(a.zoom, 9);
  expect(between(a, b, 0).pan![0]).toBeCloseTo(a.pan![0], 9);
  expect(between(a, b, 1)).toMatchObject({ ...b, pan: [0, 0] });
});
