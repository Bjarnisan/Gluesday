/** Image layer -> one paper piece cut along the (AI) mask. */
import type { PieceSource, Raster, SourceContext } from './types';
import type { ImageLayer } from '../model/types';
import { getAssetBitmap, getMaskData } from '../assets/assetStore';
import { DeferredMask, resampleMask } from './maskResample';

/** Largest piece dimension we rasterise (build px). The builder lowers buildScale to respect it. */
export const MAX_IMAGE_BUILD_DIM = 3200;

export function imageBuildScaleCap(layer: ImageLayer): number {
  const natural = Math.max(layer.crop.w, layer.crop.h) * layer.sourceScale;
  return MAX_IMAGE_BUILD_DIM / Math.max(1, natural);
}

export async function imageSources(layer: ImageLayer, ctx: SourceContext): Promise<PieceSource[]> {
  const bmp = await getAssetBitmap(layer.sourceAssetId);
  const { crop } = layer;
  const k = layer.sourceScale * ctx.buildScale; // build px per source px
  const w = Math.max(2, Math.round(crop.w * k));
  const h = Math.max(2, Math.round(crop.h * k));

  // The mask is resampled lazily: in the worker path the piece worker does it (DeferredMask.spec),
  // the main-thread path computes it on first access.
  const mask: Raster = layer.maskAssetId
    ? new DeferredMask(w, h, { mask: await getMaskData(layer.maskAssetId), crop })
    : { width: w, height: h, data: resampleMask(null, crop, w, h) };

  return [
    {
      key: 'main',
      mask,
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
