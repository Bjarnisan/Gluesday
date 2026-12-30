/**
 * The VIEW FRAME of the editing viewport above S = zoom x dpr = 1 (lane W2 of docs/ZOOM_TEXTURES.md, design 3.2 and the
 * amendments Z5, Z10, Z11, Z12): the card is rendered for the VISIBLE region only, at the exact device scale S, into one
 * persistent frame, and shown 1:1 at whole device pixels. Everything here is PURE (no GL, no clock): the Renderer and
 * the Engine call it, __tests__/viewRegion.test.ts proves it (including randomised property runs).
 *
 * Coordinates:
 *   canvas px      the project's pixels (300 dpi); frameRect = the delivered frame in canvas px (captureLayout)
 *   device px      the viewport canvas bitmap, x right, y DOWN, pixel centres at .5
 *   frame px       target px of the WHOLE virtual frame at a scale s: (canvas - frameRect.xy) x s; the export of scale s
 *                  has exactly these pixels, so a region of them equals a crop of that export (gate G2)
 *   devOrigin      the device px where frame px (0, 0) lies at scale S: round(pan x dpr + S x frameRect.xy). The picture,
 *                  the picture ALONE uses this SNAPPED origin (at most 0.5 device px from the true pan; the card edge, desk and DOM
 *                  overlays keep the true pan), so the frame grid IS the device grid and the present is a texelFetch.
 *
 * Scales: S (exact, from the view), the region's own scale (S when exact; 2^(n/8) >= S while the zoom glides, design
 * 3.2; lower when the pixel budget is exceeded, VIEW_FRAME_MAX_PX), k = region scale / S (1 when exact).
 */

export type Rect4 = readonly [number, number, number, number];

/** Region origins and sizes are whole multiples of this (alignFor(COARSEST_LEVEL) of capture/plan.ts: mip / pyramid phase). */
export const VIEW_ALIGN = 64;
/**
 * Pixel budget of the view frame (amendment Z5, Q11: 4.5 Mpx). Mpx here is 2^20 px, the binary unit the MB of gate G10
 * uses too: 4.5 Mpx x 28 B/px = 126 MB either way (4718592 px = 2304 x 2048, a whole number of 256 px buckets).
 */
export const VIEW_FRAME_MAX_MPX = 4.5;
export const VIEW_FRAME_MAX_PX = VIEW_FRAME_MAX_MPX * 2 ** 20;
/**
 * The pan cache of a settled (exact) frame: up to this many target px of margin round the visible rect, as far as the budget
 * allows (design 3.2: 128 to 256). Every region render pays for the whole frame, margin included, so it is not larger.
 */
export const VIEW_PAN_MARGIN_MAX = 256;
/** Draft frames (zoom glide, drags): margin = the scene's reach clamped to this range (design 3.2: clamp(reachPx, 128, 256)). */
export const VIEW_DRAFT_MARGIN: readonly [number, number] = [128, 256];
/** Margin search step (target px). */
export const VIEW_MARGIN_STEP = 32;
/** Zoom glide: the region scale is quantised UP to 1/GLIDE_STEPS octave (design 3.2: the stale region is minified <= 1.09x). */
export const GLIDE_STEPS_PER_OCTAVE = 8;
/** One glide step: 2^(1/8) = 1.0905. */
export const GLIDE_STEP = 2 ** (1 / GLIDE_STEPS_PER_OCTAVE);
/** When the budget is exceeded the scale shrinks by this factor per step until the region fits (S_eff). */
export const VIEW_SCALE_SHRINK = 0.98;

export const alignDown = (v: number, a = VIEW_ALIGN): number => Math.floor(v / a) * a;
export const alignUp = (v: number, a = VIEW_ALIGN): number => Math.ceil(v / a) * a;

/**
 * S = zoom x dpr, EXACT (never quantised) except for float dust: a product within 1e-9 of a multiple of 1/4096 is that
 * multiple (zoom = 2 / 1.25 times 1.25 is 2.0000000000000004 in floats; the region must then be the export's S = 2).
 */
export function viewScale(zoom: number, dpr: number): number {
  const s = zoom * dpr;
  const q = Math.round(s * 4096) / 4096;
  return Math.abs(s - q) <= 1e-9 * Math.max(1, Math.abs(s)) ? q : s;
}

/** The view path draws the frame when S is above 1 (at S = 1 both paths are the same render: the whole frame is kept, gate G1). */
export function isViewScale(S: number): boolean {
  return S > 1;
}

