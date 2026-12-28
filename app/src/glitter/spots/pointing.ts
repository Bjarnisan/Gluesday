/** Is somebody pointing at things in a photo (GLU-NEW-4), and at which one. The surface that takes the clicks: PointSurface. */
import { create } from 'zustand';
import type { ID } from '../../model/types';
import type { SpotMark } from './record';

/** One thing that was found, whether or not it has glitter now. */
export interface Candidate {
  mark: SpotMark;
  lab: [number, number, number];
  /** Object URL of its outline, tinted. */
  url: string;
}

/**
 * What the last click for "all like it" found, kept while the program runs (not in the card): the slider takes more or fewer of
 * them without looking again.
 */
export interface Kind {
  of: ID | 'card';
  group: number;
  /** The clicked one first, then the likest first. */
  list: Candidate[];
  /** How many are taken at the slider's middle. */
  sure: number;
  /** 0: the clicked one; 0.5: `sure`; 1: all of them. */
  many: number;
  /** Taken off by hand: these stay off. */
  off: ReadonlySet<Candidate>;
}

export function countOf(k: Pick<Kind, 'list' | 'sure' | 'many'>): number {
  const n = k.list.length;
  const sure = Math.min(n, Math.max(1, k.sure));
  return Math.round(k.many <= 0.5 ? 1 + (sure - 1) * k.many * 2 : sure + (n - sure) * (k.many - 0.5) * 2);
}

export const chosenOf = (k: Kind): Candidate[] => k.list.slice(0, countOf(k)).filter((c) => !k.off.has(c));

export const usePointing = create<{ of: ID | 'card' | null; only: boolean; kind: Kind | null; set(p: { of?: ID | 'card' | null; only?: boolean; kind?: Kind | null }): void }>((set) => ({
  of: null,
  only: false,
  kind: null,
  set: (p) => set(p),
}));
