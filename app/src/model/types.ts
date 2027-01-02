import type { BurnMap } from './burn';
import type { SpillMap } from './spill';
/**
 * Core document model for a card project. Everything here is plain, serialisable JSON
 * (the project file is project.json + binary assets in a zip). Runtime-only data
 * (decoded bitmaps, GPU textures, built pieces) lives elsewhere and is keyed by ids.
 *
 * UNITS: canvas pixels at the card DPI (default 300 dpi, so 1 mm = 11.81 px).
 * Physical sizes (margins, thickness, tape width...) are stored in millimetres and
 * converted with model/units.ts. Angles are radians unless the name says Deg.
 */
import type { SnowPiece } from '../snowflake/geometry';
import type { GroupSet } from './groups'; // (type only: groups.ts imports these types back)
import type { StickerAttr } from './sticker';
import type { Candle, WindowCut } from './candle'; // (type only: candle.ts imports these types back)
import type { Desk } from '../desk/types';
import type { CardCrease } from '../crumple/record';
import type { Opening } from './pages'; // (type only: pages.ts imports these types back)

export type ID = string;
/** CSS hex colour '#rrggbb'. */
export type RGB = string;
export type Vec2 = [number, number];

// ---------------------------------------------------------------------------
// Looks: cut / paper / glue. A layer's effective look = project style defaults,
// then style.lookByKind[layer.kind], then the layer's own overrides (layer.look).
// Switching project style therefore re-skins every property a layer didn't override.
// ---------------------------------------------------------------------------

export type CutToolId =
  | 'scissors' // ordinary scissors: faceted, small notches, uneven margin (skill dependent)
  | 'knife' // X-Acto / craft knife: crisp, tight, corner overcuts
  | 'torn' // hand-torn: fractal edge with white fibrous core
  | 'burned' // burned edge: charred rim + scorch gradient
  | 'folded' // edges folded back / dog-eared instead of cut
  | 'pinking' // pinking shears zig-zag
  | 'deckle' // decorative deckle/scallop craft scissors
  | 'laser'; // perfect machine cut (die/laser) - reference "no imperfection" look

export type PaperTypeId =
  | 'cardstock'
  | 'cardstock-ribbed' // card stock with fine ribs pressed into it, and
  | 'cardstock-canvas' // with a weave: surfaces of card stock, papers.ts CARDSTOCKS
  | 'construction'
  | 'printer'
  | 'glossy-photo'
  | 'matte-photo'
  | 'magazine'
  | 'newspaper'
  | 'kraft'
  | 'cardboard'
  | 'tissue'
  | 'watercolor'
  | 'watercolor-smooth' // (the same paper pressed hot, and
  | 'watercolor-rough' // dried without a press: papers.ts WATERCOLOURS)
  | 'foil'
  | 'glitter'
  | 'vellum'
  | 'wrapping'
  | 'parchment'
  | 'recycled'
  | 'crepe'
  | 'felt'
  | 'washi'
  | 'laid'
  | 'linen'
  | 'greyboard'
  | 'handmade'; // a sheet made from the desk's scraps (Project.sheets, papermill/)

export type GlueTypeId =
  | 'none'
  | 'glue-stick'
  | 'pva' // white school glue
  | 'rubber-cement'
  | 'spray'
  | 'glitter-glue'
  | 'hot-glue'
  | 'foam-pads' // raised on foam squares (2.5D), no visible glue
  | 'tape-corners'
  | 'stitched'; // held by bits of tape instead of glue

/** How an image is printed onto the paper. 'auto' = the paper type's default. */
export type PrintModeId =
  | 'auto'
  | 'inkjet' // plain-paper inkjet: soaked, slightly dull, faint banding
  | 'photo' // photographic print: rich, smooth
  | 'halftone' // offset CMYK rosettes (magazine)
  | 'newsprint' // coarse halftone, grey paper, ink gain
  | 'photocopy' // high-contrast toner grit
  | 'riso' // risograph: limited inks, grain, misregistration
  | 'posterize' // flat colour areas (construction-paper cartoon look)
  | 'silhouette' // picture NOT printed: the piece is plain paper cut to the subject's outline
  | 'none'; // no print simulation: fill colours/pictures shown as-is (dyed paper for colour fills)

export interface CutParams {
  tool: CutToolId;
  /** 0 = Daycare hand with safety scissors ... 1 = Master paper artist or better. */
  skill: number;
  /** Average margin (mm) left around the subject when cutting it out. */
  marginMm: number;
  /** What shows in the margin between subject and cut line. 'subject': its own colours carried on past its edge (build/marginBleed.ts). */
  marginFill: 'source' | 'subject' | 'white' | 'paper';
  /** Fill interior holes? 'auto' decides from tool + hole size (scissors rarely cut holes). */
  fillHoles: boolean | 'auto';
  /** 0..1 extra tool-specific roughness on top of what skill implies. */
  roughness: number;
  /** Changing the seed ("re-cut") produces a new random but deterministic cut. */
  seed: number;
  /** Build-time only (never saved): stamped out with a paper punch (Hole-Punch Dots), so the outline is exact at every level. */
  punched?: boolean;
  /** Build-time only (never saved): the Burned edge eats in unevenly (cut/eaten.ts), as on cards made since Project.burnedAs. */
  eaten?: boolean;
  /** Build-time only (never saved): a child's Burned edge has big scoops as well (cut/eaten.ts heldMm), Project.burnedAs 3. */
  held?: boolean;
  /** Never stored: how the hand's cut is drawn, from the layer's drawV (model/look.ts). Absent = as in 1.0.0; 2 = slipping knife, snipped small holes. */
  v?: 2;
  /** Never stored: from drawV 3. A tag or sliver that hangs by a hair of paper comes off a scissors cut (cut/snips.ts dropHanging). */
  tagsFall?: true;
  /** Never stored: from drawV 4. Cut as a real hand cuts: square corners off square (cut/offSquare.ts), straight snips and roughing cuts, rougher burnt and torn outlines. */
  handCut?: true;
  /** Never stored: from drawV 5. Folded-over slivers lie on the edge the piece ends with, nearly flat (cut/lips.ts), and a slit's lips do not spring up. */
  lips?: true;
  /** Never stored: from drawV 7. From Weekend crafter up scissors follow a curve in long arcs, with few and pointed marks of a new grip (cut/steered.ts). */
  steered?: true;
  /** Never stored: from drawV 12. Up to Kindergarten two snips of scissors meet as a hand can make them meet: no steps and tabs (cut/clumsyJoins.ts). */
  clumsyJoins?: true;
  /** Never stored: from drawV 13. Below Weekend crafter scissors go round a curve in a few soft sweeps with tighter turns between, not in straight snips (cut/roundByHand.ts). */
  roundByHand?: true;
  /** Never stored: from drawV 7. The pale cut side is wide here and gone there (model/rimWander.ts), and a light letter cut out of dark print is cut at the letter. */
  unevenRim?: true;
  /** Never stored: from the layer's coreV. The pale cut side is as broad as the blades leaned, snip by snip (cut/lean.ts). */
  leans?: true;
  /** Never stored: from drawV 9. From Weekend crafter up a round piece of a few mm is a round, not a polygon (cut/smallRound.ts). */
  smallRound?: true;
  /** Never stored: from drawV 10. Patterned scissors cut straight snips whose joins show a hand: the pattern misses there (cut/snipJoins.ts).
   * 2 (drawV 11): the blades are set in again in the last tooth, a little off, and the pattern stays out of the subject of a photo (cut/seatedJoins.ts). */
  snipJoins?: true | 2;
}

export interface PaperParams {
  type: PaperTypeId;
  /** Handmade paper only: which of the card's own sheets (Project.sheets). */
  sheetId?: ID;
  /** Never stored: the recipe of that sheet, put here when the look is resolved (model/look.ts). */
  sheet?: HandSheet;
  /** Paper colour override (for solid/unprinted pieces, or tinting the paper base). null = paper default. */
  tint: RGB | null;
  printMode: PrintModeId;
  /** Halftone screen in lines per inch (only for halftone-like print modes). Lower = more visible dots. */
  halftoneLpi: number;
  /** 0..1 crumple / handling creases. */
  wrinkle: number;
  /** The wrinkles are folds of a sheet that was really crumpled (sheet/folds.ts). Absent = as they were drawn before there were folds. */
  folds?: 1 | 2;
  /** Gift wrap: what was printed on the sheet before. Absent = nothing, as before there was this (a new shape of gift wrap has words: ShapeLayer.usedV). */
  used?: import('./usedPrint').UsedPrint;
  /** Never stored: which roll it was cut from, put here when the look is resolved (model/look.ts): all of a card's gift wrap of one colour and print is from one. */
  usedRoll?: number;
  /** Never stored: of a page, how much of its other side shows through, put here where its pieces are made (build/shapes.ts): it is painted with the print, and showThrough is 0. */
  usedThrough?: number;
  /** 0..1 yellowing, fading and wear. */
  aging: number;
  /** Overrides of the paper type's physical constants (undefined = use paper type). */
  thicknessMm?: number;
  gloss?: number;
  showThrough?: number;
  /** 0..1 how alike the sheets and spots of this paper are (model/materials.ts: cheap stock varies in thickness, colour and how it takes ink); undefined = 1. */
  evenness?: number;
  /** 0..1 how badly a home printer printed the picture on it (build/homePrint.ts: bands, pale ink, inks beside each other); from the maker's skill (model/materials.ts), undefined = 0. */
  printFaults?: number;
  /** Never stored: from the card's mark printedAs (model/look.ts). Absent = a picture on uncoated paper keeps the screen's colours, as before. */
  homeInk?: true;
  /** Watercolour paper only (slider Water): how much water it is painted with, 0..1 (0 = a crisp print, undefined / 0.5 = the designed look, 1 = twice as much). */
  inkBleed?: number;
  /** EXPERIMENT (exp/crayon): hand-drawn crayon / felt-tip / pencil / paint strokes (build/marks). */
  marks?: import('../build/marks/types').Marks;
  /**
   * Build-time only (never saved): the piece is a sticker on clear film. The albedo alpha then carries the printed-ink coverage
   * (the film is see-through where there is no ink), and the shader's u_clear turns that into the piece's own alpha.
   */
  clearFilm?: boolean;
  /** Never stored: from drawV 5. The pencil line round the template is drawn where the shape was, into the print (cut/templateLine.ts). */
  template?: true;
  /** Never stored: from the card's mark tracedAs (model/look.ts). Of that line only short remains are left, at the cut (cut/templateLine.ts). */
  remains?: true;
  /** Never stored: from the layer's coreV and how worn it is, 0..1: so much of the print is rubbed off at corners and creases (build/rubbed.ts). */
  rub?: 1 | 2;
  /** (never saved, as rub: from Project.crackedAs 2) Along a fold its print breaks in a line with short cracks to the side (build/rubbed.ts). */
  splits?: 1;
  /** (never saved, as rub: from Project.rubbedAs) The print at its corners is rubbed by build/edgeWear.ts, and not by build/rubbed.ts. */
  edged?: 1;
  /** Never stored: from drawV 6. The piece is shaded with the grain it is cut with (build/oneGrain.ts). */
  oneGrain?: true;
  /** Build-time only (never saved), with clearFilm: the skill of whoever rubbed the sticker down (its die cut is always top skill). */
  filmSkill?: number;
  /**
   * Build-time only (never saved): a sticker of the newer look (StickerAttr.v 2 and 3), stuck with its own adhesive: how well it
   * was rubbed down, 0..1 (1: no air under it). It does not curl or wear like paper.
   */
  vinyl?: number;
  /** Build-time only (never saved): that sticker shines evenly in 3D paper (StickerAttr.v 3). */
  evenSheen?: true;
}

