/**
 * The person's own framing of a photo. A ready angle (camera.ts) is where one starts; from there one goes round the card, higher or lower,
 * nearer or further, zooms, tilts the camera and moves the card in the picture. And the limits of it: never under the table, never into the card,
 * and no look past the end of the scene. Pure.
 */
import type { RtCamera, V3 } from '../scene';
import type { PhotoAngle } from './camera';

export interface Framing {
  /** Round the card, degrees; plus = one stands further to the right. */
  turn: number;
  /** Higher up, degrees: plus = more from above. */
  high: number;
  /** Nearer: 1 = as the angle has it, 2 = half as far. */
  near: number;
  /** The lens, as on a phone: 2 = all twice as large, from the same place. */
  zoom: number;
  /** The camera held askew, degrees. */
  roll: number;
  /** The card moved in the picture, share of the picture as it is without zoom: plus = right, up. */
  x: number;
  y: number;
}

export const UNFRAMED: Framing = { turn: 0, high: 0, near: 1, zoom: 1, roll: 0, x: 0, y: 0 };

export const LIMITS: Record<keyof Framing, readonly [number, number]> = { turn: [-180, 180], high: [-45, 70], near: [0.55, 2.4], zoom: [0.5, 5], roll: [-20, 20], x: [-0.35, 0.35], y: [-0.35, 0.35] };

const clamp = (v: number, [a, b]: readonly [number, number]): number => Math.min(b, Math.max(a, v));
const num = (v: unknown, k: keyof Framing): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, LIMITS[k]) : UNFRAMED[k]);

/** A framing as remembered, or given: every number within its limits, anything else as the ready angle has it. */
export function cleanFraming(f: unknown): Framing {
  const o = (f && typeof f === 'object' ? f : {}) as Partial<Record<keyof Framing, unknown>>;
  return { turn: num(o.turn, 'turn'), high: num(o.high, 'high'), near: num(o.near, 'near'), zoom: num(o.zoom, 'zoom'), roll: num(o.roll, 'roll'), x: num(o.x, 'x'), y: num(o.y, 'y') };
}

/** Zoomed to `zoom`, with the spot at `at` (share of the picture from its middle, right and down) staying where it is. */
export function zoomed(f: Framing, zoom: number, at: readonly [number, number] = [0, 0]): Framing {
  const to = clamp(zoom, LIMITS.zoom), by = 1 / Math.max(1, to) - 1 / Math.max(1, f.zoom);
  return { ...f, zoom: to, x: f.x + at[0] * by, y: f.y - at[1] * by };
}

export const isFramed = (f: Framing): boolean => (Object.keys(UNFRAMED) as (keyof Framing)[]).some((k) => Math.abs(f[k] - UNFRAMED[k]) > 1e-6);

/** Straight down to looking nearly along the table: how far a camera may lean from the upright. */
export const TILT_MOST = 74;

/** `a` as the person has framed it. Untouched, or of the card alone for printing: `a` itself. */
export function framed(a: PhotoAngle, f: Framing): PhotoAngle {
  if (a.clean || !isFramed(f)) return a;
  return { ...a, tilt: clamp(a.tilt - f.high, [0, Math.max(TILT_MOST, a.tilt)]), turn: f.turn, twist: f.roll, near: f.near, zoom: f.zoom, shift: [f.x, f.y] };
}

/** What a picture may see: the table round the card, and what stands behind it. */
export interface Ground {
  /** Points of what is photographed, mm. */
  card: readonly V3[];
  /** Its middle. */
  mid: V3;
  /** A wall or a sweep of paper behind it: the way to it from the middle (along the table), how far, how high, half as wide. */
  wall?: { back: V3; from: number; high: number; half: number } | null;
  /** The camera of the ready-made view: where one starts from is always allowed, however near or low it is. */
  ready?: RtCamera;
  /** The zoom of the framing: close up, the middle of the card may well be outside the picture. */
  zoom?: number;
}

