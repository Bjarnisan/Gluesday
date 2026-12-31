/** GLU-192: a needle hole that fits its thread (CraftLayer.fitV). Without the mark, sewing and cord are made as before. */
import { describe, expect, it } from 'vitest';
import { hashSeed } from '../../util/random';
import { needleHoles } from '../thread';
import { buildSprite } from '../sprites';
import { createCraftLayer, type CraftSpec } from '../model';
import { sew } from '../stitches';
import { threadRuns } from '../../raytrace/shape/stitches';
import { yarnMeshes, type YarnLook } from '../../raytrace/shape/yarn';

const spec = (skill: number, stitch: 'back' | 'running', more: Partial<CraftSpec> = {}): CraftSpec => ({ kind: 'thread', x: 0, y: 0, sizeMm: 1, color: '#b3262c', seed: 7, skill, stitch, strokes: [[[0, 0], [120, 0], [120, 90], [200, 150]]], room: 40, v: 2, holeV: 2, ...more });
const bytes = (arrays: readonly ArrayBufferView[]): number => hashSeed(arrays.map((a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength).join(',')).join('|'));
const picture = (it: CraftSpec): number => { const s = buildSprite(it, 10); return hashSeed([s.x0, s.y0, s.w, s.h, bytes(Object.values(s).filter(ArrayBuffer.isView))].join('|')); };
/** The bodies a photo makes of it. */
const body = (look: YarnLook, it: CraftSpec): number => { const m = yarnMeshes(threadRuns(it, 10), look, (x, y) => [x, y], () => 0, 0); return bytes([m.body.positions, m.body.indices, m.hairs.positions]); };
const sewn: YarnLook = { sizeMm: 1, soft: false, seed: 7, thread: [0.4, 0.02, 0.02], v: undefined };

describe('sewing saved without the mark', () => {
  it('is drawn and photographed the same to the last bit', () => {
    const all = [spec(0.1, 'back'), spec(0.5, 'back'), spec(1, 'running'), spec(0.5, 'running', { seam: true })];
    expect([...all.map(picture), ...all.map((it) => body(sewn, it))]).toMatchInlineSnapshot(`
      [
        2003534062,
        3344054547,
        2068859121,
        2394914998,
        3195043379,
        2461633809,
        3108773802,
        238299024,
      ]
    `);
  });
  it('and so is a laid cord', () => {
    const cord: YarnLook = { sizeMm: 2.4, soft: false, cotton: true, seed: 7 };
    const m = yarnMeshes([{ pts: [[0, 0], [10, 0], [10, 8]], lift: [0, 0, 0], thin: 1 }], cord, (x, y) => [x, y], () => 0, 0);
    expect(bytes([m.body.positions, m.body.indices, m.hairs.positions])).toMatchInlineSnapshot(`1265385710`);
  });
});

describe('a hole that fits', () => {
  const lines: [number, number][][] = [[[0, 0], [12, 0], [12, 9]]];

  it('new thread has the mark', () => {
    expect((createCraftLayer('thread', 0, 0) as { fitV?: number }).fitV).toBe(1);
  });
  it('two stitches share the hole at a corner, not two side by side', () => {
    let apart = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const at = (fit: boolean) => sew({ lines, stitch: 'back', r: 0.5, skill: 0.5, seed, len: 3.6, room: 40, flat: true, fit }).holes;
      const was = at(false), now = at(true);
      // (3 steps one way and 2 the other: six places. Without the mark the corner is often two holes side by side)
      expect(now.length).toBe(6);
      if (was.length === 7) apart++;
    }
    expect(apart).toBeGreaterThan(0);
  });
  it('is narrower than the thread from Weekend crafter up', () => {
    for (const skill of [0.5, 1]) for (const h of needleHoles({ strokes: [[[0, 0], [120, 0]]], stitch: 'back', color: '#b3262c', sizeMm: 1, skill, seed: 5, len: 3.6, room: 40, v: 2, fitV: 1 }, 10)) {
      const xs = h.ring.map((p) => p[0]), ys = h.ring.map((p) => p[1]);
      expect(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))).toBeLessThan(1);
    }
  });
});