export interface GlueParams {
  type: GlueTypeId;
  /** 'stitched' only: the thread's colour and the stitch (absent: red, running stitch). */
  thread?: string;
  stitch?: StitchKind;
  /** 0..1 how much adhesive is used (coverage under the piece). */
  amount: number;
  /** 0..1 how messy: smears / squeeze-out / overspray beyond the piece edge. */
  mess: number;
  /** 0..1 how much unglued edges and corners lift and curl. */
  lift: number;
  /**
   * 0..1 how hard the piece was pressed down (optional). Absent = the default of the maker's skill (glue/contact.ts
   * defaultPressing); an explicit value equal to that default changes nothing.
   */
  pressing?: number;
  /**
   * How an explicit pressing is drawn. Absent = as in 1.0.0 (squeeze-out width and wet cockle only); 2 = it also presses
   * the edges down or leaves them standing up (glue/contact.ts pressedLift). Set when the Pressing slider is moved.
   */
  pressingV?: 2;
  /** 'stitched' only: 2 = sewn flat, with thread as good as the hand (craftbox/stitches.ts). Set when Stitched is chosen; absent = as in 1.0.0. */
  sewV?: 2;
  /** With sewV 2: a careless hand's holes are torn, laced holes (craftbox/thread.ts). Absent = needle holes, as before. */
  holeV?: 2;
  /** With sewV 2: 1 = the needle hole fits its thread and two stitches share the hole at a corner (craftbox/thread.ts). Absent = as before. */
  fitV?: 1;
  /** Hot glue only: 1 = its threads are as thick along the way as the melt drew them out (glue/strings/). Not stored by the program: it comes with drawV 11 (model/look.ts). Absent = as before. */
  threadV?: 1;
  /** Never stored: from the layer's drawV (model/look.ts). Absent = glitter-glue curl and slide on glossy paper drawn as in 1.0.0.
   * 3 (drawV 8): 2, and a glue stick's strokes go as a hand's do (glue/stickHand.ts). */
  v?: 2 | 3;
  /** White and glitter glue still wet: opaque and glossy. Absent = dried (the default at every skill level). */
  wet?: boolean;
}

export interface PieceLook {
  cut: CutParams;
  paper: PaperParams;
  glue: GlueParams;
  /** Derived, never stored: a task's own level where the card gives it one and it differs from cut.skill (model/tasks.ts). */
  hands?: { gluing?: number; tidiness?: number; materials?: number };
}

export interface LookOverrides {
  cut?: Partial<CutParams>;
  paper?: Partial<PaperParams>;
  glue?: Partial<GlueParams>;
}

// ---------------------------------------------------------------------------
// Layers
// ---------------------------------------------------------------------------

export interface Transform {
  /** Centre position in canvas px. */
  x: number;
  y: number;
  /** Radians, clockwise in screen space. */
  rotation: number;
  /** Uniform scale relative to the layer's natural size (the layer's vertical factor). */
  scale: number;
  /**
   * Width / height stretch (edge handles, Width and Height fields). Absent = 1 (no stretch, and a project without it is
   * byte-identical to one written before it existed). The layer's own horizontal factor is `scale * aspect`, its vertical
   * factor `scale`, applied in the layer's own axes before `rotation` (flipX still mirrors horizontally). Limits 0.05..20
   * (engine/layerGeometry.ts ASPECT_MIN / ASPECT_MAX). The layer matrix honours it for every kind, but nothing sets it on tape
   * strips (their edge handles change lengthMm / widthMm) or glue smears (no size).
   */
  aspect?: number;
  flipX: boolean;
}

export type LayerKind = 'image' | 'text' | 'shape' | 'tape' | 'glue' | 'glitter' | 'craft';

export interface LayerBase {
  id: ID;
  /** When the piece was glued down (ms since the epoch; set by Fix in place). Absent = long ago, glue set (DOC-088). */
  gluedAt?: number;
  /** It was sewn once and the thread is cut: the needle holes stay in it (model/sewn.ts). */
  pricked?: true;
  /** Pin holes through this piece, per pins layer that made them: flat x, y, radius in its own coordinates (craftbox/pins.ts). */
  punctures?: Record<string, number[]>;
  /** Version mark of how a piece is made and drawn: set on pieces made from now on; absent = as in 1.0.0 (look.cut.v, look.glue.v). */
  /** Version mark of how a piece was handled (photo and 3D paper): a knocked corner now and then, and in 3D paper the bends a photo gives. Absent = neither. 1: corners drawn by the 3D views only (three/scene3d/corners.ts). 2: worn corners in every view (build/cornerPiece.ts). 3: a knocked one of them is pressed blunt, not broken off. 4: paper that a clumsy hand held has given way in a fold here and there, and has no even wave (raytrace/shape/grips.ts). */
  handV?: 1 | 2 | 3 | 4;
  /** In a photo, felt (of other papers nothing reads it): 1 = where its face is steep because it is bent, over the edge of another piece or in a lifted corner, it is shaded as a bent face (raytrace/matter/pile.ts). Absent = lit there as a cut side is, as before. */
  bentV?: 1;
  /** Version mark: the white core of printed paper shows where the blades leaned, and where a worn piece lost its print. Absent = the even or waving rim of before, and no print lost. */
  coreV?: 1;
  drawV?: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;
  /** Render only (craftbox/backSide.ts): the reverse of a sewn thing, seen from the page behind. Never saved. */
  reverse?: true;
  /** Render only, with `reverse`, of writing: where its middle is on the page it was written on, canvas px. */
  writtenAt?: [number, number];
  kind: LayerKind;
  name: string;
  visible: boolean;
  locked: boolean;
  transform: Transform;
  /**
   * Extra height (mm) of this layer above what it is glued onto (foam pads, curl...).
   * Multiplied by the project style's depthScale. Paper thickness is added automatically.
   */
  elevationMm: number;
  opacity: number;
  /** Per-layer overrides; anything unset follows the project style. */
  look: LookOverrides;
  /** Base seed for any randomness of this layer (placement jitter, letter jitter...). */
  seed: number;
  /**
   * The transform.scale this piece's edges were cut at (CUT-081, CUT-086). Absent = the current scale (a project without it
   * is byte-identical to one written before it existed). While set, the builder cuts at this scale and the renderer just
   * magnifies the existing cut; state/recutRules.ts moves it when a resize crosses the +-13 % band.
   */
  cutScale?: number;
  /**
   * Paper grain angle of this piece (radians, piece frame; absent = 0, so a project without it is byte-identical to one
   * written before it existed). model/grain.ts grainAngleFor adds the layer's rotation, flip and quarter turn. No UI yet (PAP-40).
   */
  grainAngle?: number;
  /** What fire left on it (model/burn.ts), in its own coordinates: it goes where the layer goes. */
  burn?: BurnMap;
  /** What spilt cocoa left on it (model/spill.ts), in its own coordinates. Absent = clean. */
  spill?: SpillMap;
  /** Holes poked through it (model/pokes.ts), in its own coordinates. Absent = none. */
  pokes?: import('./pokes').Pokes;
  /** Creases and puckers put on it one at a time (model/pinches.ts), in its own coordinates. Absent = none. */
  pinches?: import('./pinches').Pinches;
  /** It was thrown away and fetched back from the desk (model/fromDesk.ts): torn, one part only, or crumpled. */
  fromDesk?: import('./fromDesk').FromDesk;
  /** Where it reaches over the card's edge: cut off there, or left to stick out. Absent = as the card says (Background.overEdge). */
  overEdge?: 'cut' | 'out';
  /** Glued behind the card (model/candle.ts): seen when the candle is lit. Absent = on the front. */
  behind?: true;
  /** Added by the little sibling (src/sibling). The value is the version. Taking its things off removes exactly these. */
  sibling?: 1;
  /** This piece belongs to something that moves: a door, a pull-up, a jumping jack, a wheel (docs/MECHANISMS.md). Absent = an ordinary piece. */
  moves?: MoveTag;
}

export type MechKind = 'flap' | 'pullup' | 'jack' | 'wheel';

/**
 * What a piece does in a mechanism. The layers themselves are ordinary ones, drawn at rest (door shut, figure down). Where the
 * mechanism is and how far it goes is read from where its pieces lie, so moving, turning and resizing them needs nothing here.
 */
