import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../model/factory';
import { mirrorChance } from '../fonts/layout';
import { placeByHand } from './placeByHand';

const project = createProject();

/** RMS offset (mm) and turn (deg) of many new pieces at a skill. */
function scatter(skill: number): [number, number] {
  let d2 = 0, r2 = 0;
  const n = 400;
  for (let i = 0; i < n; i++) {
    const l = createShapeLayer(project, 'star');
    l.seed = 1000 + i;
    l.look = { cut: { skill } };
    const { x, y } = l.transform;
    placeByHand(l, project);
    d2 += ((l.transform.x - x) ** 2 + (l.transform.y - y) ** 2) * (25.4 / project.canvas.dpi) ** 2;
    r2 += ((l.transform.rotation * 180) / Math.PI) ** 2;
  }
  return [Math.sqrt(d2 / n), Math.sqrt(r2 / n)];
}

describe('new pieces land slightly crooked', () => {
  it('is exact at God-like and grows toward Daycare', () => {
    expect(scatter(1)).toEqual([0, 0]);
    const [wm, wd] = scatter(0.5), [dm, dd] = scatter(0);
    expect(wm).toBeGreaterThan(0.5);
    expect(wm).toBeLessThan(1.3);
    expect(wd).toBeGreaterThan(1.3);
    expect(wd).toBeLessThan(2.8);
    expect(dm).toBeGreaterThan(2.3);
    expect(dm).toBeLessThan(4);
    expect(dd).toBeGreaterThan(6);
    expect(dd).toBeLessThan(10);
  });

  it('gives the same piece the same place', () => {
    const make = () => {
      const l = createShapeLayer(project, 'star');
      l.seed = 7;
      l.transform = { ...l.transform, x: 100, y: 100, rotation: 0.3 };
      return placeByHand(l, project).transform;
    };
    expect(make()).toEqual(make());
  });
});

describe('mirrored letters', () => {
  it('about a quarter at Daycare, a tenth at Kindergarten, none from Weekend crafter', () => {
    expect(mirrorChance(0)).toBeCloseTo(0.25);
    expect(mirrorChance(0.25)).toBeCloseTo(0.1);
    for (const s of [0.5, 0.75, 1]) expect(mirrorChance(s)).toBe(0);
  });
});
