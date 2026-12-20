import { describe, expect, it } from 'vitest';
import { STYLES } from '../../../model/styles';
import { FLAT_DEPTH_BELOW, heightSectionLevel, isDepthStyle } from '../heightLevel';

describe('Height section level (owner answer interface-height-simple)', () => {
  it('is Simple on a depth style and All settings on a flat one, decided by the style alone', () => {
    expect(heightSectionLevel({ depthScale: FLAT_DEPTH_BELOW })).toBe('simple');
    expect(heightSectionLevel({ depthScale: 3 })).toBe('simple');
    expect(heightSectionLevel({ depthScale: FLAT_DEPTH_BELOW - 0.01 })).toBe('all');
    expect(isDepthStyle({ depthScale: 0.25 })).toBe(false);
  });

  it('the 2.5D diorama style shows Height in Simple, the flat cut-and-glue default does not', () => {
    const by = (id: string) => STYLES.find((s) => s.id === id)!;
    expect(heightSectionLevel(by('diorama'))).toBe('simple');
    expect(heightSectionLevel(by('cutglue'))).toBe('all');
  });
});
