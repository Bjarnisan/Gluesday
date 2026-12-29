/** A zoom that glides shows something new with every screen frame, not with every second one (NFR-194). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '../../model/factory';
import { Engine } from '../Engine';

describe('the pictures of a gliding zoom', () => {
  let turn: ((t: number) => void)[] = [];
  beforeEach(() => {
    turn = [];
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => turn.push(cb));
    vi.stubGlobal('window', { devicePixelRatio: 1 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  /** A screen frame, as a browser has it: what is asked for meanwhile comes with the next one. */
  const screenFrame = (): void => {
    const now = turn;
    turn = [];
    now.forEach((f) => f(performance.now()));
    vi.advanceTimersByTime(16);
  };

  function card() {
    const e = new Engine(), drawn: number[] = [], at = e as unknown as { renderer: unknown; canvas: unknown; view: { zoom: number } };
    at.renderer = { render: () => ({ texture: null, width: 1, height: 1 }), present: () => drawn.push(at.view.zoom), gc: () => {}, settle: () => false, dispose: () => {} };
    at.canvas = { clientWidth: 400, clientHeight: 300, width: 400, height: 300 };
    e.setProject(createProject());
    for (let i = 0; i < 200; i++) screenFrame();
    drawn.length = 0;
    return { e, drawn };
  }

  /** The glide of the wheel (ui/viewport/viewActions.ts): a step in every screen frame, asked for in its own turn. */
  function glide(e: Engine, from: number, to: number, steps: number): void {
    let i = 0, going = true;
    e.landing = () => (going ? { zoom: to, panX: 0, panY: 0 } : null);
    const step = (): void => {
      i++;
      if (i === steps) going = false;
      else requestAnimationFrame(step);
      e.setView({ zoom: from + ((to - from) * i) / steps });
    };
    requestAnimationFrame(step);
  }

  it('one for every step, but for the first that waits for its frame', () => {
    const { e, drawn } = card();
    glide(e, 0.4, 0.6, 20);
    for (let i = 0; i < 25; i++) screenFrame();
    expect(drawn.length).toBeGreaterThanOrEqual(19);
    expect(new Set(drawn).size).toBe(drawn.length);
    expect(drawn[drawn.length - 1]).toBeCloseTo(0.6, 9);
  });

  it('none after it has landed, and none while a glide stands still', () => {
    const { e, drawn } = card();
    glide(e, 0.4, 0.6, 5);
    for (let i = 0; i < 8; i++) screenFrame();
    const n = drawn.length;
    e.landing = () => ({ zoom: 0.9, panX: 0, panY: 0 }); // (says so, and does not move)
    for (let i = 0; i < 5; i++) screenFrame();
    expect(drawn.length).toBe(n);
  });
});
