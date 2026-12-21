import { describe, expect, it } from 'vitest';
import { distToPolyline, hasSelfIntersections, signedArea, type Ring } from '../../geometry';
import { DEFAULT_STICKER, canBeSticker, normalizeSticker, stickerBacking, stickerOutline } from '../sticker';

const circle = (r: number, n = 180): Ring => Array.from({ length: n }, (_, i) => [30 + r * Math.cos((2 * Math.PI * i) / n), 30 + r * Math.sin((2 * Math.PI * i) / n)] as [number, number]);
const star = (ro: number, ri: number, k = 5): Ring =>
  Array.from({ length: 2 * k }, (_, i) => {
    const r = i % 2 ? ri : ro;
    const a = (Math.PI * i) / k - Math.PI / 2;
    return [30 + r * Math.cos(a), 30 + r * Math.sin(a)] as [number, number];
  });

function widthStats(out: Ring, src: Ring) {
  const ds = out.map((p) => distToPolyline(p[0], p[1], src, true));
  return { min: Math.min(...ds), max: Math.max(...ds) };
}

describe('stickerOutline', () => {
  it('is a border of width outlineMm around a circle', () => {
    const c = circle(10);
    const out = stickerOutline([c], 2);
    expect(out).toHaveLength(1);
    const { min, max } = widthStats(out[0]!, c);
    expect(min).toBeGreaterThan(2 - 0.15);
    expect(max).toBeLessThan(2 + 0.15);
    expect(signedArea(out[0]!)).toBeGreaterThan(0);
  });

  it('is a border of width outlineMm around a star, rounded at the points, never self-intersecting', () => {
    const s = star(14, 6);
    for (const w of [0.5, 1.5, 4]) {
      const out = stickerOutline([s], w);
      expect(out).toHaveLength(1);
      const { min, max } = widthStats(out[0]!, s);
      expect(min).toBeGreaterThan(w - 0.15);
      expect(max).toBeLessThan(w + 0.15);
      expect(hasSelfIntersections(out[0]!)).toBe(false);
    }
    // Rounded corners: the grown tip is on an arc of radius w around the tip, not a spike.
    const out = stickerOutline([s], 3)[0]!;
    const tip = s[0]!;
    const near = out.map((p) => Math.hypot(p[0] - tip[0], p[1] - tip[1])).filter((d, i) => out[i]![1] <= tip[1] - 1.0);
    expect(near.length).toBeGreaterThan(8);
    expect(Math.min(...near)).toBeGreaterThan(2.85);
    expect(Math.max(...near)).toBeLessThan(3.15);
  });

  it('is deterministic and ignores holes', () => {
    const c = circle(10);
    const hole = circle(4).reverse();
    expect(stickerOutline([c], 1.5)).toEqual(stickerOutline([c], 1.5));
    const a = stickerOutline([c, hole], 1.5);
    expect(a).toHaveLength(1);
    expect(signedArea(a[0]!)).toBeGreaterThan(Math.PI * 11 * 11 * 0.98);
  });

  it('returns nothing for an empty contour and the contour itself at 0', () => {
    expect(stickerOutline([], 2)).toEqual([]);
    const out = stickerOutline([circle(10)], 0);
    expect(out).toHaveLength(1);
    expect(Math.abs(signedArea(out[0]!))).toBeCloseTo(Math.PI * 100, -1);
  });
});

describe('stickerBacking', () => {
  it('lies one liner margin outside the die-cut', () => {
    const c = circle(10);
    const out = stickerBacking([c], { outlineMm: 2 }, 1.5);
    expect(out).toHaveLength(1);
    const { min, max } = widthStats(out[0]!, c);
    expect(min).toBeGreaterThan(3.5 - 0.15);
    expect(max).toBeLessThan(3.5 + 0.15);
  });
});

describe('normalizeSticker', () => {
  it('accepts a valid sticker and rejects bad ones', () => {
    expect(normalizeSticker(DEFAULT_STICKER)).toEqual(DEFAULT_STICKER);
    expect(normalizeSticker({ outlineMm: 0, backing: 'clear', gloss: 1 })).toEqual({ outlineMm: 0, backing: 'clear', gloss: 1 });
    expect(normalizeSticker({ outlineMm: 1, backing: 'white', gloss: 0, liner: true })).toEqual({ outlineMm: 1, backing: 'white', gloss: 0, liner: true });
    expect(normalizeSticker({ outlineMm: 1, backing: 'white', gloss: 0, liner: false })).toEqual({ outlineMm: 1, backing: 'white', gloss: 0 });
    expect(normalizeSticker({ outlineMm: 10.01, backing: 'white', gloss: 0 })).toBeUndefined();
    expect(normalizeSticker({ outlineMm: -1, backing: 'white', gloss: 0 })).toBeUndefined();
    expect(normalizeSticker({ outlineMm: Infinity, backing: 'white', gloss: 0 })).toBeUndefined();
    expect(normalizeSticker({ outlineMm: 1, backing: 'foil', gloss: 0 })).toBeUndefined();
    expect(normalizeSticker({ outlineMm: 1, backing: 'white', gloss: Number.NaN })).toBeUndefined();
    expect(normalizeSticker([])).toBeUndefined();
    expect(normalizeSticker(undefined)).toBeUndefined();
  });
  it('only image, shape and text layers can be stickers', () => {
    expect(canBeSticker('image') && canBeSticker('shape') && canBeSticker('text')).toBe(true);
    expect(canBeSticker('tape') || canBeSticker('glue') || canBeSticker('glitter')).toBe(false);
  });
});
