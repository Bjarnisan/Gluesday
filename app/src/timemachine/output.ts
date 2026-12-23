/** What the view can save: a picture of the old card, and a film of the years. */
import { redoIfLost } from '../gpu/loss';
import { videoSink, type Video } from '../film/sink';
import type { Prepared, StoryMaps } from './maps';
import { YEARS_MAX, yearsAt } from './model';
import { createView, drawLabel, frameSize, type View } from './view';

const even = (v: number) => Math.round(v / 2) * 2;

function viewOf(card: Prepared, maps: StoryMaps, longSide: number): View {
  const size = frameSize(card.W, card.H);
  const k = Math.min(1, longSide / Math.max(size.w, size.h));
  const view = createView(new OffscreenCanvas(even(size.w * k), even(size.h * k)));
  view.show(card, maps);
  return view;
}

/** The old card on the surface it lived on, at print size. */
export function oldPicture(card: Prepared, maps: StoryMaps, years: number): Promise<Blob> {
  return redoIfLost('picture', () => pictureOnce(card, maps, years));
}

async function pictureOnce(card: Prepared, maps: StoryMaps, years: number): Promise<Blob> {
  const view = viewOf(card, maps, 4096);
  try {
    await view.ready();
    view.draw(years);
    return await (view.canvas as OffscreenCanvas).convertToBlob({ type: 'image/png' });
  } finally {
    view.dispose();
  }
}

const FPS = 24;
const HOLD0 = 1.2;
const SWEEP = 10;
const HOLD1 = 2.2;

/** From just made to fifty years later, at the pace of the slider. */
export function film(card: Prepared, maps: StoryMaps, onPart?: (part: number) => void, signal?: AbortSignal, want: 'auto' | 'webm' = 'auto'): Promise<Video> {
  return redoIfLost('film', () => filmOnce(card, maps, onPart, signal, want), { signal: signal });
}

async function filmOnce(card: Prepared, maps: StoryMaps, onPart: ((part: number) => void) | undefined, signal: AbortSignal | undefined, want: 'auto' | 'webm'): Promise<Video> {
  const view = viewOf(card, maps, 1280);
  await view.ready();
  const { width, height } = view.canvas;
  const page = document.createElement('canvas');
  page.width = width;
  page.height = height;
  const g = page.getContext('2d')!;
  await document.fonts.load('700 54px "Caveat"');
  const total = Math.round((HOLD0 + SWEEP + HOLD1) * FPS);
  // (asked for as if it were twice as long, which halves the bits a second: about 5 MB, small enough to send)
  const sink = await videoSink(width, height, FPS, want, (2 * total) / FPS);
  try {
    for (let n = 0; n < total; n++) {
      if (signal?.aborted) throw new DOMException('cancelled', 'AbortError');
      const u = Math.max(0, Math.min(1, (n / FPS - HOLD0) / SWEEP));
      const years = u >= 1 ? YEARS_MAX : yearsAt(u);
      view.draw(years);
      g.drawImage(view.canvas, 0, 0);
      drawLabel(g, width, height, maps, years);
      await sink.add(page);
      if (n % 6 === 0) {
        onPart?.(n / total);
        await new Promise((r) => setTimeout(r));
      }
    }
    return await sink.finish();
  } finally {
    sink.close();
    view.dispose();
  }
}

export function download(blob: Blob, file: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