export interface MoveTag {
  v: 1;
  /** Which mechanism: its pieces share the id. */
  id: ID;
  kind: MechKind;
  /**
   * flap: door. pullup: slider, pocket. jack: body, armL, armR, legL, legR, string, pin. wheel: disc, cover, pin.
   * With `on`: the part this piece is stuck to ('still' = the card itself).
   */
  part: string;
  /** Not a part of its own, but a piece somebody stuck to `part`. Without this, what lies under the piece decides. */
  on?: true;
  /** Flap: the edge it hangs from. */
  side?: 'left' | 'right' | 'top' | 'bottom';
  /** The part's own sheet, layer-local px at scale 1: x0, y0, x1, y1. */
  box?: [number, number, number, number];
  /** What it turns around, layer-local px at scale 1. */
  at?: Vec2;
  /** Taken off for a moment, to work behind it (the layer is hidden as well). */
  off?: true;
  /** Pull-up: held up to work on it, moved by this many of the pocket's own px. */
  up?: number;
}

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Photo colour adjustments (CLR-08): the file sent to the printer is edited, the source picture is never changed.
 * Every value is -100..100, 0 = unchanged; a missing field is 0. `v` is the version seam for later migrations.
 */
export interface PhotoAdjust {
  v?: 1;
  /** Darker <-> Lighter */
  brightness?: number;
  /** Softer <-> Punchier */
  contrast?: number;
  /** Muted <-> Vivid */
  colour?: number;
  /** Cooler <-> Warmer */
  warmth?: number;
  shadows?: number;
  highlights?: number;
  /** Colour cast: Greener <-> Pinker */
  cast?: number;
}

/** A photo / generated picture printed on paper and cut out along a mask. */
export interface ImageLayer extends LayerBase {
  kind: 'image';
  /** Photo colour adjustments (CLR-10). Absent = unchanged. */
  photoAdjust?: PhotoAdjust;
  /** Transient (CLR-24 "Show original", hold to compare): build the picture without photoAdjust. Never kept: set and cleared with no undo step. */
  photoAdjustBypass?: true;
  /** Die-cut sticker (model/sticker.ts). Absent = not a sticker. */
  sticker?: StickerAttr;
  /**
   * White border of a print as a photo shop makes it, mm on the card (build/printBorder.ts). It belongs to the rectangle of the print (the
   * crop), so a piece cut to another shape keeps only what the cut leaves of it. Only on photo paper. Absent = none.
   */
  printBorderMm?: number;
  /** Original image (kept in the project so the cut can be redone later). */
  sourceAssetId: ID;
  /** Greyscale mask asset (white = keep), same pixel size as the source. null = whole crop rectangle. */
  maskAssetId: ID | null;
  /** Whole pictures on watercolour paper: the subject the painter works from (ai/paintSubject.ts), a mask of picture `of`. Not a cut. */
  paintSubject?: { of: ID; mask: ID };
  /** Region of the source used (source px). */
  crop: CropRect;
  /** Canvas px per source px at transform.scale = 1. */
  sourceScale: number;
}

export type TextColorMode = 'single' | 'alternate' | 'palette-random' | 'custom';

/** Cut-out lettering: every glyph becomes its own paper piece. */
/** Whose handwriting it is (fonts/handwriting/hands.ts). 'plain' = absent = the one hand there was. */
export type HandId = 'plain' | 'round' | 'narrow' | 'school' | 'capitals' | 'hurried';
export interface TextLayer extends LayerBase {
  kind: 'text';
  /** Die-cut sticker (model/sticker.ts): every letter becomes its own die-cut sticker piece. Absent = not a sticker. */
  sticker?: StickerAttr;
  text: string; // may contain \n
  /**
   * Lines break at spaces past `caps` cap heights (model/textWrap.ts). Set on lettering as it is added; `x`, `y` and
   * `sizeMm` remember where and how big it was then. Absent: only the typed line breaks.
   */
  wrap?: { caps: number; x: number; y: number; sizeMm: number };
  fontId: string;
  /** Cap height in mm. */
  sizeMm: number;
  /**
   * The line became smaller to fit the card in another font (fonts/fitFont.ts): the height the person had, and the one it got.
   * Counts only while `mm` is still its height. Absent = it has the height that was chosen.
   */
  fontFit?: { chosenMm: number; mm: number };
  /** Extra tracking in em. */
  letterSpacing: number;
  /** Line advance as a multiple of the cap height. */
  lineSpacing: number;
  align: 'left' | 'center' | 'right';
  colorMode: TextColorMode;
  /** Colours used by 'single' (first), 'alternate' (cycled) and 'palette-random'. */
  palette: RGB[];
  /** Per-character overrides by index into `text` (used in 'custom' mode; null = palette colour). */
  letterColors: (RGB | null)[];
  /** Wonkiness 0..1: rotation / baseline / size randomness per letter. Absent = as straight as the piece's skill sets letters (fonts/setByHand.ts). */
  jitter?: number;
  /** Optional backing behind each letter. 'font' = whatever the font prefers. */
  backing: 'font' | 'none' | 'chip' | 'outline';
  /** Written by hand instead of cut from paper (fonts/handwriting). Absent = cut-out letters. v: version seam. */
  written?: { v: 1; tool: import('../build/marks/types').MarkTool; strokes?: import('../build/drawing').StoredStroke[]; e?: 2 | 3 | 4; flow?: 1 | 2 | 3; bite?: 1 | 2; dent?: 1 | 2; hand?: HandId; /** Big letters, drawn round and coloured in (fonts/handwriting/blocks.ts). Absent = written. */ block?: 1 };
  /** Colour of backing chips/outlines (null = font decides / per-letter random). */
  backingColor: RGB | null;
  /**
   * How letters clipped out of print are made (fonts/ransom.ts, the headline letters of fonts/printFonts.ts). 2 = as scraps
   * of real pages: headline letters from different headlines cut out with straight snips, newsprint bare where nothing is
   * printed, pictures on magazine pages. Absent = as lettering saved before was drawn.
   */
  clipV?: 2;
}

export type ShapeKind =
  | 'rect'
  | 'circle'
  | 'star'
  | 'heart'
  | 'tree'
  | 'snowflake'
  | 'ornament'
  | 'stocking'
  | 'bell'
  | 'candy-cane'
  | 'gift'
  | 'moon'
  | 'polygon'
  // paper-cut motifs: outlines in model/occasions.ts MOTIFS
  | MotifKind;

export type MotifKind =
  | 'balloon' | 'cake' | 'flower' | 'leaf' | 'egg' | 'rabbit' | 'pumpkin' | 'bat' | 'sun' | 'cloud' | 'house'
  | 'bird' | 'boat' | 'star-hole' | 'crescent' | 'lantern' | 'diya' | 'mortarboard' | 'dreidel' | 'hanukkiah';

/** A shape cut from (usually unprinted) coloured paper: South Park style building blocks. */
export interface ShapeLayer extends LayerBase {
  kind: 'shape';
  /** Die-cut sticker (model/sticker.ts). Absent = not a sticker. */
  sticker?: StickerAttr;
  shape: ShapeKind;
  /** Version mark: cut from gift wrap it has that paper's print, and is crumpled a little, unless chosen otherwise (model/look.ts). Absent = plain, as before. */
  usedV?: 1;
  /** Version mark: cut from a newspaper or a magazine it has that page's print, unless chosen otherwise (model/look.ts). Absent = plain, as before. */
  pageV?: 1;
  /** A snowflake the user folded and snipped (shape 'snowflake'): the cuts, and which of the pieces this is. */
  snow?: SnowPiece;
  /** Layer-local px polygon for shape 'polygon' (freehand lasso cuts). */
  points?: Vec2[];
  /** A window: this shape is a hole through the card and what lies below it (model/candle.ts). Absent = a piece of paper. */
  window?: WindowCut;
  width: number; // natural size, px
  height: number;
  fill: { kind: 'color'; color: RGB } | { kind: 'image'; assetId: ID };
}

export type TapeKind = 'clear' | 'masking' | 'washi' | 'duct' | 'electrical' | 'glitter';

/** A strip of tape stuck on top of things. Centre/rotation from transform. */
export interface TapeLayer extends LayerBase {
  kind: 'tape';
  tape: TapeKind;
  lengthMm: number;
  widthMm: number;
  color: RGB;
  /** For washi: pattern variant. */
  pattern: number;
  /**
   * The hand that laid it (GLU-135): the skill ladder value, read once when the strip was laid, with a version seam.
   * Absent = the plain look (automatic strips, older cards). See glue/tapeSkill.ts.
   */
  laid?: { v: 1 | 2 | 3 | 4; skill: number };
  /** How the flakes of glitter tape are drawn in a photo (model/newMarks.ts TAPE_FLAKES). Absent = as before 31 Dec 2026. */
  flakeV?: 2;
  /** Clear tape shows where it leaves the card (model/newMarks.ts TAPE_EDGE, TAP-006). Absent = as before 1 Jan 2027. */
  edgeV?: 1;
  /** What it holds where it lies (model/tapeHold.ts), written when laid or moved. Absent = holds nothing. */
  holds?: TapeHolds;
  /** Paper tape burns like thin paper (burn/tape.ts); of other tape it says nothing. Absent = a strip made before that: fire makes it shorter and darker, as plastic. */
  charV?: 1;
}

/** The pieces a strip of tape holds, and whether it also reaches the card (then they do not slide). */
export interface TapeHolds {
  v: 1;
  ids: ID[];
  card: boolean;
}

export interface GlueStroke {
  /** Layer-local px points. */
  points: Vec2[];
  widthMm: number;
}

