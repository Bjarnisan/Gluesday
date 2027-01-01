/** Image layer -> one paper piece cut along the (AI) mask. Photo colour adjustments are applied here (color/adjust.ts). */
import type { PieceSource, Raster, SourceContext } from './types';
import type { ImageLayer, PhotoAdjust } from '../model/types';
import { adjustKey, applyAdjust } from '../color/adjust';
import { adjustedAside } from '../color/adjustAside';
import { conditionFor, type ConditionId } from '../color/media';
import { getAssetBitmap, getAssetBlob, getMaskData } from '../assets/assetStore';
import { DeferredMask, resampleMask } from './maskResample';
import { getInkBleed } from '../model/papers';
import { hashSeed } from '../util/random';
import { hash01 } from '../render/util';
import { grainAngleFor } from '../model/grain';
import { printFrame } from './printBorder';

/** Largest piece dimension we rasterise (build px). The builder lowers buildScale to respect it. */
export const MAX_IMAGE_BUILD_DIM = 3200;

export function imageBuildScaleCap(layer: ImageLayer): number {
  const natural = Math.max(layer.crop.w, layer.crop.h) * layer.sourceScale;
  return MAX_IMAGE_BUILD_DIM / Math.max(1, natural);
}

/**
 * The picture as sent to the printer (CLR-10, CLR-14): the source with the layer's photo colour adjustments applied on the CPU,
 * once per (asset, values, print condition: only what that paper can show of the change is kept, color/media.ts). Neutral /
 * absent = the original bitmap itself (bit-identical). Where pixels cannot be read (headless tests) the original is used. The
 * source asset is never changed. A worker does it where there is one (color/adjustAside.ts): a tenth of a second for every step of a slider.
 */
const adjustedCache = new Map<string, ImageBitmap>();
const ADJUSTED_CACHE_MAX = 4;
/** Those on their way: a piece and its quick look ask for the same one. */
const adjusting = new Map<string, Promise<ImageBitmap>>();

export async function adjustedSourceBitmap(assetId: string, bmp: ImageBitmap, adjust: PhotoAdjust | undefined, condition: ConditionId | null = null): Promise<ImageBitmap> {
  const key = adjustKey(adjust);
  if (!key || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return bmp;
  const ck = `${assetId}|${bmp.width}x${bmp.height}|${key}|${condition}`;
  const hit = adjustedCache.get(ck);
  if (hit) {
    adjustedCache.delete(ck);
    adjustedCache.set(ck, hit); // most recent last
    return hit;
  }
  let soon = adjusting.get(ck);
  if (!soon) {
    soon = adjustedNow(assetId, bmp, adjust, condition).finally(() => adjusting.delete(ck));
    adjusting.set(ck, soon);
  }
  const out = await soon;
  if (out === bmp) return bmp;
  adjustedCache.set(ck, out);
  // evicted bitmaps are left to the GC: a build in flight may still be drawing from one
  while (adjustedCache.size > ADJUSTED_CACHE_MAX) adjustedCache.delete(adjustedCache.keys().next().value as string);
  return out;
}

async function adjustedNow(assetId: string, bmp: ImageBitmap, adjust: PhotoAdjust | undefined, condition: ConditionId | null): Promise<ImageBitmap> {
  const file = getAssetBlob(assetId), aside = file && (await adjustedAside(assetId, file, adjust, condition));
  if (aside && aside.width === bmp.width && aside.height === bmp.height) return aside;
  const cv = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx) return bmp;
  ctx.drawImage(bmp, 0, 0);
  const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
  applyAdjust(img.data, adjust, condition);
  ctx.putImageData(img, 0, 0);
  return createImageBitmap(cv);
}

/** Lets the printed copies of these pictures go. */
export function forgetAdjusted(assetIds: ReadonlySet<string>): void {
  for (const k of adjustedCache.keys()) if (assetIds.has(k.slice(0, k.indexOf('|')))) adjustedCache.delete(k);
}

