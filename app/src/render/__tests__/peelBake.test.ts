import { describe, expect, it } from 'vitest';
import { bakePeelMarks, peelKey } from '../peelBake';
import type { PeelMark } from '../../model/types';

const mark = (o: Partial<PeelMark> = {}): PeelMark => ({
  x: 40, y: 30, rotation: 0.3, w: 20, h: 14, kind: 'fibre-tear', strength: 0.8, seed: 123, glue: 'pva', layerId: 'L1', skill: 0.2, ...o,
});

describe('bakePeelMarks', () => {
  it('is null for no marks, an empty list or an empty card', () => {
    expect(bakePeelMarks(undefined, 100, 70)).toBeNull();
    expect(bakePeelMarks([], 100, 70)).toBeNull();
    expect(bakePeelMarks([mark()], 0, 70)).toBeNull();
    expect(peelKey(undefined, 100, 70)).toBe('');
    expect(peelKey([], 100, 70)).toBe('');
  });

  it('is deterministic and keyed by marks + size', () => {
    const a = bakePeelMarks([mark()], 100, 70)!;
    const b = bakePeelMarks([mark()], 100, 70)!;
    expect(a.width).toBe(b.width);
    expect(a.data.length).toBe(b.data.length);
    expect(a.data.every((v, i) => v === b.data[i])).toBe(true);
    expect(peelKey([mark()], 100, 70)).toBe(peelKey([mark()], 100, 70));
    expect(peelKey([mark()], 100, 70)).not.toBe(peelKey([mark({ seed: 5 })], 100, 70));
    expect(peelKey([mark()], 100, 70)).not.toBe(peelKey([mark()], 100, 71));
  });

  it('draws inside the mark box only and leaves the rest neutral (128 = x1)', () => {
    for (const kind of ['fibre-tear', 'residue', 'scar'] as const) {
      const bk = bakePeelMarks([mark({ kind, rotation: 0, strength: 1 })], 100, 70)!;
      const at = (xmm: number, ymm: number): number[] => {
        const i = (Math.floor(ymm * bk.pxPerMm) * bk.width + Math.floor(xmm * bk.pxPerMm)) * 4;
        return [...bk.data.subarray(i, i + 4)];
      };
      expect(at(5, 5)).toEqual([128, 128, 128, 0]);
      expect(at(90, 60)).toEqual([128, 128, 128, 0]);
      let touched = 0;
      for (let i = 3; i < bk.data.length; i += 4) if (bk.data[i]) touched++;
      expect(touched).toBeGreaterThan(0);
      // nothing beyond the box plus its ragged edge: area at most ~ (w+3)*(h+3) mm
      expect(touched / (bk.pxPerMm * bk.pxPerMm)).toBeLessThan(23 * 17);
    }
  });

  it('scars come out paler, residue darker', () => {
    const lum = (kind: PeelMark['kind']): number => {
      const bk = bakePeelMarks([mark({ kind, rotation: 0, strength: 1 })], 100, 70)!;
      let s = 0, n = 0;
      for (let i = 0; i < bk.data.length; i += 4) if (bk.data[i + 3]) { s += bk.data[i + 1]; n++; }
      return s / n;
    };
    expect(lum('scar')).toBeGreaterThan(128);
    expect(lum('residue')).toBeLessThan(128);
  });

  it('caps the texture size and skips zero-strength marks', () => {
    const big = bakePeelMarks([mark()], 600, 400)!;
    expect(Math.max(big.width, big.height)).toBeLessThanOrEqual(1025);
    expect(bakePeelMarks([mark({ strength: 0 })], 100, 70)).toBeNull();
  });
});
