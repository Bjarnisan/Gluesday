import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../model/types';
import {
  area,
  boxDownsample,
  chaikin,
  convexHull,
  distanceToSeeds,
  hasSelfIntersections,
  LoopFbm,
  LoopNoise,
  marchingSquares,
  nearestSeed,
  pointInRings,
  rasterizeCoverage,
  rasterizeInside,
  rdp,
  removeSelfIntersections,
  resample,
  sdfFromCoverage,
  segmentIntersection,
  signedArea,
  smoothRing,
  turningAngles,
} from '..';
import { fbm2D, fbmAt } from '../noise';
import { mulberry32 } from '../../util/random';

function circle(cx: number, cy: number, r: number, n = 256): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}

describe('distance transforms', () => {
  it('EDT matches brute force', () => {
    const w = 37, h = 29;
    const rnd = mulberry32(5);
    const seed = new Uint8Array(w * h);
    const pts: [number, number][] = [];
    for (let i = 0; i < 12; i++) {
      const x = Math.floor(rnd() * w), y = Math.floor(rnd() * h);
      seed[y * w + x] = 1;
      pts.push([x, y]);
    }
    const d = distanceToSeeds(seed, w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let best = Infinity;
        for (const [px, py] of pts) best = Math.min(best, Math.hypot(px - x, py - y));
        expect(d[y * w + x]).toBeCloseTo(best, 4);
      }
  });

  it('nearest seed matches brute force distance', () => {
    const w = 41, h = 33;
    const rnd = mulberry32(9);
    const seed = new Uint8Array(w * h);
    const pts: [number, number][] = [];
    for (let i = 0; i < 15; i++) {
      const x = Math.floor(rnd() * w), y = Math.floor(rnd() * h);
      seed[y * w + x] = 1;
      pts.push([x, y]);
    }
    const ns = nearestSeed(seed, w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let best = Infinity;
        for (const [px, py] of pts) best = Math.min(best, Math.hypot(px - x, py - y));
        const s = ns[y * w + x];
        expect(s).toBeGreaterThanOrEqual(0);
        const sx = s % w, sy = Math.floor(s / w);
        expect(seed[s]).toBe(1);
        expect(Math.hypot(sx - x, sy - y)).toBeCloseTo(best, 6);
      }
  });

  it('SDF from AA coverage of a disc is accurate', () => {
    const w = 128, h = 128, r = 40;
    const cov = rasterizeCoverage([circle(64, 64, r, 512)], w, h);
    const sdf = sdfFromCoverage(cov, w, h);
    let maxErr = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const true_ = r - Math.hypot(x + 0.5 - 64, y + 0.5 - 64);
        if (Math.abs(true_) < 20) maxErr = Math.max(maxErr, Math.abs(sdf[y * w + x] - true_));
      }
    expect(maxErr).toBeLessThan(0.75);
  });
});

describe('rasterization', () => {
  it('AA coverage integrates to the polygon area (with a hole)', () => {
    const outer = circle(50, 50, 30, 300);
    const hole = circle(50, 50, 12, 200).reverse();
    const cov = rasterizeCoverage([outer, hole], 100, 100);
    let s = 0;
    for (const v of cov) s += v;
    const expected = area(outer) - area(hole);
    expect(Math.abs(s - expected) / expected).toBeLessThan(1e-3);
  });

  it('coverage handles shapes crossing the left/right borders', () => {
    const sq: Vec2[] = [[-10, 5], [15, 5], [15, 15], [-10, 15]];
    const cov = rasterizeCoverage([sq], 20, 20);
    let s = 0;
    for (const v of cov) s += v;
    expect(s).toBeCloseTo(15 * 10, 3);
  });

  it('pixel-centre inside test matches point-in-polygon', () => {
    const star: Vec2[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, r = i % 2 ? 12 : 30;
      star.push([40 + Math.cos(a) * r, 40 + Math.sin(a) * r]);
    }
    const hole = circle(40, 40, 6, 40);
    const inside = rasterizeInside([star, hole], 80, 80);
    for (let y = 0; y < 80; y++)
      for (let x = 0; x < 80; x++) expect(inside[y * 80 + x]).toBe(pointInRings(x + 0.5, y + 0.5, [star, hole]) ? 1 : 0);
  });

  it('box downsample averages', () => {
    const m = new Uint8Array(16).fill(255);
    const g = boxDownsample(m, 4, 4, 2, -1, -1, 3, 3);
    expect(g[0]).toBeCloseTo(0.25);
    expect(g[4]).toBeCloseTo(1);
  });
});