export async function imageSources(layer: ImageLayer, ctx: SourceContext): Promise<PieceSource[]> {
  const adjust = layer.photoAdjustBypass ? undefined : layer.photoAdjust;
  const condition = conditionFor(ctx.look.paper.type, ctx.look.paper.printMode);
  const bmp = await adjustedSourceBitmap(layer.sourceAssetId, await getAssetBitmap(layer.sourceAssetId), adjust, condition);
  const { crop } = layer;
  const k = layer.sourceScale * ctx.buildScale; // build px per source px
  const w = Math.max(2, Math.round(crop.w * k));
  const h = Math.max(2, Math.round(crop.h * k));

  // The mask is resampled lazily: in the worker path the piece worker does it (DeferredMask.spec),
  // the main-thread path computes it on first access.
  const mask: Raster = layer.maskAssetId
    ? new DeferredMask(w, h, { mask: await getMaskData(layer.maskAssetId), crop })
    : { width: w, height: h, data: resampleMask(null, crop, w, h) };

  // a whole picture on watercolour paper is painted around its subject
  const ps = !layer.maskAssetId && layer.paintSubject?.of === layer.sourceAssetId && getInkBleed(ctx.look.paper.type) ? layer.paintSubject : null;
  const found = ps ? await getMaskData(ps.mask).catch(() => null) : null;

  // a border shows every waver of the blade: from Weekend crafter up a print with one is cut as a Master paper artist cuts
  // (a stiff coated sheet does not tear or fray under the scissors)
  const frame = printFrame(layer, ctx, w, h), skill = ctx.look.cut.skill;

  return [
    {
      key: 'main',
      ...('frame' in frame && skill >= 0.5 && skill < 0.75 ? { handSkill: 0.75 } : {}),
      mask,
      ...(layer.maskAssetId ? { cutOut: true as const } : {}),
      subject: found ? new DeferredMask(w, h, { mask: found, crop }) : undefined,
      originX: -w / 2,
      originY: -h / 2,
      // Draw the WHOLE source image so the margin outside the crop shows real photo content.
      fill: { kind: 'image', image: bmp, sx: 0, sy: 0, sw: bmp.width, sh: bmp.height, dx: -crop.x * k, dy: -crop.y * k, dw: bmp.width * k, dh: bmp.height * k, ...frame },
      look: ctx.look,
      elevationMm: 0,
      // the cut path (and glue / lift) follow the cut seed: "re-cut" gives a new outline
      seed: ctx.look.cut.seed,
      // ...but the sheet the photo was printed on stays: grain direction and paper texture
      paperSeed: imagePaperSeed(layer),
      grainAngle: layerCutGrain(layer) ?? layerGrainAngle(layer.id, 'main'),
    },
  ];
}

/**
 * The cut's grain (piece / mask frame) when the layer sets one: model/grain.ts grainAngleFor with rotation and flip left out
 * (the piece is cut unrotated and unmirrored; the card placement turns it afterwards, so the cut and the card agree). Absent or
 * non-finite layer.grainAngle = undefined, and the seed-derived grain stays (outputs byte-identical).
 */
export function layerCutGrain(layer: { grainAngle?: number }): number | undefined {
  if (!Number.isFinite(layer.grainAngle)) return undefined;
  return grainAngleFor({ grainAngle: layer.grainAngle, transform: { rotation: 0 } });
}

/** Stable per-layer seed of the printed sheet (paper texture offset); independent of the cut seed. */
export function imagePaperSeed(layer: Pick<ImageLayer, 'id'>): number {
  return hashSeed(layer.id, 'sheet');
}

/**
 * Grain direction (mask / texel px space) of a layer's sheet: the same per-layer machine direction
 * (0 or 90 degrees, tiny per-piece wobble) the renderer shades the paper texture with
 * (render/Renderer.ts), so torn edges run straighter along the fibres the viewer sees.
 */
export function layerGrainAngle(layerId: string, pieceKey: string): number {
  return (hash01(layerId, 'grain') < 0.5 ? 0 : Math.PI / 2) + (hash01(layerId, pieceKey, 'gw') - 0.5) * 0.07;
}
