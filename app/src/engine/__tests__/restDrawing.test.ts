/** A picture that was mended in parts near tape or glue is drawn whole once the hand rests: once, and never in front of the hand. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '../../model/factory';
import { Engine } from '../Engine';

interface Inside {
  renderer: unknown;
  canvas: unknown;
  pointersDown: Set<number>;
  lastInputAt: number;
}

describe('the whole drawing at rest', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => (cb(0), 0));
    vi.stubGlobal('window', { devicePixelRatio: 1 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function working() {
    const e = new Engine(), at = e as unknown as Inside, r = {
      mended: false,
      late: false,
      whole: 0,
      render: vi.fn(() => ({ texture: null, width: 1, height: 1 })),
      present: vi.fn(),
      gc: vi.fn(),
      settle: () => false,
      loose: () => r.mended,
      awaits: () => r.late,
      exactAgain: () => void ((r.mended = false), r.whole++),
    };
    at.renderer = r;
    at.canvas = { clientWidth: 400, clientHeight: 300, width: 400, height: 300 };
    let p = createProject();
    e.setProject(p);
    vi.advanceTimersByTime(5000);
    const hand = () => void (at.lastInputAt = performance.now());
    const change = () => ((r.mended = true), e.setProject((p = { ...p })));
    const drop = () => (hand(), change());
    /** An answer that was waited for has come: the picture is mended with it. */
    const come = (last = true) => ((r.late = !last), (r.mended = true), e.requestRender());
    return { e, at, r, hand, change, drop, come };
  }

  it('comes once after the last of several pieces', () => {
    const { r, drop } = working();
    for (let i = 0; i < 5; i++) (drop(), vi.advanceTimersByTime(500));
    expect(r.whole).toBe(0);
    const n = r.render.mock.calls.length;
    vi.advanceTimersByTime(5000);
    expect(r.whole).toBe(1);
    expect(r.render.mock.calls.length).toBe(n + 1);
  });

  it('waits while a button is down, and until the hand has been still', () => {
    const { at, r, hand, drop } = working();
    drop();
    vi.advanceTimersByTime(700);
    at.pointersDown.add(1);
    hand();
    vi.advanceTimersByTime(5000);
    expect(r.whole).toBe(0);
    at.pointersDown.delete(1);
    hand();
    vi.advanceTimersByTime(300);
    hand();
    vi.advanceTimersByTime(590);
    expect(r.whole).toBe(0);
    vi.advanceTimersByTime(700);
    expect(r.whole).toBe(1);
  });

  it('comes once, after what the picture still waits for', () => {
    const { r, drop, come } = working();
    r.late = true;
    drop();
    vi.advanceTimersByTime(1500);
    expect(r.whole).toBe(0);
    // (the shape, then the map made from it)
    come(false);
    vi.advanceTimersByTime(1500);
    expect(r.whole).toBe(0);
    come();
    vi.advanceTimersByTime(500);
    expect(r.whole).toBe(0);
    vi.advanceTimersByTime(10_000);
    expect(r.whole).toBe(1);
  });

  it('comes all the same when the answer does not, or when answers never end', () => {
    for (const every of [0, 800]) {
      const { r, drop, come } = working();
      r.late = true;
      drop();
      for (let t = 0; t < 4800; t += 800) (vi.advanceTimersByTime(800), every && come(false));
      expect(r.whole).toBe(0);
      for (let t = 0; t < 3200; t += 800) (vi.advanceTimersByTime(800), every && !r.whole && come(false));
      expect(r.whole).toBe(1);
    }
  });

  it('waits as long after a change that no hand on the card made (a menu, undo by its button)', () => {
    const { r, change, come } = working();
    vi.advanceTimersByTime(20_000);
    r.late = true;
    change();
    vi.advanceTimersByTime(4000);
    change();
    vi.advanceTimersByTime(4000);
    expect(r.whole).toBe(0);
    come();
    vi.advanceTimersByTime(10_000);
    expect(r.whole).toBe(1);
  });

  it('a hand in between starts the wait for the answer anew', () => {
    const { r, drop } = working();
    r.late = true;
    drop();
    vi.advanceTimersByTime(4000);
    drop();
    vi.advanceTimersByTime(4000);
    expect(r.whole).toBe(0);
    vi.advanceTimersByTime(3000);
    expect(r.whole).toBe(1);
  });

  it('does not come for a picture that was drawn whole', () => {
    const { r } = working();
    const n = r.render.mock.calls.length;
    vi.advanceTimersByTime(10_000);
    expect(r.whole).toBe(0);
    expect(r.render.mock.calls.length).toBe(n);
  });
});
