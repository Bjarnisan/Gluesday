/**
 * Edge shadow, the pure half (docs/EDGE_OCCLUSION.md sections 3, 5 and 8 G1 to G4, G6 to G8 as formulas, G16 as formulas).
 * Unit tests plus property-style randomised tests (a seeded generator: the same cases on every run).
 */
import { describe, expect, it } from 'vitest';
import {
  AO_CAP,
  EDGE_AO_REACH_MM,
  EDGE_GLSL_CONSTANTS,
  EDGE_SHADOW_MAX,
  EDGE_SHADOW_STEP,
  EO_DH_MIN,
  EO_E0,
  EO_RCAP,
  EO_RK,
  EO_REACH_PAD,
  EO_RMIN,
  EO_SCENE_REACH_MM,
  EO_TOP,
  EO_VARIANT_TRIM,
  discCoverage,
  edgeOcclusionAo,
  edgeOcclusionDir,
  edgeOcclusionFactor,
  edgeOcclusionGlsl,
  edgeOcclusionO0,
  edgeOcclusionOn,
  edgeOcclusionProfile,
  edgeOcclusionProfileAo,
  edgeOcclusionR,
  edgeOcclusionReach,
  edgeOcclusionSceneReach,
  edgeOcclusionShape,
  edgeOcclusionShift,
  edgeOcclusionSoft,
  edgeOcclusionStrength,
  edgeOcclusionTranslucent,
  edgeShadowText,
  edgeShadowWord,
  type EdgeProfileInput,
} from '../edgeOcclusion';
import { captureFor } from '../../model/capture';
import { PAPER_TYPES, getPaperType } from '../../model/papers';

/** Small seeded generator (mulberry32): deterministic property cases. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Log-spaced grid from a to b. */
const logGrid = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a * Math.pow(b / a, i / (n - 1)));

/** The step heights of section 3.1 (thickness + the Cut & Glue layer 0.0375 mm), in the order of G1. */
const PAPER_H: ReadonlyArray<readonly [string, number]> = [
  ['tissue', 0.068],
  ['printer', 0.138],
  ['kraft', 0.188],
  ['cardstock', 0.338],
  ['watercolour', 0.488],
  ['printer on foam', 1.138],
  ['cardboard', 1.838],
];

/** The default Cut & Glue light of section 3.3 (daylight window): soft 0.8, tl 0.70, ambient share 0.45, K 1.0 (the Cut & Glue Edge shadow since the owner asked for a darker, quicker-fading shadow; was 0.85 here and 0.7 in the style). */
const CG = { K: 1.0, ambient: 0.45, soft: 0.8, tl: 0.7 };
const prof = (h: number, x: number, side: 'shadow' | 'lit', over: Partial<EdgeProfileInput> = {}) => edgeOcclusionProfile({ h, x, side, ...CG, ...over });

