/** Pictures do not queue up in the graphics chip: the next one is begun when the last one is finished, and shows what is true by then. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '../../model/factory';
import { Engine } from '../Engine';

describe('one picture at a time', () => {
  let lost = false;
  beforeEach(() => {
    lost = false;
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => setTimeout(() => cb(0), 16));
    vi.stubGlobal('window', { devicePixelRatio: 1 });
  });
  afterEach(() => {
    Engine.debugFlags.mostQueued = 1;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A chip that needs `ms` for a picture and makes one after another. */
  function working(ms: number) {
    let freeAt = 0;
    const syncs = new Set<object>(), gl = {
      SYNC_GPU_COMMANDS_COMPLETE: 1, SYNC_STATUS: 2, SIGNALED: 3,
      fenceSync: () => { const s = { at: (freeAt = Math.max(freeAt, performance.now()) + ms) }; syncs.add(s); return s; },
      getSyncParameter: (s: { at: number }) => (performance.now() >= s.at ? 3 : 4),
      deleteSync: (s: object) => void syncs.delete(s),
      isContextLost: () => lost,
      flush: () => {},
    };
    const e = new Engine(), at = e as unknown as { renderer: unknown; canvas: unknown; gl: unknown; view: { panX: number } };
    const drawn: { x: number; at: number; done: number }[] = [];
    at.renderer = {
      render: () => ({ texture: null, width: 1, height: 1 }),
      present: () => drawn.push({ x: at.view.panX, at: performance.now(), done: Math.max(freeAt, performance.now()) + ms }),
      gc: () => {}, settle: () => false, dispose: () => {},
    };
    at.canvas = { clientWidth: 400, clientHeight: 300, width: 400, height: 300 };
    e.setProject(createProject());
    vi.advanceTimersByTime(3000);
    drawn.length = 0;
    at.gl = gl;
    /** A hand that moves for `n` screen frames. */
    const move = (n: number) => { for (let i = 1; i <= n; i++) (at.view.panX = i, e.requestRender(), vi.advanceTimersByTime(16)); };
    return { e, at, drawn, syncs, move };
  }

  it('a slow chip gets the next picture when it is through with the last, and that shows the newest state', () => {
    const { drawn, move } = working(100);
    move(60);
    vi.advanceTimersByTime(1000);
    for (let i = 1; i < drawn.length; i++) expect(drawn[i].at).toBeGreaterThanOrEqual(drawn[i - 1].done);
    // (the hand is at step n after 16 n ms: a picture shows where it is when it is begun)
    const from = drawn[0].at - 16 * drawn[0].x;
    for (const p of drawn.slice(1, -1)) expect(p.at - from - 16 * p.x).toBeLessThan(40);
    expect(drawn[drawn.length - 1].x).toBe(60);
    // no turn is wasted: the chip is hardly ever without work
    expect(drawn.length).toBeGreaterThanOrEqual(8);
  });

  it('without the rule they queue up, each later than the one before', () => {
    Engine.debugFlags.mostQueued = 99;
    const { drawn, move } = working(100);
    move(20);
    expect(drawn.length).toBe(20);
    expect(drawn[19].done - drawn[19].at).toBeGreaterThan(1500);
  });

  it('a fast chip is given one every screen frame, as before', () => {
    const { drawn, move } = working(8);
    move(30);
    expect(drawn.length).toBeGreaterThanOrEqual(29);
  });

  it('a chip that is busy with something else for long does not hold the card for ever', () => {
    const { drawn, move } = working(5000);
    move(1);
    move(1);
    vi.advanceTimersByTime(500);
    expect(drawn.length).toBe(1);
    vi.advanceTimersByTime(700);
    expect(drawn.length).toBe(2);
  });

  it('a lost context and an end of the renderer leave nothing waiting', () => {
    const { e, at, drawn, syncs, move } = working(300);
    move(2);
    lost = true;
    vi.advanceTimersByTime(50);
    expect(drawn.length).toBe(2);
    lost = false;
    move(1);
    (e as unknown as { dropRenderer(): void }).dropRenderer();
    expect(syncs.size).toBe(0);
    expect(at.renderer).toBeNull();
    vi.advanceTimersByTime(2000);
  });
});
