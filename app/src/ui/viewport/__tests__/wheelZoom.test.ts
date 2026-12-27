import { describe, expect, it } from 'vitest';
import { WHEEL_MAX_PX, ZOOM_GLIDE_MS, isSidewaysWheel, stepZoom, wheelPixels, wheelZoomFactor } from '../wheelZoom';

describe('wheel zoom steps', () => {
  it('a mouse notch (100 px) is about 10% and up zooms in, down zooms out, by the same amount', () => {
    const inn = wheelZoomFactor(-100);
    const out = wheelZoomFactor(100);
    expect(inn).toBeGreaterThan(1.09);
    expect(inn).toBeLessThan(1.12);
    expect(inn * out).toBeCloseTo(1, 10);
  });
  it('Ctrl (and a pinch) zooms faster than the plain wheel', () => {
    expect(wheelZoomFactor(-10, true)).toBeGreaterThan(wheelZoomFactor(-10, false));
    expect(wheelZoomFactor(-100, true)).toBeLessThan(1.3);
  });
  it('one event never moves further than the cap, however fast the wheel spins', () => {
    expect(wheelZoomFactor(-5000)).toBeCloseTo(wheelZoomFactor(-WHEEL_MAX_PX), 12);
    expect(wheelZoomFactor(5000)).toBeCloseTo(wheelZoomFactor(WHEEL_MAX_PX), 12);
  });
  it('lines and pages are converted to pixels, and Shift + wheel is a sideways wheel', () => {
    expect(wheelPixels({ deltaX: 0, deltaY: 3, deltaMode: 1 })).toEqual({ dx: 0, dy: 48 });
    expect(wheelPixels({ deltaX: 0, deltaY: 1, deltaMode: 2 })).toEqual({ dx: 0, dy: 400 });
    expect(wheelPixels({ deltaX: 0, deltaY: 100, deltaMode: 0, shiftKey: true })).toEqual({ dx: 100, dy: 0 });
    expect(isSidewaysWheel(100, 0)).toBe(true);
    expect(isSidewaysWheel(0, 100)).toBe(false);
    expect(isSidewaysWheel(30, 30)).toBe(false);
  });
});

describe('the zoom glide', () => {
  it('moves towards the target without overshooting, both ways', () => {
    for (const [from, to] of [[1, 2], [2, 1], [0.1, 5], [5, 0.1]] as const) {
      let z: number = from;
      let prev = Math.abs(Math.log(to / z));
      for (let i = 0; i < 400; i++) {
        z = stepZoom(z, to, 16);
        const gap = Math.abs(Math.log(to / z));
        expect(gap).toBeLessThanOrEqual(prev + 1e-12);
        expect((z - to) * (from - to)).toBeGreaterThanOrEqual(0);
        prev = gap;
        if (z === to) break;
      }
      expect(z).toBe(to);
    }
  });
  it('closes about 63% of the gap in one time constant, and the same on the way out (log scale)', () => {
    const a = Math.log(stepZoom(1, 2, ZOOM_GLIDE_MS)) / Math.log(2);
    const b = Math.log(stepZoom(2, 1, ZOOM_GLIDE_MS) / 2) / Math.log(0.5);
    expect(a).toBeCloseTo(1 - Math.exp(-1), 6);
    expect(b).toBeCloseTo(a, 6);
  });
  it('a long frame lands near the target and a zero-length frame stays put', () => {
    expect(stepZoom(1, 2, 10_000)).toBeCloseTo(2, 6);
    expect(stepZoom(1, 2, 0)).toBe(1);
    expect(stepZoom(1.5, 1.5, 16)).toBe(1.5);
  });
});
describe('the end of the glide', () => {
  const run = (gap: number, tick = 1000 / 60) => {
    let z = 1, ms = 0;
    const to = Math.exp(gap);
    while (z !== to && ms < 5000) (z = stepZoom(z, to, tick)), (ms += tick);
    return ms;
  };
  it('one notch lands in less than a quarter of a second, in and out, on fast and slow screens', () => {
    for (const tick of [1000 / 144, 1000 / 60, 1000 / 30]) for (const gap of [0.1, -0.1]) expect(run(gap, tick)).toBeLessThan(250);
  });
  it('what is cut off was not to be seen: at the end a picture still differs from the one before by a screen pixel or two', () => {
    // (the last step, at the edge of a window 1600 px wide with the pointer in the middle)
    let z = 1, step = 0;
    const to = Math.exp(0.1);
    while (z !== to) {
      const was = z;
      z = stepZoom(z, to, 1000 / 60);
      step = Math.abs(z / was - 1) * 800;
    }
    expect(step).toBeLessThan(2);
  });
  it('a long glide starts exactly as before', () => {
    const k = 1 - Math.exp(-16 / ZOOM_GLIDE_MS);
    expect(Math.log(stepZoom(1, 2, 16))).toBeCloseTo(Math.log(2) * k, 12);
  });
});
