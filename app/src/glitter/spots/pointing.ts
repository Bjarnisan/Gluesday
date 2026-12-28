/** Is somebody pointing at things in a photo (GLU-NEW-4), and at which one. The surface that takes the clicks: PointSurface. */
import { create } from 'zustand';
import type { ID } from '../../model/types';

export const usePointing = create<{ of: ID | 'card' | null; only: boolean; set(p: { of?: ID | 'card' | null; only?: boolean }): void }>((set) => ({
  of: null,
  only: false,
  set: (p) => set(p),
}));
