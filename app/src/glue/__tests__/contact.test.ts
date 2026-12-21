import { describe, expect, it } from 'vitest';
import { airGapFraction, contactAreaFraction, defaultPressing, glueEvenness, glueSpreadMm } from '../contact';

const paper = { stiffness: 0.3 };

describe('contact helpers', () => {
  it('pressing and evenness rise with skill and stay in 0..1', () => {
    for (const s of [0, 0.25, 0.5, 0.75, 1]) {
      expect(defaultPressing(s)).toBeGreaterThanOrEqual(0);
      expect(defaultPressing(s)).toBeLessThanOrEqual(1);
      expect(glueEvenness(s)).toBeLessThanOrEqual(1);
    }
    expect(defaultPressing(0.9)).toBeGreaterThan(defaultPressing(0.1));
    expect(glueEvenness(0.9)).toBeGreaterThan(glueEvenness(0.1));
  });
  it('more skill or pressing gives more contact; air gap is the complement', () => {
    expect(contactAreaFraction('pva', paper, 0.9)).toBeGreaterThan(contactAreaFraction('pva', paper, 0.1));
    expect(contactAreaFraction('pva', paper, 0.5, 1)).toBeGreaterThan(contactAreaFraction('pva', paper, 0.5, 0));
    expect(contactAreaFraction('pva', paper, 0.5) + airGapFraction('pva', paper, 0.5)).toBeCloseTo(1, 10);
  });
  it('none touches nothing; dry pads touch only at the pads; stiff paper contacts less', () => {
    expect(contactAreaFraction('none', paper, 0.5)).toBe(0);
    expect(contactAreaFraction('foam-pads', paper, 1)).toBeLessThan(0.4);
    expect(contactAreaFraction('glue-stick', { stiffness: 1 }, 0.5)).toBeLessThan(contactAreaFraction('glue-stick', { stiffness: 0 }, 0.5));
  });
  it('spread: dry glues 0, wetter and clumsier spreads more, God-like 0', () => {
    expect(glueSpreadMm('hot-glue', 1, 0.2)).toBe(0);
    expect(glueSpreadMm('pva', 0.8, 0.5)).toBeGreaterThan(glueSpreadMm('glue-stick', 0.8, 0.5));
    expect(glueSpreadMm('pva', 0.8, 0.1)).toBeGreaterThan(glueSpreadMm('pva', 0.8, 0.7));
    expect(glueSpreadMm('pva', 0.8, 1)).toBe(0);
  });
  it('non-finite inputs are safe', () => {
    expect(contactAreaFraction('pva', { stiffness: NaN }, NaN)).toBeGreaterThanOrEqual(0);
  });
});
