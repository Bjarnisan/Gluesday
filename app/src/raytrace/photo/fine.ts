/**
 * The very best photo: four times as many dots each way as the quick one, through a lens as sharp as they are, so that single fibres show
 * when one looks close. That is far more picture than fits in the graphics card at once. So the whole picture is taken quickly first
 * (that is what one sees meanwhile, and what is kept when it is stopped early), and then it is taken again part by part, from the
 * middle of the card outwards, each part as fine as it will be. The parts overlap by as much as the noise filter looks around itself.
 */
import type { PixelImage } from '../../engine/renderModes';
import type { RtCamera, RtScene, V3 } from '../scene';
import type { RayTracer } from '../tracer';
import { partOf } from './camera';
import { develop, type PhotoHooks } from './take';

/** Dots of the whole picture for one dot of the first, quick one; and the light samples for a dot of that. */
export const FINER = 4, FIRST_SAMPLES = 200;
/** No part is wider or higher than this, dots (with all its buffers it then takes less memory than the whole picture of "Good"). */
export const MOST = 2160;
/** Dots around a part that are worked out and thrown away: the filter reaches 62, the sharpening 14. */
export const AROUND = 72;
/** Of the samples, for a part with nothing of the card in it: bare table is looked at less, and has less in it to see. */
export const TABLE_SHARE = 0.45, TABLE_COST = 0.25;
/** When more of the parts than this have the card in them (somebody zoomed in), each gets fewer samples: the photo takes no longer than one of a card on its table. */
export const CARD_SHARE = 0.75;
/** Of the opening of the lens: the card is sharp from its near end to its far one, as from any phone. */
export const OPENING = 0.3;
/** How soft this lens is, dots of the picture. */
export const SOFT = 0.45;
/** Its sharpening: the outline that a phone draws along every edge is a third as strong. */
export const HALO = 0.3;

export interface Part {
  /** What is worked out, in dots of the whole picture. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** What of it is used. */
  use: { x: number; y: number; width: number; height: number };
  samples: number;
  /** The time that a sample of a dot takes, 1 = on the card. */
  cost: number;
}

/** Cuts the picture. All parts are equally large. `card`: where the card is in it, dots (x0, y0, x1, y1). */
export function partsOf(width: number, height: number, samples: number, card: readonly number[], most = MOST): Part[] {
  const cols = Math.ceil(width / (most - 2 * AROUND)), rows = Math.ceil(height / (most - 2 * AROUND)), out: (Part & { far: number })[] = [];
  const w = Math.min(width, Math.ceil(width / cols) + 2 * AROUND), h = Math.min(height, Math.ceil(height / rows) + 2 * AROUND), mid = [(card[0] + card[2]) / 2, (card[1] + card[3]) / 2];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x0 = Math.floor((width * c) / cols), x1 = Math.floor((width * (c + 1)) / cols), y0 = Math.floor((height * r) / rows), y1 = Math.floor((height * (r + 1)) / rows);
    const on = x0 < card[2] && x1 > card[0] && y0 < card[3] && y1 > card[1];
    out.push({
      x: Math.min(width - w, Math.max(0, x0 - AROUND)), y: Math.min(height - h, Math.max(0, y0 - AROUND)), width: w, height: h,
      use: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
      samples: Math.max(1, Math.round(on ? samples : samples * TABLE_SHARE)), cost: on ? 1 : TABLE_COST,
      far: Math.hypot((x0 + x1) / 2 - mid[0], (y0 + y1) / 2 - mid[1]) + (on ? 0 : width + height),
    });
  }
  const less = Math.min(1, (CARD_SHARE * out.length) / Math.max(1, out.filter((p) => p.far < width + height).length));
  for (const p of out) p.samples = Math.max(1, Math.round(p.samples * less));
  return out.sort((a, b) => a.far - b.far).map(({ far: _, ...p }) => p);
}

/**
 * A picture too large for one binding of the graphics card here (fit.ts pictureFits) in two halves along its long side, each with what the filter
 * needs around it, and every dot with all its samples: as the whole picture, only in two goes.
 */
export function twoParts(width: number, height: number, samples: number): Part[] {
  const tall = height >= width, n = tall ? height : width, cut = Math.floor(n / 2), a = Math.min(n, cut + AROUND), b = Math.max(0, cut - AROUND);
  const of = (from: number, size: number, use: number, used: number): Part => tall
    ? { x: 0, y: from, width, height: size, use: { x: 0, y: use, width, height: used }, samples, cost: 1 }
    : { x: from, y: 0, width: size, height, use: { x: use, y: 0, width: used, height }, samples, cost: 1 };
  return [of(0, a, 0, cut), of(b, n - b, cut, n - cut)];
}

/** Where these points of the scene are in the picture, dots, as x0, y0, x1, y1. All of it, when one of them is behind the camera. */
export function boxOf(points: readonly V3[], cam: RtCamera, width: number, height: number): [number, number, number, number] {
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of points) {
    const d = p.map((v, k) => v - cam.eye[k]), dot = (v: readonly number[]): number => d[0] * v[0] + d[1] * v[1] + d[2] * v[2], far = dot(cam.forward);
    if (far <= 1e-6) return [0, 0, width, height];
    const at = (v: readonly number[], n: number): number => (dot(v) / far / (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) + 1) * 0.5 * n, x = at(cam.right, width), y = at(cam.down, height);
    box[0] = Math.min(box[0], x), box[1] = Math.min(box[1], y), box[2] = Math.max(box[2], x), box[3] = Math.max(box[3], y);
  }
  return box;
}

