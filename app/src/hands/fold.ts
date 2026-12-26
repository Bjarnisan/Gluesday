/**
 * A cut-out hand folded in space, for scenes with depth: palm, arm, every finger and the thumb are flat pieces of one sheet that turn
 * about the folds between them. Each finger goes down until it touches what lies under it, so a hand closes round whatever it is given.
 * World: mm, x to the right, y away from whoever sits there, z up from the desk (z = 0). Pure numbers.
 */
import type { Vec2 } from '../model/types';
import { edgeUv, uvOf, type CutHand } from './cut';
import { ABOVE, JOINT, JOINT2, KNUCKLES, POSES, SIDE, THUMB_FOLD, TIP, TOUCH, WRIST, type Cutout } from './shape';

export type V3 = [number, number, number];
/** The card is this thick. */
const THICK = 0.8;

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => ((t = clamp(t)), t * t * (3 - 2 * t));
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const turnTo = (a: V3, b: V3, t: number): V3 => {
  const c = Math.cos(t), s = Math.sin(t);
  return [a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s];
};

/** A flat part of the hand in space: where its (0, 0) is, which way its x and y go, and what is above it. */
export interface Bone { o: V3; x: V3; y: V3; n: V3 }
export const placed = (b: Bone, x: number, y: number, up = 0): V3 => add(add(add(b.o, b.x, x), b.y, y), b.n, up);

const WAY: Vec2 = [0, 1];
/** What lies beyond the fold through `at` (across `way`), turned by `t`: + = up. */
export function folded(b: Bone, at: Vec2, way: Vec2, t: number): Bone {
  const across: Vec2 = [way[1], -way[0]];
  const w = add(add([0, 0, 0], b.x, way[0]), b.y, way[1]), h = add(add([0, 0, 0], b.x, across[0]), b.y, across[1]);
  const w2 = turnTo(w, b.n, t), n = turnTo(b.n, w, -t);
  const x = add(add([0, 0, 0], w2, way[0]), h, across[0]), y = add(add([0, 0, 0], w2, way[1]), h, across[1]);
  return { o: add(add(placed(b, ...at), x, -at[0]), y, -at[1]), x, y, n };
}

// ---- which part a point belongs to: 0 arm, 1 palm, 2.. three for each finger, then two for the thumb
const ARM = 0, PALM = 1, FINGER = 2, THUMB = 14;
type Half = readonly [number, number, number]; // a x + b y + c >= 0
const back = ([a, b, c]: Half): Half => [-a, -b, -c];
const above = (y: number): Half => [0, 1, -y];
const beyond = (at: Vec2, way: Vec2, by = 0): Half => [way[0], way[1], -(way[0] * at[0] + way[1] * at[1]) - by];
/** Left of the line from a to b. */
const leftOf = (a: Vec2, b: Vec2): Half => [-(b[1] - a[1]), b[0] - a[0], (b[1] - a[1]) * a[0] - (b[0] - a[0]) * a[1]];

/** The parts as convex pieces: all of one are on the inner side of its lines. */
function parts(shape: Cutout): { bone: number; inside: Half[] }[] {
  if (!shape.arm) return [{ bone: PALM, inside: [] }];
  const out: { bone: number; inside: Half[] }[] = [{ bone: ARM, inside: [back(above(WRIST))] }];
  const hand = above(WRIST), low = back(above(KNUCKLES));
  const { at, to, joint, side } = THUMB_FOLD;
  const thumb = shape.thumb ? leftOf(at, side) : null, right = thumb ? [back(thumb)] : [];
  if (thumb) {
    out.push({ bone: PALM, inside: [hand, thumb, back(beyond(at, to))] });
    out.push({ bone: THUMB, inside: [hand, thumb, beyond(at, to), back(beyond(at, to, joint))] }, { bone: THUMB + 1, inside: [hand, thumb, beyond(at, to, joint)] });
  }
  out.push({ bone: PALM, inside: [hand, low, ...right] });
  const lines = (shape.between ?? []).map(([a, b]) => leftOf([a, KNUCKLES], [b, TIP]));
  for (let i = 0; i <= lines.length; i++) {
    const own = [above(KNUCKLES), ...(i ? [back(lines[i - 1])] : right), ...(lines[i] ? [lines[i]] : [])];
    out.push({ bone: FINGER + i * 3, inside: [...own, back(above(JOINT))] }, { bone: FINGER + i * 3 + 1, inside: [...own, above(JOINT), back(above(JOINT2))] }, { bone: FINGER + i * 3 + 2, inside: [...own, above(JOINT2)] });
  }
  return out;
}