/** Free-painted glue smears (the glue brush tool). */
export interface GlueLayer extends LayerBase {
  kind: 'glue';
  glue: GlueTypeId;
  strokes: GlueStroke[];
  /** Still wet (white and glitter glue): absent = dried. */
  wet?: boolean;
  /** Laid by "Glitter on bright spots": what was found (glitter/spots/record.ts reads and checks it). Absent = by hand. */
  spots?: import('../glitter/spots/record').GlueSpots;
  /**
   * The hand that squeezed the beads: the skill ladder value, version seam. Absent = the project's default skill (glue/strokeHand.ts).
   * over: hot glue laid since it goes over the edges of pieces as one bead (glue/hotSim/over.ts); absent = the drawing of 1.0.0 there.
   * meet: it takes up the paper it lies on (glue/hotSim/meet.ts). foot: and its foot and rim go by that paper everywhere (MeetOn.foot).
   * shade: a thick bead throws a soft shadow on the side away from the lamp (GLU-172, MeetOn.shade; only with foot).
   * gel: glitter glue is a clear gel with its flakes in it, wet or dry; absent, wet glitter glue is milky.
   * 1: as many flakes as ever. 2 (all new glue): about a third of them, in small clusters and bare stretches (GLITTER_GLUE.few).
   * bridge: a piece laid on glue that runs over edges is pressed onto it there (GLU-168, glue/hotSim/pressOver.ts; only with over).
   * thread: the threads the gun pulls are as the melt draws out, cools and falls (glue/strings/); absent, lines of one thickness on the card.
   */
  laid?: { v: 1; skill: number; over?: 1; meet?: 1; foot?: 1; shade?: 1; gel?: 1 | 2; bridge?: 1; film?: 1; thread?: 1 };
}

/** One pour (or the blow) of a glitter layer: the recipe, kept for a later replay (not replayed yet). */
export type GlitterAction =
  | {
      k: 'pour';
      seed: number;
      ink: string;
      size: 'ultrafine' | 'fine' | 'medium' | 'chunky';
      amount: number;
      streamMm: number;
      /** Card mm; null = over all the glue. */
      path: [number, number][] | null;
      skill: number;
      /** A second colour in the same pour: `share` (0.05 to 0.5) of the flakes are `ink` instead. Absent = one colour. */
      mix?: { ink: string; share: number };
    }
  | { k: 'blow'; seed: number; strength: 'gentle' | 'normal' | 'hard'; /** Degrees clockwise from the top of the card, a whole number 0..359 (the pad gives multiples of 45). */ dirDeg: number; skill: number };

/**
 * Poured and blown glitter (the glitter tool). Its flakes live in one binary deposit asset (kind 'glitter'), in absolute
 * card millimetres from the card's top-left; `transform` is the identity and ignored by the render, and the layer has no
 * handles (it is picked in the Layers panel only). See docs/GLITTER.md section 1.3. `normalizeGlitterLayer` (glitter/model.ts)
 * is the clamping seam; `v` is its version.
 */
export interface GlitterLayer extends LayerBase {
  kind: 'glitter';
  /** Layer version: 2 adds `follow` (glitter follows its glue, glitter/follow.ts). */
  v: 2;
  /**
   * The glue layers the glitter sits on and the map (canvas px, [a b c d e f]) from where the deposit was made to where it is
   * drawn now; the deposit itself stays in card mm until a pour or blow bakes it. Absent = glitter that follows nothing.
   */
  follow?: { glue: ID[]; m: [number, number, number, number, number, number] };
  /** 2: the brighter metal of glitter poured since 26 Dec 2026 (glitter/render/look.ts). Absent = drawn as it was saved. */
  metal?: 2;
  /** 'gd' + 16 hex of the deposit's content hash (asset 'assets/<id>.glitter'); null = nothing poured yet. */
  depositId: ID | null;
  /** The recipe, at most 200 actions. */
  actions: GlitterAction[];
  /** Ink ids in lattice order, at most 8. */
  inks: string[];
  /** The counter that keys the RNG of the next action. */
  seq: number;
  stats: { held: number; stray: number; seam: number; offCard: number };
}

/** What is in the craft box: things glued on that are not paper (src/craftbox). */
export type CraftKind = 'cotton' | 'button' | 'eyes' | 'yarn' | 'pin' | 'thread' | 'pins' | 'gold' | 'post' | 'pompom';

/** How a needle's thread lies on top. */
export type StitchKind = 'running' | 'back' | 'cross';

/** A pipe cleaner that stands up from the card, its feet at the first and the last point of its path (craftbox/handle.ts). */
export interface PipeHandle {
  /** From the card to the furthest point of its arch. */
  heightMm: number;
  /** Degrees from upright: more than 0 to the left of the way from its first foot to its last, less to the right. */
  lean: number;
  /** Behind the card: wound round its own legs, or bent flat. */
  ends: 'twisted' | 'flat';
  /** The holes that were made for it (Poke.n), in the card and in what lies there: they go where it goes, and with it. */
  holes?: number[];
  /** Made since: what is left of its twisted ends stands outwards. Absent = it stuck out wherever the last turn ended, often into the handle. */
  endsV?: 1;
}

/** Where a card broke that is mended with gold, layer-local canvas px (craftbox/goldBreak.ts). */
export interface GoldMend {
  v: 2;
  /** In how many parts it broke; where it was hit, or the drawn line. */
  pieces: number;
  from: Vec2[];
  /** `w`: how wide the gold on it is, 1 = the layer's sizeMm. `hair`: it died out, and thins to nothing. */
  cracks: { w: number; line: Vec2[]; hair?: boolean }[];
  /** Missing bits, filled with gold. */
  chips: Vec2[][];
}

export interface CraftLayer extends LayerBase {
  /** Cord: 2 = matt cotton string, plies not quite alike, a short fur, undone ends, in all three views. Absent = the hard even cord. */
  cordV?: 2;
  /** Cord and wool: 1 = it comes to rest as a bundle of strands does (craftbox/rest.ts). Absent = it follows the drawn line, as before. */
  cordSim?: 1;
  /** With cordSim: 1 = pressed flat under paper glued on over it, in 3D paper and photos (craftbox/underPaper.ts). Absent = as high there as beside it, as before. 3 = close beside it, by a finger or a nail, with stretches left open by a poor hand (craftbox/pressClose.ts); 2 = by a hand that pressed here and there, unevenly (craftbox/pressOver.ts); 1 = evenly all along. */
  underV?: 1 | 2 | 3;
  /** With cordSim: 1 = in 3D paper a round body of twisted plies (three/scene3d/strand.ts). Absent = a raised picture with upright sides, as before. 2 (wool only) = its cut ends are full tufts, there and in photos, and its down lies along it. */
  roundV?: 1 | 2;
  /** Cord, wool and buttons: 1 = a bow, and the thread of a button whose ends are on top, is tied with a knot (craftbox/knot.ts). Absent = a flat coil on a bow, and two loose ends on a button, as before. */
  knotV?: 1;
  /** Pipe cleaner and tinsel: 2 = the twist's bundles stand clear of one another, and red or blue film flashes red or blue (craftbox/pipe.ts). Absent = as before. */
  pipeV?: 2;
  /** The fur of a pipe cleaner that stands (model/newMarks.ts PIPE_MARK): broad enough to be dense in a photo. Absent = the thin fur of before 31 Dec 2026. */
  furV?: 1;
  /** Pipe cleaner and tinsel that lie on the card: 1 = in 3D paper a round body, its fur or film round the wire (three/scene3d/stem.ts). Absent = a raised picture with upright sides, as before. 2, tinsel: and in a photo too its strips go round what stands beside it, they do not lie on it (craftbox/aside.ts). */
  stemV?: 1 | 2;
  /** Needle and thread: 2 = sewn flat, with thread as good as the hand. Absent = as in 1.0.0. */
  sewV?: 2;
  /** Cotton wool: 2 = a dense wad with a rim of fine fibres, in all three views (craftbox/cotton.ts). Absent = the see-through tuft of before. */
  cottonV?: 2;
  /** Googly eyes: 1 = in 3D paper and photos each of the two lies on what is under it, 2 = and in photos they are a white card under a clear dome. Pom-pom: 1 = burnt it is a smaller, charred ball, in all three views (craftbox/pompom.ts singed). Tinsel stem: 1 = burnt, its bare wires are left, black and bent (craftbox/tinsel.ts burntStem). Absent = one stiff pair; a picture with a hole in it. */
  bodyV?: 1 | 2;
  /** With sewV 2: torn, laced holes for a careless hand (craftbox/thread.ts). Absent = needle holes, as before. */
  holeV?: 2;
  /** With sewV 2: 1 = the needle hole fits its thread and two stitches share the hole at a corner (craftbox/thread.ts). Absent = as before. */
  fitV?: 1;
  kind: 'craft';
  /** Layer version. */
  v: 1;
  craft: CraftKind;
  /** mm at scale 1: button and eye diameter, yarn thickness, width of the cotton tuft. */
  sizeMm: number;
  color: string;
  /** Yarn only: twisted cord, or soft knitting wool. */
  yarn?: 'cord' | 'wool' | 'pipe' | 'tinsel';
  /** Pipe cleaner and tinsel only: it stands up as a handle. Absent = it lies on the card. */
  handle?: PipeHandle;
  /** Pom-pom only: with thin strips of metal film in it, or plain fluff (craftbox/pompom.ts). */
  pom?: 'tinsel' | 'fluffy';
  /** Drawn line (yarn, drawn cotton) in layer-local canvas px around the transform's x / y. */
  path?: Vec2[];
  /** Needle and thread only: the drawn line (`path` is not used), and how it is stitched. */
  stitch?: StitchKind;
  /** Needle and thread only: a sewn word (then there is no path). */
  word?: string;
  /** Button only: sewn on with a thread of this colour, not glued. */
  sewn?: string;
  /** Through the post only (docs/GOLD_AND_POST.md 2): how rough the trip was, 0..1, and the sheet of creases it left (Project.crease). */
  trip?: number;
  sheet?: ID;
  /** Gold mend only: all the cracks (`path` is the main one). Absent = one tear under a cord of gold, as in cards made before 26 Dec 2026: it stays so. */
  mend?: GoldMend;
  /** Pin holes only: the holes as they were pricked, flat x, y, radius in layer-local canvas px. */
  holes?: number[];
}

export type Layer = ImageLayer | TextLayer | ShapeLayer | TapeLayer | GlueLayer | GlitterLayer | CraftLayer;

// ---------------------------------------------------------------------------
// Project
// ---------------------------------------------------------------------------

