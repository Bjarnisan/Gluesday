/**
 * A card that starts from the owner's own photo (ledger UI-110): the card takes the shape of the photo, or of the part of it the
 * owner keeps when cropping, and the photo is printed on it so exactly that part fills the card.
 *
 * Everything here is pure maths, shared by the New card dialog's crop preview and by `startNewCard`:
 *  - a crop is a rectangle in the photo, in 0..1 of its width and height;
 *  - the card is as big as `longSideMm` on its long side and has the crop's shape;
 *  - `framingForCrop` is the zoom and offsets (model/cardFraming.ts) that make `pictureRect` show exactly the crop, so the view,
 *    the export and the Style tab's picture framing all agree and the owner can fine-tune the picture there afterwards.
 * The picture framing zooms in to 4 at most (PICTURE_ZOOM_MAX), so a crop can be no smaller than a quarter of the photo
 * along its longer relative side: `clampCrop` keeps it there.
 */
import { PICTURE_ZOOM_MAX, PICTURE_ZOOM_MIN, pictureRect, type Framing } from './cardFraming';

export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const WHOLE_PHOTO: Readonly<Crop> = { x: 0, y: 0, w: 1, h: 1 };

/** A crop side never goes below this share of the photo (the picture zoom stops at PICTURE_ZOOM_MAX). */
export const MIN_CROP = 1 / PICTURE_ZOOM_MAX;

/** Card long sides offered in the dialog, in mm (the long sides of the preset cards). */
export const PHOTO_CARD_LONG_SIDES_MM: readonly number[] = [105, 148, 177.8, 210, 297];
export const DEFAULT_PHOTO_LONG_SIDE_MM = 177.8;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const finite = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** A crop made valid: inside the photo, each side at least MIN_CROP of the photo, and never NaN. */
export function clampCrop(c: Partial<Crop> | null | undefined): Crop {
  const w = clamp(finite(c?.w, 1), MIN_CROP, 1);
  const h = clamp(finite(c?.h, 1), MIN_CROP, 1);
  return { x: clamp(finite(c?.x, 0), 0, 1 - w), y: clamp(finite(c?.y, 0), 0, 1 - h), w, h };
}

export function isWholePhoto(c: Crop): boolean {
  return c.x === 0 && c.y === 0 && c.w === 1 && c.h === 1;
}

/** The crop's width over its height, in photo pixels. */
export function cropAspect(imgW: number, imgH: number, c: Crop): number {
  const iw = Math.max(1, finite(imgW, 1));
  const ih = Math.max(1, finite(imgH, 1));
  return (c.w * iw) / Math.max(1e-9, c.h * ih);
}

/** The card's size in mm for a crop: the long side is `longSideMm`, the shape is the crop's. Rounded to 0.1 mm. */
export function cardMmForCrop(imgW: number, imgH: number, c: Crop, longSideMm: number): { w: number; h: number } {
  const a = cropAspect(imgW, imgH, c);
  const long = Math.max(10, finite(longSideMm, DEFAULT_PHOTO_LONG_SIDE_MM));
  const round = (v: number) => Math.round(v * 10) / 10;
  return a >= 1 ? { w: round(long), h: round(long / a) } : { w: round(long * a), h: round(long) };
}

/**
 * The picture framing that fills a card of W x H (any unit, with the crop's shape) with exactly the crop.
 * Zoom is `cover` scale of the crop over the cover scale of the whole photo, the offsets slide the crop's top left to the card's.
 * Rounding of the card size to whole pixels can leave a hairline of mismatch; zoom and offsets are clamped so the card stays covered.
 */
export function framingForCrop(imgW: number, imgH: number, crop: Crop, W: number, H: number): Framing {
  const c = clampCrop(crop);
  const cover = Math.max(W / imgW, H / imgH);
  // the picture must be scaled so the crop, not the photo, just covers the card
  const s = Math.max(W / (c.w * imgW), H / (c.h * imgH));
  const zoom = clamp(s / cover, PICTURE_ZOOM_MIN, PICTURE_ZOOM_MAX);
  const w = imgW * cover * zoom;
  const h = imgH * cover * zoom;
  // the crop's left (top) edge must sit at x = 0 (y = 0): x = -c.x * w; solve pictureRect's x for the offset
  // (a gap under 0.1 percent of the card is only the card size rounded to whole pixels: no room to slide, so centred)
  const ox = w - W > 1e-3 * W ? clamp(((-c.x * w - (W - w) / 2) * 2) / (w - W), -1, 1) : 0;
  const oy = h - H > 1e-3 * H ? clamp(((-c.y * h - (H - h) / 2) * 2) / (h - H), -1, 1) : 0;
  return { zoom, ox, oy };
}

/** Which part of the crop rectangle a drag holds: its body (move) or one of its eight handles (compass points). */
export type CropGrip = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

/**
 * The crop after dragging `grip` by (dx, dy), in fractions of the photo, from the crop the drag started with.
 * A move slides the rectangle (it stops at the photo's edges); a handle moves its own edge(s) only, the opposite edge stays put,
 * and no side goes below MIN_CROP or outside the photo.
 */
export function dragCrop(from: Crop, grip: CropGrip, dx: number, dy: number): Crop {
  const c = clampCrop(from);
  if (grip === 'move') return clampCrop({ ...c, x: c.x + dx, y: c.y + dy });
  let { x, y, w, h } = c;
  const right = c.x + c.w;
  const bottom = c.y + c.h;
  if (grip.includes('w')) {
    x = clamp(c.x + dx, 0, right - MIN_CROP);
    w = right - x;
  }
  if (grip.includes('e')) w = clamp(c.w + dx, MIN_CROP, 1 - c.x);
  if (grip.includes('n')) {
    y = clamp(c.y + dy, 0, bottom - MIN_CROP);
    h = bottom - y;
  }
  if (grip.includes('s')) h = clamp(c.h + dy, MIN_CROP, 1 - c.y);
  return clampCrop({ x, y, w, h });
}

/** The part of the photo a framing shows on a card of W x H, as a crop (the inverse of `framingForCrop`). */
export function cropShownBy(imgW: number, imgH: number, W: number, H: number, f: Framing): Crop {
  const r = pictureRect(imgW, imgH, W, H, f);
  return { x: -r.x / r.w, y: -r.y / r.h, w: W / r.w, h: H / r.h };
}
