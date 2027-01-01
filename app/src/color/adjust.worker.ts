/**
 * The colours of a photo changed off the page (color/adjustAside.ts): it decodes the photo's own file, as the page does, and runs the same
 * functions over every pixel, so the picture is the same to the bit. The last photo stays decoded, and adjust.ts remembers its colours: the
 * steps of a slider need neither again.
 */
import type { PhotoAdjust } from '../model/types';
import { applyAdjust } from './adjust';
import type { ConditionId } from './media';

export interface AdjustAsk { id: number; asset: string; /** Only with a photo it was not given last. */ blob?: Blob; adjust: PhotoAdjust | undefined; condition: ConditionId | null }
export interface AdjustAnswer { id: number; image?: ImageBitmap; error?: string }

/** Put away with what adjust.ts remembers, or a little later. */
const KEPT_MS = 12_000;
const scope = self as unknown as { onmessage: ((e: MessageEvent<AdjustAsk>) => void) | null; postMessage(m: AdjustAnswer, t?: Transferable[]): void };
let photo: { asset: string; blob: Blob; bitmap: Promise<ImageBitmap> | null } | null = null, timer: ReturnType<typeof setTimeout> | undefined;

async function made(m: AdjustAsk): Promise<ImageBitmap> {
  if (m.blob) photo = { asset: m.asset, blob: m.blob, bitmap: null };
  if (photo?.asset !== m.asset) throw new Error('another photo');
  const of = photo;
  clearTimeout(timer);
  timer = setTimeout(() => void (of.bitmap = null), KEPT_MS);
  const bmp = await (of.bitmap ??= createImageBitmap(of.blob)), cv = new OffscreenCanvas(bmp.width, bmp.height), ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
  applyAdjust(img.data, m.adjust, m.condition);
  ctx.putImageData(img, 0, 0);
  return createImageBitmap(cv);
}

let chain = Promise.resolve();
scope.onmessage = ({ data: m }) => {
  chain = chain.then(() => made(m)).then(
    (image) => scope.postMessage({ id: m.id, image }, [image]),
    (e: unknown) => scope.postMessage({ id: m.id, error: String(e) }),
  );
};
