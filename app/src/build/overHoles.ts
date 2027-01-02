/**
 * Where the card is open under ink (a hole burnt or poked through it before the writing came): a pen cannot write on air. What lies on the card there, a piece
 * or a strip of tape, takes the ink as ever; ink that was punched or burnt with the card has the hole in itself (marks/gripParts.ts).
 */
import { decodeBurn, sampleBurn, type BurnGrid } from '../model/burn';
import type { Project } from '../model/types';
import type { RenderLayer } from '../render/contracts';
import { mat3Apply, mat3Invert, mat3Mul, type Mat3 } from '../render/glkit';
import { fill } from './inkMix';

/** What all of this goes by, cheap enough to be asked for every picture; '' on a card without holes. `numberOf`: the same number for the same object. */
export const holesAsked = (project: Project, below: readonly RenderLayer[], numberOf: (o: object) => number): string =>
  project.burn ? [numberOf(project.burn), ...below.flatMap(({ layer: l, layerMatrix }) => (l.kind === 'tape' ? [`${l.id} ${layerMatrix.join()} ${l.lengthMm} ${l.widthMm} ${!!(l.pokes || l.burn)}`] : []))].join('|') : '';

/** The part of the card's map in which anything is gone, canvas px: x0, y0, x1, y1. Null: nothing is. */
const parts = new WeakMap<BurnGrid, [number, number, number, number] | null>();
function partGone(g: BurnGrid): [number, number, number, number] | null {
  const had = parts.get(g);
  if (had !== undefined) return had;
  let a = g.w, b = g.h, c = -1, d = -1;
  for (let y = 0, i = 0; y < g.h; y++) for (let x = 0; x < g.w; x++, i++) if (g.gone[i] > 90) (a = Math.min(a, x)), (c = Math.max(c, x)), (b = Math.min(b, y)), (d = Math.max(d, y));
  const at = c < 0 ? null : ([g.x0 + (a - 1) * g.cell, g.y0 + (b - 1) * g.cell, g.x0 + (c + 2) * g.cell, g.y0 + (d + 2) * g.cell] as [number, number, number, number]);
  parts.set(g, at);
  return at;
}

export interface Open {
  /** 0..1 for every texel. */
  at: Float32Array;
  /** The same number for the same picture. */
  sign: number;
}

/** How open the card is under each texel of a picture of w x h whose texels lie on the card as `m` says; null: nowhere. `project`: as it is drawn (holes/drawn.ts withHoles). */
export function openUnder(project: Project, below: readonly RenderLayer[], m: Mat3, w: number, h: number): Open | null {
  const g = project.burn && decodeBurn(project.burn), part = g && partGone(g);
  if (!g || !part) return null;
  const inv = mat3Invert(m), box = [[0, 1], [2, 1], [2, 3], [0, 3]].map(([x, y]) => mat3Apply(inv, part[x], part[y])), xs = box.map((q) => q[0]), ys = box.map((q) => q[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(w, Math.ceil(Math.max(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(h, Math.ceil(Math.max(...ys)));
  if (x0 >= x1 || y0 >= y1) return null;
  const at = new Float32Array(w * h), taped = new Uint8Array(w * h), mm = project.canvas.dpi / 25.4;
  for (const { layer: l, layerMatrix } of below) {
    // (a strip with a hole of its own was most likely holed with the card)
    if (l.kind !== 'tape' || l.pokes || l.burn) continue;
    const to = mat3Mul(inv, layerMatrix), a = (l.lengthMm * mm) / 2, b = (l.widthMm * mm) / 2;
    fill(taped, w, h, [[[-a, -b], [a, -b], [a, b], [-a, b]].flatMap(([x, y]) => mat3Apply(to, x, y))], 1);
  }
  let sign = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0, i = y * w + x0; x < x1; x++, i++) {
      if (taped[i]) continue;
      const v = sampleBurn(g, g.gone, m[0] * (x + 0.5) + m[3] * (y + 0.5) + m[6], m[1] * (x + 0.5) + m[4] * (y + 0.5) + m[7]);
      // (the same edge as paper that burnt: burnPiece.ts)
      if (v > 0.38) (at[i] = Math.min(1, (v - 0.38) * 4)), (sign = (Math.imul(sign ^ i, 16777619) + Math.round(at[i] * 255)) | 0);
    }
  return sign ? { at, sign } : null;
}
