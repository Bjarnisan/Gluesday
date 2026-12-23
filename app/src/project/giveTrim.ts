/**
 * A copy to give to somebody (project/giveCopy.ts): of a cut-out photo only the part that shows goes along.
 *
 * The photo keeps its size, so nothing on the card moves: the part that cannot be seen is painted over in one flat
 * tone. What can be seen is the cut-out with a border around it, since the scissors do not follow the outline exactly
 * and a margin may be left around the subject. A photo that is used whole somewhere (a card background, a shape filled
 * with it, behind an advent door) is not touched.
 *
 * keepSpans is pure; trimForGive needs a browser (it draws).
 */
import type { CropRect, ID, ImageLayer, Project } from '../model/types';
import { allLayers } from '../model/pages';
import { resolveLook } from '../model/look';

export interface TrimUse {
  crop: CropRect;
  /** The cut-out: one byte per pixel, the size of the photo. Absent = the whole crop shows. */
  mask?: { width: number; height: number; data: Uint8Array };
  /** How far past the cut-out the picture may still show, in photo pixels. */
  margin: number;
}

/** Per row of the photo, the stretch [x0, x1) that may show; x1 <= x0 = nothing in that row. */
export interface Spans {
  x0: Int32Array;
  x1: Int32Array;
}

/** Slack on top of the piece's own margin: the wander of a child's scissors, a torn edge. */
export const TRIM_SLACK_MM = 8;
/** A mask value from which a pixel counts as part of the cut-out. */
const SEEN = 8;

/** Which part of a photo of `w` x `h` pixels may show, for all the pieces cut from it. */
export function keepSpans(w: number, h: number, uses: TrimUse[]): Spans {
  const x0 = new Int32Array(h).fill(w);
  const x1 = new Int32Array(h).fill(0);
  for (const u of uses) {
    const cx0 = Math.max(0, Math.floor(u.crop.x));
    const cy0 = Math.max(0, Math.floor(u.crop.y));
    const cx1 = Math.min(w, Math.ceil(u.crop.x + u.crop.w));
    const cy1 = Math.min(h, Math.ceil(u.crop.y + u.crop.h));
    const m = Math.max(0, Math.ceil(u.margin));
    // the rows of this piece on their own, then widened by the margin in both directions
    const lo = new Int32Array(h).fill(w);
    const hi = new Int32Array(h).fill(0);
    const mask = u.mask && u.mask.width === w && u.mask.height === h ? u.mask.data : null;
    for (let y = cy0; y < cy1; y++) {
      if (!mask) {
        lo[y] = cx0;
        hi[y] = cx1;
        continue;
      }
      const row = y * w;
      let a = cx0;
      while (a < cx1 && mask[row + a] < SEEN) a++;
      if (a >= cx1) continue;
      let b = cx1 - 1;
      while (mask[row + b] < SEEN) b--;
      lo[y] = a;
      hi[y] = b + 1;
    }
    for (let y = 0; y < h; y++) {
      let a = w;
      let b = 0;
      for (let yy = Math.max(0, y - m); yy <= Math.min(h - 1, y + m); yy++) {
        if (hi[yy] <= lo[yy]) continue;
        if (lo[yy] < a) a = lo[yy];
        if (hi[yy] > b) b = hi[yy];
      }
      if (b <= a) continue;
      a = Math.max(0, a - m);
      b = Math.min(w, b + m);
      if (a < x0[y]) x0[y] = a;
      if (b > x1[y]) x1[y] = b;
    }
  }
  return { x0, x1 };
}

/** How many pixels of the photo cannot show. */
export function hiddenPixels(w: number, s: Spans): number {
  let n = 0;
  for (let y = 0; y < s.x0.length; y++) n += w - Math.max(0, s.x1[y] - s.x0[y]);
  return n;
}

