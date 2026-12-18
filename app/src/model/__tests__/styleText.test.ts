/**
 * The words a style shows on the Style tab: plain, no "kid", and the Kindergarten Art Time style keeps its name and
 * its stored id (only its description changed).
 */
import { describe, expect, it } from 'vitest';
import { STYLES, getStyle } from '../styles';

describe('style wording', () => {
  it('no style name or description says "kid" or "toddler"', () => {
    for (const s of STYLES) {
      expect(`${s.name} ${s.description}`, s.id).not.toMatch(/\bkids?\b|toddler/i);
    }
  });

  it('Kindergarten Art Time: same name and id, safety scissors in the description', () => {
    const s = getStyle('kindergarten');
    expect(s.id).toBe('kindergarten');
    expect(s.name).toBe('Kindergarten Art Time');
    expect(s.description).toContain('Wobbly safety scissors, far too much glue');
    expect(s.description).not.toContain('kid scissors');
  });
});
