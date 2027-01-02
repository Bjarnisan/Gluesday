/**
 * scene3d: the card as a neutral 3D scene, shared by every 3D render mode (three.js, ray tracing). Plain arrays and numbers, no
 * renderer, no GL, no DOM.
 *
 * WORLD: millimetres, RIGHT-HANDED. x = right, y = towards the top edge of the card (world y = -canvas y), z = up, out of the
 * card towards the camera. Table = plane z = 0; the card lies on it, its top-left corner at (0, 0), so the card spans
 * x 0..W, y -H..0 and its face is at z = card thickness (up to a millimetre more where the card bows).
 *
 * MESHES: closed and indexed, no degenerate triangles; counter-clockwise seen from outside (cross(b-a, c-a) points out).
 * Vertices are split between the parts of a sheet (sharp paper edge), but their POSITIONS coincide exactly, so the solid is
 * watertight. Index ranges are ordered front, back, wall.
 */
import type { BuiltPiece } from '../../build/types';
import type { CutToolId, PaperType, RGB3 } from '../../model/types';
import type { RigGpu } from '../../render/contracts';
import type { StrandPart } from './strand';

export type SheetPart = 'front' | 'back' | 'wall';

export interface Mesh3D {
  /** xyz per vertex, mm. */
  position: Float32Array;
  /** Unit normals. front / back: of the smooth sheet surface; wall: outward, smoothed along gentle curves. */
  normal: Float32Array;
  /**
   * 0..1 into the sheet's albedo AND fields rasters; (0, 0) = the FIRST pixel row, top-left (upload without a vertical flip).
   * Front and back share the uv of the same spot; wall: the uv of the outline point (both rims).
   */
  uv: Float32Array;
  /**
   * vec2, mm on the flat sheet (it does not stretch over bends), x ALONG THE GRAIN (machine direction): no separate grain angle
   * is needed. wall: x = length along the outline, y = depth from the front face (0 .. thickness).
   */
  paperMm: Float32Array;
  /** Distance to the nearest cut edge, mm (0 on the outline and on walls, clamped at the piece's pad). */
  edgeMm: Float32Array;
  /**
   * How near fire came, 1 - mm to the outline of what burnt away (0 a millimetre or more off, and where nothing burnt): the paper of
   * a burnt sheet is char close to it (three/material CHAR_FACE_MM). Absent = 0.
   */
  nearFire?: Float32Array;
  /** vec2: where the point was, world x and y, before the page it is on was turned: what Ink3D.toUv reads. Absent = position. */
  inkXY?: Float32Array;
  /**
   * vec4, on every mesh of a scene with `leaves`: where the point is on its own page (x, y as on the flat page), the number of its leaf
   * (place in Scene3D.leaves + 1), its height over that page's face, mm.
   */
  onLeaf?: Float32Array;
  index: Uint32Array;
  /** The same in fewer triangles, for shadows (bentRims.ts): an index of its own over the same points, its groups as below. Absent = the mesh itself. */
  cast?: { index: Uint32Array; groups: Mesh3D['groups'] };
  /** Index ranges (start / count in INDICES), always front, back, wall in this order. */
  groups: { part: SheetPart; start: number; count: number }[];
}

export type SheetKind = 'card' | 'paper' | 'flap' | 'tape' | 'film';

/**
 * A film whose look is painted by the app's own glue / tape / glitter passes (engine-side, needs GL): transparent where it is not.
 * A renderer without them shows faceColor with `opacity`, or skips kind 'film'.
 */
export interface Decal {
  /**
   * 'layer': a tape, glue or glitter layer; 'under' / 'over': the glue under a piece's edge, and tape or beads on top of it.
   * 'flat': what has no shape of its own here (clear stickers, and any kind of layer this scene does not know yet), as a flat picture
   * made by the standard renderer (render/flat.ts): no kind of layer may vanish in 3D.
   */
  what: 'layer' | 'under' | 'over' | 'flat';
  /** What the uv 0..1 covers, canvas mm (y down): x0, y0, x1, y1. */
  rect: [number, number, number, number];
  opacity: number;
}