/** Device px of frame px (0, 0) at scale S, snapped to whole device px (Q7, Z11). */
export function snapOrigin(frameRect: Rect4, panX: number, panY: number, S: number, dpr: number): [number, number] {
  return [Math.round(panX * dpr + S * frameRect[0]), Math.round(panY * dpr + S * frameRect[1])];
}

/** The pan (CSS px) that puts the frame exactly on `origin`: what the desk and the card composite use in view mode. */
export function snappedPan(frameRect: Rect4, origin: readonly [number, number], S: number, dpr: number): [number, number] {
  return [(origin[0] - S * frameRect[0]) / dpr, (origin[1] - S * frameRect[1]) / dpr];
}

/** The viewport (vpW x vpH device px) in frame px at the region scale (k = region scale / S); not clamped to the frame. */
export function visibleFrameRect(origin: readonly [number, number], vpW: number, vpH: number, k: number): [number, number, number, number] {
  return [-origin[0] * k, -origin[1] * k, (vpW - origin[0]) * k, (vpH - origin[1]) * k];
}

/** That rect clamped to the frame [0, fullW] x [0, fullH] (null when the frame is not on screen). */
export function visibleInFrame(vis: Rect4, fullW: number, fullH: number): [number, number, number, number] | null {
  const r: [number, number, number, number] = [Math.max(0, vis[0]), Math.max(0, vis[1]), Math.min(fullW, vis[2]), Math.min(fullH, vis[3])];
  return r[2] > r[0] && r[3] > r[1] ? r : null;
}

/**
 * The frame size (target px, multiples of `align`) that holds the viewport plus `margin` on every side at ANY pan phase
 * (+ align: an origin aligned down loses up to align - 1 px), never more than the whole frame rounded up to `align`.
 */
export function frameNeed(vpW: number, vpH: number, k: number, fullW: number, fullH: number, margin: number, align = VIEW_ALIGN): { w: number; h: number } {
  return {
    w: Math.max(align, Math.min(alignUp(vpW * k + 2 * margin, align) + align, alignUp(fullW, align))),
    h: Math.max(align, Math.min(alignUp(vpH * k + 2 * margin, align) + align, alignUp(fullH, align))),
  };
}

export interface ViewPlanArgs {
  /** Exact view scale and the scale wanted for this frame (S, a glide step, a slow drag's max(1, S / 2)). */
  S: number;
  want: number;
  /** Viewport in device px. */
  vpW: number;
  vpH: number;
  /** The frame (frameRect) size in canvas px. */
  frameW: number;
  frameH: number;
  /** The part of the frame there is anything to draw of, canvas px from its top-left corner (x0, y0, x1, y1). Missing: all of it. */
  within?: Rect4;
  /**
   * Largest margin (target px, per side, reach INCLUDED) to try; the largest that fits the budget wins. The smallest
   * margin tried is always the reach (`reachAt`): D3 of docs/ZOOM_TEXTURES.md Z18, the reach is never cut.
   */
  marginMax: number;
  /**
   * The reach (target px) the scene and the capture read round a visible pixel at a region scale (the apron: frost, glare,
   * depth of field, mip footprint). It is a FLOOR of the margin: when the budget cannot hold the viewport plus the reach,
   * the scale shrinks (S_eff) instead of the reach, so the edge band of the picture equals the export's. Default 0.
   */
  reachAt?: (scale: number) => number;
  budgetPx?: number;
  align?: number;
  /**
   * Fit inside this frame as well (drafts: a glide step or a drag never reallocates an existing view frame; it gives up
   * margin, then scale, instead).
   */
  maxDims?: { w: number; h: number };
  /** Factor of each S_eff step below want (default VIEW_SCALE_SHRINK; drafts step on the 1/8-octave glide grid, so the
   *  S_eff of consecutive glide frames is the same and the region is reused). */
  scaleStep?: number;
}

export interface ViewPlan {
  /** Scale of the region (= want unless the budget forced S_eff below it). */
  scale: number;
  /** Margin per side (target px) the frame holds round the viewport: the reach plus the pan slack. */
  margin: number;
  /** The reach part of the margin at the plan's scale (target px): never below the apron of that scale. */
  reach: number;
  /** Frame size the region needs (target px, multiples of align, area <= budget). */
  need: { w: number; h: number };
}

