/**
 * Puts a crease or a pucker (layer.pinches, sheet/pinch.ts) on a layer's built pieces. Standard sees it in the piece's picture: the light as a
 * lamp up to the left would find the two faces, and the broken fibres. 3D paper and Ray traced bend the paper itself (three/scene3d), so they
 * take the picture with the fibres only (BuiltPiece.plain): painted light on top of real light would be counted twice. Loaded only for such layers.
 */
import { fibreColour, pinchShape } from '../sheet/pinch';
import type { Pinches } from '../model/pinches';
import type { BuiltPiece } from './types';
import { finish } from '../util/steps';

export interface PinchOpts {
  pinches: Pinches;
  buildScale: number;
  /** Build px per mm. */
  pxPerMm: number;
  /** Changes with the creases (texture cache key). */
  tag: string;
}

/** Change of light per slope (mm per mm) towards the lamp. Real creases on flat paper: one face some 10 % lighter than the other. */
const LIGHT = 0.32;

export const pinchPieces = (pieces: BuiltPiece[], o: PinchOpts): BuiltPiece[] => finish(pinchSteps(pieces, o));

/** The same in steps, for the page's thread: a yield every few rows (util/stepRunner.ts). */
export function* pinchSteps(pieces: BuiltPiece[], o: PinchOpts): Generator<void, BuiltPiece[]> {
  const k = o.pxPerMm;
  const out: BuiltPiece[] = [];
  for (const p of pieces) out.push(yield* one(p));
  return out;

  function* one(p: BuiltPiece): Generator<void, BuiltPiece> {
    if (p.ink) return p;
    const w = p.width, h = p.height;
    const s = pinchShape(o.pinches.list, (x, y) => [(x * o.buildScale - p.x) / k, (y * o.buildScale - p.y) / k]);
    if (!s) return p;
    const x0 = Math.max(0, Math.floor(s.box[0] * k)), y0 = Math.max(0, Math.floor(s.box[1] * k));
    const x1 = Math.min(w, Math.ceil(s.box[2] * k)), y1 = Math.min(h, Math.ceil(s.box[3] * k));
    if (x1 <= x0 || y1 <= y0) return p;
    // the heights once, with a rim of one texel, and the slopes from those
    const W = x1 - x0 + 2, z = new Float32Array(W * (y1 - y0 + 2));
    for (let j = 0; j < y1 - y0 + 2; j++) {
      if ((j & 7) === 7) yield;
      for (let i = 0; i < W; i++) z[j * W + i] = s.z((x0 + i - 0.5) / k, (y0 + j - 0.5) / k);
    }
    const albedo = new Uint8ClampedArray(p.albedo.data), plain = new Uint8ClampedArray(p.albedo.data);
    let touched = false;
    for (let y = y0; y < y1; y++) {
      if ((y & 7) === 7) yield;
      for (let x = x0; x < x1; x++) {
        const q = 4 * (y * w + x);
        if (!albedo[q + 3]) continue;
        const at = (y - y0 + 1) * W + (x - x0 + 1);
        const sx = ((z[at + 1] - z[at - 1]) * k) / 2, sy = ((z[at + W] - z[at - W]) * k) / 2;
        const X = (x + 0.5) / k, Y = (y + 0.5) / k, line = s.near(X, Y) ? s.line(X, Y) : 0;
        // (the lamp is up to the left: a face that rises away from it, towards lower right, is turned to it)
        const light = 1 + LIGHT * (sx + sy) * Math.SQRT1_2;
        if (!line && Math.abs(light - 1) < 0.002) continue;
        touched = true;
        const fibre = line ? fibreColour(albedo[q], albedo[q + 1], albedo[q + 2]) : null;
        for (let c = 0; c < 3; c++) {
          const own = albedo[q + c], v = fibre ? own + (fibre[c] - own) * line : own;
          plain[q + c] = v;
          albedo[q + c] = v * light;
        }
      }
    }
    if (!touched) return p;
    return { ...p, albedo: { width: w, height: h, data: albedo }, plain: { width: w, height: h, data: plain }, version: `${p.version}:${o.tag}` };
  }
}
