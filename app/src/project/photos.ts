/** Photo preparation for import: decode, downscale huge photos, keep orientation. Browser only. */
import { isProjectFileName } from './zip';

/** Long-side limit for imported photos (keeps cut builds fast; 4000 px ≈ 34 cm at 300 dpi). */
export const MAX_PHOTO_SIDE = 4000;

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|avif|jfif|pjpeg|pjp)$/i;
const EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jfif: 'image/jpeg',
  pjpeg: 'image/jpeg',
  pjp: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
};

/** A Gluesday project file: .gluesday, or .xmascard from before the rename. */
export function isProjectFile(f: { name?: string; type?: string }): boolean {
  return !!f.name && isProjectFileName(f.name);
}

export function isImageFile(f: { name?: string; type?: string }): boolean {
  return (!!f.type && f.type.startsWith('image/')) || (!!f.name && IMAGE_EXT.test(f.name));
}

export function isHeic(f: { name?: string; type?: string }): boolean {
  return /heic|heif/i.test(f.type ?? '') || /\.(heic|heif)$/i.test(f.name ?? '');
}

export function guessMime(f: { name?: string; type?: string }): string {
  if (f.type && f.type.startsWith('image/')) return f.type;
  const ext = (f.name ?? '').split('.').pop()?.toLowerCase() ?? '';
  return EXT_MIME[ext] ?? 'image/png';
}

/** "IMG_2034.JPG" -> "IMG_2034" */
export function photoName(fileName: string | undefined, fallback = 'Photo'): string {
  const base = (fileName ?? '').replace(/^.*[\\/]/, '');
  const dot = base.lastIndexOf('.');
  const n = (dot > 0 ? base.slice(0, dot) : base).trim();
  return n.slice(0, 60) || fallback;
}

function hasAlpha(bmp: ImageBitmap): boolean {
  // sample on a small copy
  const w = Math.min(256, bmp.width);
  const h = Math.max(1, Math.round((bmp.height * w) / bmp.width));
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
  return false;
}

/**
 * Returns a blob ready to store as a source asset: the original file when it is small enough
 * (keeps full quality + EXIF), otherwise a downscaled re-encode (JPEG, or PNG when transparent).
 */
export async function preparePhoto(file: Blob & { name?: string }, maxSide = MAX_PHOTO_SIDE): Promise<Blob> {
  const mime = guessMime(file);
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    if (isHeic(file)) throw new Error('HEIC/HEIF photos are not supported by the browser — export them as JPEG first.');
    throw new Error('This file could not be read as a picture.');
  }
  try {
    const long = Math.max(bmp.width, bmp.height);
    const needsReencode = long > maxSide || !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mime);
    if (!needsReencode) return file.type === mime ? file : new Blob([file], { type: mime });
    const k = Math.min(1, maxSide / long);
    const w = Math.max(1, Math.round(bmp.width * k));
    const h = Math.max(1, Math.round(bmp.height * k));
    const c = new OffscreenCanvas(w, h);
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // step down in halves for quality on big reductions
    let src: ImageBitmap | OffscreenCanvas = bmp;
    let sw = bmp.width;
    let sh = bmp.height;
    while (sw / 2 > w * 1.05) {
      const nw = Math.round(sw / 2);
      const nh = Math.round(sh / 2);
      const t = new OffscreenCanvas(nw, nh);
      const tc = t.getContext('2d')!;
      tc.imageSmoothingQuality = 'high';
      tc.drawImage(src, 0, 0, nw, nh);
      src = t;
      sw = nw;
      sh = nh;
    }
    ctx.drawImage(src, 0, 0, w, h);
    const alpha = mime !== 'image/jpeg' && hasAlpha(bmp);
    return await c.convertToBlob(alpha ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.92 });
  } finally {
    bmp.close();
  }
}
