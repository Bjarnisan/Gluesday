/**
 * EXPERIMENT (craft box): things that are not paper, glued on the card. Kept as an optional sidecar on the
 * project (`Project.craft`) so no layer code changes. Positions and paths are canvas px, sizes mm.
 */
export type CraftKind = 'cotton' | 'button' | 'eyes' | 'yarn';

export interface CraftItem {
  id: string;
  kind: CraftKind;
  /** Centre (cotton without a path, button, eyes), canvas px. */
  x: number;
  y: number;
  /** cotton: clump width; button and eyes: diameter of one; yarn: thickness. mm. */
  sizeMm: number;
  angle?: number;
  color?: string;
  seed: number;
  /** Skill ladder 0..1: how neatly it was stuck on. */
  skill: number;
  /** yarn: the drawn line; cotton: a line to spread the wool along. Canvas px. */
  path?: [number, number][];
  /** Drawn right after this layer (absent: on top of everything). */
  after?: string;
}

/** Highest point an item can reach above what it lies on (mm): shadow reach and the scene's height bound. */
export function craftTopMm(it: CraftItem): number {
  switch (it.kind) {
    case 'cotton':
      return Math.min(8, 0.3 * it.sizeMm + 1);
    case 'button':
      return 0.3 * it.sizeMm;
    case 'eyes':
      return 0.45 * it.sizeMm;
    case 'yarn':
      return 2.2 * it.sizeMm;
  }
}
