/** The pulse that tells a page standing still from a crash: it beats while something could stand still, and lets a resting page sleep. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepAwake, REST_MS, stir } from '../awake';
import { pulse } from '../still';
import type { StillWord } from '../stillDb';

let said: StillWord[], stop: () => void, seen: DocumentVisibilityState, tell: Record<string, () => void>;
const beats = (): number => said.filter((w) => 'pulse' in w).length;
beforeEach(() => {
  vi.useFakeTimers();
  said = [];
  seen = 'visible';
  tell = {};
  const on = { addEventListener: (k: string, f: () => void) => void (tell[k] = f), removeEventListener: (k: string) => void delete tell[k] };
  vi.stubGlobal('document', { ...on, get visibilityState() { return seen; } });
  vi.stubGlobal('window', on);
  stop = pulse('me', (w) => said.push(w)).stop;
});
afterEach(() => {
  keepAwake(false);
  stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the pulse of a page', () => {
  it('beats at once when something begins, before that something can hold the page', () => {
    stir();
    expect(said).toEqual([{ pulse: 'me' }]);
  });

  it('says once that it rests, a little after the last work, and then nothing at all', () => {
    stir();
    vi.advanceTimersByTime(REST_MS - 500);
    expect(beats()).toBeGreaterThan(10);
    stir();
    vi.advanceTimersByTime(REST_MS - 500);
    expect(said.at(-1)).toEqual({ pulse: 'me' });
    vi.advanceTimersByTime(1000);
    expect(said.at(-1)).toEqual({ rest: 'me' });
    const n = said.length;
    // (no timer is left that would wake the page)
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(3_600_000);
    expect(said.length).toBe(n);
    stir();
    expect(said.at(-1)).toEqual({ pulse: 'me' });
  });

  it('goes on while something long is under way, however quiet', () => {
    stir();
    keepAwake(true);
    vi.advanceTimersByTime(60_000);
    expect(said.at(-1)).toEqual({ pulse: 'me' });
    keepAwake(false);
    vi.advanceTimersByTime(REST_MS + 500);
    expect(said.at(-1)).toEqual({ rest: 'me' });
  });

  it('is silent while nobody sees the page, whatever happens there', () => {
    stir();
    seen = 'hidden';
    tell.visibilitychange();
    expect(said.at(-1)).toEqual({ rest: 'me' });
    const n = said.length;
    stir();
    vi.advanceTimersByTime(10_000);
    expect(said.length).toBe(n);
    seen = 'visible';
    tell.visibilitychange();
    expect(said.at(-1)).toEqual({ pulse: 'me' });
  });
});
