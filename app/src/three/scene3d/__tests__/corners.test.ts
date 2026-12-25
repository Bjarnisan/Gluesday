/** CUT: a glued piece made from now on may have a knocked corner (crushed or bent), by skill and handling; none from a perfect hand. */
import { describe, expect, it } from 'vitest';
import { cornerChance, cornersOf, knocked } from '../corners';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Ring } from '../../../geometry/polygon';

/** 30 x 20 mm, a point every 0.5 mm, y up. */
function rect(w = 30, h = 20): Ring {
  const out: Ring = [];
  for (let x = 0; x < w; x += 0.5) out.push([x, 0]);
  for (let y = 0; y < h; y += 0.5) out.push([w, -y]);
  for (let x = w; x > 0; x -= 0.5) out.push([x, -h]);
  for (let y = h; y > 0; y -= 0.5) out.push([0, -y]);
  return out;
}
const area = (r: Ring) => Math.abs(r.reduce((s, [x, y], i) => s + x * r[(i + 1) % r.length][1] - y * r[(i + 1) % r.length][0], 0)) / 2;
const inside = (u: number, v: number) => Math.min(u, 30 - u, -v, 20 + v);

describe('knocked corners of pieces', () => {
  it('finds the four corners and looks into the paper', () => {
    const c = cornersOf([rect()]);
    expect(c.length).toBe(4);
    for (const q of c) expect(inside(q.at[0] + 2 * q.in[0], q.at[1] + 2 * q.in[1])).toBeGreaterThan(1);
  });

  it('more often from a rough hand and from much handling; never from a perfect one or on what was never handled', () => {
    expect(cornerChance(0, 1)).toBeGreaterThan(cornerChance(0.5, 1));
    expect(cornerChance(0.5, 1.5)).toBeGreaterThan(cornerChance(0.5, 1));
    expect(cornerChance(1, 2)).toBe(0);
    expect(cornerChance(0.5, 0)).toBe(0);
  });

  it('takes a little off and lifts a little, only at corners, never more than two', () => {
    let crushed = 0, bent = 0, most = 0, pieces = 0;
    for (let seed = 0; seed < 200; seed++) {
      const k = knocked([rect()], seed, cornerChance(0.5, 1), 20);
      if (!k) continue;
      pieces++;
      const lost = area(rect()) - area(k.rings[0]);
      expect(lost).toBeGreaterThan(-0.01);
      expect(lost).toBeLessThan(10);
      if (lost > 0.05) crushed++;
      else bent++;
      expect(k.up(15, -10)).toBe(0);
      const tips = [[0, 0], [30, 0], [30, -20], [0, -20]].map(([x, y]) => k.up(x, y)).filter((z) => z > 0);
      expect(tips.length).toBeGreaterThan(0);
      expect(tips.length).toBeLessThanOrEqual(2);
      most = Math.max(most, ...tips);
      expect(k.edge(inside(15, -10), 15, -10)).toBe(10);
      for (const [u, v] of k.rings[0]) expect(k.edge(inside(u, v), u, v)).toBeLessThan(0.3);
    }
    // about a third of such pieces at Weekend crafter, some of each kind
    expect(pieces / 200).toBeGreaterThan(0.2);
    expect(pieces / 200).toBeLessThan(0.6);
    expect(crushed).toBeGreaterThan(10);
    expect(bent).toBeGreaterThan(10);
    expect(most).toBeLessThan(2.1);
  });

  it('new pieces carry the mark', () => {
    expect(createShapeLayer(createProject(), 'rect').handV).toBe(1);
  });
});
