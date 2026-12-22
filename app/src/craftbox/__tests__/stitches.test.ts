import { describe, expect, it } from 'vitest';
import { seamLines, sew, wordLines, type P, type SewSpec } from '../stitches';

const line: P[] = [[0, 0], [60, 0]];
const spec = (skill: number, more: Partial<SewSpec> = {}): SewSpec => ({ stitch: 'running', lines: [line], skill, seed: 7, len: 3.6, room: 40, r: 0.4, ...more });
const off = (skill: number) => Math.max(...sew(spec(skill)).holes.map((h) => Math.abs(h.y)));

describe('sewing', () => {
  it('is the same every time for the same seed', () => {
    expect(sew(spec(0.5))).toEqual(sew(spec(0.5)));
  });

  it('is perfectly even at God-like and uneven at Daycare', () => {
    expect(off(1)).toBe(0);
    const xs = sew(spec(1)).holes.map((h) => h.x);
    const gaps = xs.slice(1).map((x, i) => x - xs[i]);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1e-6);
    expect(off(0)).toBeGreaterThan(0.3);
    expect(sew(spec(1)).holes.some((h) => h.to)).toBe(false);
    expect(sew(spec(0)).holes.some((h) => h.to)).toBe(true);
    expect(sew(spec(1)).extras).toHaveLength(0);
  });

  it('keeps a word readable at Daycare: holes stay near the letters', () => {
    const lines = wordLines('JUL', 14);
    const s = sew(spec(0, { lines, room: 14, len: 2.2 }));
    const near = (x: number, y: number) => Math.min(...lines.flatMap((l) => l.slice(1).map((b, i) => {
      const a = l[i], dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
    })));
    // (the letters are 14 mm high; an over-the-i style dot stitch is 0.8 mm)
    expect(Math.max(...s.holes.map((h) => near(h.x, h.y)))).toBeLessThan(2);
  });

  it('goes to the back between stitches and knots both ends', () => {
    const s = sew(spec(1));
    // a way on the back to every stitch but the first, and two knots
    expect(s.back).toHaveLength(s.stitches.length - 1 + 2);
  });

  it('sews just inside a square, and across a thin strip', () => {
    const square: P[] = [[0, 0], [30, 0], [30, 30], [0, 30]];
    for (const l of seamLines([square], 2.2)) for (const [x, y] of l) expect(Math.min(x, y, 30 - x, 30 - y)).toBeGreaterThan(1.5);
    const strip: P[] = [[0, 0], [40, 0], [40, 1.6], [0, 1.6]];
    expect(seamLines([strip], 2.2).length).toBeGreaterThan(0);
  });
});
