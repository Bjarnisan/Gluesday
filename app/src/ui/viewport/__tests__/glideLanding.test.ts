/** What the zoom glide says of its end (viewActions.ts glideLanding) is where it ends: the engine draws for that view beforehand. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '../../../state/store';
import { cancelSmoothZoom, glideLanding, zoomAt, zoomSmoothBy } from '../viewActions';

let frames: ((t: number) => void)[] = [], now = 0;
const tick = () => {
  const f = frames;
  frames = [];
  now += 1000 / 60;
  f.forEach((g) => g(now));
};
const view = () => {
  const { zoom, panX, panY } = useStore.getState().ui;
  return { zoom, panX, panY };
};

beforeEach(() => {
  frames = [];
  now = 0;
  vi.stubGlobal('requestAnimationFrame', (g: (t: number) => void) => frames.push(g));
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  useStore.getState().setUi({ zoom: 1.2, panX: -200, panY: -300 });
});
afterEach(() => {
  cancelSmoothZoom();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('where the zoom glide lands', () => {
  it('is known from the notch on, the same all the way, and is where it ends', () => {
    expect(glideLanding()).toBeNull();
    for (const by of [1.105, 0.9]) {
      zoomSmoothBy(by, 310, 220);
      const said = glideLanding()!;
      for (let i = 0; i < 100 && glideLanding(); i++) {
        const g = glideLanding()!;
        expect(g.zoom).toBe(said.zoom);
        expect(g.panX).toBeCloseTo(said.panX, 6);
        expect(g.panY).toBeCloseTo(said.panY, 6);
        tick();
      }
      expect(glideLanding()).toBeNull();
      expect(view().zoom).toBe(said.zoom);
      expect(view().panX).toBeCloseTo(said.panX, 6);
      expect(view().panY).toBeCloseTo(said.panY, 6);
    }
  });
  it('another notch moves it on, a jump ends it', () => {
    zoomSmoothBy(1.1, 310, 220);
    zoomSmoothBy(1.1, 310, 220);
    expect(glideLanding()!.zoom).toBeCloseTo(1.2 * 1.21, 9);
    zoomAt(2);
    expect(glideLanding()).toBeNull();
  });
});