/**
 * Scale and margin of the next region within the pixel budget: the wanted scale with the largest margin from marginMax
 * down to the REACH (step VIEW_MARGIN_STEP) that fits; when even the reach does not fit, the scale shrinks (S_eff, design
 * 3.2: the present then magnifies bilinearly) until viewport + reach fit. The reach is never cut (D3: a pixel within the
 * reach of the viewport edge differs from the export when the region ends at the edge).
 */
export function viewPlan(a: ViewPlanArgs): ViewPlan {
  const budget = a.budgetPx ?? VIEW_FRAME_MAX_PX;
  const align = a.align ?? VIEW_ALIGN;
  const md = a.maxDims;
  const fits = (n: { w: number; h: number }) => n.w * n.h <= budget && (!md || (n.w <= md.w && n.h <= md.h));
  const [x0, y0, x1, y1] = a.within ?? [0, 0, a.frameW, a.frameH];
  const needAt = (scale: number, m: number) => {
    const x = alignedSpan(x0, x1, scale, align), y = alignedSpan(y0, y1, scale, align);
    return frameNeed(a.vpW, a.vpH, scale / a.S, x[1] - x[0], y[1] - y[0], m, align);
  };
  const reachOf = (scale: number) => Math.max(0, Math.ceil(a.reachAt ? a.reachAt(scale) : 0));
  const lo = reachOf(a.want);
  for (let m = Math.max(lo, a.marginMax); ; m = Math.max(lo, m - VIEW_MARGIN_STEP)) {
    const need = needAt(a.want, m);
    if (fits(need)) return { scale: a.want, margin: m, reach: lo, need };
    if (m <= lo) break;
  }
  let scale = a.want;
  for (let i = 0; i < 400; i++) {
    scale *= a.scaleStep ?? VIEW_SCALE_SHRINK;
    const r = reachOf(scale);
    const need = needAt(scale, r);
    if (fits(need)) return { scale, margin: r, reach: r, need };
  }
  // a budget below one aligned block: the smallest region there is (never reached with the real budget)
  const r = reachOf(scale);
  return { scale, margin: r, reach: r, need: needAt(scale, r) };
}

/** A frame of the whole card and its grid: canvas px, its size in target px, target px per canvas px. */
export interface Grid {
  rect: readonly number[];
  fullW: number;
  fullH: number;
  sx: number;
  sy: number;
}

/**
 * The frame `g` grown to hold `rect` on its own grid: outward by whole `align` target px on each side that `rect` passes, at the same
 * scale, so every sample of `g` keeps its place (and its mips theirs). A side that `rect` does not pass stays where it is.
 */
export function grownGrid(g: Grid, rect: readonly number[], align: number): Grid & { rect: [number, number, number, number] } {
  const more = (d: number, s: number) => Math.max(0, Math.ceil((d * s) / align - 1e-6));
  const [l, t, r, d] = [more(g.rect[0] - rect[0], g.sx), more(g.rect[1] - rect[1], g.sy), more(rect[2] - g.rect[2], g.sx), more(rect[3] - g.rect[3], g.sy)];
  const { sx, sy } = g;
  return {
    rect: [g.rect[0] - (l * align) / sx, g.rect[1] - (t * align) / sy, g.rect[2] + (r * align) / sx, g.rect[3] + (d * align) / sy],
    fullW: g.fullW + (l + r) * align, fullH: g.fullH + (t + d) * align, sx, sy,
  };
}

/** A span of the frame (canvas px from its edge) in target px at `scale`, on the align grid (regions start and end there). */
export function alignedSpan(a: number, b: number, scale: number, align = VIEW_ALIGN): [number, number] {
  return [Math.max(0, alignDown(a * scale, align)), alignUp(b * scale, align)];
}

/** A region of the frame at one scale (the Renderer's Region, plus where it sits on screen). */
export interface ViewRegion {
  /** Canvas px covered (the export's arithmetic: frameRect.xy + tile / scale). */
  cx0: number;
  cy0: number;
  cx1: number;
  cy1: number;
  /** Size in target px (= the view frame's size). */
  w: number;
  h: number;
  /** Target px per canvas px of this region. */
  scale: number;
  /** Frame px of the region's top-left corner (multiples of VIEW_ALIGN, >= 0). */
  tileX: number;
  tileY: number;
  /** Whole frame at this scale (FLOATS: frameW x scale; the capture's frame-fraction effects read them). */
  fullW: number;
  fullH: number;
  /** Snapped device origin of the frame at S, and S itself, at the time the region was placed. */
  devOrigin: [number, number];
  S: number;
}

