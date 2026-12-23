/**
 * One try: the photo to the helper program and back, put together and compared. In a worker of its own, since a large photo would hold
 * the window for seconds; giving up ends the worker and with it the request.
 */
import type { PixelImage } from '../../../engine/renderModes';
import { givenUp } from '../heavy';
import type { Sameness } from './check';
import { redrawPicture, workSize, type Way } from './client';
import { finish } from './finish';
import type { Masks } from './keepMask';

export interface Ask {
  exact: PixelImage;
  how: Way;
  noise: number;
  seed: number;
  words: string;
  masks: Masks;
}
export interface Got {
  picture: PixelImage;
  found: Sameness;
}

export async function doAttempt(ask: Ask, signal?: AbortSignal): Promise<Got> {
  const { exact } = ask, redrawn = await redrawPicture(exact, ask.how, ask.noise, ask.seed, ask.words, signal);
  return finish(exact, redrawn, exact.width / workSize(exact.width, exact.height)[0], ask.masks);
}

export function attempt(ask: Ask, signal: AbortSignal): Promise<Got> {
  return new Promise<Got>((resolve, reject) => {
    if (signal.aborted) return reject(givenUp());
    let w: Worker | null = null;
    const end = (): void => {
      signal.removeEventListener('abort', stop);
      w?.terminate();
      w = null;
    };
    const stop = (): void => {
      end();
      reject(givenUp());
    };
    const here = (): void => {
      end();
      doAttempt(ask, signal).then(resolve, reject);
    };
    try {
      w = new Worker(new URL('./attempt.worker.ts', import.meta.url), { type: 'module', name: 'photo-redraw' });
      w.onmessage = ({ data }: MessageEvent<{ got?: Got; error?: string }>) => {
        end();
        if (data.got) resolve(data.got);
        else reject(new Error(data.error));
      };
      w.onerror = here; // (it could not be loaded)
      signal.addEventListener('abort', stop, { once: true });
      w.postMessage(ask);
    } catch {
      here();
    }
  });
}
