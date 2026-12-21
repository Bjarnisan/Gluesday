import { describe, expect, it } from 'vitest';
import { tapeHand } from '../tapeSkill';
import { tapeLongFray, tapeOverlap, type StripFrame } from '../tapeSeam';

const strip = (cx: number, cy: number, angle: number): StripFrame => ({ cx, cy, angle, lengthMm: 40, widthMm: 12 });

describe('tape overlap seam', () => {
  it('two crossing strips overlap by width squared; apart strips by nothing', () => {
    const o = tapeOverlap(strip(0, 0, 0), strip(0, 0, Math.PI / 2), 'clear', tapeHand(0.5));
    expect(o.areaMm2).toBeCloseTo(144, 3);
    expect(o.darken).toBeGreaterThan(0);
    const far = tapeOverlap(strip(0, 0, 0), strip(100, 0, 0), 'clear', tapeHand(0.5));
    expect(far.areaMm2).toBe(0);
    expect(far.darken).toBe(0);
  });
  it('a clumsier hand leaves a stronger seam', () => {
    const a = tapeOverlap(strip(0, 0, 0), strip(0, 0, 1), 'masking', tapeHand(0));
    const b = tapeOverlap(strip(0, 0, 0), strip(0, 0, 1), 'masking', tapeHand(0.75));
    expect(a.darken).toBeGreaterThan(b.darken);
  });
});

describe('tape long-edge fray', () => {
  it('only paper tapes fray; none at God-like; more at Daycare; deterministic', () => {
    const sum = (a: Float32Array) => a.reduce((x, y) => x + y, 0);
    expect(sum(tapeLongFray('clear', 60, 3, tapeHand(0)))).toBe(0);
    expect(sum(tapeLongFray('masking', 60, 3, tapeHand(1)))).toBe(0);
    const day = tapeLongFray('masking', 60, 3, tapeHand(0));
    expect(sum(day)).toBeGreaterThan(sum(tapeLongFray('masking', 60, 3, tapeHand(0.75))));
    expect(Array.from(tapeLongFray('masking', 60, 3, tapeHand(0)))).toEqual(Array.from(day));
  });
});