export interface RegionArgs {
  frameRect: Rect4;
  panX: number;
  panY: number;
  zoom: number;
  dpr: number;
  /** Viewport in device px. */
  vpW: number;
  vpH: number;
  /** Scale of the region (ViewPlan.scale) and the margin it should keep (ViewPlan.margin). */
  scale: number;
  margin: number;
  /** The view frame's size (target px, multiples of align): the region fills it. */
  size: { w: number; h: number };
  align?: number;
  /** Canvas px rect inside the frame that there is anything to draw of. Missing: the whole frame. */
  within?: Rect4;
}

/**
 * The region of the frame to render: `size` target px, centred on the visible rect and placed on the align grid, then
 * kept inside the frame (origin >= 0, end <= the frame rounded up to align, unless the frame is narrower than the region:
 * then it starts at 0). It covers the visible part of the frame whenever size >= frameNeed(..., margin) (proved in the
 * tests at random views).
 */
export function regionFor(a: RegionArgs): ViewRegion {
  const align = a.align ?? VIEW_ALIGN;
  const S = viewScale(a.zoom, a.dpr);
  const origin = snapOrigin(a.frameRect, a.panX, a.panY, S, a.dpr);
  const k = a.scale / S;
  const frameW = a.frameRect[2] - a.frameRect[0];
  const frameH = a.frameRect[3] - a.frameRect[1];
  const fullW = frameW * a.scale;
  const fullH = frameH * a.scale;
  const vis = visibleFrameRect(origin, a.vpW, a.vpH, k);
  const fr = a.frameRect, w = a.within ?? fr;
  const place = (c: number, size: number, [lo, hi]: [number, number]) => {
    const t = Math.round((c - size / 2) / align) * align;
    return Math.max(lo, Math.min(t, Math.max(lo, hi - size)));
  };
  const tileX = place((vis[0] + vis[2]) / 2, a.size.w, alignedSpan(w[0] - fr[0], w[2] - fr[0], a.scale, align));
  const tileY = place((vis[1] + vis[3]) / 2, a.size.h, alignedSpan(w[1] - fr[1], w[3] - fr[1], a.scale, align));
  return {
    // the export's own formulas (Renderer.renderToPixels): bit-equal canvas rects for the same tile and scale
    cx0: fr[0] + tileX / a.scale,
    cy0: fr[1] + tileY / a.scale,
    cx1: fr[0] + (tileX + a.size.w) / a.scale,
    cy1: fr[1] + (tileY + a.size.h) / a.scale,
    w: a.size.w,
    h: a.size.h,
    scale: a.scale,
    tileX,
    tileY,
    fullW,
    fullH,
    devOrigin: origin,
    S,
  };
}

export interface CoverArgs {
  frameRect: Rect4;
  panX: number;
  panY: number;
  zoom: number;
  dpr: number;
  vpW: number;
  vpH: number;
  /** Target px the capture and the scene read round a visible pixel (the reach that must lie inside the region). */
  reach: number;
  /** As in RegionArgs: beyond it there is nothing a region has to hold. */
  within?: Rect4;
}

/**
 * True when `r` still serves the view: the visible part of the frame, grown by `reach` (and clamped to the frame), lies
 * inside the region. A pan that keeps this true is present-only (design 3.2: "pan inside the margin").
 */
export function regionCovers(r: Pick<ViewRegion, 'tileX' | 'tileY' | 'w' | 'h' | 'scale' | 'fullW' | 'fullH'>, a: CoverArgs): boolean {
  const S = viewScale(a.zoom, a.dpr);
  const origin = snapOrigin(a.frameRect, a.panX, a.panY, S, a.dpr);
  const fr = a.frameRect, w = a.within ?? fr;
  const inside = (v: Rect4): [number, number, number, number] | null => {
    const q: Rect4 = [Math.max(v[0], (w[0] - fr[0]) * r.scale), Math.max(v[1], (w[1] - fr[1]) * r.scale), Math.min(v[2], (w[2] - fr[0]) * r.scale), Math.min(v[3], (w[3] - fr[1]) * r.scale)];
    return visibleInFrame(q, r.fullW, r.fullH);
  };
  const vis = inside(visibleFrameRect(origin, a.vpW, a.vpH, r.scale / S));
  if (!vis) return true;
  const need = inside([vis[0] - a.reach, vis[1] - a.reach, vis[2] + a.reach, vis[3] + a.reach])!;
  const eps = 1e-6;
  return need[0] >= r.tileX - eps && need[1] >= r.tileY - eps && need[2] <= r.tileX + r.w + eps && need[3] <= r.tileY + r.h + eps;
}

