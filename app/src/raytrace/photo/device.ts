/**
 * What the photo is taken with, from the card's Camera settings: a phone unless something else was chosen there. A 2000s digicam has few
 * dots, a small soft lens, more noise and heavy JPEG, and its flash (a phone's too) sits right beside the lens: hard short shadows on the
 * far side of every piece, and a bright spot on what shines. The other looks (film, video, scanner) are made of flat pictures, not here.
 */
import type { CompactMp, Project } from '../../model/types';
import { renderedCapture } from '../../render/capture/caps';
import type { RtCamera, RtLight, V3 } from '../scene';

export interface Device {
  /** The most dots along the long side. */
  long: number;
  /** Softness of the lens: spread, in dots of a picture that is 1200 long. */
  soft: number;
  /** Times the grain of a phone. */
  noise: number;
  /** Its sharpening, times a phone's: the fine one and the wider one round every clear edge (wgsl.ts EDGE, HALO). */
  edge: number;
  halo: number;
  /** Of the grain, how much each colour has by itself. */
  colour: number;
  /** How much more a strong colour gets near the top, where a small sensor is full: red paper by a window is at 255 in 14 to 31 % of a real photo. */
  full: number;
  /** Blur away from the sharp plane, times and plus (a share of the long side, camera.ts blur). */
  deep: number;
  open: number;
  /** Light lost in the corners. */
  corner: number;
  /** 0..1, as browsers count it. */
  jpeg: number;
}

const PHONE: Device = { long: Infinity, soft: 0.25, noise: 1, edge: 1, halo: 1, colour: 0.4, full: 0.09, deep: 1, open: 0, corner: 0.12, jpeg: 0.93 };
const LONG: Record<CompactMp, number> = { 0.3: 640, 1: 1152, 2: 1632, 5: 2592 };

/** (Edges of the same kind of camera in references 19, 10 to 90 % at 1200 dots long: 1.4 to 3.4 dots, a phone 1.2 to 1.6; the pocket
 *  camera of the preschool cane 7. `lens` 0.3 is in the middle of the first, 1 near the last. Sharpening, grain and full: measured in photos by
 *  three phones and two pocket cameras; the good camera could not be measured and stays as it was.) */
export function deviceOf(p: Pick<Project, 'finish'>): Device {
  const c = renderedCapture(p);
  if (c.mode === 'phone') return { ...PHONE, noise: 1 + c.phone.lowLight, corner: 0.08 + 0.4 * c.phone.vignette };
  if (c.mode !== 'camera') return PHONE;
  const { body, lens, noise, vignette, depthOfField, megapixels, jpeg } = c.camera;
  if (body === 'dslr') return { ...PHONE, edge: 0.6, full: 0, noise: 0.6 + 2 * noise, open: 0.008 * depthOfField, corner: 0.04 + 0.4 * vignette, jpeg: 0.95 };
  return { long: LONG[megapixels], soft: 0.4 + 1.4 * lens, noise: 1 + 3 * noise, edge: 0, halo: 0, colour: 0.75, full: 0, deep: 0.5, open: 0, corner: 0.05 + 0.4 * vignette, jpeg: 0.92 - 0.5 * jpeg };
}

/** What is held in the hands of whoever takes the photo (person/). "Modern camera" is a phone: what a card on a table is photographed with, and the one thing a shadow is known by. */
export function heldOf(p: Pick<Project, 'finish'>): 'phone' | 'compact' {
  const c = renderedCapture(p);
  return c.mode === 'camera' && c.camera.body === 'compact' ? 'compact' : 'phone';
}

/** The flash is where the camera is: `up` mm above the lens (or just where it is said to be). What a white sheet at `mid` shows of it stays the same (`flat` tells how much). */
export function flashAt(l: RtLight, camera: RtCamera, mid: V3, up: number | V3, flat: (l: RtLight, p: V3) => number): void {
  const before = flat(l, mid), unit = (v: V3): V3 => v.map((x) => x / Math.hypot(...v)) as V3, u = unit(camera.right), v = unit(camera.down).map((x) => -x) as V3;
  l.center = typeof up === 'number' ? (camera.eye.map((x, i) => x + v[i] * up) as V3) : up;
  const d = Math.hypot(...l.center.map((x, i) => x - mid[i]));
  l.dir = unit(l.center.map((x, i) => mid[i] - x) as V3);
  // (a flash tube with its window is about 12 by 8 mm; never so near that it is a point)
  l.u = u.map((x) => x * Math.max(6, 0.012 * d)) as V3;
  l.v = v.map((x) => x * Math.max(4, 0.008 * d)) as V3;
  const k = before / Math.max(1e-12, flat(l, mid));
  l.radiance = l.radiance.map((x) => x * k) as V3;
}
