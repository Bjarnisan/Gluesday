/// <reference lib="webworker" />
import { bake, type BakeJob } from './bake';
import { findSpots } from './detect';
import { foundFrom, LOOK_LONG } from './pick';
import type { FindJob } from './find';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

async function draw(blob: Blob, job: FindJob, w: number, h: number): Promise<Uint8ClampedArray> {
  const bmp = await createImageBitmap(blob);
  try {
    const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, job.part.x, job.part.y, job.part.w, job.part.h, 0, 0, w, h);
    return g.getImageData(0, 0, w, h).data;
  } finally {
    bmp.close();
  }
}

ctx.onmessage = async (e: MessageEvent<{ id: number; job?: FindJob; bake?: BakeJob }>) => {
  const { id, job } = e.data;
  try {
    if (e.data.bake) {
      const baked = bake(e.data.bake);
      ctx.postMessage({ id, answer: baked }, [baked.bytes.buffer as ArrayBuffer]);
      return;
    }
    if (!job) return;
    const k = Math.min(1, LOOK_LONG / Math.max(job.part.w, job.part.h));
    const w = Math.max(1, Math.round(job.part.w * k)), h = Math.max(1, Math.round(job.part.h * k));
    const rgba = await draw(job.photo, job, w, h);
    const spots = findSpots(rgba, w, h);
    const mask = job.mask ? await draw(job.mask, job, w, h) : null;
    ctx.postMessage({ id, answer: foundFrom(spots, job.part, w, h, mask, rgba) });
  } catch (err) {
    ctx.postMessage({ id, error: String(err) });
  }
};
