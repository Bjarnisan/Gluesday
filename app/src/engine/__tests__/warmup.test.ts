/**
 * Engine warm-up: frames are held back while the renderer compiles its programs; after the 90 s
 * safety timeout rendering starts anyway, and when that late warm-up finally settles the engine
 * must render once more (otherwise the canvas keeps the frames drawn before the programs were ready).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Engine, WARM_TIMEOUT_MS } from '../Engine';

type Priv = { startWarmUp(r: unknown): void; warming: boolean; warmToken: number };

describe('Engine warm-up', () => {
  let rafCalls = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    rafCalls = 0;
    // run the frame callback right away (frame() returns early without a canvas / renderer)
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => {
      rafCalls++;
      cb(0);
      return 0;
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function deferred() {
    let resolve!: () => void, reject!: (e: unknown) => void;
    const promise = new Promise<void>((a, b) => {
      resolve = a;
      reject = b;
    });
    return { promise, resolve, reject };
  }

  it('requests a frame when a warm-up finishes after the timeout', async () => {
    const e = new Engine() as unknown as Priv;
    const d = deferred();
    e.startWarmUp({ warmUp: () => d.promise });
    expect(e.warming).toBe(true);
    await vi.advanceTimersByTimeAsync(WARM_TIMEOUT_MS + 10);
    expect(e.warming).toBe(false);
    const afterTimeout = rafCalls;
    expect(afterTimeout).toBeGreaterThanOrEqual(1);
    d.resolve();
    await vi.advanceTimersByTimeAsync(1);
    expect(rafCalls).toBe(afterTimeout + 1);
  });

  it('the card is whole on screen when nothing warms up, is being made or waits for its turn (the closed panes wait for that)', async () => {
    const e = new Engine(), p = e as unknown as Priv & { heldBack: boolean; ownPending: Map<string, unknown> };
    expect(e.wholeOnScreen()).toBe(true);
    const d = deferred();
    p.startWarmUp({ warmUp: () => d.promise });
    expect(e.wholeOnScreen()).toBe(false);
    d.resolve();
    await vi.advanceTimersByTimeAsync(1);
    expect(e.wholeOnScreen()).toBe(true);
    p.heldBack = true;
    expect(e.wholeOnScreen()).toBe(false);
    p.heldBack = false;
    const building = vi.spyOn(e, 'getStatus').mockReturnValue({ warming: false, building: 1, lastBuildMs: 0 });
    expect(e.wholeOnScreen()).toBe(false);
    building.mockRestore();
    expect(e.wholeOnScreen()).toBe(true);
  });

  it('also re-renders when the late warm-up fails', async () => {
    const e = new Engine() as unknown as Priv;
    const d = deferred();
    e.startWarmUp({ warmUp: () => d.promise });
    await vi.advanceTimersByTimeAsync(WARM_TIMEOUT_MS + 10);
    const afterTimeout = rafCalls;
    d.reject(new Error('context lost'));
    await vi.advanceTimersByTimeAsync(1);
    expect(rafCalls).toBe(afterTimeout + 1);
  });

  it('a warm-up within the timeout renders exactly once when it settles', async () => {
    const e = new Engine() as unknown as Priv;
    const d = deferred();
    e.startWarmUp({ warmUp: () => d.promise });
    await vi.advanceTimersByTimeAsync(1000);
    expect(rafCalls).toBe(0);
    d.resolve();
    await vi.advanceTimersByTimeAsync(1);
    expect(e.warming).toBe(false);
    expect(rafCalls).toBe(1);
    // the timeout no longer fires anything
    await vi.advanceTimersByTimeAsync(WARM_TIMEOUT_MS + 10);
    expect(rafCalls).toBe(1);
  });

  it('a late warm-up of a detached renderer does not render', async () => {
    const e = new Engine() as unknown as Priv;
    const d = deferred();
    e.startWarmUp({ warmUp: () => d.promise });
    await vi.advanceTimersByTimeAsync(WARM_TIMEOUT_MS + 10);
    const afterTimeout = rafCalls;
    e.warmToken++; // what detach() / a new attach does
    d.resolve();
    await vi.advanceTimersByTimeAsync(1);
    expect(rafCalls).toBe(afterTimeout);
  });
});
