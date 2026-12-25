/** Grey board in a photo: its pale bits of other paper show. The other views are drawn as before. */
import { describe, expect, it } from 'vitest';
import { BITS_GLSL, paperTile } from '../../three/material/paperTiles';
import { BIT_FROM, BIT_FULL } from '../paper';
import { SURFACE_WGSL } from '../surface';

describe('the pale bits of grey board in a photo', () => {
  it('start at a less pale place of the tile than in the other views, so more of each shows', () => {
    const { pale } = paperTile('greyboard')!;
    const share = (from: number): number => pale.reduce((n, p) => n + (p > from ? 1 : 0), 0) / pale.length;
    expect(share(BIT_FROM)).toBeGreaterThan(1.1 * share(0.64));
    // (bits, not a speckled sheet)
    expect(share(BIT_FROM)).toBeLessThan(0.02);
    expect(SURFACE_WGSL).toContain(`smoothstep(${BIT_FROM}, ${BIT_FULL}, pale)`);
    expect(BITS_GLSL).toContain('smoothstep( 0.64, 0.76, pale )');
  });
  it('and a few are twice as large', () => {
    expect(SURFACE_WGSL).toContain('fn bigBitsAt');
    expect(SURFACE_WGSL).toContain('smoothstep(0.78, 0.84, big)');
  });
});