interface Mesh {
  /** Corners x, y and part, three to a triangle; then the edge all round: from, to, outward, and part. */
  flat: { x: number; y: number; bone: number }[];
  edge: { a: Vec2; b: Vec2; out: Vec2; bone: number }[];
}
const meshes = new WeakMap<CutHand, Mesh>();
function meshOf(h: CutHand): Mesh {
  let m = meshes.get(h);
  if (m) return m;
  const list = parts(h.shape);
  const flat: Mesh['flat'] = [];
  for (const { bone, inside } of list) {
    let poly: Vec2[] = [[-SIDE, -h.below], [SIDE, -h.below], [SIDE, ABOVE], [-SIDE, ABOVE]];
    for (const [a, b, c] of inside) {
      const d = poly.map(([x, y]) => a * x + b * y + c), next: Vec2[] = [];
      poly.forEach((p, i) => {
        const j = (i + 1) % poly.length;
        if (d[i] >= 0) next.push(p);
        if (d[i] >= 0 !== d[j] >= 0) next.push([mix(p[0], poly[j][0], d[i] / (d[i] - d[j])), mix(p[1], poly[j][1], d[i] / (d[i] - d[j]))]);
      });
      poly = next;
    }
    for (let i = 1; i + 1 < poly.length; i++) for (const p of [poly[0], poly[i], poly[i + 1]]) flat.push({ x: p[0], y: p[1], bone });
  }
  const boneAt = (x: number, y: number) => list.find((q) => q.inside.every(([a, b, c]) => a * x + b * y + c >= -1e-6))?.bone ?? PALM;
  const edge: Mesh['edge'] = [];
  for (const { ring, from, to } of h.rings) {
    const pts = ring.filter((_, i) => i % Math.max(1, Math.floor(ring.length / 420)) === 0);
    if (pts.reduce((s, [x, y], i) => s + x * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * y, 0) < 0) pts.reverse();
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
      if (l > 1e-6 && Math.min(a[1], b[1]) > from && Math.max(a[1], b[1]) < to) edge.push({ a, b, out: [dy / l, -dx / l], bone: boneAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) });
    });
  }
  meshes.set(h, (m = { flat, edge }));
  return m;
}

