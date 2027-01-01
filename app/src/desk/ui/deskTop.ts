/**
 * Makes the desk for a tilted look (desk/top.ts): the flat scraps painted by the painter of the straight-down view in plain white light (the
 * 3D renderers bring their own), and the balls with the colours of what was crumpled.
 */
import { cornersOf, crumpledBodies, flatArea, isCrumpled, type Box, type Crumpled, type DeskTop, type Lying, type V3 } from '../top';
import type { DeskScene, DeskView } from '../types';
import { finish } from '../../util/steps';
import { backColour, DeskPaint2D, faceColour, rgbOf, toLin, type PictureSource } from './paint2d';

/** A handmade sheet: its picture and where it lies. */
export interface LyingSheet extends Lying {
  picture: CanvasImageSource;
}

const linear = (hex: string): V3 => rgbOf(hex).map(toLin) as V3;

/** The colours of the middle of a print, N x N; the paper's where nothing is printed. */
const N = 7;
function printColours(src: CanvasImageSource, [x, y, w, h]: readonly [number, number, number, number], paper: V3): V3[] | null {
  const g = new OffscreenCanvas(N, N).getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, x + 0.2 * w, y + 0.2 * h, 0.6 * w, 0.6 * h, 0, 0, N, N);
  const d = g.getImageData(0, 0, N, N).data, out: V3[] = [];
  for (let i = 0; i < d.length; i += 4) out.push(d[i + 3] > 128 ? ([d[i], d[i + 1], d[i + 2]].map((v) => toLin(v / 255)) as V3) : paper);
  return out;
}

/** sRGB of a colour times coverage, by both as bytes: what a texture that is read in linear light must hold. */
let times: Uint8Array | null = null;
function timesCoverage(): Uint8Array {
  if (times) return times;
  times = new Uint8Array(65536);
  for (let a = 0; a < 256; a++) for (let v = 0; v < 256; v++) {
    const l = (toLin(v / 255) * a) / 255;
    times[a * 256 + v] = Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055));
  }
  return times;
}

/** `light`: the direction of the desk's lamp (DeskView.light): the shadows of flat scraps are painted. Null: nothing lies there. */
export const makeDeskTop = (...a: Parameters<typeof deskTopSteps>): DeskTop | null => finish(deskTopSteps(...a));
/** The same in steps, a few scraps in each: with many of them on the table it takes more than half a second. */
export function* deskTopSteps(version: string, scene: DeskScene, sheets: readonly LyingSheet[], light: DeskView['light']['dir'], picture: PictureSource): Generator<void, DeskTop | null> {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const flat = scene.scraps.filter((s) => !isCrumpled(s));
  const area = flat.length || sheets.length ? flatArea(scene, sheets.map(cornersOf)) : null;
  const crumpled = scene.scraps.filter(isCrumpled).map((scrap): Crumpled => {
    const pic = scrap.paper.pic, src = pic && picture(pic.a);
    return { scrap, face: (src && printColours(src, pic.crop, linear(backColour(scrap.paper, scrap.part)))) || [linear(faceColour(scrap.paper, scrap.part))], back: linear(backColour(scrap.paper, scrap.part)) };
  });
  if (!area && !crumpled.length) return null;
  yield;
  const made = area && (yield* paintFlat({ ...scene, scraps: flat }, sheets, area, light, picture));
  yield;
  return { version, flat: made, ...crumpledBodies(crumpled) };
}

function* paintFlat(scene: DeskScene, sheets: readonly LyingSheet[], { rect, pxPerMm: k }: { rect: Box; pxPerMm: number }, dir: DeskView['light']['dir'], picture: PictureSource): Generator<void, DeskTop['flat']> {
  const width = Math.max(1, Math.round((rect[2] - rect[0]) * k)), height = Math.max(1, Math.round((rect[3] - rect[1]) * k));
  const canvas = new OffscreenCanvas(width, height);
  const painter = new DeskPaint2D(canvas as unknown as HTMLCanvasElement, picture);
  try {
    for (const _ of painter.steps(scene, { x: -rect[0] * k, y: -rect[1] * k, pxPerMm: k, width, height, dpr: 1, light: { dir, rgb: [1, 1, 1] }, keepOut: null }, canvas)) yield;
    const g = canvas.getContext('2d')!;
    const len = Math.min(2.2, 1 / Math.max(0.2, dir[2]));
    for (const s of sheets) {
      g.setTransform(1, 0, 0, 1, (s.x + s.w / 2 - rect[0]) * k, (s.y + s.h / 2 - rect[1]) * k);
      g.rotate(s.turn);
      g.shadowColor = 'rgba(11,8,5,0.5)';
      g.shadowBlur = 0.9 * k;
      g.shadowOffsetX = -dir[0] * len * 0.5 * k;
      g.shadowOffsetY = -dir[1] * len * 0.5 * k;
      g.drawImage(s.picture, (-s.w / 2) * k, (-s.h / 2) * k, s.w * k, s.h * k);
    }
    yield;
    const { data } = g.getImageData(0, 0, width, height);
    yield;
    const px = new Uint32Array(data.buffer), out = new Uint8Array(data.length), t = timesCoverage();
    for (let i = 0; i < px.length; i++) {
      if (i % 400_000 === 399_999) yield;
      if (!px[i]) continue;
      const j = 4 * i, a = data[j + 3], row = a * 256;
      out[j] = t[row + data[j]];
      out[j + 1] = t[row + data[j + 1]];
      out[j + 2] = t[row + data[j + 2]];
      out[j + 3] = a;
    }
    return { width, height, data: out, rect: [rect[0], rect[1], rect[0] + width / k, rect[1] + height / k] };
  } finally {
    painter.dispose();
  }
}
