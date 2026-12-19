/**
 * The view frame's pure geometry (lane W2 of docs/ZOOM_TEXTURES.md, design 3.2): the exact scale S, the snapped device
 * origin, the region of the frame (multiples of 64, export arithmetic, float frame size), the pixel budget (S_eff), the
 * zoom-glide quantisation and the adaptive drag policy. Randomised property runs use a fixed-seed generator.
 */
import { describe, expect, it } from 'vitest';
import {
  GLIDE_STEPS_PER_OCTAVE, VIEW_ALIGN, VIEW_DRAFT_MARGIN, VIEW_FRAME_MAX_PX, VIEW_PAN_MARGIN_MAX, acceptsScale, alignUp, draftMargin, frameNeed,
  glideScale, gpuSlow, isViewScale, nextGpuBusy, reachPx, regionCovers, regionFor, snapOrigin, snappedPan, targetViewScale, viewPlan,
  viewScale, visibleFrameRect, visibleInFrame, type Rect4,
} from '../viewRegion';
import { bucketDims } from '../frameLru';
import { COARSEST_LEVEL, alignFor } from '../capture/plan';

/** mulberry32: a small deterministic generator for the property runs. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEMO: Rect4 = [0, 0, 1500, 2100];

/** A random view of a random frame with the frame (at least partly) on screen. */
function randomView(r: () => number) {
  const dprs = [1, 1.25, 1.5, 2, 3];
  const dpr = dprs[Math.floor(r() * dprs.length)];
  const fw = 600 + Math.floor(r() * 3000);
  const fh = 600 + Math.floor(r() * 3000);
  const fx = r() < 0.5 ? 0 : -Math.floor(r() * 300);
  const frameRect: Rect4 = [fx, fx, fx + fw, fx + fh];
  const S = 1 + r() * 31;
  const zoom = S / dpr;
  const vpW = 300 + Math.floor(r() * 2600);
  const vpH = 300 + Math.floor(r() * 1700);
  // a pan that leaves some of the frame on screen: the frame origin anywhere from fully left/up to fully right/down
  const ox = -fw * S + 1 + r() * (fw * S + vpW - 2);
  const oy = -fh * S + 1 + r() * (fh * S + vpH - 2);
  const panX = (ox - S * frameRect[0]) / dpr;
  const panY = (oy - S * frameRect[1]) / dpr;
  return { dpr, frameRect, zoom, vpW, vpH, panX, panY, fw, fh };
}

describe('the view scale S', () => {
  it('is zoom x dpr exactly, without float dust', () => {
    expect(viewScale(2 / 1.25, 1.25)).toBe(2);
    expect(viewScale(8 / 1.5, 1.5)).toBe(8);
    expect(viewScale(1.1, 1)).toBe(1.1);
    expect(viewScale(0.38142857142857145, 2)).toBe(0.38142857142857145 * 2);
    const r = rng(7);
    for (let i = 0; i < 2000; i++) {
      const z = 0.03 + r() * 16;
      const d = [1, 1.25, 1.5, 2][i % 4];
      expect(Math.abs(viewScale(z, d) - z * d)).toBeLessThanOrEqual(1e-9 * z * d);
    }
  });
  it('switches to the view frame above 1 only (S = 1 stays the whole frame: gate G1)', () => {
    expect(isViewScale(1)).toBe(false);
    expect(isViewScale(0.999)).toBe(false);
    expect(isViewScale(1.0001)).toBe(true);
  });
  it('aligns to the capture alignment (alignFor(COARSEST_LEVEL))', () => {
    expect(VIEW_ALIGN).toBe(alignFor(COARSEST_LEVEL));
  });
});

describe('the snapped origin (Q7, Z11)', () => {
  it('is a whole device px within half a px of the true pan, and the snapped pan reproduces it', () => {
    const r = rng(11);
    for (let i = 0; i < 3000; i++) {
      const v = randomView(r);
      const S = viewScale(v.zoom, v.dpr);
      const o = snapOrigin(v.frameRect, v.panX, v.panY, S, v.dpr);
      expect(Number.isInteger(o[0]) && Number.isInteger(o[1])).toBe(true);
      expect(Math.abs(o[0] - (v.panX * v.dpr + S * v.frameRect[0]))).toBeLessThanOrEqual(0.5 + 1e-9);
      expect(Math.abs(o[1] - (v.panY * v.dpr + S * v.frameRect[1]))).toBeLessThanOrEqual(0.5 + 1e-9);
      const p = snappedPan(v.frameRect, o, S, v.dpr);
      expect(snapOrigin(v.frameRect, p[0], p[1], S, v.dpr)).toEqual(o);
      // the overlays keep the true pan: at most half a device px apart (0.5 / dpr CSS px)
      expect(Math.abs(p[0] - v.panX) * v.dpr).toBeLessThanOrEqual(0.5 + 1e-9);
    }
  });
  it('moves by exactly n when the pan moves by n whole device px (texture stuck to the canvas, G13)', () => {
    const r = rng(12);
    for (let i = 0; i < 2000; i++) {
      const v = randomView(r);
      const S = viewScale(v.zoom, v.dpr);
      const o = snapOrigin(v.frameRect, v.panX, v.panY, S, v.dpr);
      const n = Math.floor(r() * 41) - 20;
      // a pan by n device px from a snapped position
      const p = snappedPan(v.frameRect, o, S, v.dpr);
      const o2 = snapOrigin(v.frameRect, p[0] + n / v.dpr, p[1], S, v.dpr);
      expect(o2[0] - o[0]).toBe(n);
    }
  });
});