describe('contours', () => {
  it('contour of a rasterized disc is within 1% area and oriented outer-positive', () => {
    const w = 200, h = 200, r = 70;
    const cov = rasterizeCoverage([circle(100, 100, r, 720)], w, h);
    const rings = marchingSquares(cov, w, h, 0.5);
    expect(rings.length).toBe(1);
    const a = signedArea(rings[0]);
    expect(a).toBeGreaterThan(0);
    expect(Math.abs(a - Math.PI * r * r) / (Math.PI * r * r)).toBeLessThan(0.01);
    expect(hasSelfIntersections(rings[0])).toBe(false);
  });

  it('annulus gives an outer ring and a negative hole', () => {
    const w = 120, h = 120;
    const cov = rasterizeCoverage([circle(60, 60, 50), circle(60, 60, 20).reverse()], w, h);
    const rings = marchingSquares(cov, w, h, 0.5);
    expect(rings.length).toBe(2);
    const areas = rings.map(signedArea).sort((x, y) => x - y);
    expect(areas[0]).toBeLessThan(0);
    expect(areas[1]).toBeGreaterThan(0);
    expect(Math.abs(-areas[0] - Math.PI * 400) / (Math.PI * 400)).toBeLessThan(0.02);
  });

  it('fields touching the border still close', () => {
    const f = new Float32Array(9).fill(1);
    const rings = marchingSquares(f, 3, 3, 0.5);
    expect(rings.length).toBe(1);
    expect(signedArea(rings[0])).toBeGreaterThan(0);
  });
});

describe('polygon utilities', () => {
  it('RDP reduces a dense square to its corners', () => {
    const sq: Vec2[] = [[0, 0], [100, 0], [100, 100], [0, 100]];
    const dense = resample(sq, 1);
    const s = rdp(dense, 0.5);
    expect(s.length).toBe(4);
    expect(Math.abs(area(s) - 10000)).toBeLessThan(1);
  });

  it('resample keeps corners when asked', () => {
    const sq: Vec2[] = [[0, 0], [100, 0], [100, 100], [0, 100]];
    const r = resample(sq, 7, true, 30);
    expect(Math.abs(area(r) - 10000)).toBeLessThan(1e-6);
  });

  it('turning angles sum to 2pi for outer rings', () => {
    const c = circle(0, 0, 10, 50);
    const t = turningAngles(c);
    let s = 0;
    for (const v of t) s += v;
    expect(s).toBeCloseTo(Math.PI * 2, 6);
  });

  it('removes self intersection loops', () => {
    // square with a little twisted loop on the top edge
    const r: Vec2[] = [[0, 0], [60, 0], [50, -10], [45, 5], [100, 0], [100, 100], [0, 100]];
    expect(hasSelfIntersections(r)).toBe(true);
    const c = removeSelfIntersections(r);
    expect(hasSelfIntersections(c)).toBe(false);
    expect(area(c)).toBeGreaterThan(9800);
  });

  it('convex hull and segment intersection', () => {
    const pts: Vec2[] = [[0, 0], [10, 0], [10, 10], [0, 10], [5, 5], [3, 7]];
    const h = convexHull(pts);
    expect(h.length).toBe(4);
    expect(signedArea(h)).toBeGreaterThan(0);
    const hit = segmentIntersection([0, 0], [10, 10], [0, 10], [10, 0]);
    expect(hit!.x).toBeCloseTo(5);
    expect(segmentIntersection([0, 0], [1, 0], [0, 1], [1, 1])).toBeNull();
  });

  it('chaikin and smoothing keep rings valid', () => {
    const c = circle(0, 0, 50, 40);
    expect(hasSelfIntersections(chaikin(c, 3))).toBe(false);
    const sm = smoothRing(resample(c, 1), 3, 1);
    expect(Math.abs(area(sm) - area(c)) / area(c)).toBeLessThan(0.02);
  });
});

describe('noise', () => {
  it('fbmAt says what fbm2D says, to the last bit, in steps and in leaps', () => {
    const r = mulberry32(9);
    for (const [seed, wave, octaves, gain] of [[3, 1.6, 3, 0.5], [-7, 0.05, 4, 0.5], [4e9, 20, 1, 0.7], [0, 0.4, 2, 0.3]]) {
      const at = fbmAt(seed, wave, octaves, gain);
      let x = 0, y = 0;
      for (let i = 0; i < 4000; i++) {
        if (i % 50) (x += 0.02 * (r() - 0.3)), (y += 0.02 * (r() - 0.5));
        else (x = 400 * (r() - 0.5)), (y = 400 * (r() - 0.5));
        if (!Object.is(at(x, y), fbm2D(x, y, seed, wave, octaves, gain))) expect.fail(`at ${x} ${y}, seed ${seed}`);
      }
    }
  });
  it('loop noise is periodic and seeded', () => {
    const n = new LoopNoise(42, 100, 7);
    expect(n.at(0)).toBeCloseTo(n.at(100), 9);
    expect(n.at(13.3)).toBeCloseTo(new LoopNoise(42, 100, 7).at(13.3), 12);
    const f = new LoopFbm(3, 250, { wavelength: 20, minWavelength: 0.5, hurst: 0.7 });
    expect(f.at(-3)).toBeCloseTo(f.at(247), 9);
    let mx = 0;
    for (let s = 0; s < 250; s += 0.1) mx = Math.max(mx, Math.abs(f.at(s)));
    expect(mx).toBeGreaterThan(0.3);
    expect(mx).toBeLessThan(3);
  });
});
