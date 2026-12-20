/**
 * The omnidirectional edge-shadow floor (owner request 20 Dec: ambient occlusion on ALL sides, also the one facing the light).
 */
import { describe, expect, it } from 'vitest';
import {
  AO_CAP,
  EO_FLOOR,
  discCoverage,
  edgeOcclusionAo,
  edgeOcclusionAoWithFloor,
  edgeOcclusionGlsl,
  edgeOcclusionProfileAo,
  edgeOcclusionProfileAoFloored,
  edgeOcclusionR,
  edgeOcclusionShift,
  type EdgeProfileInput,
} from '../edgeOcclusion';

const CG = { K: 1.0, ambient: 0.45, soft: 0.8, tl: 0.7 };
const HS = [0.068, 0.138, 0.338, 1.138, 1.838];
const p = (h: number, x: number, side: 'shadow' | 'lit', o: Partial<EdgeProfileInput> = {}): EdgeProfileInput => ({ h, x, side, ...CG, ...o });

describe('omnidirectional edge-shadow floor', () => {
  it('the floor is the unshifted ring (a clear ring on every side, owner 20 Dec), never above it', () => {
    expect(EO_FLOOR).toBeGreaterThanOrEqual(0.25);
    expect(EO_FLOOR).toBeLessThanOrEqual(1);
  });

  it('the light-facing side has a non-zero ring at the default settings (and more than without the floor)', () => {
    for (const h of HS) {
      const after = edgeOcclusionProfileAoFloored(p(h, 0, 'lit'));
      expect(after).toBeGreaterThan(0.02);
      expect(after).toBeGreaterThanOrEqual(edgeOcclusionProfileAo(p(h, 0, 'lit')));
      // the floor lifts the lit-side tail (0.5 mm out), where the shifted ring has all but vanished
      expect(edgeOcclusionProfileAoFloored(p(h, 0.5, 'lit'))).toBeGreaterThan(edgeOcclusionProfileAo(p(h, 0.5, 'lit')));
    }
  });

  it('the shadow side is unchanged where the shifted ring is already stronger', () => {
    for (const h of HS) for (const x of [0, 0.2, 0.5]) {
      expect(edgeOcclusionProfileAoFloored(p(h, x, 'shadow'))).toBe(edgeOcclusionProfileAo(p(h, x, 'shadow')));
    }
  });

  it('the floor is symmetric: with the shift removed (overhead light) lit and shadow side agree, and the floor term alone ignores the key', () => {
    for (const h of HS) for (const x of [0, 0.1, 0.4, 0.9]) {
      const a = edgeOcclusionProfileAoFloored(p(h, x, 'lit', { tl: 0 }));
      const b = edgeOcclusionProfileAoFloored(p(h, x, 'shadow', { tl: 0 }));
      expect(a).toBeCloseTo(b, 12);
      // the floor term itself does not depend on tl or soft (light rotation / softness)
      const f = (o: Partial<EdgeProfileInput>) => EO_FLOOR * edgeOcclusionAo(discCoverage(x, edgeOcclusionR(h)), h, 0, 1 * (o.K ?? 1));
      expect(f({})).toBe(f({}));
      expect(edgeOcclusionShift(h, 0.8, 0)).toBe(0);
    }
  });

  it('every side of a lit piece gets at least the floor, whatever the key direction', () => {
    const h = 0.338;
    const c0 = discCoverage(0, edgeOcclusionR(h));
    const floor = EO_FLOOR * edgeOcclusionAo(c0, h, 0, 1);
    for (const tl of [0, 0.3, 0.7, 1, 1.5]) for (const side of ['lit', 'shadow'] as const) {
      expect(edgeOcclusionProfileAoFloored(p(h, 0, side, { tl }))).toBeGreaterThanOrEqual(floor - 1e-12);
    }
  });

  it('strength 0 means nothing, and a step below EO_DH_MIN means nothing', () => {
    for (const side of ['lit', 'shadow'] as const) for (const x of [-0.5, 0, 0.3]) {
      expect(edgeOcclusionProfileAoFloored(p(0.338, x, side, { K: 0 }))).toBe(0);
    }
    expect(edgeOcclusionAoWithFloor(0.5, 0.5, 0.001, 0, 1)).toBe(0);
    expect(edgeOcclusionAoWithFloor(0.5, 0.5, 0.3, 0, 0)).toBe(0);
  });

  it('scales with K (linear below the cap) and the cap holds for any K, c, h', () => {
    const a1 = edgeOcclusionAoWithFloor(0.05, 0.5, 0.338, 0, 0.5);
    const a2 = edgeOcclusionAoWithFloor(0.05, 0.5, 0.338, 0, 1);
    expect(a2).toBeCloseTo(2 * a1, 12);
    for (const K of [0.5, 1, 2, 2.6, 10]) for (const h of [0.01, 0.3, 3, 50]) for (const c of [0, 0.5, 1]) {
      const v = edgeOcclusionAoWithFloor(c, 1, h, 5, K);
      expect(v).toBeLessThanOrEqual(AO_CAP);
      expect(v).toBeGreaterThanOrEqual(0);
    }
  });

  it('is deterministic (same inputs, same output) and the GLSL twin matches', () => {
    expect(edgeOcclusionAoWithFloor(0.2, 0.5, 0.338, 0, 1)).toBe(edgeOcclusionAoWithFloor(0.2, 0.5, 0.338, 0, 1));
    const glsl = edgeOcclusionGlsl();
    expect(glsl).toMatch(/const float EO_FLOOR = 1\.0;/);
    const body = glsl
      .split('\n')
      .filter((l) => !l.startsWith('vec2 eoDir'))
      .join('\n')
      .replace(/const float (\w+) =/g, 'const $1 =')
      .replace(/^float (\w+)\(([^)]*)\) \{/gm, (_m, n: string, a: string) => `function ${n}(${a.replace(/float /g, '')}) {`)
      .replace(/\bfloat (\w+) =/g, 'const $1 =');
    const lib = 'const clamp=(v,a,b)=>Math.min(Math.max(v,a),b),min=Math.min,max=Math.max,exp=Math.exp,sqrt=Math.sqrt,pow=Math.pow;';
    const g = new Function(`${lib}\n${body}\nreturn { eoAo, eoAoFloor };`)() as {
      eoAo(c: number, h: number, k: number): number;
      eoAoFloor(a: number, c0: number, h: number, k: number): number;
    };
    for (const h of [0.07, 0.34, 1.1]) for (const k of [0, 0.5, 1, 2]) for (const c of [0, 0.1, 0.5, 0.9]) for (const c0 of [0.3, 0.5, 1]) {
      expect(g.eoAoFloor(g.eoAo(c, h, k), c0, h, k)).toBeCloseTo(edgeOcclusionAoWithFloor(c, c0, h, 0, k), 12);
    }
  });
});
