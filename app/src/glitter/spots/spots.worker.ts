/// <reference lib="webworker" />
import { bake, type BakeJob } from './bake';
import { findSpots } from './detect';
import { foundFrom, LOOK_LONG } from './pick';
import type { FindJob, ThingsJob } from './find';
import type { SpotMark } from './record';
import { THING_CELLS, thingMark } from './thing';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

/** The outlines the helper answered with, and the photo under each, as marks of the record. */
async function things(job: ThingsJob): Promise<SpotMark[]> {
  const photo = await createImageBitmap(job.photo);
  const out: SpotMark[] = [];
  try {
    for (const t of job.things) {
      const [x0, y0, x1, y1] = t.box;
      if (!(x1 > x0 && y1 > y0)) continue;
      const k = Math.min(1, THING_CELLS / Math.max(x1 - x0, y1 - y0));
      const w = Math.max(1, Math.round((x1 - x0) * k)), h = Math.max(1, Math.round((y1 - y0) * k));
      const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(photo, x0, y0, x1 - x0, y1 - y0, 0, 0, w, h);
      const rgba = g.getImageData(0, 0, w, h).data;
      const mask = await createImageBitmap(await (await fetch(`data:image/png;base64,${t.mask}`)).blob());
      g.clearRect(0, 0, w, h);
      g.drawImage(mask, 0, 0, w, h);
      mask.close();
      const grey = g.getImageData(0, 0, w, h).data;
      const cover = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) cover[i] = grey[4 * i];
      const mark = thingMark(rgba, cover, w, h, t.box);
      if (mark) out.push(mark);
    }
  } finally {
    photo.close();
  }
  return out;
}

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

ctx.onmessage = async (e: MessageEvent<{ id: number; job?: FindJob; bake?: BakeJob; things?: ThingsJob }>) => {
  const { id, job } = e.data;
  try {
    if (e.data.bake) {
      const baked = bake(e.data.bake);
      ctx.postMessage({ id, answer: baked }, [baked.bytes.buffer as ArrayBuffer]);
      return;
    }
    if (e.data.things) {
      ctx.postMessage({ id, answer: await things(e.data.things) });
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
