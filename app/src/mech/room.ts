/**
 * The room a mechanism needs: everything it covers at rest and on its way, tape and all. A new one is laid so that all of that is on
 * the card, and made smaller when the card is too small for it. Pure; canvas px.
 */
import type { Layer, MoveTag, Vec2 } from '../model/types';
import { LIMB_TURN, STRING_MM, apply, frameToLocal, inv, layerToCard, mul, scaling, shift, turn, type Mat } from './frames';
import { taskSkill } from '../model/skillTasks';
import { FOOT_MM, STOP_MM, type Box } from './make';

/** Kept free along the edge of the card, mm (scissors and a loose strip wander a little). */
export const EDGE_MM = 1.5;

/**
 * How far the cut edge of a made piece may lie outside its drawn outline, mm: three times the wander of scissors round a curve at this skill
 * (model/skillTasks.ts), and what even a careful hand leaves at a corner. Measured on the pieces of every mechanism, cut as the builder cuts
 * them, at most 4.7, 3.2, 1.0, 0.7 and 0.3 mm from Daycare to God-like; this gives 5.8, 4.5, 1.6, 1.0 and 0.75.
 */
export const cutReach = (skill: number): number => 3 * taskSkill(Math.min(1, Math.max(0, skill)), 'scissors.curve').measures.devRmsMm.value + 0.75;

type Tagged = Layer & { moves: MoveTag };

/** How far a part on a spring of this damping (1 critical) swings past where it is pulled to, after a sudden pull: a share of the way. */
const past = (damping: number): number => (damping >= 1 ? 0 : Math.exp((-Math.PI * damping) / Math.sqrt(1 - damping * damping)));

/**
 * Where the part is on its way from rest to the end: each matrix moves a place on the card. `loose` (1 Daycare .. 0 God-like) is the play
 * the player gives it (player.ts): a strip that leans and wanders in its pocket, a wheel that wobbles on its pin, arms and legs on loose pins
 * that swing past both ends.
 */
function ways(part: string, own: (part: string) => Tagged | undefined, k: number, loose: number): Mat[] {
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
  if (part === 'slider' && box) {
    const top = box[3] - (FOOT_MM + STOP_MM) * k;
    const pocket = own('pocket');
    if (!pocket?.moves.box || !loose) return [along(-top)];
    // (the mm frame at the middle of the mouth of the pocket, which the strip leans about: as resolve.ts and player.ts have it)
    const b = pocket.moves.box;
    const P = mul(layerToCard(pocket), mul(shift((b[0] + b[2]) / 2, b[1]), scaling(k)));
    const back = inv(P);
    const side = 1.1 * loose;
    const tilt = (0.045 + 0.05) * loose;
    const out: Mat[] = [along(-top)];
    for (const f of [0.25, 0.5, 0.75, 1]) for (const s of [-side, side]) for (const a of [-tilt, tilt]) out.push(mul(P, mul(shift(s, (-f * top) / k), mul(turn(a), back))));
    return out;
  }
  if (part === 'string') return [along(STRING_MM * k)];
  if (part === 'disc') {
    const pin = apply(M, at ?? [0, 0]);
    const wob = 0.6 * loose * k;
    const n = 48;
    return Array.from({ length: n - 1 }, (_, i) => {
      const a = ((i + 1) / n) * 2 * Math.PI;
      const [wx, wy] = [wob * Math.sin(a), wob * (1 - Math.cos(a))];
      return mul(shift(M[0] * wx + M[2] * wy, M[1] * wx + M[3] * wy), about(pin, turn(a)));
    });
  }
  if (part.startsWith('arm') || part.startsWith('leg')) {
    // (pinned loosely they swing past both ends: a little, or as far as their springs let them)
    const full = (part.endsWith('L') ? 1 : -1) * (part.startsWith('arm') ? LIMB_TURN.arm : LIMB_TURN.leg);
    const over = past(1 - 0.78 * loose);
    const lo = -Math.max(0.1, over);
    const hi = 1 + Math.max(0.3, over);
    const n = 28;
    return Array.from({ length: n + 1 }, (_, i) => about(apply(M, at ?? [0, 0]), turn(full * (lo + ((hi - lo) * i) / n))));
  }
  return [];
}

/** `outline`: the places on a layer's edge, on the card where it lies now. `skill`: 0 Daycare .. 1 God-like, for the play of the parts. */
export function sweptBox(layers: readonly Layer[], id: string, k: number, outline: (l: Layer) => readonly Vec2[], skill: number): Box {
  const own = (part: string) => layers.find((l): l is Tagged => l.moves?.id === id && !l.moves.on && l.moves.part === part);
  const b: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const known = new Map<string, Mat[]>();
  for (const l of layers) {
    const part = l.moves?.id === id ? l.moves.part : 'still';
    if (!known.has(part)) known.set(part, [scaling(1), ...ways(part, own, k, Math.min(1, Math.max(0, 1 - skill)))]);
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
