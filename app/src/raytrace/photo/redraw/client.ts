/** A finished photo goes to the helper program to be drawn once more (backend/ai/redraw.py) and comes back at its own size. */
import type { PixelImage } from '../../../engine/renderModes';

export type Way = 'alone' | 'example';

/** As backend/ai/redraw.py work_size: what is sent is no bigger than what it works on. */
export function workSize(width: number, height: number, pixels = 1_050_000): [number, number] {
  let k = Math.min(1, Math.sqrt(pixels / Math.max(1, width * height)), 1536 / Math.max(width, height));
  k = Math.max(k, 256 / Math.max(1, Math.min(width, height)));
  return [width, height].map((v) => Math.min(1536, Math.max(256, Math.round((v * k) / 16) * 16))) as [number, number];
}

const canvasOf = (px: PixelImage): OffscreenCanvas => {
  const c = new OffscreenCanvas(px.width, px.height);
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
  return c;
};

function scaled(from: CanvasImageSource, width: number, height: number): OffscreenCanvas {
  const c = new OffscreenCanvas(width, height), g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(from, 0, 0, width, height);
  return c;
}

interface Health {
  models?: { redraw?: { available?: boolean } };
  vram?: { models?: Record<string, string> };
}

async function health(): Promise<Health | null> {
  try {
    const r = await fetch('/api/health', { cache: 'no-store' });
    return r.ok ? ((await r.json()) as Health) : null;
  } catch {
    return null;
  }
}

/** Is there a picture generator to ask? False also when the helper program is not running. */
export const canRedraw = async (): Promise<boolean> => (await health())?.models?.redraw?.available === true;

/** 'gpu' when the model is ready to draw. */
export const generatorState = async (): Promise<string> => (await health())?.vram?.models?.flux2_klein ?? 'unloaded';

export async function redrawPicture(picture: PixelImage, how: Way, noise: number, seed: number, words: string, signal?: AbortSignal): Promise<PixelImage> {
  const [w, h] = workSize(picture.width, picture.height);
  const body = new FormData();
  body.set('image', await scaled(canvasOf(picture), w, h).convertToBlob({ type: 'image/png' }), 'photo.png');
  body.set('how', how);
  body.set('noise', String(noise));
  body.set('seed', String(seed));
  body.set('words', words.slice(0, 800));
  const r = await fetch('/api/redraw', { method: 'POST', body, signal });
  if (!r.ok) {
    const said = (await r.json().catch(() => null)) as { detail?: unknown } | null;
    throw new Error(typeof said?.detail === 'string' ? said.detail : `The helper program could not do it (${r.status}).`);
  }
  const { image } = (await r.json()) as { image: string };
  const got = await createImageBitmap(await (await fetch(`data:image/png;base64,${image}`)).blob());
  const out = scaled(got, picture.width, picture.height).getContext('2d')!.getImageData(0, 0, picture.width, picture.height);
  got.close();
  return { width: picture.width, height: picture.height, data: new Uint8Array(out.data.buffer) };
}