/** What the surfaces of a sheet are made of. Colours are linear RGB, 0..1. */
export interface SheetMaterial {
  paper: PaperType;
  /** thicknessMm really used (the user can override the paper's). */
  thicknessMm: number;
  /** Colour of the bare face, the exposed core (cut edge, torn band) and the back. */
  faceColor: RGB3;
  coreColor: RGB3;
  backColor: RGB3;
  /** Coloured paper, not a print: the cut and the back show the same colour (model/paperSides.ts). */
  ownColour?: boolean;
  /** The card's picture holds the broken fibres of a crease (pinched.ts): a view that otherwise lays its own card picture shows this one. */
  marked?: boolean;
  /**
   * Printed face: the raster the uv points into, RGBA8, sRGB, NOT premultiplied. ALPHA IS NOT OPACITY: 255 inside the printed
   * subject, 0 in the unprinted margin (rgb there = paper colour). null = use faceColor. Valid a little beyond the outline.
   */
  albedo: { width: number; height: number; data: Uint8ClampedArray } | null;
  /** The card's full-bleed picture (sRGB): picture uv = uv * scale + offset. null on every other sheet. */
  picture: { image: ImageBitmap; offset: [number, number]; scale: [number, number] } | null;
  /**
   * Float32 RGBA, same size and uv as albedo: R signed distance to the cut edge (PIXELS, + inside), G flap mask, B crease / slit
   * darkness, A lift 0..1 (already in the geometry). null for the card and tape. `mmPerTexel` converts R.
   */
  fields: { width: number; height: number; data: Float32Array } | null;
  mmPerTexel: number;
  /** Which face of the paper is up: a folded-over flap shows its back. */
  backUp: boolean;
  /** Cut tool: 'torn' edges are thinned towards the outline in the geometry and show the core across `tornBandMm`. */
  cut: CutToolId | 'clean';
  /** Its cut rim is uneven in a final picture (SheetSpec.rims): 'pale', one pale colour from edge to edge, or 'printed', where the side shows the
   *  white of the core beside the print. 'stiff': a board, whose side stands upright (Project.rimmedAs 2). */
  rims?: 'pale' | 'printed' | 'stiff';
  tornBandMm: number;
  /** Foil with a cut edge of its own (sheet/foilEdge.ts): no core shows beside it. 'back' = a bit of it folded over, bare metal. */
  foil?: 'cut' | 'back';
  /** Photo, foil since Project.foiledAs 2: how the piece lies (build.ts lainAs), so that its creases go with it. */
  lain?: [number, number, number];
  /** 0..1: how far a dull knife or punch pushed the top face down along the cut (cut/scale.ts bladeLip). Absent = not at all. */
  lip?: number;
  /** The template line a child drew and did not quite cut along (render/imperfections.ts): a wandering line beside the cut. */
  trace?: { widthMm: number; wanderMm: number; bias: number; marker: boolean } | null;
  /** Paper that burned with the card (burn/meet.ts): what burned takes no print and no traced line, both would grey it. */
  burned?: boolean;
  /** 0 opaque .. 1: light that passes through (tissue, vellum, clear tape). */
  translucency: number;
  /** 0 matte .. 1 mirror coating; metallic 0..1. */
  gloss: number;
  metallic: number;
  /** Fire has eaten into it: how far a spot of it (sheet mm, y up) is from what is gone, below 0 where it is gone. For photos (raytrace/shape/charred.ts). */
  charred?: (x: number, y: number) => number;
  /** The same, only from the sheet's own edge, when that was cut with fire (in `charred` too): no picture has these marks, a photo makes them. */
  burntEdge?: (x: number, y: number) => number;
  /** That edge was burnt since fire leaves ash, cracks and a brown shade of the paper's own colour (Project.burnedAs). */
  freshEdge?: boolean;
  /** Its wrinkles are folds (sheet/folds.ts). */
  folds?: import('../../sheet/folds').SheetFolds;
  /** How the rim of what fire took of it bends (burntSheet.ts), where that is known already: a folded card, one board with a page on either side. Null: not at all. */
  curl?: import('./burntSheet').Curl | null;
  /** A film whose sheet was drawn along after it was painted (a folded card, near its fold): where a spot of the sheet was then, mm, y up. */
  drawnAt?: (x: number, y: number) => [number, number];
  decal: Decal | null;
  /** Where the clouds of its paper lie: the flat renderer's place on the sheet is [0] * (x, -y) of paperMm + ([1], [2]), mm. */
  clouds?: [number, number, number];
  /** Offsets of procedural texture, so two sheets never show the same patch. */
  seed: number;
}

/** The two lines of a tear in numbers: the channels of a torn piece's fields (build/types.ts) at sheet mm, v up. `mm`: what one unit of theirs is. */
export interface SheetTear {
  mm: number;
  field(ch: number, u: number, v: number): number;
}

