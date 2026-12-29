/**
 * Image-layer masks: the (AI) mask asset resampled to the piece's build size. Runs on the main
 * thread (fallback path) or in a piece worker (the source then carries a DeferredMask and the
 * worker resamples it): identical Canvas2D code on both sides, so the masks are bit-identical. The mask's canvas is kept in memory, not
 * on the graphics chip: there every piece cut from it read the whole canvas back (100 to 160 ms for a 4000 x 3000 photo, with every
 * picture of the page waiting behind it). The resampled masks are the same bit for bit either way: tests/ui/maskread.mjs.
 */
import type { Raster } from './types';

/** Decoded mask asset (one byte per pixel), as assets/assetStore getMaskData returns it. */
export interface MaskBytes {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface MaskCrop {
  x: number;
  y: number;
  w: number;
  h: number;
}

const maskCanvasCache = new WeakMap<MaskBytes, OffscreenCanvas>();

/** The mask as a white canvas with the mask in alpha (cached per mask). */
export function maskCanvas(m: MaskBytes): OffscreenCanvas {
  let c = maskCanvasCache.get(m);
  if (c) return c;
  c = new OffscreenCanvas(m.width, m.height);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const img = g.createImageData(m.width, m.height);
  for (let i = 0, j = 0; i < m.data.length; i++, j += 4) {
    img.data[j] = img.data[j + 1] = img.data[j + 2] = 255;
    img.data[j + 3] = m.data[i];
  }
  g.putImageData(img, 0, 0);
  maskCanvasCache.set(m, c);
  return c;
}

/** `crop` of the mask scaled to w x h (high quality), one byte per pixel. No mask: all 255. */
export function resampleMask(m: MaskBytes | null, crop: MaskCrop, w: number, h: number): Uint8Array {
  const data = new Uint8Array(w * h);
  if (!m) {
    // same as drawing an opaque white rectangle and reading its alpha
    data.fill(255);
    return data;
  }
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(maskCanvas(m), crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data;
  for (let i = 0; i < data.length; i++) data[i] = px[i * 4 + 3];
  return data;
}

/**
 * A Raster whose pixels are computed on first access of `data`. The worker path sends `spec`
 * instead (the worker resamples the mask itself), so the main thread never pays for it.
 */
export class DeferredMask implements Raster {
  private bytes: Uint8Array | null = null;
  constructor(
    readonly width: number,
    readonly height: number,
    readonly spec: { mask: MaskBytes; crop: MaskCrop },
  ) {}

  get data(): Uint8Array {
    if (!this.bytes) this.bytes = resampleMask(this.spec.mask, this.spec.crop, this.width, this.height);
    return this.bytes;
  }

  set data(v: Uint8Array) {
    this.bytes = v;
  }

  /** True once the pixels exist on this thread. */
  get ready(): boolean {
    return this.bytes !== null;
  }
}
