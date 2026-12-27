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
      whole: 0,
      render: vi.fn(() => ({ texture: null, width: 1, height: 1 })),
      present: vi.fn(),
      gc: vi.fn(),
      settle: () => false,
      loose: () => r.mended,
      exactAgain: () => void ((r.mended = false), r.whole++),
    };
    at.renderer = r;
    at.canvas = { clientWidth: 400, clientHeight: 300, width: 400, height: 300 };
    let p = createProject();
    e.setProject(p);
    vi.advanceTimersByTime(5000);
    const hand = () => void (at.lastInputAt = performance.now());
    const drop = () => (hand(), (r.mended = true), e.setProject((p = { ...p })));
    return { e, at, r, hand, drop };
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

  it('does not come for a picture that was drawn whole', () => {
    const { r } = working();
    const n = r.render.mock.calls.length;
    vi.advanceTimersByTime(10_000);
    expect(r.whole).toBe(0);
    expect(r.render.mock.calls.length).toBe(n);
  });
});
