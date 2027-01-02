/**
 * What a renderer that has time may ask of the scene builder (SceneOptions.photo): sheets that are never flat, on a finer lattice. The
 * numbers live with the renderer (raytrace/shape/life.ts); without it the scene is what it always was, to the last bit.
 */
import type { BuiltPiece } from '../../build/types';
import type { Ring } from '../../geometry/polygon';
import type { PieceLook, Project, TapeLayer } from '../../model/types';
import type { CreaseHeights, CreasePart } from '../../crumple/heights';
import type { Plate } from '../../raytrace/shape/plate';
import type { LayAsk, LayGot } from './apart';
import type { Grid } from './heightfield';

/** A torn edge as a shape, at sheet mm. */
export interface Tear {
  /** Height of the face over where the whole sheet would lie, as a share of its thickness, and how much is missing from below. */
  share(u: number, v: number): number;
  hollow(u: number, v: number): number;
  /** Where the mesh needs to be this fine to show it. */
  fine(u: number, v: number): boolean;
  fineMm: number;
}

/** Where a crumpled card has a fold, one picture per time it was crumpled, or a part of each from texel i0, j0 on. */
export interface FoldPart { W: number; H: number; fx: boolean; fy: boolean; maps: { width: number; height: number; i0: number; j0: number; w: number; h: number; on: Uint8Array }[] }

/** A crumpled card, and where it has a fold (card mm, y down). */
export interface Folds extends CreaseHeights {
  sharp(x: number, y: number): boolean;
  /** Both under one box as plain data, for a worker (crumple/heights.ts heightIn, raytrace/shape/creases.ts foldIn). */
  piece?(x0: number, y0: number, x1: number, y1: number): { heights: CreasePart; folds: FoldPart };
  /** Where print broke in a fold, over the card (RGBA8, colour times coverage); null: nowhere. */
  cracks: { width: number; height: number; data: Uint8Array } | null;
}

/** Height (mm, never below 0) a piece rises over what carries it, at sheet mm (u right, v up) and its distance to the outline. */
export interface Lies {
  (u: number, v: number, edgeMm: number): number;
  /** 1 where the glue holds it down: there it touches, whatever else would lift it. */
  held?(u: number, v: number): number;
  /** Dents and creases it has kept (never in a crumpled card, which has its own). */
  kept?: Kept;
  /** The part of it that is one clear bend of its own (raytrace/shape/bend.ts): 3D paper takes this much. */
  bend?(u: number, v: number): number;
  /** What the hands that cut it left (raytrace/shape/grips.ts); in `kept` as well. 3D paper takes this much of that. */
  grips?: Kept;
  /** The part of its height that comes from a torn edge. */
  tears?(u: number, v: number, edgeMm: number): number;
}

/** What a sheet has kept of how it was bent, at sheet mm (y up). */
export interface Kept {
  key: string;
  /** Height of its dents and creases, mm. */
  z(u: number, v: number): number;
  /** ... and of its slow faces, for a card. */
  slow?(u: number, v: number): number;
  /** Where the mesh is `mm` fine to show them. */
  near(u: number, v: number): boolean;
  mm: number;
  creases: Creases | null;
}
/** Where the fibres of a sheet broke, over the flat sheet as its picture lies on it (plain numbers; raytrace/shape/kinks.ts creasesOf). */
export interface Creases {
  width: number; height: number; data: Uint8Array;
  /** It was folded right over and pulled apart again: fibres from inside the sheet lie open, which took up less dye. */
  opened?: boolean;
}

/** A window that was cut into the card and into what lies on it: world mm, y up. */
export interface Opening {
  id: string;
  rings: Ring[];
  /** It goes through so many of RenderInput.layers, from the bottom, and through the card. */
  at: number;
  /** Colour of the tissue paper behind it (#rrggbb); null: an open hole. */
  tissue: string | null;
  look?: PieceLook;
  seed: number;
}
export interface Hole extends Opening {
  /** Part of a mesh key. */
  key: string;
  /** Distance to the hole, mm: + outside it. */
  outside(X: number, Y: number): number;
  /** Paper with these outlines without what lay in the hole; null = the hole does not reach it. */
  cut(paper: Ring[]): Ring[] | null;
  /** The scrap of tissue behind it: outlines, distance to them (+ outside), and how far it stands off the back of the card, mm. */
  scrap: { rings: Ring[]; outside(X: number, Y: number): number; z(X: number, Y: number): number } | null;
}

