/** EXPERIMENT (exp/crayon): hand-drawn marks on a piece of paper. */
export type MarkTool = 'crayon' | 'felt' | 'pencil' | 'poster';

export interface MarkStroke {
  tool: MarkTool;
  color: string;
  /** Tip width, mm. */
  widthMm: number;
  /** [x mm, y mm, pressure 0..1 (optional)], relative to the piece's mask (its bounding box). */
  points: number[][];
  /** Skill ladder 0..1: how steady the hand is. Default 0.5. */
  skill?: number;
  /** Size of the hand's wobble (1 = a free drawing; letters use cap height / 15, 0 = perfectly steady). */
  shake?: number;
  seed?: number;
  /** Broad calligraphy tip held at 35 degrees: 0 = round tip, towards 1 = thinner along the nib. */
  nib?: number;
  /** Somebody drew it, point by point (written letters are laid out instead): it does not shoot past its sharp turns (hand.ts OVERSHOOT). */
  drawn?: boolean;
  /** A flawless line: no ragged edge. */
  clean?: boolean;
  /**
   * How a felt tip's line is made: 2 = a nearly smooth edge with the paper's own fine feathers, darker where it begins, turns and ends, a little
   * transparent, and filling that goes over itself. 3 = 2, and every pass of the hand is its own: lighter or darker, broader or narrower, with a pool where it turns round and here and there a
   * dry gap, so that a coloured-in shape is no row of even stripes. Absent = drawn before all that: it looks as it did (media.ts felt).
   * Crayon and poster paint: 3 = wax from the paper's grain (media.ts waxGrain), paint as a flat coat (paintFlat); else as they were.
   */
  edge?: 2 | 3;
}

export interface Marks {
  strokes: MarkStroke[];
  /** Direction the light comes from (deg, as Lighting.azimuthDeg), for the baked wax / paint relief. */
  azimuthDeg?: number;
}
