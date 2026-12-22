import { describe, expect, it } from 'vitest';
import { DUTY, footAt, LEGS, STAND_U, walkerOf } from '../gait';
import { catItems, restPose } from '../rig';
import { bodyOf } from '../shapes';

const SKILLS = [0, 0.25, 0.5, 0.75, 1];

describe('the paper cat walk', () => {
  it('puts its feet down left hind, left front, right hind, right front, with two or three on the ground', () => {
    for (const s of SKILLS) {
      const b = bodyOf(s);
      const landed: string[] = [];
      let was = LEGS.map((l) => footAt(b, l, 0.999).down);
      for (let i = 0; i < 1000; i++) {
        const now = LEGS.map((l) => footAt(b, l, i / 1000).down);
        now.forEach((d, k) => d && !was[k] && landed.push(LEGS[k].name));
        was = now;
        expect([2, 3]).toContain(now.filter(Boolean).length);
      }
      expect(landed).toEqual(['hindFar', 'foreFar', 'hindNear', 'foreNear']);
    }
  });

  it('never slides a paw that is on the ground, either way and at a slant', () => {
    let worst = 0;
    for (const s of SKILLS) {
      const b = bodyOf(s);
      for (const face of [1, -1] as const) {
        for (const slope of [0, 0.3]) {
          for (const speed of [8.3, 11.7, 27.5]) {
            const size = 0.66, dir: [number, number] = [Math.cos(slope), Math.sin(slope)];
            const step = speed * size; // px a frame
            const last = new Map<number, { x: number; y: number; q: number }>();
            for (let n = 0; n < 60; n++) {
              const u = (n * speed) / walkerOf(b).stride;
              const at = { x: 400 + face * dir[0] * step * n, y: 300 + dir[1] * step * n, face, size, up: 0 };
              const paws = catItems(b, restPose({ name: 'walk', u, dir }), at).filter((it) => it.id.startsWith('paw'));
              // (drawn in the order of the legs: the far pair, then the near)
              [LEGS[0], LEGS[1], LEGS[2], LEGS[3]].forEach((leg, k) => {
                const p = paws[k], f = footAt(b, leg, u, dir);
                if (!f.down) return void last.delete(k);
                const q = (((u - leg.at) % 1) + 1) % 1;
                const before = last.get(k);
                if (before && q > before.q) worst = Math.max(worst, Math.hypot(p.x - before.x, p.y - before.y));
                last.set(k, { x: p.x, y: p.y, q });
              });
            }
          }
        }
      }
    }
    expect(worst).toBeLessThan(0.01);
  });

  it('stops with its near front paw under the shoulder, and planted paws do not move as it does', () => {
    for (const s of SKILLS) {
      const b = bodyOf(s);
      for (const leg of LEGS) {
        const walking = footAt(b, leg, STAND_U), standing = footAt(b, leg, STAND_U, [1, 0], 1);
        if (walking.down) expect(standing.x).toBeCloseTo(walking.x, 6);
        expect(standing.y).toBeCloseTo(0, 6);
      }
      expect(footAt(b, LEGS[3], STAND_U).x).toBeCloseTo(walkerOf(b).home.foreNear, 6);
    }
    expect(DUTY).toBeGreaterThan(0.6);
  });
});