/** The folded hand as triangles: x y z, normal, u v per corner. */
export function corners(h: CutHand, bones: readonly Bone[]): Float32Array {
  const m = meshOf(h);
  const out = new Float32Array((m.flat.length + m.edge.length * 6) * 8);
  let o = 0;
  // (a left hand is a mirrored right one: its triangles run the other way round, so that its printed side stays its front)
  const [q] = bones, mirrored = q.x[0] * q.y[1] - q.x[1] * q.y[0] < 0;
  const put = (p: V3, n: V3, u: Vec2): void => {
    const k = o / 8, at = (mirrored && k % 3 ? k + 3 - 2 * (k % 3) : k) * 8;
    out.set(p, at);
    out.set(n, at + 3);
    out.set(u, at + 6);
    o += 8;
  };
  for (const { x, y, bone } of m.flat) put(placed(bones[bone], x, y), bones[bone].n, uvOf(h, x, y));
  for (const { a, b, out: [nx, ny], bone } of m.edge) {
    const q = bones[bone];
    // (from just inside the line, so there is no gap; and leaning out a little, so that one sees it from above)
    const A = placed(q, a[0] - nx * 0.25, a[1] - ny * 0.25, 0.06), B = placed(q, b[0] - nx * 0.25, b[1] - ny * 0.25, 0.06);
    const C = placed(q, b[0] + nx * 0.4, b[1] + ny * 0.4, -THICK), D = placed(q, a[0] + nx * 0.4, a[1] + ny * 0.4, -THICK);
    const n = add(add(add([0, 0, 0], q.x, nx * 0.78), q.y, ny * 0.78), q.n, 0.62);
    for (const p of [D, C, B, D, B, A]) put(p, n, edgeUv);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Where the parts go
// ---------------------------------------------------------------------------------------------------------------------

/** How high the paper stands at a place, mm. */
export type Heights = (x: number, y: number) => number;
/** The highest point of a sheet over every place of the desk; 0 where there is none. */
export function heightsOf(pos: ArrayLike<number>): Heights {
  const S = 4;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) (x0 = Math.min(x0, pos[i])), (x1 = Math.max(x1, pos[i])), (y0 = Math.min(y0, pos[i + 1])), (y1 = Math.max(y1, pos[i + 1]));
  const W = Math.max(1, Math.ceil((x1 - x0) / S) + 3), H = Math.max(1, Math.ceil((y1 - y0) / S) + 3);
  const f = new Float32Array(W * H);
  for (let i = 0; i < pos.length; i += 3) {
    const a = Math.round((pos[i] - x0) / S) + 1, b = Math.round((pos[i + 1] - y0) / S) + 1;
    for (let y = b - 1; y <= b + 1; y++) for (let x = a - 1; x <= a + 1; x++) if (x >= 0 && y >= 0 && x < W && y < H) f[y * W + x] = Math.max(f[y * W + x], pos[i + 2]);
  }
  return (x, y) => {
    const a = Math.round((x - x0) / S) + 1, b = Math.round((y - y0) / S) + 1;
    return a < 0 || b < 0 || a >= W || b >= H ? 0 : f[b * W + a];
  };
}

/** Card does not twitch with every fold of the paper: every angle and height follows softly. One for each hand of a film. */
export class Feel {
  private readonly v = new Map<string, number>();
  private k = 1;
  /** Another picture, `dt` seconds after the last. */
  tick(dt: number): void {
    this.k = 1 - Math.exp(-Math.max(0, dt) * 22);
  }
  to(what: string, value: number): number {
    const was = this.v.get(what);
    const now = was === undefined ? value : was + (value - was) * this.k;
    this.v.set(what, now);
    return now;
  }
  forget(): void {
    this.v.clear();
  }
}

export interface Holding {
  left: boolean;
  /** Which way the fingers point: 0 = away from the person, + = to the left (rad). */
  turn: number;
  high: Heights;
  feel: Feel;
  /** mm above where it would touch. */
  lift?: number;
}
/** The sleeve leaves the picture at about this height. */
const SLEEVE_Z = 24;

const ways = (turn: number, left: boolean): { f: V3; s: V3 } => ({ f: [-Math.sin(turn), Math.cos(turn), 0], s: [Math.cos(turn) * (left ? -1 : 1), Math.sin(turn) * (left ? -1 : 1), 0] });
/** A palm whose middle fold is at `k`, its fingers pointing up by `pitch`. */
function palmAt(k: V3, turn: number, left: boolean, pitch: number): Bone {
  const { f, s } = ways(turn, left);
  const y = turnTo(f, [0, 0, 1], pitch), n = turnTo([0, 0, 1], f, -pitch);
  return { o: add(k, y, -KNUCKLES), x: s, y, n };
}
function armOf(palm: Bone, pitch: number, below: number): Bone {
  const wrist = placed(palm, 0, WRIST);
  const want = Math.asin(Math.max(-0.5, Math.min(0.5, (wrist[2] - SLEEVE_Z) / (below + WRIST))));
  return folded(palm, [0, WRIST], WAY, want - pitch);
}
/** Turns a part down about its fold from `most` towards `least` until it is clear of the paper. */
function drape(from: Bone, at: Vec2, way: Vec2, touch: readonly Vec2[], high: Heights, most: number, least: number, room: number): number {
  const clear = (t: number): boolean => {
    const b = folded(from, at, way, t);
    return touch.every(([x, y]) => {
      const p = placed(b, x, y);
      return p[2] - THICK >= Math.max(0.4, high(p[0], p[1]) + room);
    });
  };
  let bad = NaN;
  for (let t = most; t <= least; t += 0.12) {
    if (!clear(t)) {
      bad = t;
      continue;
    }
    if (Number.isNaN(bad)) return t;
    let good = t;
    for (let i = 0; i < 4; i++) clear((bad + good) / 2) ? (good = (bad + good) / 2) : (bad = (bad + good) / 2);
    return good;
  }
  return least;
}

const FINGERS = POSES.open[0].limbs.slice(3);
/** The middle line of finger `i` at height `y` of the hand. */
const lineOf = (i: number, y: number): number => {
  const [ax, ay, bx, by] = FINGERS[i];
  return ax + ((bx - ax) * (y - ay)) / (by - ay);
};
const endOf = (i: number): number => FINGERS[i][3] + FINGERS[i][5];

/** Fingers and thumb of an open or flat hand let down onto what lies under them. `most`: how far a joint bends, rad. */
function letDown(palm: Bone, q: Holding, most: number, thumb: boolean): Bone[] {
  const bones: Bone[] = [];
  bones[PALM] = palm;
  for (let i = 0; i < 4; i++) {
    let b = palm;
    [KNUCKLES, JOINT, JOINT2].forEach((y0, j) => {
      const y1 = Math.min(endOf(i), [JOINT, JOINT2, TIP][j]);
      if (y1 > y0 + 2) {
        const touch = [0.4, 0.75, 1].map((u): Vec2 => [lineOf(i, mix(y0, y1, u)), mix(y0, y1, u)]);
        const t = q.feel.to(`${i}.${j}`, drape(b, [0, y0], WAY, touch, q.high, -most * (j ? 1 : 0.8), j ? 0.5 : 0.85, 0.6));
        b = folded(b, [0, y0], WAY, t);
      }
      bones[FINGER + i * 3 + j] = b;
    });
  }
  const { at, to, joint } = THUMB_FOLD;
  let b = palm;
  for (const j of [0, 1]) {
    const s = j * joint, e = j ? joint + 15 : joint;
    const start: Vec2 = [at[0] + to[0] * s, at[1] + to[1] * s];
    // (its middle line runs beside the notch the fold starts from)
    const on = (d: number): Vec2 => [at[0] + to[0] * d - 7.4, at[1] + to[1] * d - 8.2];
    if (thumb) b = folded(b, start, to, q.feel.to(`t.${j}`, drape(b, start, to, [on(mix(s, e, 0.5)), on(e)], q.high, -most * 0.9, 0.5, 0.6)));
    bones[THUMB + j] = b;
  }
  return bones;
}

/** A spread hand whose fingers reach to `tip`, and close round what is there. curl: 0 = lies flat .. 1 = closed. */
export function closeRound(h: CutHand, q: Holding & { tip: Vec2; curl: number }): Bone[] {
  const { f, s } = ways(q.turn, q.left);
  const { feel, high } = q;
  const shut = smooth(q.curl);
  const reach = mix(56, 31, shut);
  const k: Vec2 = [q.tip[0] - f[0] * reach, q.tip[1] - f[1] * reach];
  let top = 0, band = 0;
  for (let d = 0; d <= reach + 8; d += 6) for (const e of [-14, 0, 14]) top = Math.max(top, high(k[0] + f[0] * d + s[0] * e, k[1] + f[1] * d + s[1] * e));
  for (const d of [-6, 0, 6]) for (let e = -26; e <= 26; e += 6.5) band = Math.max(band, high(k[0] + f[0] * d + s[0] * e, k[1] + f[1] * d + s[1] * e));
  // (round a ball the knuckles stand beside its upper half, and the fingers go over it)
  const z = feel.to('z', Math.max(band + 2.4, top * mix(0, 0.72, shut) + 2.4) + 5 * shut) + (q.lift ?? 0);
  let pitch = 0.12 + 0.62 * shut;
  const lies = (p: number): boolean => {
    const b = palmAt([k[0], k[1], z], q.turn, q.left, p);
    return [[-20, 0], [0, 0], [20, 0], [-18, -30], [0, -30], [18, -30], [-16, WRIST], [16, WRIST]].every(([x, y]) => {
      const w = placed(b, x, y);
      return w[2] >= Math.max(3, high(w[0], w[1]) + 1.6);
    });
  };
  while (pitch > -0.35 && !lies(pitch)) pitch -= 0.06;
  pitch = feel.to('pitch', pitch);
  const palm = palmAt([k[0], k[1], z], q.turn, q.left, pitch);
  const bones = letDown(palm, q, mix(0.12, 1.15, shut), true);
  bones[ARM] = armOf(palm, pitch, h.below);
  return bones;
}

/** A flat hand with the middle of its palm at `at`: 1 = pressed on the paper, 0 = well above it. */
export function layFlat(h: CutHand, q: Holding & { at: Vec2; down: number }): Bone[] {
  const { f, s } = ways(q.turn, q.left);
  let under = 0;
  for (let d = -34; d <= 48; d += 8) for (const e of [-22, -11, 0, 11, 22]) under = Math.max(under, q.high(q.at[0] + f[0] * d + s[0] * e, q.at[1] + f[1] * d + s[1] * e));
  const z = q.feel.to('z', under + 1.4) + 58 * (1 - q.down) + (q.lift ?? 0);
  const palm = palmAt([q.at[0] + f[0] * KNUCKLES, q.at[1] + f[1] * KNUCKLES, z], q.turn, q.left, 0);
  const bones = letDown(palm, q, 0.14, false);
  bones[ARM] = armOf(palm, 0, h.below);
  return bones;
}

/**
 * Fingers on top of the paper and thumb under it at `tip`: the parts of both cut-outs of the pose "pinch", thumb first. `open`: the fingers
 * let go, 0..1.
 */
export function pinchAt(hand: CutHand, q: Holding & { tip: Vec2; open?: number }): [Bone[], Bone[]] {
  const { f, s } = ways(q.turn, q.left);
  const [tx, ty] = TOUCH.pinch;
  let low = Infinity, top = 0;
  for (const d of [-9, -3, 3, 9]) for (const e of [-8, 0, 8, 16]) {
    const z = q.high(q.tip[0] + f[0] * d + s[0] * e, q.tip[1] + f[1] * d + s[1] * e);
    if (z > 0) low = Math.min(low, z);
    if (Math.abs(e) < 9) top = Math.max(top, z);
  }
  const lift = q.lift ?? 0;
  const under = q.feel.to('under', Math.max(0.5, (Number.isFinite(low) ? low : 3) - 1.6)) + lift;
  const over = q.feel.to('over', Math.max(2.8, top + 1.2)) + lift + 16 * (q.open ?? 0);
  // (the hand comes from beside the card and from above: its wrist is higher than the finger tips)
  const wrist = Math.max(12, over + 8), pitch = Math.asin(Math.max(-0.5, Math.min(0.5, (over - wrist) / (ty - WRIST))));
  const flat = palmAt([0, 0, 0], q.turn, q.left, pitch);
  const there = placed(flat, tx, ty);
  const palm: Bone = { ...flat, o: add(flat.o, [q.tip[0] - there[0], q.tip[1] - there[1], over - there[2]]) };
  const bones: Bone[] = [];
  bones[PALM] = palm;
  for (let i = 0; i < 16; i++) bones[i] ??= palm;
  bones[ARM] = armOf(palm, pitch, hand.below);
  // the thumb hangs from the palm, a little below it, and reaches under the paper
  const root = placed(palm, -18, -14, -1.6);
  const lean = Math.asin(Math.max(-0.7, Math.min(0.7, (under - root[2]) / 66)));
  const thumb = folded({ ...palm, o: add(palm.o, palm.n, -1.6) }, [0, -14], WAY, lean - pitch);
  return [[thumb, thumb], bones];
}
