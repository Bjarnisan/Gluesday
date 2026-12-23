import { describe, expect, it } from 'vitest';
import { makeTear, halves, upTo, frontIndex, rimBand } from '../kintsugi/tear';
import { placeSeeds, plantAt } from '../sprout/seeds';
import { barcode, barSpan, perforated, STAGES, stageAt } from '../posted/marks';
import { polygonArea, roughRect, tileNoise, noise1, phase } from '../kit/math';

const W = 105, H = 148;

describe('the tear of "Mended with gold"', () => {
  const t = makeTear(23, W, H);
  it('runs from the top edge to the bottom edge, always downward, inside the card', () => {
    expect(t.path[0][1]).toBeCloseTo(-H / 2);
    expect(t.path[t.path.length - 1][1]).toBeCloseTo(H / 2);
    for (let i = 1; i < t.path.length; i++) expect(t.path[i][1]).toBeGreaterThan(t.path[i - 1][1]);
    for (const [x] of t.path) expect(Math.abs(x)).toBeLessThanOrEqual(0.4 * W + 1e-9);
  });
  it('is the same for the same seed and different for another', () => {
    expect(makeTear(23, W, H).path).toEqual(t.path);
    expect(makeTear(24, W, H).path).not.toEqual(t.path);
  });
  it('wanders like a rip: longer than a straight cut, but not wildly', () => {
    expect(t.length).toBeGreaterThan(H * 1.05);
    expect(t.length).toBeLessThan(H * 2);
  });
  it('splits the card into two halves that cover it exactly', () => {
    const { left, right } = halves(t, W, H);
    const a = Math.abs(polygonArea(left)), b = Math.abs(polygonArea(right));
    expect(a + b).toBeCloseTo(W * H, 6);
    expect(Math.min(a, b)).toBeGreaterThan(W * H * 0.25);
  });
  it('gives the gold its length so far, and the front of the rip', () => {
    expect(upTo(t, 0)).toEqual([]);
    const half = upTo(t, t.length / 2);
    let len = 0;
    for (let i = 1; i < half.length; i++) len += Math.hypot(half[i][0] - half[i - 1][0], half[i][1] - half[i - 1][1]);
    expect(len).toBeCloseTo(t.length / 2, 6);
    expect(upTo(t, t.length * 2)).toHaveLength(t.path.length);
    expect(frontIndex(t, 0)).toBe(0);
    expect(frontIndex(t, 1)).toBe(t.path.length - 1);
    expect(frontIndex(t, 0.5)).toBeGreaterThan(0);
  });
  it('shows a wider white core on the left than on the right, on the side asked for', () => {
    const avg = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
    expect(avg(t.rimLeft)).toBeGreaterThan(avg(t.rimRight) * 2);
    const right = rimBand(t, 1, t.rimRight), left = rimBand(t, -1, t.rimLeft);
    const inner = (band: [number, number][]) => band.slice(t.path.length);
    const mid = Math.floor(t.path.length / 2);
    // the band's inner side lies to the right of the tear for side +1, to the left for -1 (roughly, at the middle)
    expect(inner(right).reverse()[mid][0]).toBeGreaterThan(t.path[mid][0] - 0.05);
    expect(inner(left).reverse()[mid][0]).toBeLessThan(t.path[mid][0] + 0.05);
  });
});

