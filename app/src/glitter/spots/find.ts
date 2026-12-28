/**
 * Finds the bright spots of a picture off the page (GLU-188): the part of the photo that can be seen is drawn at 900 px on
 * its long side and looked through by detect.ts. The answer is in the photo's own pixels.
 */
import { create } from 'zustand';
import type { CropRect } from '../../model/types';
import type { BakeJob, Baked } from './bake';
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

export interface ThingsJob {
  photo: Blob;
  /** Box in the photo's own pixels, outline as a base64 PNG of that box. */
  things: { box: [number, number, number, number]; mask: string }[];
}

/** A thing found, ready for the record: its mark, its mean colour (OKLab) and a tinted picture of its outline. */
export interface Likely {
  mark: SpotMark;
  lab: [number, number, number];
  tint: Blob;
}

export type FindSpots = (job: FindJob) => Promise<Found>;

/** True while the button's glitter is being worked out: the button says so. */
export const useSpotsWork = create<{ on: boolean }>(() => ({ on: false }));

let worker: Worker | null = null;
let nextId = 0;
const waiting = new Map<number, { ok(answer: unknown): void; no(e: Error): void }>();

function ask<T>(message: { job: FindJob } | { bake: BakeJob } | { things: ThingsJob }): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./spots.worker.ts', import.meta.url), { type: 'module', name: 'bright-spots' });
    worker.onmessage = (e: MessageEvent<{ id: number; answer?: unknown; error?: string }>) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.answer) w?.ok(e.data.answer);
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
  return new Promise<T>((ok, no) => {
    waiting.set(id, { ok: ok as (answer: unknown) => void, no });
    worker!.postMessage({ id, ...message });
  });
}

export const findInWorker: FindSpots = (job) => ask<Found>({ job });
/** In the order asked; null where an outline was empty. */
export const marksInWorker = (things: ThingsJob): Promise<(Likely | null)[]> => ask<(Likely | null)[]>({ things });
export const bakeInWorker = (job: BakeJob): Promise<Baked> => ask<Baked>({ bake: job });
