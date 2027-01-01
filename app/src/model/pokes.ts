/**
 * Holes poked through a sheet (docs/HOLES.md): the card, or one piece, each in the sheet's OWN coordinates, so that a hole goes where
 * its sheet goes. Card: canvas px. Piece: layer-local units = canvas px at scale 1. Pure: no DOM.
 *
 * Saved in cards. A hole without `f` is one of version 1 (holes/shape.ts), and is always drawn as it was; `f: 2` = the paper itself, bent and torn
 * (holes/form.ts). Old and new ones may lie in one list.
 */
import type { ID } from './types';

export type PokeTool = 'pin' | 'awl' | 'pencil' | 'punch';
export const POKE_TOOLS: readonly PokeTool[] = ['pin', 'awl', 'pencil', 'punch'];

export interface Poke {
  x: number;
  y: number;
  /** How wide the tool is, mm on the card. */
  d: number;
  t: PokeTool;
  /** The skill of the hand that made it. */
  s: number;
  /** Seed; the same in every sheet that one push went through. */
  n: number;
  /** A step on the card, as it lay in the sheet when the hole was made: x' = m0 x + m1 y, y' = m2 x + m3 y. Absent = the same. */
  m?: [number, number, number, number];
  /** Seen from the back of the leaf. */
  b?: 1;
  /** Which form the hole has; absent = version 1. */
  f?: 2;
  /** (f: 2) How many sheets the tool had gone through before this one; absent = none. */
  o?: number;
  /** (f: 2, in tape) It lies on the strip right under it, if there is one. Absent = it took the dent of the lowest sheet, through that strip. */
  onTape?: 1;
}

export interface Pokes {
  v: 1;
  list: Poke[];
}

/** Most holes one sheet keeps. */
export const MOST_POKES = 3000;
/** Widest tool, mm. */
export const MOST_MM = 12;

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Holes read from a file: what is no hole is left out; none = no key. */
export function normalizePokes(v: unknown): Pokes | undefined {
  const p = v as Partial<Pokes> | null;
  if (!p || typeof p !== 'object' || p.v !== 1 || !Array.isArray(p.list)) return undefined;
  const list: Poke[] = [];
  for (const raw of p.list as unknown[]) {
    if (list.length >= MOST_POKES) break;
    const q = raw as Partial<Poke> | null;
    if (!q || typeof q !== 'object' || !finite(q.x) || !finite(q.y) || !finite(q.d) || !finite(q.s) || !finite(q.n)) continue;
    if (!(q.d > 0) || q.d > MOST_MM || !POKE_TOOLS.includes(q.t as PokeTool)) continue;
    const m = Array.isArray(q.m) && q.m.length === 4 && q.m.every(finite) && Math.abs(q.m[0] * q.m[3] - q.m[1] * q.m[2]) > 1e-6 ? (q.m.slice() as Poke['m']) : undefined;
    if (q.m !== undefined && !m) continue;
    list.push({ x: q.x, y: q.y, d: q.d, t: q.t as PokeTool, s: Math.min(1, Math.max(0, q.s)), n: q.n >>> 0, ...(m ? { m } : {}), ...(q.b === 1 ? { b: 1 as const } : {}), ...(q.f === 2 ? { f: 2 as const, ...(finite(q.o) && q.o >= 1 ? { o: Math.min(99, Math.floor(q.o)) } : {}), ...(q.onTape === 1 ? { onTape: 1 as const } : {}) } : {}) });
  }
  return list.length ? { v: 1, list } : undefined;
}

export const withPoke = (p: Pokes | undefined, more: readonly Poke[]): Pokes => ({ v: 1, list: [...(p?.list ?? []), ...more].slice(-MOST_POKES) });

const round = (v: number, by: number): number => Math.round(v * by) / by;

/** A hole as it is in a sheet: `at` takes a point of the card to the sheet's own coordinates (the linear part of it is kept). */
export function pokeIn(hole: Poke, at: (x: number, y: number) => readonly [number, number]): Poke {
  const [x, y] = at(hole.x, hole.y), [ax, ay] = at(hole.x + 100, hole.y), [bx, by] = at(hole.x, hole.y + 100);
  const m = [(ax - x) / 100, (bx - x) / 100, (ay - y) / 100, (by - y) / 100].map((v) => round(v, 1e5)) as [number, number, number, number];
  const same = Math.abs(m[0] - 1) + Math.abs(m[1]) + Math.abs(m[2]) + Math.abs(m[3] - 1) < 1e-4;
  return { ...hole, x: round(x, 100), y: round(y, 100), ...(same ? {} : { m }) };
}

/** The holes of a card's face as they come out on the other face of the leaf (`size`: the card's, along the axis). */
export function mirrorPokes(list: readonly Poke[], size: number, axis: 'x' | 'y'): Poke[] {
  return list.map((q) => {
    const m = q.m ?? [1, 0, 0, 1];
    const { b, ...rest } = q;
    return {
      ...rest,
      ...(axis === 'x' ? { x: round(size - q.x, 100), m: [-m[0], -m[1], m[2], m[3]] } : { y: round(size - q.y, 100), m: [m[0], m[1], -m[2], -m[3]] }),
      ...(b ? {} : { b: 1 as const }),
    } as Poke;
  });
}

/** Everything that can hold holes. */
export type Poked = { id?: ID; pokes?: Pokes };
export const hasPokes = (p: Poked | undefined): boolean => !!p?.pokes?.list.length;
