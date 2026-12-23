import { describe, expect, it } from 'vitest';
import { makeGrid } from '../../../three/scene3d/heightfield';
import { creasesOf, cutKinks, kinkHeight, kinksOf, type Handled } from '../kinks';
import { gathered, laid } from '../plate';
import { YIELD } from '../yields';

const W = 148, H = 210, CARD: Handled = { box: [0, -H, W, 0], thicknessMm: 0.3, wear: 1, card: true };
const many = (o: Partial<Handled> = {}, n = 40) => Array.from({ length: n }, (_, s) => kinksOf(s * 7919, { ...CARD, ...o }));
const all = (o: Partial<Handled> = {}) => many(o).flat();
const run = <T>(g: Generator<void, T>): T => { for (;;) { const s = g.next(); if (s.done) return s.value; } };

describe('when paper keeps a bend (yields.ts)', () => {
  it('thick card sooner than thin paper, a gentle bend never, and more each time', () => {
    expect(YIELD.limit({ thicknessMm: 0.1 })).toBeGreaterThan(2 * YIELD.limit({ thicknessMm: 0.3 }));
    expect(YIELD.broken(0.05)).toBe(0);
    expect(YIELD.stays(0.1)).toBe(0);
    expect(YIELD.broken(3)).toBeGreaterThan(YIELD.broken(0.5));
    expect(YIELD.stays(3, 4)).toBeGreaterThan(YIELD.stays(3, 1));
    expect(YIELD.stays(-3)).toBe(-YIELD.stays(3));
  });
});

describe('dents and creases (kinks.ts)', () => {
  it('are the same each time, none from perfect hands, more in thin paper', () => {
    expect(kinksOf(3, CARD)).toEqual(kinksOf(3, CARD));
    expect(all({ wear: 0 })).toHaveLength(0);
    expect(all({ thicknessMm: 0.1 }).length).toBeGreaterThan(1.6 * all().length);
  });
  it('differ much in size, are steep on one side, and leave most of the sheet alone', () => {
    const long = all().filter((k) => !k.rest).map((k) => k.long).sort((a, b) => a - b), at = (q: number) => long[Math.floor(q * long.length)];
    expect(at(0.95)).toBeGreaterThan(3 * at(0.3));
    for (const k of all()) if (!k.rest) expect(Math.max(k.left, k.right)).toBeGreaterThan(1.3 * Math.min(k.left, k.right));
    let calm = 0, n = 0;
    for (const s of many({}, 12)) { const z = kinkHeight(s.filter((k) => !k.rest)); for (let y = 1; y < H; y += 3) for (let x = 1; x < W; x += 3, n++) if (Math.abs(z(x, -y)) < 0.002) calm++; }
    expect(calm / n).toBeGreaterThan(0.9);
  });
  it('a fold that the cutting left runs all the way, wanders a little, and is broken more the harder it was folded', () => {
    const fold = (strength: number, wear = 1) => cutKinks(5, [{ a: [10, -20], b: [50, -30], strength }], { thicknessMm: 0.3, wear, card: false });
    expect(fold(0.9, 0)).toHaveLength(0);
    expect(fold(0.3)[0].broken).toBeCloseTo(0.5, 6);
    expect(fold(0.95)[0].broken).toBeCloseTo(1, 6);
    const [k] = fold(0.4), z = kinkHeight([k]), off = k.at.map(([x, y]) => Math.abs((x - 10) * 10 + (y + 20) * 40) / Math.hypot(40, 10));
    expect(Math.max(...off)).toBeGreaterThan(0.05);
    expect(Math.max(...off)).toBeLessThan(0.5);
    for (const q of [0.1, 0.3, 0.5, 0.7, 0.9]) expect(Math.abs(z(...k.at[Math.round(q * (k.at.length - 1))]))).toBeCloseTo(Math.abs(k.high), 3);
    const map = creasesOf([k], 60, 40)!, at = (x: number, y: number) => map.data[4 * (Math.floor((y / 40) * map.height) * map.width + Math.floor((x / 60) * map.width))];
    expect(at(30, 25)).toBeGreaterThan(80);
    expect(at(30, 35)).toBe(0);
  });
  it('a folded corner is the corner that stands, never the one that is bent already', () => {
    let seen = 0;
    for (let skip = 0; skip < 4; skip++) for (const s of many({ skipCorner: skip }, 80)) for (const k of s) {
      if (!k.rest) continue;
      seen++;
      const z = kinkHeight([k]), up = [[0, 0], [W, 0], [0, -H], [W, -H]].map(([x, y]) => z(x, y)), c = up.indexOf(Math.max(...up));
      expect(c).not.toBe(skip);
      expect(up[c]).toBeGreaterThan(0.08);
      expect(up.filter((v) => v > 0.02)).toHaveLength(1);
      expect(Math.abs(z(W / 2, -H / 2))).toBeLessThan(1e-6);
    }
    expect(seen).toBeGreaterThan(10);
  });
  it('says where the fibres broke: on the line, and nowhere far from it', () => {
    const k = kinksOf(3 * 7919, CARD), m = creasesOf(k, W, H)!, [x, y] = k[0].at[Math.floor(k[0].at.length * k[0].peak)], i = Math.floor((x / W) * m.width), j = Math.floor((-y / H) * m.height), o = 4 * (j * m.width + i);
    expect(m.data[o]).toBeGreaterThan(0);
    expect(Math.abs(m.data[o + 3] - 127.5)).toBeLessThan(40);
    expect(m.data[o + 1]).toBe(k[0].high >= 0 ? 255 : 0);
    expect(creasesOf([], W, H)).toBeNull();
  });
});

