import { describe, expect, it } from 'vitest';
import { bakePeelMarks, peelKey, PEEL_MAX_SIDE } from '../peelBake';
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
      expect(at(5, 5)).toEqual([0, 0, 128, 0]);
      expect(at(90, 60)).toEqual([0, 0, 128, 0]);
      let touched = 0;
      for (let i = 0; i < bk.data.length; i += 4) if (bk.data[i] || bk.data[i + 1] || bk.data[i + 2] !== 128 || bk.data[i + 3]) touched++;
      expect(touched).toBeGreaterThan(0);
      // nothing beyond the box plus its ragged edge: area at most ~ (w+3)*(h+3) mm
      expect(touched / (bk.pxPerMm * bk.pxPerMm)).toBeLessThan(23 * 17);
    }
  });

  const mean = (m: Partial<PeelMark>, channel: number): number => {
    const bk = bakePeelMarks([mark({ rotation: 0, strength: 0.8, ...m })], 100, 70)!;
    let s = 0;
    for (let i = channel; i < bk.data.length; i += 4) s += bk.data[i];
    return s / (bk.pxPerMm * bk.pxPerMm);
  };

  it('a fibre tear shows torn pulp, a dry residue only stain', () => {
    expect(mean({ kind: 'fibre-tear' }, 0)).toBeGreaterThan(100 * mean({ kind: 'residue', glue: 'glue-stick' }, 0));
    expect(mean({ kind: 'residue', glue: 'glue-stick' }, 1)).toBeGreaterThan(0);
  });

  it('draws each glue its own way, and more strength leaves more', () => {
    const bytes = (glue: PeelMark['glue'], kind: PeelMark['kind']): string => bakePeelMarks([mark({ glue, kind })], 100, 70)!.data.join();
    const all = [
      bytes('pva', 'fibre-tear'), bytes('pva', 'scar'), bytes('glue-stick', 'residue'), bytes('rubber-cement', 'residue'),
      bytes('spray', 'residue'), bytes('hot-glue', 'residue'), bytes('foam-pads', 'scar'), bytes('tape-corners', 'scar'),
    ];
    expect(new Set(all).size).toBe(all.length);
    expect(mean({ strength: 1 }, 0)).toBeGreaterThan(mean({ strength: 0.3 }, 0));
    expect(peelKey([mark()], 100, 70)).not.toBe(peelKey([mark({ glue: 'glue-stick' })], 100, 70));
  });
  it('caps the texture size and skips zero-strength marks', () => {
    const big = bakePeelMarks([mark()], 600, 400)!;
    expect(Math.max(big.width, big.height)).toBeLessThanOrEqual(PEEL_MAX_SIDE + 1);
    expect(bakePeelMarks([mark({ strength: 0 })], 100, 70)).toBeNull();
  });
});
