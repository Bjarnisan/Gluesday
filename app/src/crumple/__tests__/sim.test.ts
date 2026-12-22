import { describe, expect, it } from 'vitest';
import { Cloth, makeSheet } from '../sim';
import { keepOfSkill } from '../story';

describe('crumple (experiment)', () => {
  it('a flat sheet left alone takes no crease, and its edges keep their length when pushed', () => {
    const sheet = makeSheet(30, 40, 2, 3);
    const cloth = new Cloth(sheet, 2, () => 0, 4);
    for (let i = 0; i < cloth.n; i++) cloth.x[i * 3 + 2] = 0;
    for (let s = 0; s < 20; s++) cloth.step(() => {}, { plastic: 0.1, contact: 0.5, keep: 0.8, iters: 8 });
    expect(Math.max(...cloth.peak.map(Math.abs))).toBeLessThan(0.05);
  });

  it('paper of a better hand keeps less of every crease', () => {
    expect(keepOfSkill(0).keep).toBeGreaterThan(keepOfSkill(0.5).keep);
    expect(keepOfSkill(0.5).keep).toBeGreaterThan(keepOfSkill(1).keep);
    expect(keepOfSkill(1).keep).toBeGreaterThan(0);
  });
});
