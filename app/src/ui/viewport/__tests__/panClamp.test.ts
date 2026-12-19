/**
 * Pan limit of the viewport (lane W1, docs/ZOOM_TEXTURES.md Q4): the view centre stays inside the mat inflated by
 * max(100 mm, half the short side), whatever the zoom; zoomToFit's pan is always inside it.
 */
import { describe, expect, it } from 'vitest';
import { centreMm, clampPanToSurface, type PanArgs } from '../panClamp';
import { clampToPanLimit, workSurfaceFor } from '../../../render/workSurface';
import { workSurfaceOf } from '../workSurfaceView';

const PXMM = 300 / 25.4;
const spec = workSurfaceFor(127, 177.8, 'right', 'kraft');
const VW = 1044, VH = 789;
const view = (zoom: number, cxMm: number, cyMm: number): PanArgs => ({ zoom, vw: VW, vh: VH, pxPerMm: PXMM, panX: VW / 2 - cxMm * PXMM * zoom, panY: VH / 2 - cyMm * PXMM * zoom });

describe('clampPanToSurface', () => {
  it('leaves a pan whose centre is inside the limit alone (same numbers, so no store write is needed)', () => {
    for (const z of [0.03, 0.15, 0.334, 1, 8]) {
      const a = view(z, 63, 89);
      expect(clampPanToSurface(spec, a)).toEqual({ panX: a.panX, panY: a.panY });
    }
  });
  it('pulls a centre far to the right and below back to the limit edge, and the result is inside', () => {
    for (const z of [0.05, 0.334, 4]) {
      const a = view(z, 5000, 4000);
      const r = clampPanToSurface(spec, { ...a });
      const c = centreMm({ ...a, panX: r.panX, panY: r.panY });
      expect(c.x).toBeCloseTo(spec.panLimit.x + spec.panLimit.w, 6);
      expect(c.y).toBeCloseTo(spec.panLimit.y + spec.panLimit.h, 6);
    }
  });
  it('clamps each axis on its own (a drag along the limit slides, it does not stick)', () => {
    const a = view(1, -5000, 89);
    const r = clampPanToSurface(spec, a);
    expect(r.panY).toBe(a.panY);
    expect(centreMm({ ...a, panX: r.panX, panY: r.panY }).x).toBeCloseTo(spec.panLimit.x, 6);
  });
  it('is idempotent and agrees with clampToPanLimit in mm', () => {
    const a = view(0.8, -900, 700);
    const r = clampPanToSurface(spec, a);
    expect(clampPanToSurface(spec, { ...a, panX: r.panX, panY: r.panY })).toEqual(r);
    const c = centreMm(a);
    const k = clampToPanLimit(spec, c);
    const c2 = centreMm({ ...a, panX: r.panX, panY: r.panY });
    expect(c2.x).toBeCloseTo(k.x, 6);
    expect(c2.y).toBeCloseTo(k.y, 6);
  });
  it('the card centred by zoomToFit is inside the limit at every fit zoom (the clamp can never trap Fit)', () => {
    for (const z of [0.03, 0.2, 0.334, 0.5]) {
      const w = 127 * PXMM, h = 177.8 * PXMM;
      const a: PanArgs = { zoom: z, vw: VW, vh: VH, pxPerMm: PXMM, panX: (VW - w * z) / 2, panY: (VH - h * z) / 2 };
      expect(clampPanToSurface(spec, a)).toEqual({ panX: a.panX, panY: a.panY });
    }
  });
  it('returns non-finite or degenerate input untouched', () => {
    expect(clampPanToSurface(spec, { ...view(1, 0, 0), panX: NaN })).toEqual({ panX: NaN, panY: expect.any(Number) });
    const z0 = view(1, 0, 0);
    expect(clampPanToSurface(spec, { ...z0, zoom: 0 })).toEqual({ panX: z0.panX, panY: z0.panY });
  });
});

describe('workSurfaceOf (the viewport hook file)', () => {
  const canvas = { widthPx: 1500, heightPx: 2100, dpi: 300 };
  it('is memoised per card size and look, and follows the look', () => {
    const a = workSurfaceOf(canvas, 'kraft');
    expect(workSurfaceOf({ ...canvas }, 'kraft')).toBe(a);
    const m = workSurfaceOf(canvas, 'midnight');
    expect(m).not.toBe(a);
    expect(m.look).toBe('midnight');
    expect(m.mat.colour).not.toEqual(a.mat.colour);
  });
  it('gives every card on the mat in reach: the whole mat and a margin of table fit the pan limit', () => {
    for (const look of ['kraft', 'construction', 'newsprint', 'holiday', 'midnight', 'corkboard']) {
      const s = workSurfaceOf(canvas, look);
      expect(s.panLimit.w).toBeGreaterThan(s.mat.w);
      expect(s.panLimit.h).toBeGreaterThan(s.mat.h);
    }
  });
});