export type SurfaceKind = 'none' | 'wood' | 'dark-wood' | 'cutting-mat' | 'linen' | 'kraft-desk' | 'felt' | 'grey-paper';

export interface Background {
  /** The card itself: material + colour. */
  paper: PaperParams;
  color: RGB;
  /** Optional picture printed full-bleed on the card base. */
  imageAssetId: ID | null;
  /** How far the card picture is zoomed in: 1 (the default, absent) just covers the card, up to 4. See model/cardFraming.ts. */
  imageZoom?: number;
  /** Where the zoomed card picture sits, [x, y] each -1 to 1 (0 = centred, absent = centred); the card always stays covered. */
  imageOffset?: [number, number];
  /** How the card's own outline is finished. */
  edge: CutToolId | 'clean';
  /** The card's shape (model/cardShapes.ts). Absent = a rectangle. */
  shape?: import('./cardShapes').CardShape;
  /** Never saved, only on a page taken out of a torn rectangle that opens (pageProject): which page it is, for its fold stays whole. (A shape has its own.) */
  leaf?: import('./cardShapes').Leaf;
  /** Never saved, only on a page taken out of a card with crossedAs on which something lies over the fold (pageProject): which page it is, for there the card goes on. */
  past?: import('./cardShapes').Leaf;
  /** Never saved, only on a page taken out of a card that opens (pageProject): the inside of a sheet with a skin, drawn as its plain back (model/pages.ts asBackSide). */
  behind?: true;
  /**
   * What reaches over the card's edge: cut off there, or left to stick out. Absent = cut off, and nobody has been asked (a card
   * saved before there was the choice: "Update card" lets its pieces stick out; 'cut' it leaves alone). A piece can say otherwise
   * (LayerBase.overEdge).
   */
  overEdge?: 'cut' | 'out';
  /** What the card lies on when the table is shown (Finish showSurface, see model/captureLayout.ts). */
  surface: SurfaceKind;
}

// ---------------------------------------------------------------------------
// Render environment ("Render" tab): lights, room, mood. Every field below is
// optional on disk; a project without Lighting.rig renders exactly as before
// (the classic single lamp). Data tables live in model/sceneData.ts.
// ---------------------------------------------------------------------------

/** Emitter kind. Drives: UI icon/name/defaults, renderer highlight shape, seeded colour jitter, shadow permission. */
export type LightKind = 'lamp' | 'softbox' | 'window' | 'sun' | 'candle' | 'fairy' | 'fire';

/**
 * Room around the card: colour and direction of the ambient light (SH9), and everything gloss/foil/glitter reflects.
 * 'plain' = the classic analytic grey room: no environment texture, no bake.
 */
export type EnvironmentId =
  | 'plain'
  | 'studio'
  | 'daylight-window'
  | 'warm-evening'
  | 'christmas-evening'
  | 'fireside'
  | 'kitchen-morning'
  | 'snowy-daylight'
  | 'candles'
  | 'scanner';

export type FairyPalette = 'warm' | 'multi' | 'cool';

/** Preset ids (data in model/sceneData.ts). Stored as string in SceneRig.presetId; unknown ids load as null. */
export type ScenePresetId =
  | 'warm-evening'
  | 'christmas-evening'
  | 'cosy-fireside'
  | 'candlelight'
  | 'daylight-window'
  | 'snowy-day'
  | 'kitchen-table'
  | 'studio'
  | 'scanner';

/** An extra (fill) light. Direction conventions as Lighting. */
export interface FillLight {
  /** 'f_...', unique within the rig. Seeds the colour/intensity jitter; React key; undo coalescing key. */
  id: ID;
  kind: LightKind;
  on: boolean;
  /** Colour temperature, K, 1800..10000. */
  kelvin: number;
  /** 0..1: its direct light on a flat card relative to the main light. Rendered intensity = this x lighting.intensity. */
  intensity: number;
  /** 0 hard .. 1 very soft = apparent source size. Penumbra slope 0.06+0.26*s; highlight radius mix(0.10,0.40,s) rad. */
  softness: number;
  /** Light comes FROM: 0 = right, 90 = top of the screen. 0..360. */
  azimuthDeg: number;
  /** 5..90 */
  elevationDeg: number;
  /** Emitter to card centre, mm, 300..8000. >= 1e6 means infinitely far (no falloff), stored as 1e9 (FAR_MM). */
  distanceMm: number;
  /** Casts a real piece shadow (2nd shadow slot). At most ONE fill per rig may be true. Never for kind 'fairy'. */
  shadows?: boolean;
}

/** Render environment v2. Absent = classic single lamp, rendered exactly as before. */
export interface SceneRig {
  /** Preset it was made from (UI shows "changed" when it no longer matches). null = custom. */
  presetId: string | null;
  /** Main-light extras. Its direction, strength and softness stay in the Lighting fields. */
  key: { kind: LightKind; kelvin: number; distanceMm: number };
  /** 0..3 fills. MAX_FILLS 3, so at most 4 lights (the shader loop bound RIG_N = 4). */
  fills: FillLight[];
  /** 0 perfectly even .. 1 natural. Card-wide flat-white luminance range <= the main light's cap (scene.ts falloffCap) x unevenness. */
  unevenness: number;
  environmentId: EnvironmentId;
  /** Room yaw, degrees. null = follow the main light: yaw = key azimuth - 120 (rooms are authored for key az 120). */
  envRotationDeg: number | null;
  /** 0..1.5 strength of room reflections on gloss / foil / glitter. 1 = natural. */
  reflection: number;
  /** 0..1.5 brightness of the room's fairy-light strings (reflections only; rooms with hasFairy). 1 = natural. */
  fairyLights: number;
  fairyPalette: FairyPalette;
  /** Photo finish only: the photographer shades the near (bottom) edge by 2-3.5 % (inside the cap) and shows in reflections. */
  photographer: boolean;
  /** true: the paper at the card centre shows exactly the picked colours (before the grade). */
  autoWhiteBalance: boolean;
  /** Camera white balance, K, 2000..10000. Used when autoWhiteBalance is false. */
  whiteBalanceK: number;
  /**
   * -0.5 frosty .. 0 neutral .. 0.5 "Christmas warm" .. 1 very warm.
   * Luminance-preserving tint; colour = blackbody 6500/(1+0.45*grade) K relative to 6500 K.
   */
  grade: number;
  /** -1..+1 stops. Presets: 0. */
  exposureEv: number;
  /** Re-roll of the seeded jitter. Absent = 0. */
  seed?: number;
}

export interface Lighting {
  /**
   * MAIN light (casts the key shadow). Direction the light comes FROM, degrees,
   * 0 = from the right, 90 = from the top (screen up).
   */
  azimuthDeg: number;
  /** Height of the main light above the table, degrees (90 = straight down). */
  elevationDeg: number;
  /** Main light strength 0.2..2: relief and shadow strength. A flat card always shows its albedo. */
  intensity: number;
  /** "Room light" 0..1: magnitude of the ambient. With a rig its colour and direction come from the environment. */
  ambient: number;
  /**
   * Legacy main-light colour, -1 cool/blue .. +1 warm/tungsten. With a rig it is DERIVED
   * (model/scene.ts legacyWarmth) and kept for old readers only.
   */
  warmth: number;
  /** 0 = hard sun, 1 = very soft overcast/window light. */
  softness: number;
  /** Render environment v2. Absent = classic single lamp, rendered exactly as before. */
  rig?: SceneRig;
}

/**
 * The finish: how the card is captured (camera / scanner / clean render, model/capture.ts) and the paper look.
 * Readers never read mode / vignette / grain / showSurface directly: they go through model/capture.ts
 * (resolveCapture, legacyMode, finishPassFields) and model/captureLayout.ts (src/__tests__/legacyFinishReads.test.ts).
 */
export interface Finish {
  /** LEGACY mirror of capture.mode, kept in sync by withCapture(). Old builds read only this. clean = digital; scan = flatbed scanner; photo = photographed on a table. */
  mode: 'clean' | 'scan' | 'photo';
  /** LEGACY mirror. A legacy writer that changes it is routed to the active block by resolveCapture() [R1]. */
  vignette: number;
  /** LEGACY mirror (see vignette). */
  grain: number;
  /** Table shown. The renderer never reads it directly: captureSurround() / captureLayout() [R11]. */
  showSurface: boolean;
  /** 0..2 paper texture strength. 1 = calibrated on real paper. Absent = 1. */
  paperTexture?: number;
  /** 0..1 handling marks (dust, fingerprints, dents, bows, dye-lot drift, kids' trace lines). Absent = 0, bit-exact off. */
  handling?: number;
  /** Never saved: this render is ink for a printer or a pattern, so the sheet lies dead flat and unshaded (sheet/card.ts). */
  pressed?: true;
  /**
   * 0..2 "Edge shadow": the soft shadow where one piece lies on another (render/edgeOcclusion.ts). 1 = like real paper,
   * 0 = off. A new card or a file without the field gets the style's value (STYLE_FINISH_EXTRA); a finish built with
   * no field at all reads 1 at render time.
   */
  edgeOcclusion?: number;
  /**
   * 0..2 "Edge fibres": the loose paper fibres and fuzz along cut and torn edges (render/edgeFibres.ts). 1 = like real paper,
   * 0 = off (clean edges). A new card or a file without the field gets the style's value (STYLE_FINISH_EXTRA); a finish built
   * with no field at all reads 1 at render time.
   */
  edgeFibres?: number;
  /** Absent in files saved before capture modes; resolveCapture() derives it (memoised). */
  capture?: CaptureSettings;
}
export type LegacyFinish = Pick<Finish, 'mode' | 'vignette' | 'grain' | 'showSurface'>;

// ---- capture modes (CAPTURE CONTRACT PART 1, additive). The contract's `RGB` triple is `RGB3` here: this file's
// `RGB` is a hex colour string.

/** Linear (or display) RGB triple, 0..1 per channel. */
export type RGB3 = [number, number, number];
/** Canvas pixels, [x0, y0, x1, y1]. The card is [0, 0, canvas.widthPx, canvas.heightPx]. */
export type Rect = [number, number, number, number];

