/**
 * A picture of a lit copy of the card (a film of the candle being lit, the advent calendar's evening) is lit even when
 * the candle has not burned in this session: the export waits for the candle's drawing code itself.
 */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { candleCode } from '../../candle/load';

describe('exporting a lit copy of a card whose candle is out', () => {
  it('has the candle code loaded when the frame is drawn', async () => {
    const g = globalThis as Record<string, unknown>;
    g.requestAnimationFrame ??= () => 0;
    g.OffscreenCanvas ??= class {
      constructor(public width: number, public height: number) {}
      getContext() {
        return { createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(4 * w * h) }), putImageData() {} };
      }
    };
    const { engine } = await import('../Engine');
    engine.builder.setWorkers(false);
    const card = createProject({ dpi: 30 });
    engine.setProject(card);
    let drawnWith: unknown = 'never drawn';
    // (no graphics card here: a stand-in that only notes what was there when it was asked to draw)
    Object.assign(engine as unknown as Record<string, unknown>, {
      whenWarm: async () => {},
      renderInput: () => ({}),
      renderer: { flame: null, missedFullPiece: false, gc() {}, renderToPixels: () => ((drawnWith = candleCode()), { width: 1, height: 1, data: new Uint8ClampedArray(4) }) },
    });
    expect(candleCode()).toBeNull();
    await (engine as unknown as { exportCanvas(s: number, q: string, as: unknown): Promise<unknown> }).exportCanvas(0.1, 'final', { ...card, candle: { v: 1, on: true, light: 0.55 } });
    expect(drawnWith).toBeTruthy();
    expect(drawnWith).not.toBe('never drawn');
  });
});
