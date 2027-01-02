/**
 * CONTRACTS between the piece builder (CPU) and the renderer (GPU).
 *
 * Pipeline per layer:
 *   layer --(sources: image mask / lettering / shapes)--> PieceSource[]
 *         --(cut: tool + skill)--> CutResult
 *         --(rasterize: SDF fields + albedo + glue map)--> BuiltPiece
 *   BuiltLayer = all pieces of a layer --> Renderer
 *
 * COORDINATES: "build px" = canvas px at the layer's build scale (1 build px == 1 canvas px
 * on the card when transform.scale == buildScale). Piece rects are relative to the layer
 * centre, in build px. Physical sizes convert with pxPerMm (canvas px per mm) directly,
 * because a 2 mm margin is 2 mm on the card no matter how large the photo was printed.
 */
import type { PackedMap } from '../render/shadowMap';
import type { ID, Layer, PaperType, PieceLook, Project, ProjectStyle, RGB, Vec2 } from '../model/types';

/** Single channel 8-bit raster (0..255). */
export interface Raster {
  width: number;
  height: number;
  data: Uint8Array;
}

/** RGBA 8-bit image (same layout as ImageData). */
export interface RGBAImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** Closed polygon ring, no repeated closing point. Fill rule for ring sets is even-odd. */
export type Ring = Vec2[];

export type FillSpec =
  /** A picture printed on the paper; drawn with ctx.drawImage(image, sx,sy,sw,sh, dx,dy,dw,dh) in mask px. */
  | { kind: 'image'; image: CanvasImageSource; sx: number; sy: number; sw: number; sh: number; dx: number; dy: number; dw: number; dh: number; frame?: PrintFrame }
  /** Unprinted coloured paper. */
  | { kind: 'color'; color: RGB }
  /** Paper with something printed on it, drawn procedurally (ransom-note letters, newspaper text...). */
  | { kind: 'printed'; paperColor: RGB; draw: (ctx: OffscreenCanvasRenderingContext2D, width: number, height: number) => void };

/** A print with a white border (build/printBorder.ts): the print's rectangle is (0, 0) to (w, h) in mask px, the border bx wide at the sides and by above and below. */
export interface PrintFrame { w: number; h: number; bx: number; by: number }

/** Something to be cut out, before cutting. */
export interface PieceSource {
  /** Stable identity within the layer ('main', 'g3', 'chip3'...). */
  key: string;
  /** Subject mask in mask px (= build px). 255 = subject. The cut adds margin around it. */
  mask: Raster;
  /** A whole picture that will be painted: where its subject is (same frame as `mask`). Absent = the painter looks for it. */
  subject?: Raster;
  /** Exact outline of the subject in mask px, if known (glyphs, shapes). Lets cut tools skip contour tracing. */
  outline?: Ring[];
  /** Layer-local build px of mask pixel (0,0). */
  originX: number;
  originY: number;
  fill: FillSpec;
  look: PieceLook;
  /** Extra elevation relative to the layer (e.g. a letter raised above its backing chip). mm. */
  elevationMm: number;
  /** A letter of a text layer: below ladder .4 the cut may make it hard to read. */
  lettering?: boolean;
  /** The subject of a cut-out photo, which nobody wants to cut into (patterned scissors: cut/snipJoins.ts). */
  cutOut?: true;
  /** Override of look.cut.marginMm (e.g. lettering usually 0). */
  marginMm?: number;
  seed: number;
  /**
   * Seed of the paper SHEET the piece was printed on: grain direction and the paper texture
   * offset (BuiltPiece.seed). Stays when the piece is re-cut (look.cut.seed changes); defaults to
   * `seed`. Image layers set it from the layer id because their `seed` is the cut seed.
   */
  paperSeed?: number;
  /** The layer it is cut for: where on its sheet it lies (render/paperGrainAngle.ts paperSpot), as Standard draws it. */
  layerId?: string;
  /**
   * Machine (grain) direction of that sheet in mask px space (radians), if the source knows it
   * (image layers: the same per-layer grain the renderer shades with). Otherwise the cut derives
   * one from paperSeed / seed.
   */
  /** The cut's hand where it is steadier than the look's (ladder value): a stiff print with a white border (imageSources.ts). */
  handSkill?: number;
  grainAngle?: number;
  /**
   * A sheet that was folded and opened out again (snowflake/): creases every 30 degrees from (x, y) in mask px, out to
   * `radius`; the paper rises towards the mountain folds by `lift` (share of the renderer's full lift) at the rim.
   */
  folds?: { x: number; y: number; radius: number; lift: number };
}

