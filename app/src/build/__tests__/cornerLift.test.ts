/** A corner that comes up now and then (docs/research/REALISM_GAPS.md G7): rare, small, by skill and glue. */
import { describe, expect, it } from 'vitest';
import { cornerHeightAt, cornerLifts, outlineCorners } from '../cornerLift';
import { getPaperType } from '../../model/papers';
import type { GlueTypeId, PieceLook } from '../../model/types';
import type { Ring } from '../types';

const MM = 12;
const rect = (w: number, h: number): Ring => [[0, 0], [w * MM, 0], [w * MM, h * MM], [0, h * MM]];
const look = (skill: number, type: GlueTypeId = 'glue-stick', lift = 0.06): PieceLook => ({
  cut: { tool: 'scissors', skill, marginMm: 1, marginFill: 'paper', fillHoles: true, roughness: 0.1, seed: 1 },
  paper: { type: 'cardstock', tint: null, printMode: 'none', halftoneLpi: 150, wrinkle: 0, aging: 0 },
  glue: { type, amount: 0.5, mess: 0.05, lift },
});
const card = getPaperType('cardstock');
const bare = () => 0;
const N = 600;
const pieces = (l: PieceLook, glue = bare) => Array.from({ length: N }, (_, i) => cornerLifts([rect(50, 40)], l, card, i * 7919 + 1, MM, glue));
const share = (l: PieceLook, glue = bare) => pieces(l, glue).filter((c) => c.length > 0).length / N;

describe('corner lifts', () => {
  it('never at God-like, and never with the slider at 0, foam pads or taped corners', () => {
    expect(share(look(1))).toBe(0);
    expect(share(look(0.5, 'glue-stick', 0))).toBe(0);
    expect(share(look(0, 'foam-pads'))).toBe(0);
    expect(share(look(0, 'tape-corners'))).toBe(0);
  });

  it('rarer with skill; on a minority of pieces at Weekend crafter', () => {
    const s = [0, 0.25, 0.5, 0.75].map((k) => share(look(k)));
    for (let i = 1; i < s.length; i++) expect(s[i], `level ${i}`).toBeLessThan(s[i - 1]);
    expect(s[2]).toBeGreaterThan(0.05);
    expect(s[2]).toBeLessThan(0.35);
  });

  it('spray holds better than a glue stick, and glue that reached the corner holds it', () => {
    expect(share(look(0.25, 'spray'))).toBeLessThan(share(look(0.25)));
    expect(share(look(0.25), () => 1)).toBeLessThan(share(look(0.25)));
  });

  it('is small: at most two corners, at most 0.8 mm at Weekend crafter, over 8 to 15 mm', () => {
    for (const cs of pieces(look(0.5))) {
      expect(cs.length).toBeLessThanOrEqual(2);
      for (const c of cs) {
        expect(c.heightMm).toBeGreaterThan(0.1);
        expect(c.heightMm).toBeLessThanOrEqual(0.8);
        expect(c.reachMm).toBeGreaterThanOrEqual(8);
        expect(c.reachMm).toBeLessThanOrEqual(15);
        expect(cornerHeightAt(c, c.tip[0], c.tip[1], MM, card.stiffness)).toBeCloseTo(c.heightMm, 9);
        expect(cornerHeightAt(c, 25 * MM, 20 * MM, MM, card.stiffness)).toBe(0);
      }
    }
  });

  it('the same corner comes up at another build scale', () => {
    for (let i = 0; i < 200; i++) {
      const a = cornerLifts([rect(50, 40)], look(0), card, i, MM, bare);
      const b = cornerLifts([rect(50, 40).map(([x, y]) => [x * 2, y * 2] as [number, number])], look(0), card, i, 2 * MM, bare);
      expect(b.length).toBe(a.length);
      a.forEach((c, k) => {
        expect(b[k].heightMm).toBeCloseTo(c.heightMm, 6);
        expect(Math.abs(b[k].tip[0] / 2 - c.tip[0])).toBeLessThan(0.01 * MM);
        expect(Math.abs(b[k].tip[1] / 2 - c.tip[1])).toBeLessThan(0.01 * MM);
      });
    }
  });

  it('sees the four corners of a rectangle, either way round, and none on a circle', () => {
    expect(outlineCorners(rect(50, 40), 4 * MM)).toHaveLength(4);
    expect(outlineCorners([...rect(50, 40)].reverse(), 4 * MM)).toHaveLength(4);
    const circle: Ring = Array.from({ length: 90 }, (_, i) => [300 + 300 * Math.cos((i * Math.PI) / 45), 300 + 300 * Math.sin((i * Math.PI) / 45)]);
    expect(outlineCorners(circle, 4 * MM)).toHaveLength(0);
  });
});
