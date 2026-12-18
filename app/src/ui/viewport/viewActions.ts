/**
 * View (zoom / pan) actions. Menus and the status bar may call these too.
 * OWNER: panels/viewport agent.
 */
import { useStore } from '../../state/store';
import { layoutOf } from '../../render/capture/caps';

let viewportEl: HTMLElement | null = null;

/** Called by the Viewport to register its element (for sizes). */
export function registerViewportElement(el: HTMLElement | null): void {
  viewportEl = el;
}

export const MIN_ZOOM = 0.03;
export const MAX_ZOOM = 8;

function size(): { w: number; h: number } {
  return { w: viewportEl?.clientWidth || 800, h: viewportEl?.clientHeight || 600 };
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
  return lay.presentAs === 'print' ? lay.frameRect.join(',') : `card ${p.canvas.widthPx}x${p.canvas.heightPx}`;
}

/** Fit the whole card (or print) into the viewport. */
export function zoomToFit(margin = 44): void {
  const [x0, y0, x1, y1] = fitRect();
  const fw = x1 - x0;
  const fh = y1 - y0;
  const { w, h } = size();
  const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.min((w - margin * 2) / fw, (h - margin * 2) / fh)));
  useStore.getState().setUi({ zoom: z, panX: (w - fw * z) / 2 - x0 * z, panY: (h - fh * z) / 2 - y0 * z });
}

/** Zoom keeping the screen point (sx, sy) (viewport px) fixed; default = viewport centre. */
export function zoomAt(newZoom: number, sx?: number, sy?: number): void {
  const { zoom, panX, panY } = useStore.getState().ui;
  const { w, h } = size();
  const mx = sx ?? w / 2;
  const my = sy ?? h / 2;
  const nz = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, newZoom));
  useStore.getState().setUi({ zoom: nz, panX: mx - ((mx - panX) * nz) / zoom, panY: my - ((my - panY) * nz) / zoom });
}

export function zoomBy(factor: number, sx?: number, sy?: number): void {
  zoomAt(useStore.getState().ui.zoom * factor, sx, sy);
}

/** 100% = one card pixel per screen pixel... which is huge at 300 dpi; "actual size" shows real mm on a ~96 dpi screen. */
export function zoomActualSize(): void {
  const dpi = useStore.getState().project.canvas.dpi;
  zoomAt(96 / dpi);
}

export function zoom100(): void {
  zoomAt(1);
}