export interface Sheet3D {
  /** (final picture) The card itself, torn: a piece has these lines in its own fields. */
  tear?: SheetTear;
  /** (final picture) It was on the card when that was crumpled: its print has cracked where Scene3D.cracks says. */
  cracked?: boolean;
  /** It has the folds of Scene3D.ridges: the card, and what was on it when it was crumpled. */
  ridged?: true;
  /** (final picture) Where its fibres broke: dents and creases (photo.ts Creases). */
  creases?: import('./photo').Creases;
  /** Photo, felt with LayerBase.bentV, or pressed close over a strand (craftbox/pressClose.ts): where its face is steep it is bent, and no cut side (raytrace/matter/pile.ts). */
  bentFace?: true;
  /** Stable: 'card', '<layerId>/<pieceKey>', with '#flap0' etc. */
  id: string;
  layerId: string | null;
  kind: SheetKind;
  mesh: Mesh3D;
  /** Changes whenever the mesh does; the same string = the same Mesh3D object. */
  meshVersion: string;
  /** Changes whenever the rasters or colours do. */
  materialVersion: string;
  material: SheetMaterial;
  /** False for films lying on the paper (smears, glitter): they are far too thin, and their mesh is wider than what is painted. */
  castsShadow: boolean;
  /** The build it came from (uploads can be keyed on piece.version). null for the card and tape. */
  piece: BuiltPiece | null;
}

/**
 * Handwriting and drawing: ink on a sheet. It has no mesh of its own: draw the FRONT of the sheet once more with this picture on it, so
 * it bends with the paper. Writing that lies across several sheets is listed once for each; the topmost one is seen.
 */
export interface Ink3D {
  id: string;
  layerId: string;
  /** Sheet3D.id of what it is on. */
  sheet: string;
  /** Draw it after this many sheets (as Solid3D.above). */
  above: number;
  /** piece.albedo = the ink and piece.ink = its relief and how it mixes (render/inkPass.ts, build/marks/media.ts). piece.version keys uploads. */
  piece: BuiltPiece;
  /** World x, y -> uv of the picture (0..1, top left first): u = m0 x + m2 y + m4, v = m1 x + m3 y + m5. Outside 0..1 there is no ink. */
  toUv: [number, number, number, number, number, number];
  opacity: number;
  /** Mean colour of the sheet (linear). The app mixes ink with the paper in sRGB, a 3D renderer in linear light: render/mixing.ts. */
  under: RGB3;
}

/**
 * The pictures on a craft box thing (button, eyes, yarn, cotton wool). All are width x height, RGBA8, first row on top, read with
 * mesh.uv (0..1). Moving the thing changes neither them nor `version`.
 */
export interface Skin3D {
  /** The same string = the same pictures. */
  version: string;
  /** 'body': the solid thing. 'fuzz': loose fibres and dried glue beside it, see-through (opacity = albedo alpha * (1 - surface b)). */
  part: 'body' | 'fuzz';
  width: number;
  height: number;
  /** Colour (sRGB, not premultiplied), coverage. An `airy` body is as see-through as its coverage says, every other body is opaque. */
  albedo: Uint8Array;
  /** Normal (x, y, z; 0.5 = 0) in the picture's own directions, y down (`turn`); how open the spot is to the light. */
  normal: Uint8Array;
  /** Normal x, y of the glossy surface (a clear dome over a flat eye); how dense its shadow is; how far light creeps round it. */
  light: Uint8Array;
  /** Gloss (above 0.95: seen through a clear dome; above 0.8: dried glue), roughness, 1 where the body is, height of the top / topMm. */
  surface: Uint8Array;
  /** World directions of the picture's x and y axes: x0, y0, x1, y1. */
  turn: [number, number, number, number];
  /** Size of the picture in the world, mm. */
  sizeMm: [number, number];
  /** How high the thing is, and its highest point above the table, mm. */
  topMm: number;
  topZ: number;
  /** Made of fibres (yarn, wool): no hard outline. */
  airy: boolean;
  /** Cotton wool: half of its light goes round inside it. */
  wool: boolean;
  /** Gold: a metal body (its see-through part, the torn lips, is not). */
  metal?: true | 'powder' | 'tinsel';
  /** A white card under a clear dome (googly eyes, CraftLayer.bodyV 2): light comes through its steep foot and falls on the card, in photos. */
  clear?: true;
  opacity: number;
}

