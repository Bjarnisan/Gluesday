/**
 * Engine warm-up: frames are held back while the renderer compiles its programs; after the 90 s
 * safety timeout rendering starts anyway, and when that late warm-up finally settles the engine
 * must render once more (otherwise the canvas keeps the frames drawn before the programs were ready).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '../../model/factory';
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

  it('a first start: shows the card when its own programs are there; files still wait for all of them', async () => {
    const e = new Engine() as unknown as Priv & { whenWarm(): Promise<void>; whenShowable(): Promise<void> };
    const all = deferred(), own = deferred(), r = { warmUp: () => all.promise, warmFor: () => own.promise, laterCame: null as (() => void) | null };
    e.startWarmUp(r);
    let shown = false, whole = false;
    void e.whenShowable().then(() => (shown = true));
    void e.whenWarm().then(() => (whole = true));
    own.resolve();
    await vi.advanceTimersByTimeAsync(1);
    expect([e.warming, shown, whole]).toEqual([false, true, false]);
    const before = rafCalls;
    r.laterCame!(); // (tape has come: what was laid of it meanwhile is drawn)
    expect(rafCalls).toBe(before + 1);
    all.resolve();
    await vi.advanceTimersByTimeAsync(1);
    expect(whole).toBe(true);
  });

  it('a card that comes while the renderer prepares is asked about at once: who began to wait without one waits for everything', async () => {
    const e = new Engine() as unknown as Priv & { renderer: unknown; setProject(p: unknown): void };
    const all = deferred(), forNone = deferred(), forCard = deferred(), asked: (string | null)[] = [];
    const warmFor = (card: () => { project: { id: string } } | null) => (asked.push(card()?.project.id ?? null), card() ? forCard.promise : forNone.promise);
    const r = { warmUp: () => all.promise, warmFor, laterCame: null, stillFor: () => [], foresee() {}, dispose() {} };
    e.renderer = r;
    e.startWarmUp(r);
    expect(asked).toEqual([null]);
    await vi.advanceTimersByTimeAsync(1); // (the question stands there)
    const card = createProject();
    e.setProject(card);
    e.setProject({ ...card }); // (the same card, changed: not again)
    expect(asked).toEqual([null, card.id]);
    forCard.resolve();
    await vi.advanceTimersByTimeAsync(1);
    expect(e.warming).toBe(false);
    const frames = rafCalls;
    forNone.resolve(); // (the first wait ends later: nothing comes of it)
    await vi.advanceTimersByTimeAsync(1);
    expect([e.warming, rafCalls]).toEqual([false, frames]);
  });

  it('a card view gives its card in the same breath as its canvas: that start asks once', async () => {
    const e = new Engine() as unknown as Priv & { renderer: unknown; setProject(p: unknown): void };
    const warmFor = vi.fn(() => deferred().promise), r = { warmUp: () => deferred().promise, warmFor, laterCame: null, stillFor: () => [], foresee() {}, dispose() {} };
    e.renderer = r;
    e.startWarmUp(r);
    e.setProject(createProject());
    await vi.advanceTimersByTimeAsync(1);
    expect(warmFor).toHaveBeenCalledTimes(1);
  });

  it('the empty card is not drawn for somebody who has just asked for theirs, but after a moment it is', async () => {
    const { cardComes, FIRST_PICTURE_MS, openingEnded } = await import('../../project/onItsWay');
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    const drawn: string[] = [], e = new Engine() as unknown as Priv & Record<string, unknown> & { frame(): void };
    const empty = createProject();
    // (as far as the question whether the sheet is there: that is asked of every picture that is to be drawn)
    e.renderer = { sheetFor: (p: { id: string }) => (drawn.push(p.id), new Promise(() => {})), dispose() {} };
    e.canvas = {};
    e.project = empty;
    cardComes(empty.id);
    e.frame();
    await vi.advanceTimersByTimeAsync(FIRST_PICTURE_MS / 2);
    expect(drawn).toEqual([]);
    await vi.advanceTimersByTimeAsync(FIRST_PICTURE_MS);
    expect(drawn.length).toBeGreaterThan(0);
    // once something stands there, each picture is drawn as it comes
    cardComes(empty.id);
    drawn.length = 0;
    e.lastResult = {};
    e.frame();
    expect(drawn).toEqual([empty.id]);
    openingEnded(empty.id);
  });

  it('drawing in software: a file has what waits for its turn begun, one who only wants to know does not; waiting is no fault', async () => {
    const e = new Engine() as unknown as Priv & { whenWarm(hurry?: boolean): Promise<void>; renderer: unknown };
    const all = deferred(), hurry = vi.fn(() => all.promise), r = { warmUp: () => all.promise, hurry, takesTurns: () => true, dispose() {} };
    e.renderer = r;
    e.startWarmUp(r);
    let whole = false;
    void e.whenWarm(false);
    expect(hurry).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(WARM_TIMEOUT_MS + 10);
    expect(console.warn).not.toHaveBeenCalled();
    // (the page was out of sight all that time: a file still waits for them, now that they are begun)
    void e.whenWarm().then(() => (whole = true));
    expect(hurry).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(whole).toBe(false);
    all.resolve();
    await vi.advanceTimersByTimeAsync(1);
    expect(whole).toBe(true);
  });

  it('drawing in software no picture is begun while the page is being left; if it stays, the picture comes', async () => {
    vi.resetModules();
    const on = new Map<string, () => void>();
    vi.stubGlobal('window', { addEventListener: (k: string, f: () => void) => on.set(k, f), removeEventListener() {} });
    const { Engine: Fresh } = await import('../Engine');
    const frames = async (software: string | null) => {
      const e = new Fresh() as unknown as { kit: unknown; frame(): void; requestRender(): void };
      e.kit = { software };
      e.frame = vi.fn();
      on.get('beforeunload')!();
      e.requestRender();
      await vi.advanceTimersByTimeAsync(1000);
      const soon = vi.mocked(e.frame).mock.calls.length;
      await vi.advanceTimersByTimeAsync(1500);
      return [soon, vi.mocked(e.frame).mock.calls.length];
    };
    expect(await frames('per draw')).toEqual([0, 1]);
    expect(await frames(null)).toEqual([1, 1]);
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
