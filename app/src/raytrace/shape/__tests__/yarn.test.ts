import { describe, expect, it } from 'vitest';
import { yarnLines } from '../../../craftbox/sprites';
import { topOf } from '../onGlue';
import { laidLines, yarnMeshes } from '../yarn';

const look = { sizeMm: 3, soft: true, seed: 5 }, step = (x: number): number => (x > 20 ? 0.6 : 0.3);
const line = { pts: Array.from({ length: 101 }, (_, i): [number, number] => [0.5 * i, 2 * Math.sin(i / 12)]), lift: Array.from({ length: 101 }, () => 0), thin: 1 };
const make = (soft = true) => yarnMeshes([line], { ...look, soft }, (x, y) => [x, y], step, 3);

describe('yarn in a final picture', () => {
  const { body, hairs } = make();

  it('is as thick as it says, lies on the card and never goes into it', () => {
    let high = 0, low = Infinity, wide = 0;
    for (let i = 0; i < body.positions.length; i += 3) {
      const [x, y, z] = body.positions.subarray(i, i + 3);
      low = Math.min(low, z - step(x));
      if (x < 5 || x > 45) continue;
      high = Math.max(high, z - step(x));
      wide = Math.max(wide, Math.abs(y - 2 * Math.sin(x / 6)));
    }
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThan(0.1);
    expect(high).toBeGreaterThan(2.6);
    expect(high).toBeLessThan(4);
    expect(wide).toBeGreaterThan(1.3);
    expect(wide).toBeLessThan(2.1);
    // (a hair is a hundredth of a millimetre thick; right on the step of the card its two sides stand on both heights)
    for (let i = 0; i < hairs.positions.length; i += 3) if (Math.abs(hairs.positions[i] - 20) > 0.05) expect(hairs.positions[i + 2]).toBeGreaterThan(step(hairs.positions[i]) - 0.02);
  });

  it('has ridges as close together as real yarn: 0.6 to 0.8 of its width', () => {
    for (const soft of [true, false]) {
      // the outline of its top along the middle, and after how many steps of 0.1 mm it looks most like itself again
      const m = make(soft).body, top = new Float32Array(500).fill(NaN), size = soft ? 3 * 1.12 : 3;
      for (let i = 0; i < m.positions.length; i += 3) { const [x, y, z] = m.positions.subarray(i, i + 3), k = Math.floor(x * 10); if (k >= 0 && k < 500 && Math.abs(y - 2 * Math.sin(x / 6)) < 0.3) top[k] = Math.max(Number.isNaN(top[k]) ? -1 : top[k], z - step(x)); }
      const used = Array.from(top.slice(60, 440)), mean = used.reduce((a, v) => a + (v || 0), 0) / used.filter((v) => !Number.isNaN(v)).length;
      const like = (lag: number): number => { let a = 0, n = 0; for (let k = 0; k + lag < used.length; k++) if (!Number.isNaN(used[k]) && !Number.isNaN(used[k + lag])) { a += (used[k] - mean) * (used[k + lag] - mean); n++; } return a / n; };
      let best = 8;
      for (let lag = 8; lag < 45; lag++) if (like(lag) > like(best)) best = lag;
      expect(best / 10 / size, soft ? 'wool' : 'cord').toBeGreaterThan(0.5);
      expect(best / 10 / size, soft ? 'wool' : 'cord').toBeLessThan(0.82);
    }
  });

  it('has hairs on all sides and beyond its outline, cord fewer', () => {
    let left = 0, right = 0, above = 0;
    for (let i = 0; i < hairs.positions.length; i += 3) { const [x, y, z] = hairs.positions.subarray(i, i + 3), d = y - 2 * Math.sin(x / 6); if (d < -1.9) left++; if (d > 1.9) right++; if (z - step(x) > 3.4) above++; }
    expect(Math.min(left, right, above)).toBeGreaterThan(200);
    expect(Math.max(left, right) / Math.min(left, right)).toBeLessThan(2);
    expect(make(false).hairs.positions.length).toBeLessThan(0.7 * hairs.positions.length);
  });

  it('is the same every time, with sound normals and few enough triangles', () => {
    expect(make().body.positions).toEqual(body.positions);
    expect(body.indices.length / 3).toBeLessThan(90000); // (50 mm of it)
    for (let i = 0; i < body.normals.length; i += 3) expect(Math.hypot(body.normals[i], body.normals[i + 1], body.normals[i + 2])).toBeCloseTo(1, 3);
    expect(body.positions.every(Number.isFinite)).toBe(true);
  });

  it('takes its line from the picture of the yarn, bows and all', () => {
    const spec = { kind: 'yarn', x: 0, y: 0, sizeMm: 2.5, color: '#aa2222', seed: 9, skill: 1, yarn: 'wool', path: [[0, 0], [300, 0], [600, 100]] } as const, lines = yarnLines(spec as unknown as Parameters<typeof yarnLines>[0], 10);
    expect(lines.length).toBeGreaterThan(5); // (the line, two loops and two ends at each end, two knots)
    const xs = lines[0].pts.map((p) => p[0]);
    expect(Math.min(...xs)).toBeCloseTo(0, 0);
    expect(Math.max(...xs)).toBeCloseTo(60, 0);
    const near = lines[1].pts.map(([x, y]) => Math.min(Math.hypot(x, y), Math.hypot(x - 60, y - 10)));
    expect(Math.min(...near)).toBeLessThan(1);
  });

  it('lies in calm curves: short kinks go, wide bends and the ends stay', () => {
    const pts = (tight: number): [number, number][] => Array.from({ length: 201 }, (_, i) => [0.5 * i, 6 * Math.sin(i / 20) + tight * Math.sin(i / 2)]), as = (x: number, y: number): [number, number] => [x + 5, y];
    const [calm] = laidLines([{ ...line, pts: pts(0.8) }], 3.4, as), wide = pts(0);
    calm.pts.forEach(([, y], i) => { if (i > 12 && i < 188) expect(Math.abs(y - wide[i][1])).toBeLessThan(0.35); });
    expect(calm.pts[0][0]).toBeCloseTo(5, 5);
    expect(calm.pts[200][0]).toBeCloseTo(105, 5);
    // (a bow is tied: it keeps its shape)
    expect(laidLines([line, { ...line, pts: pts(0.8) }], 3.4, as)[1].pts[7]).toEqual(as(...pts(0.8)[7]));
  });

  it('finds what lies below it', () => {
    const plate = (x0: number, x1: number, z: number) => ({ positions: Float32Array.from([x0, 0, z, x1, 0, z, x1, 9, z, x0, 9, z]), normals: new Float32Array(12), indices: Uint32Array.from([0, 1, 2, 0, 2, 3]), material: 0 });
    const at = topOf([plate(0, 20, 0.3), plate(10, 20, 0.6)], Float32Array.from([1, 1, 0, 19, 8, 0]), 3);
    expect(at(5, 5)).toBeCloseTo(0.3, 5);
    expect(at(15, 5)).toBeCloseTo(0.6, 5);
    expect(at(-2, 5)).toBe(0);
  });
});