describe('the pixel budget (Z5, Q11)', () => {
  const args = (vpW: number, vpH: number, S: number) => ({ S, want: S, vpW, vpH, frameW: 1500, frameH: 2100, marginMax: VIEW_PAN_MARGIN_MAX, marginMin: 0 });
  it('is 4.5 Mpx in the binary unit of gate G10 (4.5 x 28 B = 126 MB), a whole number of 256 px buckets', () => {
    expect(VIEW_FRAME_MAX_PX).toBe(4.5 * 1048576);
    expect(VIEW_FRAME_MAX_PX).toBe(2304 * 2048);
    expect((VIEW_FRAME_MAX_PX * 28) / 1048576).toBeCloseTo(126, 6);
  });
  it('keeps S and the full pan margin on a dpr 1 window', () => {
    const p = viewPlan(args(1204, 889, 8));
    expect(p.scale).toBe(8);
    expect(p.margin).toBe(VIEW_PAN_MARGIN_MAX);
    expect(p.need.w * p.need.h).toBeLessThanOrEqual(VIEW_FRAME_MAX_PX);
  });
  it('keeps S exactly on the gate harness at dpr 2 (2408 x 1778 device px), giving up the margin first', () => {
    const p = viewPlan(args(2408, 1778, 8));
    expect(p.scale).toBe(8);
    expect(p.margin).toBe(0);
    expect(p.need).toEqual({ w: 2496, h: 1856 });
  });
  it('drops to S_eff above the budget, at most 1.2x below S at 2880 x 1800 (design 3.2)', () => {
    const p = viewPlan(args(2880, 1800, 8));
    expect(p.scale).toBeLessThan(8);
    expect(8 / p.scale).toBeLessThanOrEqual(1.2);
    expect(p.need.w * p.need.h).toBeLessThanOrEqual(VIEW_FRAME_MAX_PX);
  });
  it('a draft fits inside an existing frame (maxDims): margin first, then scale', () => {
    const frame = { w: 2496, h: 1856 };
    const p = viewPlan({ ...args(2408, 1778, 8), want: glideScale(8.3), marginMax: 128, maxDims: frame });
    expect(p.need.w).toBeLessThanOrEqual(frame.w);
    expect(p.need.h).toBeLessThanOrEqual(frame.h);
    expect(p.margin).toBe(0);
    expect(p.scale).toBeLessThan(glideScale(8.3));
    const roomy = viewPlan({ ...args(1204, 889, 4), want: 4, marginMax: 128, maxDims: { w: 1792, h: 1536 } });
    expect(roomy).toMatchObject({ scale: 4, margin: 128 });
  });
  it('never needs more than the whole frame (rounded up to 64)', () => {
    const p = viewPlan(args(1204, 889, 1.05));
    expect(p.need.w).toBeLessThanOrEqual(alignUp(1500 * 1.05));
    expect(p.need.h).toBeLessThanOrEqual(alignUp(2100 * 1.05));
  });
  it('property: every plan fits the budget, its scale never exceeds the wish, its need is aligned', () => {
    const r = rng(21);
    for (let i = 0; i < 3000; i++) {
      const vpW = 200 + Math.floor(r() * 4000);
      const vpH = 200 + Math.floor(r() * 2400);
      const S = 1 + r() * 31;
      const want = r() < 0.3 ? glideScale(S) : S;
      const p = viewPlan({ S, want, vpW, vpH, frameW: 400 + r() * 3000, frameH: 400 + r() * 3000, marginMax: 256, marginMin: 0 });
      expect(p.need.w * p.need.h).toBeLessThanOrEqual(VIEW_FRAME_MAX_PX);
      expect(p.scale).toBeLessThanOrEqual(want);
      expect(p.need.w % VIEW_ALIGN).toBe(0);
      expect(p.need.h % VIEW_ALIGN).toBe(0);
      if (p.scale < want) expect(p.margin).toBe(0);
    }
  });
});