/** Output of a cut tool, in the same mask px coordinates as the source (may extend outside the mask bounds). */
export interface CutResult {
  /** Paper that remains, as even-odd rings (outer boundaries + holes). */
  rings: Ring[];
  /** Thin slits cut into the paper (knife overcuts, scissor snips): polylines with width. */
  slits: { points: Vec2[]; widthPx: number }[];
  /** Fold creases (folded tool / dog-ears): segments with strength 0..1. */
  creases: { a: Vec2; b: Vec2; strength: number }[];
  /** Folded-over flaps showing the back side of the paper (already mirrored into place). */
  flaps: Ring[];
  /**
   * Torn pieces: where the printed front skin ends, one ring per ring of `rings` (same order), inside the outline. The pale
   * core of the sheet shows between the two lines (cut/tornLine.ts).
   */
  front?: Ring[];
  /**
   * Torn pieces: where the BACK skin is the missing one (the print runs to the outline, the sheet is thinner between the two
   * lines). Discs that cover those stretches of the strip, flat: x, y, radius, x, y, radius ... (px).
   */
  thin?: number[];
  /** Optional per-tool data for the rasterizer (e.g. burn char width noise seed). */
  meta?: Record<string, number>;
}

/** GPU-ready piece. */
export interface BuiltPiece {
  /** (holes of version 2) The piece before it was poked, for a renderer that makes those holes itself (holes/whole.ts). */
  whole?: BuiltPiece;
  key: string;
  /** Texture rect, layer-local build px (top-left), including padding. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Padding (px) around the cut outline inside the rect, for shadows / fibres / glue. */
  pad: number;
  /**
   * RGBA8 printed surface. rgb = print content incl. margin fill (unprinted paper = paper colour),
   * a = 255 inside the original subject, 0 in the margin and outside (lets shaders treat margins).
   */
  albedo: RGBAImage;
  /** (a crease or pucker on it) `albedo` without the painted light of it, for renderers that bend the paper (build/pinchPiece.ts). */
  plain?: RGBAImage;
  /** (a worn corner on it) `plain` with the light on the corner's faces, for 3D paper, whose own light is too soft to show it (build/cornerPiece.ts). */
  soft?: RGBAImage;
  /** Its glossy coat has split (build/worn.ts): the alpha of `albedo`, `plain` and `soft` then says how much of the coat is there, no longer which part is printed. */
  split?: true;
  /** Where worn corners were put on it (build/cornerPiece.ts), laid out as fields: R the lift without them, G their height in mm. */
  worn?: Float32Array;
  /**
   * Float32 RGBA per pixel:
   *  R = signed distance to the cut edge in px (+ inside paper, - outside), clamped to +/- pad
   *  G = flap mask 0..1 (back side of the paper is showing: dog-ears / folded flaps). A torn piece (which has no flaps) stores
   *      its second line here instead, always below 0: the signed distance (px, + inside) to the end of the printed front
   *      skin, clamped to [-pad, 23], minus 24 (rasterize.ts TORN_LINE_BIAS). Every other reader clamps G to 0..1: no flap.
   *  B = crease / slit darkness 0..1 (fold lines, overcut slits). Down to -1 at the edge of a torn piece where the back skin is the
   *      missing one (CutResult.thin); every other reader clamps B to 0..1
   *  A = lift 0..1 (how far this part of the paper is lifted off the surface: unglued corners, curl)
   */
  fields: Float32Array;
  /** The map its cast shadow is made with, from the worker that made the piece. Good only while `of` is still its `fields`; without it the renderer makes its own. */
  shade?: PackedMap & { of: Float32Array };
  /**
   * RGBA8 glue map or null (same size as the rect):
   *  R = adhesive under the piece, G = visible glue on the surface below (smear/overspray),
   *  B = bead / blob height, A = glitter / sparkle mask.
   */
  glue: Uint8ClampedArray | null;
  look: PieceLook;
  paper: PaperType;
  /** Elevation relative to the layer (mm). */
  elevationMm: number;
  /** Cut outline in layer-local build px (hit testing, outline overlay). */
  rings: Ring[];
  /** Fire burnt a hole in it (build/burnPiece.ts): mm from each texel to what is gone. The sides there are char. */
  byFire?: Float32Array;
  seed: number;
  /**
   * The layer's stored grain angle in the piece frame (radians; layerCutGrain, no rotation or flip because the paper texture
   * lives in piece texel space). Absent when the layer sets none: the renderer then keeps its seed-derived angle.
   */
  grainAngle?: number;
  /** Folds the cut left in it (CutResult.creases; already dark in `fields`), in texture px: a photo bends the paper there (raytrace/shape/kinks.ts). */
  creases?: CutResult['creases'];
  /** Changes whenever any pixel content changes (texture cache key). */
  version: string;
  /** Ink on top of what lies below, not paper (handwriting): albedo holds the ink, map its relief (render/inkPass.ts). */
  ink?: {
    multiply: boolean;
    map: Uint8ClampedArray;
    /** Crayon or coloured pencil (build/marks/media.ts Ink.dry). */
    dry?: boolean;
    /** The pen pressed the sheet: the third and fourth channel of map say how deep (build/marks/dent.ts). */
    dent?: true;
    /** Dried glue (src/marks): it shines as much as the map's second channel says, however clear it is. */
    gloss?: true;
    /** Drawn on a piece and going with it: its layer, and the 3x3 from this layer's local px to that layer's. */
    on?: { id: string; m: number[] };
    /** What the pen would leave before the paper is asked (build/marks/bite.ts). albedo and map show it on the paper under its middle, until
     *  build/settle.ts has laid it on the very sheets that are there; a photo asks its own bumps (raytrace/films.ts). */
    grip?: import('./marks/bite').Grip;
    /** (a stroke of a drawing with a grip) The pieces it was drawn over, topmost first, and the way to their px. */
    over?: readonly { id: string; m: readonly number[] }[];
    /** ... and where it lies already, as build/settle.ts says it (bedOf). */
    laid?: string;
    /** What is done to this ink later (a fire, a hole, cocoa) is done to its grip too (marks/gripParts.ts). */
    goes?: true;
  };
}