/** How far from the card's middle a picture may see the table, mm: further out it ends, or is nothing but blur of nowhere. */
export const TABLE_SEEN = 1300;
/** The lens is at least this high over the table, and this far from any point of the card. */
export const LOWEST = 60, NEAREST = 70;

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Where a point shows, -1..1 across and down; null = behind the camera. */
export function seenAt(c: RtCamera, p: V3): [number, number] | null {
  const d = sub(p, c.eye), f = dot(d, c.forward);
  return f > 1 ? [dot(d, c.right) / f / dot(c.right, c.right), dot(d, c.down) / f / dot(c.down, c.down)] : null;
}

const nearest = (c: RtCamera, g: Ground): number => Math.min(...g.card.map((p) => Math.hypot(...sub(p, c.eye))));

/** How far from the card's middle the picture sees, along the table: by its corners and the middles of its sides. Infinity: it looks past the end of it all. */
export function farSeen(c: RtCamera, g: Ground): number {
  const w = g.wall, off = sub(c.eye, g.mid), eyeBack = w ? off[0] * w.back[0] + off[1] * w.back[1] : 0;
  let far = 0;
  for (const sx of [-1, 0, 1]) for (const sy of [-1, 0, 1]) {
    if (!sx && !sy) continue;
    const d: V3 = [0, 1, 2].map((k) => c.forward[k] + sx * c.right[k] + sy * c.down[k]) as V3;
    const toTable = d[2] < -1e-4 ? -c.eye[2] / d[2] : Infinity;
    if (w) {
      const toward = d[0] * w.back[0] + d[1] * w.back[1];
      if (toward > 1e-4) {
        const t = (w.from - eyeBack) / toward;
        if (t < toTable) {
          // (the wall is what one sees: its end, or over its top, is the end)
          if (c.eye[2] + t * d[2] > w.high || Math.abs((off[0] + t * d[0]) * -w.back[1] + (off[1] + t * d[1]) * w.back[0]) > w.half) return Infinity;
          continue;
        }
      }
    }
    if (toTable === Infinity) return Infinity;
    far = Math.max(far, Math.hypot(off[0] + d[0] * toTable, off[1] + d[1] * toTable));
  }
  return far;
}

/** Why a camera may not be there; '' = it may. */
export function wrongWith(c: RtCamera, g: Ground): '' | 'low' | 'near' | 'lost' | 'edge' {
  const r = g.ready;
  if (c.eye[2] < Math.min(LOWEST, r?.eye[2] ?? LOWEST) - 0.01) return 'low';
  if (nearest(c, g) < Math.min(NEAREST, r ? nearest(r, g) : NEAREST) - 0.01) return 'near';
  // the card stays in the frame: its middle well inside it (inside what the picture would show without zoom)
  const m = seenAt(c, g.mid), wide = 0.82 * Math.max(1, g.zoom ?? 1);
  if (!m || Math.abs(m[0]) > wide || Math.abs(m[1]) > wide) return 'lost';
  const off = sub(c.eye, g.mid);
  if (g.wall && off[0] * g.wall.back[0] + off[1] * g.wall.back[1] > g.wall.from - 80) return 'edge';
  // (a ready view that looks to the horizon, as into a card that stands, is allowed what it sees)
  return farSeen(c, g) <= Math.max(TABLE_SEEN, r ? 1.1 * farSeen(r, g) : 0) ? '' : 'edge';
}

/**
 * From `from` (which is allowed) towards `to`: as far as the camera may go. `ok` says whether a framing may be; a framing that may not is
 * cut back along the straight way to it, so that the one control that was moved stops at the limit.
 */
export function limited(from: Framing, to: Framing, ok: (f: Framing) => boolean): Framing {
  to = cleanFraming(to);
  if (ok(to)) return to;
  let low = 0, high = 1;
  const at = (t: number): Framing => Object.fromEntries((Object.keys(UNFRAMED) as (keyof Framing)[]).map((k) => [k, from[k] + (to[k] - from[k]) * t])) as unknown as Framing;
  for (let i = 0; i < 16; i++) {
    const t = (low + high) / 2;
    if (ok(at(t))) low = t; else high = t;
  }
  return at(low);
}