/** First distance (mm) at which the darkening has recovered to `frac` of the foot, by bisection (the profile is monotone). */
function recovery(h: number, frac: number, over: Partial<EdgeProfileInput> = {}): number {
  const d0 = 1 - prof(h, 0, 'shadow', over);
  const target = d0 * (1 - frac);
  let lo = 0;
  let hi = 6;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (1 - prof(h, mid, 'shadow', over) > target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

describe('the two laws (G1)', () => {
  it('match the table of section 3.2', () => {
    const rows: Array<[number, number, number]> = [
      [0.068, 0.66, 0.15],
      [0.138, 0.72, 0.34],
      [0.188, 0.76, 0.45],
      [0.338, 0.87, 0.67],
      [0.488, 0.95, 0.8],
      [1.138, 1.23, 0.98],
      [1.838, 1.4, 1.0],
    ];
    for (const [h, R, O0] of rows) {
      expect(edgeOcclusionR(h), `R(${h})`).toBeCloseTo(R, 1);
      expect(edgeOcclusionO0(h), `O0(${h})`).toBeCloseTo(O0, 1);
    }
  });

  it('R and O0 never fall as the step rises (0.001 to 10 mm)', () => {
    let pr = -1;
    let po = -1;
    for (const h of logGrid(0.001, 10, 400)) {
      const R = edgeOcclusionR(h);
      const O = edgeOcclusionO0(h);
      expect(R).toBeGreaterThanOrEqual(pr);
      expect(O).toBeGreaterThanOrEqual(po);
      pr = R;
      po = O;
    }
  });

  it('the foot depth over the paper list of the design never gets shallower', () => {
    let prev = 1;
    for (const [name, h] of PAPER_H) {
      const foot = prof(h, 0.05, 'shadow');
      expect(foot, name).toBeLessThanOrEqual(prev + 1e-12);
      prev = foot;
    }
  });

  it('the paper table of the app gives the same order: a thicker paper never has a shallower foot', () => {
    const rows = PAPER_TYPES.map((p) => ({ id: p.id, h: p.thicknessMm + 0.0375 })).sort((a, b) => a.h - b.h);
    let prev = 1;
    for (const r of rows) {
      const foot = prof(r.h, 0.05, 'shadow');
      expect(foot, r.id).toBeLessThanOrEqual(prev + 1e-12);
      prev = foot;
    }
    expect(getPaperType('printer').thicknessMm).toBe(0.1); // the table of 3.1 starts from these thicknesses
    expect(getPaperType('cardboard').thicknessMm).toBe(1.8);
  });

  it('property: on the shadow side the factor is monotone in h for random distance, light and setting', () => {
    // (the lit side is NOT monotone in h at a fixed distance: the shift grows with h and moves the lit-side disc away; the
    // design's G1 asks for the foot of the shadow side only, which the test above pins)
    const r = rng(11);
    for (let i = 0; i < 400; i++) {
      const x = r() * 3.5;
      const side = 'shadow';
      const over = { K: r() * 2.6, ambient: r(), soft: r(), tl: r() * 1.5 } as const;
      let prev = 1;
      for (const h of logGrid(0.01, 8, 40)) {
        const f = prof(h, x, side, over);
        expect(f, `x ${x} ${side} h ${h}`).toBeLessThanOrEqual(prev + 1e-9);
        prev = f;
      }
    }
  });
});

describe('zero where nothing is underneath (G2)', () => {
  it('O0(0) = 0 and the ring is 0 at h = 0', () => {
    expect(edgeOcclusionO0(0)).toBe(0);
    expect(edgeOcclusionO0(-1)).toBe(0);
    expect(prof(0, 0, 'shadow')).toBe(1);
    expect(edgeOcclusionProfileAo({ h: 0, x: 0, side: 'shadow', ...CG })).toBe(0);
  });

  it('the factor (1 - exp(-h/0.05)) makes a vanishing step vanish smoothly: tiny h gives tiny O0', () => {
    expect(edgeOcclusionO0(0.001)).toBeLessThan(0.001);
    expect(edgeOcclusionO0(0.006)).toBeLessThan(0.03);
  });

  it('ao is 0 for dh <= 5 micrometres, beyond the card edge, and with the setting off', () => {
    expect(edgeOcclusionAo(1, EO_DH_MIN, 0, 1)).toBe(0);
    expect(edgeOcclusionAo(1, 0.004, 0, 1)).toBe(0);
    expect(edgeOcclusionAo(1, 0.2, 0, 1, false)).toBe(0);
    expect(edgeOcclusionAo(1, 0.2, 0, 0)).toBe(0);
    expect(edgeOcclusionAo(1, 0.2, 0, 1)).toBeGreaterThan(0);
  });

  it('a lifted corner uses h = dh + lift, not dh alone (a bigger step, a deeper ring)', () => {
    const flat = edgeOcclusionAo(1, 0.14, 0, 1);
    const lifted = edgeOcclusionAo(1, 0.14, 1.0, 1);
    expect(lifted).toBeGreaterThan(flat * 2);
    expect(edgeOcclusionAo(1, 0.14, 1.0, 1)).toBeCloseTo(Math.min(edgeOcclusionO0(1.14), AO_CAP), 12);
  });
});

describe('bounds (G3)', () => {
  it('R stays in [0.35, 1.40]', () => {
    for (const h of [0, 0.001, 0.1, 1, 5, 100, 1e6]) {
      expect(edgeOcclusionR(h)).toBeGreaterThanOrEqual(EO_RMIN);
      expect(edgeOcclusionR(h)).toBeLessThanOrEqual(EO_RCAP);
    }
    expect(edgeOcclusionR(0)).toBeCloseTo(EO_RMIN + EO_RK * Math.sqrt(EO_E0), 12);
  });

  it('property: reach R + shift never exceeds EDGE_AO_REACH_MM <= the tile apron of 3.5 mm', () => {
    expect(EDGE_AO_REACH_MM).toBeLessThanOrEqual(EO_SCENE_REACH_MM);
    expect(EDGE_AO_REACH_MM).toBeGreaterThanOrEqual(EO_RCAP + edgeOcclusionShift(1e3, 0, 1) - 1e-12);
    const r = rng(5);
    for (let i = 0; i < 2000; i++) {
      const h = Math.pow(10, -3 + r() * 5);
      const reach = edgeOcclusionReach(h, r(), r() * 3);
      expect(reach).toBeLessThanOrEqual(EDGE_AO_REACH_MM);
    }
    // the worst case is 2.24 mm on the shadow side (3.2 mm before the darker, quicker-fading plan)
    expect(edgeOcclusionReach(5, 0, 1)).toBeCloseTo(2.24, 6);
  });

  it('property: ao is in [0, min(K, AO_CAP)] and the factor never drops below 1 - ambient * AO_CAP', () => {
    const r = rng(23);
    for (let i = 0; i < 3000; i++) {
      const c = r();
      const dh = r() < 0.1 ? r() * 0.01 : Math.pow(10, -2 + r() * 2.6);
      const K = r() * 2.6;
      const ao = edgeOcclusionAo(c, dh, r() < 0.5 ? 0 : r() * 2, K);
      expect(ao).toBeGreaterThanOrEqual(0);
      expect(ao).toBeLessThanOrEqual(Math.min(AO_CAP, edgeOcclusionO0(dh + 2) * K + 1e-9));
      const A = r();
      const f = 1 - A * ao;
      expect(f).toBeGreaterThanOrEqual(1 - A * AO_CAP - 1e-12);
    }
  });

  it('Deep (K 2) on foam and board never reads below 1 - 0.9 A from this term, and is not pure black (G16f)', () => {
    for (const [, h] of PAPER_H) {
      for (const side of ['shadow', 'lit'] as const) {
        for (const x of [0, 0.05, 0.2, 1]) {
          const f = prof(h, x, side, { K: 2, ambient: 0.9, soft: 0, tl: 1 });
          expect(f).toBeGreaterThanOrEqual(1 - 0.9 * AO_CAP - 1e-12);
          expect(f).toBeGreaterThan(0.18);
        }
      }
    }
    // a full cast shadow removes the key share (sTint 0.4); the capped ring removes at most 0.9 of the ambient 0.6: not black
    expect(edgeOcclusionFactor(0.4, 0, 0.4, AO_CAP)).toBeCloseTo(1 - 0.4 - 0.6 * AO_CAP, 12);
    expect(edgeOcclusionFactor(0.4, 0, 0.4, AO_CAP)).toBeGreaterThan(0.05);
    expect(edgeOcclusionFactor(1, 0, 0.5, 1)).toBe(0);
  });
});

describe('sidedness (G4)', () => {
  it('shift is 0 for an overhead light, grows with tl, falls with softness, and tl above 1 does not grow it', () => {
    expect(edgeOcclusionShift(0.3, 0.5, 0)).toBe(0);
    let prev = -1;
    for (const tl of [0, 0.2, 0.5, 0.8, 1]) {
      const s = edgeOcclusionShift(0.3, 0.5, tl);
      expect(s).toBeGreaterThanOrEqual(prev);
      prev = s;
    }
    expect(edgeOcclusionShift(0.3, 0.5, 5)).toBe(edgeOcclusionShift(0.3, 0.5, 1));
    prev = Infinity;
    for (const soft of [0, 0.25, 0.5, 0.75, 1]) {
      const s = edgeOcclusionShift(0.3, soft, 1);
      expect(s).toBeLessThanOrEqual(prev);
      prev = s;
    }
  });

  it('the shift is about 0.45 to 0.60 R before softness (section 3.3)', () => {
    for (const h of [0.14, 0.34, 1.14, 5]) {
      const R = edgeOcclusionR(h);
      const s = edgeOcclusionShift(h, 0, 1);
      expect(s / R).toBeGreaterThanOrEqual(0.45);
      expect(s / R).toBeLessThanOrEqual(0.6 + 1e-12);
    }
  });

  it('property: the shadow side is never shallower than the lit side at any distance, and the sides agree for an overhead light', () => {
    const r = rng(77);
    for (let i = 0; i < 1500; i++) {
      const h = Math.pow(10, -1.5 + r() * 2.3);
      const x = r() * 3.5;
      const o = { K: 0.2 + r() * 2, ambient: r(), soft: r(), tl: r() * 1.3 };
      expect(prof(h, x, 'shadow', o)).toBeLessThanOrEqual(prof(h, x, 'lit', o) + 1e-12);
    }
    for (const h of [0.14, 0.34, 1.84]) {
      for (const x of [0, 0.1, 0.5, 1.5]) expect(prof(h, x, 'shadow', { tl: 0 })).toBeCloseTo(prof(h, x, 'lit', { tl: 0 }), 12);
    }
  });

  it('the ring is symmetric about the edge only for no light direction: a flipped shift sign would make the lit side deeper', () => {
    // a mutation guard: with the real shift, the shadow side at the edge is deeper than the lit side
    expect(prof(0.34, 0, 'shadow')).toBeLessThan(prof(0.34, 0, 'lit') - 0.05);
  });

  it('the direction guard: an overhead light or a lamp straight above gives (0, 0), never NaN', () => {
    expect(edgeOcclusionDir([0, 0])).toEqual([0, 0]);
    const tiny = edgeOcclusionDir([1e-9, -1e-9]);
    expect(Number.isFinite(tiny[0]) && Number.isFinite(tiny[1])).toBe(true);
    expect(Math.hypot(tiny[0], tiny[1])).toBeLessThan(1e-4);
    const d = edgeOcclusionDir([3, 4]);
    expect(Math.hypot(d[0], d[1])).toBeCloseTo(1, 12);
    expect(d[0] / d[1]).toBeCloseTo(0.75, 12);
  });

  it('softness 0..1 from the penumbra slope', () => {
    expect(edgeOcclusionSoft(0.06)).toBe(0);
    expect(edgeOcclusionSoft(0.32)).toBe(1);
    expect(edgeOcclusionSoft(0.268)).toBeCloseTo(0.8, 6); // the Cut & Glue daylight window of the design
    expect(edgeOcclusionSoft(-3)).toBe(0);
    expect(edgeOcclusionSoft(9)).toBe(1);
  });
});

describe('the profile against the design (section 3.3 tables, the real ranges of section 8)', () => {
  it('matches the daylight-window table (K 1.0, A 0.45, soft 0.8, tl 0.70) within 0.005', () => {
    const table: Array<[string, number, 'shadow' | 'lit', number[]]> = [
      ['printer', 0.138, 'shadow', [0.9, 0.913, 0.937, 0.957, 0.985, 0.999, 1, 1]],
      ['printer', 0.138, 'lit', [0.965, 0.973, 0.985, 0.993, 1, 1, 1, 1]],
      ['kraft', 0.188, 'shadow', [0.867, 0.883, 0.913, 0.939, 0.976, 0.998, 1, 1]],
      ['cardstock', 0.338, 'shadow', [0.798, 0.819, 0.859, 0.895, 0.951, 0.989, 1, 1]],
      ['cardstock', 0.338, 'lit', [0.931, 0.943, 0.965, 0.98, 0.997, 1, 1, 1]],
      ['printer on foam', 1.138, 'shadow', [0.689, 0.712, 0.755, 0.795, 0.866, 0.933, 0.975, 1]],
      ['cardboard', 1.838, 'shadow', [0.676, 0.696, 0.736, 0.773, 0.84, 0.908, 0.956, 0.998]],
      ['tissue', 0.068, 'shadow', [0.957, 0.963, 0.974, 0.984, 0.996, 1, 1, 1]],
    ];
    const xs = [0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1.0, 1.5];
    for (const [name, h, side, want] of table) {
      xs.forEach((x, i) => expect(prof(h, x, side), `${name} ${side} ${x}`).toBeCloseTo(want[i], 2));
    }
  });

  it('the Christmas evening lamp (soft 0.45, tl 1, A 0.25, K 1.0) leaves the lit side almost untouched', () => {
    const o = { soft: 0.45, tl: 1, ambient: 0.25 };
    expect(prof(0.138, 0.05, 'shadow', o)).toBeCloseTo(0.923, 2);
    expect(prof(0.338, 0.05, 'shadow', o)).toBeCloseTo(0.844, 2);
    expect(prof(1.138, 0.05, 'shadow', o)).toBeCloseTo(0.775, 2);
    expect(prof(0.138, 0.5, 'lit', o)).toBeGreaterThan(0.998);
  });

  it('shape: d90/d50 on the shadow side is 1.5 to 2.8 (REAL range) for every paper and several lights', () => {
    for (const [name, h] of PAPER_H) {
      for (const over of [{}, { soft: 0.4, tl: 1, ambient: 0.5, K: 1 }, { soft: 0, tl: 1 }]) {
        const d50 = recovery(h, 0.5, over);
        const d90 = recovery(h, 0.9, over);
        const ratio = d90 / d50;
        expect(ratio, `${name} ${JSON.stringify(over)}`).toBeGreaterThanOrEqual(1.5);
        expect(ratio, `${name} ${JSON.stringify(over)}`).toBeLessThanOrEqual(2.8);
      }
    }
  });

  it('the d90/d50 of the thin papers is 2.2 to 2.3 under the hard-side light (2.0 to 2.1 before the quicker-fading plan: the distances shrank, the ratio did not); the capped foam and board 1.9 to 2.05', () => {
    const o = { soft: 0.4, tl: 1, ambient: 0.5, K: 1 };
    for (const h of [0.138, 0.188, 0.338]) {
      const ratio = recovery(h, 0.9, o) / recovery(h, 0.5, o);
      expect(ratio).toBeGreaterThan(2.15);
      expect(ratio).toBeLessThan(2.3);
    }
    // AO_CAP flattens the top of the profile where K * O0 exceeds 0.9 (section 3.3): the tail is a little shorter against the d50
    for (const h of [1.138, 1.838]) {
      const ratio = recovery(h, 0.9, o) / recovery(h, 0.5, o);
      expect(ratio).toBeGreaterThan(1.9);
      expect(ratio).toBeLessThan(2.05);
    }
  });

  it('feet and widths of the hard-side case: printer 0.83, kraft 0.78, cardstock 0.66 as designed; foam and board stop at the cap 0.55 (design table uncapped: 0.51, 0.50)', () => {
    const o = { soft: 0.4, tl: 1, ambient: 0.5, K: 1 };
    const foot = (h: number) => prof(h, 0, 'shadow', o);
    expect(foot(0.138)).toBeCloseTo(0.83, 1);
    expect(foot(0.188)).toBeCloseTo(0.78, 1);
    expect(foot(0.338)).toBeCloseTo(0.66, 1);
    expect(foot(1.138)).toBeCloseTo(1 - 0.5 * AO_CAP, 12);
    expect(foot(1.838)).toBeCloseTo(1 - 0.5 * AO_CAP, 12);
    const d50 = [0.29, 0.31, 0.35]; // (0.52, 0.55, 0.63 before the quicker-fading plan) the thin ones are not touched by the cap
    [0.138, 0.188, 0.338].forEach((h, i) => expect(recovery(h, 0.5, o), String(h)).toBeCloseTo(d50[i], 1));
  });

  it('lit side (G7): at least 0.99 from 0.8 mm for sheets up to 0.5 mm; 0.97 at 1 mm for foam and board; 0.99 from 0.5 mm with a hard key', () => {
    for (const [name, h] of PAPER_H) {
      if (h <= 0.5) expect(prof(h, 0.8, 'lit'), name).toBeGreaterThanOrEqual(0.99);
      else expect(prof(h, 1.0, 'lit'), name).toBeGreaterThanOrEqual(0.97);
    }
    // hard key: the rule of RND-066 is the term at its default K 0.85 and a small ambient share (a hard light leaves little)
    for (const [name, h] of PAPER_H.filter(([, v]) => v <= 0.5)) expect(prof(h, 0.5, 'lit', { soft: 0.2, tl: 1, ambient: 0.25 }), name).toBeGreaterThanOrEqual(0.99);
  });

  it('G8: the profile is non-increasing in darkening with distance, never brightens, has no dark line narrower than 0.1 mm', () => {
    for (const [name, h] of PAPER_H) {
      for (const side of ['shadow', 'lit'] as const) {
        let prev = -1;
        let first = 2;
        for (let i = 0; i <= 700; i++) {
          const x = i * 0.005;
          const f = prof(h, x, side);
          expect(f, `${name} ${side} ${x}`).toBeLessThanOrEqual(1.0005);
          expect(f, `${name} ${side} ${x}`).toBeGreaterThanOrEqual(prev - 1e-12); // recovers monotonically outward
          prev = f;
          if (i === 0) first = f;
          else expect(f, `${name} ${side} ${x} below the foot`).toBeGreaterThanOrEqual(first - 1e-12);
        }
        // the darkening of the foot is still more than half at 0.1 mm for the thick ones: no zero-width line
        const f0 = prof(h, 0, side);
        const f1 = prof(h, 0.1, side);
        expect(1 - f1, `${name} ${side} line width`).toBeGreaterThan(0.5 * (1 - f0));
      }
    }
  });

  it('G6/G9 as formulas: exactly 1 beyond the reach, and 0 at K = 0', () => {
    for (const [, h] of PAPER_H) {
      expect(prof(h, EDGE_AO_REACH_MM + 1e-9, 'shadow', { soft: 0, tl: 1 })).toBe(1);
      expect(prof(h, 0, 'shadow', { K: 0 })).toBe(1);
      expect(prof(h, 0.2, 'lit', { K: 0 })).toBe(1);
    }
  });

  it('the setting scales the foot: deeper with K, and K = 1 is deeper than the Cut & Glue 0.85', () => {
    for (const h of [0.138, 0.338]) {
      let prev = 1;
      for (const K of [0, 0.4, 0.85, 1, 1.5, 2]) {
        const f = prof(h, 0.1, 'shadow', { K });
        expect(f).toBeLessThanOrEqual(prev + 1e-12);
        prev = f;
      }
    }
  });

  it('disc coverage of a half-plane is 0.5 at the edge, 0 and 1 at the ends, and monotone', () => {
    expect(discCoverage(0, 1)).toBeCloseTo(0.5, 12);
    expect(discCoverage(1, 1)).toBe(0);
    expect(discCoverage(-1, 1)).toBe(1);
    expect(discCoverage(5, 1)).toBe(0);
    let prev = 2;
    for (let s = -1.2; s <= 1.2; s += 0.01) {
      const c = discCoverage(s, 1);
      expect(c).toBeLessThanOrEqual(prev + 1e-12);
      prev = c;
    }
    for (const s of [-0.7, -0.2, 0.3, 0.9]) expect(discCoverage(s, 1) + discCoverage(-s, 1)).toBeCloseTo(1, 12);
  });

  it('the shape saturates at c = 0.75 and is 0 at c = 0', () => {
    expect(edgeOcclusionShape(0)).toBe(0);
    expect(edgeOcclusionShape(0.75)).toBeCloseTo(1, 12);
    expect(edgeOcclusionShape(1)).toBeCloseTo(1, 12);
    expect(edgeOcclusionShape(0.5)).toBeCloseTo(Math.pow(1 / 1.5, 1.8), 12);
  });
});

describe('translucent sheets and the combine (G16d)', () => {
  it('no ring inside the sheet own footprint, 1 - Tw outside', () => {
    expect(edgeOcclusionTranslucent(0.5, 1, 0.4)).toBe(0);
    expect(edgeOcclusionTranslucent(0.5, 0, 0.4)).toBeCloseTo(0.3, 12);
    expect(edgeOcclusionTranslucent(0.5, 0, 0)).toBe(0.5);
  });

  it('with ao = 0 the combine equals the plain cast shadow bit for bit', () => {
    const r = rng(3);
    for (let i = 0; i < 200; i++) {
      const rem = r();
      const tq = r();
      expect(edgeOcclusionFactor(rem, tq, r(), 0)).toBe(Math.min(Math.max(1 - rem * (1 - tq), 0), 1));
    }
  });
});

describe('the setting (strength helper)', () => {
  const cap = (mode: Parameters<typeof captureFor>[0], variant?: 'studio' | 'clay' | 'early3d') => captureFor(mode, variant ? { render: { variant } } : {});

  it('reads 1 when the finish has no field, clamps 0..2, treats junk as 1', () => {
    expect(edgeOcclusionStrength({}, null)).toBe(1);
    expect(edgeOcclusionStrength({ edgeOcclusion: 0 }, null)).toBe(0);
    expect(edgeOcclusionStrength({ edgeOcclusion: 0.85 }, null)).toBe(0.85);
    expect(edgeOcclusionStrength({ edgeOcclusion: 7 }, null)).toBe(2);
    expect(edgeOcclusionStrength({ edgeOcclusion: -3 }, null)).toBe(0);
    expect(edgeOcclusionStrength({ edgeOcclusion: Number.NaN }, null)).toBe(1);
    expect(edgeOcclusionStrength({ edgeOcclusion: Infinity }, null)).toBe(1);
    expect(edgeOcclusionStrength({ edgeOcclusion: '1.5' as unknown as number }, null)).toBe(1);
  });

  it('the variant trim applies only while capture.mode is render: clay 1.3, early3d 0, studio 1', () => {
    expect(edgeOcclusionStrength({ edgeOcclusion: 1 }, cap('render', 'studio'))).toBe(1);
    expect(edgeOcclusionStrength({ edgeOcclusion: 1 }, cap('render', 'clay'))).toBeCloseTo(1.3, 12);
    expect(edgeOcclusionStrength({ edgeOcclusion: 1 }, cap('render', 'early3d'))).toBe(0);
    expect(edgeOcclusionStrength({ edgeOcclusion: 0.5 }, cap('render', 'clay'))).toBeCloseTo(0.65, 12);
    expect(EO_VARIANT_TRIM).toEqual({ studio: 1, clay: 1.3, early3d: 0 });
  });

  it('a left-over early3d variant does not switch the ring off under the camera or film looks', () => {
    for (const mode of ['camera', 'phone', 'film', 'scanner', 'clean'] as const) {
      const c = cap(mode, 'early3d');
      expect(c.render.variant, mode).toBe('early3d');
      expect(edgeOcclusionStrength({ edgeOcclusion: 1 }, c), mode).toBe(1);
    }
    const clay = { ...cap('film', 'clay') };
    expect(edgeOcclusionStrength({ edgeOcclusion: 1 }, clay)).toBe(1);
  });

  it('the setting at 0 stays 0 under every variant, and the ring switch uses a 0.001 threshold', () => {
    for (const v of ['studio', 'clay', 'early3d'] as const) expect(edgeOcclusionStrength({ edgeOcclusion: 0 }, cap('render', v))).toBe(0);
    expect(edgeOcclusionOn(0)).toBe(false);
    expect(edgeOcclusionOn(0.001)).toBe(false);
    expect(edgeOcclusionOn(0.0011)).toBe(true);
  });

  it('range and step of the slider', () => {
    expect(EDGE_SHADOW_MAX).toBe(2);
    expect(EDGE_SHADOW_STEP).toBe(0.05);
  });

  it('plain words and the value text', () => {
    expect(edgeShadowWord(0)).toBe('none');
    expect(edgeShadowWord(0.04)).toBe('none');
    expect(edgeShadowWord(0.05)).toBe('faint');
    expect(edgeShadowWord(0.55)).toBe('faint');
    expect(edgeShadowWord(0.6)).toBe('natural');
    expect(edgeShadowWord(1.25)).toBe('natural');
    expect(edgeShadowWord(1.3)).toBe('deep');
    expect(edgeShadowText(0)).toBe('none');
    expect(edgeShadowText(0.85)).toBe('natural 0.85×');
    expect(edgeShadowText(1.5)).toBe('deep 1.50×');
    expect(edgeShadowText(0.3)).toBe('faint 0.30×');
  });
});

describe('the GLSL text (interpolated into the shadow shader by lane E1)', () => {
  const glsl = edgeOcclusionGlsl();

  it('carries every constant with its exact value, written as a GLSL float', () => {
    for (const [name, value] of EDGE_GLSL_CONSTANTS) {
      const m = glsl.match(new RegExp(`const float ${name} = ([^;]+);`));
      expect(m, name).not.toBeNull();
      expect(m![1], `${name} has a decimal point`).toMatch(/^-?\d+\.\d+(e-?\d+)?$|^-?\d+e-?\d+$/);
      expect(Number(m![1]), name).toBe(value);
    }
    expect(glsl).not.toMatch(/[^\w.]\d+[^\w.\d]/); // no bare integer literal in a float expression (GLSL ES 3.00 does not convert)
  });

  it('interprets to the same numbers as the TS laws (the shader and the tests share one definition)', () => {
    // evaluate the GLSL text as JS (it is a float-only subset), then compare the functions on a grid
    const body = glsl
      .split('\n')
      .filter((l) => !l.startsWith('vec2 eoDir'))
      .join('\n')
      .replace(/const float (\w+) =/g, 'const $1 =')
      .replace(/^float (\w+)\(([^)]*)\) \{/gm, (_m, n: string, a: string) => `function ${n}(${a.replace(/float /g, '')}) {`)
      .replace(/\bfloat (\w+) =/g, 'const $1 =');
    const lib = 'const clamp=(v,a,b)=>Math.min(Math.max(v,a),b),min=Math.min,max=Math.max,exp=Math.exp,sqrt=Math.sqrt,pow=Math.pow;';
    const g = new Function(`${lib}\n${body}\nreturn { eoR, eoO0, eoSoft, eoShiftMm, eoAo };`)() as {
      eoR(h: number): number;
      eoO0(h: number): number;
      eoSoft(p: number): number;
      eoShiftMm(h: number, s: number, t: number): number;
      eoAo(c: number, h: number, k: number): number;
    };
    const r = rng(9);
    for (let i = 0; i < 500; i++) {
      const h = Math.pow(10, -2 + r() * 2.8);
      const soft = r();
      const tl = r() * 1.5;
      const c = r();
      const k = r() * 2.6;
      expect(g.eoR(h)).toBeCloseTo(edgeOcclusionR(h), 12);
      expect(g.eoO0(h)).toBeCloseTo(edgeOcclusionO0(h), 12);
      expect(g.eoSoft(0.06 + 0.26 * soft)).toBeCloseTo(edgeOcclusionSoft(0.06 + 0.26 * soft), 12);
      expect(g.eoShiftMm(h, soft, tl)).toBeCloseTo(edgeOcclusionShift(h, soft, tl), 12);
      expect(g.eoAo(c, h, k)).toBeCloseTo(edgeOcclusionAo(c, h, 0, k), 12);
    }
  });
});

describe('the scene-derived reach of the ring (Z19 remedy: the view plan keeps what the scene needs, not the 2.34 mm worst case)', () => {
  it('EDGE_AO_REACH_MM is the exact worst case plus EO_REACH_PAD: R cap + the shift of a tall step under a hard low key', () => {
    expect(edgeOcclusionReach(50, 0, 1) + EO_REACH_PAD).toBeCloseTo(EDGE_AO_REACH_MM, 12);
  });

  it('is 0 when nothing stands above anything and never above EDGE_AO_REACH_MM', () => {
    expect(edgeOcclusionSceneReach(0, 0)).toBe(0);
    expect(edgeOcclusionSceneReach(EO_DH_MIN, 0)).toBe(0);
    expect(edgeOcclusionSceneReach(-1, 0.5)).toBe(0);
    for (const h of [0.006, 0.1, 0.5, 1, 2, 3, 6, 100]) for (const s of [0, 0.4, 0.8, 1]) {
      const r = edgeOcclusionSceneReach(h, s);
      expect(r).toBeGreaterThan(0);
      expect(r).toBeLessThanOrEqual(EDGE_AO_REACH_MM);
    }
  });

  it('flat paper needs 1.2 to 1.6 mm under a hard key, 2.34 only from a step of about 1.6 mm and more', () => {
    expect(edgeOcclusionSceneReach(0.34, 0)).toBeGreaterThan(1.3);
    expect(edgeOcclusionSceneReach(0.34, 0)).toBeLessThan(1.6);
    expect(edgeOcclusionSceneReach(0.49, 0)).toBeLessThan(1.75);
    expect(edgeOcclusionSceneReach(0.14, 0)).toBeLessThan(1.3);
    expect(edgeOcclusionSceneReach(2.0, 0)).toBeGreaterThan(2.33);
    expect(edgeOcclusionSceneReach(6, 0)).toBeCloseTo(EDGE_AO_REACH_MM, 9);
  });

  it('grows with the step height and falls with the key softness (a soft light leans less)', () => {
    for (const s of [0, 0.5, 1]) {
      let prev = 0;
      for (const h of logGrid(0.01, 10, 60)) {
        const r = edgeOcclusionSceneReach(h, s);
        expect(r).toBeGreaterThanOrEqual(prev - 1e-12);
        prev = r;
      }
    }
    for (const h of [0.14, 0.34, 1.1]) expect(edgeOcclusionSceneReach(h, 1)).toBeLessThan(edgeOcclusionSceneReach(h, 0));
  });

  it('really holds the ring: past the scene reach the ring of the steepest key is zero (the plan never cuts a visible ring)', () => {
    for (const h of [0.07, 0.14, 0.34, 0.49, 1.14, 1.84, 4]) for (const s of [0, 0.3, 0.8, 1]) {
      const reach = edgeOcclusionSceneReach(h, s);
      // the profile of the shadow side at tl 1 (the worst case): zero from R + shift on, so from the reach on
      const at = edgeOcclusionProfileAo({ h, x: reach, side: 'shadow', K: 2, ambient: 1, soft: s, tl: 1 });
      expect(at).toBe(0);
    }
  });
});

describe('darker and quicker-fading (owner note edge-shadow-strength, docs/EDGE_OCCLUSION.md 12)', () => {
  /** The old laws (before the owner's note), kept here as a number reference only: R = 0.5 + 1.1 sqrt(h + 0.08) capped 2.0, gamma 1.3, K 0.7. */
  const oldProfile = (h: number, x: number) => {
    const R = Math.min(Math.max(0.5 + 1.1 * Math.sqrt(h + EO_E0), 0.5), 2.0);
    const shift = (0.45 + (0.15 * R) / 2.0) * (1 - 0.55 * 0.8) * 0.7 * R;
    const c = discCoverage(x - shift, R);
    const n = Math.min(2 * c, EO_TOP) / EO_TOP;
    return 1 - 0.45 * Math.min(edgeOcclusionO0(h) * Math.pow(n, 1.3) * 0.7, AO_CAP);
  };

  it('the Cut & Glue shadow at the edge is darker than the old default (K 0.7) for every paper', () => {
    for (const [name, h] of PAPER_H) expect(1 - prof(h, 0.02, 'shadow'), name).toBeGreaterThan((1 - oldProfile(h, 0.02)) * 1.2);
  });

  it('and it is gone sooner: the 99 percent recovery is under 2 mm for every paper in the hard-side light, and shorter than before for each', () => {
    const o = { soft: 0, tl: 1, ambient: 0.5, K: 1 };
    for (const [name, h] of PAPER_H) {
      expect(recovery(h, 0.99, o), name).toBeLessThan(2.0);
      let oldEnd = 0;
      for (let x = 0; x < 6; x += 0.01) if (1 - oldProfile(h, x) > 0.003) oldEnd = x;
      let newEnd = 0;
      for (let x = 0; x < 6; x += 0.01) if (1 - prof(h, x, 'shadow', { soft: 0.8, tl: 0.7 }) > 0.003) newEnd = x;
      expect(newEnd, name).toBeLessThan(oldEnd);
    }
  });

  it('the worst reach (tall step, hard low key) is 2.24 mm and the view reach 2.34 mm', () => {
    expect(edgeOcclusionReach(50, 0, 1)).toBeCloseTo(2.24, 9);
    expect(EDGE_AO_REACH_MM).toBe(2.34);
  });
});