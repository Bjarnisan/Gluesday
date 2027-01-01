/**
 * View (zoom / pan) actions. Menus and the status bar may call these too.
 * OWNER: panels/viewport agent.
 */
import { useStore } from '../../state/store';
import { afterPaint } from '../../util/afterPaint';
import { layoutOf } from '../../render/capture/caps';
import { stepZoom } from './wheelZoom';
import { clampPanToSurface } from './panClamp';
import { currentWorkSurface } from './workSurfaceView';

let viewportEl: HTMLElement | null = null;
/**
 * The size of the view as the browser told it last. Asked of the element itself in the middle of a change, everything that the change put on
 * the page is laid out there and then: with a new card of 150 pieces half of the longest stop.
 */
let kept: { w: number; h: number } | null = null, watch: ResizeObserver | null = null;
/** A fit that went by `kept`, until the next picture: should the view turn out to have another size in that one, it is done again. */
let fitAgain: (() => void) | null = null;

/** Called by the Viewport to register its element (for sizes). */
export function registerViewportElement(el: HTMLElement | null): void {
  viewportEl = el;
  watch?.disconnect();
  watch = kept = fitAgain = null;
  if (!el || typeof ResizeObserver === 'undefined') return;
  watch = new ResizeObserver(() => {
    // (between layout and painting: nothing is laid out for this)
    kept = { w: el.clientWidth, h: el.clientHeight };
    const again = fitAgain;
    fitAgain = null;
    again?.();
  });
  watch.observe(el);
}

export const MIN_ZOOM = 0.03;
export const MAX_ZOOM = 8;

function size(): { w: number; h: number } {
  if (kept?.w && kept.h) return kept;
  return { w: viewportEl?.clientWidth || 800, h: viewportEl?.clientHeight || 600 };
}

/**
 * The pan with the VIEW RECTANGLE kept intersecting the cutting mat (by at least MIN_MAT_OVERLAP_PX on each axis, so no
 * drag, diagonal ones included, ends on bare table with no mat in view; docs/ZOOM_TEXTURES.md Q4 as amended after the W1
 * check). Applied by every pan and zoom that the user drives (wheel zoom, drag pan, sideways wheel, zoom buttons);
 * zoomToFit and a project's first centring have the card, which lies on the mat, in view and are therefore inside the
 * rule by construction and are not clamped.
 */
export function clampPan(panX: number, panY: number, zoom: number): { panX: number; panY: number } {
  const { w, h } = size();
  const dpi = useStore.getState().project.canvas.dpi;
  return clampPanToSurface(currentWorkSurface(), { panX, panY, zoom, vw: w, vh: h, pxPerMm: dpi / 25.4 });
}

/**
 * What Fit shows (canvas px): the card, or the whole print when the capture presents one (UI-L6: an instant photo's
 * white borders are part of the picture the user picked). The table around a card is surroundings: not fitted.
 */
export function fitRect(): [number, number, number, number] {
  const p = useStore.getState().project;
  const lay = layoutOf(p);
  return lay.presentAs === 'print' ? [...lay.frameRect] as [number, number, number, number] : [0, 0, p.canvas.widthPx, p.canvas.heightPx];
}

/** A key that changes when fitRect does (the Viewport refits on it). */
export function fitKey(p: Parameters<typeof layoutOf>[0]): string {
  const lay = layoutOf(p);
  const pages = (p as { opening?: unknown }).opening ? ' pages' : ''; // (the page strip takes room from the bottom)
  return (lay.presentAs === 'print' ? lay.frameRect.join(',') : `card ${p.canvas.widthPx}x${p.canvas.heightPx}`) + pages;
}

