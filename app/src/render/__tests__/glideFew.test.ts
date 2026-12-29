// Fewer new pictures in a glide where the chip is behind (render/glideFew.ts).
import { describe, expect, it } from 'vitest';
import { ChipBehind, GLIDE_GAP_MS, SLOW_MS } from '../glideFew';

/** A chip that takes `ms` for each picture, on a clock the test turns. */
function chip(ms: number) {
  const c = { t: 0, ms };
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1, SYNC_STATUS: 2, SIGNALED: 3,
    fenceSync: () => ({ done: c.t + c.ms }) as unknown as WebGLSync,
    getSyncParameter: (s: { done: number }) => (c.t >= s.done ? 3 : 0),
    deleteSync: () => {},
    flush: () => {},
  };
  return { c, b: new ChipBehind(gl as never, () => c.t) };
}

describe('the chip slow at a full picture in a glide', () => {
  it('a chip that keeps up: never', () => {
    const { c, b } = chip(40);
    for (let i = 0; i < 20; i++) {
      b.drew();
      for (let k = 0; k < 4; k++) (c.t += 16), expect(b.behind()).toBe(false);
    }
  });
  it('a slow one: from SLOW_MS on, and after it is through', () => {
    const { c, b } = chip(250);
    b.drew();
    c.t = SLOW_MS - 1;
    expect(b.behind()).toBe(false);
    c.t = SLOW_MS + 1;
    expect(b.behind()).toBe(true);
    c.t = 250;
    expect(b.behind()).toBe(true);
    expect(b.lastMs).toBe(250);
  });
  it('a new glide starts at full size', () => {
    const { c, b } = chip(250);
    b.drew();
    c.t = 260;
    expect(b.behind()).toBe(true);
    c.t += GLIDE_GAP_MS + 1;
    expect(b.behind()).toBe(false);
  });
  it('after a quick one, the slow rule is off again', () => {
    const { c, b } = chip(250);
    b.drew();
    c.t = 260;
    c.ms = 30;
    b.drew();
    c.t += 40;
    expect(b.behind()).toBe(false);
    b.drew();
    c.t += 5;
    expect(b.behind()).toBe(false);
  });
});
