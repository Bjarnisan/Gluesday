/**
 * The fold of an open card, seen from inside (docs/research/PAPER_BENDING.md 3.2 and 5): one sheet with a soft valley.
 * The panels are never quite flat again, so each side shades over a few mm: the side turned to the lamp a little lighter,
 * the other darker. At the bottom lies a thin broken line of worn fibres. A sheet folds along a straight line only, so
 * a clumsy fold is not wavy: it is off centre and askew, pressed sharp in one stretch and left round in another, often
 * with a second, failed crease beside it at a small angle and a small buckle where the two meet.
 * The geometry is pure (the 3D view can read it too); `drawFold` paints it on the finished spread.
 */
import type { FoldKind } from '../../model/pages';
import { foldShape, hash, noise, type FoldShape } from '../../model/foldShape';
import type { Project } from '../../model/types';

export { foldShape, type FoldShape };

/** How much lighter (+) or darker (-) the paper is `d` mm from the bottom of the valley; `lamp` = -1..1, + when the lamp stands on the d > 0 side. */
export function valleyShade(d: number, lamp: number, soft = 1): number {
  // the panel on the far side of the lamp faces it
  const side = -Math.sign(d) * lamp;
  const reach = Math.tanh(Math.abs(d) / (0.7 * soft)) * Math.exp(-Math.abs(d) / (4.5 * soft));
  const panels = (side * reach * (side > 0 ? 0.05 : 0.1)) / Math.sqrt(soft);
  // the bottom of the valley sees less of the room
  return panels - (0.045 / soft) * Math.exp(-(d * d) / (2 * (1.3 * soft) ** 2));
}

/** The worn fibres: how much lighter or darker at `d` mm from the fold, `t` mm along it. Broken, and never one width. */
export function fibreShade(d: number, t: number, shape: FoldShape): number {
  const s = shape.seed;
  const present = noise(t / 4.3, s + 11) * 0.7 + noise(t / 0.9, s + 12) * 0.3;
  if (present < 0.42) return 0;
  const centre = (noise(t / 1.7, s + 13) - 0.5) * 0.1;
  const width = 0.07 + 0.13 * noise(t / 2.9, s + 14);
  const core = Math.exp(-((d - centre) ** 2) / (2 * width * width));
  if (core < 0.02) return 0;
  const fibre = hash(Math.floor(t / 0.34), Math.floor(d / 0.12), s + 15);
  const tone = noise(t / 6.1, s + 16) < 0.45 ? 0.05 : -0.09;
  return core * tone * (0.35 + 1.3 * fibre) * Math.min(1, (present - 0.42) * 5) * shape.wear;
}

/** All of the fold at `d` mm across from the middle of the sheet and `t` mm along it: the factor on the paper's colour. */
export function foldShade(d: number, t: number, lamp: number, shape: FoldShape): number {
  const soft = shape.soft(t);
  const from = d - shape.at(t);
  // a stretch nobody pressed breaks no fibres
  let k = 1 + valleyShade(from, lamp, soft * shape.width) + fibreShade(from, t, shape) * Math.max(0, 2 - soft);
  const two = shape.second;
  if (!two) return k;
  const run = (t - two.meet) * two.dir;
  if (run > 0 && run < two.length) {
    const d2 = from - two.slope * run * two.dir;
    const fade = Math.min(1, (two.length - run) / 20) * Math.min(1, run / 3);
    k += fade * (0.8 * valleyShade(d2, lamp, 0.6) + 0.8 * fibreShade(d2, t + 500, shape) - 0.045 * Math.exp(-(d2 * d2) / 0.18));
  }
  // the buckle: the paper caught between the two lines stands up in a small blister
  const u = (t - two.meet - 11 * two.dir) / 8;
  const v = (from - (two.slope * 11) / 2) / 1.3;
  k -= 0.055 * lamp * v * Math.exp(-(u * u + v * v) / 2);
  return k;
}

/** Paints the fold across the middle of a finished spread (`side`: left and right page; `top`: upper and lower). */
export function drawFold(g: OffscreenCanvasRenderingContext2D, kind: FoldKind, p: Project, pxPerMm: number): void {
  const { width: W, height: H } = g.canvas;
  const side = kind === 'side';
  const shape = foldShape(p);
  const az = (p.lighting.azimuthDeg * Math.PI) / 180;
  // towards the lamp in picture coordinates (y down), across the fold
  const lamp = Math.max(-1, Math.min(1, (side ? Math.cos(az) : -Math.sin(az)) * 1.6));
  const length = side ? H : W;
  const middle = (side ? W : H) / 2;
  const half = Math.ceil(70 * pxPerMm); // (a soft stretch reaches far)
  const from = Math.max(0, Math.round(middle) - half);
  const across = Math.min(side ? W : H, Math.round(middle) + half) - from;
  const img = side ? g.getImageData(from, 0, across, H) : g.getImageData(0, from, W, across);
  const data = img.data;
  for (let i = 0; i < length; i++) {
    const t = (i - length / 2) / pxPerMm;
    for (let j = 0; j < across; j++) {
      const k = foldShade((from + j + 0.5 - middle) / pxPerMm, t, lamp, shape);
      const o = 4 * (side ? i * across + j : j * W + i);
      data[o] = data[o] * k;
      data[o + 1] = data[o + 1] * k;
      data[o + 2] = data[o + 2] * k;
    }
  }
  g.putImageData(img, side ? from : 0, side ? 0 : from);
}
