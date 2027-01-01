/**
 * One crease, or one pucker, that somebody put where they wanted it (CUT-227): a sheet knocked at one spot, or a bump where glue pulled the paper.
 * In the sheet's OWN coordinates, so that it goes where its sheet goes: card, canvas px; piece, layer-local units (as holes, model/pokes.ts).
 * Its shape is sheet/pinch.ts. Saved in cards as an optional field: absent = none, and a card without it is drawn as ever.
 */

export type PinchKind = 'crease' | 'pucker';

export interface Pinch {
  kind: PinchKind;
  /** Crease: one end of it. Pucker: its middle. */
  x: number;
  y: number;
  /** Crease: the other end. */
  x2?: number;
  y2?: number;
  /** How hard the knock was, 0..1. */
  much: number;
  /** The skill of the hand that made it, 0..1: how straight and clean it is. */
  skill: number;
  /** Seed. */
  n: number;
  /** Placed since: on a folding card it goes on beyond the fold, through both leaves of the shut card or straight over the open one (model/foldCreases.ts). Absent = it is on its own leaf and runs out before the fold. */
  across?: 1;
  /**
   * Never saved: how another page than its own shows it (foldCreases.ts). dip: as a valley, from the back of the sheet; flip: left for right; soft: on the leaf
   * that the hand did not press; on: it goes on so many mm past its first and its second end;
   * cut: only what lies to the right of this line (x, y to x2, y2; y down) is seen, the fold; strip: this is the other leaf's, on the strip of it beyond the fold;
   * open: the card lay open, it runs straight over the fold.
   */
  seen?: { dip?: true; flip?: true; soft?: true; open?: true; on?: [number, number]; cut?: [number, number, number, number]; strip?: true };
}

export interface Pinches {
  v: 1;
  list: Pinch[];
}

export const MOST_PINCHES = 40;
/** Strength a new one gets. */
export const PINCH_MUCH = 0.5;

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Read from a file: what is no crease or pucker is left out; none = no key. */
export function normalizePinches(v: unknown): Pinches | undefined {
  const p = v as Partial<Pinches> | null;
  if (!p || typeof p !== 'object' || p.v !== 1 || !Array.isArray(p.list)) return undefined;
  const list: Pinch[] = [];
  for (const raw of p.list as unknown[]) {
    if (list.length >= MOST_PINCHES) break;
    const q = raw as Partial<Pinch> | null;
    if (!q || typeof q !== 'object' || !finite(q.x) || !finite(q.y) || !finite(q.much) || !finite(q.skill) || !finite(q.n)) continue;
    const base = { x: q.x, y: q.y, much: clamp01(q.much), skill: clamp01(q.skill), n: q.n >>> 0, ...(q.across === 1 ? { across: 1 as const } : {}) };
    if (q.kind === 'pucker') list.push({ kind: 'pucker', ...base });
    else if (q.kind === 'crease' && finite(q.x2) && finite(q.y2) && (q.x2 !== q.x || q.y2 !== q.y)) list.push({ kind: 'crease', ...base, x2: q.x2, y2: q.y2 });
  }
  return list.length ? { v: 1, list } : undefined;
}

/** The smallest upright box round all of these spots: x0, y0, x1, y1. */
export const boxRound = (rings: readonly (readonly (readonly [number, number])[])[]): [number, number, number, number] =>
  rings.flat().reduce<[number, number, number, number]>((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);

/**
 * A line drawn on a sheet, made as long as a fold in paper is: from edge to edge (owner, 26 Dec: "It looks weird with the crease that doesn't do all the way to the edge").
 * box: the sheet's; past: how far beyond it the ends lie, so that the fold is whole right up to the edge. A line that misses the sheet stays as it is.
 */
export function edgeToEdge(a: readonly [number, number], b: readonly [number, number], box: readonly [number, number, number, number], past = 0): [[number, number], [number, number]] {
  const d = [b[0] - a[0], b[1] - a[1]], len = Math.hypot(d[0], d[1]);
  let from = -Infinity, to = Infinity;
  for (const k of [0, 1]) {
    if (Math.abs(d[k]) < 1e-9 * len) {
      if (a[k] < box[k] || a[k] > box[k + 2]) to = -Infinity;
      continue;
    }
    const p = (box[k] - a[k]) / d[k], q = (box[k + 2] - a[k]) / d[k];
    (from = Math.max(from, Math.min(p, q))), (to = Math.min(to, Math.max(p, q)));
  }
  if (!(len > 0) || !Number.isFinite(from) || !Number.isFinite(to) || from >= to) return [[a[0], a[1]], [b[0], b[1]]];
  const [s, e] = [from - past / len, to + past / len];
  return [[a[0] + d[0] * s, a[1] + d[1] * s], [a[0] + d[0] * e, a[1] + d[1] * e]];
}

export const withPinch = (p: Pinches | undefined, one: Pinch): Pinches => ({ v: 1, list: [...(p?.list ?? []), one].slice(-MOST_PINCHES) });
