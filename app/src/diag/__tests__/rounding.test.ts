import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXACT, otherThan, roundingLine, roundingSums, watchRounding } from '../rounding';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const as = (over: Partial<ReturnType<typeof roundingSums>> = {}) => ({ ...EXACT, pow: 'x', ...over });

describe('a browser that rounds otherwise', () => {
  it('is named by its functions; one that rounds exactly, and any pow, is not', () => {
    expect(roundingLine(as())).toBeNull();
    expect(roundingLine(as({ pow: 'other' }))).toBeNull();
    expect(roundingLine(as({ exp: '0', atan2: '1' }))).toMatch(/atan2, exp /);
    expect(otherThan({ sin: 'a' }, as({ sin: 'a' }))).toEqual([]);
  });

  it('one last bit of one value is enough', () => {
    const was = Math.exp, before = roundingSums().exp;
    let n = 0;
    vi.spyOn(Math, 'exp').mockImplementation((x) => { const v = was(x); return ++n === 700 ? v * (1 + 2 ** -52) : v; });
    const after = roundingSums();
    vi.restoreAllMocks();
    expect(after.exp).not.toBe(before);
    expect(otherThan({ ...roundingSums() }, after)).toEqual(['exp']);
  });

  it('is looked for once for each version, a minute after the start, and told in the log', () => {
    vi.useFakeTimers();
    const kept = new Map<string, string>(), told: string[] = [];
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    vi.stubGlobal('requestIdleCallback', undefined);
    const real = Math.sin, line = roundingLine();
    watchRounding('Edge 170', (l) => told.push(l));
    vi.advanceTimersByTime(59_000);
    expect([told, kept.size]).toEqual([[], 0]);
    vi.advanceTimersByTime(2_000);
    // (what this engine does is its own affair: it is either told or remembered)
    expect(told).toEqual(line ? [line] : []);
    expect(kept.get('gluesday.rounding')).toBe(line ? undefined : 'Edge 170');
    kept.set('gluesday.rounding', 'Edge 170');
    told.length = 0;
    watchRounding('Edge 170', (l) => told.push(l), 10);
    vi.advanceTimersByTime(100);
    expect(told).toEqual([]);
    expect(Math.sin).toBe(real);
  });
});