export interface BuiltLayer {
  /** A sewn (or once sewn) piece: its thread and needle holes, a craft sprite of their own (craftbox/sewn.ts). */
  seam?: import('../craftbox/canvas').Sprite;
  /** Craft box layers (no paper pieces): the thing as a relief sprite, in build px around the layer's origin. */
  craft?: import('../craftbox/canvas').Sprite;
  layerId: ID;
  /**
   * Scale the pieces were rasterised at (builder.buildScaleFor: scale * max(1, aspect), bucketed). The renderer scales
   * x by scale * aspect / buildScale and y by scale / buildScale (engine layerMatrix), so a stretched layer is
   * minified along its smaller axis, never magnified.
   */
  buildScale: number;
  pieces: BuiltPiece[];
  version: string;
  /**
   * True for a quick low-resolution build (half build scale) shown while the layer is being edited
   * in quick succession (slider drags); the full build replaces it when the edits pause.
   */
  preview?: boolean;
}

/** Context handed to source generators (lettering, shapes, image masks). */
export interface SourceContext {
  project: Project;
  style: ProjectStyle;
  /** Canvas px per mm. */
  pxPerMm: number;
  /** Build scale (layer transform.scale at build time). */
  buildScale: number;
  look: PieceLook;
}

export type SourceGenerator<L extends Layer> = (layer: L, ctx: SourceContext) => Promise<PieceSource[]> | PieceSource[];