/**
 * Top-level capture modes, the gallery in the Render tab's Camera section (10 tiles, 3 headings):
 *   Cameras:          camera ("Digital camera"), phone ("Phone camera"), film ("Film"), antique ("Old photo")
 *   Screens and tape: vhs ("VHS tape"), crt ("CRT screen"), retro ("90s computer art")
 *   Copies, renders:  scanner ("Scanner"), render ("Digital render"), clean ("Clean")
 */
export type CaptureMode = 'clean' | 'camera' | 'phone' | 'film' | 'vhs' | 'crt' | 'scanner' | 'render' | 'retro' | 'antique';
export const CAPTURE_MODES: readonly CaptureMode[] = ['clean', 'camera', 'phone', 'film', 'vhs', 'crt', 'scanner', 'render', 'retro', 'antique'];

/** [R13][L7] 'dslr' = "Modern camera"; 'compact' = "2000s digicam" (catalogue early_digital: fixed sensor raster + JPEG). */
export type CameraBody = 'dslr' | 'compact';
/** Sensor size of the 2000s digicam. 0.3 is labelled "Webcam (0.3 MP)". */
export type CompactMp = 0.3 | 1 | 2 | 5;
/**
 * [R12][L4] Film stocks (chip row). UI: Colour | Tungsten | Black & white | Lots of grain | Flash snapshot |
 * Instant photo | Toy camera. 'disposable' = flash snapshot with the orange date ('98 12 24). 'instant' = white frame.
 * 'toy' = plastic-lens camera (phase C).
 */
export type FilmStock = 'colour' | 'tungsten' | 'bw' | 'highspeed' | 'disposable' | 'instant' | 'toy';
/** [R12] "Grain size": '120' Fine, '35mm' Standard, '110' Coarse. */
export type FilmFormat = '120' | '35mm' | '110';
/** Instant print frame. 'auto' picks by card aspect (see instantFormatFor). UI: Auto | Square | Tall | Wide. */
export type InstantFormat = 'auto' | 'square' | 'tall' | 'wide';
/** [L2] 'card' = the export keeps the card's shape (default). 'frame' = "Whole frame": 4:3, card centred, table or black. */
export type CaptureFraming = 'card' | 'frame';
export type VideoSystem = 'ntsc' | 'pal';
/** UI: TV | Flat tube | Computer monitor. 'flat' is the cylindrical flat-face tube (no brand name). */
export type CrtScreen = 'tv' | 'flat' | 'monitor';
export type CrtSignal = 'rgb' | 'composite' | 'vhs';
/** UI: Studio | Clay | Early 3D. Turntable 3/4 view is deferred (needs whole-image re-projection). */
export type RenderVariant = 'studio' | 'clay' | 'early3d';
export type RenderLight = 'softbox' | 'three-point' | 'overhead' | 'mine';
export type RenderBackdrop = 'cove' | 'colour' | 'table' | 'checker' | 'sky' | 'black';
/** UI: 256 colours | 16 colours | Paint program | 1-bit | Pixel art. */
export type RetroVariant = 'colours256' | 'colours16' | 'paint' | 'onebit' | 'pixel';
/**
 * Palettes (generic UI names): adaptive "Best 256 for this card", system256 "Standard 256", web216 "Web safe",
 * desktop16 "Desktop 16", classic16 "Classic 16", paintbox28 "Paint box", mono "Black and white", paper "Printout",
 * console "16-bit console", shades4 "4 shades of green". Exact tables live in render/capture/palettes.ts.
 */
export type RetroPalette =
  | 'adaptive' | 'system256' | 'web216' | 'desktop16' | 'classic16' | 'paintbox28' | 'mono' | 'paper' | 'console' | 'shades4';
export type RetroDither = 'diffusion' | 'ordered' | 'none';
export type RetroResolution = 'low' | 'medium' | 'high';
/** UI: Sepia print | Cyanotype | Tintype. */
export type AntiqueProcess = 'sepia' | 'cyanotype' | 'tintype';

/** A date burned into the picture: camcorder OSD (VHS) or the LED date back of a film camera. */
export interface CaptureStamp {
  show: boolean;
  /** 'YYYY-MM-DD', a real calendar date 1900..2099 ([R10] isStampDate). */
  date: string;
  /** 'HH:MM' 00:00..23:59 or '' (no time line). Film date backs ignore it. */
  time: string;
}

export interface CleanCapture {
  vignette: number;
  grain: number;
}

export interface CameraCapture {
  body: CameraBody;
  /** dslr: sensor noise (ISO). compact: small-CCD noise, blue-dominant chroma off-flash. */
  noise: number;
  vignette: number;
  /** dslr only. 0 = all sharp. CoC-weighted gather on the linear mips [R3]. */
  depthOfField: number;
  focus: 'front' | 'middle' | 'card';
  /** [R14] Veiling glare: LINEAR fraction of all light, no threshold. */
  glow: number;
  /** Lens character: CA + corner softness. */
  lens: number;
  /** compact only. */
  megapixels: CompactMp;
  /** compact only. 0 = best JPEG quality, 1 = heavy 8x8 blocks and ringing. */
  jpeg: number;
  /** compact only (the dslr has no flash in this round). Built-in flash: falloff 3.5 stops, hard shadow below. */
  flash: boolean;
}

export interface PhoneCapture {
  /** Natural -> heavily processed (HDR halos, NR watercolour, oversharpening). */
  processing: number;
  lowLight: number;
  flash: boolean;
  vignette: number;
  /** PHASE 2 (hidden): motion blur / tilt. Kept in the model so files stay forward compatible. */
  handheld: number;
}

export interface FilmCapture {
  stock: FilmStock;
  /** [R12] Through grainScale(): 0.5 = the stock's nominal granularity, 1 = 3x nominal. */
  grain: number;
  /** [R12] "Grain size": '120' Fine, '35mm' Standard, '110' Coarse. */
  format: FilmFormat;
  /** Push processing stops: contrast + grain up, shadows lifted green-cyan (ref: night blacks #091210). */
  push: 0 | 1 | 2;
  /** [R14] Linear red-orange skirt around bright areas, no threshold. Reach 1-3 % of frame width. */
  halation: number;
  fade: number;
  vignette: number;
  lightLeak: number;
  /** Toy camera cross-processing (lifted blue shadows, yellow highlights). Available for every stock under More. */
  crossProcess: number;
  /** On-camera flash: the scene is relit (captureLighting) and falls off from the frame centre. */
  flash: boolean;
  /** [R4][L6] LED date back. Default date '1998-12-24' -> "'98 12 24". Rotated onto the long edge for portrait frames. */
  stamp: CaptureStamp;
  /** [L4] Instant print frame (stock 'instant' only). */
  instant: InstantFormat;
}

export type StampCorner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

export interface VhsCapture {
  wear: number;
  colourBleed: number;
  sharpening: number;
  tracking: number;
  tape: 'SP' | 'LP' | 'EP';
  system: VideoSystem;
  /** [R4][L6] Camcorder OSD. Default show, '1994-12-24' -> "DEC 24 1994" (NTSC) / "24.12.1994" (PAL). */
  stamp: CaptureStamp;
  playOsd: boolean;
  /** Which corner the date/time stamp sits in (default bottom-right). The PLAY marker stays top-left; a top-left stamp sits below it. */
  stampCorner: StampCorner;
  /** Size of the stamp, 0.5 .. 2 (default 1). */
  stampScale: number;
  /** The stamp is sized by the tape's 4:3 picture, so it is not larger on a tall card. False: saved before that, by the frame's height alone. */
  stampFit: boolean;
  /** Viewport only: the tracking band drifts and the picture jitters over time. Default off; exports never move (time 0). */
  animate: boolean;
  framing: CaptureFraming;
}

export interface CrtCapture {
  screen: CrtScreen;
  /** [R9] Default 'rgb' (240p: the classic visible scan lines). 'vhs' takes its signal settings from the VHS block. */
  signal: CrtSignal;
  scanlines: number;
  mask: number;
  curvature: number;
  glow: number;
  reflections: number;
  /** Fast shutter: one field plus a decaying refresh band. */
  refreshBand: boolean;
  framing: CaptureFraming;
  /** 'retro' = the screen shows the 90s computer art picture (retro block) instead of the card. PHASE C, cut first. */
  content: 'card' | 'retro';
}

export interface ScannerCapture {
  /** [L4] "Colour scan" | "Photocopy". */
  kind: 'colour' | 'photocopy';
  /** [R5] Through scannerBlur(). Legacy scans = 0.385. */
  depthBlur: number;
  dust: number;
  lid: 'closed' | 'open';
  showBed: boolean;
  sharpening: number;
  noise: number;
  /** Photocopy: "Black and white" | "Colour". [L5] Punk Zine's new-card default is 'colour'. */
  copier: 'bw' | 'colour';
  /** Photocopy darkness (threshold). */
  toner: number;
  /** Photocopy specks, drum streaks, toner breakup. */
  grit: number;
  /** Copy of a copy: each generation +15 % contrast, softer, more specks. Applied analytically (no iteration). */
  generations: 1 | 2 | 3 | 4;
}

export interface RenderCapture {
  variant: RenderVariant;
  /** Lighting override; 'mine' keeps the user's lights (the note "uses its own lighting" disappears). */
  light: RenderLight;
  backdrop: RenderBackdrop;
  /** '#rrggbb', backdrop 'colour'. */
  backdropColour: string;
  /** Real paper -> CG-clean (edge-aware smoothing of fibre and micro noise). */
  cleanliness: number;
  depthOfField: number;
  focus: 'front' | 'card';
  /** Early 3D only: Phong highlight strength from exaggerated height normals. */
  shininess: number;
  /** Early 3D only: 'thousands' = 16-bit (RGB565 + 4x4 ordered dither), '256' = 256 colours. */
  colourDepth: 'thousands' | '256';
}

