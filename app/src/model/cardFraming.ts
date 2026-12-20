/**
 * Where the card's own picture sits on the card (owner answer card-picture-move): a zoom and two offsets, and ONE function that
 * turns them into the rectangle the picture covers. The renderer (view and export alike), the Style tab's preview and the tests
 * all call `pictureRect`, so what you frame is what is printed.
 *
 *  - zoom 1 = the picture just covers the card (the old behaviour: centred, cut to the card shape); up to 4 = zoomed in.
 *  - offset [ox, oy] in -1 to 1 is how far the picture is slid inside the room it has to spare: 0 is centred, -1 slides it until
 *    its right (bottom) edge meets the card's, +1 until its left (top) edge does. The picture therefore ALWAYS covers the whole
 *    card, whatever the numbers: no gap can show.
 *  - both are optional in a project file. Absent means zoom 1 and centred, exactly what every older card has been drawing, so
 *    nothing changes for them. `framingOf` cleans anything odd read from a file (the version seam: a later format may change
 *    the meaning, `normalizeFraming` is where it is read).
 */
import type { Background } from './types';

export const PICTURE_ZOOM_MIN = 1;
export const PICTURE_ZOOM_MAX = 4;

export interface Framing {
  zoom: number;
  /** -1 to 1 along x and y (see above). */
  ox: number;
  oy: number;
}

export const DEFAULT_FRAMING: Readonly<Framing> = { zoom: 1, ox: 0, oy: 0 };

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const finite = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** The framing of a card background, cleaned: always a zoom of 1 to 4 and offsets of -1 to 1. */
export function framingOf(bg: Partial<Pick<Background, 'imageZoom' | 'imageOffset'>> | null | undefined): Framing {
  const zoom = clamp(finite(bg?.imageZoom, 1), PICTURE_ZOOM_MIN, PICTURE_ZOOM_MAX);
  const off = Array.isArray(bg?.imageOffset) ? bg!.imageOffset : [0, 0];
  return { zoom, ox: clamp(finite(off[0], 0), -1, 1), oy: clamp(finite(off[1], 0), -1, 1) };
}

/** True when the framing is the plain "covers the card, centred" one (no field needs to be stored). */
export function isDefaultFraming(f: Framing): boolean {
  return f.zoom === 1 && f.ox === 0 && f.oy === 0;
}

/** Writes a framing into a background (drafts included): the default is stored as no fields at all. */
export function writeFraming(bg: Pick<Background, 'imageZoom' | 'imageOffset'>, f: Framing): void {
  const c = framingOf({ imageZoom: f.zoom, imageOffset: [f.ox, f.oy] });
  if (isDefaultFraming(c)) {
    delete bg.imageZoom;
    delete bg.imageOffset;
    return;
  }
  bg.imageZoom = c.zoom;
  bg.imageOffset = [c.ox, c.oy];
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The size of the picture on a card of W x H when it just covers it, times the zoom. */
export function pictureSize(imgW: number, imgH: number, W: number, H: number, zoom: number): { w: number; h: number } {
  const s = Math.max(W / imgW, H / imgH) * zoom;
  return { w: imgW * s, h: imgH * s };
}

/** The rectangle the picture covers, in card units (the card is 0..W by 0..H). Always contains the whole card. */
export function pictureRect(imgW: number, imgH: number, W: number, H: number, f: Framing): Rect {
  const { w, h } = pictureSize(imgW, imgH, W, H, f.zoom);
  return { x: (W - w) / 2 + (f.ox * (w - W)) / 2, y: (H - h) / 2 + (f.oy * (h - H)) / 2, w, h };
}

/** The offset (-1 to 1) that puts the picture's left (top) edge at `pos`, for a picture `size` long on a card `card` long. */
function offsetFor(pos: number, size: number, card: number): number {
  const slack = size - card;
  if (slack <= 1e-9) return 0;
  return clamp(((pos - (card - size) / 2) * 2) / slack, -1, 1);
}

/** Slides the picture by (dx, dy) card units from `from`; clamped so the card stays covered. */
export function moveFraming(from: Framing, dx: number, dy: number, imgW: number, imgH: number, W: number, H: number): Framing {
  const r = pictureRect(imgW, imgH, W, H, from);
  return { zoom: from.zoom, ox: offsetFor(r.x + dx, r.w, W), oy: offsetFor(r.y + dy, r.h, H) };
}

/**
 * Changes the zoom keeping the point of the picture under `anchor` (card units) where it is, as a wheel over the preview does;
 * clamped to 1 to 4 and so the card stays covered.
 */
export function zoomFraming(from: Framing, zoom: number, anchor: readonly [number, number], imgW: number, imgH: number, W: number, H: number): Framing {
  const z = clamp(zoom, PICTURE_ZOOM_MIN, PICTURE_ZOOM_MAX);
  const r = pictureRect(imgW, imgH, W, H, from);
  const u = (anchor[0] - r.x) / r.w; // where in the picture (0..1) the anchor is
  const v = (anchor[1] - r.y) / r.h;
  const { w, h } = pictureSize(imgW, imgH, W, H, z);
  return { zoom: z, ox: offsetFor(anchor[0] - u * w, w, W), oy: offsetFor(anchor[1] - v * h, h, H) };
}

/** Reads the framing fields of a project file's background (the version seam) into a clean pair, or none for the default. */
export function normalizeFraming(raw: unknown): { imageZoom?: number; imageOffset?: [number, number] } {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as { imageZoom?: unknown; imageOffset?: unknown };
  const f = framingOf({ imageZoom: o.imageZoom as number | undefined, imageOffset: o.imageOffset as [number, number] | undefined });
  if (isDefaultFraming(f)) return {};
  return { imageZoom: f.zoom, imageOffset: [f.ox, f.oy] };
}
