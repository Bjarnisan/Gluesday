/**
 * How much a card file may hold. A zip says in a few bytes how large its files get, and the browser has to find that much
 * memory before it can look at them: these limits are checked first, and are far above any card the program makes.
 */
const MB = 1024 ** 2;

export const MAX_FILES = 10_000;
/** Everything in the file together, unpacked. */
export const MAX_TOTAL_BYTES = 1024 * MB;
export const MAX_PROJECT_JSON_BYTES = 100 * MB;
/** A file this large that shrank this much is no picture and no card. Holds for each part, and for all of them together. */
export const RATIO_FROM_BYTES = 32 * MB;
export const MAX_RATIO = 100;
/** The renderer's own largest picture (render/Renderer.ts), and an area well above A5 at 600 dpi. */
export const MAX_CANVAS_SIDE = 8192;
export const MAX_CANVAS_AREA = 40_000_000;
/** Far above any printer; a card that says more is read as this. */
export const MAX_DPI = 2400;
/**
 * How deep the description of a card (and its saved history) may nest its objects and lists. The program's own go some ten levels
 * deep; a description nested thousands deep can be read, but no longer written or copied (the browser runs out of stack).
 */
export const MAX_JSON_DEPTH = 256;

/** Does JSON `text` nest objects and lists more than `max` deep? Counted without recursion; what stands in quotes does not count. */
export function nestedDeeperThan(text: string, max: number): boolean {
  let depth = 0;
  for (let i = 0, n = text.length; i < n; i++) {
    const c = text.charCodeAt(i);
    if (c === 0x22) {
      for (i++; i < n; i++) {
        const d = text.charCodeAt(i);
        if (d === 0x5c) i++;
        else if (d === 0x22) break;
      }
    } else if (c === 0x7b || c === 0x5b) {
      if (++depth > max) return true;
    } else if (c === 0x7d || c === 0x5d) depth--;
  }
  return false;
}

/** A limit was passed; the message is for the person who opened the file. */
export class LimitError extends Error {
  /** `growth`: it shrank too much, not that it is too large (packProject can then store it as it is). */
  constructor(message: string, readonly growth = false) {
    super(message);
  }
}

const size = (n: number) => (n >= 1024 * MB ? `${(n / (1024 * MB)).toFixed(1)} GB` : `${Math.ceil(n / MB)} MB`);

/** Counts what is about to be unpacked from a card file of `fileBytes`. Throws LimitError. */
export function fileLimits(fileBytes: number): { entry(): void; inflate(f: { size: number; originalSize: number }, isProjectJson: boolean): void } {
  let files = 0, total = 0;
  return {
    entry() {
      if (++files > MAX_FILES) throw new LimitError(`This file cannot be opened: it holds more than ${MAX_FILES} separate files, and a card never does.`);
    },
    inflate(f, isProjectJson) {
      total += f.originalSize;
      if (isProjectJson && f.originalSize > MAX_PROJECT_JSON_BYTES) throw new LimitError(`This card is too large to open: its description alone is ${size(f.originalSize)} (at most ${size(MAX_PROJECT_JSON_BYTES)}).`);
      if (total > MAX_TOTAL_BYTES) throw new LimitError(`This card is too large to open: unpacked it takes more than ${size(MAX_TOTAL_BYTES)}.`);
      if (f.originalSize > RATIO_FROM_BYTES && f.originalSize > f.size * MAX_RATIO) throw new LimitError(`This file cannot be opened: a part of it would grow from ${size(f.size)} to ${size(f.originalSize)}, which is no picture.`, true);
      if (total > RATIO_FROM_BYTES && total > fileBytes * MAX_RATIO) throw new LimitError(`This file cannot be opened: it would grow from ${size(fileBytes)} to more than ${size(total)}, and a card never does.`, true);
    },
  };
}

/** Why pictures and other files of this number and weight cannot be opened again as one card file; null = they can. */
export function tooHeavy(files: number, bytes: number): string | null {
  const limit = fileLimits(bytes);
  try {
    for (let i = 0; i < files; i++) limit.entry();
    limit.inflate({ size: bytes, originalSize: bytes }, false);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** Why a card of this size cannot be opened; null = it can. */
export function canvasTooLarge(widthPx: number, heightPx: number): string | null {
  if (widthPx <= MAX_CANVAS_SIDE && heightPx <= MAX_CANVAS_SIDE && widthPx * heightPx <= MAX_CANVAS_AREA) return null;
  return `This card is too large to open: ${Math.round(widthPx)} by ${Math.round(heightPx)} pixels. A card can be at most ${MAX_CANVAS_SIDE} pixels wide or high, and ${MAX_CANVAS_AREA / 1e6} million pixels in all.`;
}
