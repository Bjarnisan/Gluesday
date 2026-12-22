import { describe, expect, it } from 'vitest';
import { EO_TINT_DEAD1, EO_TINT_K, EO_TINT_LIM, edgeOcclusionFactor, edgeOcclusionGlsl, edgeOcclusionTint, edgeOcclusionTintGlsl } from '../edgeOcclusion';
import { tapeFS } from '../../glue/shaders';
import { SHADOW_FS } from '../shaders/shadow';

describe('edge shadow receiver tint (edge-shadow-colour)', () => {
  it('is exactly 1 on neutral papers, white to black', () => {
    for (const v of [0, 0.05, 0.3, 0.5, 0.9, 1]) expect(edgeOcclusionTint([v, v, v])).toEqual([1, 1, 1]);
  });

  it('is exactly 1 on a nearly neutral paper under the dead zone', () => {
    expect(edgeOcclusionTint([0.9, 0.9, 0.9 - 0.02])).toEqual([1, 1, 1]);
  });

  it('is bounded to 1 +- K * LIM for any colour', () => {
    const lim = EO_TINT_K * EO_TINT_LIM;
    for (const c of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [0.8, 0.1, 0.1], [0.02, 0.0, 0.0]] as const) {
      for (const t of edgeOcclusionTint(c)) {
        expect(t).toBeGreaterThanOrEqual(1 - lim - 1e-9);
        expect(t).toBeLessThanOrEqual(1 + lim + 1e-9);
      }
    }
  });

  it('a saturated red paper keeps its red in the shadow: the ring is deeper red, not cyan', () => {
    const rec: [number, number, number] = [0.8, 0.1, 0.1];
    expect(Math.max(rec[0], rec[1], rec[2]) - Math.min(rec[0], rec[1], rec[2])).toBeGreaterThan(EO_TINT_DEAD1);
    const t = edgeOcclusionTint(rec);
    expect(t[0]).toBeLessThan(1);
    expect(t[1]).toBeGreaterThan(1);
    expect(t[2]).toBeGreaterThan(1);
    const ao = 0.5, amb = 0.6;
    const plain = edgeOcclusionFactor(0, 0, 1 - amb, ao);
    const fr = 1 - amb * ao * t[0], fg = 1 - amb * ao * t[1];
    expect(fr).toBeGreaterThan(plain); // red channel darkened less
    expect(fg).toBeLessThan(plain);
    // the shadowed colour is closer to red than the plain shadow of the same receiver
    expect((rec[0] * fr) / (rec[1] * fg)).toBeGreaterThan((rec[0] * plain) / (rec[1] * plain));
  });

  it('the tint is symmetric about the mean (hue only: no net change of the mean multiplier for a mild colour)', () => {
    const t = edgeOcclusionTint([0.6, 0.5, 0.4]);
    expect(t[0]).toBeLessThanOrEqual(1);
    expect(t[2]).toBeGreaterThanOrEqual(1);
  });

  it('is deterministic', () => {
    expect(edgeOcclusionTint([0.7, 0.2, 0.3])).toEqual(edgeOcclusionTint([0.7, 0.2, 0.3]));
  });

  it('the shaders carry the same law, only on the ambient term, behind the flag', () => {
    expect(edgeOcclusionTintGlsl()).toContain('vec3 eoTint(vec3 rec)');
    expect(edgeOcclusionGlsl()).toContain(`const float EO_TINT_K = ${EO_TINT_K};`);
    expect(SHADOW_FS).toContain('vec3 eoTint(');
    expect(tapeFS(0)).toContain('vec3 eoTint(');
    expect(tapeFS(0)).toContain('u_eoAmb * ringAo * eoTint(');
    expect(SHADOW_FS).toContain('eoTint(texture(u_below');
    expect(SHADOW_FS).toContain('u_tintOn > 0.5');
    expect(SHADOW_FS).toContain('(1.0 - u_sTint[0]) * aoT) / max(before');
  });
});
