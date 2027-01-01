import { describe, expect, it } from 'vitest';
import { cracksAlong, FAINT_MM, harmOf, nearBits, type Torn } from '../cracks';
import { straightened, type CreaseLine } from '../lines';

const W = 60, H = 40, PX = 10;
/** Shares of the sheet that show bare paper, inside `box` (mm); with `rim` FAINT_MM also what is only paler. */
function bare(creases: Torn[], box = [0, 0, W, H], seed = 1, rim = 0, area?: number): number {
  const d = new Float32Array(W * H * PX * PX).fill(4);
  nearBits(cracksAlong(creases, seed, area), W * PX, H * PX, PX, PX, (at, v) => { if (v < d[at]) d[at] = v; });
  let n = 0;
  for (let y = box[1] * PX; y < box[3] * PX; y++) for (let x = box[0] * PX; x < box[2] * PX; x++) if (d[y * W * PX + x] < rim) n++;
  return n / ((box[2] - box[0]) * (box[3] - box[1]) * PX * PX);
}
/** The same over 12 sheets: no two creases crack alike. */
const usually = (creases: Torn[], box?: number[], rim?: number, area?: number): number => Array.from({ length: 12 }, (_, i) => bare(creases, box, i + 1, rim, area)).reduce((a, b) => a + b, 0) / 12;
const crease = (harm: number, y = 20): Torn => ({ pts: Array.from({ length: 17 }, (_, i) => [6 + 3 * i, y]), harm: Array.from({ length: 17 }, () => harm) });

describe('how print cracks along a crease', () => {
  it('the sharper the bend, the more; hardly bent paper keeps its print, and an inward bend shows less', () => {
    expect(harmOf(0.4)).toBe(0);
    expect(harmOf(1.2)).toBeGreaterThan(0.25);
    expect(harmOf(-1.2)).toBeLessThan(harmOf(1.2));
    expect(bare([crease(0)])).toBe(0);
    // (a weak one is only a paler line)
    const [weak, sharp] = [usually([crease(0.35)]), usually([crease(1)])];
    expect(usually([crease(0.35)], undefined, FAINT_MM)).toBeGreaterThan(2 * weak + 1e-4);
    expect(sharp).toBeGreaterThan(3 * weak);
  });
  it('is a hair: 48 mm of the sharpest crease show a line some 0.2 to 0.4 mm wide, close to it', () => {
    const mm2 = bare([crease(1)], [0, 18, W, 22]) * W * 4;
    expect(mm2 / 48).toBeGreaterThan(0.15);
    expect(mm2 / 48).toBeLessThan(0.45);
  });
  it('is worst where creases meet', () => {
    const star: Torn[] = [0, 1, 2].map((k) => ({ pts: [0, 1, 2, 3, 4].map((i) => [30 + 4 * i * Math.cos(k * 2.1), 20 + 4 * i * Math.sin(k * 2.1)]), harm: [0.9, 0.9, 0.9, 0.9, 0.9] }));
    let middle = 0, along = 0;
    for (let seed = 1; seed <= 12; seed++) { middle += bare(star, [28, 18, 32, 22], seed); along += bare(star, [36, 18, 40, 22], seed); }
    expect(middle).toBeGreaterThan(1.3 * along);
  });
  it('does not pile up where many creases run side by side: the sheet gives way along the ones it has', () => {
    const [one, many] = [[crease(0.6)], Array.from({ length: 12 }, (_, i) => crease(0.6, 19 + i / 6))].map((q) => usually(q, [0, 17, W, 23]));
    expect(many).toBeGreaterThan(one);
    expect(many).toBeLessThan(6 * one);
  });
  it('is the same again for the same creases', () => {
    expect([...cracksAlong([crease(0.8)])]).toEqual([...cracksAlong([crease(0.8)])]);
  });
  it('spares the short side of a facet: a crease of 3 mm shows far less than as much of a long one', () => {
    const short: Torn[] = Array.from({ length: 10 }, (_, i) => ({ pts: [[5 + 5 * i, 20], [6.5 + 5 * i, 20], [8 + 5 * i, 20]], harm: [0.8, 0.8, 0.8] }));
    const box = [0, 17, W, 23], few = usually(short, box) / 30, all = usually([crease(0.8)], box) / 48;
    expect(usually(short, box, FAINT_MM)).toBeGreaterThan(0);
    expect(few).toBeLessThan(0.5 * all);
  });
  it('where a sheet has very many folds only the worst still break: twice as many do not make twice the white', () => {
    const lots = (n: number): Torn[] => Array.from({ length: n }, (_, i) => crease(i % 3 ? 0.5 : 0.95, 1 + (38 * i) / n)), white = (n: number, area?: number): number => usually(lots(n), undefined, 0, area);
    expect(white(4, W * H)).toBeCloseTo(white(4), 6);
    const many = white(32, W * H);
    expect(many).toBeLessThan(1.3 * white(16, W * H));
    expect(many).toBeLessThan(0.7 * white(32));
  });
  it('a sheet without a crease has no cracks', () => {
    expect([...cracksAlong([])]).toEqual([]);
  });
  it('no two creases show the same', () => {
    const one = Array.from({ length: 12 }, (_, i) => bare([crease(0.8)], [0, 17, W, 23], i + 1)).sort((a, b) => a - b);
    expect(one[10]).toBeGreaterThan(1.3 * one[1]);
  });
  it('folds run along a ruler: a line that wanders half a mm is straight, one that turns keeps its corner, and lines that meet still meet', () => {
    const line = (pts: [number, number][], ids: number[], s = 1): CreaseLine => ({ pts, ids, s, mountain: true });
    const [long, side] = straightened([
      line([[0, 0], [3, 0.5], [6, -0.4], [9, 0.5], [12, 0], [15, 3], [18, 6]], [0, 1, 2, 3, 4, 5, 6]),
      line([[6, -6], [6.3, -3], [6, -0.4]], [7, 8, 2], 0.5),
    ]);
    for (const k of [1, 2, 3]) expect(Math.abs(long.pts[k][1])).toBeLessThan(0.05);
    expect(long.pts[4]).toEqual([12, 0]);
    expect(long.pts[6]).toEqual([18, 6]);
    expect(side.pts[2]).toEqual(long.pts[2]);
  });
});
