/**
 * "Make a card from a photo", the looking part: the photo goes to the AI helper on this computer, which finds everything in it
 * that could be cut out (backend/ai/parts.py); score.ts decides what is worth it and in which order. Browser only.
 */
import { AiError, b64PngToMask, matting, photoParts, segmentPrepare } from '../ai/client';
import { keepLargest, type Mask } from '../ai/maskOps';
import { getAiStatus } from '../ai/status';
import { preparePhoto, photoName } from '../project/photos';
import { stepClock, type Step } from './progress';
import { rankParts, SCRAP, type PhotoPart } from './score';

/** Long side of the copy the AI looks at, and of the one that is scored. */
const LOOK_PX = 2048, SMALL_PX = 256;

/** The steps of looking, and about how long each takes on an RTX 3080. Every computer learns its own times (progress.tsx). */
export const LOOKING: Record<'photo' | 'subject' | 'close' | 'parts', Step> = {
  photo: { from: 0, to: 0.08, seconds: 0.6, text: 'Reading your photo' },
  subject: { from: 0.08, to: 0.3, seconds: 3, text: 'Finding the main one' },
  close: { from: 0.3, to: 0.45, seconds: 1, text: 'Looking closely' },
  parts: { from: 0.45, to: 0.98, seconds: 7, text: 'Looking for things to cut out' },
};
/** The same where the helper has no graphics card to work with (the owner's Snapdragon, 28 Dec): the last step is most of it. */
export const LOOKING_NO_CARD: Record<keyof typeof LOOKING, number> = { photo: 0.3, subject: 5, close: 1, parts: 22 };
const usual = (k: keyof typeof LOOKING): number => (getAiStatus().health?.device === 'cpu' ? LOOKING_NO_CARD[k] : LOOKING[k].seconds);

/** A part of the photo that can be cut out. */
export interface FoundPart {
  name: string;
  /** 0..255 at the size of `Found.small`: for the preview, for clicking and for the order on the card. */
  small: Uint8Array;
  /** Its outline as finely as it is known. */
  fine: () => Mask;
}

export interface Found {
  /** The photo as the card will have it (upright, at most 4000 px long), and its size. */
  file: File;
  width: number;
  height: number;
  small: { width: number; height: number; depth: Uint8Array | null };
  /** In the order they are cut out: the slider takes the first so many. */
  parts: FoundPart[];
  /** Found too, but not worth it by the scores: cut out only when they are pointed at. */
  rest: FoundPart[];
  /** How many a new card starts with. */
  start: number;
}

/** A picture of `c` values per pixel, `f` times smaller (averages). */
function smaller(from: ArrayLike<number>, W: number, f: number, w: number, h: number, c: number, of: number): Uint8Array {
  const out = new Uint8Array(w * h * of);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let k = 0; k < of; k++) {
        let s = 0;
        for (let v = 0; v < f; v++) for (let u = 0; u < f; u++) s += from[((y * f + v) * W + x * f + u) * c + k];
        out[(y * w + x) * of + k] = s / (f * f);
      }
  return out;
}

/** What the AI calls it, in words for a person: "child baby" is one thing with two names. */
export function plainName(name: string): string {
  if (name === 'subject') return 'Main one';
  const w = /gift box|teddy bear/.exec(name)?.[0] ?? name.split(' ')[0];
  return w ? w[0].toUpperCase() + w.slice(1) : 'Cut-out';
}

export async function findParts(picked: File, opts: { signal?: AbortSignal; longMm: number; onStep?: (s: Step) => void }): Promise<Found> {
  const { signal, onStep } = opts;
  const clock = stepClock(LOOKING, 'subject', undefined, usual), step = (k: keyof typeof LOOKING) => onStep?.(clock.next(k));
  step('photo');
  const blob = await preparePhoto(picked);
  const file = new File([blob], picked.name || `${photoName(picked.name)}.jpg`, { type: blob.type });
  const bmp = await createImageBitmap(blob);
  const { width, height } = bmp;
  try {
    const k = Math.min(1, LOOK_PX / Math.max(width, height));
    const c = new OffscreenCanvas(Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k)));
    const g = c.getContext('2d')!;
    // (what is see-through is paper)
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const look = await c.convertToBlob({ type: 'image/jpeg', quality: 0.93 });
    // (one after the other: both want the same graphics card)
    step('subject');
    const subjectPng = await matting(look, { signal }).catch((e: unknown) => {
      // (no helper at all: said at once, not after asking it again)
      if (signal?.aborted || (e instanceof AiError && e.kind === 'offline')) throw e;
      return null; // it only helps to choose
    });
    step('close');
    const { image_id } = await segmentPrepare(look, { signal });
    step('parts');
    const answer = await photoParts(image_id, { signal });
    clock.done();
    const W = answer.width, H = answer.height, f = Math.max(1, Math.round(Math.max(W, H) / SMALL_PX));
    const w = Math.max(1, Math.floor(W / f)), h = Math.max(1, Math.floor(H / f));
    const masks: Uint8Array[] = [];
    for (const p of answer.parts) masks.push((await b64PngToMask(p.mask, W, H)).data);
    const subject = subjectPng ? (await b64PngToMask(subjectPng, W, H)).data : null;
    const depth = answer.depth ? (await b64PngToMask(answer.depth, W, H)).data : null;
    const pc = new OffscreenCanvas(W, H), pg = pc.getContext('2d', { willReadFrequently: true })!;
    pg.drawImage(c, 0, 0, W, H);
    const rgb = smaller(pg.getImageData(0, 0, W, H).data, W, f, w, h, 4, 3);
    const shrink = (m: Uint8Array) => smaller(m, W, f, w, h, 1, 1);
    const given: PhotoPart[] = answer.parts.map((p, i) => ({ mask: shrink(masks[i]), name: p.name, named: p.named, iou: p.iou }));
    const ranked = rankParts({ width: w, height: h, rgb, subject: subject && shrink(subject), longMm: opts.longMm }, given);

    const fineOf = (i: number) => (): Mask => {
      const m: Mask = { width: W, height: H, data: new Uint8Array(W * H) };
      if (i < masks.length) m.data.set(masks[i]);
      else {
        // made of the subject: its fine outline, only where this piece of it is
        const near = ranked.parts[i].mask;
        for (let y = 0; y < H; y++)
          for (let x = 0; x < W; x++) {
            const sx = Math.min(w - 1, Math.floor(x / f)), sy = Math.min(h - 1, Math.floor(y / f));
            let on = false;
            for (let v = -1; v <= 1 && !on; v++) for (let u = -1; u <= 1; u++) if (sx + u >= 0 && sx + u < w && sy + v >= 0 && sy + v < h && near[(sy + v) * w + sx + u] > 127) on = true;
            if (on) m.data[y * W + x] = subject![y * W + x];
          }
      }
      keepLargest(m, SCRAP);
      return m;
    };
    const part = (i: number): FoundPart => {
      const small: Mask = { width: w, height: h, data: ranked.parts[i].mask.slice() };
      keepLargest(small, SCRAP);
      return { name: plainName(ranked.parts[i].name), small: small.data, fine: fineOf(i) };
    };
    const taken = new Set(ranked.order.map((p) => p.i));
    return {
      file, width, height,
      small: { width: w, height: h, depth: depth && shrink(depth) },
      parts: ranked.order.map((p) => part(p.i)),
      rest: ranked.parts.map((_, i) => i).filter((i) => !taken.has(i)).map(part),
      start: ranked.start,
    };
  } finally {
    bmp.close();
  }
}
