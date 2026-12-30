// The whole frame grown in a drag (Renderer.frameFor): the frames of the sizes before, and the held piece's pictures made for one of them,
// go before the new frame is made, so that the old and the new are never held at once. At rest they stay for a zoom back.
import { describe, expect, it } from 'vitest';
import { Renderer } from '../Renderer';

type Fake = { w: number; h: number; used: number };
function renderer(hand: 0 | 1 | 2) {
  const old: Fake = { w: 100, h: 100, used: 0 }, log: string[] = [];
  const r: Record<string, unknown> = {
    kit: { hand: () => hand },
    frames: [old],
    frameCounter: 0,
    wholeNow: old,
    heldAt: { f: old, r: {} },
    heldAbove: { forget: (why: string) => log.push(`forget ${why}`) },
    disposeFrame: (f: Fake) => log.push(`dispose ${f.w}`),
    makeRoom: () => log.push('room'),
    makeFrame: (w: number, h: number) => (log.push(`make ${w}`), { w, h, used: 0 }),
    spareLater: () => undefined,
  };
  r.dropGrown = (Renderer.prototype as unknown as { dropGrown: () => void }).dropGrown;
  const frameFor = (w: number, h: number) => (Renderer.prototype as unknown as { frameFor: (w: number, h: number) => Fake }).frameFor.call(r, w, h);
  return { r, frameFor, log };
}

describe('a whole frame grown in a drag (frameFor)', () => {
  it('lets go of the frames before, and of the pictures made for them, before the new one is made', () => {
    const { r, frameFor, log } = renderer(2);
    const f = frameFor(120, 120);
    expect(log).toEqual(['forget not ready', 'dispose 100', 'room', 'make 120']);
    expect([(r.frames as Fake[]).map((x) => x.w), r.heldAt, f.w]).toEqual([[120], null, 120]);
  });
  it('at rest keeps the frame before, for a zoom back', () => {
    const { r, frameFor, log } = renderer(0);
    frameFor(120, 120);
    expect(log).toEqual(['room', 'make 120']);
    expect((r.frames as Fake[]).map((x) => x.w).sort()).toEqual([100, 120]);
  });
  it('a frame of a size there is: nothing goes', () => {
    const { r, frameFor, log } = renderer(2);
    frameFor(100, 100);
    expect([log, (r.frames as Fake[]).length]).toEqual([[], 1]);
  });
});
