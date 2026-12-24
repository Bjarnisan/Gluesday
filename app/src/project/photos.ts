/** Photo preparation for import: decode, downscale huge photos, keep orientation. Browser only. */
import { cleanImageBlob } from '../assets/cleanImage';
import { isProjectFileName } from './zip';

/** Long-side limit for imported photos (keeps cut builds fast; 4000 px ≈ 34 cm at 300 dpi). */
export const MAX_PHOTO_SIDE = 4000;

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|avif|jfif|pjpeg|pjp|heic|heif)$/i;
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

/** Real format from the first bytes ('heic' for HEIC/HEIF/AVIF-less ftyp heic brands), or null when unknown. */
export function sniffMime(b: Uint8Array): string | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45) return 'image/webp';
  if (b.length >= 2 && b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
  if (b.length >= 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
    return /^(avif|avis)$/.test(brand) ? 'image/avif' : 'heic';
  }
  return null;
}

/**
 * A HEIC/HEIF photo (what phones take, whatever its name says) as a JPEG, made by Gluesday's helper with Windows' own
 * decoder (backend/heic.py): the browser cannot read those. Any other file as it is.
 */
export async function readablePhoto<T extends Blob & { name?: string }>(file: T): Promise<T | File> {
  if (sniffMime(new Uint8Array(await file.slice(0, 16).arrayBuffer())) !== 'heic') return file;
  const body = new FormData();
  body.append('image', file, 'photo.heic');
  let r: Response;
  try {
    r = await fetch('/api/image/heic', { method: 'POST', body });
  } catch {
    throw new Error('HEIC photos are opened by Gluesday’s helper, and it is not running. Start Gluesday again, or save the photo as JPEG first.');
  }
  if (!r.ok) {
    // (400: not a HEIC photo after all, such as a phone video)
    const detail = r.status === 400 ? null : ((await r.json().catch(() => null)) as { detail?: unknown } | null)?.detail;
    throw new Error(typeof detail === 'string' ? detail : 'This file could not be read as a picture. Try opening it in a photo app and saving it again as JPEG.');
  }
  return new File([await r.blob()], `${(file.name || 'Photo').replace(/\.(heic|heif)$/i, '')}.jpg`, { type: 'image/jpeg' });
}

/** Decode through an <img> element (more forgiving than createImageBitmap for some JPEGs). */
async function decodeViaImg(file: Blob): Promise<ImageBitmap> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return await createImageBitmap(img);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Returns a blob ready to store as a source asset: the original file when it is small enough
 * (full quality: the pixels are not encoded again, only the camera's notes are cut out of the file),
 * otherwise a downscaled re-encode (JPEG, or PNG when transparent), which carries no notes either.
 */
export async function preparePhoto(picked: Blob & { name?: string }, maxSide = MAX_PHOTO_SIDE): Promise<Blob> {
  const file = await readablePhoto(picked);
  let mime = guessMime(file);
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const sniffed = sniffMime(head);
  if (sniffed) mime = sniffed; // the bytes win over the file name
  let bmp: ImageBitmap;
  let viaFallback = false;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    // Some files (truncated or odd JPEGs, burst/motion covers) fail here but the page's own image decoder copes.
    try {
      bmp = await decodeViaImg(file);
      viaFallback = true;
    } catch {
      const why = sniffed ? '' : ' Its first bytes do not look like a known picture format.';
      throw new Error(`This file could not be read as a picture.${why} Try opening it in a photo app and saving it again as JPEG or PNG.`);
    }
  }
  try {
    const long = Math.max(bmp.width, bmp.height);
    const needsReencode =
      viaFallback || long > maxSide || !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mime);
    if (!needsReencode) return await cleanImageBlob(file.type === mime ? file : new Blob([file], { type: mime }));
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
