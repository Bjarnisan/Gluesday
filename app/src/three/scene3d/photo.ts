/**
 * What a renderer that has time may ask of the scene builder (SceneOptions.photo): sheets that are never flat, on a finer lattice. The
 * numbers live with the renderer (raytrace/shape/life.ts); without it the scene is what it always was, to the last bit.
 */
import type { BuiltPiece } from '../../build/types';
import type { Project, TapeLayer } from '../../model/types';

export interface PhotoShape {
  /** Part of every mesh key. */
  key: string;
  /** Lattice of the ground, mm. */
  cellMm: number;
  /** The card's own height over the table at world x, y, what it depends on, and the card's outline (mm, y up). */
  bow(project: Project, W: number, H: number): { key: string; z(x: number, y: number): number; outline: [number, number][] };
  /** Thickness of a cut sheet at so far from its edge, as a share: the blades squeeze the rim. `rimMm`: that wide. */
  rimMm: number;
  rim(skill: number, edgeMm: number): number;
  /** Height of a strip of tape over what carries it: u along it, v across, mm. */
  tape(l: TapeLayer): (u: number, v: number, edgeMm: number) => number;
  /** Height (mm, never below 0) a piece rises over what carries it, at sheet mm (u right, v up) and its distance to the outline. */
  piece(p: BuiltPiece, o: { mm: number; skill: number; grain: number; spacing: number }): (u: number, v: number, edgeMm: number) => number;
}
