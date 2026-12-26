/** Deckle and pinking on a rectangular card: 3D paper and Ray traced show the line the flat view draws (Project.edgeSeen). */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../../model/factory';
import type { Project } from '../../../model/types';
import { rimOf } from '../rim';

const card = (edge: Project['background']['edge']): Project => {
  const p = createProject({ presetId: '5x7-portrait', dpi: 300 });
  p.background = { ...p.background, edge };
  return p;
};

describe('the cut edge of a rectangular card in the 3D views', () => {
  it('a new card has it on all four sides, a few tenths of a mm inside the rectangle', () => {
    for (const edge of ['deckle', 'pinking'] as const) {
      const rim = rimOf(card(edge))!, [ring] = rim.rings, W = 127, H = 177.8;
      const xs = ring.map((q) => q[0]), ys = ring.map((q) => q[1]);
      expect([Math.min(...xs) > 0.15, Math.max(...xs) < W - 0.15, Math.max(...ys) < -0.15, Math.min(...ys) > -H + 0.15], edge).toEqual([true, true, true, true]);
      // half way down the right side: inside the line yes, at the rectangle no
      expect(rim.inside(W - 2.5, -H / 2), edge).toBeGreaterThan(0);
      expect(rim.inside(W - 0.05, -H / 2), edge).toBeLessThan(0);
      // the line is not straight
      const right = ring.filter((q) => q[0] > W / 2 && q[1] < -20 && q[1] > -H + 20).map((q) => q[0]);
      expect(Math.max(...right) - Math.min(...right), edge).toBeGreaterThan(0.5);
    }
  });

  it('a card from before keeps the straight sheet, and so does a plain edge', () => {
    for (const edge of ['deckle', 'pinking'] as const) {
      const p = card(edge);
      delete p.edgeSeen;
      expect(rimOf(p), edge).toBeNull();
    }
    expect(rimOf(card('clean'))).toBeNull();
    expect(rimOf(card('scissors'))).toBeNull();
  });
});
