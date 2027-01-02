/** EXPERIMENT (exp/crayon): hand-drawn marks on a piece of paper. */
export type MarkTool = 'crayon' | 'felt' | 'pencil' | 'poster' | 'ballpoint';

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
  /** Written by the hand of flow.ts: points are [x, y, pressure, width times the tip], and the weight of the pen follows the pressure. */
  flow?: boolean;
  /** A flawless line: no ragged edge. */
  clean?: boolean;
  /**
   * How a felt tip's line is made: 2 = a nearly smooth edge with the paper's own fine feathers, darker where it begins, turns and ends, a little
   * transparent, and filling that goes over itself. 3 = 2, and every pass of the hand is its own: lighter or darker, broader or narrower, with a pool where it turns round and here and there a
   * dry gap, so that a coloured-in shape is no row of even stripes. Absent = drawn before all that: it looks as it did (media.ts felt).
   * Crayon, coloured pencil and poster paint: 3 = see media.ts waxGrain, pencilGrain and paintFlat; else as they were.
   * 4 = 3, and no two strokes alike (media.ts weigh): the paper's bumps belong to the card, so crossing strokes catch on the same ones, each crayon or
   * pencil stroke of a mouse or a written hand has its own weight, rising and falling along it, and a crayon's specks its own size. A felt tip: as 3, on the card's bumps.
   */
  edge?: 2 | 3 | 4;
  /** The tip presses a groove into its sheet (marks/dent.ts). Absent = drawn before that: colour only. */
  dent?: 1 | 2;
  /** A stroke of a drawing that takes hold of its sheet (marks/bite.ts). Writing says so for all its strokes at once (WriteJob.bite). */
  bite?: 1;
}

export interface Marks {
  strokes: MarkStroke[];
  /** Direction the light comes from (deg, as Lighting.azimuthDeg), for the baked wax / paint relief. */
  azimuthDeg?: number;
}
