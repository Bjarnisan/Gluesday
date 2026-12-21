import { describe, expect, it } from 'vitest';
import { cutPiece } from '..';
import { charProfile } from '../burned';
import { lookFor, MM, treeSource } from './fixtures';

const variance = (a: Float32Array) => {
  let m = 0;
  for (const v of a) m += v;
  m /= a.length;
  let s = 0;
  for (const v of a) s += (v - m) * (v - m);
  return s / a.length;
};

function meta(skill: number) {
  const m = cutPiece(treeSource(50, lookFor('burned', skill)), MM).meta!;
  return { w: m.charWidthCv, i: m.charIntensityCv };
}

describe('burned char evenness by skill', () => {
  it('God-like (ladder 1) has perfectly even char: zero width and intensity variance', () => {
    const m = meta(1);
    expect(m.w).toBe(0);
    expect(m.i).toBe(0);
    const p = charProfile(7, 200, m.w, m.i);
    expect(variance(p.width)).toBe(0);
    expect(variance(p.intensity)).toBe(0);
  });
  it('Daycare is more uneven than Master, which is uneven too', () => {
    const d = meta(0), k = meta(0.25), ma = meta(0.75);
    expect(d.w).toBeGreaterThan(k.w);
    expect(k.w).toBeGreaterThan(ma.w);
    expect(ma.w).toBeGreaterThan(0);
    const pd = charProfile(7, 400, d.w, d.i), pm = charProfile(7, 400, ma.w, ma.i);
    expect(variance(pd.width)).toBeGreaterThan(variance(pm.width));
    expect(variance(pd.intensity)).toBeGreaterThan(variance(pm.intensity));
    expect(variance(pm.width)).toBeGreaterThan(0);
  });
});
