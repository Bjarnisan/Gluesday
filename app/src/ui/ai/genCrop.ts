/**
 * Trims an AI-generated picture to its subject before it goes on the cutting mat.
 *
 * The generator leaves generous white space around the subject (it is asked to, so nothing gets cut
 * off): a typical subject covers only 13-30 % of the 1024² picture. Cropping to the subject's box
 * plus a margin makes the subject fill the mat (bigger to check and touch up), the Assets thumbnail
 * shows the subject, and the stored picture is smaller. The margin keeps enough paper around the
 * subject for wide cut margins and soft edges. OWNER: AI frontend agent.
 */
import type { GeneratedImage } from '../../ai/client';

export type Box = [number, number, number, number]; // x0, y0, x1 (exclusive), y1 (exclusive)

/** Margin kept around the subject: max(48 px, 12 % of the subject's longer side). */
export const CROP_MARGIN_MIN_PX = 48;
export const CROP_MARGIN_FRACTION = 0.12;
/** Not worth a new picture when the crop would keep more than this fraction of the area. */
export const CROP_MIN_GAIN = 0.8;

/** The crop for a subject box in a W×H picture, or null when cropping is not worthwhile. */
export function subjectCrop(box: Box | null | undefined, W: number, H: number): { x: number; y: number; w: number; h: number } | null {
  if (!box || W <= 0 || H <= 0) return null;
  const [bx0, by0, bx1, by1] = box;
  const bw = bx1 - bx0, bh = by1 - by0;
  if (!(bw > 0 && bh > 0)) return null;
  const m = Math.max(CROP_MARGIN_MIN_PX, Math.round(CROP_MARGIN_FRACTION * Math.max(bw, bh)));
  const x0 = Math.max(0, Math.floor(bx0 - m));
  const y0 = Math.max(0, Math.floor(by0 - m));
  const x1 = Math.min(W, Math.ceil(bx1 + m));
  const y1 = Math.min(H, Math.ceil(by1 + m));
  const w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0 || w * h > CROP_MIN_GAIN * W * H) return null;
  return { x: x0, y: y0, w, h };
}

/** Bounding box of mask values above `threshold` (one byte per pixel), or null when empty. */
export function maskBox(data: Uint8Array | Uint8ClampedArray, W: number, H: number, threshold = 16, stride = 1, offset = 0): Box | null {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    let first = -1, last = -1;
    for (let x = 0; x < W; x++) {
      if (data[(row + x) * stride + offset] > threshold) {
        if (first < 0) first = x;
        last = x;
      }
    }
    if (first < 0) continue;
    if (first < x0) x0 = first;
    if (last > x1) x1 = last;
    if (y < y0) y0 = y;
    y1 = y;
  }
  return x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1];
}

async function cropBlob(bmp: ImageBitmap, c: { x: number; y: number; w: number; h: number }): Promise<Blob> {
  const cv = new OffscreenCanvas(c.w, c.h);
  const g = cv.getContext('2d')!;
  g.drawImage(bmp, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);
  return cv.convertToBlob({ type: 'image/png' });
}

/**
 * The generated picture (+ mask) cropped to its subject, or the input unchanged when there is no
 * mask, the subject already fills the picture, or anything fails (never blocks "Cut out").
 */
export async function cropGeneratedToSubject(img: GeneratedImage): Promise<GeneratedImage & { cropped?: { x: number; y: number; w: number; h: number } }> {
  if (!img.mask) return img;
  let bmp: ImageBitmap | null = null, mbmp: ImageBitmap | null = null;
  try {
    [bmp, mbmp] = await Promise.all([createImageBitmap(img.image), createImageBitmap(img.mask)]);
    const W = bmp.width, H = bmp.height;
    if (mbmp.width !== W || mbmp.height !== H) return img;
    let box: Box | null = img.bbox ?? null;
    if (!box) {
      const cv = new OffscreenCanvas(W, H);
      const g = cv.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(mbmp, 0, 0);
      box = maskBox(g.getImageData(0, 0, W, H).data, W, H, 16, 4, 0);
    }
    const c = subjectCrop(box, W, H);
    if (!c) return img;
    const [image, mask] = await Promise.all([cropBlob(bmp, c), cropBlob(mbmp, c)]);
    const b = box!;
    return {
      ...img,
      image,
      mask,
      bbox: [b[0] - c.x, b[1] - c.y, b[2] - c.x, b[3] - c.y],
      coverage: img.coverage != null ? Math.min(1, (img.coverage * W * H) / (c.w * c.h)) : undefined,
      cropped: c,
    };
  } catch {
    return img;
  } finally {
    bmp?.close();
    mbmp?.close();
  }
}
