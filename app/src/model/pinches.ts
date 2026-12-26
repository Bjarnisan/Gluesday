/**
 * One crease, or one pucker, that somebody put where they wanted it (CUT-NEW-1): a sheet knocked at one spot, or a bump where glue pulled the paper.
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
    const base = { x: q.x, y: q.y, much: clamp01(q.much), skill: clamp01(q.skill), n: q.n >>> 0 };
    if (q.kind === 'pucker') list.push({ kind: 'pucker', ...base });
    else if (q.kind === 'crease' && finite(q.x2) && finite(q.y2) && (q.x2 !== q.x || q.y2 !== q.y)) list.push({ kind: 'crease', ...base, x2: q.x2, y2: q.y2 });
  }
  return list.length ? { v: 1, list } : undefined;
}

export const withPinch = (p: Pinches | undefined, one: Pinch): Pinches => ({ v: 1, list: [...(p?.list ?? []), one].slice(-MOST_PINCHES) });