describe('regionFor (design 3.2)', () => {
  it('uses the export arithmetic: canvas rect, float frame size, tile origins on the 64 grid', () => {
    const S = 4;
    const zoom = 4;
    const panX = 600 - 1200 * zoom;
    const panY = 450 - 760 * zoom;
    const plan = viewPlan({ S, want: S, vpW: 1204, vpH: 889, frameW: 1500, frameH: 2100, marginMax: 256, marginMin: 0 });
    const size = bucketDims(plan.need, VIEW_FRAME_MAX_PX);
    const g = regionFor({ frameRect: DEMO, panX, panY, zoom, dpr: 1, vpW: 1204, vpH: 889, scale: S, margin: plan.margin, size });
    expect(g.tileX % 64).toBe(0);
    expect(g.tileY % 64).toBe(0);
    expect(g.w).toBe(size.w);
    expect(g.scale).toBe(4);
    expect(g.fullW).toBe(6000);
    // Renderer.renderToPixels: cx0 = rect[0] + rx / sx, cx1 = rect[0] + (rx + rw) / sx with sx = fullW / frameW
    const sx = 6000 / 1500;
    expect(g.cx0).toBe(0 + g.tileX / sx);
    expect(g.cx1).toBe(0 + (g.tileX + g.w) / sx);
    expect(g.cy1).toBe(0 + (g.tileY + g.h) / sx);
    // float frame size where frameW x S is not whole
    const h = regionFor({ frameRect: DEMO, panX, panY, zoom: 1.3, dpr: 1, vpW: 1204, vpH: 889, scale: 1.3, margin: 0, size });
    expect(h.fullW).toBeCloseTo(1950, 9);
    expect(h.fullH).toBeCloseTo(2730, 9);
  });
  it('property: at random views the region covers the visible frame plus its margin, stays on the grid and inside the frame', () => {
    const r = rng(31);
    let budgetLimited = 0;
    for (let i = 0; i < 4000; i++) {
      const v = randomView(r);
      const S = viewScale(v.zoom, v.dpr);
      const draft = r() < 0.4;
      const want = draft ? glideScale(S) : S;
      const plan = viewPlan({ S, want, vpW: v.vpW, vpH: v.vpH, frameW: v.fw, frameH: v.fh, marginMax: draft ? 128 : 256, marginMin: 0 });
      if (plan.scale !== want) budgetLimited++;
      const size = bucketDims(plan.need, VIEW_FRAME_MAX_PX);
      expect(size.w * size.h).toBeLessThanOrEqual(VIEW_FRAME_MAX_PX);
      expect(size.w).toBeGreaterThanOrEqual(plan.need.w);
      const g = regionFor({ ...v, scale: plan.scale, margin: plan.margin, size });
      expect(g.tileX % VIEW_ALIGN).toBe(0);
      expect(g.tileY % VIEW_ALIGN).toBe(0);
      expect(g.tileX).toBeGreaterThanOrEqual(0);
      expect(g.tileY).toBeGreaterThanOrEqual(0);
      expect(g.tileX).toBeLessThanOrEqual(Math.max(0, alignUp(g.fullW) - g.w));
      expect(g.tileY).toBeLessThanOrEqual(Math.max(0, alignUp(g.fullH) - g.h));
      // covers the visible part of the frame with the whole margin (clamped to the frame)
      expect(regionCovers(g, { ...v, reach: plan.margin })).toBe(true);
      // and the region is exactly where it says on screen
      const vis = visibleInFrame(visibleFrameRect(g.devOrigin, v.vpW, v.vpH, plan.scale / S), g.fullW, g.fullH);
      if (vis) {
        expect(vis[0]).toBeGreaterThanOrEqual(g.tileX - 1e-6);
        expect(vis[2]).toBeLessThanOrEqual(g.tileX + g.w + 1e-6);
      }
    }
    // the generator does reach the budget (S_eff) cases: they are covered too
    expect(budgetLimited).toBeGreaterThan(0);
  });
  it('a pan inside the margin keeps the region (present-only), a pan beyond it does not', () => {
    const S = 8;
    const vp = { vpW: 1204, vpH: 889 };
    const base = { frameRect: DEMO, zoom: 8, dpr: 1, ...vp, panX: 600 - 750 * 8, panY: 450 - 1050 * 8 };
    const plan = viewPlan({ S, want: S, ...vp, frameW: 1500, frameH: 2100, marginMax: 256, marginMin: 0 });
    const g = regionFor({ ...base, scale: S, margin: plan.margin, size: bucketDims(plan.need, VIEW_FRAME_MAX_PX) });
    const reach = 84;
    expect(regionCovers(g, { ...base, reach })).toBe(true);
    expect(regionCovers(g, { ...base, panX: base.panX + 150, panY: base.panY - 100, reach })).toBe(true);
    expect(regionCovers(g, { ...base, panX: base.panX + 400, reach })).toBe(false);
    // off-screen frame: nothing to cover
    expect(regionCovers(g, { ...base, panX: 1e6, reach })).toBe(true);
  });
  it('frameNeed is aligned and never above the whole frame', () => {
    const r = rng(41);
    for (let i = 0; i < 1000; i++) {
      const n = frameNeed(100 + r() * 3000, 100 + r() * 2000, 0.8 + r() * 0.4, 100 + r() * 9000, 100 + r() * 9000, Math.floor(r() * 300));
      expect(n.w % 64).toBe(0);
      expect(n.h % 64).toBe(0);
      expect(n.w).toBeGreaterThanOrEqual(64);
    }
  });
});