export interface RetroCapture {
  variant: RetroVariant;
  resolution: RetroResolution;
  /** 'tall' = the classic 1:1.2 pixel at 'low' resolution of 256/16/paint (square elsewhere). */
  pixelShape: 'tall' | 'square';
  palette: RetroPalette;
  dither: RetroDither;
  ditherAmount: number;
  /** Paint program / pixel art: 1 native px outlines from height steps (+ sprite shading for pixel art). */
  outlines: boolean;
  framing: CaptureFraming;
  /** Whole-frame surround: "Black" | "Desktop teal" (#008080). */
  surround: 'black' | 'teal';
  /** 'flat' = scan-style flat light (default: drawn-art read). 'mine' = the user's lights. */
  light: 'flat' | 'mine';
}

export interface AntiqueCapture {
  process: AntiqueProcess;
  /** Sepia: neutral -> sepia. Cyanotype: 0 classic, 0.5 tea, 1 tannin. Tintype: plate warmth. */
  toning: number;
  age: number;
  /** Foxing, creases, comets, pour lines. */
  marks: number;
  /** White deckle border (sepia/cyanotype) or brass mat (tintype). PHASE C, cut first. */
  border: boolean;
  vignette: number;
  /** Tintype colour sensitivity: 1 = authentic blue-only (reds go black), 0 = modern luma. */
  sensitivity: number;
}

export interface CaptureSettings {
  mode: CaptureMode;
  /** 0 = derived from the project id (deterministic). 1..65535 = "New variation". */
  seed: number;
  /** [L3][R6] 'mood' (default) = Christmas warmth wins. 'device' = like the real device. ONE control: see model/capture.ts PART 4. */
  whiteBalance: 'mood' | 'device';
  clean: CleanCapture;
  camera: CameraCapture;
  phone: PhoneCapture;
  film: FilmCapture;
  vhs: VhsCapture;
  crt: CrtCapture;
  scanner: ScannerCapture;
  render: RenderCapture;
  retro: RetroCapture;
  antique: AntiqueCapture;
}

/** The slice of SceneRig (environment design) that the capture code reads or writes. */
export interface RigWhite {
  autoWhiteBalance: boolean;
  whiteBalanceK: number;
  grade: number;
  exposureEv: number;
}

/** The slice of Project the pure capture functions need. */
export interface CaptureProjectView {
  id: string;
  styleId: string;
  canvas: { widthPx: number; heightPx: number; dpi: number };
  finish: Finish;
  lighting: { rig?: RigWhite };
}

/** 'glitter' = a glitter layer's deposit, 'crease' = a crumpled sheet (binary, not pictures: the picture lists must skip them). */
export type AssetKind = 'source' | 'mask' | 'generated' | 'reference' | 'texture' | 'thumbnail' | 'glitter' | 'audio' | 'crease';

export interface AssetMeta {
  id: ID;
  kind: AssetKind;
  name: string;
  mime: string;
  width: number;
  height: number;
  createdAt: number;
  /** For generated assets. */
  prompt?: string;
  /** e.g. the source image a mask belongs to. */
  parentId?: ID;
  /** Where a reference / mood-board picture came from (reference library pins). */
  source?: AssetSource;
}

export interface AssetSource {
  category?: string;
  file?: string;
  url?: string;
  pageUrl?: string;
  author?: string;
  license?: string;
  description?: string;
}

export interface CanvasSpec {
  widthPx: number;
  heightPx: number;
  dpi: number;
  presetId: string;
}

/**
 * The owner's card-wide choices for how every piece (kinds image, text and shape) is made and stuck down. A piece that
 * stores no value of its own for the field follows it (model/pieceDefaults.ts, model/look.ts resolveLook). Tape and
 * glue layers have neither a skill nor a "stuck down with" and never read it.
 */
export interface PieceDefaults {
  /** Ladder skill 0..1 (model/skill.ts), two decimals: replaces look.cut.skill of the style for pieces that follow. */
  skill?: number;
  /** Replaces look.glue.type of the style (also its per-kind values) for pieces that follow. */
  glueType?: GlueTypeId;
  /** The card started as a dry fit: a piece is Loose until fixed in place (not a choice of the owner's). */
  dryStart?: true;
  /** Levels of their own for single tasks (model/tasks.ts); a task without one follows `skill`. Absent: every task does. */
  tasks?: TaskLevels;
}

/** The tasks of the card maker that can have a level of their own (model/tasks.ts says what each changes). */
export type TaskChannel = 'cutting' | 'gluing' | 'taping' | 'lettering' | 'placing' | 'tidiness' | 'materials';
export type TaskLevels = Partial<Record<TaskChannel, number>>;

/** What a lifted piece left on the card: torn paper fibres, dried glue, or a pale scar where tape / foam sat. */
export type PeelKind = 'fibre-tear' | 'residue' | 'scar' | 'holes';

/**
 * One peel mark (DOC-079..139): a glued piece was moved or removed and left this on the card. Positions are card mm
 * (canvas px * 25.4 / dpi), the box is `w` x `h` mm in the lifted piece's own axes, centred on (x, y), turned by `rotation`
 * (radians, clockwise like Transform). Pure data: deterministic from `seed`, nothing is baked.
 */
export interface PeelMark {
  x: number;
  y: number;
  rotation: number;
  w: number;
  h: number;
  kind: PeelKind;
  /** 0..1 how visible. */
  strength: number;
  seed: number;
  /** The glue that held the piece. */
  glue: GlueTypeId;
  /** The layer it came from (the layer may be gone). */
  layerId: ID;
  /** The skill (ladder 0..1) of the hand that lifted it. */
  skill: number;
  /** The piece's cut outline: rings of [u, v] mm in the mark's own axes (from x, y, before rotation). Absent = the w x h box. */
  outline?: Vec2[][];
  /** A mark on the piece beneath: only what also lies inside this outline (same axes). */
  within?: Vec2[][];
  /** A whole strip of tape was pulled off: it lay along the mark's x axis, w long and h wide (not a corner of a piece). */
  along?: true;
  /** 'holes' only: the needle holes, [u, v] mm in the mark's own axes. */
  points?: Vec2[];
}

/** One sheet of handmade paper: the recipe only, its pixels are made again from it (papermill/maps.ts). */
export interface HandSheet {
  id: ID;
  seed: number;
  /** How even the maker's sheet came out: the skill ladder value when it was made. */
  skill: number;
  /** The colour of the pulp. */
  ground: RGB;
  /** Bits that did not dissolve: their colours and how many there are of each (the shares add up to 1). */
  flecks: { c: RGB; share: number }[];
  /** Where it lies on the desk: its middle, card mm. */
  x: number;
  y: number;
}

