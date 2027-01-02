/**
 * Glue stick put on by a hand (pieces made from now on, drawV 8: glue/stickHand.ts). What gets past the edge is less than the
 * flat bands gave, nothing at all from a perfect hand, and pieces made before keep their bands.
 */
import { describe, expect, it } from 'vitest';
import { buildGlueMap } from '../glueMap';
import { rasterizeRings, signedDistance } from '../sdf';
import { getPaperType } from '../../model/papers';
import { resolveLook } from '../../model/look';
import { createProject, createShapeLayer } from '../../model/factory';
import { normalizeProject } from '../../project/zip';
import type { PieceLook } from '../../model/types';
import type { Ring } from '../../build/types';

const PPM = 4; // px per mm
const ring: Ring = [[0, 25], [27, 0], [55, 25], [60, 110], [0, 110]].map(([x, y]) => [x * PPM, y * PPM] as [number, number]);

function build(v: 2 | 3, skill: number, amount: number, mess: number, seed: number) {
  const look = { cut: { tool: 'scissors', skill, seed: 1 }, paper: { type: 'cardstock' }, glue: { type: 'glue-stick', amount, mess, lift: 0.2, v } } as unknown as PieceLook;
  const pad = 30 * PPM, W = 60 * PPM + 2 * pad, H = 110 * PPM + 2 * pad;
  const data = buildGlueMap({ cut: { rings: [ring], slits: [], creases: [], flaps: [] }, rectX: -pad, rectY: -pad, width: W, height: H, look, paper: getPaperType('cardstock'), pxPerMm: PPM, seed })!;
  const inside = rasterizeRings([ring], -pad, -pad, 1, W, H);
  const { sd } = signedDistance(inside, W, H);
  let film = 0, far = 0, under = 0, n = 0;
  for (let i = 0; i < W * H; i++) {
    if (inside[i]) {
      under += data[i * 4] / 255;
      n++;
    } else if (-sd[i] > 1.5 * PPM) {
      film += data[i * 4 + 1] / 255;
      if (data[i * 4 + 1] > 25) far = Math.max(far, -sd[i] / PPM);
    }
  }
  return { data, film, far, under: under / n };
}

describe('glue stick by hand', () => {
  it('a clumsy hand leaves less past the edge than the bands did, and no further than a hand reaches', () => {
    for (const seed of [11, 12, 13]) {
      const bands = build(2, 0, 0.95, 0.8, seed), hand = build(3, 0, 0.95, 0.8, seed);
      expect(hand.film).toBeGreaterThan(0);
      expect(hand.film).toBeLessThan(bands.film);
      expect(hand.far).toBeLessThan(18);
      expect(hand.under).toBeGreaterThan(0.6);
    }
  });

  it('a perfect hand leaves nothing outside the piece', () => {
    for (const seed of [11, 12, 13]) expect(build(3, 1, 0.5, 0, seed).film).toBe(0);
  });

  it('the same card gives the same strokes', () => {
    expect(build(3, 0.25, 0.8, 0.45, 5).data).toEqual(build(3, 0.25, 0.8, 0.45, 5).data);
  });

  it('new pieces carry the mark, saved and read; earlier pieces do not get the new strokes', () => {
    const p = createProject();
    const l = createShapeLayer(p, 'rect', '#aa0000');
    expect(l.drawV).toBe(13);
    expect(resolveLook(p, l).glue.v).toBe(3);
    expect(resolveLook(p, { ...l, drawV: 6 }).glue.v).toBe(2);
    expect(resolveLook(p, { ...l, drawV: undefined }).glue.v).toBeUndefined();
    expect(normalizeProject({ ...p, layers: [l] }).layers[0]).toHaveProperty('drawV', 13);
  });
});
