/** How a drawn thread comes to lie (glue/strings/fall.ts), and the whole thread along the line of the hand (thread.ts). */
import { describe, expect, it } from 'vitest';
import { lay, layDown } from '../fall';
import { STEP_MM, threadAlong } from '../thread';

const all = (n: number, v: number): number[] => Array.from({ length: n }, () => v);

describe('a thread that has come to rest', () => {
  it('stands out straight by as much as a rod does: w l^4 / 8 E I at the end of a short one', () => {
    // 5 mm of a rod 0.3 mm across held level, the ground far below
    const n = 51, step = 0.1, r = 0.15, z = lay(step, all(n, r), all(n, 0), all(n, 1), all(n, -100), 0, 0), l = (n - 1) * step;
    const sag = (946e-9 * 9.81 * Math.PI * r * r * l ** 4) / (8 * ((15 * Math.PI * r ** 4) / 4));
    expect(-z[n - 1] / sag).toBeGreaterThan(0.85); expect(-z[n - 1] / sag).toBeLessThan(1.1);
  });
  it('lies on the ground and never in it', () => {
    const n = 81, floor = Array.from({ length: n }, (_, i) => (i > 40 && i < 60 ? 0.3 : 0)), r = all(n, 0.04), z = lay(0.5, r, all(n, 0), all(n, 1), floor, 0.8, 0.2);
    let touches = 0;
    for (let i = 1; i < n; i++) { expect(z[i]).toBeGreaterThanOrEqual(floor[i] + r[i] - 1e-9); if (z[i] < floor[i] + r[i] + 0.003) touches++; }
    expect(touches).toBeGreaterThan(3);
    // it hangs down from the edge of the paper, it does not step down with it
    expect(z[61]).toBeGreaterThan(0.2); expect(z[80]).toBeLessThan(0.2);
  });
  it('goes down with a corner of paper that stands up, not on into the air', () => {
    // 3 mm up over 3 mm, then the edge
    const n = 61, floor = Array.from({ length: n }, (_, i) => (i > 4 && i <= 10 ? (i - 4) * 0.5 : 0)), r = all(n, 0.06), args = [0.5, r, all(n, 0), all(n, 1), floor, 0.1, 0.1] as const;
    expect(Math.max(...lay(...args))).toBeGreaterThan(5);
    const z = layDown(...args);
    expect(Math.max(...z)).toBeLessThan(4.7);
    for (let i = 26; i < n; i++) expect(z[i]).toBeLessThan(1.7);
    for (let i = 1; i < n; i++) expect(z[i]).toBeGreaterThanOrEqual(floor[i] + r[i] - 1e-9);
    // (where nothing stands up it is the same)
    expect(layDown(0.5, r, all(n, 0), all(n, 1), all(n, 0), 0.5, 0.2)).toEqual(lay(0.5, r, all(n, 0), all(n, 1), all(n, 0), 0.5, 0.2));
  });
  it('touches here and hangs there where it froze bent', () => {
    const n = 81, z = lay(0.5, all(n, 0.04), Array.from({ length: n }, (_, i) => 0.03 * Math.sin(i / 5)), all(n, 1), all(n, 0), 0.5, 0);
    const up = Array.from(z).slice(20).filter((v) => v > 0.08).length;
    expect(up).toBeGreaterThan(5); expect(up).toBeLessThan(56);
  });
});

describe('a thread along the line of the hand', () => {
  const line = Array.from({ length: 26 }, (_, i): [number, number] => [i, 0]);
  it('goes as far as the hand did, a hair all the way, and runs out to a point', () => {
    for (let seed = 1; seed < 7; seed++) {
      const t = threadAlong(line, seed, 0.1)!;
      const n = 25 / STEP_MM + 1;
      expect(t.pts.length).toBe(n);
      for (const v of [t.r, t.bent, t.firm]) expect(v.length).toBe(n);
      for (const v of t.r.slice(0, n - 10)) { expect(2 * v).toBeGreaterThanOrEqual(0.0799); expect(2 * v).toBeLessThanOrEqual(0.1501); }
      expect(2 * t.r[n - 1]).toBeLessThan(0.035);
      for (let i = n - 9; i < n; i++) expect(t.r[i]).toBeLessThan(1.35 * t.r[i - 1]);
      // (its line is the hand's until the tail curls)
      expect(t.pts[10 / STEP_MM]).toEqual([10, 0]);
      expect(threadAlong(line, seed, 0.1)).toEqual(t);
    }
  });
  it('is none where there is no room for one', () => expect(threadAlong([[0, 0], [1.5, 0]], 1, 0.1)).toBeNull());
});
