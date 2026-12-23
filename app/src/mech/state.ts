/** What the moving card on screen is doing (never saved). Small: loaded with the program. */
import { create } from 'zustand';
import type { ID } from '../model/types';

interface MechState {
  /** A mechanism that should show what it can do, once: when it is new, or somebody asked for it. */
  show: { id: ID; n: number } | null;
  play(id: ID): void;
  /** How far each part stands from rest, once it has come to a stop (left.ts): a photo is taken of the card as it was left. */
  left: Readonly<Record<ID, number>>;
}

export const useMech = create<MechState>((set, get) => ({
  show: null,
  left: {},
  play(id) {
    set({ show: { id, n: (get().show?.n ?? 0) + 1 } });
  },
}));
