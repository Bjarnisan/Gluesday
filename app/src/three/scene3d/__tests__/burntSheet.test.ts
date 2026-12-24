/** The rim of a burnt hole curls: up from the table, by turns more and less, flat where something is glued on, and the films go with it. */
import { describe, expect, it } from 'vitest';
import { CURL_MM } from '../../../burn/look';
import { curlOf, thinned } from '../burntSheet';
import type { Mesh3D } from '../types';

const W = 60, H = 70, R = 5, fire = (x: number, y: number): number => Math.hypot(x - 30, y + 35) - R;
/** A flat sheet of `t` mm with a square hole's worth of room left out by the fire (its corners are not asked for). */
function sheet(t: number): Mesh3D {
  const S = 5, nx = W / S + 1, ny = H / S + 1, position: number[] = [], normal: number[] = [], uv: number[] = [], front: number[] = [], back: number[] = [];
  for (const [z, n] of [[t, 1], [0, -1]]) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { position.push(i * S, -j * S, z); normal.push(0, 0, n); uv.push((i * S) / W, (j * S) / H); }
  for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    const a = j * nx + i, q = [a, a + nx, a + nx + 1, a, a + nx + 1, a + 1];
    front.push(...q);
    back.push(...[...q].reverse().map((v) => v + nx * ny));
  }
  return {
    position: Float32Array.from(position), normal: Float32Array.from(normal), uv: Float32Array.from(uv), paperMm: Float32Array.from(uv), edgeMm: new Float32Array(position.length / 3), index: Uint32Array.from([...front, ...back]),
    groups: [{ part: 'front', start: 0, count: front.length }, { part: 'back', start: front.length, count: back.length }, { part: 'wall', start: front.length + back.length, count: 0 }],
  };
}
const round = (d: number, n = 72): [number, number][] => Array.from({ length: n }, (_, i) => [30 + (R + d) * Math.cos((2 * Math.PI * i) / n), -35 + (R + d) * Math.sin((2 * Math.PI * i) / n)]);

describe('a burnt rim', () => {
  it('bends up from the table, by turns more and less, and not at all farther in', () => {
    const c = curlOf(fire, W, H, [], true, 'a')!, rim = round(0.2).map((p) => c.at(...p));
    expect(Math.min(...rim)).toBeGreaterThanOrEqual(-0.02);
    expect(Math.max(...rim)).toBeGreaterThan(0.6);
    expect(Math.max(...rim)).toBeLessThan(3);
    expect(Math.max(...rim) - Math.min(...rim)).toBeGreaterThan(0.4);
    for (const p of round(CURL_MM + 1)) expect(Math.abs(c.at(...p))).toBeLessThan(0.01);
    expect(curlOf(() => 8, W, H, [], true, 'a')).toBeNull();
  });

  it('stays flat under and beside what is glued on', () => {
    const half = Float32Array.from([30, 0, 60, 0, 60, -70, 30, 0, 60, -70, 30, -70]), c = curlOf(fire, W, H, [half], true, 'b')!, free = curlOf(fire, W, H, [], true, 'a')!;
    let moved = 0;
    for (const [x, y] of round(0.2)) {
      if (x > 30) expect(Math.abs(c.at(x, y))).toBeLessThan(0.02);
      else moved = Math.max(moved, c.at(x, y));
      if (x < 25.5) expect(c.at(x, y)).toBeCloseTo(free.at(x, y), 1);
    }
    expect(moved).toBeGreaterThan(0.1);
  });

  it('takes both faces and the film along, in one sheet without a crack, as thick as it was', () => {
    const c = curlOf(fire, W, H, [], true, 'a')!, was = sheet(0.3), m = thinned(was, fire, 0, c, 0.9), P = m.position, [front, back] = m.groups;
    expect(m.index.length).toBeGreaterThan(2 * was.index.length);
    const at = new Map<string, number>(), name = (v: number): string => `${P[3 * v].toFixed(3)} ${P[3 * v + 1].toFixed(3)}`;
    for (let k = front.start; k < front.start + front.count; k++) at.set(name(m.index[k]), P[3 * m.index[k] + 2]);
    let raised = 0;
    for (let k = back.start; k < back.start + back.count; k++) {
      const v = m.index[k], top = at.get(name(v))!;
      expect(top - P[3 * v + 2]).toBeCloseTo(0.3, 4);
      expect(Math.hypot(m.normal[3 * v], m.normal[3 * v + 1], m.normal[3 * v + 2])).toBeCloseTo(1, 4);
      if (P[3 * v + 2] > 0.3) raised++;
    }
    expect(raised).toBeGreaterThan(20);
    // every side inside the face belongs to two triangles
    const sides = new Map<string, number>();
    for (let k = 0; k < front.count; k += 3) for (let q = 0; q < 3; q++) { const e = [name(m.index[k + q]), name(m.index[k + ((q + 1) % 3)])].sort().join('|'); sides.set(e, (sides.get(e) ?? 0) + 1); }
    for (const [e, n] of sides) if (n === 1) { const [x, y, , ] = e.split(/[ |]/).map(Number), [, , u, v] = e.split(/[ |]/).map(Number); expect([x, u].every((a) => a === 0) || [x, u].every((a) => a === W) || [y, v].every((a) => Math.abs(a) === 0) || [y, v].every((a) => a === -H), e).toBe(true); }
    // the same again gives the same sheet; another bend, another one
    expect(thinned(was, fire, 0, c, 0.9)).toBe(m);
    expect(thinned(was, fire, 0, { ...c, key: 'other' }, 0.9)).not.toBe(m);
  });
});
