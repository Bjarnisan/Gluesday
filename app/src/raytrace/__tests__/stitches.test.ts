/** Needle and thread in a photo: bodies of two plies that come out of a hole and go down into the next one, not a picture on a lump. */
import { describe, expect, it } from 'vitest';
import type { CraftSpec } from '../../craftbox/model';
import { threadRuns } from '../shape/stitches';
import { yarnMeshes } from '../shape/yarn';

const PPM = 10, UP = 0.4, SIZE = 0.85;
const spec: CraftSpec = { kind: 'thread', x: 0, y: 0, sizeMm: SIZE, color: '#1f6b3a', seed: 5, skill: 0.8, stitch: 'running', strokes: [[[0, 0], [300, 0]]] };
const same = (x: number, y: number): [number, number] => [x, y];
const made = (thread: boolean) => yarnMeshes(threadRuns(spec, PPM), { sizeMm: SIZE, soft: false, seed: 5, ...(thread && { thread: [0.01, 0.15, 0.04] as [number, number, number] }) }, same, () => UP, 0);

describe('stitches in a photo', () => {
  it('are the stitches that were sewn, one by one', () => {
    const runs = threadRuns(spec, PPM);
    expect(runs.length).toBeGreaterThan(3);
    for (const r of runs) {
      const long = Math.hypot(r.pts[r.pts.length - 1][0] - r.pts[0][0], r.pts[r.pts.length - 1][1] - r.pts[0][1]);
      expect(long).toBeGreaterThan(1);
      expect(long).toBeLessThan(7);
    }
  });
  it('go down into the paper at both ends and lie on it between them; yarn never goes below what it lies on', () => {
    const { body } = made(true), first = threadRuns(spec, PPM)[0], [a, b] = [first.pts[0][0], first.pts[first.pts.length - 1][0]].sort((p, q) => p - q);
    // (the highest and the lowest of the thread above a place; beside a hole the rising thread hangs over it, so there the lowest tells)
    const at = (x: number): [number, number] => { let lo = Infinity, hi = -Infinity; for (let k = 0; k < body.positions.length; k += 3) if (Math.abs(body.positions[k] - x) < 0.08) { lo = Math.min(lo, body.positions[k + 2]); hi = Math.max(hi, body.positions[k + 2]); } return [lo, hi]; };
    expect(at(a)[0]).toBeLessThan(UP - 0.2);
    expect(at(b)[0]).toBeLessThan(UP - 0.2);
    expect(at((a + b) / 2)[1]).toBeGreaterThan(UP + 0.6 * SIZE);
    expect(at((a + b) / 2)[1]).toBeGreaterThan(at(a)[1] + 0.2 * SIZE);
    let least = Infinity;
    const cord = made(false).body;
    for (let k = 2; k < cord.positions.length; k += 3) least = Math.min(least, cord.positions[k]);
    expect(least).toBeGreaterThan(UP);
  });
  it('are twisted: the outline swells and shrinks along a stitch, about once in a width', () => {
    const { body } = made(true), first = threadRuns(spec, PPM)[0], a = Math.min(first.pts[0][0], first.pts[first.pts.length - 1][0]) + 0.6, wide: number[] = [];
    for (let x = a; x < a + 1.6; x += 0.1) { let lo = Infinity, hi = -Infinity; for (let k = 0; k < body.positions.length; k += 3) if (Math.abs(body.positions[k] - x) < 0.06) { lo = Math.min(lo, body.positions[k + 1]); hi = Math.max(hi, body.positions[k + 1]); } wide.push(hi - lo); }
    expect(Math.max(...wide) - Math.min(...wide)).toBeGreaterThan(0.12 * SIZE);
    expect(Math.max(...wide)).toBeLessThan(1.25 * SIZE);
  });
});
