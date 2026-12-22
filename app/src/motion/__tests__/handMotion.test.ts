import { describe, expect, it } from 'vitest';
import { carryPose, glueZigzag, liftShadow, lineUpTo, peelFold, pressPose } from '../handMotion';

describe('hand motion', () => {
  it('carries from the start offset to flat on the target, highest on the way', () => {
    const from = { dx: -300, dy: 40 };
    expect(carryPose(0, from)).toMatchObject({ dx: -300, dy: 40, lift: 0 });
    const end = carryPose(1, from);
    expect([end.dx, end.dy, end.lift, end.rot].map((v) => Math.round(v * 1e6) + 0)).toEqual([0, 0, 0, 0]);
    expect(carryPose(0.5, from).lift).toBeGreaterThan(30);
  });
  it('settles flat under two presses', () => {
    expect(pressPose(0).push).toBe(0);
    expect(pressPose(1).lift).toBe(0);
    expect(pressPose(0.475).push).toBeCloseTo(1);
    expect(pressPose(0.475).at).not.toEqual(pressPose(0.825).at);
  });
  it('casts a softer, further shadow from higher up', () => {
    expect(liftShadow(40).blur).toBeGreaterThan(liftShadow(0).blur);
    expect(liftShadow(40).alpha).toBeLessThan(liftShadow(0).alpha);
  });
  it('draws the glue line from nothing to its whole length', () => {
    const z = glueZigzag({ x: 0, y: 0, w: 100, h: 90 }, 3);
    expect(lineUpTo(z, 0)).toEqual([]);
    const all = lineUpTo(z, 1);
    expect(all[all.length - 1][0]).toBeCloseTo(z[z.length - 1][0]);
    expect(lineUpTo(z, 0.5).length).toBeLessThan(z.length);
  });
  it('mirrors the peeled corner over the fold', () => {
    const p = peelFold(100, 100, 0.5);
    expect(p.corner[0]).toBeCloseTo(100);
    const [a, b, c, d, e, f] = p.mirror;
    // the piece's own top left corner lands on the held corner
    expect([a * 0 + c * 0 + e, b * 0 + d * 0 + f]).toEqual([p.corner[0], p.corner[1]]);
  });
});
