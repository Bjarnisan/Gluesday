/** The long folds of a piece glued down wet (shape/wet.ts): there only when it was wet, inside the piece, few, low, and the same every time. */
import { describe, expect, it } from 'vitest';
import type { BuiltPiece } from '../../build/types';
import { longFolds } from '../shape/wet';

const MM = 0.4, PAD = 5;
/** A disc of paper, `r` mm: only what longFolds reads. */
function disc(r: number, seed: number): BuiltPiece {
  const W = Math.round((2 * (r + PAD)) / MM), fields = new Float32Array(4 * W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) fields[4 * (j * W + i)] = Math.min(PAD, Math.max(-PAD, r - Math.hypot((i + 0.5) * MM - r - PAD, (j + 0.5) * MM - r - PAD))) / MM;
  return { width: W, height: W, pad: PAD / MM, fields, seed, key: 'a' } as unknown as BuiltPiece;
}

describe('long folds of wet glue', () => {
  it('are none in dry paper', () => {
    expect(longFolds(disc(40, 1), MM, 0, 1, 0)).toBeNull();
  });

  it('take up a small part of the piece, stay low and run out before its edge', () => {
    const r = 40;
    let found = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const z = longFolds(disc(r, seed), MM, 0.9, 1, 0.6);
      if (!z) continue;
      found++;
      let on = 0, n = 0, most = 0;
      for (let y = 0; y <= 2 * r; y += 0.8) for (let x = 0; x <= 2 * r; x += 0.8) {
        const h = z(x + PAD, y + PAD), d = Math.hypot(x - r, y - r);
        expect(h).toBeGreaterThanOrEqual(0);
        if (d > r) continue;
        n++;
        most = Math.max(most, h);
        if (h > 0.05) on++;
      }
      expect(on / n).toBeLessThan(0.3);
      expect(most).toBeGreaterThan(0.1);
      expect(most).toBeLessThan(1.6);
      const again = longFolds(disc(r, seed), MM, 0.9, 1, 0.6)!;
      expect(again(r, r + 7)).toBe(z(r, r + 7));
    }
    expect(found).toBeGreaterThan(9);
  });
});
