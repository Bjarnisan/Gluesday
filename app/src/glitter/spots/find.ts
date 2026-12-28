/**
 * Finds the bright spots of a picture off the page (GLU-NEW-1): the part of the photo that can be seen is drawn at 900 px on
 * its long side and looked through by detect.ts. The answer is in the photo's own pixels.
 */
import type { CropRect } from '../../model/types';
import type { SpotMark } from './record';

export interface FindJob {
  photo: Blob;
  /** Greyscale, white = keep, the photo's own size. */
  mask: Blob | null;
  /** The part that can be seen, photo pixels. */
  part: CropRect;
}
export interface Found {
  /** Strongest and best spread first. */
  list: SpotMark[];
  /** How many are clearly strong. */
  strong: number;
}

export type FindSpots = (job: FindJob) => Promise<Found>;

let worker: Worker | null = null;
let nextId = 0;
const waiting = new Map<number, { ok(f: Found): void; no(e: Error): void }>();

export const findInWorker: FindSpots = (job) => {
  if (!worker) {
    worker = new Worker(new URL('./spots.worker.ts', import.meta.url), { type: 'module', name: 'bright-spots' });
    worker.onmessage = (e: MessageEvent<{ id: number; found?: Found; error?: string }>) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.found) w?.ok(e.data.found);
      else w?.no(new Error(e.data.error));
    };
    worker.onerror = (e) => {
      for (const w of waiting.values()) w.no(new Error(e.message));
      waiting.clear();
      worker?.terminate();
      worker = null;
    };
  }
  const id = ++nextId;
  return new Promise<Found>((ok, no) => {
    waiting.set(id, { ok, no });
    worker!.postMessage({ id, job });
  });
};
