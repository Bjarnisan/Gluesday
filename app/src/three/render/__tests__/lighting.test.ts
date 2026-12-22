/** The sampled light: even samples, a sky that adds up, and the shadow projection onto the card plane. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SHADOW_FS } from '../../../render/shaders/shadow';
import { RING_BOUNCE } from '../litMaterial';
import { planeProjection, sample2, skyRadiance } from '../lighting';

it('the edge shadow takes as much colour from the piece beside it as the standard one', () => {
  expect(RING_BOUNCE).toBe(Number(/#define BOUNCE_K ([\d.]+)/.exec(SHADOW_FS)![1]));
});

const box = { x0: -10, y0: -220, x1: 160, y1: 10 };
const Z0 = 0.3, TOP = 6, BOTTOM = -1.5;

function clip(m: THREE.Matrix4, x: number, y: number, z: number): [number, number, number] {
  const v = new THREE.Vector4(x, y, z, 1).applyMatrix4(m);
  return [v.x / v.w, v.y / v.w, v.z / v.w];
}

describe('samples', () => {
  it('every prefix of the sequence is spread evenly over the square', () => {
    for (const n of [16, 64, 96])
      for (const dim of [0, 3, 9, 21]) {
        const cells = new Array(16).fill(0);
        for (let i = 0; i < n; i++) {
          const [a, b] = sample2(i, dim);
          expect(a).toBeGreaterThanOrEqual(0);
          expect(a).toBeLessThan(1);
          cells[4 * Math.floor(4 * b) + Math.floor(4 * a)]++;
        }
        expect(Math.max(...cells) - n / 16, `${n}/${dim}`).toBeLessThanOrEqual(3);
        expect(Math.min(...cells) - n / 16, `${n}/${dim}`).toBeGreaterThanOrEqual(-3);
      }
  });

  it('an even sky has the same radiance everywhere, never a negative one', () => {
    const sh = new Float32Array(27);
    sh.set([0.5, 0.4, 0.3]);
    for (const [x, y, z] of [[0, 0, 1], [0.6, 0, 0.8], [0, -1, 0]]) skyRadiance(sh, x, y, z).forEach((v, c) => expect(v).toBeCloseTo(sh[c], 6));
    sh.fill(-0.4, 3);
    expect(Math.min(...skyRadiance(sh, 0.7, -0.7, 0.14))).toBeGreaterThan(0);
  });
});

describe('planeProjection', () => {
  const lamps = {
    lamp: { x: -200, y: 150, z: 400, w: 1 },
    sun: { x: 0.5, y: -0.4, z: 0.6, w: 0 },
  };
  for (const [name, P] of Object.entries(lamps)) {
    const m = new THREE.Matrix4();
    planeProjection(m, P, box, Z0, TOP, BOTTOM);

    it(`${name}: a point on the card plane stays where it is, whatever the light's angle`, () => {
      for (const [x, y] of [[-10, -220], [160, 10], [40, -90]]) {
        const [cx, cy] = clip(m, x, y, Z0);
        expect(cx).toBeCloseTo((2 * (x - box.x0)) / (box.x1 - box.x0) - 1, 5);
        expect(cy).toBeCloseTo((2 * (y - box.y0)) / (box.y1 - box.y0) - 1, 5);
      }
    });

    it(`${name}: points on one light ray share a texel, and the higher one is nearer`, () => {
      const g = [70, -100, Z0];
      const d = P.w ? [P.x - g[0], P.y - g[1], P.z - g[2]] : [P.x, P.y, P.z];
      const at = (z: number) => [g[0] + (d[0] * (z - Z0)) / d[2], g[1] + (d[1] * (z - Z0)) / d[2], z];
      const [a, b] = [clip(m, at(1)[0], at(1)[1], 1), clip(m, at(4)[0], at(4)[1], 4)];
      expect(b[0]).toBeCloseTo(a[0], 5);
      expect(b[1]).toBeCloseTo(a[1], 5);
      expect(b[2]).toBeLessThan(a[2]);
    });

    it(`${name}: a flat sheet has one depth everywhere, between the ends of the range`, () => {
      const z = [[0, 0], [148, -210], [30, -150]].map(([x, y]) => clip(m, x, y, 0.42)[2]);
      expect(Math.max(...z) - Math.min(...z)).toBeLessThan(1e-5);
      expect(clip(m, 5, -5, TOP)[2]).toBeCloseTo(-1, 5);
      expect(clip(m, 5, -5, BOTTOM)[2]).toBeCloseTo(1, 5);
    });
  }
});
