/** The desk painted in steps on a canvas out of sight is the same picture as the one painted at once (NFR-191). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DeskScene, DeskView, PlacedScrap } from '../types';
import { DeskPaint2D } from '../ui/paint2d';

/** A canvas that writes down everything drawn on it. */
function canvas(): { el: HTMLCanvasElement; log: string[] } {
  const log: string[] = [];
  const g = new Proxy({} as Record<string, unknown>, {
    get: (_, k) => (k === 'then' ? undefined : (...a: unknown[]) => void log.push(`${String(k)} ${a.map((x) => (typeof x === 'object' ? 'path' : String(x))).join()}`)),
    set: (_, k, v) => (log.push(`${String(k)} = ${String(v)}`), true),
  });
  return { el: { width: 0, height: 0, getContext: () => g } as unknown as HTMLCanvasElement, log };
}
const view: DeskView = { x: 100, y: 50, pxPerMm: 2, width: 800, height: 600, dpr: 1, light: { dir: [0.3, 0.4, 0.8], rgb: [1, 1, 1] }, keepOut: null };
const dots = (key: string, kind: 'film' | 'specks', x: number): PlacedScrap =>
  ({ key, event: key, kind, seed: x, x: 0, y: 0, rot: 0, rings: [], paper: { t: 'cardstock', c: '#c02020' }, off: [0, 0], discs: [[x, 20, 2], [x + 5, 30, 1]] }) as unknown as PlacedScrap;
const scene = { card: { w: 100, h: 150 }, scraps: [dots('a', 'film', 160), dots('b', 'specks', 200), { ...dots('c', 'specks', 220), alpha: 0 }, dots('d', 'specks', 240)] } as unknown as DeskScene;

afterEach(() => vi.unstubAllGlobals());

describe('the desk in steps', () => {
  it('draws what painting at once draws, one step a scrap, and none for what is not seen', () => {
    vi.stubGlobal('Path2D', class { moveTo(): void {} arc(): void {} });
    const at = canvas(), out = canvas(), painter = new DeskPaint2D(at.el, () => null);
    painter.paint(scene, view);
    const once = [...at.log];
    at.log.length = 0;
    const steps = [...painter.steps(scene, view, out.el)];
    expect(steps).toHaveLength(3);
    expect(steps.every((px) => px > 0)).toBe(true);
    expect(out.log).toEqual(once);
    expect(at.log).toEqual([]);
    expect([out.el.width, out.el.height]).toEqual([800, 600]);
  });

  it('between two steps the painter still paints on its own canvas', () => {
    vi.stubGlobal('Path2D', class { moveTo(): void {} arc(): void {} });
    const at = canvas(), out = canvas(), painter = new DeskPaint2D(at.el, () => null), it_ = painter.steps(scene, view, out.el);
    it_.next();
    const n = out.log.length;
    painter.paint(scene, view);
    expect(out.log).toHaveLength(n);
    expect(at.log.length).toBeGreaterThan(10);
    it_.next();
    expect(out.log.length).toBeGreaterThan(n);
  });

  it('of many scraps that land at once a picture draws a few, the next ones the rest; what lies there is always drawn, and at rest all', () => {
    vi.stubGlobal('Path2D', class { moveTo(): void {} lineTo(): void {} closePath(): void {} arc(): void {} });
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    vi.stubGlobal('OffscreenCanvas', class {
      constructor(public width: number, public height: number) {}
      getContext() { return canvas().el.getContext('2d'); }
      transferToImageBitmap() { clock += 1; return { width: this.width, height: this.height, close() {} }; } // (each takes 1 ms)
    });
    const bit = (key: string, alpha?: number): PlacedScrap => ({ key, event: key, kind: 'snip', seed: 7, x: 150, y: 40, rot: 0, rings: [[[0, 0], [4, 0], [2, 3]]], edge: { span: 'none' }, paper: { t: 'cardstock', c: '#c02020' }, off: [0, 0], ...(alpha === undefined ? {} : { alpha }) }) as unknown as PlacedScrap;
    const lies = Array.from({ length: 4 }, (_, i) => bit(`lies${i}`)), lands = Array.from({ length: 20 }, (_, i) => bit(`lands${i}`)), at = canvas(), painter = new DeskPaint2D(at.el, () => null);
    const drawn = (alpha: number | undefined, more: Partial<DeskView>): number => {
      at.log.length = 0;
      painter.paint({ ...scene, scraps: [...lies, ...lands.map((s) => (alpha === undefined ? s : { ...s, alpha }))] }, { ...view, ...more });
      return at.log.filter((l) => l.startsWith('drawImage')).length;
    };
    const fading = { draft: true, comingMs: 4 };
    // (the four that lie there cost their time too, and are drawn whatever it is)
    expect(drawn(0.2, fading)).toBe(5);
    expect(drawn(0.4, fading)).toBe(10);
    expect(drawn(0.6, fading)).toBe(15);
    expect(drawn(undefined, {})).toBe(24);
    vi.restoreAllMocks();
  });
});
