/** render/util.ts helpers that mirror other areas' data (node environment). */
import { describe, expect, it } from 'vitest';
import { cutPiece } from '../../cut';
import { rasterizePiece } from '../../build/rasterize';
import { lookFor, MM, treeSource } from '../../cut/__tests__/fixtures';
import { getPaperType, PAPER_TYPES } from '../../model/papers';
import { hexToRgb, marginFillRgb } from '../util';

describe('marginFillRgb', () => {
  it('is null when the margin shows the picture', () => {
    expect(marginFillRgb('source', '#ffffff', getPaperType('printer'))).toBeNull();
    expect(marginFillRgb(undefined, '#ffffff', getPaperType('printer'))).toBeNull();
  });

  // The posterize print un-mixes this colour out of blurred albedo samples (shaders/piece.ts, pm == 7):
  // it must be exactly the fill build/rasterize.ts puts outside the subject mask.
  it('matches the margin fill the rasterizer writes into the albedo', () => {
    const P = hexToRgb('#2f8f46'); // fixtures' fill colour (headless drawFillBase: flat fill)
    const cases: { paper: string; fill: 'white' | 'paper'; tint: string | null }[] = [];
    for (const p of PAPER_TYPES) {
      cases.push({ paper: p.id, fill: 'white', tint: null }, { paper: p.id, fill: 'paper', tint: null });
    }
    cases.push({ paper: 'construction', fill: 'paper', tint: '#1d4f91' }, { paper: 'kraft', fill: 'white', tint: '#222222' });
    for (const c of cases) {
      const look = lookFor('scissors', 0.5, { marginFill: c.fill, marginMm: 1.5 });
      look.paper.type = c.paper as typeof look.paper.type;
      look.paper.tint = c.tint;
      const src = treeSource(4, look);
      const piece = rasterizePiece(src, cutPiece(src, MM), MM);
      const paper = getPaperType(look.paper.type);
      const M = marginFillRgb(c.fill, c.tint ?? paper.baseColor, paper)!;
      expect(M, c.paper).not.toBeNull();
      const d = piece.albedo.data;
      let margin = 0, edge = 0, maxErr = 0;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3] / 255;
        if (a === 1) continue;
        for (let k = 0; k < 3; k++) maxErr = Math.max(maxErr, Math.abs(d[i + k] - (M[k] + (P[k] - M[k]) * a) * 255));
        if (a === 0) margin++;
        else edge++;
      }
      expect(maxErr, `${c.paper}/${c.fill}/${c.tint}`).toBeLessThanOrEqual(1.5);
      expect(margin, c.paper).toBeGreaterThan(100);
      expect(edge, c.paper).toBeGreaterThan(10);
    }
  });
});