/** Dots times samples of all of it, those of the bare table for as much as they take: what the time goes by. */
export const workOf = (first: { width: number; height: number }, parts: readonly Part[]): number => first.width * first.height * FIRST_SAMPLES + parts.reduce((n, p) => n + p.width * p.height * p.samples * p.cost, 0);

/** The dots of `from` that are used go into the whole picture. */
export function putInto(whole: PixelImage, p: Part, from: PixelImage): void {
  const { x, y, width, height } = p.use, dx = x - p.x, dy = y - p.y;
  for (let r = 0; r < height; r++) {
    const at = 4 * ((r + dy) * from.width + dx);
    whole.data.set(from.data.subarray(at, at + 4 * width), 4 * ((y + r) * whole.width + x));
  }
}

/** Makes the dots x0..x1, y0..y1 of `small` anew from the large picture: the mean of what is under each. */
export function shrinkInto(small: PixelImage, large: PixelImage, area: { x: number; y: number; width: number; height: number } = { x: 0, y: 0, width: large.width, height: large.height }): void {
  const kx = large.width / small.width, ky = large.height / small.height;
  // (only dots that lie in the area whole)
  const x0 = Math.ceil(area.x / kx - 1e-6), x1 = Math.floor((area.x + area.width) / kx + 1e-6), y0 = Math.ceil(area.y / ky - 1e-6), y1 = Math.floor((area.y + area.height) / ky + 1e-6);
  for (let y = y0; y < y1; y++) {
    const a = Math.floor(y * ky + 1e-6), b = Math.max(a + 1, Math.floor((y + 1) * ky + 1e-6));
    for (let x = x0; x < x1; x++) {
      const c = Math.floor(x * kx + 1e-6), d = Math.max(c + 1, Math.floor((x + 1) * kx + 1e-6)), n = (b - a) * (d - c);
      let r = 0, g = 0, l = 0;
      for (let v = a; v < b; v++) for (let u = c, i = 4 * (v * large.width + c); u < d; u++, i += 4) (r += large.data[i]), (g += large.data[i + 1]), (l += large.data[i + 2]);
      const i = 4 * (y * small.width + x);
      small.data[i] = r / n + 0.5;
      small.data[i + 1] = g / n + 0.5;
      small.data[i + 2] = l / n + 0.5;
      small.data[i + 3] = 255;
    }
  }
}

/** How many times smaller handy() is. */
export const handyBy = (width: number, height: number, most = 3000): number => Math.ceil(Math.max(width, height) / most);
/** The picture itself, or one of a half or a third of its size: for a window, and for whatever works on a whole picture at once. */
export function handy(px: PixelImage): PixelImage {
  const by = handyBy(px.width, px.height);
  if (by <= 1) return px;
  const width = Math.floor(px.width / by), height = Math.floor(px.height / by), small = { width, height, data: new Uint8Array(width * height * 4) };
  shrinkInto(small, px);
  return small;
}

export interface Whole {
  width: number;
  height: number;
  camera: RtCamera;
  view: RtScene['view'];
  /** The size of the quick one. */
  first: { width: number; height: number };
  parts: readonly Part[];
  /** How dark the corners are. */
  corner: number;
  /** How soft the lens is for the parts, dots. */
  soft: number;
  /** The parts look as the whole picture would have (twoParts): not finer, the halo as it is. */
  same?: boolean;
}

/** `t` holds the scene and looks at the whole of it, as large as the quick picture. Stopped early, the quick picture is what one gets, with all parts in it that were ready. */
export async function takeInParts(t: RayTracer, of: Whole, on: PhotoHooks, again: (lost: RayTracer) => Promise<RayTracer>): Promise<PixelImage> {
  const { width, height, first, parts } = of, total = workOf(first, parts), began = performance.now();
  let done = 0;
  const anew = async (lost: RayTracer): Promise<RayTracer> => (t = await again(lost));
  const hooks = (dots: number): PhotoHooks => ({
    signal: on.signal,
    enough: on.enough,
    progress: (p) => {
      const work = done + dots * p.samples;
      // (by the clock, once there is something to go by: it knows of the filter and of what else runs on this computer)
      on.progress?.({ samples: work, of: total, leftMs: p.leftMs === null && !done ? null : work > 0.04 * total ? ((performance.now() - began) * (total - work)) / work : (total - work) / p.speed, speed: p.speed });
    },
  });
  const small = await develop(t, FIRST_SAMPLES, { ...hooks(first.width * first.height), look: on.look }, of.corner, anew);
  if (on.enough?.()) return small;
  await on.look?.(small);
  done = first.width * first.height * FIRST_SAMPLES;
  const black = t.black, [fine, halo, ...rest] = t.finish, whole: PixelImage = { width, height, data: new Uint8Array(width * height * 4) };
  for (const p of parts) {
    Object.assign(t, of.same ? { soft: of.soft, black, whole: [width, height, p.x, p.y] } : { fine: true, soft: of.soft, finish: [fine, halo * HALO, ...rest], black, whole: [width, height, p.x, p.y] });
    t.setView(of.view, p.width, p.height, partOf(of.camera, width, height, p));
    const px = await develop(t, p.samples, hooks(p.width * p.height * p.cost), of.corner, anew, false);
    if (on.enough?.()) return small;
    putInto(whole, p, px);
    shrinkInto(small, whole, p.use);
    done += p.width * p.height * p.samples * p.cost;
    await on.look?.({ ...small });
  }
  return whole;
}
