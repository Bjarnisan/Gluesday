import { describe, expect, it } from 'vitest';
import { autosavedBefore, clockTime, pieces, spanText } from '../../ui/diag/text';

describe('crash note wording', () => {
  it('"autosaved 6 seconds before that"', () => {
    expect(autosavedBefore(10_000, 16_000)).toBe('autosaved 6 seconds before that');
    expect(autosavedBefore(10_000, 10_900)).toBe('autosaved just before that');
    expect(autosavedBefore(20_000, 10_000)).toBe('autosaved just before that');
    expect(autosavedBefore(0, 61_000)).toBe('autosaved 1 minute before that');
  });

  it('spans and pieces', () => {
    expect(spanText(1000)).toBe('1 second');
    expect(spanText(150_000)).toBe('3 minutes');
    expect(spanText(3 * 3600_000)).toBe('3 hours');
    expect(spanText(4 * 86_400_000)).toBe('4 days');
    expect(pieces(1)).toBe('1 piece');
    expect(pieces(12)).toBe('12 pieces');
  });

  it('clock time today vs another day', () => {
    const now = new Date(2026, 11, 18, 22, 0).getTime();
    expect(clockTime(new Date(2026, 11, 18, 21, 42).getTime(), now)).toBe('21:42');
    expect(clockTime(new Date(2026, 11, 17, 9, 5).getTime(), now)).toMatch(/09:05$/);
  });
});
