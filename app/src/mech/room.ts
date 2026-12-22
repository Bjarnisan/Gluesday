/**
 * The room a mechanism needs: everything it covers at rest and on its way, tape and all. A new one is laid so that all of that is on
 * the card, and made smaller when the card is too small for it. Pure; canvas px.
 */
import type { Layer, MoveTag, Vec2 } from '../model/types';
import { LIMB_TURN, STRING_MM, apply, frameToLocal, inv, layerToCard, mul, scaling, shift, turn, type Mat } from './frames';
import { FOOT_MM, STOP_MM, type Box } from './make';

/** Kept free along the edge of the card, mm (scissors and a loose strip wander a little). */
export const EDGE_MM = 1.5;

type Tagged = Layer & { moves: MoveTag };

/** Where the part is on its way from rest to the end: each matrix moves a place on the card. */
function ways(part: string, own: (part: string) => Tagged | undefined, k: number): Mat[] {
  const about = ([x, y]: Vec2, m: Mat): Mat => mul(shift(x, y), mul(m, shift(-x, -y)));
  const l = own(part);
  if (!l) return [];
  const M = layerToCard(l);
  const { at, box } = l.moves;
  const along = (y: number): Mat => shift(M[2] * y, M[3] * y);
  if (part === 'door' && box) {
    const f = mul(M, frameToLocal(box, l.moves.side ?? 'left', k));
    return [mul(f, mul([-1, 0, 0, 1, 0, 0], inv(f)))];
  }
  if (part === 'slider' && box) return [along(-(box[3] - (FOOT_MM + STOP_MM) * k))];
  if (part === 'string') return [along(STRING_MM * k)];
  if (part === 'disc') return Array.from({ length: 11 }, (_, i) => about(apply(M, at ?? [0, 0]), turn(((i + 1) / 12) * 2 * Math.PI)));
  if (part.startsWith('arm') || part.startsWith('leg')) {
    // (loosely pinned they swing a little past both ends)
    const full = (part.endsWith('L') ? 1 : -1) * (part.startsWith('arm') ? LIMB_TURN.arm : LIMB_TURN.leg);
    return Array.from({ length: 15 }, (_, i) => about(apply(M, at ?? [0, 0]), turn(full * (-0.1 + (1.4 * i) / 14))));
  }
  return [];
}

/** `outline`: the places on a layer's edge, on the card where it lies now. */
export function sweptBox(layers: readonly Layer[], id: string, k: number, outline: (l: Layer) => readonly Vec2[]): Box {
  const own = (part: string) => layers.find((l): l is Tagged => l.moves?.id === id && !l.moves.on && l.moves.part === part);
  const b: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const known = new Map<string, Mat[]>();
  for (const l of layers) {
    const part = l.moves?.id === id ? l.moves.part : 'still';
    if (!known.has(part)) known.set(part, [scaling(1), ...ways(part, own, k)]);
    const pts = outline(l);
    for (const m of known.get(part)!)
      for (const q of pts) {
        const [x, y] = apply(m, q);
        if (x < b.x0) b.x0 = x;
        if (x > b.x1) b.x1 = x;
        if (y < b.y0) b.y0 = y;
        if (y > b.y1) b.y1 = y;
      }
  }
  return b;
}

/** How far it reaches over the edge, px: all four sides together. */
export const spill = (b: Box, W: number, H: number, edge: number): number => Math.max(0, edge - b.x0) + Math.max(0, edge - b.y0) + Math.max(0, b.x1 - W + edge) + Math.max(0, b.y1 - H + edge);

/** How to lay it whole on the card: smaller by `f` about [cx, cy], then moved by [dx, dy]. */
export function fitOn(b: Box, W: number, H: number, edge: number): { f: number; cx: number; cy: number; dx: number; dy: number } {
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  const f = Math.min(1, (W - 2 * edge) / (b.x1 - b.x0), (H - 2 * edge) / (b.y1 - b.y0));
  const hw = ((b.x1 - b.x0) / 2) * f;
  const hh = ((b.y1 - b.y0) / 2) * f;
  const put = (c: number, half: number, size: number) => Math.max(edge + half, Math.min(size - edge - half, c)) - c;
  return { f, cx, cy, dx: put(cx, hw, W), dy: put(cy, hh, H) };
}