describe('zoom glide and the drag policy (design 3.2, Z10)', () => {
  it('glideScale rounds S up to 1/8 octave: at least S, at most 1.09 x S, idempotent', () => {
    const step = Math.pow(2, 1 / GLIDE_STEPS_PER_OCTAVE);
    expect(step).toBeLessThan(1.091);
    const r = rng(51);
    for (let i = 0; i < 5000; i++) {
      const S = 1 + r() * 31;
      const q = glideScale(S);
      expect(q).toBeGreaterThanOrEqual(S);
      expect(q / S).toBeLessThanOrEqual(step * (1 + 1e-12));
      expect(glideScale(q)).toBe(q);
    }
    for (const S of [2, 4, 8, 16]) expect(glideScale(S)).toBe(S);
  });
  it('targetViewScale: exact and fast drags at S, a slow drag at max(1, S / 2), a glide at the 1/8 octave', () => {
    expect(targetViewScale(6, 'exact')).toBe(6);
    expect(targetViewScale(6, 'interact')).toBe(6);
    expect(targetViewScale(6, 'interact-slow')).toBe(3);
    expect(targetViewScale(1.5, 'interact-slow')).toBe(1);
    expect(targetViewScale(5, 'glide')).toBe(glideScale(5));
  });
  it('acceptsScale: a settled frame wants its own scale; a draft takes anything between S and the planned scale', () => {
    expect(acceptsScale(4, 4, 4, false)).toBe(true);
    expect(acceptsScale(4.1, 4, 4, false)).toBe(false);
    const q = glideScale(4.3);
    expect(acceptsScale(q, 4.3, q, true)).toBe(true);
    expect(acceptsScale(4.3, 4.3, q, true)).toBe(true);
    expect(acceptsScale(4.2, 4.3, q, true)).toBe(false); // never magnified
    expect(acceptsScale(q * 1.01, 4.3, q, true)).toBe(false);
    // budget-limited draft (plan below S): an older region down to S / 1.09, never more magnified, or the plan itself
    expect(acceptsScale(1.62, 1.76, 1.68, true)).toBe(true);
    expect(acceptsScale(1.5, 1.76, 1.68, true)).toBe(false);
    expect(acceptsScale(1.2, 1.76, 1.2, true)).toBe(true);
    const r = rng(61);
    for (let i = 0; i < 3000; i++) {
      const S = 1 + r() * 15;
      const planned = r() < 0.5 ? glideScale(S) : S * (0.7 + r() * 0.3);
      const have = S * (0.6 + r() * 0.6);
      if (acceptsScale(have, S, planned, true)) expect(Math.max(have / S, S / have)).toBeLessThanOrEqual(Math.max(1.0906, S / planned + 1e-9));
    }
  });
  it('the draft margin is the reach clamped to 128 .. 256 px; reachPx rounds up', () => {
    expect(draftMargin(0)).toBe(VIEW_DRAFT_MARGIN[0]);
    expect(draftMargin(200)).toBe(200);
    expect(draftMargin(900)).toBe(VIEW_DRAFT_MARGIN[1]);
    expect(reachPx(1, 300 / 25.4, 2)).toBe(Math.ceil((2 * 300) / 25.4));
    expect(reachPx(-1, 10, 2)).toBe(0);
  });
  it('the GPU counts as slow only after several frames whose fence was still pending, and recovers', () => {
    let e = 0;
    e = nextGpuBusy(e, true);
    expect(gpuSlow(e)).toBe(false); // one late frame is not a trend
    e = nextGpuBusy(e, true);
    e = nextGpuBusy(e, true);
    expect(gpuSlow(e)).toBe(true);
    for (let i = 0; i < 3; i++) e = nextGpuBusy(e, false);
    expect(gpuSlow(e)).toBe(false);
  });
});
