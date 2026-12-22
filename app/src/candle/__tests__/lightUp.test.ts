import { describe, expect, it } from 'vitest';
import { createCraftLayer } from '../../craftbox/model';
import { createProject } from '../../model/factory';
import { LIGHT_UP, lightingAt, lightsUp } from '../film';

describe('the film of the candle being lit', () => {
  it('is made only for a card with pin holes that show', () => {
    const p = createProject();
    const pins = createCraftLayer('pins', 0, 0, { holes: [0, 0, 5] });
    expect(lightsUp(p)).toBe(false);
    expect(lightsUp({ ...p, layers: [pins] })).toBe(true);
    expect(lightsUp({ ...p, layers: [{ ...pins, visible: false }] })).toBe(false);
  });

  it('starts by day, then the flame comes up and stays', () => {
    expect(lightingAt(0).day).toBe(1);
    expect(lightingAt(LIGHT_UP.day + 0.05).flame.k).toBeLessThan(0.2);
    for (const t of [LIGHT_UP.day + LIGHT_UP.rise, LIGHT_UP.day + LIGHT_UP.rise + LIGHT_UP.burn - 0.1]) {
      expect(lightingAt(t).day).toBe(0);
      expect(lightingAt(t).flame.k).toBeGreaterThan(0.85);
    }
  });
});