/** Paints over what cannot show (RGBA pixels, in place). */
export function paintHidden(px: Uint8ClampedArray, w: number, s: Spans, tone = 244): void {
  for (let y = 0; y < s.x0.length; y++) {
    const a = s.x1[y] > s.x0[y] ? s.x0[y] : w;
    const b = s.x1[y] > s.x0[y] ? s.x1[y] : w;
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (x >= a && x < b) {
        x = b - 1;
        continue;
      }
      const i = row + x * 4;
      px[i] = px[i + 1] = px[i + 2] = tone;
    }
  }
}

/** Photos that only cut-out pieces use, with those pieces. A photo used whole anywhere is left out. */
export function trimCandidates(doc: Project): Map<ID, ImageLayer[]> {
  const whole = new Set<ID>();
  const by = new Map<ID, ImageLayer[]>();
  if (doc.background.imageAssetId) whole.add(doc.background.imageAssetId);
  for (const page of Object.values(doc.opening?.parked ?? {})) if (page.face.imageAssetId) whole.add(page.face.imageAssetId);
  for (const b of Object.values(doc.advent?.behind ?? {})) if (b.kind === 'photo') whole.add(b.assetId);
  for (const l of allLayers(doc)) {
    if (l.kind === 'shape' && l.fill.kind === 'image') whole.add(l.fill.assetId);
    if (l.kind !== 'image') continue;
    const list = by.get(l.sourceAssetId) ?? [];
    list.push(l);
    by.set(l.sourceAssetId, list);
  }
  for (const id of whole) by.delete(id);
  return by;
}

/** The border kept around a piece's cut-out, in pixels of its photo. */
export function trimMargin(doc: Project, l: ImageLayer): number {
  const pxPerMm = doc.canvas.dpi / 25.4;
  const look = resolveLook(doc, l);
  const sticker = (l.sticker as { outlineMm?: number } | undefined)?.outlineMm ?? 0;
  const mm = Math.max(0, look.cut.marginMm) + sticker + TRIM_SLACK_MM;
  const scale = Math.max(1e-3, Math.min(l.transform.scale, l.cutScale ?? l.transform.scale) * Math.min(1, l.transform.aspect ?? 1));
  return Math.ceil((mm * pxPerMm) / Math.max(1e-6, l.sourceScale * scale)) + 2;
}

export interface Trimmed {
  blobs: Map<ID, Blob>;
  /** How many photos lost a part that did not show. */
  count: number;
}

/**
 * The photos of the copy with their unseen parts painted over. `blobOf` and `maskOf` read the card's own pictures, which
 * are not changed. A photo that would lose little, or that cannot be drawn, goes along as it is.
 */
export async function trimForGive(
  doc: Project,
  blobOf: (id: ID) => Blob | undefined,
  maskOf: (id: ID) => Promise<{ width: number; height: number; data: Uint8Array }>,
): Promise<Trimmed> {
  const out: Trimmed = { blobs: new Map(), count: 0 };
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap !== 'function') return out;
  for (const [id, layers] of trimCandidates(doc)) {
    const blob = blobOf(id);
    const meta = doc.assets[id];
    if (!blob || !meta || !['image/jpeg', 'image/png', 'image/webp'].includes(meta.mime)) continue;
    try {
      const bmp = await createImageBitmap(blob);
      try {
        const uses: TrimUse[] = [];
        for (const l of layers) uses.push({ crop: l.crop, mask: l.maskAssetId ? await maskOf(l.maskAssetId) : undefined, margin: trimMargin(doc, l) });
        const spans = keepSpans(bmp.width, bmp.height, uses);
        const hidden = hiddenPixels(bmp.width, spans);
        if (hidden < 10_000 || hidden < 0.05 * bmp.width * bmp.height) continue;
        const c = new OffscreenCanvas(bmp.width, bmp.height);
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(bmp, 0, 0);
        const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
        paintHidden(img.data, bmp.width, spans);
        ctx.putImageData(img, 0, 0);
        out.blobs.set(id, await c.convertToBlob(meta.mime === 'image/png' ? { type: 'image/png' } : { type: meta.mime, quality: 0.95 }));
        out.count++;
      } finally {
        bmp.close();
      }
    } catch {
      /* this photo goes along whole */
    }
  }
  return out;
}
