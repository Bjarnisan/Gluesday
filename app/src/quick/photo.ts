/**
 * A photo for the quick card: stored, and cut out when that can be trusted (docs/MINIMAL_VERSION.md 6.3). A cut-out that
 * cannot be trusted is not used and nobody is told: a framed photo is a good card.
 */
import { segmentImage } from '../ai/client';
import { countOn, keepLargest, maskBBox, resampleMask, subjectFromPlainBackground, type Mask } from '../ai/maskOps';
import { getAiStatus, refreshAiStatus } from '../ai/status';
import { getAssetBitmap, getAssetBlob, maskToPngBlob, putAsset } from '../assets/assetStore';
import type { AssetMeta, CropRect } from '../model/types';
import { isImageFile, photoName, preparePhoto } from '../project/photos';
import type { QuickPhoto } from './composeCard';

/** Long side of the copy the cut-out is looked for in. */
const LOOK_PX = 1024;
const AI_WAIT_MS = 20_000;

/** One main piece of 12 to 85 % of the photo that touches neither the top nor both sides. Returns its box, or null. */
export function trustedBox(mask: Mask): CropRect | null {
  const all = countOn(mask);
  if (!all) return null;
  const main: Mask = { ...mask, data: mask.data.slice() };
  keepLargest(main, 0.999);
  const own = countOn(main), share = own / (mask.width * mask.height);
  if (own / all < 0.9 || share < 0.12 || share > 0.85) return null;
  const b = maskBBox(main);
  if (!b || b.y0 <= 1 || (b.x0 <= 1 && b.x1 >= mask.width - 1)) return null;
  mask.data.set(main.data);
  return { x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 };
}

async function fromHelper(asset: AssetMeta, w: number, h: number): Promise<Mask | null> {
  const status = getAiStatus().state === 'online' ? getAiStatus() : await refreshAiStatus();
  const blob = getAssetBlob(asset.id);
  if (status.state !== 'online' || !blob) return null;
  // the thing in the middle of the picture
  const r = await segmentImage({ cacheKey: asset.id, blob: () => Promise.resolve(blob) }, (p) => ({ points: [[p.width / 2, p.height / 2]], labels: [1], box: [p.width * 0.06, p.height * 0.06, p.width * 0.94, p.height * 0.97] }), { timeoutMs: AI_WAIT_MS });
  if (!r.masks[0]) return null;
  const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${r.masks[0]}`)).blob());
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d')!;
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const px = g.getImageData(0, 0, w, h).data, data = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = Math.min(px[i * 4], px[i * 4 + 3]);
  return { width: w, height: h, data };
}

async function cutout(asset: AssetMeta): Promise<QuickPhoto['cutout']> {
  const bmp = await getAssetBitmap(asset.id);
  const k = Math.min(1, LOOK_PX / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0, w, h);
  const plain = subjectFromPlainBackground(g.getImageData(0, 0, w, h).data, w, h);
  let mask = plain;
  let box = plain && trustedBox(plain);
  if (!box) {
    mask = await fromHelper(asset, w, h).catch(() => null);
    box = mask && trustedBox(mask);
  }
  if (!mask || !box) return null;
  const full = resampleMask(mask, asset.width, asset.height);
  const meta = await putAsset(await maskToPngBlob(full), 'mask', `${asset.name} cut-out`, { parentId: asset.id });
  const s = asset.width / w, t = asset.height / h;
  const x = Math.floor(box.x * s), y = Math.floor(box.y * t);
  return { mask: meta, box: { x, y, w: Math.min(asset.width - x, Math.ceil(box.w * s)), h: Math.min(asset.height - y, Math.ceil(box.h * t)) } };
}

/** null = this is not a picture. Throws a readable message when it is one that cannot be opened. */
export async function takePhoto(file: File): Promise<QuickPhoto | null> {
  if (!isImageFile(file)) return null;
  const asset = await putAsset(await preparePhoto(file), 'source', photoName(file.name));
  return { asset, cutout: await cutout(asset).catch(() => null) };
}
