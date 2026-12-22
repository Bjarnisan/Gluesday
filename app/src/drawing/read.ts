/**
 * The photo of a drawing -> what it is made of. Everything happens in this window: the file is decoded here, shrunk,
 * and handed to a worker. Nothing is stored or sent anywhere.
 */
import { READ_PX, vectorize, type ReadResult } from './vectorize';

export interface Reading {
  result: Promise<ReadResult>;
  /** Stops the work; `result` then never settles. */
  cancel(): void;
}

export function readDrawing(photo: Blob): Reading {
  let worker: Worker | null = null;
  let cancelled = false;
  const result = (async (): Promise<ReadResult> => {
    const bmp = await createImageBitmap(photo, { imageOrientation: 'from-image' });
    const k = Math.min(1, READ_PX / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext('2d', { willReadFrequently: true })!;
    // a picture with see-through parts is drawn on white paper
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const { data } = g.getImageData(0, 0, w, h);
    if (cancelled) return new Promise<ReadResult>(() => {});
    if (typeof Worker === 'undefined') return vectorize(data, w, h);
    return new Promise<ReadResult>((resolve, reject) => {
      worker = new Worker(new URL('./drawing.worker.ts', import.meta.url), { type: 'module', name: 'drawing' });
      const done = () => worker?.terminate();
      worker.onmessage = ({ data: m }: MessageEvent<{ result?: ReadResult; error?: string }>) => {
        done();
        if (m.result) resolve(m.result);
        else reject(new Error(m.error));
      };
      worker.onerror = (e) => {
        done();
        reject(new Error(e.message));
      };
      worker.postMessage({ data, w, h }, [data.buffer]);
    });
  })();
  return {
    result,
    cancel: () => {
      cancelled = true;
      worker?.terminate();
    },
  };
}