/** Fit the whole card (or print) into the viewport. */
export function zoomToFit(margin = 44): void {
  // a card with pages has its page strip at the bottom: the card is fitted above it
  const strip = typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('.page-strip');
  const taken = strip?.offsetParent ? strip.offsetParent.clientHeight - strip.offsetTop : 0;
  zoomToRect(fitRect(), margin, Math.max(margin, taken + 10));
  if (!kept) return;
  const again = (fitAgain = (): void => zoomToFit(margin));
  afterPaint(() => { if (fitAgain === again) fitAgain = null; });
}

/** Fit a rectangle (canvas px) into the viewport. */
export function zoomToRect([x0, y0, x1, y1]: readonly [number, number, number, number], margin = 44, bottom = margin): void {
  cancelSmoothZoom();
  const fw = x1 - x0;
  const fh = y1 - y0;
  const { w, h } = size();
  const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.min((w - margin * 2) / fw, (h - margin - bottom) / fh)));
  useStore.getState().setUi({ zoom: z, panX: (w - fw * z) / 2 - x0 * z, panY: (h + margin - bottom - fh * z) / 2 - y0 * z });
}

/** Zoom keeping the screen point (sx, sy) (viewport px) fixed; default = viewport centre. Ends any glide in progress. */
export function zoomAt(newZoom: number, sx?: number, sy?: number): void {
  cancelSmoothZoom();
  applyZoom(newZoom, sx, sy);
}

function applyZoom(newZoom: number, sx?: number, sy?: number): void {
  useStore.getState().setUi(zoomedTo(newZoom, sx, sy));
}

function zoomedTo(newZoom: number, sx?: number, sy?: number): { zoom: number; panX: number; panY: number } {
  const { zoom, panX, panY } = useStore.getState().ui;
  const { w, h } = size();
  const mx = sx ?? w / 2;
  const my = sy ?? h / 2;
  const nz = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, newZoom));
  return { zoom: nz, ...clampPan(mx - ((mx - panX) * nz) / zoom, my - ((my - panY) * nz) / zoom, nz) };
}

export function zoomBy(factor: number, sx?: number, sy?: number): void {
  zoomAt(useStore.getState().ui.zoom * factor, sx, sy);
}

// ---- the mouse wheel: the zoom glides to a target instead of jumping a notch at a time ------------------------
// Every wheel event moves the target (events add up, so a fast spin goes further); a frame loop moves the zoom
// towards it, always keeping the point under the pointer still.
let glide: { target: number; sx: number; sy: number; last: number; raf: number } | null = null;

/** Where the glide in progress will end: the engine draws for that view (Engine.landing), not for every step on the way. */
export function glideLanding(): { zoom: number; panX: number; panY: number } | null {
  return glide ? zoomedTo(glide.target, glide.sx, glide.sy) : null;
}

export function cancelSmoothZoom(): void {
  if (glide && glide.raf) cancelAnimationFrame(glide.raf);
  glide = null;
}

/** Zoom by actor about the screen point (sx, sy), gliding there. */
export function zoomSmoothBy(factor: number, sx: number, sy: number): void {
  const base = glide ? glide.target : useStore.getState().ui.zoom;
  const target = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, base * factor));
  if (!glide) glide = { target, sx, sy, last: performance.now(), raf: 0 };
  else Object.assign(glide, { target, sx, sy });
  if (!glide.raf) glide.raf = requestAnimationFrame(glideTick);
}

function glideTick(now: number): void {
  const g = glide;
  if (!g) return;
  g.raf = 0;
  const dt = Math.min(64, now - g.last);
  g.last = now;
  const nz = stepZoom(useStore.getState().ui.zoom, g.target, dt);
  applyZoom(nz, g.sx, g.sy);
  if (nz === g.target) glide = null;
  else g.raf = requestAnimationFrame(glideTick);
}

/** 100% = one card pixel per screen pixel... which is huge at 300 dpi; "actual size" shows real mm on a ~96 dpi screen. */
export function zoomActualSize(): void {
  const dpi = useStore.getState().project.canvas.dpi;
  zoomAt(96 / dpi);
}

export function zoom100(): void {
  zoomAt(1);
}
