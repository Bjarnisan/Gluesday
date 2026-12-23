import { describe, expect, it } from 'vitest';
import { yarnLines, type YarnLine } from '../../../craftbox/sprites';
import { squeezedField, squeezedGlue } from '../squeezed';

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
    expect(Math.min(...longs)).toBeGreaterThan(3);
    expect(Math.max(...longs)).toBeLessThan(19);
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

  it('comes out under a clumsy hand and never under a good one', () => {
    const spec = (skill: number) => ({ kind: 'yarn', x: 0, y: 0, sizeMm: 3, color: '#aa2222', seed: 9, skill, yarn: 'wool', path: [[0, 0], [1500, 0]] }) as unknown as Parameters<typeof yarnLines>[0];
    expect(yarnLines(spec(0.1), 10)[0].glue!.length).toBeGreaterThan(2);
    for (const k of [0.7, 1]) expect(yarnLines(spec(k), 10).flatMap((l) => l.glue ?? [])).toEqual([]);
  });
});
