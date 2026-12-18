/**
 * detailParams.ts (lane N4): gates, the RGBA8 guard, the slope-light identity, per paper parameters, hair link to tearFiberMm.
 */
import { describe, expect, it } from 'vitest';
import { PAPER_TYPES } from '../../model/papers';
import {
  DETAIL_DRAW_EPS,
  FIBRE_MEAN,
  FIBRE_SHAPES,
  HAIR_TEAR_DIVISOR,
  detailClassOf,
  detailDraws,
  detailGate,
  detailParamsFor,
  detailPassAvailable,
  detailUniformValues,
  hairMedianMm,
  hairParamsFor,
  kMag,
  pixMmOf,
  reliefVisibility,
  slopeLightFromLightInfo,
  slopeLightFromRig,
  slopeLightVector,
  texelMmOf,
  wFoot,
} from '../detailParams';
import { DETAIL_UNIFORMS } from '../shaders/detail';

const PX_PER_MM = 300 / 25.4; // the demo card, 300 dpi

describe('footprint gates', () => {
  it('wFoot is 1 below 0.04 mm, 0 from 0.08 mm and monotone between', () => {
    expect(wFoot(0.02)).toBe(1);
    expect(wFoot(0.04)).toBe(1);
    expect(wFoot(0.08)).toBe(0);
    expect(wFoot(0.1)).toBe(0);
    let last = 1;
    for (let p = 0.04; p <= 0.08; p += 0.002) {
      const w = wFoot(p);
      expect(w).toBeLessThanOrEqual(last + 1e-12);
      last = w;
    }
    expect(wFoot(0.06)).toBeCloseTo(0.5, 6);
  });
  it('draw count is 0 at S <= 1.06 and 1 from S = 1.07 (300 dpi)', () => {
    for (const s of [0.25, 0.5, 1, 1.0, 1.03, 1.06]) expect(detailDraws(s, PX_PER_MM)).toBe(false);
    for (const s of [1.07, 1.1, 2, 4, 8, 16]) expect(detailDraws(s, PX_PER_MM)).toBe(true);
    // the threshold in terms of the footprint: wFoot just above the draw epsilon
    expect(wFoot(pixMmOf(1.06, PX_PER_MM))).toBeLessThan(DETAIL_DRAW_EPS);
    expect(wFoot(pixMmOf(1.07, PX_PER_MM))).toBeGreaterThan(DETAIL_DRAW_EPS);
  });
  it('a 600 dpi canvas draws earlier in zoom terms only through its own pixel size', () => {
    expect(detailDraws(1, 600 / 25.4)).toBe(true); // 0.042 mm per pixel at scale 1
    expect(detailDraws(1, 150 / 25.4)).toBe(false);
  });
  it('kMag: 0 while a baked texel is under 0.8 px, 1 from 2 px, smooth between', () => {
    const t = texelMmOf(0.35);
    expect(t).toBeCloseTo((0.35 * 48) / 1024, 9);
    expect(kMag(t, t / 0.5)).toBe(0);
    expect(kMag(t, t / 3)).toBe(1);
    expect(kMag(t, t / 1.4)).toBeGreaterThan(0.2);
    expect(kMag(t, t / 1.4)).toBeLessThan(0.8);
    // cardstock at 300 dpi: the baked texel is 0.8 px at zoom ~4 and 2 px at zoom ~10
    expect(kMag(t, pixMmOf(2, PX_PER_MM))).toBe(0);
    expect(kMag(t, pixMmOf(8, PX_PER_MM))).toBeGreaterThan(0.5);
    expect(kMag(t, pixMmOf(16, PX_PER_MM))).toBe(1);
  });
  it('detailGate carries the reason', () => {
    expect(detailGate(1, PX_PER_MM, 0.35).reason).toBe('footprint');
    expect(detailGate(4, PX_PER_MM, 0.35).reason).toBe('draw');
    expect(detailGate(4, PX_PER_MM, 0.35, false).reason).toBe('no-float-targets');
  });
});

