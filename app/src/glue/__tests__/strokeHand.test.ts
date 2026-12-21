/**
 * The hand of a glue brush bead (strokeHand.ts, owner skill ladder): the same stroke squeezed by a worse hand has a more uneven
 * width; God-like is perfectly even; the Weekend crafter hand is the plain look the brush had before the hand existed.
 */
import { describe, expect, it } from 'vitest';
import type { GlueStroke } from '../../model/types';
import { beadHand } from '../strokeHand';
import { buildHotLayerMap, buildStrokeMap } from '../strokes';

const PPM = 300 / 25.4;
// a straight 60 mm bead, 3.4 mm wide, starting 5 mm in
const stroke: GlueStroke = { points: [[5 * PPM, 20 * PPM], [65 * PPM, 20 * PPM]], widthMm: 3.4 };

/** Bead width (cells with glue in a column) at each column of the middle stretch (10 mm in from both ends). */
function widths(sm: { data: Uint8ClampedArray; w: number; h: number; cell: number; x0: number; y0: number }, min = 128): number[] {
  const out: number[] = [];
  const c0 = Math.ceil((15 * PPM - sm.x0) / sm.cell), c1 = Math.floor((55 * PPM - sm.x0) / sm.cell);
  for (let x = c0; x < c1; x++) {
    let n = 0;
    for (let y = 0; y < sm.h; y++) if (sm.data[(y * sm.w + x) * 4 + 1] > min) n++;
    out.push(n);
  }
  return out;
}
const variance = (v: number[]): number => {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return v.reduce((a, b) => a + (b - m) * (b - m), 0) / v.length;
};

describe('beadHand', () => {
  it('Weekend is the plain look, God-like is perfect, worse hands do everything more', () => {
    const w = beadHand(0.5);
    expect(w.wobble).toBe(1);
    expect(w.blob).toBe(0);
    expect(w.thin).toBe(0);
    expect(w.rag).toBe(0);
    expect(w.start).toBe(1);
    expect(w.stray).toBe(0);
    const g = beadHand(1);
    expect(g.perfect).toBe(true);
    expect(g.wobble).toBe(0);
    expect(g.stray).toBe(0);
    const ladder = [0, 0.25, 0.5, 0.75].map(beadHand);
    for (let i = 1; i < ladder.length; i++) {
      expect(ladder[i - 1].wobble).toBeGreaterThanOrEqual(ladder[i].wobble);
      expect(ladder[i - 1].blob).toBeGreaterThanOrEqual(ladder[i].blob);
      expect(ladder[i - 1].stray).toBeGreaterThanOrEqual(ladder[i].stray);
    }
    expect(beadHand(0).wobble).toBeGreaterThan(w.wobble);
  });
});

describe('bead width by skill', () => {
  for (const [name, build] of [
    ['hot glue', (s: number) => buildHotLayerMap([stroke], PPM, 7, s)],
    ['PVA', (s: number) => buildStrokeMap('pva', stroke, PPM, 7, 0.5, s)],
  ] as const) {
    it(`${name}: no variation at God-like, more at Daycare than Weekend`, () => {
      const v = (s: number) => variance(widths(build(s)!));
      expect(v(1)).toBe(0);
      expect(v(0)).toBeGreaterThan(v(0.5));
      expect(v(0.5)).toBeGreaterThan(v(1));
    });
  }
  it('glue stick: an even swath at God-like, swelling and pinched at Daycare', () => {
    // (a low threshold finds the outline: the streaks inside the swath are the material, at every level)
    const v = (s: number) => variance(widths(buildStrokeMap('glue-stick', { ...stroke, widthMm: 8 }, PPM, 7, 0.5, s)!, 16));
    expect(v(1)).toBeLessThanOrEqual(v(0.5));
    expect(v(0)).toBeGreaterThan(v(0.5) * 2 + 0.5);
  });
  it('the default skill argument is the Weekend crafter hand (unchanged output)', () => {
    const a = buildHotLayerMap([stroke], PPM, 7)!;
    const b = buildHotLayerMap([stroke], PPM, 7, 0.5)!;
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
  });
});

describe('strays by skill', () => {
  it('a flawless hand drags no strings off the bead, a clumsy one does', () => {
    // string distance code (A channel) over many seeds
    const strings = (s: number) => {
      let n = 0;
      for (let seed = 1; seed < 9; seed++) n += buildHotLayerMap([stroke], PPM, seed, s)!.data.filter((v, i) => i % 4 === 3 && v > 0).length;
      return n;
    };
    expect(strings(1)).toBe(0);
    expect(strings(0)).toBeGreaterThan(strings(0.5));
  });
});
describe('bead ends and dabs (GLU-142)', () => {
  /** Glue cells in the column at x mm (stroke map, threshold on the signed-distance code: inside = above the middle). */
  const widthAt = (sm: Parameters<typeof widths>[0], mm: number) => {
    const x = Math.floor((mm * PPM - sm.x0) / sm.cell);
    let n = 0;
    for (let y = 0; y < sm.h; y++) if (sm.data[(y * sm.w + x) * 4 + 1] > 128) n++;
    return (n * sm.cell) / PPM;
  };
  it('the bead ends differently from seed to seed, and never just stops short of the lift-off point', () => {
    // 0.5 mm before the lift-off point (x = 65 mm) of the 3.4 mm bead
    const ends = Array.from({ length: 12 }, (_, seed) => widthAt(buildHotLayerMap([stroke], PPM, seed + 1, 0.5)!, 64.5));
    for (const w of ends) expect(w).toBeGreaterThan(0);
    expect(Math.max(...ends) - Math.min(...ends)).toBeGreaterThan(1);
  });
  it('a dab is a whole dome, not half of one', () => {
    const dab: GlueStroke = { points: [[20 * PPM, 20 * PPM]], widthMm: 4 };
    const sm = buildHotLayerMap([dab], PPM, 7, 1)!;
    expect(widthAt(sm, 18.5)).toBeGreaterThan(2);
    expect(widthAt(sm, 21.5)).toBeCloseTo(widthAt(sm, 18.5), 0);
  });
});
describe('a click leaves a dab of glue', () => {
  const dab: GlueStroke = { points: [[20 * PPM, 20 * PPM]], widthMm: 4 };
  for (const t of ['pva', 'glue-stick', 'hot-glue'] as const) {
    it(t, () => {
      const sm = buildStrokeMap(t, dab, PPM, 7, 0.05, 0.5)!;
      // cells with glue: coverage / density (G) well above nothing
      let n = 0;
      for (let i = 0; i < sm.w * sm.h; i++) if (sm.data[i * 4 + 1] > (t === 'hot-glue' ? 128 : 40)) n++;
      expect(n).toBeGreaterThan(50);
    });
  }
});