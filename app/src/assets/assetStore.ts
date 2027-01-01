/**
 * Runtime store for binary assets (original photos, masks, generated images, references).
 * The project JSON only holds AssetMeta; the bytes live here (and in the saved zip).
 */
import type { AssetKind, AssetMeta, ID } from '../model/types';
import { newId } from '../util/random';
import { startDecode } from '../glitter/deposit/cache';
import { startBake } from '../crumple/maps';
import { CREASE_MIME } from '../crumple/record';
import { cleanImageBlob, cleanStoredBlob } from './cleanImage';

/** Mime of a glitter deposit (glitter/model.ts GLITTER_MIME; repeated here so the store pulls in no more than the cache). */
const GLITTER_MIME = 'application/x-gluesday-glitter';

export interface MaskData {
  width: number;
  height: number;
  /** One byte per pixel, 0..255 (255 = keep). */
  data: Uint8Array;
}

interface Entry {
  meta: AssetMeta;
  blob: Blob;
  url?: string;
  bitmap?: Promise<ImageBitmap>;
  mask?: Promise<MaskData>;
}

const entries = new Map<ID, Entry>();
const listeners = new Set<() => void>();

/**
 * Pictures of a card that is only asked about yet (project/openAhead.ts): the builder finds them by their id, and nobody else
 * does. They are in no list, no picker, no autosave and no cleaning up.
 */
const lent = new Map<ID, Entry>();

export function lendAssets(pictures: [AssetMeta, Blob][]): void {
  for (const [meta, blob] of pictures) lent.set(meta.id, { meta, blob });
}

/** `close`: no piece is made of them any more either, their pixels go now. */
export function endLoan(close: boolean): void {
  if (close) for (const e of lent.values()) void e.bitmap?.then((b) => b.close(), () => {});
  lent.clear();
}

/** How many are lent (tests). */
export const lentAssets = (): number => lent.size;

export function onAssetsChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit() {
  listeners.forEach((f) => f());
}

export async function imageSize(blob: Blob): Promise<{ width: number; height: number }> {
  const bmp = await createImageBitmap(blob);
  const s = { width: bmp.width, height: bmp.height };
  bmp.close();
  return s;
}

/**
 * Adds a blob; returns its meta (caller adds the meta to project.assets via the store).
 * Every picture that comes in passes here, and is kept without the notes a camera or a photo program
 * left in the file (assets/cleanImage.ts): the pixels, the colour profile and which way up it is stay.
 */
export async function putAsset(blob: Blob, kind: AssetKind, name: string, extra: Partial<AssetMeta> = {}, id?: ID): Promise<AssetMeta> {
  if (blob.type.startsWith('image/')) blob = await cleanImageBlob(blob).catch(() => blob);
  // a picture file that came without a type: its bytes say what it is
  else if (kind === 'source' || kind === 'generated' || kind === 'reference') blob = await cleanStoredBlob(blob).catch(() => blob);
  const size = blob.type.startsWith('image/') ? await imageSize(blob) : { width: 0, height: 0 };
  const meta: AssetMeta = {
    id: id ?? newId('a_'),
    kind,
    name,
    mime: blob.type || 'application/octet-stream',
    width: size.width,
    height: size.height,
    createdAt: Date.now(),
    ...extra,
  };
  entries.set(meta.id, { meta, blob });
  emit();
  return meta;
}

/** Registers an asset whose meta is already known (project load). */
export function registerAsset(meta: AssetMeta, blob: Blob): void {
  const old = entries.get(meta.id);
  if (old?.url) URL.revokeObjectURL(old.url);
  entries.set(meta.id, { meta, blob });
  // glitter slice: a deposit starts decoding at once, so it is usually ready before the first frame that draws it
  if (meta.mime === GLITTER_MIME) void startDecode(meta.id, blob);
  if (meta.mime === CREASE_MIME) void startBake(meta.id, blob);
  emit();
}

export function hasAsset(id: ID): boolean {
  return entries.has(id);
}
export function getAssetMeta(id: ID): AssetMeta | undefined {
  return entries.get(id)?.meta;
}
export function getAssetBlob(id: ID): Blob | undefined {
  return (entries.get(id) ?? lent.get(id))?.blob;
}
export function allAssetIds(): ID[] {
  return [...entries.keys()];
}

export function getAssetUrl(id: ID): string | undefined {
  const e = entries.get(id);
  if (!e) return undefined;
  if (!e.url) e.url = URL.createObjectURL(e.blob);
  return e.url;
}

/** A picture is asked for that is not here: it was never in the card, or its card has just been closed. */
export class AssetMissing extends Error {}

export function getAssetBitmap(id: ID): Promise<ImageBitmap> {
  const e = entries.get(id) ?? lent.get(id);
  if (!e) return Promise.reject(new AssetMissing(`asset ${id} missing`));
  if (!e.bitmap) e.bitmap = createImageBitmap(e.blob);
  return e.bitmap;
}

/** Decodes a mask asset into one byte per pixel (uses the red channel, or alpha if the image has transparency). */
export function getMaskData(id: ID): Promise<MaskData> {
  const e = entries.get(id) ?? lent.get(id);
  if (!e) return Promise.reject(new AssetMissing(`mask ${id} missing`));
  if (!e.mask) {
    e.mask = (async () => {
      const bmp = await getAssetBitmap(id);
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(bmp, 0, 0);
      const img = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
      const out = new Uint8Array(bmp.width * bmp.height);
      let hasAlpha = false;
      for (let i = 3; i < img.length; i += 4) if (img[i] < 250) { hasAlpha = true; break; }
      for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = hasAlpha ? img[i + 3] : img[i];
      return { width: bmp.width, height: bmp.height, data: out };
    })();
  }
  return e.mask;
}

const decoded = new WeakMap<Promise<MaskData>, MaskData>();
/** The mask if it is decoded already; if not, null, and the decoding is on its way. */
export function peekMaskData(id: ID): MaskData | null {
  if (!hasAsset(id)) return null;
  const going = getMaskData(id), m = decoded.get(going);
  if (!m) going.then((d) => decoded.set(going, d), () => {});
  return m ?? null;
}

/** Encodes a single-channel mask into a PNG blob. */
export async function maskToPngBlob(mask: MaskData): Promise<Blob> {
  const c = new OffscreenCanvas(mask.width, mask.height);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(mask.width, mask.height);
  for (let j = 0, i = 0; j < mask.data.length; j++, i += 4) {
    const v = mask.data[j];
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c.convertToBlob({ type: 'image/png' });
}

export function removeAsset(id: ID): void {
  const e = entries.get(id);
  if (e?.url) URL.revokeObjectURL(e.url);
  entries.delete(id);
  emit();
}

export function clearAssets(): void {
  for (const e of entries.values()) if (e.url) URL.revokeObjectURL(e.url);
  entries.clear();
  emit();
}
