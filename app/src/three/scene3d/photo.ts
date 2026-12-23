/**
 * What a renderer that has time may ask of the scene builder (SceneOptions.photo): sheets that are never flat, on a finer lattice. The
 * numbers live with the renderer (raytrace/shape/life.ts); without it the scene is what it always was, to the last bit.
 */
import type { BuiltPiece } from '../../build/types';
import type { Project, TapeLayer } from '../../model/types';
import type { CreaseHeights } from '../../crumple/heights';

/** A torn edge as a shape, at sheet mm. */
export interface Tear {
  /** Height of the face over where the whole sheet would lie, as a share of its thickness, and how much is missing from below. */
  share(u: number, v: number): number;
  hollow(u: number, v: number): number;
  /** Where the mesh needs to be this fine to show it. */
  fine(u: number, v: number): boolean;
  fineMm: number;
}

/** A crumpled card, and where it has a fold (card mm, y down). */
export interface Folds extends CreaseHeights {
  sharp(x: number, y: number): boolean;
  /** Where print broke in a fold, over the card (RGBA8, colour times coverage); null: nowhere. */
  cracks: { width: number; height: number; data: Uint8Array } | null;
}

/** Height (mm, never below 0) a piece rises over what carries it, at sheet mm (u right, v up) and its distance to the outline. */
export interface Lies {
  (u: number, v: number, edgeMm: number): number;
  /** 1 where the glue holds it down: there it touches, whatever else would lift it. */
  held?(u: number, v: number): number;
}

export interface PhotoShape {
  /** Part of every mesh key. */
  key: string;
  /** Lattice of the ground, mm. */
  cellMm: number;
  /** The card's own height over the table at world x, y, what it depends on, and the card's outline (mm, y up). */
  bow(project: Project, W: number, H: number): { key: string; z(x: number, y: number): number; outline: [number, number][] };
  /** The heights of a crumpled card, in small parts; null without creases. The mesh is `foldMm` fine at a fold. */
  folds(project: Project): Generator<void, Folds | null>;
  foldMm: number;
  /** Thickness of a cut sheet at so far from its edge, as a share: the blades squeeze the rim. `rimMm`: that wide. */
  rimMm: number;
  rim(skill: number, edgeMm: number): number;
  /** The torn edge of a piece. `field`: a channel of its fields at sheet mm; `mm`: per texel. */
  tear(field: (ch: number, u: number, v: number) => number, mm: number, seed: number): Tear;
  /** A snowflake that was folded in twelve and cut (snowflake/): paper that can be folded so is this thick at most, and this stiff; its
   *  creases stand up by this share once it is glued down. */
  snow: { thicknessMm: number; stiffness: number; lift: number };
  /** Height of a strip of tape over what carries it: u along it, v across, mm. */
  tape(l: TapeLayer): (u: number, v: number, edgeMm: number) => number;
  piece(p: BuiltPiece, o: { mm: number; skill: number; grain: number; spacing: number }): Lies;
  /** A piece crosses the edge of what it lies on in a bend so many times wider than in the live picture: long and faint. */
  over: number;
  /** Height of a loose edge or corner from what the piece's own field says, mm: faint lift everywhere is none. */
  lifted(mm: number): number;
  /**
   * The one place of a piece that stands clear, as height (mm) at sheet mm; null = it lies down. `at`: the highest place of its own lift
   * field, sheet mm, and `peak` what that says there, mm. `edge`: distance to the outline, + inside.
   */
  comesUp(p: BuiltPiece, o: { mm: number; skill: number; peak: number; at: readonly [number, number]; edge(u: number, v: number): number }): ((u: number, v: number) => number) | null;
}
