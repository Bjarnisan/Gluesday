/**
 * Numbers of what lies ON the paper, shared by the 3D paper mode (inks.ts, solidLook.ts) and the ray tracer (raytrace/): ink with a body
 * and glue. No three.js in here.
 */
import type { GlueMesh } from '../scene3d/glueMesh';

/** Crayon, pencil and paint, as the standard ink pass lights them (render/inkPass.ts). */
export const INK = {
  /** Roughness where the mark map says dull and where it says shiny. */
  rough: [0.95, 0.45],
  /** Share of an ordinary surface's mirror image. */
  shine: 0.3,
  /** Dried glue (BuiltPiece.ink.gloss): how rough, and its share of that image in a photo. */
  glossRough: 0.38,
  glossShine: 0.9,
  /** The app lays ink on the lit card: it is a little lighter than paper of its colour would be. */
  gain: 1.15,
  /** mm: the map's 1.0 is 1.5 of a unit about 0.11 mm high, lit as if 0.26 mm (the standard pass works on sRGB values). */
  heightMm: 1.5 * 0.26 * 2,
  /** Photos: crayon and coloured pencil are a film, not a body. This share of heightMm, about what wax really stands high (a few hundredths of a
   *  mm); drawn five times as high, a stroke was a ridge of paste. Poster paint keeps the whole height. */
  dryHeight: 0.2,
  /** and the most of the map that counts for it: 0.03 mm. */
  dryTop: 0.2,
} as const;

export interface ClearGlue {
  /** Absorbed per mm of glue on the way in and out. */
  absorb: [number, number, number];
  /** Milky light: of the thinnest film, and what a thick bead adds. */
  veil: [number, number];
  /** How much a steep flank darkens what is seen through it. */
  flank: number;
  /** The card looks deeper where it is wet or varnished. */
  wet: number;
  /** Broad soft reflection of the lamp, beside the sharp one. */
  soft: number;
  /** Pale line where light is caught in a steep edge. */
  rim: number;
  /** Share of the room's reflection: dried white glue sinks into the paper and is a little duller than its beads. */
  room: number;
}
/** Numbers of the painted glue (glue/hotGlueShader.ts, glue/shaders.ts GT 2). */
export const CLEAR_GLUE: Partial<Record<GlueMesh['look'], ClearGlue>> = {
  hot: { absorb: [0.012, 0.052, 0.19], veil: [0.015, 0.1], flank: 0.42, wet: 0.03, soft: 0.6, rim: 0.16, room: 1 },
  pva: { absorb: [0.01, 0.03, 0.09], veil: [0, 0.02], flank: 0.3, wet: 0.05, soft: 0.35, rim: 0.2, room: 0.6 },
};
/** White glue dried to a thin film (GlueMesh.film): no veil, the card under it deeper, a shine and a clear rim. */
export const FILM_GLUE: ClearGlue = { absorb: [0.014, 0.038, 0.1], veil: [0, 0], flank: 0.55, wet: 0.018, soft: 0.2, rim: 0.45, room: 0.45 };
/** Hot glue on the paper it lies on (GlueMesh.set): clear, as in the photo; a darker foot, so its outline holds over every colour. */
export const SET_GLUE: ClearGlue = { absorb: [0.012, 0.045, 0.15], veil: [0.015, 0.08], flank: 0.42, wet: 0.05, soft: 0.6, rim: 0.2, room: 1 };

/** White glue still wet: opaque milk in a dome. Of half a millimetre, it reads as one only with more slope than it has. */
export const MILK_GLUE = { tone: 0.97, slope: 1.8 } as const;

/** Glitter glue: flakes strewn in clear gel, in milk while it is wet (glue/shaders.ts glitterFlakes). */
export const GLITTER_GLUE = {
  flakeMm: 0.2,
  metal: 0.7,
  /** How much of what is below a flake hides, and the gel between the flakes. */
  cover: [0.95, 0.16],
  /** Colour of the gel between the flakes, against theirs. */
  between: 0.6,
  /** Tilt of the flakes. */
  tilt: 0.9,
  milk: [0.847, 0.847, 0.818] as [number, number, number],
  milkShare: 0.4,
  wetMetal: 0.35,
  /**
   * New glitter glue (GlueLayer.laid.gel 2), all views: flakes suspended at three depths, strewn evenly at random (glitterStrew.ts).
   * few: the share of the grid places of one layer that have one. With 0.24 about a third of a line has a flake in sight.
   */
  few: 0.24,
  /** ... and the gel where no flake is, then: how much of what is below it hides, how much it tints what shows through, how sharp its shine is. */
  gelCover: 0.04,
  gelTint: 0.3,
  /** ... how much of a coloured glitter's hue the clear gel has. */
  gelHue: 0.3,
  gelRough: 0.11,
} as const;
