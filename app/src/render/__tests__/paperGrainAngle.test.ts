import { describe, expect, it } from 'vitest';
import { paperGrainAngle } from '../paperGrainAngle';

describe('paperGrainAngle', () => {
  it('uses the stored piece angle when finite', () => {
    expect(paperGrainAngle({ grainAngle: 0.4 }, 1.5)).toBe(0.4);
    expect(paperGrainAngle({ grainAngle: 0 }, 1.5)).toBe(0);
  });
  it('keeps the renderer seed-derived fallback when absent or not finite', () => {
    expect(paperGrainAngle({}, 1.5)).toBe(1.5);
    expect(paperGrainAngle({ grainAngle: undefined }, 1.5)).toBe(1.5);
    expect(paperGrainAngle({ grainAngle: NaN }, 1.5)).toBe(1.5);
  });
});
