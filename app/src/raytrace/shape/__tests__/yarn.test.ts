import { describe, expect, it } from 'vitest';
import { yarnLines } from '../../../craftbox/sprites';
import { topOf } from '../onGlue';
import { laidLines, yarnFibres, yarnMeshes } from '../yarn';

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

  it('is twisted like real yarn: loose, drifting wool with ridges about 0.8 of its width apart, hard and even cord with 0.6', () => {
    const long = { pts: Array.from({ length: 401 }, (_, i): [number, number] => [0.5 * i, 0]), lift: Array.from({ length: 401 }, () => 0), thin: 1 };
    const twist = (soft: boolean): { ridge: number; drift: number; swell: number } => {
      // one ply after another, ring after ring (yarn.ts): the middle of a ring says how far round the yarn its ply is there
      const P = yarnMeshes([long], { ...look, soft }, (x, y) => [x, y], () => 0, 3).body.positions, plies = soft ? 6 : 3, round = soft ? 30 : 40, n = Math.floor(P.length / 3 / plies / round), size = soft ? 3 * 1.12 : 3;
      const mid = (i: number): number[] => [0, 1, 2].map((c) => { let a = 0; for (let k = 0; k < round; k++) a += P[3 * (i * round + k) + c]; return a / round; });
      const at = Array.from({ length: n }, (_, i) => mid(i)), z0 = at.reduce((a, p) => a + p[2], 0) / n, turned = [0], thick: number[] = [];
      for (let i = 1; i < n; i++) { const d = Math.atan2(at[i][2] - z0, at[i][1]) - Math.atan2(at[i - 1][2] - z0, at[i - 1][1]); turned.push(turned[i - 1] + Math.atan2(Math.sin(d), Math.cos(d))); }
      for (let i = 20; i < n - 20; i++) thick.push(Math.max(...Array.from({ length: round }, (_, k) => Math.hypot(...[0, 1, 2].map((c) => P[3 * (i * round + k) + c] - at[i][c])))));
      // (over 6 mm each: the pressed underside makes single rings uneven)
      const each = Math.round(6 / (at[n >> 1][0] - at[(n >> 1) - 1][0])), leads: number[] = [];
      for (let i = 20; i + each < n - 20; i += each) leads.push((2 * Math.PI * (at[i + each][0] - at[i][0])) / Math.abs(turned[i + each] - turned[i]));
      const mean = (a: number[]): number => a.reduce((x, v) => x + v, 0) / a.length, spread = (a: number[]): number => Math.sqrt(mean(a.map((v) => (v - mean(a)) ** 2))) / mean(a);
      return { ridge: mean(leads) / plies / size, drift: spread(leads), swell: spread(thick) };
    };
    const wool = twist(true), cord = twist(false);
    expect(wool.ridge).toBeGreaterThan(0.72);
    expect(wool.ridge).toBeLessThan(0.92);
    expect(cord.ridge).toBeGreaterThan(0.55);
    expect(cord.ridge).toBeLessThan(0.7);
    // (its pitch differs by a tenth from stretch to stretch, up to a quarter; cord's hardly)
    expect(wool.drift).toBeGreaterThan(0.07);
    expect(cord.drift).toBeLessThan(0.04);
    expect(wool.swell).toBeGreaterThan(2 * cord.swell);
  });

  it('has fibres along its plies that leave its colour as it was, without a seam', () => {
    const { tex, mean } = yarnFibres(0.3), row = (y: number): number[] => Array.from({ length: tex.width }, (_, x) => tex.data[4 * (y * tex.width + x)]), diff = (a: number[], b: number[]): number => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.75);
    // (white wool too gives back no more light than it gets, and red wool keeps the full play of light and dark)
    const linear = (b: number): number => (b / 255 <= 0.04045 ? b / 255 / 12.92 : ((b / 255 + 0.055) / 1.055) ** 2.4), peak = (c: number): number => { const f = yarnFibres(c); let m = 0; for (let i = 0; i < f.tex.data.length; i += 4) m = Math.max(m, f.tex.data[i]); return (c * linear(m)) / f.mean; };
    for (const c of [0.1, 0.5, 0.7, 0.85, 0.94]) expect(peak(c)).toBeLessThan(0.97);
    expect(peak(0.3)).toBeGreaterThan(0.3 * 1.3);
    // (much more alike along than across)
    const across = row(300), shifted = [...across.slice(4), ...across.slice(0, 4)];
    expect(diff(across, row(304))).toBeLessThan(0.4 * diff(across, shifted));
    const { uvs, indices } = body;
    expect(uvs!.every((v) => v >= 0 && v <= 1)).toBe(true);
    let jump = 0;
    for (let t = 0; t < indices.length - 6 * 200; t += 3) for (let c = 0; c < 2; c++) { const v = [0, 1, 2].map((k) => uvs![2 * indices[t + k] + c]); jump = Math.max(jump, Math.max(...v) - Math.min(...v)); }
    expect(jump).toBeLessThan(0.25);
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
