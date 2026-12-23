/**
 * Scissor cuts are made of strokes: clean lines with a small turn between them, never a tremble laid over a shape.
 * Traced outlines of real child-cut discs and leaves bend against their own curve about once in 100 mm (tags and slips
 * included); cuts whose errors are drawn anywhere but at the ends of the strokes do it six to nine times.
 */
import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../model/types';
import { cutPiece } from '../index';
import { getStyle } from '../../model/styles';

const MM = 300 / 25.4, SEEDS = [3, 11, 27, 35, 43, 59], STEP = 0.25, SIGMA = 1.1;
const disc = (d: number): Vec2[] => Array.from({ length: 360 }, (_, i) => [50 + (Math.cos((i / 180) * Math.PI) * d) / 2, 50 + (Math.sin((i / 180) * Math.PI) * d) / 2]);
const square = (a: number): Vec2[] => [[50 - a / 2, 50 - a / 2], [50 + a / 2, 50 - a / 2], [50 + a / 2, 50 + a / 2], [50 - a / 2, 50 + a / 2]];

function cutRing(ring: Vec2[], skill: number, seed: number, pieceSeed = seed * 91, roughness = 0.2): Vec2[] {
  const look = JSON.parse(JSON.stringify(getStyle('cartoon').look));
  look.cut = { ...look.cut, tool: 'scissors', skill, marginMm: 0, roughness, seed, fillHoles: 'auto', marginFill: 'source' };
  look.paper.type = 'construction';
  const cut = cutPiece({
    key: 'k', mask: { width: 0, height: 0, data: new Uint8Array(0) }, originX: 0, originY: 0,
    outline: [ring.map(([x, y]) => [x * MM, y * MM] as Vec2)], fill: { kind: 'color', color: '#c33' }, look, elevationMm: 0, seed: pieceSeed,
  } as Parameters<typeof cutPiece>[0], MM);
  return cut.rings[0].map(([x, y]) => [x / MM, y / MM]);
}

/** Times per 100 mm the edge changes the side it bends to (bends under 3 degrees do not count), seen at about 1 mm. */
function wrongWay(ring: Vec2[]): number {
  const pts: Vec2[] = [];
  let carry = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let d = carry;
    for (; d < l; d += STEP) pts.push([a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l]);
    carry = d - l;
  }
  const n = pts.length, r = Math.ceil((3 * SIGMA) / STEP), w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-0.5 * (((i - r) * STEP) / SIGMA) ** 2)), W = w.reduce((a, b) => a + b, 0);
  const at = (i: number): number => ((i % n) + n) % n;
  const p = pts.map((_, i): Vec2 => { let x = 0, y = 0; for (let j = -r; j <= r; j++) { const q = pts[at(i + j)]; x += q[0] * w[j + r]; y += q[1] * w[j + r]; } return [x / W, y / W]; });
  let flips = 0, sign = 0, acc = 0;
  for (let i = 0; i < n; i++) {
    const a = p[at(i - 1)], b = p[i], c = p[at(i + 1)], ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
    const t = (Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * 180) / Math.PI;
    if (acc !== 0 && Math.sign(t) !== Math.sign(acc)) acc = 0;
    acc += t;
    if (Math.abs(acc) > 3 && Math.sign(acc) !== sign) {
      if (sign) flips++;
      sign = Math.sign(acc);
    }
  }
  return (flips * 100) / (n * STEP);
}
/** The longest row of teeth: sharp bends (over 20 degrees) to changing sides, each less than 4 mm from the last. */
function teeth(ring: Vec2[]): number {
  const p: Vec2[] = [];
  let carry = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let d = carry;
    for (; d < l; d += STEP) p.push([a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l]);
    carry = d - l;
  }
  const n = p.length, at = (i: number): number => ((i % n) + n) % n;
  const t = p.map((c, i) => {
    const a = p[at(i - 3)], b = p[at(i + 3)], ux = c[0] - a[0], uy = c[1] - a[1], vx = b[0] - c[0], vy = b[1] - c[1];
    return (Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * 180) / Math.PI;
  });
  let best = 1, run = 1, last = -99, side = 0;
  for (let i = 0; i < n; i++) {
    if (Math.abs(t[i]) <= 20 || [1, 2, 3].some((j) => Math.abs(t[at(i + j)]) > Math.abs(t[i]) || Math.abs(t[at(i - j)]) >= Math.abs(t[i]))) continue;
    run = (i - last) * STEP < 4 && Math.sign(t[i]) !== side ? run + 1 : 1;
    best = Math.max(best, run);
    last = i;
    side = Math.sign(t[i]);
  }
  return best;
}
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe('scissor cuts are made of strokes', () => {
  it('a curve is cut one way round, not back and forth', () => {
    const at = (skill: number): number => mean(SEEDS.map((s) => wrongWay(cutRing(disc(66), skill, s))));
    // (3.4 now; 11 when the errors were drawn all along the line)
    expect(at(0.25)).toBeLessThan(5.5);
    expect(at(0.5)).toBeLessThan(2.5);
    expect(at(0.75)).toBeLessThan(1);
    expect(at(1)).toBe(0);
  });

  it('a straight edge cut by a weekend crafter does not tremble', () => {
    // (1 now; 9 before)
    expect(mean(SEEDS.map((s) => wrongWay(cutRing(square(40), 0.5, s))))).toBeLessThan(2.5);
  });

  it('no row of even teeth on a weekend crafter\'s circle', () => {
    // (these seeds had one while the steering followed the bend of the outline point by point)
    for (const s of [7, 14, 15, 30, 38]) expect(teeth(cutRing(disc(46), 0.5, s, s * 7, 0.15)), 'seed ' + s).toBeLessThan(5);
  });

  it('a kindergarten disc is still clearly uneven, a weekend crafter\'s close to round, a God-like one exact', () => {
    const off = (skill: number): number => mean(SEEDS.map((s) => {
      const r = cutRing(disc(66), skill, s).map(([x, y]) => Math.hypot(x - 50, y - 50)), m = mean(r);
      return Math.sqrt(mean(r.map((v) => (v - m) ** 2)));
    }));
    const kid = off(0.25), week = off(0.5);
    expect(kid).toBeGreaterThan(0.35);
    expect(week).toBeLessThan(0.5 * kid);
    expect(off(1)).toBeLessThan(0.05);
  });
});
