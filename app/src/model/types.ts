/**
 * Core document model for a card project. Everything here is plain, serialisable JSON
 * (the project file is project.json + binary assets in a zip). Runtime-only data
 * (decoded bitmaps, GPU textures, built pieces) lives elsewhere and is keyed by ids.
 *
 * UNITS: canvas pixels at the card DPI (default 300 dpi, so 1 mm = 11.81 px).
 * Physical sizes (margins, thickness, tape width...) are stored in millimetres and
 * converted with model/units.ts. Angles are radians unless the name says Deg.
 */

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
  | 'foil'
  | 'glitter'
  | 'vellum'
  | 'wrapping'
  | 'parchment';

export type GlueTypeId =
  | 'none'
  | 'glue-stick'
  | 'pva' // white school glue
  | 'rubber-cement'
  | 'spray'
  | 'glitter-glue'
  | 'hot-glue'
  | 'foam-pads' // raised on foam squares (2.5D), no visible glue
  | 'tape-corners'; // held by bits of tape instead of glue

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
  /** 0 = toddler with safety scissors ... 1 = professional. */
  skill: number;
  /** Average margin (mm) left around the subject when cutting it out. */
  marginMm: number;
  /** What shows in the margin between subject and cut line. */
  marginFill: 'source' | 'white' | 'paper';
  /** Fill interior holes? 'auto' decides from tool + hole size (scissors rarely cut holes). */
  fillHoles: boolean | 'auto';
  /** 0..1 extra tool-specific roughness on top of what skill implies. */
  roughness: number;
  /** Changing the seed ("re-cut") produces a new random but deterministic cut. */
  seed: number;
}

export interface PaperParams {
  type: PaperTypeId;
  /** Paper colour override (for solid/unprinted pieces, or tinting the paper base). null = paper default. */
  tint: RGB | null;
  printMode: PrintModeId;
  /** Halftone screen in lines per inch (only for halftone-like print modes). Lower = more visible dots. */
  halftoneLpi: number;
  /** 0..1 crumple / handling creases. */
  wrinkle: number;
  /** 0..1 yellowing, fading and wear. */
  aging: number;
  /** Overrides of the paper type's physical constants (undefined = use paper type). */
  thicknessMm?: number;
  gloss?: number;
  showThrough?: number;
}

export interface GlueParams {
  type: GlueTypeId;
  /** 0..1 how much adhesive is used (coverage under the piece). */
  amount: number;
  /** 0..1 how messy: smears / squeeze-out / overspray beyond the piece edge. */
  mess: number;
  /** 0..1 how much unglued edges and corners lift and curl. */
  lift: number;
}

export interface PieceLook {
  cut: CutParams;
  paper: PaperParams;
  glue: GlueParams;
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
  /** Uniform scale relative to the layer's natural size. */
  scale: number;
  flipX: boolean;
}

export type LayerKind = 'image' | 'text' | 'shape' | 'tape' | 'glue';

export interface LayerBase {
  id: ID;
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
}

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A photo / generated picture printed on paper and cut out along a mask. */
export interface ImageLayer extends LayerBase {
  kind: 'image';
  /** Original image (kept in the project so the cut can be redone later). */
  sourceAssetId: ID;
  /** Greyscale mask asset (white = keep), same pixel size as the source. null = whole crop rectangle. */
  maskAssetId: ID | null;
  /** Region of the source used (source px). */
  crop: CropRect;
  /** Canvas px per source px at transform.scale = 1. */
  sourceScale: number;
}

export type TextColorMode = 'single' | 'alternate' | 'palette-random' | 'custom';

/** Cut-out lettering: every glyph becomes its own paper piece. */
export interface TextLayer extends LayerBase {
  kind: 'text';
  text: string; // may contain \n
  fontId: string;
  /** Cap height in mm. */
  sizeMm: number;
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
  /** 0..1 rotation / baseline / size randomness per letter. */
  jitter: number;
  /** Optional backing behind each letter. 'font' = whatever the font prefers. */
  backing: 'font' | 'none' | 'chip' | 'outline';
  /** Colour of backing chips/outlines (null = font decides / per-letter random). */
  backingColor: RGB | null;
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
  | 'polygon';

/** A shape cut from (usually unprinted) coloured paper: South Park style building blocks. */
export interface ShapeLayer extends LayerBase {
  kind: 'shape';
  shape: ShapeKind;
  /** Layer-local px polygon for shape 'polygon' (freehand lasso cuts). */
  points?: Vec2[];
  width: number; // natural size, px
  height: number;
  fill: { kind: 'color'; color: RGB } | { kind: 'image'; assetId: ID };
}

export type TapeKind = 'clear' | 'masking' | 'washi' | 'duct' | 'electrical';

/** A strip of tape stuck on top of things. Centre/rotation from transform. */
export interface TapeLayer extends LayerBase {
  kind: 'tape';
  tape: TapeKind;
  lengthMm: number;
  widthMm: number;
  color: RGB;
  /** For washi: pattern variant. */
  pattern: number;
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
}

export type Layer = ImageLayer | TextLayer | ShapeLayer | TapeLayer | GlueLayer;

// ---------------------------------------------------------------------------
// Project
// ---------------------------------------------------------------------------

export type SurfaceKind = 'none' | 'wood' | 'cutting-mat' | 'linen' | 'kraft-desk' | 'felt';

export interface Background {
  /** The card itself: material + colour. */
  paper: PaperParams;
  color: RGB;
  /** Optional picture printed full-bleed on the card base. */
  imageAssetId: ID | null;
  /** How the card's own outline is finished. */
  edge: CutToolId | 'clean';
  /** What the card lies on when finish.showSurface is on. */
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
  | 'christmas-evening'
  | 'fireside'
  | 'kitchen-morning'
  | 'snowy-daylight'
  | 'candles'
  | 'scanner';

export type FairyPalette = 'warm' | 'multi' | 'cool';

/** Preset ids (data in model/sceneData.ts). Stored as string in SceneRig.presetId; unknown ids load as null. */
export type ScenePresetId =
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
  /** 0 perfectly even .. 1 natural. Card-wide flat-white luminance range <= 12 % x unevenness. */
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

export interface Finish {
  /** clean = digital; scan = flatbed scanner; photo = photographed on a table. */
  mode: 'clean' | 'scan' | 'photo';
  vignette: number;
  grain: number;
  /** Show the table surface around the card (photo mode). */
  showSurface: boolean;
  /** 0..2 paper texture strength. 1 = calibrated on real paper. Absent = 1. */
  paperTexture?: number;
  /** 0..1 handling marks (dust, fingerprints, dents, bows, dye-lot drift, kids' trace lines). Absent = 0, bit-exact off. */
  handling?: number;
}

export type AssetKind = 'source' | 'mask' | 'generated' | 'reference' | 'texture' | 'thumbnail';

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

export interface Project {
  /** File format id: 'gluesday' is written; 'xmascard' = files/autosaves from before the rename (still read). */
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
  /** Bottom -> top. */
  layers: Layer[];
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
