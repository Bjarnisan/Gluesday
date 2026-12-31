/** Drawing a card with an outline of its own on paper: its picture, the colour that runs on past it, and the line to cut along. */
import { bounds, type Ring } from '../geometry/polygon';
import type { Film } from './film';
import { cutRings, filmOnWhite, runOn } from './outline';

/** At home: a thin dark line just outside the card, and white beside it, so that it shows on any colour (mm). */
const LINE_MM = 0.25, HALO_MM = 0.35;

export interface OnPaper {
  canvas: OffscreenCanvas;
  /** Where to cut, px of the canvas. */
  rings: Ring[];
}

export function trace(ctx: OffscreenCanvasRenderingContext2D, rings: readonly Ring[]): void {
  ctx.beginPath();
  for (const r of rings) {
    r.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }
}

/**
 * `img`: the card, see-through where it is not. The page is `padMm` larger on every side. `runMm`: so far the colours run on (0 = white
 * beside the card); `line`: with the line to cut along. `films`: what one sees through and that sticks out: cut out with the card;
 * `white`: the picture of the card on white paper, for their colour.
 */
export function onPaper(img: ImageBitmap, o: { pxPerMm: number; padMm: number; runMm: number; line: boolean; films?: readonly Film[]; white?: ImageBitmap | null }): OnPaper {
  const { pxPerMm: k } = o, pad = Math.round(o.padMm * k), { width, height } = img;
  const read = (of: ImageBitmap) => {
    const g = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(of, 0, 0);
    return { g, pixels: g.getImageData(0, 0, width, height) };
  };
  const { g: own, pixels } = read(img), film = !!o.films?.length && filmOnWhite(pixels, o.films, o.white && read(o.white).pixels);
  if (film) own.putImageData(new ImageData(pixels.data as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
  const rings = cutRings(pixels, k).map((r) => r.map(([x, y]): [number, number] => [x + pad, y + pad]));
  const canvas = new OffscreenCanvas(width + 2 * pad, height + 2 * pad), ctx = canvas.getContext('2d')!;
  if (o.runMm > 0) {
    const grown = runOn(pixels, pad, o.runMm, k);
    ctx.putImageData(new ImageData(grown.data as Uint8ClampedArray<ArrayBuffer>, grown.width, grown.height), 0, 0);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (o.line) {
    // twice the width, then the card on top: only the half outside it is left
    trace(ctx, rings);
    ctx.lineJoin = 'round';
    for (const [color, wide] of [['#ffffff', LINE_MM + HALO_MM], ['#333333', LINE_MM]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, 2 * wide * k);
      ctx.stroke();
    }
  }
  ctx.drawImage(film ? own.canvas : img, pad, pad);
  return { canvas, rings };
}

/** Only the part of the page that is used: what is cut out and `padMm` round it. (A wide page would be made smaller by the print window.) */
export function trimmed({ canvas, rings }: OnPaper, padMm: number, pxPerMm: number): OnPaper {
  if (!rings.length) return { canvas, rings };
  const b = bounds(rings), pad = padMm * pxPerMm;
  const x0 = Math.max(0, Math.floor(b.minX - pad)), y0 = Math.max(0, Math.floor(b.minY - pad));
  const x1 = Math.min(canvas.width, Math.ceil(b.maxX + pad)), y1 = Math.min(canvas.height, Math.ceil(b.maxY + pad));
  const part = new OffscreenCanvas(x1 - x0, y1 - y0);
  part.getContext('2d')!.drawImage(canvas, -x0, -y0);
  return { canvas: part, rings: rings.map((r) => r.map(([x, y]): [number, number] => [x - x0, y - y0])) };
}