export interface Project {
  /** File format id: 'gluesday' is written; 'xmascard' = files/autosaves from before the rename (still read). */
  /** Render only (a page of a folded card on its own): the backs of what is sewn through it. Never saved. */
  sewnBack?: Layer[];
  format: 'gluesday' | 'xmascard';
  version: 1;
  id: ID;
  name: string;
  createdAt: number;
  updatedAt: number;
  styleId: string;
  canvas: CanvasSpec;
  background: Background;
  lighting: Lighting;
  finish: Finish;
  /** The candle behind the card (model/candle.ts). Absent = never lit. */
  candle?: Candle;
  /** Bottom -> top. */
  layers: Layer[];
  /** Layer groups: a sidecar over `layers` (model/groups.ts). Absent = no groups; never an empty set. */
  groups?: GroupSet;
  /** A card that opens (model/pages.ts): the other pages of the folded sheet. Absent = a single card. */
  opening?: Opening;
  /** Sheets of handmade paper made from the desk's scraps. Absent = none. */
  sheets?: { v: 1; list: HandSheet[] };
  /**
   * Pop-up card (popup/): the person's own choices of what stands, by layer id (popup/units.ts Unit.id). Absent, or a
   * piece not named = the program chooses. `v` is the version seam.
   */
  popup?: { v: 1; stand: Record<ID, boolean> };
  /** The toy theatre (theatre/): who plays, as the person chose (model/show.ts). Absent = the program suggests. */
  show?: import('./show').ShowChoice;
  /** The singing-pet film's choices (puppet/model.ts). The card itself is not changed by them. */
  puppet?: import('../puppet/model').PuppetSettings;
  /** What was chosen for the advent calendar (model/advent.ts). Absent = the program's own choices. */
  advent?: import('./advent').AdventSettings;
  /**
   * Card-wide piece defaults (skill, attachment). Absent or empty = use the style; an empty set is never written
   * (project/zip.ts normalizeProject removes it, state/pieceDefaults.ts removes the last field's key).
   */
  pieceDefaults?: PieceDefaults;
  /** Peel marks left by lifted glued pieces (model/peelMarks.ts). Absent = none; never an empty list. */
  peels?: PeelMark[];
  /** What fire left on the card itself (model/burn.ts, canvas px). Absent = never burnt. */
  burn?: BurnMap;
  /** What spilt cocoa left on the card itself (model/spill.ts, canvas px). Absent = clean. */
  spill?: SpillMap;
  /** Holes poked through the card itself (model/pokes.ts, canvas px). Absent = none. */
  pokes?: import('./pokes').Pokes;
  /** Creases and puckers put on the card itself (model/pinches.ts, canvas px). Absent = none. */
  pinches?: import('./pinches').Pinches;
  /** The card was crumpled and smoothed out again (crumple/record.ts): belongs to the sheet, so to all its pages. Absent = never. */
  crease?: CardCrease;
  /** Dry-fit moves kept with the card (DOC-089): where loose pieces sat when a move began. Capped at 200; absent = none. */
  dryFitMoves?: { layerId: ID; footprint: { x: number; y: number; rotation: number; w: number; h: number } }[];
  /** Editing mode (state/mode.ts): 'dry-fit' | 'stuck' | 'keeps'. Absent = derived from the pieces' glue as before. */
  editMode?: 'dry-fit' | 'stuck' | 'keeps';
  /** Scraps on the desk around the card: a seeded event log (desk/types.ts). Absent = clean desk, default settings. */
  desk?: Desk;
  /** What the quick card was made from (quick/composeCard.ts QuickMeta). Absent = not a quick card. The full app keeps it and never reads it. */
  quick?: { v: number };
  /** How Burned edges are drawn: 2 = the fire ate unevenly. 3 = and at Daycare and Kindergarten in big scoops. Absent = a card made before that, which keeps its edges. */
  burnedAs?: 2 | 3;
  /** A card edge that is not plain trimmed is seen without a table too. Absent = a card made before that: drawn as its plain rectangle there, until the edge is picked anew. */
  edgeSeen?: 1;
  /** A card made since wrinkles are folds (sheet/folds.ts): every paper on it has them. Absent = only a paper that says so itself. */
  foldedAs?: 1 | 2;
  /** A card made since a piece nobody has crumpled is wrinkled less at the low skills (model/materials.ts wrinkleEased). Absent = as before. */
  easedAs?: 1;
  /** Cards made since pictures on uncoated paper have only a home printer's colours (build/homeInk.ts). */
  printedAs?: 1;
  /** A card made since the fold of an opened card is a soft valley with only a faint worn trace (raytrace/shape/foldMark.ts). Absent = its fold looks as it did. */
  softFold?: 1;
  /** A card made since its photos are finished as a camera does it: white up to white, a little more contrast, sharper edges (raytrace/photo/finish.ts). Absent = its photos are as they were. */
  finishedAs?: 1;
  /**
   * A card made since its photos show a trace of dust, as much as its handling marks say (raytrace/matter/dust.ts, RND-223). Absent = none.
   * 2: every page of a folded card has its own; 1 = all pages have that of the front, as it was at first.
   */
  dustedAs?: 1 | 2;
  /** A card made since the leaves of a standing card bend a little, in photos and 3D paper (ui/pages/card3d/leafBend.ts). Absent = they stand straight. */
  curledAs?: 1;
  /** A card made since, in photos, the rims of its cut pieces and the outer fold of the card are uneven as paper is (raytrace/shape/rims.ts, RND-227). Absent = as before. 2: but the side of grey board stands upright. */
  rimmedAs?: 1 | 2;
  /** A card made since, in photos, its foil mirrors the room round it: window or lamp, ceiling, dark walls, whoever holds the camera (raytrace/matter/mirror.ts, RND-229). Absent = as before. 2: under clear tape too. 3: and it leaves the light between the other things on the card alone. */
  mirroredAs?: 1 | 2 | 3;
  /** A card made since: the loose fibres one sees on its coloured paper are mostly of the sheet's own colour, half sunk in, of many lengths and unevenly strewn; some sheets have hardly any, smooth card none (model/pulp.ts looseOf, PAP-076). Absent = as before. */
  fibredAs?: 1;
  /** Coloured paper and grey board as measured on real sheets (model/measuredPaper.ts, PAP-077): grain, flecks, the board's colour. 2: only blue sheets have stray orange fibres. 3: and the flecks of bright sheets are as plain as measured. */
  measuredAs?: 1 | 2 | 3 | 4;
  /** A card made since: of the pencil line round a template only short remains are left, running into the cut and out of it, in every view (cut/templateLine.ts, CUT-239). Absent = as before. */
  tracedAs?: 1;
  /** A card made since: the rims of poked holes are bent paper in 3D paper too, as they are in photos (three/scene3d/bentRims.ts). Absent = a painted rim on flat paper there. */
  pokedAs?: 1;
  /** A card made since the creases of its foil run out over the cut edge, and no thickness and no white core shows there (sheet/foilEdge.ts, RND-231). 2: in a photo they belong to the piece and go with it, and its edge has the same bends there as in 3D paper (1: to the place on the table). Absent = as before. */
  foiledAs?: 1 | 2;
  /** A card made since: print and writing that were on a sheet when it was crumpled, wrinkled or creased by hand are broken along those very creases, and a little dirt stays there (build/worn.ts, CUT-245). Absent = only large coloured areas showed it, writing never. */
  /** 2: the coat of glossy paper splits into white hairlines there (sheet/coatCracks.ts, CUT-248). */
  crackedAs?: 1 | 2;
  /** A card made since: print is rubbed off at the sharp corners of a piece and round the holes it had before it was glued, by the handling of the card and by the hand (build/edgeWear.ts, CUT-247). Absent = whole there. */
  rubbedAs?: 1;
  /**
   * A card made since it stands on both its legs: a tent whose fold is askew gives a little, so that all four corners are on the table, and an
   * unevenly cut foot that would touch on too narrow a line is pressed down (ui/pages/card3d/legs.ts, raytrace/shape/standing.ts). Absent = as it stood.
   * 2: also one that stands on a foot narrower than itself (a heart), which was held up by its creases.
   */
  leggedAs?: 1 | 2;
  /** A card made since, crumpled and folded: in 3D paper its creases run up to the fold and over it, as in photos (ui/pages/card3d/book.ts foldGives). Absent = they fade out over the last 20 mm. */
  creasedAs?: 1;
  /** A folded card made since: what reaches over the fold on an inside page or the back goes on over the other leaf, with a round bend as stiff as it is (ui/pages/card3d/book.ts, docs/research/OVER_FOLD.md). Absent = craft things ran straight on through that leaf, and paper was cut off at the fold. */
  crossedAs?: 1;
  /** A card made since its glued pieces lie on what is under them spot by spot: on a lap at the lap, and down on the card beside it, in every view (three/scene3d/lieDown.ts, engine/stacking.ts). Absent = in a photo a narrow piece stayed level with the highest thing it touched, and Standard lifted it as a whole. */
  liesAs?: 1;
  /** The edge of a card with a shape, cut with pinking or deckle scissors: the blades are set in again in the last tooth, as on pieces (cut/seatedJoins.ts). Absent = as before. */
  snippedAs?: 1;
  /** A card made since, in photos, its wooden table is boards cut from a log: grain that runs on, fine pores, no drawn rings (raytrace/photo/boards.ts, RND-232). 1: the table is as new. 2: its surface is worn by years of use (photo/used.ts). Absent = as before. */
  woodAs?: 1 | 2;
  /** A card made since, folded out of paper with a skin (foil, glitter card, gift wrap): inside it shows the plain back of that sheet, and its back page the same side as its front (model/pages.ts). Absent = every page has the skin. */
  backedAs?: 1;
  /** Dark paper has the grey sheen of its own surface in a photo (raytrace/materials.ts). Absent = as before 31 Dec 2026: nearly black. */
  sheenAs?: 1;
  /** A card made since shows that hands made it, at the low skills: glue past an edge, colour that rubbed off, finger marks, worn corners (src/marks, RND-240). Absent = clean, as before. */
  markedAs?: 1;
  /** Metadata of binary assets stored in the project (originals, masks, generated, references). */
  assets: Record<ID, AssetMeta>;
  /** Mood-board / reference images kept with the project. */
  referenceAssetIds: ID[];
}

// ---------------------------------------------------------------------------
// Registries (definitions live in model/*.ts)
// ---------------------------------------------------------------------------

/** Physical/optical constants of a paper type. Values are used by the cut builder and shaders. */
export interface PaperType {
  id: PaperTypeId;
  name: string;
  description: string;
  /** Unprinted surface colour. */
  baseColor: RGB;
  /** Colour revealed in cut/torn edges (white core of printed paper; same as base when dyed through). */
  coreColor: RGB;
  /** Back side colour (dog-ears, folds). */
  backColor: RGB;
  dyedThrough: boolean;
  thicknessMm: number;
  /** 0 matte .. 1 mirror-like coating. */
  gloss: number;
  /** Surface bump strength 0..1. */
  roughness: number;
  /** Fibre feature size in mm and visibility 0..1. */
  fiberScaleMm: number;
  fiberStrength: number;
  /** Light passing through (tissue, vellum) 0..1. */
  translucency: number;
  /** Back-side print bleeding through 0..1. */
  showThrough: number;
  defaultPrint: PrintModeId;
  /** 0..1 how much ink soaks/dulls (newsprint high, photo paper ~0). */
  inkAbsorption: number;
  /** Length of loose fibres at torn edges (mm). */
  tearFiberMm: number;
  /**
   * Edge fuzz density factor (docs/EDGE_FIBRES.md 5.1): the multiplier of the loose-fibre count along cut and torn edges.
   * 1 = printer paper (the reference), 0 = no fibres at the face (foil, glitter), 0.25 = coated photo base, 1.4 = soft pulp.
   */
  edgeFuzz: number;
  /** Width of the white core band at torn edges (mm). */
  tearCoreMm: number;
  /** 0..1 how much it buckles/wrinkles under wet glue. */
  cockle: number;
  /** 0..1 stiffness (stiff card lifts at corners as flat planes; thin paper curls). */
  stiffness: number;
  metallic?: number;
  sparkle?: number;
}

export interface CutToolDef {
  id: CutToolId;
  name: string;
  description: string;
  /** Default margin (mm) a person leaves with this tool. */
  defaultMarginMm: number;
  canCutHoles: boolean;
}

export interface GlueTypeDef {
  id: GlueTypeId;
  name: string;
  description: string;
}

export interface ProjectStyle {
  id: string;
  name: string;
  description: string;
  /** Defaults for every piece. */
  look: PieceLook;
  /** Extra defaults per layer kind (e.g. lettering uses construction paper). */
  lookByKind?: Partial<Record<LayerKind, LookOverrides>>;
  /** Multiplies layer elevations: 2.5D diorama ~3-6, flat cartoon ~0.2. */
  depthScale: number;
  /** Elevation given to newly created layers (mm). */
  defaultElevationMm: number;
  /** Shadow strength multiplier and softness multiplier. */
  shadowStrength: number;
  shadowSoftness: number;
  /** Max random rotation (radians) applied when placing new pieces (crooked kid placement). */
  placementJitter: number;
  background: Partial<Background>;
  /** May carry `rig` (the style's render environment). */
  lighting: Partial<Lighting>;
  /** May carry paperTexture and handling. */
  finish: Partial<Finish>;
  /** Default lettering font for new text layers. */
  fontId: string;
  /** Default colour palette (text, shapes). */
  palette: RGB[];
  /** UI theme that suits this style (user may ignore). */
  uiTheme?: string;
}
