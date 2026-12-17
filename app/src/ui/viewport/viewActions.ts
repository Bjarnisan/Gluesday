/**
 * View (zoom / pan) actions. Menus and the status bar may call these too.
 * OWNER: panels/viewport agent.
 */
import { useStore } from '../../state/store';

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

/** Fit the whole card into the viewport. */
export function zoomToFit(margin = 44): void {
  const { widthPx, heightPx } = useStore.getState().project.canvas;
  const { w, h } = size();
  const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.min((w - margin * 2) / widthPx, (h - margin * 2) / heightPx)));
  useStore.getState().setUi({ zoom: z, panX: (w - widthPx * z) / 2, panY: (h - heightPx * z) / 2 });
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
