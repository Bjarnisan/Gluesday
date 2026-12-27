import { describe, expect, it } from 'vitest';
import { insideRings, runsUnder } from '../onHot';

const square: [number, number][][] = [[[10, 10], [20, 10], [20, 20], [10, 20]]];
const frame: [number, number][][] = [...square, [[13, 13], [17, 13], [17, 17], [13, 17]]];

describe('does a stroke of hot glue run under a piece (glue/onHot.ts)', () => {
  it('a point is inside an outline, and not inside its hole', () => {
    expect(insideRings(square, 15, 15)).toBe(true);
    expect(insideRings(square, 25, 15)).toBe(false);
    expect(insideRings(frame, 15, 15)).toBe(false);
    expect(insideRings(frame, 11.5, 15)).toBe(true);
  });
  it('a dot under the piece, a line that crosses it between its points, and a line 5 mm beside it', () => {
    expect(runsUnder(square, [[15, 15]], 0.5)).toBe(true);
    expect(runsUnder(square, [[0, 15], [30, 15]], 0.5)).toBe(true);
    expect(runsUnder(square, [[0, 25], [30, 25]], 0.5)).toBe(false);
    expect(runsUnder(square, [[5, 5]], 0.5)).toBe(false);
    // (through the hole only: not under paper)
    expect(runsUnder(frame, [[14, 15], [16, 15]], 0.5)).toBe(false);
  });

  it('the box check gives the very same answer as testing every point (random outlines, holes, strokes in and out)', () => {
    type R = [number, number][][];
    // runsUnder as it was before the box check
    const before = (rings: R, pts: [number, number][], step: number): boolean => {
      for (let n = 0; n < pts.length; n++) {
        const [x0, y0] = pts[n];
        if (insideRings(rings, x0, y0)) return true;
        if (n + 1 >= pts.length) break;
        const [x1, y1] = pts[n + 1], parts = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step);
        for (let q = 1; q < parts; q++) if (insideRings(rings, x0 + ((x1 - x0) * q) / parts, y0 + ((y1 - y0) * q) / parts)) return true;
      }
      return false;
    };
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const blob = (cx: number, cy: number, r: number, n: number, wild: boolean): [number, number][] =>
      Array.from({ length: n }, (_, i) => {
        const a = wild ? rnd() * 6.283 : (i / n) * 6.283, d = r * (0.4 + 0.6 * rnd());
        return [cx + Math.cos(a) * d, cy + Math.sin(a) * d];
      });
    let yes = 0, no = 0;
    for (let c = 0; c < 4000; c++) {
      const cx = rnd() * 200, cy = rnd() * 200, r = 2 + rnd() * 40, kind = c % 5;
      // a blob; a frame (blob with a hole); two islands; a self-crossing outline; an axis box (strokes along its edges)
      const rings: R =
        kind === 0 ? [blob(cx, cy, r, 3 + Math.floor(rnd() * 40), false)]
        : kind === 1 ? [blob(cx, cy, r, 24, false), blob(cx, cy, r * 0.35, 12, false)]
        : kind === 2 ? [blob(cx, cy, r, 16, false), blob(cx + r * 2.5, cy, r * 0.5, 9, false)]
        : kind === 3 ? [blob(cx, cy, r, 5 + Math.floor(rnd() * 12), true)]
        : [[[cx, cy], [cx + r, cy], [cx + r, cy + r], [cx, cy + r]]];
      for (let k = 0; k < 6; k++) {
        const n = 1 + Math.floor(rnd() * 8), step = 0.1 + rnd() * 4;
        const pts: [number, number][] = Array.from({ length: n }, () => {
          // near the outline, far away, or exactly on the box's edges and corners
          const t = rnd();
          if (kind === 4 && t < 0.3) return [rnd() < 0.5 ? cx : cx + r, cy + rnd() * r];
          return t < 0.6 ? [cx + (rnd() - 0.5) * r * 3, cy + (rnd() - 0.5) * r * 3] : [rnd() * 400 - 100, rnd() * 400 - 100];
        });
        const want = before(rings, pts, step);
        if (runsUnder(rings, pts, step) !== want) throw new Error(`differs: ${JSON.stringify({ rings, pts, step, want })}`);
        if (want) yes++;
        else no++;
      }
    }
    // (both answers well represented)
    expect(Math.min(yes, no)).toBeGreaterThan(4000);
    expect(runsUnder([], [[0, 0], [10, 10]], 0.5)).toBe(false);
  });
});
