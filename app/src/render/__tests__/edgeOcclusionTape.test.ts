import { describe, expect, it } from 'vitest';
import { EDGE_AO_REACH_MM, edgeOcclusionGlsl, edgeOcclusionRampGlsl, edgeOcclusionSceneReach, edgeOcclusionTapeStepMm, TAPE_RING_KINDS, TAPE_RING_MAX_STEP_MM, tapeRingAo, tapeRingStepMm } from '../edgeOcclusion';
import { tapeFS } from '../../glue/shaders';
import { ringSceneStepMm } from '../capture/plan';

const K = 0.7, SOFT = 0.8, TL = 0.7, AMB = 0.42;
const foot = (kind: (typeof TAPE_RING_KINDS)[number], side: 'shadow' | 'lit' = 'shadow', x = 0.05) => 1 - AMB * tapeRingAo(kind, x, side, K, SOFT, TL);

describe('the tape edge shadow (the ring on what the tape lies on)', () => {
  it('the thickness table is the design table, thinnest to thickest', () => {
    expect(['clear', 'washi', 'masking', 'electrical', 'duct'].map((k) => tapeRingStepMm(k as never))).toEqual([0.06, 0.09, 0.13, 0.15, 0.2]);
    expect(TAPE_RING_MAX_STEP_MM).toBe(0.2);
  });
  it('the foot beside the strip is 0.97 .. 0.90 of the light for clear .. duct at K 0.7', () => {
    const want: Array<[(typeof TAPE_RING_KINDS)[number], number]> = [['clear', 0.97], ['washi', 0.95], ['masking', 0.93], ['electrical', 0.92], ['duct', 0.9]];
    for (const [k, v] of want) expect(foot(k)).toBeGreaterThan(v - 0.03), expect(foot(k)).toBeLessThan(v + 0.03);
    const order = ['clear', 'washi', 'masking', 'electrical', 'duct'] as const;
    for (let i = 1; i < order.length; i++) expect(foot(order[i]!)).toBeLessThan(foot(order[i - 1]!));
  });
  it('the ring is one-sided (the shadow side is darker) and fades to nothing far away', () => {
    for (const k of TAPE_RING_KINDS) {
      expect(tapeRingAo(k, 0.3, 'shadow', K, SOFT, TL)).toBeGreaterThan(tapeRingAo(k, 0.3, 'lit', K, SOFT, TL));
      expect(tapeRingAo(k, 4, 'shadow', K, SOFT, TL)).toBe(0);
      expect(tapeRingAo(k, 4, 'lit', K, SOFT, TL)).toBe(0);
    }
  });
  it('strength 0 is off, the ring grows with the strength, and an overhead key is symmetric', () => {
    for (const k of TAPE_RING_KINDS) {
      expect(tapeRingAo(k, 0.1, 'shadow', 0, SOFT, TL)).toBe(0);
      expect(tapeRingAo(k, 0.1, 'shadow', 1, SOFT, TL)).toBeGreaterThan(tapeRingAo(k, 0.1, 'shadow', 0.5, SOFT, TL));
      expect(Math.abs(tapeRingAo(k, 0.2, 'shadow', K, SOFT, 0) - tapeRingAo(k, 0.2, 'lit', K, SOFT, 0))).toBeLessThan(1e-9);
    }
  });
  it('a receiver gap (a sheet under the strip) deepens the ring', () => {
    expect(tapeRingAo('masking', 0.2, 'shadow', K, SOFT, TL, 0.3)).toBeGreaterThan(tapeRingAo('masking', 0.2, 'shadow', K, SOFT, TL, 0));
  });
  it('the view reach adds the strip to what lies below it and the lift', () => {
    expect(edgeOcclusionTapeStepMm('duct')).toBeCloseTo(0.2, 9);
    expect(edgeOcclusionTapeStepMm('clear', 0.5, 0.3)).toBeCloseTo(0.86, 9);
  });
  it('every tape variant of the shader carries the ring code, one thickness constant per kind', () => {
    for (let k = 0; k < 5; k++) {
      const src = tapeFS(k, 0);
      expect(src).toContain(`#define EO_TAPE_H ${tapeRingStepMm(k).toFixed(3)}`);
      for (const w of ['u_eoK', 'u_eoSoft', 'u_eoAmb', 'u_eoClip', 'tapeDiscCov', 'eoRamp', 'ringAo']) expect(src).toContain(w);
      expect(src).toContain(edgeOcclusionGlsl().split('\n')[0]!);
      expect(src).toContain(edgeOcclusionRampGlsl().trim().split('\n')[0]!);
    }
  });
});

describe('the scene reach of the ring counts the tape (capture/plan.ts ringSceneStepMm, used by the view plan)', () => {
  it('a thick lifted tape over a board raises hMax and the reach, never past the export apron', () => {
    const board = 2.0;
    const bare = ringSceneStepMm([board], [], []);
    expect(bare).toBe(board);
    const duct = ringSceneStepMm([board], [{ kind: 'duct', liftMm: 0.35 + 0.9 * 0.6 }], []);
    expect(duct).toBeCloseTo(board + 0.2 + 0.89, 9);
    expect(duct).toBeCloseTo(edgeOcclusionTapeStepMm('duct', 0.89, board), 9);
    for (const soft of [0, 0.5, 1]) {
      const r0 = edgeOcclusionSceneReach(bare, soft), r1 = edgeOcclusionSceneReach(duct, soft);
      expect(r1).toBeGreaterThanOrEqual(r0);
      expect(r1).toBeLessThanOrEqual(EDGE_AO_REACH_MM);
      expect(r1).toBeLessThanOrEqual(3.5); // the export tile apron (Renderer SCENE_REACH_MM = 3.5 mm) holds it
    }
  });
  it('tape on the bare card still has a step (its own thickness), corner tapes use the thickest tape, a clear strip is thinner than duct', () => {
    expect(ringSceneStepMm([], [{ kind: 'clear', liftMm: 0 }], [])).toBeCloseTo(0.06, 9);
    expect(ringSceneStepMm([1], [], [0.5])).toBeCloseTo(1 + TAPE_RING_MAX_STEP_MM + 0.5, 9);
    expect(ringSceneStepMm([], [{ kind: 'clear', liftMm: 0 }], [])).toBeLessThan(ringSceneStepMm([], [{ kind: 'duct', liftMm: 0 }], []));
    expect(ringSceneStepMm([], [], [])).toBe(0);
  });
});