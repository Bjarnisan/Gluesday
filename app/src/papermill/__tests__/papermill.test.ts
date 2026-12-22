import { describe, expect, it } from 'vitest';
import { Tub, area, mixPulp } from '../pulp';
import { thickness, valueNoise } from '../sheet';

const square = (s: number): [number, number][] => [[-s, -s], [s, -s], [s, s], [-s, s]];

describe('paper mill', () => {
  it('mixes dyed pulp, not light', () => {
    const [r, g, b] = mixPulp([{ colour: [192, 40, 45], mass: 1 }, { colour: [47, 107, 69], mass: 1 }]);
    expect(r).toBeGreaterThan(g); // a brown grey, not a yellow
    expect(Math.max(r, g, b)).toBeLessThan(150);
    const pale = mixPulp([{ colour: [248, 248, 245], mass: 9 }, { colour: [192, 40, 45], mass: 1 }]);
    expect(pale[0]).toBeGreaterThan(200);
    expect(pale[0] - pale[1]).toBeGreaterThan(20);
  });

  it('stirring tears tissue before cardstock and leaves foil and the keepsake whole', () => {
    const tub = new Tub(240, 172, 3);
    const add = (kind: 'card' | 'tissue' | 'foil', keep?: string) => tub.add({ kind, keep, ring: square(12), x: 120, y: 60, a: 0, tex: 0, u: 20, v: 20, colour: [200, 40, 40] });
    add('tissue');
    add('card');
    add('foil');
    add('card', 'red');
    for (let i = 0; i < 90; i++) {
      tub.swirl = 2;
      tub.step(1 / 30);
    }
    const of = (kind: string) => tub.flakes.filter((f) => f.kind === kind);
    expect(of('tissue').reduce((n, f) => n + area(f.ring), 0)).toBeLessThan(area(square(12)) * 0.5);
    expect(of('foil')).toHaveLength(1);
    expect(tub.flakes.filter((f) => f.keep)).toHaveLength(1);
    expect(tub.fibres.length).toBeGreaterThan(20);
  });

  it('is exactly even at God-like and lumpy at Daycare', () => {
    const n = valueNoise(6);
    const at = (skill: number) => Array.from({ length: 200 }, (_, i) => thickness(skill, (i * 7.3) % 150, (i * 3.1) % 106, 150, 106, 1.4, n));
    expect(new Set(at(1))).toEqual(new Set([1]));
    const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
    expect(spread(at(0))).toBeGreaterThan(spread(at(0.85)) * 3);
  });
});