describe('floatTargets guard (Z12): RGBA8 fallback = pass off', () => {
  it('is available only with float targets', () => {
    expect(detailPassAvailable(true)).toBe(true);
    expect(detailPassAvailable(false)).toBe(false);
    expect(detailPassAvailable(undefined as unknown as boolean)).toBe(false);
  });
  it('draws nothing at any scale without float targets', () => {
    for (const s of [1, 2, 4, 8, 16, 64]) expect(detailDraws(s, PX_PER_MM, false)).toBe(false);
  });
});

// ---- first order Lambert identity against a finite-difference lit height field --------------------------------------------
type V3 = [number, number, number];
const norm3 = (v: V3): V3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
describe('slope light: first order Lambert identity', () => {
  const lights = [
    { dir: norm3([0.5, -0.3, 0.8]), e: 0.9 },
    { dir: norm3([-0.7, 0.4, 0.55]), e: 0.35 },
  ];
  const amb0 = 0.4;
  const ambGrad: [number, number] = [0.08, -0.05];
  const flat = amb0 + lights.reduce((s, l) => s + l.e, 0);
  const S = slopeLightVector({ lights, ambient: amb0, ambientGrad: ambGrad });
  // lit value of a unit normal exactly as shadePaper does (Lambert, no wrap, lz clamped): sum_i e_i (N.L_i) / L_iz + ambient(N)
  const lit = (nx: number, ny: number, nz: number): number => {
    let v = amb0 + ambGrad[0] * nx + ambGrad[1] * ny;
    for (const l of lights) v += (l.e * (nx * l.dir[0] + ny * l.dir[1] + nz * l.dir[2])) / Math.max(l.dir[2], 0.05);
    return v;
  };
  /** Height field h = amp (sin(kx x + 0.3) cos(ky y) + 0.5 sin(1.7 kx x + 2 ky y)): lit relative change vs dot(g, S), normals by central differences. */
  const run = (amp: number): { maxErr: number; maxG: number; maxRel: number } => {
    const kx = 5.3;
    const ky = 3.1;
    const h = (x: number, y: number): number => amp * (Math.sin(kx * x + 0.3) * Math.cos(ky * y) + 0.5 * Math.sin(1.7 * kx * x + 2 * ky * y));
    const d = 1e-4;
    let maxErr = 0;
    let maxG = 0;
    let maxRel = 0;
    for (let i = 0; i < 40; i++) {
      for (let j = 0; j < 40; j++) {
        const x = i * 0.157;
        const y = j * 0.113;
        const gx = (h(x + d, y) - h(x - d, y)) / (2 * d);
        const gy = (h(x, y + d) - h(x, y - d)) / (2 * d);
        const n = norm3([-gx, -gy, 1]);
        const rel = lit(n[0], n[1], n[2]) / flat - 1;
        const pred = gx * S[0] + gy * S[1];
        maxErr = Math.max(maxErr, Math.abs(rel - pred));
        maxG = Math.max(maxG, Math.hypot(gx, gy));
        maxRel = Math.max(maxRel, Math.abs(rel));
      }
    }
    return { maxErr, maxG, maxRel };
  };
  it('equals the finite difference lit height field to second order (tolerance 0.5 |g|^2 of the flat value)', () => {
    const a = run(0.008); // |g| up to ~0.12
    expect(a.maxG).toBeGreaterThan(0.06);
    expect(a.maxG).toBeLessThan(0.16);
    expect(a.maxRel).toBeGreaterThan(0.005); // the test sees a real signal
    // tolerance: the neglected term is second order, 0.25 |g|^2 of the flat value (measured 0.18 |g|^2), and a small part of the signal
    expect(a.maxErr).toBeLessThan(0.5 * a.maxG * a.maxG);
    expect(a.maxErr).toBeLessThan(0.4 * a.maxRel);
    // second order: halving the amplitude divides the error by ~4 (3..5 allowed)
    const b = run(0.004);
    expect(a.maxErr / b.maxErr).toBeGreaterThan(3);
    expect(a.maxErr / b.maxErr).toBeLessThan(5);
  });
  it('the identity direction: tilting towards the light brightens', () => {
    const one = slopeLightVector({ lights: [{ dir: norm3([1, 0, 1]), e: 1 }], ambient: 0 });
    // surface rising towards -x (g.x < 0) tilts its normal towards +x, i.e. towards the light at +x: brighter
    expect(one[0] * -0.1).toBeGreaterThan(0);
    expect(one[1]).toBeCloseTo(0, 12);
  });
  it('ambient light flattens the relief; no light at all gives a zero vector', () => {
    const l = { dir: norm3([1, 0, 1]), e: 1 };
    const dry = Math.hypot(...slopeLightVector({ lights: [l], ambient: 0 }));
    const wet = Math.hypot(...slopeLightVector({ lights: [l], ambient: 3 }));
    expect(wet).toBeLessThan(dry * 0.3);
    const none = slopeLightVector({ lights: [], ambient: 0 });
    expect(Math.abs(none[0]) + Math.abs(none[1])).toBe(0);
  });
  it('rig and LightInfo front ends agree with the vector form', () => {
    const rig = {
      n: 1,
      pos: [lights[0].dir[0], lights[0].dir[1], lights[0].dir[2], 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      col: [lights[0].e, lights[0].e, lights[0].e, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      sh: Array.from({ length: 27 }, () => 0),
    };
    rig.sh[0] = rig.sh[1] = rig.sh[2] = amb0; // constant term of c0
    const a = slopeLightFromRig(rig as never);
    const b = slopeLightVector({ lights: [{ dir: lights[0].dir, e: lights[0].e }], ambient: amb0 });
    expect(a[0]).toBeCloseTo(b[0], 9);
    expect(a[1]).toBeCloseTo(b[1], 9);
    const c = slopeLightFromLightInfo({ dir: lights[0].dir, intensity: lights[0].e / lights[0].dir[2], ambient: amb0 });
    expect(c[0]).toBeCloseTo(b[0], 9);
    expect(c[1]).toBeCloseTo(b[1], 9);
  });
  it('relief visibility: 0.5 for white, towards 1 for black', () => {
    expect(reliefVisibility(0.9)).toBeCloseTo(0.5, 6);
    expect(reliefVisibility(0)).toBeGreaterThan(0.8);
    expect(reliefVisibility(0)).toBeLessThanOrEqual(1);
  });
});

describe('per paper detail parameters', () => {
  const ids = PAPER_TYPES.map((p) => p.id);
  it('every paper has finite, bounded parameters and a class', () => {
    for (const id of ids) {
      const dp = detailParamsFor({ paperId: id });
      expect(detailClassOf(id)).toBe(dp.cls);
      const nums = [dp.texelMm, dp.tooth.lam0, dp.tooth.heightPerUnit, dp.tooth.albedoPerUnit, dp.tooth.aspect, dp.fibA.albedo, dp.fibB.albedo, dp.fibA.heightMm, dp.fibB.heightMm, dp.specks.mean, dp.specks.depth, dp.reliefVis];
      for (const n of nums) expect(Number.isFinite(n), `${id}`).toBe(true);
      expect(dp.fibA.C).toBeGreaterThan(0);
      expect(dp.fibA.Lm).toBeLessThanOrEqual(1.9 * dp.fibA.C + 1e-9);
      expect(dp.fibB.Lm).toBeLessThanOrEqual(1.9 * dp.fibB.C + 1e-9);
      expect(dp.tooth.lam0).toBeGreaterThanOrEqual(0.05);
      expect(Math.abs(dp.fibA.albedo)).toBeLessThan(0.6);
      expect(Math.abs(dp.fibB.albedo)).toBeLessThan(0.6);
    }
  });
  it('each fibre shape has a mean in the table and a width under its cell', () => {
    for (const k of Object.keys(FIBRE_SHAPES) as (keyof typeof FIBRE_SHAPES)[]) {
      expect(FIBRE_MEAN[k]).toBeGreaterThanOrEqual(0);
      expect(FIBRE_MEAN[k]).toBeLessThan(0.2);
      expect(FIBRE_SHAPES[k].W).toBeLessThan(FIBRE_SHAPES[k].C * 0.2);
    }
  });
  it('papers differ the way their materials do (coarser paper, longer / bigger fibres and tooth)', () => {
    const printer = detailParamsFor({ paperId: 'printer' });
    const kraft = detailParamsFor({ paperId: 'kraft' });
    const glossy = detailParamsFor({ paperId: 'glossy-photo' });
    const foil = detailParamsFor({ paperId: 'foil' });
    expect(kraft.fibA.Lm).toBeGreaterThan(printer.fibA.Lm);
    expect(kraft.texelMm).toBeGreaterThan(printer.texelMm);
    expect(glossy.cls).toBe('coated');
    expect(glossy.fibA.albedo).toBeLessThan(0); // cracks are dark
    expect(foil.fibA.albedo).toBe(0);
    expect(glossy.handover).toBe(false);
  });
  it('texture strength scales the albedo terms', () => {
    const a = detailParamsFor({ paperId: 'construction', strength: 0.5 });
    const b = detailParamsFor({ paperId: 'construction', strength: 1.5 });
    expect(Math.abs(b.fibA.albedo)).toBeGreaterThan(Math.abs(a.fibA.albedo));
    expect(b.tooth.heightPerUnit).toBeGreaterThan(a.tooth.heightPerUnit);
  });
});

describe('edge hairs follow tearFiberMm / 2.3 (Z13 Q12)', () => {
  it('torn and deckle median length is tearFiberMm / 2.3 for every paper', () => {
    for (const p of Object.values(PAPER_TYPES)) {
      expect(hairMedianMm(p.id, 'torn')).toBeCloseTo(p.tearFiberMm / HAIR_TEAR_DIVISOR, 12);
      expect(hairMedianMm(p.id, 'deckle')).toBeCloseTo(p.tearFiberMm / HAIR_TEAR_DIVISOR, 12);
    }
    expect(HAIR_TEAR_DIVISOR).toBe(2.3);
  });
  it('hair params: torn hairs are longer than cut ones, coarse papers longer than fine, burned / laser / folded none', () => {
    const torn = hairParamsFor('kraft', 'torn');
    const cut = hairParamsFor('kraft', 'scissors');
    expect(torn.Lmed).toBeGreaterThan(cut.Lmed);
    expect(torn.enabled).toBe(true);
    expect(hairParamsFor('kraft', 'torn').Lmed).toBeGreaterThan(hairParamsFor('glossy-photo', 'torn').Lmed);
    for (const t of ['burned', 'laser', 'folded', 'clean'] as const) expect(hairParamsFor('kraft', t).enabled).toBe(false);
    expect(hairParamsFor('foil', 'torn').enabled).toBe(false);
    expect(torn.Lcap).toBeLessThanOrEqual(2.2);
    for (const c of torn.colourLin) expect(c).toBeGreaterThanOrEqual(0);
  });
});

describe('uniform packing matches the shader uniform list', () => {
  it('detailUniformValues fills exactly DETAIL_UNIFORMS', () => {
    const dp = detailParamsFor({ paperId: 'cardstock' });
    const u = detailUniformValues(dp, { scale: 4, pxPerMm: PX_PER_MM, slope: [0.3, -0.2], tool: 'torn', seedOff: [123.4, 56.7] });
    expect(Object.keys(u).sort()).toEqual([...DETAIL_UNIFORMS].sort());
    expect(u.u_dGate[0]).toBeGreaterThan(0.99); // S = 4: 0.021 mm
    expect(u.u_dGate[1]).toBeGreaterThanOrEqual(0);
    expect(u.u_dHair2[3]).toBe(1);
    expect(Number.isInteger(u.u_dGate[3])).toBe(true);
    for (const v of Object.values(u)) for (const x of v) expect(Number.isFinite(x)).toBe(true);
  });
  it('at S = 1 the gate weight is 0 (the program is not drawn at all)', () => {
    const dp = detailParamsFor({ paperId: 'cardstock' });
    const u = detailUniformValues(dp, { scale: 1, pxPerMm: PX_PER_MM, slope: [0, 0], tool: 'clean', seedOff: [0, 0] });
    expect(u.u_dGate[0]).toBe(0);
    expect(u.u_dHair2[3]).toBe(0);
  });
});



