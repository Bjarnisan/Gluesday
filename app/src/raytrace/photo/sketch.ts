/**
 * What a photo is going to show, at once: the card as the program draws it, seen from where the camera will be, on a plain table. It
 * stands in the frame until the first traced picture is there, a few seconds later.
 */
import { engine } from '../../engine/Engine';
import type { PixelImage } from '../../engine/renderModes';
import { reachOf } from '../../model/cardShapes';
import type { Project } from '../../model/types';
import { layoutOf } from '../../render/capture/caps';
import { computeLight } from '../../render/light';
import { hexToRgb } from '../../render/util';
import { matSdf, type WorkMat } from '../../render/workSurface';
import { aim, type PhotoAngle } from './camera';
import { placeLamps } from './light';

/** Mean colour of each table (the one a mat lies on is wood). */
const TABLE: Record<string, string> = { wood: '#8a6343', 'dark-wood': '#452d22', 'grey-paper': '#898886', linen: '#b9ad98', 'kraft-desk': '#a98357', felt: '#7a2c30', none: '#8a6343' };

/** The card alone, about `long` pixels high or wide; see-through beside a card with a shape. `rect`: what of the table it shows, mm. */
export async function flatCard(p: Project, long: number): Promise<PixelImage & { rect: [number, number, number, number] }> {
  const flat = { ...engine.asDrawn(p), finish: { ...p.finish, mode: 'clean', capture: undefined, vignette: 0, grain: 0, showSurface: false } as Project['finish'] };
  const b = await createImageBitmap(await engine.exportPng(Math.min(1, long / Math.max(p.canvas.widthPx, p.canvas.heightPx)), 'preview', flat));
  const x = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true })!;
  x.drawImage(b, 0, 0);
  const mm = p.canvas.dpi / 25.4, { width, height } = b;
  b.close(); // (it lies in the graphics card's memory until then)
  return { width, height, data: new Uint8Array(x.getImageData(0, 0, width, height).data.buffer), rect: [...layoutOf(flat).frameRect].map((v) => v / mm) as [number, number, number, number] };
}

/** Which way the light comes from, as in the photo. */
export function lightFrom(p: Project): readonly number[] {
  const mm = 25.4 / p.canvas.dpi;
  return placeLamps(computeLight(p, { cardThickMm: 0.3 }).rig!, [(p.canvas.widthPx * mm) / 2, (p.canvas.heightPx * mm) / 2, 0.3]).key?.dir ?? [-0.6, -0.4, 0.7];
}

/** `card` seen from `angle`, in a picture of w x h pixels. */
export function sketch(p: Project, card: PixelImage & { rect?: readonly [number, number, number, number] }, angle: PhotoAngle, size: { width: number; height: number }, mat: WorkMat): PixelImage {
  const { width: W, height: H } = size, mm = 25.4 / p.canvas.dpi, w = p.canvas.widthPx * mm, h = p.canvas.heightPx * mm;
  const key = lightFrom(p);
  const { eye, forward: f, right: r, down: d } = aim(angle, w, h, 0.3, W / H, key[0], undefined, reachOf(p)), [cx0, cy0, cx1, cy1] = card.rect ?? [0, 0, w, h];
  const table = hexToRgb(TABLE[p.background.surface] ?? TABLE.wood).map((v) => v * 255), out = new Uint8Array(W * H * 4);
  const green = p.background.surface === 'cutting-mat' ? mat.colour.map((v) => v * 255) : null;
  // (a soft shadow on the side away from the light)
  const sx = -key[0] * 2.5, sy = -key[1] * 2.5, soft = 5;
  for (let j = 0, o = 0; j < H; j++) for (let i = 0; i < W; i++, o += 4) {
    const a = ((i + 0.5) / W) * 2 - 1, b = ((j + 0.5) / H) * 2 - 1, z = f[2] + r[2] * a + d[2] * b, t = z < -1e-4 ? -eye[2] / z : 1e5;
    const x = eye[0] + (f[0] + r[0] * a + d[0] * b) * t, y = eye[1] + (f[1] + r[1] * a + d[1] * b) * t;
    out[o + 3] = 255;
    let clear = 1;
    if (x >= cx0 && y >= cy0 && x < cx1 && y < cy1) {
      const u = Math.min(card.width - 1.001, Math.max(0, ((x - cx0) / (cx1 - cx0)) * card.width - 0.5)), v = Math.min(card.height - 1.001, Math.max(0, ((y - cy0) / (cy1 - cy0)) * card.height - 0.5));
      const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0, at = 4 * (y0 * card.width + x0), below = at + 4 * card.width;
      for (let c = 0; c < 3; c++) out[o + c] = (card.data[at + c] * (1 - fx) + card.data[at + 4 + c] * fx) * (1 - fy) + (card.data[below + c] * (1 - fx) + card.data[below + 4 + c] * fx) * fy;
      clear = 1 - card.data[at + 3] / 255;
      if (!clear) continue;
    }
    const under = green && matSdf({ mat }, { x, y }) < 0 ? green : table;
    const far = Math.hypot(Math.max(-(x - sx), x - sx - w, 0), Math.max(-(y - sy), y - sy - h, 0)), dark = 1 - 0.55 * Math.max(0, 1 - far / soft) ** 2;
    for (let c = 0; c < 3; c++) out[o + c] = out[o + c] * (1 - clear) + under[c] * dark * clear;
  }
  return { width: W, height: H, data: out };
}