describe('the seeds of "Plant the card"', () => {
  const o = { seed: 5, w: 148, h: 105, count: 36, margin: 7, spacing: 8.5, germinate: 0.8, from: 5, to: 8.2, toLight: -2.4 };
  const seeds = placeSeeds(o);
  it('lie inside the card, apart from each other, the same each time', () => {
    expect(seeds.length).toBeGreaterThan(30);
    for (const s of seeds) {
      expect(Math.abs(s.x)).toBeLessThanOrEqual(o.w / 2 - o.margin);
      expect(Math.abs(s.y)).toBeLessThanOrEqual(o.h / 2 - o.margin);
    }
    for (let i = 0; i < seeds.length; i++) for (let j = i + 1; j < seeds.length; j++) expect(Math.hypot(seeds[i].x - seeds[j].x, seeds[i].y - seeds[j].y)).toBeGreaterThanOrEqual(o.spacing);
    expect(placeSeeds(o)).toEqual(seeds);
  });
  it('mostly germinate, not all, within the window', () => {
    const g = seeds.filter((s) => s.sprouts);
    expect(g.length / seeds.length).toBeGreaterThan(0.6);
    expect(g.length).toBeLessThan(seeds.length);
    for (const s of g) {
      expect(s.sprouts!.at).toBeGreaterThanOrEqual(o.from);
      expect(s.sprouts!.at).toBeLessThanOrEqual(o.to);
    }
  });
  it('grow in order: swell, root, shoot, then the leaves open and green; nothing shrinks', () => {
    const s = seeds.find((x) => x.sprouts)!;
    const g = s.sprouts!;
    expect(plantAt(s, 0, 3)).toMatchObject({ swell: 1, root: 0, height: 0, open: 0, leaf: 0 });
    expect(plantAt(s, g.at - 0.01, 3).root).toBe(0);
    let prev = plantAt(s, 0, 3);
    for (let t = 0; t <= 20; t += 0.1) {
      const p = plantAt(s, t, 3);
      for (const k of ['swell', 'root', 'height', 'open', 'leaf', 'green'] as const) expect(p[k]).toBeGreaterThanOrEqual(prev[k] - 1e-9);
      if (p.open > 0) expect(p.height).toBeGreaterThan(0);
      prev = p;
    }
    expect(prev.height).toBeCloseTo(g.tall, 6);
    expect(prev.open).toBe(1);
    expect(prev.capOn).toBe(false);
  });
  it('leave the ones that do not germinate as swollen seeds', () => {
    const dud = seeds.find((x) => !x.sprouts)!;
    const p = plantAt(dud, 30, 3);
    expect(p.swell).toBeGreaterThan(1);
    expect(p.height + p.root + p.leaf).toBe(0);
  });
});

describe('the marks of "Really posted"', () => {
  it('has stages in order, without overlap, each with a caption', () => {
    for (let i = 1; i < STAGES.length; i++) expect(STAGES[i].from).toBeGreaterThanOrEqual(STAGES[i - 1].to);
    for (const s of STAGES) expect(s.caption.length).toBeGreaterThan(3);
    expect(stageAt(0)).toBeNull();
    expect(stageAt(5)?.key).toBe('cancelled');
  });
  it('sprays a four-state barcode that starts and ends with a full bar and depends on the address', () => {
    const b = barcode('AB12CD-LH-2312');
    expect(b).toHaveLength(63);
    expect(b[0]).toBe(0);
    expect(b[62]).toBe(0);
    expect(new Set(b).size).toBe(4);
    expect(barcode('AB12CD-LH-2312')).toEqual(b);
    expect(barcode('ZZ9 9ZZ')).not.toEqual(b);
    const [a0, b0] = barSpan(0), [a3, b3] = barSpan(3), [a1, b1] = barSpan(1), [a2, b2] = barSpan(2);
    expect(b0 - a0).toBeGreaterThan(b1 - a1);
    expect(b1 - a1).toBeGreaterThan(b3 - a3);
    expect(a1).toBe(a0);
    expect(b2).toBe(b0);
  });
  it('bites perforations into the stamp: smaller than the plain rectangle, never outside it', () => {
    const w = 24, h = 29, p = perforated(w, h, 1.6, 0.55);
    const a = polygonArea(p);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(w * h);
    expect(a).toBeGreaterThan(w * h * 0.9);
    for (const [x, y] of p) {
      expect(Math.abs(x)).toBeLessThanOrEqual(w / 2 + 1e-9);
      expect(Math.abs(y)).toBeLessThanOrEqual(h / 2 + 1e-9);
    }
  });
});

describe('the lab kit', () => {
  it('makes tileable noise in 0..1', () => {
    const n = tileNoise(1, 64, 4, 3);
    expect(Math.min(...n)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...n)).toBeLessThanOrEqual(1);
    // the left and right columns meet (it wraps)
    let d = 0;
    for (let y = 0; y < 64; y++) d += Math.abs(n[y * 64] - n[y * 64 + 63]);
    expect(d / 64).toBeLessThan(0.05);
  });
  it('has periodic 1D noise and clamped phases', () => {
    const f = noise1(3, 16);
    expect(f(2.5)).toBeCloseTo(f(18.5), 9);
    expect(phase(-1, 0, 2)).toBe(0);
    expect(phase(1, 0, 2)).toBe(0.5);
    expect(phase(9, 0, 2)).toBe(1);
  });
  it('makes a hand-cut outline close to its rectangle', () => {
    const a = Math.abs(polygonArea(roughRect(148, 105, 1.1, 41, 0.8)));
    expect(a / (148 * 105)).toBeGreaterThan(0.97);
    expect(a / (148 * 105)).toBeLessThan(1.03);
  });
});
