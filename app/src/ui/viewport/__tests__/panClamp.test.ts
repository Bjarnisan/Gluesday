/**
 * Pan limit of the viewport (lane W1 and its follow-up F2, docs/ZOOM_TEXTURES.md Q4): the view rectangle must still
 * intersect the mat by MIN_MAT_OVERLAP_PX on each axis, whatever the zoom and the drag direction; zoomToFit's pan is
 * always inside the rule.
 */
import { describe, expect, it } from 'vitest';
import { centreLimits, centreMm, clampPanToSurface, MIN_MAT_OVERLAP_PX, viewRectMm, type PanArgs } from '../panClamp';
import { workSurfaceFor } from '../../../render/workSurface';
import { workSurfaceOf } from '../workSurfaceView';

const PXMM = 300 / 25.4;
const spec = workSurfaceFor(127, 177.8, 'right', 'kraft');
const mat = spec.mat;
const VW = 1044, VH = 789;
const view = (zoom: number, cxMm: number, cyMm: number): PanArgs => ({ zoom, vw: VW, vh: VH, pxPerMm: PXMM, panX: VW / 2 - cxMm * PXMM * zoom, panY: VH / 2 - cyMm * PXMM * zoom });
/** The overlap of the view with the mat, in CSS px, per axis. */
function overlapPx(a: PanArgs): { x: number; y: number } {
  const v = viewRectMm(a);
  const s = a.zoom * a.pxPerMm;
  return { x: (Math.min(v.x1, mat.x + mat.w) - Math.max(v.x0, mat.x)) * s, y: (Math.min(v.y1, mat.y + mat.h) - Math.max(v.y0, mat.y)) * s };
}
const apply = (a: PanArgs): PanArgs => ({ ...a, ...clampPanToSurface(spec, a) });

