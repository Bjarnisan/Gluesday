/** The lay of a tape strip: a small turn and, now and then, a pinch that changes its direction. */
import { describe, expect, it } from 'vitest';
import { tapeOutline, tapeParts, tapePose } from '../tapePose';
import { tapeLaid } from '../tapeSkill';
import { mat3Apply } from '../../render/glkit';

const strip = (seed: number, skill: number, lengthMm = 60) => ({ laid: tapeLaid(skill), lengthMm, widthMm: 19, seed });
const poses = (skill: number, n = 1000) => Array.from({ length: n }, (_, i) => tapePose(strip(i + 1, skill)));
const share = (skill: number) => poses(skill).filter((p) => p?.pinch).length / 1000;
const deg = (r: number) => (r * 180) / Math.PI;

describe('tape pose', () => {
  it('leaves old strips and unlaid strips exactly where they were', () => {
    expect(tapePose({ lengthMm: 60, widthMm: 19, seed: 3 })).toBeNull();
    expect(tapePose({ laid: { v: 1, skill: 0 }, lengthMm: 60, widthMm: 19, seed: 3 })).toBeNull();
    expect(tapeOutline(null, 60, 19)).toEqual([[-30, -9.5], [30, -9.5], [30, 9.5], [-30, 9.5]]);
  });

  it('pinches about 1 strip in 5 at Daycare, 1 in 10 at Kindergarten, none from Weekend crafter up, never a short one', () => {
    expect(share(0)).toBeGreaterThan(0.16);
    expect(share(0)).toBeLessThan(0.24);
    expect(share(0.25)).toBeGreaterThan(0.07);
    expect(share(0.25)).toBeLessThan(0.13);
    for (const s of [0.5, 0.75, 1]) expect(share(s)).toBe(0);
    for (let seed = 1; seed <= 200; seed++) expect(tapePose(strip(seed, 0, 20))?.pinch ?? null).toBeNull();
  });

  it('changes direction by 6 to 14 degrees at Daycare and 2 to 5 at Kindergarten', () => {
    for (const [skill, lo, hi] of [[0, 6, 14], [0.25, 2, 5]] as const)
      for (const p of poses(skill)) {
        if (!p?.pinch) continue;
        expect(deg(p.pinch.beta)).toBeGreaterThanOrEqual(lo - 1e-9);
        expect(deg(p.pinch.beta)).toBeLessThanOrEqual(hi + 1e-9);
      }
  });

  it('turns a strip at most 4 degrees from Weekend crafter up, and not at all at God-like', () => {
    for (const s of [0.5, 0.75]) for (const p of poses(s, 300)) expect(Math.abs(deg(p?.angle ?? 0))).toBeLessThanOrEqual(4 + 1e-9);
    expect(poses(1, 100).every((p) => p === null)).toBe(true);
  });

  it('keeps the width on both sides of the pinch and joins the two pieces at the outer edge', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const s = strip(seed, 0);
      const pose = tapePose(s);
      if (!pose?.pinch) continue;
      const [a, b] = tapeParts(pose, 19);
      for (const q of [a, b]) {
        const u = mat3Apply(q.m, q.x, -9.5), v = mat3Apply(q.m, q.x, 9.5);
        expect(Math.hypot(u[0] - v[0], u[1] - v[1])).toBeCloseTo(19, 4);
      }
      const edge = -pose.pinch.side * 9.5;
      const pa = mat3Apply(a.m, a.x, edge), pb = mat3Apply(b.m, b.x, edge);
      expect(pb[0]).toBeCloseTo(pa[0], 4);
      expect(pb[1]).toBeCloseTo(pa[1], 4);
      // the direction of the far piece
      const p0 = mat3Apply(b.m, 0, 0), p1 = mat3Apply(b.m, 1, 0);
      expect(Math.abs(Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) - pose.angle)).toBeCloseTo(pose.pinch.beta, 4);
      const ring = tapeOutline(pose, 60, 19);
      expect(ring).toHaveLength(6);
    }
  });

  it('is the same every time', () => {
    expect(poses(0, 50)).toEqual(poses(0, 50));
  });
});
