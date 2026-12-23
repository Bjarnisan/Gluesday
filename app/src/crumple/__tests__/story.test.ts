import { beforeAll, describe, expect, it } from 'vitest';
import { creaseLines } from '../lines';
import { Cloth, makeSheet } from '../sim';
import { ballRadius, runStory, type StoryFrame, type StoryResult } from '../story';

describe('the sheet', () => {
  it('left alone takes no crease and keeps its size', () => {
    const cloth = new Cloth(makeSheet(30, 40, 2.7, 3), () => 0, 4);
    for (let s = 0; s < 20; s++) cloth.step(() => {}, { plastic: 0.1, contact: 0.5, keep: 0.8, iters: 6, max: 1 });
    expect(Math.max(...cloth.peak.map(Math.abs))).toBeLessThan(0.02);
    expect(cloth.strain()).toBeLessThan(1e-4);
  });
});

describe('crumple, open, smooth', () => {
  const frames: StoryFrame[] = [];
  let done: StoryResult;
  const [w, h] = [60, 84]; // (a small card)
  beforeAll(() => {
    done = runStory({ w, h, seed: 5, solid: () => 0 }, (f) => frames.push(f));
  });

  it('the card ends up in a ball: about as high as it is wide, and small', () => {
    const p = frames.filter((f) => f.phase === 'squeeze').at(-1)!.pos;
    const size = [0, 1, 2].map((a) => {
      const v = Array.from({ length: p.length / 3 }, (_, i) => p[i * 3 + a]).sort((x, y) => x - y);
      return v[Math.floor(v.length * 0.98)] - v[Math.floor(v.length * 0.02)];
    });
    const R = ballRadius(w, h);
    for (const s of size) {
      expect(s).toBeGreaterThan(R * 1.3);
      expect(s).toBeLessThan(R * 2.4);
    }
  });

  it('it lies flat again with its creases, and the paper has not stretched', () => {
    const last = frames.at(-1)!.pos;
    const { mat, edges } = done.sheet;
    let off = 0;
    for (let e = 0; e < edges.length; e += 2) {
      const a = edges[e], b = edges[e + 1];
      const now = Math.hypot(last[a * 3] - last[b * 3], last[a * 3 + 1] - last[b * 3 + 1], last[a * 3 + 2] - last[b * 3 + 2]);
      off += (now / Math.hypot(mat[a * 2] - mat[b * 2], mat[a * 2 + 1] - mat[b * 2 + 1]) - 1) ** 2;
    }
    expect(Math.sqrt(off / (edges.length / 2))).toBeLessThan(0.03);
    expect(Math.max(...done.z)).toBeLessThan(16);
    expect(Math.max(...done.z)).toBeGreaterThan(0.8);
    expect(Math.min(...done.z)).toBeGreaterThan(-0.6);
    expect(creaseLines({ mat, bend: done.sheet.bend, peak: done.peak }).length).toBeGreaterThan(20);
  });

  it('is the same again for the same seed, and another for another', () => {
    const run = (seed: number) => runStory({ w: 60, h: 84, seed, step: 5, solid: () => 0 }, () => {}).z;
    const a = run(1);
    expect(Array.from(run(1))).toEqual(Array.from(a));
    expect(Array.from(run(2)).some((v, i) => Math.abs(v - a[i]) > 0.3)).toBe(true);
  });

  it('tells how far it is, from the first steps to the last, watched or not', () => {
    for (const hurried of [false, true]) {
      const told: number[] = [];
      runStory({ w: 60, h: 84, seed: 1, step: 5, solid: () => 0 }, () => {}, { far: (v) => told.push(v) }, () => hurried);
      expect(told[0]).toBeLessThan(0.01);
      expect(told.every((v, i) => !i || v >= told[i - 1])).toBe(true);
      expect(told.at(-1)).toBeGreaterThan(0.97);
      expect(told.at(-1)).toBeLessThanOrEqual(1);
    }
  });
});
