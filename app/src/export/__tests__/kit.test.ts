import { describe, expect, it } from 'vitest';
import { SHEETS, SHEET_MARGIN_MM } from '../fold';
import { KIT_LABEL_MM, kitRoom, kitScale, packKit, type KitItem } from '../kit';

const items = (n: number): KitItem[] => Array.from({ length: n }, (_, i) => ({ n: i + 1, w: 8 + ((i * 37) % 90), h: 8 + ((i * 53) % 70) }));

describe('cut-out kit sheets', () => {
  it('places every piece once, inside the printable part of the sheet, none on another', () => {
    for (const sheet of ['a4', 'letter'] as const) {
      const list = items(60);
      const { sheets, placed } = packKit(list, sheet);
      expect(placed.map((p) => p.n)).toEqual(list.map((i) => i.n));
      expect(sheets).toBeGreaterThan(1);
      const s = SHEETS[sheet];
      for (const p of placed) {
        const it = list[p.n - 1];
        expect([p.w, p.h]).toEqual(p.turned ? [it.h, it.w] : [it.w, it.h]);
        expect(p.x).toBeGreaterThanOrEqual(SHEET_MARGIN_MM - 1e-6);
        expect(p.y).toBeGreaterThanOrEqual(SHEET_MARGIN_MM - 1e-6);
        expect(p.x + p.w).toBeLessThanOrEqual(s.shortMm - SHEET_MARGIN_MM + 1e-6);
        expect(p.y + p.h + KIT_LABEL_MM).toBeLessThanOrEqual(s.longMm - SHEET_MARGIN_MM + 1e-6);
        for (const q of placed) if (q.n !== p.n && q.sheet === p.sheet) expect(p.x + p.w <= q.x + 1e-6 || q.x + q.w <= p.x + 1e-6 || p.y + p.h + KIT_LABEL_MM <= q.y + 1e-6 || q.y + q.h + KIT_LABEL_MM <= p.y + 1e-6).toBe(true);
      }
    }
  });
  it('keeps true size, and shrinks everything alike only when a piece is larger than the paper', () => {
    expect(kitScale([{ w: 127, h: 178 }], 'a4')).toBe(1);
    expect(kitScale([{ w: 260, h: 40 }], 'a4')).toBe(1); // fits standing up
    const s = kitScale([{ w: 210, h: 297 }], 'a4');
    expect(s).toBeLessThan(1);
    expect(297 * s).toBeLessThanOrEqual(kitRoom('a4').h + 1e-6);
    const big = packKit([{ n: 1, w: 210 * s, h: 297 * s }], 'a4');
    expect(big.sheets).toBe(1);
  });
  it('has no sheet when there is nothing to cut', () => {
    expect(packKit([], 'a4')).toEqual({ sheets: 0, placed: [] });
  });
});