/** Zoom glide (design 3.2): S quantised UP to 1/8 octave, so a stale region is only ever minified, by at most 2^(1/8) = 1.09x. */
export function glideScale(S: number): number {
  const n = GLIDE_STEPS_PER_OCTAVE;
  return Math.pow(2, Math.ceil(Math.log2(S) * n - 1e-9) / n);
}

/** Where a glide of the zoom will end (ui/viewport/viewActions.ts glideLanding): known from the notch of the wheel on. */
export interface Landing {
  zoom: number;
  panX: number;
  panY: number;
}

/**
 * While the zoom glides a picture may be shown up to one glide step too large or too small (gate G14). `q`: the share of S the budget
 * holds. Only where the budget cannot hold S / 1.09 (q below 1 / GLIDE_STEP) may a picture be smaller, and then down to one glide step
 * under that share: drawn at exactly q x S it went at the next frame, and the card was drawn as often as the chip could while zooming in.
 */
export function glideShows(have: number, S: number, q = 1): boolean {
  return have >= (S * (q * GLIDE_STEP >= 1 ? 1 : q)) / GLIDE_STEP * (1 - 1e-12) && have <= S * GLIDE_STEP * (1 + 1e-12);
}

/**
 * The scale to draw at when the picture there is no longer serves: that of the landing, or as near to it as can be shown now. Drawn for
 * the landing it is the finished picture: one notch of the wheel (10.5 %, a little more than a glide step) is drawn once.
 */
export function landingScale(S: number, landing: number): number {
  return Math.min(S * GLIDE_STEP, Math.max(S / GLIDE_STEP, landing));
}

/**
 * The view of the glide `from` -> `to` that sees the most of the card before a picture of scale `have` has to go: zooming in that is the
 * view now, zooming out the last one that can still show it (a zoom about a point: the pan runs with the zoom).
 */
export function widestView(from: Landing, to: Landing, have: number, dpr: number): Landing {
  if (to.zoom >= from.zoom) return from;
  const zoom = Math.max(to.zoom, have / GLIDE_STEP / dpr);
  if (zoom >= from.zoom) return from;
  const t = (zoom - from.zoom) / (to.zoom - from.zoom);
  return { zoom, panX: from.panX + (to.panX - from.panX) * t, panY: from.panY + (to.panY - from.panY) * t };
}

/** The scale the whole card is drawn at below S = 1 (Renderer.render rounds it up to a quarter octave). */
export function wholeScale(S: number): number {
  return Math.max(0.05, Math.min(1, S * 1.25));
}

/**
 * What the Engine asks for:
 *   exact          settled view: S itself (the picture is 1:1 NEAREST)
 *   glide          the zoom changed since the last frame: glideScale(S)
 *   interact       a drag (Z10: piece, handle, slider drags set it; pan and wheel do not) on a GPU that keeps up: S
 *   interact-slow  a drag while the GPU falls behind: max(1, S / 2) (design 3.2, the adaptive policy)
 */
export type ViewMode = 'exact' | 'glide' | 'interact' | 'interact-slow' | 'pan';
export function targetViewScale(S: number, mode: ViewMode): number {
  if (mode === 'glide') return glideScale(S);
  if (mode === 'interact-slow') return Math.max(1, 0.5 * S);
  return S; // 'pan' asks for S too: the Renderer lowers it only when the exact plan cannot hold a pan (panDraftWanted)
}

/**
 * W2b D1: the pan draft. A pan moves the view by tens of device px per frame; a frame that holds the viewport plus its reach and
 * little else (a canvas that fills the 4.5 Mpx budget: no pan slack, or S_eff below S) re-renders the whole region on every
 * frame (the scene is 5 to 7 ms at 4.5 Mpx, 14 to 30 ms through the store on a GPU that idles between frames). While the view
 * is panning and the exact plan has less than VIEW_PAN_MIN_SLACK target px of slack (margin above the reach), the region is
 * planned at PAN_DRAFT_SCALE x S instead (as a slow drag is): the same frame then covers twice as much of the card, so the slack in
 * device px grows to about a thousand and the pan is present-only (the picture is magnified 2x bilinearly while it moves, never below the
 * quality of a dpr 1 screen at that zoom); once the view rests
 * for SETTLE_MS the Engine re-renders at S exactly (the draft flag, as after a zoom glide). Canvases with slack never draft.
 */