describe('a sheet that gives way (plate.ts)', () => {
  const N = 80, cell = 0.4;
  it('laid over two edges close together it bridges them: never below, no ripple between', () => {
    const t = 0.22, low = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) low[j * N + i] = (i * cell > 12 ? t : 0) + (i * cell > 15 ? t : 0);
    const z = run(laid({ w: N, h: N, cell, low, thicknessMm: t, limit: new Float32Array(N * N).fill(YIELD.limit({ thicknessMm: t })), glue: () => 1, filmMm: 0.05 }));
    for (let k = 0; k < z.length; k++) expect(z[k]).toBeGreaterThanOrEqual(low[k] - 1e-6);
    // from the lower table to the upper step the slope rises once and falls once
    const row = Array.from({ length: N - 12 }, (_, i) => z[40 * N + i + 6]), slope = row.slice(1).map((v, i) => v - row[i]), top = Math.max(...slope);
    let turns = 0;
    for (let i = 1, way = 1, last = slope[0]; i < slope.length; i++) if (way > 0 ? slope[i] < last - 0.15 * top : slope[i] > last + 0.15 * top) { turns++; way = -way; last = slope[i]; } else last = way > 0 ? Math.max(last, slope[i]) : Math.min(last, slope[i]);
    expect(turns).toBe(1);
  });
  it('asked for a round hill it makes flat faces: most of it hardly bends, a little of it much', () => {
    const g = makeGrid(0, 0, (N - 1) * cell, (N - 1) * cell, 0, cell), bends = (z: Float32Array): number[] => {
      const o: number[] = [];
      for (let j = 4; j < g.h - 4; j++) for (let i = 4; i < g.w - 4; i++) { const k = j * g.w + i; o.push(Math.abs(z[k - 1] + z[k + 1] + z[k - g.w] + z[k + g.w] - 4 * z[k])); }
      return o.sort((a, b) => a - b);
    };
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) g.z[j * g.w + i] = 0.12 * Math.sin(i * 0.17) * Math.cos(j * 0.13 + 0.05 * i);
    const uneven = (b: number[]): number => b[Math.floor(0.98 * b.length)] / (b[Math.floor(0.5 * b.length)] + 1e-7), was = uneven(bends(g.z));
    run(gathered(g, 0.3, 5));
    expect(uneven(bends(g.z))).toBeGreaterThan(2.5 * was);
  });
});
