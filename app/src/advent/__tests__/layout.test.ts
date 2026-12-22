import { describe, expect, it } from 'vitest';
import { layoutDoors, type Box } from '../layout';

const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
const clear: Box[] = [[10, 8, 117, 40], [45, 48, 82, 95]];

describe('advent doors', () => {
  it('lays 24 doors, apart from each other and off the face and the greeting', () => {
    for (const seed of [1, 7, 20261201]) {
      const doors = layoutDoors(127, 178, clear, 0.6, seed);
      expect(doors.map((d) => d.day)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
      expect(new Set(doors.map((d) => d.label)).size).toBe(24);
      for (const d of doors) {
        const hidden = clear.reduce((s, k) => s + overlap(d.box, k), 0) / ((d.box[2] - d.box[0]) * (d.box[3] - d.box[1]));
        expect(hidden).toBeLessThan(0.17);
        for (const o of doors) if (o !== d) expect(overlap(d.box, o.box)).toBe(0);
      }
    }
  });
  it('at Daycare two doors share a number and one opens the wrong way', () => {
    const doors = layoutDoors(127, 178, clear, 0, 5);
    expect(new Set(doors.map((d) => d.label)).size).toBe(23);
    expect(doors.filter((d) => d.hinge === 'top')).toHaveLength(1);
  });
});
