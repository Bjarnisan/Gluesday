/**
 * Stacked shadows of one lamp (shaders/shadow.ts): one lamp cannot be blocked twice. The shader's combine law, mirrored, plus the
 * places that must keep the height buffer's G and B (what is left of the two shadow lamps) in step with it.
 */
import { describe, expect, it } from 'vitest';
import { SHADOW_FS } from '../shaders/shadow';
import { HEIGHT_FS } from '../shaders/piece';
import { TABLE_LIT_FS } from '../shaders/surface';

/** What is left of the lamp after a caster with coverage s and full-shadow level floor (mirror of Tn in SHADOW_FS). */
const left = (to: number, s: number, floor: number, thru = false): number => to - s * (thru ? to * (1 - floor) : Math.max(to - floor, 0));

describe('stacked shadows of one lamp', () => {
  it('the shader has this law', () => {
    expect(SHADOW_FS).toContain('vec3(To.x) - s * (u_thru > 0.5 ? To.x * (vec3(1.0) - floorT) : max(vec3(To.x) - floorT, vec3(0.0)))');
  });

  it('a second full shadow takes nothing more: the strongest blocker wins, in any order', () => {
    const outline = left(1, 1, 0.12);
    expect(outline).toBeCloseTo(0.12, 9);
    expect(left(outline, 1, 0.12)).toBeCloseTo(0.12, 9);   // the letter on the outline
    expect(left(outline, 1, 0.2)).toBeCloseTo(0.12, 9);    // a weaker blocker
    expect(left(left(1, 1, 0.2), 1, 0.12)).toBeCloseTo(0.12, 9);
  });

  it('on a lit surface it is the single shadow of before', () => {
    for (const s of [0, 0.3, 0.7, 1]) expect(left(1, s, 0.1)).toBeCloseTo(1 - 0.9 * s, 9);
  });

  it('soft edges that cross are never lighter than either one, never below full shadow, and continuous', () => {
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const a = left(1, i / 100, 0.1), b = left(1, 1 - i / 100, 0.1);
      const t = left(a, 1 - i / 100, 0.1);
      expect(t).toBeLessThanOrEqual(Math.min(a, b) + 1e-9);
      expect(t).toBeGreaterThanOrEqual(0.1 - 1e-9);
      if (prev >= 0) expect(Math.abs(t - prev)).toBeLessThan(0.02);
      prev = t;
    }
  });

  it('tissue and vellum still darken in steps', () => {
    expect(left(left(1, 1, 0.5, true), 1, 0.5, true)).toBeCloseTo(0.25, 9);
  });

  it('a new surface gets all of both lamps; the table keeps what the card leaves', () => {
    expect(HEIGHT_FS).toContain('vec4(h * a, a, a, a)');
    expect(TABLE_LIT_FS).toContain('vec4(1.0, 1.0 - a, 1.0 - b, 1.0)');
  });
});
