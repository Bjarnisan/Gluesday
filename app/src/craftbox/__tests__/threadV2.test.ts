import { describe, expect, it } from 'vitest';
import { hashSeed } from '../../util/random';
import { type Sprite } from '../canvas';
import { buildSprite } from '../sprites';
import { createCraftLayer, CRAFT_DEFAULTS, threadSizeMm, type CraftSpec } from '../model';
import { sew, threadMm } from '../stitches';

const spec = (skill: number, stitch: 'back' | 'running' | 'cross'): CraftSpec => ({ kind: 'thread', x: 0, y: 0, sizeMm: 0.85, color: '#1f6b3a', seed: 5, skill, stitch, strokes: [[[0, 0], [120, 0], [120, 80]]], room: 40 });
/** Every picture a sprite holds, in one number. */
const print = (s: Sprite): number => hashSeed([s.x0, s.y0, s.w, s.h, ...Object.values(s).filter(ArrayBuffer.isView).map((a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength).join(','))].join('|'));

describe('sewing saved before thread had a version', () => {
  it('is drawn the same to the last bit', () => {
    expect([print(buildSprite(spec(0.1, 'back'), 10)), print(buildSprite(spec(0.6, 'running'), 10)), print(buildSprite(spec(1, 'cross'), 10))]).toMatchInlineSnapshot(`
      [
        1541051374,
        2251154267,
        428254380,
      ]
    `);
  });
  it('and so is a seam round a piece, and the holes it leaves', () => {
    const seam = { ...spec(0.3, 'running'), seam: true, room: 20 };
    expect([print(buildSprite(seam, 10)), print(buildSprite({ ...seam, show: 'holes' }, 10))]).toMatchInlineSnapshot(`
      [
        986855526,
        986926790,
      ]
    `);
  });
});

describe('sewing, version 2', () => {
  it('new thread gets it, and is as thick as the hand sews with', () => {
    const l = createCraftLayer('thread', 0, 0);
    expect(l.sewV).toBe(2);
    expect([0, 0.25, 0.5, 0.75, 1].map((s) => threadSizeMm(l, s))).toEqual([2, 1.45, 1, 0.6, 0.55]);
    expect(threadMm(0.125)).toBeGreaterThan(threadMm(0.375));
    // (a thickness of its own stays, and so does old sewing)
    expect(threadSizeMm({ ...l, sizeMm: 1.2 }, 1)).toBe(1.2);
    expect(threadSizeMm({ ...l, sewV: undefined }, 1)).toBe(CRAFT_DEFAULTS.thread.sizeMm);
  });
  const run = (skill: number, flat: boolean) => sew({ lines: [[[0, 0], [60, 0]]], stitch: 'running', r: threadMm(skill) / 2, skill, seed: 5, len: 3.6, room: 40, flat });
  const top = (skill: number, flat: boolean) => Math.max(...run(skill, flat).stitches.flatMap((s) => s.pts.map((q) => q[2]))) / threadMm(skill);
  it('lies flatter from Weekend crafter up, and hardly differs at Daycare', () => {
    // (the middle of the thread no higher than 0.4 of its thickness, so it lies pressed on the paper; version 1 stood higher)
    for (const s of [0.5, 1]) expect(top(s, true)).toBeLessThanOrEqual(0.4);
    expect(top(1, false)).toBeGreaterThan(0.4);
    expect(top(0, true)).toBeGreaterThan(0.8 * top(0, false));
  });
  it('keeps every hole where it was', () => {
    for (const skill of [0.1, 0.6, 1]) expect(run(skill, true).holes).toEqual(run(skill, false).holes);
  });
  it('is another picture than before', () => {
    expect(print(buildSprite({ ...spec(1, 'back'), v: 2 }, 10))).not.toBe(print(buildSprite(spec(1, 'back'), 10)));
  });
});

describe('laced holes of new sewing', () => {
  const v2 = (skill: number): CraftSpec => ({ ...spec(skill, 'back'), v: 2 });
  it('sewing of version 2 saved without the mark is drawn the same to the last bit', () => {
    expect([print(buildSprite(v2(0.1), 10)), print(buildSprite(v2(1), 10))]).toMatchInlineSnapshot(`
      [
        798149423,
        3926258031,
      ]
    `);
  });
  it('new thread has the mark; a careless hand tears its holes, a sure one does not', () => {
    expect(createCraftLayer('thread', 0, 0).holeV).toBe(2);
    expect(print(buildSprite({ ...v2(0.1), holeV: 2 }, 10))).not.toBe(print(buildSprite(v2(0.1), 10)));
    expect(print(buildSprite({ ...v2(1), holeV: 2 }, 10))).toBe(print(buildSprite(v2(1), 10)));
  });
});
