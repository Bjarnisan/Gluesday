/** Image layer -> one paper piece cut along the (AI) mask. */
import type { PieceSource, SourceContext } from './types';
import type { ImageLayer } from '../model/types';
import { getAssetBitmap, getMaskData, type MaskData } from '../assets/assetStore';

/** Largest piece dimension we rasterise (build px). The builder lowers buildScale to respect it. */
export const MAX_IMAGE_BUILD_DIM = 3200;

export function imageBuildScaleCap(layer: ImageLayer): number {
  const natural = Math.max(layer.crop.w, layer.crop.h) * layer.sourceScale;
  return MAX_IMAGE_BUILD_DIM / Math.max(1, natural);
}

const maskCanvasCache = new WeakMap<MaskData, OffscreenCanvas>();
function maskCanvas(m: MaskData): OffscreenCanvas {
  let c = maskCanvasCache.get(m);
  if (c) return c;
  c = new OffscreenCanvas(m.width, m.height);
  const g = c.getContext('2d')!;
  const img = g.createImageData(m.width, m.height);
  for (let i = 0, j = 0; i < m.data.length; i++, j += 4) {
    img.data[j] = img.data[j + 1] = img.data[j + 2] = 255;
    img.data[j + 3] = m.data[i];
  }
  g.putImageData(img, 0, 0);
  maskCanvasCache.set(m, c);
  return c;
}

export async function imageSources(layer: ImageLayer, ctx: SourceContext): Promise<PieceSource[]> {
  const bmp = await getAssetBitmap(layer.sourceAssetId);
  const { crop } = layer;
  const k = layer.sourceScale * ctx.buildScale; // build px per source px
  const w = Math.max(2, Math.round(crop.w * k));
  const h = Math.max(2, Math.round(crop.h * k));

  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  if (layer.maskAssetId) {
    const m = await getMaskData(layer.maskAssetId);
    g.imageSmoothingQuality = 'high';
    g.drawImage(maskCanvas(m), crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
  } else {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
  }
  const px = g.getImageData(0, 0, w, h).data;
  const data = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = px[i * 4 + 3];

  return [
    {
      key: 'main',
      mask: { width: w, height: h, data },
      originX: -w / 2,
      originY: -h / 2,
      // Draw the WHOLE source image so the margin outside the crop shows real photo content.
      fill: { kind: 'image', image: bmp, sx: 0, sy: 0, sw: bmp.width, sh: bmp.height, dx: -crop.x * k, dy: -crop.y * k, dw: bmp.width * k, dh: bmp.height * k },
      look: ctx.look,
      elevationMm: 0,
      seed: ctx.look.cut.seed,
    },
  ];
}