export const VIEW_PAN_MIN_SLACK = 192; // W2c D1: 48 left the owner's real window (2164 x 1329 canvas, about 130 px of slack at zoom 8) re-rendering on every pan
export const PAN_DRAFT_SCALE = 0.5;
export function panDraftWanted(plan: Pick<ViewPlan, 'scale' | 'margin' | 'reach'>, S: number): boolean {
  return plan.scale < S * (1 - 1e-9) || plan.margin - plan.reach < VIEW_PAN_MIN_SLACK;
}
/** The scale a pan draft asks for: PAN_DRAFT_SCALE x S, never below the whole-frame scale 1. */
export function panDraftScale(S: number): number {
  return Math.max(1, S * PAN_DRAFT_SCALE);
}
/** W2c D3: the factors of PAN_DRAFT_SCALE x S a pan draft may fall back to when 0.5 S itself leaves no pan slack (the reach grows with the scale). */
export const PAN_DRAFT_FALLBACKS: readonly number[] = [1, 0.7, 0.5];
/**
 * The scale of a pan draft: PAN_DRAFT_SCALE x S, or (W2c D3) the next smaller of PAN_DRAFT_FALLBACKS when the plan at that scale
 * (planAt) keeps under VIEW_PAN_MIN_SLACK target px of slack or lands below it (the tape tent and the edge-shadow ring make the reach
 * 190 px at S 4 and 370 px at S 8: at S 16 on a 2408 x 1778 canvas the half-scale draft still re-rendered every ten frames). Never below 1.
 */
export function panDraftScaleFor(S: number, planAt: (scale: number) => Pick<ViewPlan, 'scale' | 'margin' | 'reach'>): number {
  let sc = panDraftScale(S);
  for (const f of PAN_DRAFT_FALLBACKS) {
    sc = Math.max(1, S * PAN_DRAFT_SCALE * f);
    const p = planAt(sc);
    if ((p.scale >= sc * (1 - 1e-9) && p.margin - p.reach >= VIEW_PAN_MIN_SLACK) || sc <= 1) break;
  }
  return sc;
}

/**
 * May the region rendered at `have` be shown again for this frame (planned scale `planned`, exact S)? Settled frames want
 * exactly the planned scale; drafts take anything between S and the planned scale (a glide region at most 1/8 octave above
 * S is only minified, never magnified).
 */
export function acceptsScale(have: number, S: number, planned: number, draft: boolean): boolean {
  if (!draft) return have === planned;
  // a budget-limited draft (planned below S, already magnified) also takes an older region down to one glide step below S
  // (never magnified more than 1.09x, gate G14, unless the budget itself forces the plan lower)
  const lo = planned < S ? Math.min(planned, S / GLIDE_STEP) : S;
  const hi = Math.max(S, planned);
  return have >= lo * (1 - 1e-12) && have <= hi * (1 + 1e-12);
}

/** Target px of the scene and capture reach (mm on the card) at a scale. */
export function reachPx(reachMm: number, pxPerMm: number, scale: number): number {
  return Math.ceil(Math.max(0, reachMm) * pxPerMm * scale);
}

/** Draft margin (design 3.2): the reach, clamped to VIEW_DRAFT_MARGIN. */
export function draftMargin(reach: number): number {
  return Math.min(VIEW_DRAFT_MARGIN[1], Math.max(VIEW_DRAFT_MARGIN[0], reach));
}

/**
 * Is the GPU falling behind? The Engine places a fence after every frame and looks at it when the next frame starts: still
 * pending means the GPU took longer than the frame interval. The share of pending fences is smoothed (EMA); a drag renders
 * at max(1, S / 2) only while it is above GPU_SLOW_SHARE. (Design 3.2 asks for "the last frame took more than 12 ms"; a
 * GPU timer query would do it but cannot nest with the gate harness's own TIME_ELAPSED queries, and the frame interval is
 * at least one vsync, 16.7 ms, so the fence is the honest non-blocking test of "the GPU did not keep up".)
 */
export const GPU_BUSY_EMA = 0.35;
export const GPU_SLOW_SHARE = 0.5;
export function nextGpuBusy(ema: number, pending: boolean): number {
  return ema + GPU_BUSY_EMA * ((pending ? 1 : 0) - ema);
}
export function gpuSlow(ema: number): boolean {
  return ema > GPU_SLOW_SHARE;
}
