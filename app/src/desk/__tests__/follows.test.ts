/** What falls on the desk may be seen one picture after the card; what leaves it may not (desk/ui/follows.ts). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '../../model/types';
import { afterTheCut, deskMayFollow, MOST_MS, onlyLeftovers, REST_MS } from '../ui/follows';

const card = (id: string, events: string[], tidy = 0): Pick<Project, 'id' | 'desk'> => ({ id, desk: { events: events.map((e) => ({ id: e })), tidy } as never });

it('offcuts that fall, or that changed with their piece, may come a picture later', () => {
  expect(deskMayFollow(card('a', ['s1']), card('a', ['s1', 's2', 's3']))).toBe(true);
  expect(deskMayFollow(card('a', ['s1']), card('a', ['s1']))).toBe(true);
  expect(deskMayFollow({ id: 'a' } as never, card('a', ['s1']))).toBe(true);
});
it('a scrap that goes back on the card, a tidy-up, a desk swept clean and another card come at once', () => {
  expect(deskMayFollow(card('a', ['s1', 's2']), card('a', ['s1']))).toBe(false);
  expect(deskMayFollow(card('a', ['s1', 's2']), card('a', ['s1', 's3', 's4']))).toBe(false);
  expect(deskMayFollow(card('a', ['s1']), card('a', ['s1'], 1))).toBe(false);
  expect(deskMayFollow(card('a', ['s1']), { id: 'a' } as never)).toBe(false);
  expect(deskMayFollow(card('a', ['s1']), card('b', ['s1', 's2']))).toBe(false);
});

it('only what a piece leaves behind that is still on the card may wait for its cut', () => {
  const at = (on: string[], events: [string, string, string?][]) => ({ id: 'a', layers: on.map((id) => ({ id })), desk: { events: events.map(([id, k, of]) => ({ id, k, of })) } }) as never;
  const was = at(['word'], [['s1', 'cut', 'word']]), fell = (on: string[], ...more: [string, string, string?][]) => onlyLeftovers(was, at(on, [['s1', 'cut', 'word'], ...more]));
  // a letter more: the word as it was, and the offcuts of the new one
  expect(fell(['word'], ['s2', 'discard', 'word'], ['s3', 'cut', 'word'])).toBe(true);
  // thrown away, a wad of tape, glitter that missed: nothing is being cut that they could wait for
  expect(fell([], ['s2', 'discard', 'word'])).toBe(false);
  expect(fell(['word'], ['s2', 'tape', 't'])).toBe(false);
  expect(fell(['word'], ['s2', 'cut', 'word'], ['s3', 'specks'])).toBe(false);
  expect(fell(['word'])).toBe(false);
});

describe('what was left over of a cut', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 16));
    vi.stubGlobal('cancelAnimationFrame', (n: ReturnType<typeof setTimeout>) => clearTimeout(n));
    // (its message arrives with the next timer here)
    vi.stubGlobal('MessageChannel', class { port1 = { onmessage: null as (() => void) | null, close: () => {} }; port2 = { postMessage: () => void setTimeout(() => this.port1.onmessage?.(), 0) }; });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const start = (building: boolean) => {
    const s = { building, key: performance.now() }, fell = vi.fn();
    return { s, fell, stop: afterTheCut({ building: () => s.building, handRestsFor: () => performance.now() - s.key })(fell) };
  };

  it('falls when the piece is cut and the hand rests, not in the middle of the next letter', () => {
    const { s, fell } = start(true);
    vi.advanceTimersByTime(700);
    s.building = false;
    // typed on, a key every quarter of a second, each cut in no time
    for (let i = 0; i < 6; i++) (s.key = performance.now()), vi.advanceTimersByTime(250);
    expect(fell).not.toHaveBeenCalled();
    vi.advanceTimersByTime(REST_MS);
    expect(fell).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(fell).toHaveBeenCalledTimes(1);
  });
  it('the rest counts from the end of the cut: a slow one is often answered with the next letter', () => {
    const { s, fell } = start(true);
    vi.advanceTimersByTime(2000);
    s.building = false;
    vi.advanceTimersByTime(REST_MS - 70);
    expect(fell).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(fell).toHaveBeenCalledTimes(1);
  });
  it('falls one picture later when nothing is cut, and in the end also for a hand that never rests', () => {
    const quick = start(false);
    vi.advanceTimersByTime(40);
    expect(quick.fell).toHaveBeenCalledTimes(1);
    const { s, fell } = start(true);
    for (let t = 0; t < MOST_MS + 200; t += 100) (s.key = performance.now()), vi.advanceTimersByTime(100);
    expect(fell).toHaveBeenCalledTimes(1);
  });
  it('called off it does not fall, and nothing goes on looking', () => {
    const { s, fell, stop } = start(true);
    vi.advanceTimersByTime(300);
    stop();
    s.building = false;
    vi.advanceTimersByTime(9000);
    expect(fell).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
