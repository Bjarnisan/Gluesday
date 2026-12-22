/** Packs textures of any size into square pages (shelves, tallest first), with a gutter of repeated edge pixels. */
import type { RtTexture } from './scene';

export const GUTTER = 2;
/** Gutter of a picture that is size long on a page of page: one that fills the page has no neighbour to keep off. */
export const gutterFor = (size: number, page: number): number => (size + 2 * GUTTER <= page ? GUTTER : 0);

export interface AtlasSlot {
  page: number;
  /** Position of the picture itself, inside its gutter. */
  x: number;
  y: number;
}

export function packAtlas(sizes: readonly { width: number; height: number }[], pageSize: number): { slots: AtlasSlot[]; pages: number } {
  const slots: AtlasSlot[] = sizes.map(() => ({ page: 0, x: 0, y: 0 }));
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b].height - sizes[a].height || a - b);
  const pages: { x: number; y: number; shelf: number }[] = [];
  for (const i of order) {
    const gx = gutterFor(sizes[i].width, pageSize), gy = gutterFor(sizes[i].height, pageSize);
    const w = sizes[i].width + 2 * gx, h = sizes[i].height + 2 * gy;
    if (w > pageSize || h > pageSize) throw new Error(`A ${sizes[i].width} x ${sizes[i].height} picture does not fit a ${pageSize} px texture page`);
    let p = pages.findIndex((q) => (q.x + w <= pageSize && q.y + h <= pageSize) || q.y + q.shelf + h <= pageSize);
    if (p < 0) p = pages.push({ x: 0, y: 0, shelf: 0 }) - 1;
    const q = pages[p];
    if (q.x + w > pageSize || q.y + h > pageSize) {
      q.y += q.shelf;
      q.x = 0;
      q.shelf = 0;
    }
    slots[i] = { page: p, x: q.x + gx, y: q.y + gy };
    q.x += w;
    q.shelf = Math.max(q.shelf, h);
  }
  return { slots, pages: pages.length };
}

/** The picture with its gutter (gx, gy px), ready to upload at (slot.x - gx, slot.y - gy). */
export function withGutter(t: RtTexture, gx = GUTTER, gy = GUTTER): Uint8Array<ArrayBuffer> {
  const w = t.width + 2 * gx, h = t.height + 2 * gy;
  const src = new Uint32Array(t.data.buffer, t.data.byteOffset, t.width * t.height);
  const out = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(t.height - 1, Math.max(0, y - gy)) * t.width;
    out.set(src.subarray(sy, sy + t.width), y * w + gx);
    for (let g = 0; g < gx; g++) {
      out[y * w + g] = src[sy];
      out[y * w + w - 1 - g] = src[sy + t.width - 1];
    }
  }
  return new Uint8Array(out.buffer);
}
