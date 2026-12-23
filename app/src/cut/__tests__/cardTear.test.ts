import { describe, expect, it } from 'vitest';
import { area, bounds } from '../../geometry/polygon';
import type { PaperParams, PaperTypeId } from '../../model/types';
import { tearCard, type CardTearSpec } from '../cardTear';

const W = 1748, H = 1240, MM = 300 / 25.4;
const spec = (more: Partial<CardTearSpec> = {}, type: PaperTypeId = 'cardstock'): CardTearSpec => ({
  widthPx: W, heightPx: H, pxPerMm: MM, skill: 0.5, seed: 77,
  paper: { type, tint: null, printMode: 'photo', halftoneLpi: 150, wrinkle: 0, aging: 0 } as PaperParams, ...more,
});

describe('the torn edge of the card itself', () => {
  it('fills the card to its rectangle and never goes beyond it, at every level; a skilled hand stays closer', () => {
    const deep: number[] = [];
    for (const skill of [0, 0.25, 0.5, 0.75, 1]) {
      const t = tearCard(spec({ skill })), b = bounds(t.rings);
      expect(Math.min(b.minX, b.minY, W - b.maxX, H - b.maxY)).toBeCloseTo(0.1 * MM, 3);
      expect(t.front).toHaveLength(t.rings.length);
      expect(area(t.front[0])).toBeLessThan(area(t.rings[0]));
      deep.push(t.inMm);
    }
    expect(deep[3]).toBeLessThan(deep[0]);
  });

  it('is the same for the same card and another one for another card, paper or hand', () => {
    const a = tearCard(spec());
    expect(tearCard(spec())).toEqual(a);
    for (const b of [spec({ seed: 78 }), spec({ skill: 0.25 }), spec({}, 'newspaper')]) {
      const t = tearCard(b);
      expect(t.key).not.toBe(a.key);
      expect(t.rings).not.toEqual(a.rings);
    }
  });

  it('a side at the fold is never torn: the outline and the print both run straight along it', () => {
    const t = tearCard(spec({ whole: ['left'] }));
    for (const ring of [t.rings[0], t.front[0]]) {
      expect(bounds([ring]).minX).toBe(0);
      // (between the two corners nothing of the fold is missing)
      for (const [x, y] of ring) if (x > 0 && x < 0.3 * MM) expect(Math.min(y, H - y)).toBeLessThan(9 * MM);
      expect(ring.some(([x]) => x > W - 0.2 * W)).toBe(true);
    }
  });
});
