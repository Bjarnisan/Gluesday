import { describe, expect, it } from 'vitest';
import { hashSeed } from '../../util/random';
import { buildSprite, type Sprite } from '../sprites';
import type { CraftSpec } from '../model';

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