/** Glue, foam and craft box things: closed solids without paper structure. */
export interface Solid3D {
  id: string;
  layerId: string | null;
  kind: 'foam' | 'glue' | 'bead' | 'craft';
  /** How many sheets (Scene3D.sheets) lie below it: a renderer that draws see-through glue in order draws it after those. Set by the builder. */
  above?: number;
  /** 'craft' only: uv of the skin; the first topCount indices are what is seen from above, the rest is the underside. */
  mesh: { position: Float32Array; normal: Float32Array; index: Uint32Array; uv?: Float32Array; topCount?: number; onLeaf?: Float32Array };
  meshVersion: string;
  /** 'craft' only; `color` is then its mean colour. */
  skin?: Skin3D;
  /** A pom-pom (pom.ts): which part of it, and per vertex how light its fibre is and how far out (1: the rim of the heart). Fur and film are thin strips with ONE side. */
  pom?: { part: 'inside' | 'fur' | 'film'; shade: Float32Array; tinsel: boolean; /** Not a pom-pom but a wad of cotton wool (cotton.ts). */ wool?: true; /** Fire was at it: its shade runs on down to black (craftbox/pompom.ts toneOf). */ burnt?: true };
  /** Cord or wool as a round body of its own (strand.ts); mesh.uv then lays the picture of its fibres on it. */
  strand?: StrandPart;
  /** A pipe cleaner that stands up as a handle (handle.ts), or lies on the card (stem.ts, `flat`: other things lie on it); in a view that is drawn all the time it is shaded as a pom-pom is (`pom`). `lit`: the tips of its hairs let more light through, and have a brighter rim towards the lamp (PipeHandle.endsV). */
  stem?: { part: 'body' | 'hairs' | 'wire'; tinsel: boolean; flat?: true; lit?: true };
  /** Linear RGB, roughness 0..1, opacity 0..1 (1 = opaque), index of refraction. */
  color: RGB3;
  roughness: number;
  opacity: number;
  ior: number;
}

/**
 * One lamp of the card's rig as an area light. OUTPUT UNITS: a white (albedo 1) unoccluded surface shows, as its linear colour,
 * exactly the sum of `irradianceAt(light, p, n)` over the lights + `ambientAt(scene, n)`: exposure and the camera's white are
 * already in, no pi anywhere (in physical terms: irradiance / pi). A flat card in the middle of the picture gives 1 = its albedo.
 */
export interface AreaLight3D {
  /** Lamp centre (world mm), or null for a lamp at infinity (sun). */
  position: [number, number, number] | null;
  /** Unit vector from the card centre towards the lamp. */
  direction: [number, number, number];
  /** Linear RGB irradiance of a flat face-up surface at the card centre. */
  color: RGB3;
  /** Radius of the emitter disc in mm (position given), or the sine of its half-angle (sun). 0 = hard shadows. */
  radius: number;
  /** The rig's distance falloff, softer than physics on purpose (even light over the card); see irradianceAt. null at infinity. */
  falloff: { d2a2: number; a2: number; tau: number } | null;
}

/** One page of a card that is folded, open or standing: a flat stack of its own, turned as a whole (it bends a little at the fold). */
export interface Leaf3D {
  /** Changes when anything on the page does, not when the page turns. */
  key: string;
  widthMm: number;
  heightMm: number;
  /** Highest thing on the page, over its face. */
  topMm: number;
  /** World direction -> the page's own axes (x right, y up, z out of its face), row by row. */
  toLeaf: number[];
}

export interface Scene3D {
  /** (three/foldShadows.ts) The folds of a crumpled card, finer than the meshes: slope x, slope y (y up), height (mm), 0, every `cell` mm from its upper left corner. */
  ridges?: { key: string; w: number; h: number; cell: number; data: Float32Array };
  /** (final picture) Where print broke in the folds of a crumpled card, over the whole card (RGBA8, colour times coverage). */
  cracks?: { width: number; height: number; data: Uint8Array };
  /** What is drawn over the bent rims of poked holes (bentRims.ts): how the light falls on them, and graphite. */
  rims?: import('./bentRims').RimsOn[];
  /** Changes when anything in the scene does. */
  version: string;
  /** Card width, height, mm; thickness of the card sheet. */
  widthMm: number;
  heightMm: number;
  cardThicknessMm: number;
  /** Something sticks out over the edge of the card: so much room around it takes all of that in, mm. */
  roomMm?: number;
  /** Highest point, mm above the table. */
  topMm: number;
  /** True: the card lies on a visible table (project.finish.showSurface); false: the picture ends at the card edge. */
  table: boolean;
  /** The card first, then bottom to top. */
  sheets: Sheet3D[];
  solids: Solid3D[];
  inks: Ink3D[];
  lights: AreaLight3D[];
  /**
   * Ambient light (same output units as the lights) as the app's folded SH9, IN CANVAS AXES (y down), 9 x rgb:
   * e(n) = c0 + c1*y + c2*z + c3*x + c4*x*y + c5*y*z + c6*(3z^2-1) + c7*x*z + c8*(x^2-y^2), with y = -n.y of this world.
   * `ambientAt(scene, n)` does that.
   */
  ambientSh: Float32Array;
  /** The full rig, for what is not in the lines above (room reflections, white balance). Canvas axes. */
  rig: RigGpu;
  /** The app's own camera: straight above the card centre, looking down. The straight-down EDITING view is orthographic. */
  camera: { position: [number, number, number]; target: [number, number, number] };
  /** false: the sheets do not all lie in one flat stack; light through thin paper is then left out. Absent = flat. */
  flatGlow?: boolean;
  /** The pages of a folded card (at most 4); absent: the scene is one flat stack. */
  leaves?: Leaf3D[];
}
