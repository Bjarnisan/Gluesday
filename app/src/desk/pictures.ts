/**
 * The last picture of a deleted piece, taken from its moving picture, so that the scrap looks exactly as the piece did when it
 * landed (embossing, ink, colour). Kept in memory only, never in the project: after reopening, or when it has been pushed out
 * by newer ones, the desk paints the scrap from its outline and paper instead.
 */
export interface ScrapPicture {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  /** The picture's size; the piece's middle is its middle. */
  wMm: number;
  hMm: number;
  /** How the piece was turned on the card when the picture was taken, radians. */
  turn: number;
}

/** Most pixels kept (about 48 MB). */
const MOST_PX = 12_000_000;

const kept = new Map<string, ScrapPicture>();
let px = 0;

const sizeOf = (p: ScrapPicture): number => p.canvas.width * p.canvas.height;

export function keepPicture(key: string, picture: ScrapPicture): void {
  const old = kept.get(key);
  if (old) px -= sizeOf(old);
  kept.delete(key);
  kept.set(key, picture);
  px += sizeOf(picture);
  for (const [k, p] of kept) {
    if (px <= MOST_PX || k === key) break;
    kept.delete(k);
    px -= sizeOf(p);
  }
}

export const pictureOf = (key: string): ScrapPicture | undefined => kept.get(key);
