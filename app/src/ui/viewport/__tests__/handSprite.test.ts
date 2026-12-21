/** SKL-60/62: the cursor sprite's jitter (logic level): bounded to 1.5 px, zero at God-like, off under reduced motion. */
import { describe, expect, it } from 'vitest';
import { HAND_SPRITE_MAX_PX, handSpecForTool, handSpriteActive, handSpriteOffset } from '../handCursor';

describe('hand sprite wobble', () => {
  it('stays within +-1.5 px at every skill and time', () => {
    for (let s = 0; s <= 1; s += 0.05) for (let t = 0; t < 20; t += 0.37) {
      const o = handSpriteOffset(s, t, 7);
      expect(Math.abs(o.dx)).toBeLessThanOrEqual(HAND_SPRITE_MAX_PX);
      expect(Math.abs(o.dy)).toBeLessThanOrEqual(HAND_SPRITE_MAX_PX);
    }
  });
  it('is exactly zero at God-like and shakes at Daycare', () => {
    expect(handSpriteOffset(1, 1.234, 3)).toEqual({ dx: 0, dy: 0 });
    let peak = 0;
    for (let t = 0; t < 10; t += 0.05) peak = Math.max(peak, Math.abs(handSpriteOffset(0, t, 3).dx));
    expect(peak).toBeGreaterThan(0.5);
  });
  it('shakes less as skill rises and is deterministic', () => {
    const peak = (s: number) => { let m = 0; for (let t = 0; t < 10; t += 0.05) m = Math.max(m, Math.abs(handSpriteOffset(s, t, 3).dx)); return m; };
    expect(peak(0.25)).toBeLessThan(peak(0));
    expect(peak(0.5)).toBeLessThan(peak(0.25));
    expect(handSpriteOffset(0.2, 2, 9)).toEqual(handSpriteOffset(0.2, 2, 9));
  });
  it('is inactive under reduced motion and at God-like', () => {
    expect(handSpriteActive(0, false)).toBe(true);
    expect(handSpriteActive(0, true)).toBe(false);
    expect(handSpriteActive(1, false)).toBe(false);
  });
  it('maps viewport tools to a spec, none for others', () => {
    expect(handSpecForTool('lasso', 0)?.tool).toBe('scissors');
    expect(handSpecForTool('pan', 0)?.tool).toBe('hand');
    expect(handSpecForTool('select', 0)).toBeUndefined();
  });
});
