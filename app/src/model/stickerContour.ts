/**
 * AI-11: alpha mask -> clean sticker contour (pure, deterministic, no canvas). A cut-out mask from the AI selection is noisy
 * (specks, pinholes, jagged pixels); a die-cut sticker needs one smooth outline. Steps: threshold, drop islands smaller than a
 * fraction of the foreground, fill holes (unless asked to keep them), trace at sub-pixel accuracy, resample, smooth, simplify.
 * Returns outer rings with positive signed area (hole rings, when kept, negative), in pixel coordinates of the mask.
 */
import { boxBlur, marchingSquares, resample, rdp, removeSelfIntersections, signedArea, smoothRing, type Ring } from '../geometry';

/** ImageData-like: RGBA, 4 bytes per pixel; the alpha channel is the mask. */
export interface AlphaImage {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

export interface StickerContourOptions {
  /** Alpha (0..255) above which a pixel is subject. Default 127. */
  threshold?: number;
  /** Islands smaller than this fraction of the whole foreground area are dropped. Default 0.005. */
  minIslandFrac?: number;
  /** Keep holes (default false: a die-cut sticker has none, enclosed gaps are filled). */
  keepHoles?: boolean;
  /** Smoothing sigma in px (0 = none). Default 1.5. */
  smoothPx?: number;
  /** Simplification tolerance in px (0 = none). Default 0.4. */
  simplifyPx?: number;
}

/** 4-connected component labels of `want` pixels; returns label per pixel (0 = other) and the sizes (index = label). */
function components(bin: Uint8Array, w: number, h: number, want: 0 | 1): { label: Int32Array; size: number[]; touchesEdge: boolean[] } {
  const label = new Int32Array(w * h);
  const size: number[] = [0];
  const touchesEdge: boolean[] = [false];
  const stack: number[] = [];
  for (let s = 0; s < bin.length; s++) {
    if (bin[s] !== want || label[s]) continue;
    const id = size.length;
    let n = 0;
    let edge = false;
    label[s] = id;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop()!;
      n++;
      const x = p % w;
      const y = (p - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
      if (x > 0 && bin[p - 1] === want && !label[p - 1]) (label[p - 1] = id), stack.push(p - 1);
      if (x < w - 1 && bin[p + 1] === want && !label[p + 1]) (label[p + 1] = id), stack.push(p + 1);
      if (y > 0 && bin[p - w] === want && !label[p - w]) (label[p - w] = id), stack.push(p - w);
      if (y < h - 1 && bin[p + w] === want && !label[p + w]) (label[p + w] = id), stack.push(p + w);
    }
    size.push(n);
    touchesEdge.push(edge);
  }
  return { label, size, touchesEdge };
}

/** Cleaned binary mask (1 = subject): thresholded, small islands removed, holes filled unless kept. */
export function cleanMask(alpha: ArrayLike<number>, w: number, h: number, o: StickerContourOptions = {}): Uint8Array {
  const thr = o.threshold ?? 127;
  const bin = new Uint8Array(w * h);
  let fg = 0;
  for (let i = 0; i < bin.length; i++) if (alpha[i] > thr) (bin[i] = 1), fg++;
  if (!fg) return bin;
  const minIsland = fg * (o.minIslandFrac ?? 0.005);
  const fgc = components(bin, w, h, 1);
  for (let i = 0; i < bin.length; i++) if (bin[i] && fgc.size[fgc.label[i]] < minIsland) bin[i] = 0;
  if (!o.keepHoles) {
    const bgc = components(bin, w, h, 0);
    for (let i = 0; i < bin.length; i++) if (!bin[i] && !bgc.touchesEdge[bgc.label[i]]) bin[i] = 1;
  } else {
    // keep holes, but drop pinholes below the same size fraction
    const bgc = components(bin, w, h, 0);
    for (let i = 0; i < bin.length; i++) if (!bin[i] && !bgc.touchesEdge[bgc.label[i]] && bgc.size[bgc.label[i]] < minIsland) bin[i] = 1;
  }
  return bin;
}

/** Contour of a single-channel alpha mask (w x h, one byte / value per pixel). */
export function contourFromAlpha(alpha: ArrayLike<number>, w: number, h: number, o: StickerContourOptions = {}): Ring[] {
  const bin = cleanMask(alpha, w, h, o);
  // a 1 px box blur gives sub-pixel, jaggy-free iso-lines at 0.5
  const f = new Float32Array(w * h);
  for (let i = 0; i < f.length; i++) f[i] = bin[i];
  const soft = boxBlur(f, w, h, 1);
  const raw = marchingSquares(soft, w, h, 0.5, { ox: 0.5, oy: 0.5, cell: 1 });
  const smooth = o.smoothPx ?? 1.5;
  const simp = o.simplifyPx ?? 0.4;
  const out: Ring[] = [];
  for (const r of raw) {
    if (r.length < 3 || Math.abs(signedArea(r)) < 4) continue;
    let ring: Ring = resample(r, 1);
    if (smooth > 0 && ring.length >= 5) ring = smoothRing(ring, smooth, 1);
    if (simp > 0 && ring.length >= 4) ring = rdp(ring, simp);
    ring = removeSelfIntersections(ring);
    if (ring.length >= 3) out.push(ring);
  }
  return out;
}

/** Contour of an RGBA image's alpha channel (ImageData-like). */
export function stickerContour(img: AlphaImage, o: StickerContourOptions = {}): Ring[] {
  const n = img.width * img.height;
  const a = new Uint8Array(n);
  for (let i = 0; i < n; i++) a[i] = img.data[i * 4 + 3];
  return contourFromAlpha(a, img.width, img.height, o);
}
