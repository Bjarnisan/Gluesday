/** The shadow of a carried piece is one picture: moved, not drawn again, while only the piece's place changes (fx/overlay/arrivals.ts). */
import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import { movedBy, movedOnly, shiftedAlike } from '../overlay/arrivals';
import type { Layer, Project } from '../../model/types';

const to = (l: Layer, t: Partial<Layer['transform']>): Layer => ({ ...l, transform: { ...l.transform, ...t } }) as Layer;

describe('the carried shadow, kept', () => {
  const p = createProject(), a = createShapeLayer(p, 'rect'), b = createShapeLayer(p, 'star');
  it('kept while the pieces only move', () => {
    expect(movedOnly([a, b], [to(a, { x: 5 }), to(b, { y: 3 })])).toBe(true);
    expect(movedOnly([a, b], [to(a, { rotation: 0.1 }), b])).toBe(false);
    expect(movedOnly([a, b], [to(a, { scale: 2 }), b])).toBe(false);
    expect(movedOnly([a, b], [{ ...a, look: { ...a.look } } as Layer, b])).toBe(false);
    expect(movedOnly([a, b], [a])).toBe(false);
  });
  it('how far, from the layers alone', () => {
    expect(movedBy([a, b], [to(a, { x: a.transform.x + 10 }), to(b, { x: b.transform.x + 10 })], 0.5)).toEqual([5, 0]);
    expect(movedBy([a, b], [to(a, { x: a.transform.x + 10 }), b], 0.5)).toBeNull();
  });
  it('kept only while every piece moved by the same amount', () => {
    expect(shiftedAlike([[0, 0], [10, 4]], [[3, 2], [13, 6]])).toBe(true);
    expect(shiftedAlike([[0, 0], [10, 4]], [[3, 2], [13, 7]])).toBe(false);
    expect(shiftedAlike([[0, 0]], [[3, 2], [13, 6]])).toBe(false);
  });
});

describe('the carried shadow follows the view', () => {
  it('panned while a piece is held: the shadow picture moves by as much as the view', async () => {
    const { Arrivals } = await import('../overlay/arrivals');
    const ctx = (): CanvasRenderingContext2D => {
      const calls: unknown[][] = [];
      return new Proxy({ calls } as object, { get: (o, k) => (k === 'calls' ? calls : k in o ? (o as Record<string | symbol, unknown>)[k] : (...a: unknown[]) => void (k === 'drawImage' && calls.push(a))), set: () => true }) as CanvasRenderingContext2D;
    };
    const restore = [globalThis.document, (globalThis as { Path2D?: unknown }).Path2D];
    Object.assign(globalThis, { document: { createElement: () => ({ width: 1, height: 1, getContext: ctx }) }, Path2D: class { rect() {} addPath() {} moveTo() {} lineTo() {} closePath() {} } });
    try {
      const p = createProject(), l = createShapeLayer(p, 'rect'), mm = 25.4 / p.canvas.dpi, v = { zoom: 1, panX: 0, panY: 0, dpr: 1 };
      let shown: Project = { ...p, layers: [l] }, now = 0;
      const main = ctx(), canvas = { width: 1, height: 1, style: {}, getContext: () => main } as unknown as HTMLCanvasElement;
      const host = {
        source: () => ({ width: 800, height: 600 }), view: () => v, shown: () => shown, now: () => now, raf: () => 1, onFrame: () => () => {},
        pieces: (_: unknown, x: Layer) => [{ rings: [[[x.transform.x * mm, x.transform.y * mm], [x.transform.x * mm + 20, x.transform.y * mm], [x.transform.x * mm + 20, x.transform.y * mm + 10]]] }],
      };
      const a = new Arrivals(canvas, host as never), paint = () => (a as unknown as { paint: (t: number, d: boolean) => void }).paint(5000, false);
      a.grab(shown, [l.id], false);
      now = 5000;
      paint();
      const drawn = (main as unknown as { calls: number[][] }).calls;
      const [, x0, y0] = drawn.at(-1)!;
      v.panX = 30;
      v.panY = -12;
      shown = { ...shown, layers: [to(l, { x: l.transform.x + 1 / mm })] };
      paint();
      const [, x1, y1] = drawn.at(-1)!, k = p.canvas.dpi / 25.4;
      expect(x1 - x0).toBeCloseTo(30 + k, 6);
      expect(y1 - y0).toBeCloseTo(-12, 6);
    } finally {
      Object.assign(globalThis, { document: restore[0], Path2D: restore[1] });
    }
  });
});

describe('a piece that is held', () => {
  it('asks for frames while it is lifted and put down, and for none in between; the engine\'s own pictures draw it', async () => {
    const { Arrivals } = await import('../overlay/arrivals');
    const ctx = (): CanvasRenderingContext2D => new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true }) as CanvasRenderingContext2D;
    const restore = [globalThis.document, (globalThis as { Path2D?: unknown }).Path2D];
    Object.assign(globalThis, { document: { createElement: () => ({ width: 1, height: 1, getContext: ctx }) }, Path2D: class { rect() {} addPath() {} moveTo() {} lineTo() {} closePath() {} } });
    try {
      const p = createProject(), l = createShapeLayer(p, 'rect'), shown: Project = { ...p, layers: [l] }, waits: (() => void)[] = [];
      let now = 0, drawn = 0, engineDrew = (): void => {};
      const host = {
        source: () => ({ width: 800, height: 600 }), view: () => ({ zoom: 1, panX: 0, panY: 0, dpr: 1 }), shown: () => (drawn++, shown), now: () => now, raf: (f: () => void) => waits.push(f),
        onFrame: (f: () => void) => ((engineDrew = f), () => {}), pieces: () => [{ rings: [[[0, 0], [20, 0], [20, 10]]] }],
      };
      const a = new Arrivals({ width: 1, height: 1, style: {}, getContext: ctx } as unknown as HTMLCanvasElement, host as never);
      /** So many frames of the screen; how many were asked for. */
      const frames = (n: number): number => { let asked = 0; for (let i = 0; i < n; i++) { now += 16; const f = waits.splice(0); asked += f.length; f.forEach((g) => g()); } return asked; };
      a.grab(shown, [l.id], true);
      expect(frames(30)).toBeLessThan(18); // (up in 220 ms)
      expect(frames(100)).toBe(0);
      drawn = 0;
      engineDrew();
      expect(drawn).toBe(1);
      a.release();
      const down = frames(30);
      expect(down).toBeGreaterThan(10);
      expect(down).toBeLessThan(18);
      expect(frames(50)).toBe(0);
    } finally {
      Object.assign(globalThis, { document: restore[0], Path2D: restore[1] });
    }
  });
});
