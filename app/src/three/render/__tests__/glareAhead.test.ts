// The glare made ahead for the first zoom (Renderer.glowAhead) in 3D paper: its timer is begun by a picture straight down, and may run
// out while the folded card is shown from the side (ui/pages/card3d). It then drew the posed card straight down, a few passes of a sum
// that nothing refines, and the renderer went on asking for frames (wantsFrame) while nothing moved.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '../../../model/factory';
import { Renderer } from '../../../render/Renderer';
import { ThreeRenderer } from '../ThreeRenderer';

interface Inside {
  glowSoon: { input: unknown; info: unknown } | null;
  pending: { n: number; of: number } | null;
  want: { passes: number; spread: boolean };
  filing: boolean;
  viewGlow: (...a: unknown[]) => unknown;
  glowNow(): void;
  beginView(way: 'whole' | 'view'): void;
  glowPrepass(...a: unknown[]): unknown;
}

/** A 3D renderer with nothing but what the glare ahead, the tilted view's start and wantsFrame use. `drawn`: pictures of the glare, and after how many of them the graphics process was sent its work. */
function renderer() {
  const r = Object.create(ThreeRenderer.prototype) as Inside & Pick<ThreeRenderer, 'renderOrbit' | 'wantsFrame' | 'progress'>;
  const drawn = { n: 0, sent: [] as number[] };
  Object.assign(r, {
    kit: { gl: { isContextLost: () => false, flush: () => void drawn.sent.push(drawn.n) }, hand: () => 0, pendingCount: 0 },
    lastResult: null, tilted: null, way: null, pending: null, filing: false, glowAheadMade: 0,
    want: { passes: 64, spread: true },
    // (what drawing the glare's picture did: the first passes of a sum of the whole card straight down)
    viewGlow: () => {
      drawn.n++;
      r.pending = { n: 4, of: 64 };
      return null;
    },
  });
  // (a picture straight down at fit, which begins the glare's timer)
  const straight = () => {
    r.beginView('whole');
    r.glowSoon = { input: { project: createProject() }, info: {} };
  };
  return { r, drawn, straight };
}

afterEach(() => vi.restoreAllMocks());

describe('the glare made ahead in 3D paper', () => {
  it('the card seen from the side: once its picture is finished, the timer running out draws nothing and asks for no frame', () => {
    const { r, drawn, straight } = renderer();
    straight();
    // the folded card, Closed then Open: frames from the side, until the last of its passes (pending: none left)
    r.renderOrbit({} as never, {} as never, { interacting: false });
    r.pending = null;
    expect(r.wantsFrame()).toBe(false);
    r.glowNow();
    expect(drawn.n).toBe(0);
    expect(r.wantsFrame()).toBe(false);
    expect(r.progress()).toEqual({ value: 1 });
  });

  it('straight down it is still made, ahead of the first zoom', () => {
    const { r, drawn, straight } = renderer();
    r.renderOrbit({} as never, {} as never, { interacting: false });
    // (back to the card straight down: a picture there begins the timer anew)
    straight();
    r.glowNow();
    expect(drawn.n).toBe(1);
  });

  it('it is sent to the graphics process at once: kept back, the first drag stood still for it (it copies the picture on screen)', () => {
    const { r, drawn, straight } = renderer();
    straight();
    r.glowNow();
    expect(drawn.sent).toEqual([1]);
    r.glowNow(); // (nothing to make: nothing to send)
    expect(drawn.sent).toEqual([1]);
  });

  it('a zoom that goes in before that has it made between two of its pictures, once, before the close view; no other zoom has', () => {
    vi.useFakeTimers();
    try {
      const { r, drawn, straight } = renderer(), glide = (from: number, to: number) => (r as unknown as ThreeRenderer).renderGlide({} as never, { zoom: from, dpr: 1 } as never, { zoom: to } as never);
      straight();
      glide(0.4, 0.44); // (far from it)
      glide(0.95, 0.9); // (out)
      vi.runAllTimers();
      expect(drawn.n).toBe(0);
      glide(0.8, 0.84);
      glide(0.82, 0.84);
      expect(drawn.n).toBe(0); // (not in the picture itself)
      vi.runAllTimers();
      expect([drawn.n, r.glowSoon, (r as unknown as Renderer).glowAheadMade]).toEqual([1, null, 0]);
      glide(0.9, 0.94);
      vi.runAllTimers();
      expect(drawn.n).toBe(1);
      // (the close view came first: it has made its own)
      straight();
      glide(0.96, 1.01);
      Object.assign(r, { lastResult: { mode: 'view' } });
      vi.runAllTimers();
      expect(drawn.n).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a zoom with so few pictures that none was near the close view: the glare has a picture to itself, the one before the close view', () => {
    const { r, drawn, straight } = renderer(), whole = { mode: 'whole' }, close = { mode: 'view' }, glares: number[] = [];
    vi.spyOn(Renderer.prototype, 'renderView').mockImplementation(function (this: Renderer) {
      glares.push(drawn.n);
      r.glowSoon = null;
      Object.assign(r, { lastResult: close });
      r.pending = null;
      return close as never;
    });
    Object.assign(r, { heldLetGo: () => {}, disposeViewFrame: () => {}, dropWhole: () => {} });
    const view = () => (r as unknown as ThreeRenderer).renderView({} as never, { zoom: 1.35, dpr: 1 } as never, { scale: 1.35, draft: false });
    straight();
    r.pending = null;
    Object.assign(r, { lastResult: whole });
    // (what is on screen once more, and one more picture asked for: the close view, which finds its glare made)
    expect(view()).toBe(whole);
    r.pending = null;
    expect([drawn.n, glares, r.wantsFrame()]).toEqual([1, [], true]);
    expect(view()).toBe(close);
    expect([drawn.n, glares, r.wantsFrame()]).toEqual([1, [1], false]);
    // (the close view is there: nothing of it waits)
    expect(view()).toBe(close);
    expect([drawn.n, glares]).toEqual([1, [1, 1]]);
  });

  it('its picture asks for no frames: it is kept by its key and never refined', () => {
    const { r } = renderer();
    vi.spyOn(Renderer.prototype as unknown as Inside, 'glowPrepass').mockImplementation(function (this: Inside) {
      this.pending = { n: 4, of: 64 };
      return null;
    });
    r.glowPrepass();
    expect(r.wantsFrame()).toBe(false);
    // (a picture on screen that is still being refined goes on asking)
    r.pending = { n: 8, of: 64 };
    r.glowPrepass();
    expect(r.pending).toEqual({ n: 8, of: 64 });
  });
});