/** Something a worker was asked for. `got`: null when it could not: then it is done on the spot. */
export interface Ask<T = Float32Array> {
  done: boolean;
  got: T | null;
}
/** Laying and settling sheets beside the page (raytrace/shape/sceneBeside.ts). */
export interface Beside {
  rest(p: Plate, rounds: readonly number[]): Ask;
  /** Worked out on the spot after all: to be known the next time. */
  keep(of: Ask, z: Float32Array): void;
  /** What the work that runs in steps waits for now, or null. Whoever runs the steps need not go on before it is `done`. */
  waits: Ask<unknown> | null;
  /** Lays a whole sheet (apart.ts). Absent: the page lays it, and only its settling is asked for. `bytes`: about how large the question is. */
  lay?(ask: () => Omit<LayAsk, 'settled'>, id: string, bytes: number): Ask<LayGot>;
  /** For a page with nothing else to do: true if nobody has begun this one. It is the page's then: done, with nothing got. */
  take?(of: Ask<unknown>): boolean;
  /** All of a card is to be laid: workers may load meanwhile. */
  soon?(): void;
  /** All there is has been asked: a worker with nothing left to do may go. */
  noMore?(): void;
}

export interface PhotoShape {
  /** Part of every mesh key. */
  key: string;
  /** Lattice of the ground, mm. */
  cellMm: number;
  /** The card's own height over the table at world x, y, what it depends on, and the card's outline (mm, y up). */
  bow(project: Project, W: number, H: number): { key: string; z(x: number, y: number): number; outline: [number, number][]; /** It has none: z is 0 everywhere. */ level: boolean };
  /** What the card itself has kept, in small parts; null: made by the best hands, or never handled. */
  kept(project: Project, W: number, H: number): Generator<void, Kept | null>;
  /** The heights of a crumpled card, in small parts; null without creases. The mesh is `foldMm` fine at a fold. */
  folds(project: Project): Generator<void, Folds | null>;
  foldMm: number;
  /** Thickness of a cut sheet at so far from its edge, as a share: the blades squeeze the rim. `rimMm`: that wide. */
  rimMm: number;
  rim(skill: number, edgeMm: number, uneven?: readonly [number, number, number]): number;
  hole(o: Opening, project: Project): Hole;
  /** The torn edge of a piece. `field`: a channel of its fields at sheet mm; `mm`: per texel. */
  tear(field: (ch: number, u: number, v: number) => number, mm: number, seed: number): Tear;
  /** A snowflake that was folded in twelve and cut (snowflake/): paper that can be folded so is this thick at most, and this stiff; its
   *  creases stand up by this share once it is glued down. */
  snow: { thicknessMm: number; stiffness: number; lift: number };
  /** Height of a strip of tape over what carries it: u along it, v across, mm. */
  tape(l: TapeLayer): (u: number, v: number, edgeMm: number) => number;
  piece(p: BuiltPiece, o: { mm: number; skill: number; grain: number; spacing: number; /** Pieces with handV 4: kinked by the hands that cut it. */ gripped?: boolean; /** ... and with handV 5: with the thin creases of paper that was carried about (raytrace/shape/thin.ts). */ thin?: boolean }): Lies;
  /** piece() in small parts. */
  pieceSteps(p: BuiltPiece, o: { mm: number; skill: number; grain: number; spacing: number; gripped?: boolean; thin?: boolean }): Generator<void, Lies>;
  /** A piece crosses the edge of what it lies on in a bend so many times wider than in the live picture: long and faint. */
  over: number;
  /** The underside of a piece pressed down on `support`, in place of drape(): it spans what it cannot bend into. */
  lay(support: Grid, o: { thicknessMm: number; seed: number; held(X: number, Y: number): number; rubbed?: number; beside?: Beside }): Generator<void, Grid>;
  /** All its swells and puckers as paper has them: flat faces and ridges, no round hills. In place. */
  asPaper(b: Grid, support: Grid, o: { thicknessMm: number; seed: number; held(X: number, Y: number): number; beside?: Beside }): Generator<void, void>;
  /** Height of a loose edge or corner from what the piece's own field says, mm: faint lift everywhere is none. */
  lifted(mm: number, piece?: BuiltPiece): number;
  /**
   * The one place of a piece that stands clear, as height (mm) at sheet mm; null = it lies down. `at`: the highest place of its own lift
   * field, sheet mm, and `peak` what that says there, mm. `edge`: distance to the outline, + inside.
   */
  comesUp(p: BuiltPiece, o: { mm: number; skill: number; peak: number; at: readonly [number, number]; edge(u: number, v: number): number }): ((u: number, v: number) => number) | null;
}
