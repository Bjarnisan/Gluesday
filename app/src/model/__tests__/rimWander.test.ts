/** The pale cut side of a printed piece is wide here and gone there (model/rimWander.ts), only on pieces made from now on. */
import { describe, expect, it } from 'vitest';
import { RIM_GLSL, rimShare, rimWander } from '../rimWander';
import { createShapeLayer, createProject } from '../factory';
import { resolveLook } from '../look';

/** The shares along 400 mm of a round outline. */
const along = (skill: number): number[] => {
  const a = rimWander({ skill, unevenRim: true });
  return Array.from({ length: 800 }, (_, i) => rimShare(30 + 63 * Math.cos(i / 127), 40 + 63 * Math.sin(i / 127), a));
};
const spread = (v: number[]) => {
  const m = v.reduce((s, x) => s + x, 0) / v.length;
  return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length);
};

describe('the rim of a printed piece', () => {
  it('wanders by skill: Daycare most, God-like exactly even', () => {
    const by = [0, 0.25, 0.5, 0.75, 1].map((s) => spread(along(s)));
    for (let i = 1; i < by.length; i++) expect(by[i]).toBeLessThan(by[i - 1]);
    expect(along(1).every((v) => v === 1)).toBe(true);
  });

  it('is gone on some stretches of an ordinary cut and wide on others', () => {
    const v = along(0.5), none = v.filter((x) => x === 0).length / v.length;
    expect(none).toBeGreaterThan(0.1);
    expect(none).toBeLessThan(0.5);
    expect(Math.max(...v)).toBeGreaterThan(1.5);
  });

  it('is a mark of new pieces: an earlier piece keeps an even rim', () => {
    const p = createProject({ styleId: 'cutglue', sizeMm: { w: 150, h: 100 }, name: 'rim' });
    const l = createShapeLayer(p, 'circle', '#b3202a');
    expect(resolveLook(p, l).cut.unevenRim).toBe(true);
    for (const drawV of [undefined, 6] as const) {
      const old = resolveLook(p, { ...l, drawV }).cut;
      expect(old.unevenRim).toBeUndefined();
      expect(rimWander(old)).toBe(0);
    }
  });

  it('has the same waves in the shader', () => {
    expect(RIM_GLSL).toContain('sin(dot(p, vec2(0.61, 0.27)) + 1.3)');
    expect(RIM_GLSL).toContain('uniform float u_rimWander;');
  });
});
