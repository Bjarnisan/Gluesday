/**
 * The view frame's pure geometry (lane W2 of docs/ZOOM_TEXTURES.md, design 3.2): the exact scale S, the snapped device
 * origin, the region of the frame (multiples of 64, export arithmetic, float frame size), the pixel budget (S_eff), the
 * zoom-glide quantisation and the adaptive drag policy. Randomised property runs use a fixed-seed generator.
 */
import { describe, expect, it } from 'vitest';
import {
  GLIDE_STEPS_PER_OCTAVE, VIEW_ALIGN, VIEW_DRAFT_MARGIN, VIEW_FRAME_MAX_PX, VIEW_PAN_MARGIN_MAX, acceptsScale, alignUp, draftMargin, frameNeed,
  PAN_DRAFT_FALLBACKS, PAN_DRAFT_SCALE, VIEW_PAN_MIN_SLACK, glideScale, gpuSlow, isViewScale, nextGpuBusy, panDraftScale, panDraftScaleFor, panDraftWanted, reachPx, regionCovers, regionFor, snapOrigin, snappedPan, targetViewScale, viewPlan,
  viewScale, visibleFrameRect, visibleInFrame, type Rect4,
} from '../viewRegion';
import { grownGrid } from '../viewRegion';
import { GLIDE_STEP, glideShows, landingScale, wholeScale, widestView } from '../viewRegion';
import { bucketDims } from '../frameLru';
import { COARSEST_LEVEL, TAPE_TENT_REACH_MM, alignFor, apronFor, gatherLevel, viewApron } from '../capture/plan';
import { EDGE_AO_REACH_MM, edgeOcclusionSceneReach } from '../edgeOcclusion';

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

/** The view apron (Renderer.renderView) of the demo card's default capture (0.225 mm reach, no transmitting sheet) at a region scale. */
const PX_PER_MM = 300 / 25.4;
const demoReach = (sc: number) => apronFor(0.225, PX_PER_MM, sc, gatherLevel(reachPx(0.225, PX_PER_MM, sc)), 1);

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
  const args = (vpW: number, vpH: number, S: number) => ({ S, want: S, vpW, vpH, frameW: 1500, frameH: 2100, marginMax: VIEW_PAN_MARGIN_MAX, reachAt: demoReach });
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
  it('D3: at dpr 2 (2408 x 1778 device px) the reach is kept and S_eff drops a little instead (it was the other way round)', () => {
    const p = viewPlan(args(2408, 1778, 8));
    expect(p.scale).toBeLessThan(8);
    expect(8 / p.scale).toBeLessThanOrEqual(1.1);
    expect(p.reach).toBe(demoReach(p.scale));
    expect(p.margin).toBe(p.reach);
    // the frame holds the viewport and the reach on every side (at any pan phase) and fits the budget
    expect(p.need.w).toBeGreaterThanOrEqual(2408 * (p.scale / 8) + 2 * p.reach);
    expect(p.need.h).toBeGreaterThanOrEqual(1778 * (p.scale / 8) + 2 * p.reach);
    expect(p.need.w * p.need.h).toBeLessThanOrEqual(VIEW_FRAME_MAX_PX);
  });
  it('drops to S_eff above the budget; the magnification is bounded (documented per size in docs/ZOOM_TEXTURES.md Z18)', () => {
    const p = viewPlan(args(2880, 1800, 8));
    expect(p.scale).toBeLessThan(8);
    expect(8 / p.scale).toBeLessThanOrEqual(1.3);
    expect(p.margin).toBe(p.reach);
    expect(p.need.w * p.need.h).toBeLessThanOrEqual(VIEW_FRAME_MAX_PX);
  });
  it('the owner display (2560 x 1440 device px) keeps S = 8 exactly with its reach, S = 16 at a bounded magnification', () => {
    const a = viewPlan(args(2560, 1440, 8));
    expect(a.scale).toBe(8);
    expect(a.margin).toBeGreaterThanOrEqual(demoReach(8));
    const b = viewPlan(args(2560, 1440, 16));
    expect(b.scale).toBeLessThan(16);
    expect(16 / b.scale).toBeLessThanOrEqual(1.2);
  });
  it('a draft fits inside an existing frame (maxDims): reach first, then scale; the reach stays', () => {
    const frame = { w: 2496, h: 1856 };
    const p = viewPlan({ ...args(2408, 1778, 8), want: glideScale(8.3), marginMax: 128, maxDims: frame });
    expect(p.need.w).toBeLessThanOrEqual(frame.w);
    expect(p.need.h).toBeLessThanOrEqual(frame.h);
    expect(p.margin).toBe(demoReach(p.scale));
    expect(p.scale).toBeLessThan(glideScale(8.3));
    const roomy = viewPlan({ ...args(1204, 889, 4), want: 4, marginMax: 128, maxDims: { w: 1792, h: 1536 } });
    expect(roomy).toMatchObject({ scale: 4, margin: 128 });
  });  it('never needs more than the whole frame (rounded up to 64)', () => {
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
      const p = viewPlan({ S, want, vpW, vpH, frameW: 400 + r() * 3000, frameH: 400 + r() * 3000, marginMax: 256, reachAt: demoReach });
      expect(p.need.w * p.need.h).toBeLessThanOrEqual(VIEW_FRAME_MAX_PX);
      expect(p.scale).toBeLessThanOrEqual(want);
      expect(p.need.w % VIEW_ALIGN).toBe(0);
      expect(p.need.h % VIEW_ALIGN).toBe(0);
      // D3: the margin never drops below the reach of the scale it was planned for (a constant reach here: 0.225 mm default capture)
      expect(p.margin).toBeGreaterThanOrEqual(demoReach(p.scale));
      expect(p.reach).toBe(demoReach(p.scale));
      if (p.scale < want) expect(p.margin).toBe(p.reach);
    }
  });
});

