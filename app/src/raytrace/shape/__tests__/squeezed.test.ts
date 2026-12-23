import { describe, expect, it } from 'vitest';
import { yarnLines, type YarnLine } from '../../../craftbox/sprites';
import { domed } from '../../matter/bead';
import { SQUEEZED, seated, squeezedField, squeezedGlue } from '../squeezed';

const R = 1.7, line: YarnLine = { pts: Array.from({ length: 161 }, (_, i): [number, number] => [0.5 * i, 3 * Math.sin(i / 25)]), lift: Array.from({ length: 161 }, () => 0), thin: 1 };
const same = (x: number, y: number): [number, number] => [x + 10, y + 60];
const beads = Array.from({ length: 12 }, (_, k) => ({ spot: { at: 60 + 3 * k, way: k % 2 ? 1.5 : -1.5, much: 0.6 }, seed: 40 + k }));
/** Its spots on the card: along the yarn, and across (y down, + = below it). */
const inside = (b: (typeof beads)[number]): [number, number][] => {
  const f = squeezedField(line, b.spot, R, b.seed, same)!, out: [number, number][] = [];
  f.d.forEach((d, k) => { if (d > 0) { const x = f.x0 + (k % f.w) * f.step - 10; out.push([x, f.y0 + Math.floor(k / f.w) * f.step - 60 - 3 * Math.sin(x / 12.5)]); } });
  return out;
};

describe('glue that came out beside yarn', () => {
  it('is a long bead on one side only, out from under the yarn, of many lengths and widths', () => {
    const longs: number[] = [], wides: number[] = [];
    for (const b of beads) {
      const all = inside(b), below = b.spot.way > 0 ? 1 : -1, across = all.map((p) => p[1] * below), along = all.map((p) => p[0]);
      expect(Math.min(...across)).toBeGreaterThan(-0.75 * R);
      expect(Math.max(...across)).toBeGreaterThan(R);
      longs.push(Math.max(...along) - Math.min(...along));
      wides.push(Math.max(...across) - R);
    }
    // (the letter K: 5 to 16 mm, up to 3 mm)
    expect(Math.min(...longs)).toBeGreaterThan(4.5);
    expect(Math.max(...longs)).toBeLessThan(17.5);
    expect(Math.max(...longs) / Math.min(...longs)).toBeGreaterThan(1.6);
    expect(Math.max(...wides)).toBeLessThan(3.6);
    expect(Math.max(...wides) / Math.min(...wides)).toBeGreaterThan(1.6);
  });

  it('becomes bodies of glue that lie on the card, the same every time', () => {
    const l = { ...line, glue: beads.map((b) => b.spot) }, step = (x: number): number => (x > 45 ? 0.6 : 0.3), made = () => squeezedGlue([l], 2 * R, 5, same, step, 148, 105);
    const all = made();
    expect(all.length).toBe(beads.length);
    for (const m of all) for (let i = 0; i < m.position.length; i += 3) {
      if (Math.abs(m.position[i] - 45) < 1.5) continue;
      expect(m.position[i + 1]).toBeLessThan(0);
      const up = m.position[i + 2] - step(m.position[i]);
      expect(up).toBeGreaterThan(0);
      expect(up).toBeLessThan(0.6);
    }
    expect(made()).toEqual(all);
  });

  it('meets the card at a low angle and is much wider than high', () => {
    const l = { ...line, glue: beads.map((b) => b.spot) };
    for (const m of squeezedGlue([l], 2 * R, 5, same, () => 0.3, 148, 105)) {
      const b = domed({ positions: m.position, normals: m.normal, uvs: Float32Array.from({ length: m.glue.length / 2 }, (_, i) => m.glue[4 * (i >> 1) + (i & 1)]), indices: m.index, material: 0 }, m.topCount, SQUEEZED), rises: number[] = [];
      let high = 0;
      for (let i = 0; i < b.positions.length; i += 3) high = Math.max(high, b.positions[i + 2] - 0.3);
      // (the steepness of its top beside the outline)
      for (let i = 0; i < b.normals.length / 3; i++) if (b.normals[3 * i + 2] > 0.3 && m.glue[4 * i + 1] > 0.05 && m.glue[4 * i + 1] < 0.35) rises.push(Math.hypot(b.normals[3 * i], b.normals[3 * i + 1]) / b.normals[3 * i + 2]);
      rises.sort((p, q) => p - q);
      // (no gap is left under its outline, and only its foot goes down)
      const down = seated(b);
      let outline = 0;
      for (let i = 0; i < b.positions.length / 3; i++) {
        const z = down.positions[3 * i + 2], d = m.glue[4 * i + 1];
        if (d < 0.02) { outline++; expect(z).toBeLessThan(0.3); expect(z).toBeGreaterThan(0.2); }
        if (d > 0.5) expect(z).toBe(b.positions[3 * i + 2]);
      }
      expect(outline).toBeGreaterThan(20);
      expect(rises.length).toBeGreaterThan(20);
      expect(rises[rises.length >> 1]).toBeLessThan(0.5);
      expect(high).toBeGreaterThan(0.15);
      expect(high).toBeLessThan(0.85);
    }
  });

  it('comes out under a clumsy hand and never under a good one', () => {
    const spec = (skill: number) => ({ kind: 'yarn', x: 0, y: 0, sizeMm: 3, color: '#aa2222', seed: 9, skill, yarn: 'wool', path: [[0, 0], [1500, 0]] }) as unknown as Parameters<typeof yarnLines>[0];
    expect(yarnLines(spec(0.1), 10)[0].glue!.length).toBeGreaterThan(2);
    for (const k of [0.7, 1]) expect(yarnLines(spec(k), 10).flatMap((l) => l.glue ?? [])).toEqual([]);
  });
});
