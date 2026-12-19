/**
 * The pure helpers of the pour gesture (pourPath.ts): the recipe path (at most 128 points, at least 1 mm apart), holding
 * still pours more, the counter-hash seed of an action.
 */
import { describe, expect, it } from 'vitest';
import {
  actionSeed,
  DWELL_GRACE_MS,
  DWELL_MAX_S,
  dwellAmount,
  dwellEnd,
  dwellMove,
  pathLengthMm,
  pointsToMm,
  pxToCardMm,
  simplifyPourPath,
  startDwell,
  thinPath,
  type Pt,
} from '../pourPath';
import { MAX_POUR_PATH_POINTS, POUR_AMOUNT_MAX, POUR_AMOUNT_MIN } from '../model';

const minGap = (p: Pt[]) => p.reduce((m, q, i) => (i ? Math.min(m, Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1])) : m), Infinity);

describe('units', () => {
  it('canvas px to card mm is px * 25.4 / dpi', () => {
    expect(pxToCardMm(300, 300)).toBeCloseTo(25.4, 9);
    expect(pointsToMm([[0, 0], [150, 300]], 300)).toEqual([[0, 0], [12.7, 25.4]]);
  });
});

describe('thinPath', () => {
  it('keeps the first point and the end, and nothing closer than the gap', () => {
    const raw: Pt[] = Array.from({ length: 101 }, (_, i) => [i * 0.1, 0]);
    const t = thinPath(raw);
    expect(t[0]).toEqual([0, 0]);
    expect(t[t.length - 1]).toEqual([10, 0]);
    expect(minGap(t)).toBeGreaterThanOrEqual(1 - 1e-9);
  });
  it('a drag shorter than the gap is one spot', () => {
    expect(thinPath([[5, 5], [5.3, 5], [5.5, 5.2]])).toEqual([[5, 5]]);
  });
  it('empty in, empty out', () => {
    expect(thinPath([])).toEqual([]);
  });
});

describe('simplifyPourPath', () => {
  it('a long wiggly drag ends up with at most 128 points, both ends kept, none under 1 mm apart', () => {
    const raw: Pt[] = [];
    for (let i = 0; i < 5000; i++) raw.push([i * 0.2, 20 * Math.sin(i / 40) + (i % 7) * 0.3]);
    const out = simplifyPourPath(raw);
    expect(out.length).toBeLessThanOrEqual(MAX_POUR_PATH_POINTS);
    expect(out.length).toBeGreaterThan(8);
    expect(out[0]).toEqual(raw[0]);
    expect(out[out.length - 1]).toEqual(raw[raw.length - 1]);
    expect(minGap(out)).toBeGreaterThanOrEqual(1 - 1e-9);
  });

  it('keeps the shape: the simplified path is about as long as the drag', () => {
    const raw: Pt[] = [];
    for (let i = 0; i <= 600; i++) raw.push([i * 0.5, 30 * Math.sin(i / 50)]);
    const out = simplifyPourPath(raw);
    expect(pathLengthMm(out)).toBeGreaterThan(pathLengthMm(raw) * 0.92);
    expect(pathLengthMm(out)).toBeLessThanOrEqual(pathLengthMm(raw) + 1e-6);
  });

  it('a random scribble still fits (the even pick is the last resort)', () => {
    let s = 7;
    const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
    const raw: Pt[] = Array.from({ length: 3000 }, () => [rnd() * 100, rnd() * 140]);
    const out = simplifyPourPath(raw);
    expect(out.length).toBeLessThanOrEqual(MAX_POUR_PATH_POINTS);
    expect(out[0]).toEqual(raw[0]);
  });

  it('a short path is unchanged, a click is one point, NaN points are dropped', () => {
    expect(simplifyPourPath([[0, 0], [10, 0], [10, 10]])).toEqual([[0, 0], [10, 0], [10, 10]]);
    expect(simplifyPourPath([[3, 4]])).toEqual([[3, 4]]);
    expect(simplifyPourPath([[NaN, 1], [0, 0], [Infinity, 2], [5, 0]])).toEqual([[0, 0], [5, 0]]);
    expect(simplifyPourPath([])).toEqual([]);
  });

  it('honours a smaller maximum', () => {
    const raw: Pt[] = Array.from({ length: 200 }, (_, i) => [i * 2, (i % 2) * 5]);
    expect(simplifyPourPath(raw, 16).length).toBeLessThanOrEqual(16);
  });
});

describe('holding still pours more', () => {
  it('the rest in progress counts after the grace, and moving away starts a new rest', () => {
    let d = startDwell(100, 100, 0);
    expect(dwellEnd(d, DWELL_GRACE_MS)).toBe(0); // within the grace: nothing yet
    const t1 = DWELL_GRACE_MS + 1000;
    expect(dwellEnd(d, t1)).toBe(1000);
    d = dwellMove(d, 101, 101, 800); // a jitter under 4 px is still resting
    expect(d.x).toBe(100);
    d = dwellMove(d, 160, 100, t1); // really moved: the 1000 ms at the old spot are banked
    expect(d.stillMs).toBe(1000);
    expect(dwellEnd(d, t1 + 2000 + DWELL_GRACE_MS)).toBe(3000);
  });

  it('a normal drag adds nothing', () => {
    let d = startDwell(0, 0, 0);
    for (let t = 16; t < 2000; t += 16) d = dwellMove(d, t / 2, 0, t);
    expect(dwellEnd(d, 2000)).toBeLessThan(DWELL_GRACE_MS + 20);
    expect(dwellAmount(2, dwellEnd(d, 2000))).toBeCloseTo(2, 0);
  });

  it('more time gives more, to the end of the Amount slider and no further', () => {
    expect(dwellAmount(2, 0)).toBe(2);
    expect(dwellAmount(2, 1000)).toBeGreaterThan(2);
    expect(dwellAmount(2, 2000)).toBeGreaterThan(dwellAmount(2, 1000));
    expect(dwellAmount(4, 60_000)).toBe(POUR_AMOUNT_MAX);
    expect(dwellAmount(6, 5000)).toBe(POUR_AMOUNT_MAX);
    expect(dwellAmount(0.6, 0)).toBe(POUR_AMOUNT_MIN);
    // the time beyond DWELL_MAX_S adds nothing
    expect(dwellAmount(1, DWELL_MAX_S * 1000)).toBe(dwellAmount(1, DWELL_MAX_S * 1000 + 30_000));
    expect(dwellAmount(2, -5)).toBe(2);
  });
});

describe('actionSeed', () => {
  it('is the same for the same input and differs by layer, counter and salt', () => {
    expect(actionSeed(123, 0)).toBe(actionSeed(123, 0));
    const seen = new Set<number>();
    for (let seq = 0; seq < 200; seq++) seen.add(actionSeed(123, seq));
    expect(seen.size).toBe(200);
    expect(actionSeed(123, 5)).not.toBe(actionSeed(124, 5));
    expect(actionSeed(123, 5, 0)).not.toBe(actionSeed(123, 5, 1));
    for (const v of seen) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(2 ** 32);
    }
  });
});