describe('regionFor (design 3.2)', () => {
  it('uses the export arithmetic: canvas rect, float frame size, tile origins on the 64 grid', () => {
    const S = 4;
    const zoom = 4;
    const panX = 600 - 1200 * zoom;
    const panY = 450 - 760 * zoom;
    const plan = viewPlan({ S, want: S, vpW: 1204, vpH: 889, frameW: 1500, frameH: 2100, marginMax: 256 });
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
      const plan = viewPlan({ S, want, vpW: v.vpW, vpH: v.vpH, frameW: v.fw, frameH: v.fh, marginMax: draft ? 128 : 256, reachAt: demoReach });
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
      // D3: and the apron of the region's scale lies inside it (edge band equals the export's), also when the budget lowered S_eff
      expect(regionCovers(g, { ...v, reach: demoReach(plan.scale) })).toBe(true);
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
    const plan = viewPlan({ S, want: S, ...vp, frameW: 1500, frameH: 2100, marginMax: 256 });
    const g = regionFor({ ...base, scale: S, margin: plan.margin, size: bucketDims(plan.need, VIEW_FRAME_MAX_PX) });
    const reach = 84;
    expect(regionCovers(g, { ...base, reach })).toBe(true);
    expect(regionCovers(g, { ...base, panX: base.panX + 150, panY: base.panY - 100, reach })).toBe(true);
    expect(regionCovers(g, { ...base, panX: base.panX + 400, reach })).toBe(false);
    // off-screen frame: nothing to cover
    expect(regionCovers(g, { ...base, panX: 1e6, reach })).toBe(true);
  });
  it('within a part of the frame: smaller, on the grid, and it still covers all of that part that is visible', () => {
    const r = rng(57);
    for (let i = 0; i < 2000; i++) {
      const v = randomView(r), S = viewScale(v.zoom, v.dpr), [fx, fy, ex, ey] = v.frameRect;
      const within: Rect4 = [fx + r() * 0.3 * v.fw, fy + r() * 0.3 * v.fh, ex - r() * 0.3 * v.fw, ey - r() * 0.3 * v.fh];
      const args = { S, want: S, vpW: v.vpW, vpH: v.vpH, frameW: v.fw, frameH: v.fh, marginMax: 256, reachAt: demoReach };
      const whole = viewPlan(args), plan = viewPlan({ ...args, within: [within[0] - fx, within[1] - fy, within[2] - fx, within[3] - fy] });
      expect(plan.scale).toBeGreaterThanOrEqual(whole.scale);
      const g = regionFor({ ...v, within, scale: plan.scale, margin: plan.margin, size: bucketDims(plan.need, VIEW_FRAME_MAX_PX) });
      expect(g.tileX % VIEW_ALIGN).toBe(0);
      expect(g.tileY % VIEW_ALIGN).toBe(0);
      expect(regionCovers(g, { ...v, within, reach: demoReach(plan.scale) })).toBe(true);
    }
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

describe('the pan draft (W2b D1, W2c D1)', () => {
  // the Renderer's settled plan asks for the reach PLUS a pan margin of 256 target px (W2c D3), as far as the budget allows
  const args = (vpW: number, vpH: number, S: number) => ({ S, want: S, vpW, vpH, frameW: 1500, frameH: 2100, marginMax: demoReach(S) + VIEW_PAN_MARGIN_MAX, reachAt: demoReach });
  it('is wanted when the exact plan has no pan slack or S_eff is below S, not on a canvas with room', () => {
    // 1204 x 889 at dpr 1: slack = the full pan margin of 256: no draft
    expect(panDraftWanted(viewPlan(args(1204, 889, 8)), 8)).toBe(false);
    expect(panDraftWanted(viewPlan(args(1204, 889, 4)), 4)).toBe(false);
    // dpr 2 on the same window (2408 x 1778 device px): S_eff < S
    expect(panDraftWanted(viewPlan(args(2408, 1778, 8)), 8)).toBe(true);
    // the owner display (2560 x 1440 device px): S = 8 fits with no slack, S = 4 with a little
    const own8 = viewPlan(args(2560, 1440, 8));
    expect(own8.scale).toBe(8);
    expect(own8.margin - own8.reach).toBeLessThan(VIEW_PAN_MIN_SLACK);
    expect(panDraftWanted(own8, 8)).toBe(true);
    expect(panDraftWanted(viewPlan(args(2560, 1440, 4)), 4)).toBe(true);
  });
  it('asks for half the scale, never below the whole-frame scale 1; a pan draft keeps a pan of slack in device px', () => {
    expect(PAN_DRAFT_SCALE).toBe(0.5);
    expect(panDraftScale(8)).toBe(4);
    expect(panDraftScale(1.5)).toBe(1);
    expect(targetViewScale(8, 'pan')).toBe(8); // the Renderer decides whether to draft
    // the draft plan of the owner display at S = 8: slack >= 400 device px each side (a pan of +-150 css px is 150 device px)
    const S = 8;
    const d = viewPlan({ ...args(2560, 1440, S), want: panDraftScale(S), scaleStep: 1 / Math.pow(2, 1 / GLIDE_STEPS_PER_OCTAVE) });
    expect(d.scale).toBe(4);
    const slackDev = ((d.need.w - 2560 * (d.scale / S)) / 2 - demoReach(d.scale)) / (d.scale / S);
    expect(slackDev).toBeGreaterThan(400);
  });
});

describe('W2c D1: the pan-draft threshold on the owner windows', () => {
  const PPM = 300 / 25.4;
  const ap = viewApron(0.225, false, 3.5, 0, PPM); // the default capture, no tape, no edge shadow (the W2b scene)
  const plan = (w: number, h: number, S: number) => viewPlan({ S, want: S, vpW: w, vpH: h, frameW: 1500, frameH: 2100, marginMax: ap(S) + VIEW_PAN_MARGIN_MAX, reachAt: ap });
  it('is 192 target px: the owner window 2164 x 1329 at zoom 8 has under 150 px of slack, which a pan of 150 px uses up, so it drafts (the old 48 did not see it)', () => {
    expect(VIEW_PAN_MIN_SLACK).toBe(192);
    const p8 = plan(2164, 1329, 8);
    expect(p8.scale).toBe(8);
    const slack8 = p8.margin - p8.reach;
    expect(slack8).toBeLessThan(150);
    expect(slack8).toBeGreaterThan(48);
    expect(slack8).toBeLessThan(VIEW_PAN_MIN_SLACK);
    expect(panDraftWanted(p8, 8)).toBe(true);
    // zoom 2 holds a pan of +-150 px inside its margin (the kept region covers the view: no render at all, draft or not)
    const p2 = plan(2164, 1329, 2);
    expect(p2.margin - p2.reach).toBeGreaterThanOrEqual(150);
    // the same display at 150 % scaling (1967 x 1274 device px), zoom 8 = S 12
    const p12 = plan(1967, 1274, 12);
    expect(p12.margin - p12.reach).toBeLessThan(VIEW_PAN_MIN_SLACK);
    expect(panDraftWanted(p12, 12)).toBe(true);
  });  it('does not draft where the canvas has real slack (1204 x 889: every S up to 16)', () => {
    for (const S of [2, 4, 8, 16]) expect(panDraftWanted(plan(1204, 889, S), S)).toBe(false);
  });
});

describe('W2c D3: the view reach and the S_eff magnification table of docs/ZOOM_TEXTURES.md Z18', () => {
  const PPM = 300 / 25.4;
  // the rows of the scene-derived ring (Z19 re-derived): a flat card (1.23 mm) and the demo card (1.88 mm: its lifted lettering corner); the 2.34 mm worst case replaced 3.3 mm (owner note: quicker fade)
  const FLAT_ROW = [1, 1, 1, 1.22], DEMO_ROW = [1, 1, 1.08, 1.35], FLAT_ROW_2560 = [1, 1.04, 1.15, 1.33], DEMO_ROW_2560 = [1, 1.08, 1.2, 1.41];
  /** The Renderer's plan for the demo card at a canvas size and scene: capture 0.225 mm, frost 3.5 mm, the scene stages' reach, a pan margin of 256 on top. */
  const mag = (w: number, h: number, S: number, transmits: boolean, stageMm: number) => {
    const ap = viewApron(0.225, transmits, 3.5, stageMm, PPM);
    const p = viewPlan({ S, want: S, vpW: w, vpH: h, frameW: 1500, frameH: 2100, marginMax: ap(S) + VIEW_PAN_MARGIN_MAX, reachAt: ap });
    expect(p.need.w * p.need.h).toBeLessThanOrEqual(VIEW_FRAME_MAX_PX);
    expect(p.reach).toBeGreaterThanOrEqual(ap(p.scale)); // the reach is never cut
    return +(S / p.scale).toFixed(2);
  };
  const row = (w: number, h: number, transmits: boolean, stageMm: number) => [2, 4, 8, 16].map((S) => mag(w, h, S, transmits, stageMm));
  it('default scene (tape and glue layers, Edge shadow on: the stage reach is the ring 2.34 mm)', () => {
    expect(row(2560, 1440, false, EDGE_AO_REACH_MM)).toEqual([1.02, 1.11, 1.25, 1.5]);
    expect(row(2164, 1329, false, EDGE_AO_REACH_MM)).toEqual([1.0, 1.0, 1.13, 1.38]);
    expect(row(2408, 1778, false, EDGE_AO_REACH_MM)).toEqual([1.08, 1.15, 1.3, 1.56]);
    expect(row(3840, 2160, false, EDGE_AO_REACH_MM)).toEqual([1.27, 1.56, 1.69, 1.99]);
    expect(row(1967, 1274, false, EDGE_AO_REACH_MM)).toEqual([1.0, 1.0, 1.06, 1.35]);
  });
  it('tent only (a tape layer, Edge shadow 0: the stage reach is 1.2 mm)', () => {
    expect(row(2560, 1440, false, TAPE_TENT_REACH_MM)).toEqual([1.0, 1.04, 1.13, 1.33]);
    expect(row(2164, 1329, false, TAPE_TENT_REACH_MM)).toEqual([1.0, 1.0, 1.0, 1.22]);
    expect(row(2408, 1778, false, TAPE_TENT_REACH_MM)).toEqual([1.06, 1.11, 1.2, 1.35]);
    expect(row(3840, 2160, false, TAPE_TENT_REACH_MM)).toEqual([1.25, 1.5, 1.59, 1.76]);
  });
  it('a bare scene (no tape, no glue, Edge shadow 0) is the W2b table; a frosted sheet (frost 3.5 mm holds the ring) is larger', () => {
    expect(row(2560, 1440, false, 0)).toEqual([1.0, 1.0, 1.0, 1.11]);
    expect(row(2408, 1778, false, 0)).toEqual([1.04, 1.06, 1.08, 1.18]);
    expect(row(2164, 1329, true, EDGE_AO_REACH_MM)).toEqual([1.15, 1.25, 1.47, 1.91]);
    expect(row(2560, 1440, true, EDGE_AO_REACH_MM)).toEqual([1.22, 1.35, 1.62, 2.03]);
  });
  it('the owner window 2164 x 1329 stays exact up to S 4 and is 1.13 at S 8 with the full 2.34 mm ring (1.22 with the old 3.3 mm); a scene-derived ring of 1.5 mm would keep it at 1.04', () => {
    expect(mag(2164, 1329, 8, false, EDGE_AO_REACH_MM)).toBe(1.13);
    expect(mag(2164, 1329, 8, false, 1.5)).toBeLessThanOrEqual(1.05);
  });
  it('Z19 remedy: the ring reach comes from the scene (edgeOcclusionSceneReach), so a flat card pays less than the 2.34 mm worst case', () => {
    const flat = edgeOcclusionSceneReach(0.34, 0.8); // one cardstock sheet on the card, the default soft key
    const demo = edgeOcclusionSceneReach(1.45, 0.8); // the demo card's tallest step: a lifted corner (0.138 + 3 mm x 0.438)
    const board = edgeOcclusionSceneReach(1.84, 0.8); // the strip's cardboard
    expect(flat).toBeGreaterThan(1.2); // 1.23 mm under the default soft key; a hard key (soft 0) 1.44 mm
    expect(flat).toBeLessThan(1.3);
    expect(edgeOcclusionSceneReach(0.34, 0)).toBeGreaterThan(1.35);
    expect(edgeOcclusionSceneReach(0.34, 0)).toBeLessThan(1.55);
    expect(demo).toBeLessThan(EDGE_AO_REACH_MM);
    expect(board).toBeLessThan(EDGE_AO_REACH_MM);
    expect(board).toBeGreaterThan(demo);
    // the owner window at S 8: the full ring 1.13, the demo's scene ring less, a flat card less still
    expect(mag(2164, 1329, 8, false, EDGE_AO_REACH_MM)).toBe(1.13);
    expect(mag(2164, 1329, 8, false, demo)).toBeLessThan(1.13);
    expect(mag(2164, 1329, 8, false, flat)).toBeLessThan(mag(2164, 1329, 8, false, demo) + 1e-9);
    expect(row(2164, 1329, false, flat)).toEqual(FLAT_ROW);
    expect(row(2164, 1329, false, demo)).toEqual(DEMO_ROW);
    expect(row(2560, 1440, false, flat)).toEqual(FLAT_ROW_2560);
    expect(row(2560, 1440, false, demo)).toEqual(DEMO_ROW_2560);
  });
  it('the scene stages are the largest of tent, ring and frost, never their sum', () => {
    const ap = (tr: boolean, st: number) => viewApron(0.225, tr, 3.5, st, PPM);
    for (const S of [1, 4, 16]) {
      expect(ap(false, EDGE_AO_REACH_MM)(S)).toBeGreaterThan(ap(false, TAPE_TENT_REACH_MM)(S));
      expect(ap(true, EDGE_AO_REACH_MM)(S)).toBeGreaterThan(ap(false, EDGE_AO_REACH_MM)(S)); // frost 3.5 > ring 2.34
      expect(ap(true, EDGE_AO_REACH_MM)(S)).toBe(ap(true, 0)(S)); // the ring adds nothing to a frosted scene
    }
  });
});

describe('W2c D3: the pan draft falls back to a smaller scale when 0.5 S leaves no pan slack', () => {
  const PPM = 300 / 25.4;
  const planAtFor = (w: number, h: number, S: number) => {
    const ap = viewApron(0.225, false, 3.5, EDGE_AO_REACH_MM, PPM);
    return (sc: number) => viewPlan({ S, want: sc, vpW: w, vpH: h, frameW: 1500, frameH: 2100, marginMax: ap(sc) + Math.max(draftMargin(ap(sc)), VIEW_PAN_MIN_SLACK), reachAt: ap, scaleStep: 1 / Math.pow(2, 1 / GLIDE_STEPS_PER_OCTAVE) });
  };
  it('keeps 0.5 S where that holds a pan (the owner window at zoom 8) and never goes below 1', () => {
    expect(PAN_DRAFT_FALLBACKS[0]).toBe(1);
    expect(panDraftScaleFor(8, planAtFor(2164, 1329, 8))).toBe(4);
    expect(panDraftScaleFor(12, planAtFor(1967, 1274, 12))).toBe(6);
    expect(panDraftScaleFor(1.5, planAtFor(2164, 1329, 1.5))).toBe(1);
  });
  it('falls back (0.7, then 0.5 of the half scale) at S = 16 on a 2560 x 1900 canvas (2408 x 1778 held its half scale once the ring fell to 2.34 mm), where the half-scale draft re-rendered every ten frames', () => {
    const planAt = planAtFor(2560, 1900, 16);
    const half = planAt(8);
    expect(half.margin - half.reach).toBeLessThan(VIEW_PAN_MIN_SLACK);
    const sc = panDraftScaleFor(16, planAt);
    expect(sc).toBeLessThan(8);
    expect(sc).toBeGreaterThanOrEqual(1);
    const p = planAt(sc);
    expect(p.scale).toBeCloseTo(sc, 9);
    expect(p.margin - p.reach).toBeGreaterThanOrEqual(VIEW_PAN_MIN_SLACK);
  });
});
describe('a zoom that says where it lands', () => {
  it('is drawn once for one notch, for where it lands, and never shown further from its size than a glide step', () => {
    const r = rng(20261227);
    for (let n = 0; n < 400; n++) {
      const from = 1.05 + r() * 7, notches = 1 + Math.floor(r() * 5), up = r() < 0.5;
      const to = from * Math.exp((up ? 0.1 : -0.1) * notches);
      let have = from, draws = 0;
      for (let t = 0; t <= 1.0001; t += 1 / 24) {
        const S = from * (to / from) ** Math.min(1, t);
        if (!glideShows(have, S)) (have = landingScale(S, to)), draws++;
        expect(have / S).toBeLessThanOrEqual(GLIDE_STEP * (1 + 1e-9));
        expect(S / have).toBeLessThanOrEqual(GLIDE_STEP * (1 + 1e-9));
      }
      if (notches === 1) {
        expect(draws).toBe(1);
        expect(have).toBeCloseTo(to, 9);
      }
      // (two steps of size a draw, one before the first; the end itself may be one more)
      expect(draws).toBeLessThanOrEqual(Math.ceil(notches * 0.1 / Math.log(GLIDE_STEP) / 2) + 1);
    }
  });
  it('a budget that holds less than the scale shows the smaller picture larger, a glide step under its share at most', () => {
    expect(glideShows(2, 4)).toBe(false);
    expect(glideShows(2, 4, 0.5)).toBe(true);
    expect(glideShows(2 / GLIDE_STEP, 4, 0.5)).toBe(true);
    expect(glideShows(1.99 / GLIDE_STEP, 4, 0.5)).toBe(false);
  });
  it('a budget that holds S / 1.09 keeps the limit of G14: never more than a glide step from S', () => {
    for (const q of [1, 0.99, 0.95, 1 / GLIDE_STEP]) {
      expect(glideShows(4 / GLIDE_STEP, 4, q)).toBe(true);
      expect(glideShows(3.99 / GLIDE_STEP, 4, q)).toBe(false);
    }
  });
  it('zooming in on a budget under S / 1.09, a picture drawn at its share lasts a glide step, not a frame', () => {
    const q = 0.8;
    let have = 2 * q, draws = 1;
    for (let S = 2; S <= 4; S *= 1.01) if (!glideShows(have, S, q)) (have = S * q), draws++;
    expect(draws).toBeLessThanOrEqual(Math.ceil(Math.log(2) / Math.log(GLIDE_STEP)) + 1);
  });
  it('zooming out it is placed for the last view that can still show it', () => {
    const from = { zoom: 4, panX: -1000, panY: -600 }, to = { zoom: 2, panX: -300, panY: -100 };
    expect(widestView(to, from, 2, 1)).toBe(to);
    const w = widestView(from, to, 4, 1);
    expect(w.zoom).toBeCloseTo(4 / GLIDE_STEP, 12);
    // the same point stays put: the pan runs with the zoom
    const fixed = (v: typeof w) => (v.panX - from.panX) / (v.zoom - from.zoom);
    expect(fixed(w)).toBeCloseTo(fixed(to), 9);
    expect(widestView(from, to, 1, 1).zoom).toBe(2);
  });
  it('below 100 % the whole card is drawn a quarter larger than shown, never above its own size', () => {
    expect(wholeScale(0.4)).toBeCloseTo(0.5, 12);
    expect(wholeScale(0.9)).toBe(1);
    expect(wholeScale(0.01)).toBe(0.05);
  });
});

describe('a frame grown under the hand keeps the grid of the frame at rest', () => {
  // (a card of 2000 x 1500 px at rest, drawn at 0.5946: 1189 x 892 samples)
  const g = { rect: [0, 0, 2000, 1500], fullW: 1189, fullH: 892, sx: 1189 / 2000, sy: 892 / 1500 };
  it('grows outward by whole align samples, at the same scale, where the frame passes it', () => {
    const r = grownGrid(g, [-149, 0, 2000, 1520], 64);
    expect([r.sx, r.sy]).toEqual([g.sx, g.sy]);
    expect([r.fullW - g.fullW, r.fullH - g.fullH]).toEqual([128, 64]);
    // (the card's corner is still on a sample's corner: a whole number of samples from the frame's)
    expect((0 - r.rect[0]) * r.sx).toBeCloseTo(128, 9);
    expect(r.rect[0]).toBeLessThanOrEqual(-149);
    expect(r.rect[3]).toBeGreaterThanOrEqual(1520);
    expect([r.rect[1], r.rect[2]]).toEqual([0, 2000]);
  });
  it('a frame within the one at rest is the one at rest', () => {
    expect(grownGrid(g, [10, 10, 1990, 1490], 64)).toEqual({ ...g, rect: [0, 0, 2000, 1500] });
  });
});
