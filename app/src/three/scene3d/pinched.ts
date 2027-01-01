/**
 * A crease or pucker (sheet/pinch.ts) in the meshes of 3D paper and Ray traced: the paper itself stands up there, the triangles are fine along
 * the ridge, and the card's picture gets the broken fibres (a piece's picture has them already, build/pinchPiece.ts). The light comes by itself.
 */
import type { SheetMaterial } from './types';
import { fibreColour, type PinchShape } from '../../sheet/pinch';

type Picture = NonNullable<SheetMaterial['albedo']>;

/** What a sheet's own dents are to the mesh (three/scene3d/photo.ts Kept), in sheet mm with v up. */
export interface Dented<C> {
  key: string;
  z(u: number, v: number): number;
  near(u: number, v: number): boolean;
  mm: number;
  creases: C;
}

/** The mesh along a ridge, mm. */
export const FINE_MM = 0.4;

/** The dents a sheet has (or none), with its creases added. `marks`: sheet mm with y down. */
export function withMarks<C>(own: Dented<C> | null | undefined, marks: PinchShape | null | undefined): Dented<C | null> | null | undefined {
  if (!marks) return own;
  return {
    key: `${own?.key ?? ''}|pinched`,
    // (it rests on its deepest valley, if it has any: nothing of it goes down into the table)
    z: own ? (u, v) => own.z(u, v) + marks.z(u, -v) + marks.deep : (u, v) => marks.z(u, -v) + marks.deep,
    near: own ? (u, v) => own.near(u, v) || marks.near(u, -v) : (u, v) => marks.near(u, -v),
    mm: Math.min(own?.mm ?? FINE_MM, FINE_MM),
    creases: own?.creases ?? null,
  };
}

/** The fibres painted over pixels that lie at `at` (card mm, y down). Only what `marks` touches is looked at. */
function paint(data: Uint8ClampedArray, w: number, h: number, at: (i: number, j: number) => [number, number], back: (x: number, y: number) => [number, number], marks: PinchShape): void {
  const [x0, y0, x1, y1] = marks.box, [i0, j0] = back(x0, y0), [i1, j1] = back(x1, y1);
  for (let j = Math.max(0, Math.floor(j0)); j < Math.min(h, Math.ceil(j1)); j++)
    for (let i = Math.max(0, Math.floor(i0)); i < Math.min(w, Math.ceil(i1)); i++) {
      const [x, y] = at(i, j);
      if (!marks.near(x, y)) continue;
      const line = marks.line(x, y);
      if (!line) continue;
      const q = 4 * (j * w + i), to = fibreColour(data[q], data[q + 1], data[q + 2]);
      for (let c = 0; c < 3; c++) data[q + c] += (to[c] - data[q + c]) * line;
    }
}

/** Texels a mm of a card's picture: the broken line is a quarter of a millimetre wide. */
const PX_MM = 8;

/** A plain card of W x H mm in `colour` with its fibres. */
export function cardPicture(W: number, H: number, colour: string, marks: PinchShape, had?: Picture | null): Picture {
  if (had && 'data' in had) {
    const data = new Uint8ClampedArray(had.data as Uint8ClampedArray), w = had.width, h = had.height;
    paint(data, w, h, (i, j) => [((i + 0.5) * W) / w, ((j + 0.5) * H) / h], (x, y) => [(x * w) / W, (y * h) / H], marks);
    return { width: w, height: h, data } as Picture;
  }
  const k = Math.min(PX_MM, Math.sqrt(4e6 / (W * H))), w = Math.round(W * k), h = Math.round(H * k);
  const data = new Uint8ClampedArray(w * h * 4), rgb = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) || 0);
  for (let q = 0; q < data.length; q += 4) (data[q] = rgb[0]), (data[q + 1] = rgb[1]), (data[q + 2] = rgb[2]), (data[q + 3] = 255);
  paint(data, w, h, (i, j) => [((i + 0.5) * W) / w, ((j + 0.5) * H) / h], (x, y) => [(x * w) / W, (y * h) / H], marks);
  return { width: w, height: h, data } as Picture;
}

/** A card's printed picture with the fibres on it. `offset`, `scale`: how card uv (0..1) lies on the picture (SheetMaterial.picture). */
export function printedPicture(image: CanvasImageSource & { width: number; height: number }, offset: readonly number[], scale: readonly number[], W: number, H: number, marks: PinchShape): ImageBitmap | null {
  if (typeof OffscreenCanvas !== 'function') return null;
  const w = image.width, h = image.height, canvas = new OffscreenCanvas(w, h), g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(image, 0, 0);
  const pic = g.getImageData(0, 0, w, h);
  paint(pic.data, w, h,
    (i, j) => [(((i + 0.5) / w - offset[0]) / scale[0]) * W, (((j + 0.5) / h - offset[1]) / scale[1]) * H],
    (x, y) => [((x / W) * scale[0] + offset[0]) * w, ((y / H) * scale[1] + offset[1]) * h], marks);
  g.putImageData(pic, 0, 0);
  return canvas.transferToImageBitmap();
}