describe('clampPanToSurface (the view rectangle must intersect the mat)', () => {
  it('leaves a pan whose view already overlaps the mat alone (same numbers, so no store write is needed)', () => {
    for (const z of [0.03, 0.15, 0.334, 1, 8]) {
      const a = view(z, 63, 89);
      expect(clampPanToSurface(spec, a)).toEqual({ panX: a.panX, panY: a.panY });
    }
  });
  it('pulls a far diagonal drag back so that at least MIN_MAT_OVERLAP_PX of the mat stays in view on each axis', () => {
    for (const z of [0.03, 0.05, 0.2, 0.334, 1, 4, 8]) {
      for (const [dx, dy] of [[1, 1], [-1, -1], [1, -1], [-1, 1], [1, 0], [0, -1]]) {
        const r = apply(view(z, 63 + dx * 50000, 89 + dy * 50000));
        const o = overlapPx(r);
        // the cap is the smaller of the 64 px and the view and the mat extent (at zoom 0.03 the whole mat is only 160 px wide)
        const s = z * PXMM;
        const want = Math.min(MIN_MAT_OVERLAP_PX, VW, mat.w * s) - 1e-6;
        const wantY = Math.min(MIN_MAT_OVERLAP_PX, VH, mat.h * s) - 1e-6;
        if (dx !== 0) expect(o.x, `zoom ${z} drag ${dx},${dy}`).toBeGreaterThanOrEqual(want);
        if (dy !== 0) expect(o.y, `zoom ${z} drag ${dx},${dy}`).toBeGreaterThanOrEqual(wantY);
      }
    }
  });
  it('the old failure: at Fit a diagonal drag used to end on bare table; now the mat is on screen', () => {
    const z = 0.334;
    const s = z * PXMM;
    const a = view(z, 63, 89);
    // the old rule bounded the centre to the mat inflated by max(100 mm, half the short side) = 150 mm: that diagonal corner
    const cx = mat.x + mat.w + 150, cy = mat.y + mat.h + 150;
    const farOld = view(z, cx, cy);
    expect(a.vw / s / 2).toBeGreaterThan(100); // the view half-width at Fit (mm) is larger than the old margin: the old corner showed no mat
    const v = viewRectMm(farOld);
    expect(v.x0).toBeGreaterThan(mat.x + mat.w); // bare table only
    const r = apply(farOld);
    expect(overlapPx(r).x).toBeGreaterThanOrEqual(MIN_MAT_OVERLAP_PX - 1e-6);
    expect(overlapPx(r).y).toBeGreaterThanOrEqual(MIN_MAT_OVERLAP_PX - 1e-6);
  });
  it('clamps each axis on its own (a drag along the limit slides, it does not stick)', () => {
    const a = view(1, -5000, 89);
    const r = clampPanToSurface(spec, a);
    expect(r.panY).toBe(a.panY);
    const lim = centreLimits(spec, a);
    expect(centreMm({ ...a, panX: r.panX, panY: r.panY }).x).toBeCloseTo(lim.x0, 6);
  });
  it('is idempotent and its limits are the extreme positions', () => {
    const a = view(0.8, -900, 700);
    const r = clampPanToSurface(spec, a);
    expect(clampPanToSurface(spec, { ...a, panX: r.panX, panY: r.panY })).toEqual(r);
    const lim = centreLimits(spec, a);
    const c = centreMm({ ...a, panX: r.panX, panY: r.panY });
    expect(c.x).toBeCloseTo(lim.x0, 6);
    expect(c.y).toBeCloseTo(lim.y1, 6);
  });
  it('a pan already inside is never moved, even right at the limit (no jitter at the boundary)', () => {
    for (const z of [0.1, 1, 8]) {
      const lim = centreLimits(spec, view(z, 0, 0));
      const a = view(z, lim.x1, lim.y0);
      const r = apply(a);
      expect(centreMm(r).x).toBeCloseTo(lim.x1, 6);
      expect(centreMm(r).y).toBeCloseTo(lim.y0, 6);
    }
  });
  it('the card centred by zoomToFit is inside the rule at every fit zoom (the clamp can never trap Fit), also when the print is larger than the card', () => {
    for (const z of [0.03, 0.2, 0.334, 0.5]) {
      const w = 127 * PXMM, h = 177.8 * PXMM;
      const a: PanArgs = { zoom: z, vw: VW, vh: VH, pxPerMm: PXMM, panX: (VW - w * z) / 2, panY: (VH - h * z) / 2 };
      expect(clampPanToSurface(spec, a)).toEqual({ panX: a.panX, panY: a.panY });
    }
    // an instant print frame around the card (UI-L6): Fit of a 20 % larger rectangle
    const w = 127 * 1.2 * PXMM, h = 177.8 * 1.2 * PXMM;
    const z = Math.min((VW - 88) / w, (VH - 88) / h);
    const a: PanArgs = { zoom: z, vw: VW, vh: VH, pxPerMm: PXMM, panX: (VW - w * z) / 2 + 0.1 * 127 * PXMM * z, panY: (VH - h * z) / 2 + 0.1 * 177.8 * PXMM * z };
    expect(clampPanToSurface(spec, a)).toEqual({ panX: a.panX, panY: a.panY });
  });
  it('wheel zoom anchoring is untouched while the view overlaps the mat: the point under the pointer stays put', () => {
    const a = view(0.334, 63, 89);
    const mx = 300, my = 200;
    const nz = 0.5;
    const anchored = { panX: mx - ((mx - a.panX) * nz) / a.zoom, panY: my - ((my - a.panY) * nz) / a.zoom };
    const r = clampPanToSurface(spec, { ...a, zoom: nz, ...anchored });
    expect(r).toEqual(anchored);
  });
  it('every zoom of the range has a non-empty allowed band, on tiny and huge viewports too', () => {
    for (const z of [0.03, 0.1, 1, 8]) {
      for (const [vw, vh] of [[40, 30], [300, 200], [3840, 2160]]) {
        const lim = centreLimits(spec, { zoom: z, vw, vh, pxPerMm: PXMM });
        expect(lim.x1).toBeGreaterThanOrEqual(lim.x0);
        expect(lim.y1).toBeGreaterThanOrEqual(lim.y0);
      }
    }
  });
  it('returns non-finite or degenerate input untouched', () => {
    expect(clampPanToSurface(spec, { ...view(1, 0, 0), panX: NaN })).toEqual({ panX: NaN, panY: expect.any(Number) });
    const z0 = view(1, 0, 0);
    expect(clampPanToSurface(spec, { ...z0, zoom: 0 })).toEqual({ panX: z0.panX, panY: z0.panY });
    expect(clampPanToSurface(spec, { ...z0, vw: 0 })).toEqual({ panX: z0.panX, panY: z0.panY });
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
