/** Makes small copies of a photo beside the page (shrink.ts). */
import type { ShrinkAnswer, ShrinkJob } from './shrink';

/** The photo asked about last: the mat asks for its copy and a thumbnail one after the other, and unpacking takes longest. */
let last: { id: string; full: Promise<ImageBitmap> } | null = null;
let rest: ReturnType<typeof setTimeout> | undefined;

function unpacked(id: string, blob: Blob): Promise<ImageBitmap> {
  if (last?.id !== id) {
    drop();
    last = { id, full: createImageBitmap(blob) };
  }
  clearTimeout(rest);
  rest = setTimeout(drop, 3000);
  return last!.full;
}
function drop(): void {
  void last?.full.then((b) => b.close(), () => {});
  last = null;
}

async function shrink(j: ShrinkJob): Promise<ImageBitmap | Blob> {
  const full = await unpacked(j.id, j.blob);
  if (j.as === 'bitmap') return createImageBitmap(full, { resizeWidth: j.w, resizeHeight: j.h, resizeQuality: 'high' });
  const s = Math.min(1, j.maxDim / Math.max(j.w || full.width, j.h || full.height));
  const w = Math.max(1, Math.round(full.width * s)), h = Math.max(1, Math.round(full.height * s));
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(full, 0, 0, w, h);
  return c.convertToBlob({ type: 'image/webp', quality: 0.86 });
}

const post = (a: ShrinkAnswer, move: Transferable[] = []): void => (self as unknown as { postMessage(a: ShrinkAnswer, m: Transferable[]): void }).postMessage(a, move);

self.onmessage = (e: MessageEvent<ShrinkJob>) => {
  const { no } = e.data;
  shrink(e.data).then(
    (made) => post({ no, made }, made instanceof ImageBitmap ? [made] : []),
    (err) => post({ no, error: String(err) }),
  );
};
