/**
 * RenderInput (the project and its built pieces, engine/Engine.ts renderInput) -> Scene3D: every piece a real sheet of paper with
 * thickness, lying on whatever is really under it. Pure and deterministic; the same input gives the same bytes.
 *
 *   const builder = new SceneBuilder();          // keeps meshes between calls: only what changed is rebuilt
 *   const scene = builder.build(input, { light });
 *
 * or `buildScene3D(input)` for one scene.
 */
import { bentRims, type LaidRims, type RimsOn } from './bentRims';
import { edgeFire, FIRE_MM } from './edgeFire';
import { cardWearKey } from '../../build/worn';
import { PEELS_ID } from './ids';
import { bareOf, cutOut, heightsAt, putBack, type Box, type Cut, type LayAsk, type LayGot, type Trimmed } from './apart';
import { hexLinear, srgbToLinear } from './linear';
import { handSkill } from '../../model/tasks';
import { bladesLean, rimShare, rimWander } from '../../model/rimWander';
import { leanOut } from '../../cut/lean';
import type { BuiltPiece } from '../../build/types';
import { meanColor, pieceSides, sheetHex } from '../../build/pieceColour';
import { fbm2D, fbmAt } from '../../geometry/noise';
import { marchingSquares } from '../../geometry/contour';
import { fireOf, decodeBurn, hasHoles, sampleBurn, type BurnMap } from '../../model/burn';
import { cardHoles } from '../../holes/drawn';
import { holesIn, wholePaper } from '../../holes/whole';
import { cutAway, cutAwaySteps, distanceTo, keptInside, liesWithin } from '../../geometry/cutAway';
import { ownEdgeAt } from '../../build/ownTear';
import { colouredThrough, sidesOf } from '../../model/paperSides';
import { bounds, pointInRing, rdp, type Ring } from '../../geometry/polygon';
import { framingOf, pictureRect } from '../../model/cardFraming';
import { cottonLook, craftSkill, craftTopMm, handleLook } from '../../craftbox/model';
import { bladeLip } from '../../cut/scale';
import { getPaperSurface, getPaperType } from '../../model/papers';
import { openPage, type PageId } from '../../model/pages';
import type { LayerKind, Project, RGB3 } from '../../model/types';
import type { LightInfo, RenderInput, RenderLayer, RigGpu } from '../../render/contracts';
import { mat3Invert, mat3Mul, mat3Scale, mat3Translate, type Mat3 } from '../../render/glkit';
import { edgeFibresStrength } from '../../render/edgeFibres';
import { computeLight } from '../../render/light';
import { paperGrainAngle, paperSpot } from '../../render/paperGrainAngle';
import { sheetFolds } from '../../sheet/folds';
import { cornerLift, ragged, ragMm } from '../../sheet/foldRag';
import { FOIL_LIFT_MM, FOIL_MM, FOIL_RIM_MM, foilLift, foilOutline, foldedEdge, foldedLift, isCutFoil } from '../../sheet/foilEdge';
import { FACET_SHARE, FOIL_CRUMPLE, facetFoil, fleckOf, photoFoil, type FoilRelief } from '../../sheet/foilRelief';
import { FACET_CELLS } from '../material/noise';
import { paperPbr } from '../material/params';
import { smoothedPicture } from '../../raytrace/smoothed';
import { cardPaperOf } from '../../model/look';
import { beyondCard, foldSide, pastFoldPx, sticksOut, leafOf } from '../../model/cardShapes';
import { layoutOf } from '../../render/capture/caps';
import { wavyEdgeSteps } from '../../render/edgeWarp';
import { cameraFor, resolvePrintMode } from '../../render/Renderer';
import { imperfections } from '../../render/imperfections';
import { hash01 } from '../../render/util';
import { thicknessFor } from '../../render/thickness';
import { cardPinches, cardSheet, type CardSheet } from '../../sheet/card';
import { pinchShape, type PinchShape } from '../../sheet/pinch';
import { cardPicture, FINE_MM, printedPicture, withMarks } from './pinched';
import { hashSeed } from '../../util/random';
import { finish } from '../../util/steps';
import type { SheetFolds } from '../../sheet/folds';
import type { CreaseEdge } from '../../crumple/edge';
import { creaseHeights, heightIn, type CreaseHeights } from '../../crumple/heights';
import { foldShadows, ridgesOf } from '../foldShadows';
import { paintSwell, type PaintSwell } from '../../spill/paintRelief';
import { KeptFew } from './keptFew';
import { bendRadiusMm, CELL_MM, clearOf, covered, type Covered, drapeSteps, GAP_MM, makeGrid, runOut, sampleGrid, smoothed, soften, stamp, latticeUnder, NONE, supportUnder, type Grid } from './heightfield';
import { askHotGlue, dropHotGlue, glueSolidsSteps, hotGlueNear, NEAR_CELL_MM, isSolidGlue, raiseGround, type GlueSite } from './glue';
import { isGlueMesh, type GlueMesh } from './glueMesh';
import { liesOnHotGlue } from '../../glue/onHot';

import { craftSolidsSteps, raiseOnCraft, type CraftSite } from './craft';
import { roundStrand } from './strand';
import { GIVES_MM, tentsOn, type Press } from '../../craftbox/pressOver';
import { CLOSE_MM, layClose, nearClose, STRETCHES, TWO_WAYS_CLOSE } from '../../craftbox/pressClose';
import { bendOver, lowUnder, paperOver, PRESSED_ON, RUBBED, RUBBED_BEND } from '../../craftbox/underPaper';
import { isStuckDown } from '../../glue/stuckDown';
import { handOf, laps, lieDown, oneWay, RUBBED_DOWN, steepest } from './lieDown';
import { inRings, coveredBy, coversOf, flattened, isStrip, RUBBED_FLAT, heldUnder, pressedUnder, pressFlat, type Pressed } from './pressedUnder';
import { pressPomsSteps } from './pom';
import { prisms, type Block } from './solids';
import { burntLeft, exactlyOn, fireDistance } from './burntRim';
import { RIM_LIFT, boxOf, curlSteps, edgeLift, gluedOn, holdingEdge, marksOver, thinSteps, type Curl, type Fire, type PlanKept } from './burntSheet';
import { addFuzz, FELT_RIM_MM, feltRound, isFelt } from './feltRim';
import { addFringe, fringeOf } from './fringe';
import { cleanRings, clipRing, triangulateSteps, type Tri2D } from './triangulate';
import type { Ask, Beside, Creases, Folds, Hole, Kept, Lies, PhotoShape, Tear } from './photo';
import { Abreast, placeOf } from './abreast';
import { cardEdgeTool } from '../../cut/cardOutline';
import { singePieceSteps, singeSteps, type ToSinge } from './singed';
import { packRim, rimOf, unpackRim, type Rim } from './rim';
import { cornerChance, knocked } from './corners';
import { foldIn } from '../../raytrace/shape/creases';
import { LIFE } from '../../raytrace/shape/life';
import { crispOf, gripsOn } from '../../raytrace/shape/grips';
import { nicked } from './nicks';
import { effectiveDefault } from '../../state/pieceDefaults';
import type { AreaLight3D, Decal, Ink3D, Mesh3D, Scene3D, Sheet3D, SheetMaterial, Solid3D } from './types';

/** Height (mm) of a fully lifted corner (fields.A = 1), as the standard renderer lights it. */
const LIFT_MM = 3;
/** Outline error (mm): well under a pixel of a 600 dpi export. */
const OUTLINE_EPS_MM = 0.015;
/** From this elevation on a piece is held up by something (foam pads) and stays flat instead of following the paper under it. */
const RAISED_MM = 1;
/** Air left under a glued piece where it lies closest, mm (a final picture). */
const SETTLED_MM = 0.02;
/** A sheet held up by what lies under one end of it comes down from there at this slope (rise / run). */
const RUNS_OUT = 0.12;
/** Glue smears and glitter: a film on the paper. */
const FILM_MM = 0.02;
/** The film with the marks of lifted pieces. */
export { edgeFire };
export { PEELS_ID };
/** A folded card: the marks film of each page is its own (ui/pages/card3d/book.ts poseBook), painted from that page. */
/** What one sees through a hole in one page of a shut card (pageBehind): the next page. A folded card in its pose has its real pages, and not this. */
export const PAGE_BEHIND_ID = 'page-behind';
export const marksId = (page: PageId): string => `${PEELS_ID}|${page}`;
/** (the builder runs on every change of the card; these take some ms a piece) */
const HURT = new WeakMap<BuiltPiece, { key: string; value: ReturnType<typeof knocked> }>(), BEND = new WeakMap<BuiltPiece, { key: string; value: Pick<Lies, 'bend' | 'grips'> }>(), CRINKLED = new WeakMap<BuiltPiece, { key: string; value: ReturnType<typeof foilOutline> }>(),
  PADS = new WeakMap<BuiltPiece, { key: string; value: Ring[] }>(), FLAPS = new WeakMap<BuiltPiece, { key: string; value: Ring[] }>();
function remembered<T>(map: WeakMap<BuiltPiece, { key: string; value: T }>, piece: BuiltPiece, key: string, make: () => T): T {
  let hit = map.get(piece);
  if (hit?.key !== key) map.set(piece, (hit = { key, value: make() }));
  return hit.value;
}
/** Outlines, in texels, of where a picture of the piece's size is over a half. */
function traced(piece: BuiltPiece, at: (i: number) => number): Ring[] {
  const g = new Float32Array(piece.width * piece.height);
  for (let i = 0; i < g.length; i++) g[i] = at(i);
  return marchingSquares(g, piece.width, piece.height, 0.5, { minVertices: 4 });
}
const less = (a: Float32Array, b: Float32Array): Float32Array => { const o = new Float32Array(a.length); for (let i = 0; i < o.length; i++) o[i] = a[i] - b[i]; return o; };
/** The highest z of a mesh. It is asked for every mesh in every build, and most of them are the ones of the build before. */
const HIGHEST = new WeakMap<Float32Array, number>();
function highest(position: Float32Array): number {
  let top = HIGHEST.get(position);
  if (top === undefined) {
    top = -Infinity;
    for (let k = 2; k < position.length; k += 3) if (position[k] > top) top = position[k];
    HIGHEST.set(position, top);
  }
  return top;
}
/** Mesh3D.nearFire of points (x, y at `stride`), from the distance to the fire's outline. */
export function nearFireOf(xy: Float32Array, stride: number, fire: (x: number, y: number) => number): Float32Array {
  const out = new Float32Array(xy.length / stride);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, 1 - fire(xy[stride * i], xy[stride * i + 1]));
  return out;
}
/**
 * Each side of a mesh (its 'wall' group) told how far it lies inside the sheet's own outline, mm (Mesh3D.edgeMm): 0 on its own cut
 * edge, more where fire made the side, which 3D paper draws char (three/material CHAR_SIDE).
 */
export function sidesFrom(m: Mesh3D, own: (x: number, y: number) => number, fire?: (x: number, y: number) => number): void {
  // (and every point told how near fire came: Mesh3D.nearFire)
  if (fire) m.nearFire = nearFireOf(m.position, 3, fire);
  const g = m.groups.find((q) => q.part === 'wall');
  if (!g) return;
  for (let k = g.start; k < g.start + g.count; k++) {
    const v = m.index[k];
    m.edgeMm[v] = Math.max(0, own(m.position[3 * v], m.position[3 * v + 1]));
  }
}
export const pageOfMarks = (id: string): PageId | null => (id.startsWith(`${PEELS_ID}|`) ? (id.slice(PEELS_ID.length + 1) as PageId) : null);
/** Vinyl of a clear sticker. */
const STICKER_MM = 0.08;
/** Kinds of layers made of sheets and glue here; craft box things have craft.ts, every other one is laid down as a flat picture (flatSpec). */
const SHAPED: ReadonlySet<string> = new Set<LayerKind>(['image', 'text', 'shape', 'tape', 'glue', 'glitter']);
const TAPE_MM: Record<string, number> = { clear: 0.05, masking: 0.13, washi: 0.08, duct: 0.25, electrical: 0.15, glitter: 0.12 };

export { hexLinear, srgbToLinear } from './linear';

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The thickness of a sheet ripped along a part of its outline: `ripped` where its second line (`second`, field G) is there, `whole` along the
 * cut edges. Without a spot: the whole sheet's.
 */
export function rippedThickness(
  whole: (d: number) => number,
  ripped: (d: number, u: number, v: number) => number,
  second: (u: number, v: number) => number,
): (d: number, u?: number, v?: number) => number {
  return (d, u, v) => {
    if (u === undefined || second(u, v!) > -0.5) return whole(d);
    const r = ripped(d, u, v!);
    // (the lifted lip of the skin stands over the sheet: it stays)
    return Math.min(whole(d), r) + Math.max(0, r - whole(100));
  };
}

/** One raster channel of the fields, bilinear, in texel coordinates (texel centres at .5). */
function fieldAt(p: BuiltPiece, ch: number, tx: number, ty: number): number {
  const w = p.width, h = p.height, d = p.fields;
  const fx = Math.min(w - 1.001, Math.max(0, tx - 0.5));
  const fy = Math.min(h - 1.001, Math.max(0, ty - 0.5));
  const i = Math.floor(fx), j = Math.floor(fy);
  const u = fx - i, v = fy - j;
  const k = 4 * (j * w + i) + ch;
  const r = 4 * w;
  return (d[k] * (1 - u) + d[k + 4] * u) * (1 - v) + (d[k + r] * (1 - u) + d[k + r + 4] * u) * v;
}

/**
 * The flat sheet's own frame: "sheet mm" (u, v) = texel (x, y) scaled to millimetres with v UP, so it differs from the world only
 * by a turn, a shift and possibly a mirror.
 */
interface Frame {
  /** mm per texel along x and y. */
  sx: number;
  sy: number;
  /** World = (a u + c v + e, b u + d v + f). */
  a: number; b: number; c: number; d: number; e: number; f: number;
  mirrored: boolean;
}

function frameOf(m: Mat3, pxPerMm: number): Frame {
  const sx = Math.hypot(m[0], m[1]) / pxPerMm;
  const sy = Math.hypot(m[3], m[4]) / pxPerMm;
  const k = 1 / pxPerMm;
  // canvas: X = (m0 x + m3 y + m6) k, Y = -(m1 x + m4 y + m7) k;  x = u / sx, y = -v / sy
  const a = (m[0] * k) / sx, b = (-m[1] * k) / sx, c = (-m[3] * k) / sy, d = (m[4] * k) / sy;
  return { sx, sy, a, b, c, d, e: m[6] * k, f: -m[7] * k, mirrored: a * d - b * c < 0 };
}

interface SheetSpec {
  id: string;
  layerId: string | null;
  kind: Sheet3D['kind'];
  piece: BuiltPiece | null;
  frame: Frame;
  /** Rings in sheet mm. */
  rings: Ring[];
  /** Same outline = same string. */
  outlineKey: string;
  spacing: number;
  /** Distance to the outline (mm, + inside) at sheet mm. */
  edge: (u: number, v: number) => number;
  /** The same without the cut at the edge of a card with a shape: paper lies as flat there as in its middle, no blade has squeezed it up. */
  own?: (u: number, v: number) => number;
  /** It may reach over the edge of the card. */
  out?: boolean;
  /** uv of a point of the sheet. */
  uvScale: [number, number];
  /** Grain direction in sheet mm (radians). */
  grain: number;
  /** At so far from the edge, and at sheet mm (a torn edge in a final picture is another one at every spot). */
  thickness: (edgeMm: number, u?: number, v?: number) => number;
  /** Its underside raised off what it lies on at sheet mm (burnt paper thins from both faces: burntRim.ts). */
  under?: (u: number, v: number) => number;
  tear?: Tear;
  /** Torn along a part of its outline: its thickness there is another, so it is asked for with the spot. */
  ripped?: boolean;
  /** ... and whether the spot at sheet mm is on that run. */
  rippedAt?: (u: number, v: number) => boolean;
  /** How it bends: PaperType.stiffness; height (mm) and length of its slow wave; extra height at sheet mm. */
  stiffness: number;
  /** What is glued over it presses it down (pressedUnder.ts). */
  pressed?: Pressed | null;
  wave: number;
  waveLength: number;
  waveSeed: number;
  lift?: (u: number, v: number) => number;
  /** How much of its own waves it keeps there, 0..1: 0 where hot glue holds it as flat as it was pressed. */
  free?: (u: number, v: number) => number;
  /** ... and what a renderer with time adds to it (photo.ts). `later`: worked out when the sheet is laid (where a worker lays it, the page does not need it). */
  life?: Lies;
  later?: () => Generator<void, Lies>;
  /** Creases and puckers put on this sheet (sheet/pinch.ts), sheet mm with y down. */
  marks?: PinchShape;
  /** Normals along a crease lean this much more than the mesh does (the soft light of the views one works in). */
  steep?: number;
  /** Height (mm) of a knocked corner, and in 3D paper of the bend a photo gives (pieces with layer.handV). */
  handled?: (u: number, v: number, keeps: number) => number;
  /** (3D paper) How much of that bend, which `handled` has `keeps` of, is gone because others were glued over this sheet, 0..1 (pressedUnder.ts flattened). */
  flat?: number;
  /** 3D paper: the kinks of the hands that cut it (pieces with layer.handV 4). A photo has them among what it kept (life.kept). */
  grips?: Kept;
  /** (photo) How much wider than paper of this kind it bends, for its own thickness. */
  thicker?: number;
  /** It rests on what lies this far beyond its edge too (torn ends of tape reach there), mm. */
  over?: number;
  /** Felt: its upper rim is round, this far in, mm. */
  round?: number;
  /** The sheet ends at its raster (pieces). */
  raster: boolean;
  /** Width (mm) of the slanted rim a blade leaves: the core shows there. */
  bevel: number;
  /** A final picture of a card with Project.rimmedAs: the cut rim of this piece is uneven (raytrace/shape/rims.ts). */
  rims?: true | 'stiff';
  /** Where the wall stands square to the sheet all the same (sheet mm): fire is no knife, and a rim that bends would cross a slanted one. */
  square?: (u: number, v: number) => boolean;
  /** The width of the slant there, as a share of `bevel` (model/rimWander.ts); absent = even. Never more than 1 here: the face's rim stays
   *  as near the cut outline as it was (scene3d.test.ts holds that). */
  rim?: (u: number, v: number) => number;
  /** Pieces with layer.coreV: where the blades leaned outwards the slant may be broader than the even one, up to BROAD_MM. */
  broad?: true;
  decal: Decal | null;
  /** Outlines (sheet mm) of the foam pads holding it up. */
  pads?: Ring[];
  /** The edge of cut foil (sheet/foilEdge.ts): the height (mm, sheet mm) its creases give it, on top of everything. `lean`: as much of that height as
   *  the face is lit by: its shading has the creases already. `bare`: a bit folded over, with its back up. */
  foil?: { z(u: number, v: number): number; near(u: number, v: number): boolean; lean(u: number, v: number): number; bare: boolean };
}

const cross2 = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;

/** From so many layers on, workers help with a crumpled card. */
const MANY_CREASED = 40;

/** Extrudes a flat mesh between the two height functions. `plus`: a height with sharp folds, on top of `bottom`. */
const LIVE_STEEP = 2.4, LIVE_STEEP_PIECE = 1.8;

/** (three numbers in a row: a list made for each was half of the time a mesh took) */
const put3 = (to: Float32Array | Uint32Array, at: number, a: number, b: number, c: number): void => { to[at] = a; to[at + 1] = b; to[at + 2] = c; };

/** As far in as the broadest slant of a cut side may go, mm: the rim of the face keeps within 0.14 mm of the cut line (scene3d.test.ts holds that). Thin paper comes to about twice its even slant. */
const BROAD_MM = 0.135;
function* sheetMesh(tri: Tri2D, s: SheetSpec, bottom: Grid | number, plus?: (X: number, Y: number) => number, kinks?: (X: number, Y: number) => number): Generator<void, Mesh3D> {
  const n = tri.xy.length / 2;
  const nb = tri.boundary.length / 2;
  const { frame: F } = s;
  const nv = 2 * n + 4 * nb;
  const nt = tri.index.length;
  const position = new Float32Array(3 * nv);
  const normal = new Float32Array(3 * nv);
  const uv = new Float32Array(2 * nv);
  const paperMm = new Float32Array(2 * nv);
  const edgeMm = new Float32Array(nv);
  const index = new Uint32Array(2 * nt + 6 * nb);
  const onRim = new Uint8Array(n);
  for (const k of tri.boundary) onRim[k] = 1;
  // a cut leaves a slightly slanted wall: the face's rim sits a little inside the outline
  const inX = new Float32Array(n), inY = new Float32Array(n);
  if (s.bevel > 0) {
    for (let k = 0; k < nb; k++) {
      const a = tri.boundary[2 * k], b = tri.boundary[2 * k + 1];
      const dx = tri.xy[2 * b] - tri.xy[2 * a], dy = tri.xy[2 * b + 1] - tri.xy[2 * a + 1];
      // (weighted by length: crumbs of an outline do not turn the rim)
      for (const i of [a, b]) {
        inX[i] -= dy;
        inY[i] += dx;
      }
    }
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(inX[i], inY[i]);
      if (l > 0) {
        const by = s.square?.(tri.xy[2 * i], tri.xy[2 * i + 1]) ? 0 : Math.min(s.broad ? Math.max(s.bevel, BROAD_MM) : s.bevel, s.bevel * (s.rim?.(tri.xy[2 * i], tri.xy[2 * i + 1]) ?? 1)) / l;
        inX[i] *= by;
        inY[i] *= by;
      }
    }
  }
  const cg = Math.cos(s.grain), sg = Math.sin(s.grain);
  const zAt = (X: number, Y: number) => (typeof bottom === 'number' ? bottom : plus ? sampleGrid(bottom, X, Y) + plus(X, Y) : sampleGrid(bottom, X, Y));
  const taper = s.ripped || Math.abs(s.thickness(0) - s.thickness(100)) > 1e-6;
  const H = plus ? 0.12 : 0.35;
  for (let i = 0; i < n; i++) {
    if (i % 2000 === 1999) yield;
    const u = tri.xy[2 * i], v = tri.xy[2 * i + 1];
    const X = F.a * u + F.c * v + F.e, Y = F.b * u + F.d * v + F.f;
    const d = onRim[i] ? 0 : Math.max(0, s.edge(u, v));
    const z = (kinks ? zAt(X, Y) + kinks(X, Y) : zAt(X, Y)) + (s.foil ? s.foil.z(u, v) : 0);
    put3(position, 3 * i, X + F.a * inX[i] + F.c * inY[i], Y + F.b * inX[i] + F.d * inY[i], z + s.thickness(d, u, v));
    put3(position, 3 * (n + i), X, Y, (s.tear ? z + s.thickness(100) * s.tear.hollow(u, v) : z) + (s.under ? s.under(u, v) : 0));
    let gx = 0, gy = 0;
    if (typeof bottom !== 'number') {
      gx = (zAt(X + H, Y) - zAt(X - H, Y)) / (2 * H);
      gy = (zAt(X, Y + H) - zAt(X, Y - H)) / (2 * H);
    }
    // (a dent is narrower than the lattice)
    if (kinks) {
      const by = s.steep ?? 1;
      gx += (by * (kinks(X + 0.1, Y) - kinks(X - 0.1, Y))) / 0.2;
      gy += (by * (kinks(X, Y + 0.1) - kinks(X, Y - 0.1))) / 0.2;
    }
    if (s.foil) {
      const f = s.foil, fu = (f.lean(u + 0.08, v) - f.lean(u - 0.08, v)) / 0.16, fv = (f.lean(u, v + 0.08) - f.lean(u, v - 0.08)) / 0.16;
      gx += F.a * fu + F.c * fv;
      gy += F.b * fu + F.d * fv;
    }
    let l = 1 / Math.hypot(gx, gy, 1);
    put3(normal, 3 * (n + i), gx * l, gy * l, -l);
    if (s.tear) {
      const h = 0.05, t = s.thickness(100), tu = (t * (s.tear.share(u + h, v) - s.tear.share(u - h, v))) / (2 * h), tv = (t * (s.tear.share(u, v + h) - s.tear.share(u, v - h))) / (2 * h);
      gx += F.a * tu + F.c * tv;
      gy += F.b * tu + F.d * tv;
      l = 1 / Math.hypot(gx, gy, 1);
    } else if (taper) {
      // the torn bevel tilts the face: slope of the thickness along the way in from the edge
      const gu = (s.edge(u + H, v) - s.edge(u - H, v)) / (2 * H), gv = (s.edge(u, v + H) - s.edge(u, v - H)) / (2 * H);
      const st = (s.thickness(d + H, u, v) - s.thickness(Math.max(0, d - H), u, v)) / (d < H ? H + d : 2 * H);
      gx += st * (F.a * gu + F.c * gv);
      gy += st * (F.b * gu + F.d * gv);
      l = 1 / Math.hypot(gx, gy, 1);
    }
    put3(normal, 3 * i, -gx * l, -gy * l, l);
    const dr = s.decal?.rect;
    const tu = dr ? (X - dr[0]) / (dr[2] - dr[0]) : u * s.uvScale[0], tv = dr ? (-Y - dr[1]) / (dr[3] - dr[1]) : -v * s.uvScale[1];
    uv[2 * i] = uv[2 * (n + i)] = tu;
    uv[2 * i + 1] = uv[2 * (n + i) + 1] = tv;
    const px = u * cg + v * sg, py = -u * sg + v * cg;
    paperMm[2 * i] = paperMm[2 * (n + i)] = px;
    paperMm[2 * i + 1] = paperMm[2 * (n + i) + 1] = py;
    edgeMm[i] = edgeMm[n + i] = d;
  }
  // front (counter-clockwise from above) and back; a mirrored sheet turns every triangle round
  const flip = F.mirrored;
  for (let t = 0; t < nt; t += 3) {
    const a = tri.index[t], b = tri.index[t + (flip ? 2 : 1)], c = tri.index[t + (flip ? 1 : 2)];
    put3(index, t, a, b, c);
    put3(index, nt + t, n + a, n + c, n + b);
  }
  // walls, 4 vertices per outline edge
  const nx = new Float32Array(nb), ny = new Float32Array(nb), len = new Float32Array(nb);
  const prev = new Int32Array(nb).fill(-1), next = new Int32Array(nb).fill(-1);
  let loop = 0;
  for (let k = 0; k < nb; k++) {
    const a = tri.boundary[2 * k], b = tri.boundary[2 * k + 1];
    const dx = position[3 * b] - position[3 * a], dy = position[3 * b + 1] - position[3 * a + 1];
    len[k] = Math.hypot(dx, dy);
    const o = (flip ? -1 : 1) / Math.max(1e-9, len[k]);
    nx[k] = dy * o;
    ny[k] = -dx * o;
    if (k > loop && tri.boundary[2 * k - 1] === a) {
      prev[k] = k - 1;
      next[k - 1] = k;
    } else loop = k;
    if (b === tri.boundary[2 * loop] && (k + 1 === nb || tri.boundary[2 * k + 2] !== b)) {
      prev[loop] = k;
      next[k] = loop;
      loop = k + 1;
    }
  }
  const joint = (k: number, o: number): [number, number] => {
    if (o < 0 || nx[k] * nx[o] + ny[k] * ny[o] < 0.6) return [nx[k], ny[k]];
    const x = nx[k] + nx[o], y = ny[k] + ny[o];
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  const wl = Math.hypot(s.bevel, s.thickness(100)) || 1;
  const wc = s.thickness(100) / wl, ws = s.bevel / wl;
  let run = 0;
  for (let k = 0; k < nb; k++) {
    const a = tri.boundary[2 * k], b = tri.boundary[2 * k + 1];
    if (prev[k] !== k - 1) run = 0;
    const q = 2 * n + 4 * k;
    const na = joint(k, prev[k]), nB = joint(k, next[k]);
    const put = (at: number, src: number, nn: [number, number], along: number, depth: number) => {
      position.copyWithin(3 * at, 3 * src, 3 * src + 3);
      normal.set([nn[0] * wc, nn[1] * wc, ws], 3 * at);
      uv.copyWithin(2 * at, 2 * src, 2 * src + 2);
      paperMm.set([along, depth], 2 * at);
    };
    const ta = position[3 * a + 2] - position[3 * (n + a) + 2], tb = position[3 * b + 2] - position[3 * (n + b) + 2];
    put(q, a, na, run, 0);
    put(q + 1, n + a, na, run, ta);
    put(q + 2, n + b, nB, run + len[k], tb);
    put(q + 3, b, nB, run + len[k], 0);
    index.set(flip ? [q, q + 2, q + 1, q, q + 3, q + 2] : [q, q + 1, q + 2, q, q + 2, q + 3], 2 * nt + 6 * k);
    run += len[k];
  }
  return {
    position, normal, uv, paperMm, edgeMm, index,
    groups: [
      { part: 'front', start: 0, count: nt },
      { part: 'back', start: nt, count: nt },
      { part: 'wall', start: 2 * nt, count: 6 * nb },
    ],
  };
}

interface Cached<T> {
  key: string;
  value: T;
  /** What the value is known by (meshVersion): of the key it was made for, kept while what is made anew is the same to the bit. */
  version?: string;
  /** Besides the key, where that only says which sheets lie near: all else that is in it, and the very ground the sheet was laid on (groundName). */
  rest?: string;
  on?: string;
  /** Which cells of the ground it covers (layDown). */
  cover?: Uint8Array;
  /** (photo) The broken fibres of the sheet. */
  creases?: Creases | null;
}

/** What a sheet was laid on, in two numbers of 32 bits. */
function groundName(z: Float32Array): string {
  const u = new Uint32Array(z.buffer, z.byteOffset, z.length);
  let a = 2166136261, b = 0x9e3779b9;
  for (let i = 0; i < u.length; i++) {
    a = Math.imul(a ^ u[i], 16777619);
    a ^= a >>> 15;
    b = Math.imul((b << 13 | b >>> 19) ^ u[i], 0x85ebca6b);
  }
  return `${u.length} ${a >>> 0} ${b >>> 0}`;
}

/** The same to the bit: numbers and their arrays as stored, what holds them part by part. A function is never the same. */
export function sameBits(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) {
    if (!ArrayBuffer.isView(a) || !ArrayBuffer.isView(b) || a.constructor !== b.constructor || a.byteLength !== b.byteLength) return false;
    const x = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), y = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && sameBits((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** The back of foil: bare aluminium, a little duller than its face. */
const BARE_FOIL: RGB3 = [0.6, 0.61, 0.63];
/** The mesh of foil where its creases run out over the edge, mm. */
const FOIL_FINE_MM = 0.4;
/** A piece that was crumpled with the card bends as sharply as the card did, mm. */
const CREASED_MM = 2.5;

export interface SceneOptions {
  /** The light to use (e.g. with the baked room's ambient). Default: computeLight(project). */
  light?: LightInfo;
  /** For a final picture: sheets with a life of their own, on a finer lattice. */
  photo?: PhotoShape;
  /** The card itself dead flat: for whoever bends it afterwards (the folded card, the pop-up). */
  flat?: boolean;
  /** The waves of the wet paint to show, when they are not the card's newest (spill/paintRelief.ts CalmSwell). */
  swell?: PaintSwell | null;
  /** ... that is a page with a crease or pucker on either side of its board (ui/pages/card3d/dents.ts): `near` in page mm, y up. */
  dented?: { key: string; near(x: number, y: number): boolean };
  /** For a view that draws again: hot glue is worked out off the page, as it was until that has come (GlueSite.later). */
  later?(until: Promise<unknown>): void;
  /** This is a picture of its own of layers that are on screen elsewhere too, with other things round them (popup/scene.ts): its hot glue is
   *  worked out and settles under this name, or the two would each take the other's away. */
  whose?: string;
  /** 3D paper: the rims of poked holes are bent paper, on a card with that mark (bentRims.ts). */
  rims?: boolean;
  /** (photo) Workers that settle the sheets: those that do not lie on each other then go side by side (abreast.ts). The same scene. */
  beside?: Beside;
}

/** All that is glued behind a card, seen in a window (photo), is no thicker than this share of the card. */
const STACK = 0.4;
/** Paper that reaches over the edge of the card goes straight on, and sinks with the fourth power of its free length: a strip of printer paper 40 mm long by so many mm. */
const SAG_MM = 0.8, SAG_AT_MM = 40;
/** So near to the fold of a page a piece that lies over it has fine triangles, mm. */
const FOLD_NEAR_MM = 6;

/** The card's sheet (sheet/card.ts) is asked for its height this far apart, mm: its narrowest fold is some 13 mm wide. */
const SHEET_STEP_MM = 2;

/** The layers of a card that are seen, and how large they lie there, for what asks for their glue ahead of a build. */
export function* glueSites(input: RenderInput): Generator<{ input: RenderInput; rl: RenderLayer; mmPer: number }, void> {
  for (const rl of input.layers) {
    if ((rl.layer.opacity ?? 1) <= 0.001) continue;
    const F = frameOf(rl.layerMatrix, input.project.canvas.dpi / 25.4);
    if (F.sx > 0 && F.sy > 0) yield { input, rl, mmPer: Math.sqrt(F.sx * F.sy) };
  }
}

export class SceneBuilder {
  /** The holes laid into the sheets of the last build (bentRims.ts). */
  private laidRims: LaidRims = new Map();
  /** A card that fire burnt through: all that is left of it. `bare`: nothing lies under it. */
  private air: { key: string; rings: Ring[]; bare: boolean } | null = null;
  private crease: CreaseHeights | null = null;
  private photo: PhotoShape | null = null;
  private beside: Beside | undefined;
  /** (photo) Dents and creases of the card itself. */
  private kept: Kept | null = null;
  /** The folds of a crumpled card in a final picture, and its height with them at world x, y. */
  private folds: { sharp(x: number, y: number): boolean; z(x: number, y: number): number; /** For a worker; absent where the card has more than its creases in z. */ piece?: Folds['piece'] } | null = null;
  private cardMm = 0;
  /** The waves of wet brush paint (spill/paintRelief.ts). */
  private swell: PaintSwell | null = null;
  /** Strips of tape still to come (photo): what they go over is held down. */
  private strips: Strip[] = [];
  /** The card's own bend as a part of every mesh key; '' = flat. */
  private lies = '';
  /** (photo) The windows of the card, and those that go through the layer being laid down. */
  private holes: Hole[] = [];
  private through: Hole[] = [];
  /** The edge of a card that is not simply its rectangle, and the card's size, mm. */
  private rim: Rim | null = null;
  private size: [number, number] = [0, 0];
  /** Where paper and tape may lie, x0, y0, x1, y1 (y up): the card, and on a page with something over its fold the other leaf as well (Background.past). */
  private area: readonly [number, number, number, number] = [0, 0, 0, 0];
  private sheetAt: { key: string; z: (x: number, y: number) => number } | null = null;
  /** Height of the card's sheet at world x, y. */
  private bendOf(s: CardSheet): (x: number, y: number) => number {
    if (this.sheetAt?.key !== s.key) this.sheetAt = { key: s.key, z: smoothed((x, y) => s.sheet.height(x, -y), 0, -s.sheet.h, s.sheet.w, 0, SHEET_STEP_MM) };
    const { z } = this.sheetAt;
    return (x, y) => Math.max(0, z(x, y));
  }
  private tris = new Map<string, Cached<Tri2D | null>>();
  /** For each top of a mesh: where it covers the ground (heightfield.ts stamp). It goes with the top. */
  private covered = new WeakMap<Grid, Covered>();
  /** How the burnt pieces were cut up near the fire, by sheet (burntSheet.ts CutPlan). */
  private plans = new Map<string, PlanKept & { of: string }>();
  private meshes = new Map<string, Cached<{ mesh: Mesh3D; top: Grid | null; pads?: Solid3D['mesh'] | null }>>();
  /** What the last build did (tests, status). */
  stats = { meshed: 0, triangulated: 0, ms: 0 };

  /** The meshes with the paper near the edge where a crumpled card really has it, by the flat mesh they are made from. */
  private bent = new WeakMap<object, { key: string; mesh: object }>();
  private bend<M extends { position: Float32Array; inkXY?: Float32Array }>(mesh: M, edge: CreaseEdge): M {
    const old = this.bent.get(mesh);
    if (old?.key === edge.key) return old.mesh as M;
    const src = mesh.position, position = src.slice(), inkXY = new Float32Array((src.length / 3) * 2);
    for (let i = 0, k = 0; i < src.length; i += 3) {
      const [dx, dy] = edge.shift(src[i], -src[i + 1]);
      position[i] += dx;
      position[i + 1] -= dy;
      inkXY[k++] = src[i];
      inkXY[k++] = src[i + 1];
    }
    const made = { ...mesh, position, ...('paperMm' in mesh ? { inkXY } : {}) };
    this.bent.set(mesh, { key: edge.key, mesh: made });
    return made;
  }

  /** Asks for the hot glue of this card ahead of building it with `later`. When there is more to wait for; null: it is all there. */
  hotGlue(input: RenderInput): Promise<unknown> | null {
    let wait: Promise<unknown> | null = null;
    for (const site of glueSites(input)) askHotGlue(site, (until) => (wait = until));
    return wait;
  }

  /** What hotGlue(input) asked for is not wanted any more. */
  dropHotGlue(input: RenderInput, whose?: string): void {
    dropHotGlue(input, whose);
  }

  build(input: RenderInput, opts: SceneOptions = {}): Scene3D {
    return finish(this.buildSteps(input, opts));
  }

  /** The bare card's own heights on the ground lattices, as if it went on beyond its edge (slow to work out): on the ground without room and
   * on the one with it, last used first. A build keeps its own (Land), whatever another card's build in between keeps here. */
  private bares: { key: string; z: Float32Array }[] = [];

  /** The card's own burnt edge, as long as it is the same one: made for the page that was built last, and given up with its meshes. */
  private singed: Singed | null = null;
  /** What fire took of the card (firedBy); how far all is from its burnt edge is kept. */
  private firedCard(project: Project, W: number, H: number): ReturnType<typeof firedBy> {
    const of = cardEdgeTool(project) === 'burned' ? edgeName(project, W, H) : null;
    if (of === null) this.singed = null;
    else if (this.singed?.of !== of) this.singed = { of, edge: cardEdge(project, W, H) };
    return firedBy(project, W, H, this.singed?.edge);
  }
  /** The card's picture browned along that edge (singedCard). */
  private *singedFor(W: number, H: number, edge: Fire, shaped: boolean, colour: string): Generator<void, Picture> {
    const kept = this.singed!, name = `${shaped} ${colour}`;
    if (kept.picture?.name === name) return kept.picture.made;
    const made = yield* this.inParts(singedCard(W, H, edge, shaped, colour));
    // (meanwhile another card may have been built here)
    if (this.singed?.of === kept.of) this.singed = { ...kept, picture: { name, made } };
    return made;
  }

  /** Begins with what another builder has made so far: that one goes on with its own. (Nothing in these is written to, only put in the place of another.) */
  startFrom(other: SceneBuilder): this {
    this.tris = new Map(other.tris);
    this.meshes = new Map(other.meshes);
    this.plans = new Map(other.plans);
    this.laidRims = new Map(other.laidRims);
    this.bares = [...other.bares];
    this.singed = other.singed;
    return this;
  }

  /** The page of a folded card that was built last; and what was made of the others, the one left longest first: a build forgets all that is not on its own. */
  private page = { card: '', name: '' };
  private others = new Map<string, SceneBuilder>();
  private turnTo({ id: card, ...project }: Project): void {
    const name = openPage(project), was = this.page, { others } = this;
    this.page = { card, name };
    if (was.card !== card || !project.opening) return others.clear();
    if (was.name === name) return;
    if (this.meshes.size) others.set(was.name, new SceneBuilder().startFrom(this));
    const had = others.get(name);
    if (had) this.startFrom(had), others.delete(name);
    for (let n = [...others.values()].reduce((k, o) => k + o.meshes.size, 0); n > MOST_PUT_ASIDE; ) { const [first, o] = others.entries().next().value!; (n -= o.meshes.size), others.delete(first); }
  }

  /** What a build has in hand while it lays one sheet down. */
  private hand() {
    const { crease, photo, beside, kept, strips, lies, folds, cardMm, holes, through, rim, size, area } = this, { air, lain, lainAs, opens, marks, dented, painted, swell, rimmed, foiled, foilGoes, handling, trims, hotNear, hotRest, overStrand, stuck } = this;
    return { crease, photo, beside, kept, strips, lies, folds, cardMm, holes, through, rim, size, area, air, lain, lainAs, opens, marks, dented, painted, swell, rimmed, foiled, foilGoes, handling, trims, hotNear, hotRest, overStrand, stuck };
  }
  /** Lets the caller go on, and finds the builder as it was left: another card may have been built in between. */
  private *pause(): Generator<void, void> {
    const hand = this.hand();
    yield;
    Object.assign(this, hand);
  }
  private *inParts<T>(work: Generator<void, T>): Generator<void, T> {
    for (;;) {
      const r = work.next();
      if (r.done) return r.value;
      yield* this.pause();
    }
  }

  /** build() in small parts, for a page that has to answer in between. The same scene. */
  *buildSteps(input: RenderInput, opts: SceneOptions = {}): Generator<void, Scene3D> {
    const t0 = typeof performance === 'undefined' ? 0 : performance.now();
    this.stats = { meshed: 0, triangulated: 0, ms: 0 };
    // (the sheets are laid whole, and the holes put in when all lies)
    const poked = opts.rims && !opts.photo && input.project.pokedAs ? holesIn((input = wholePaper(input))) : null;
    this.beside = opts.photo && opts.beside;
    // (the page lays a crumpled card with few pieces as quickly itself: a third of its laying is films and craft, and its creases take longest)
    const shared = !input.project.crease || input.project.layers.length >= MANY_CREASED;
    if (!this.meshes.size && shared) opts.beside?.soon?.();
    const { project } = input;
    this.turnTo(project);
    const ppm = project.canvas.dpi / 25.4;
    const W = project.canvas.widthPx / ppm;
    const H = project.canvas.heightPx / ppm;
    const cardPaper = getPaperType(project.background.paper.type);
    const cardThick = project.background.paper.thicknessMm ?? cardPaper.thicknessMm;
    this.rimmed = project.rimmedAs ?? 0;
    this.foiled = project.foiledAs ? hashSeed(project.id, 'raytrace') : null;
    this.foilGoes = project.foiledAs === 2;
    this.handling = effectiveDefault(project, 'skill') > 0.97 ? 0 : (project.finish.handling ?? 0);
    // (a card that was crumpled: the real creased sheet, and everything on it follows)
    const own = opts.photo?.bow(project, W, H), lies = own && opts.flat ? { ...own, key: 'flat', z: () => 0 } : own, kept = (this.kept = opts.photo && !opts.flat ? yield* this.inParts(opts.photo.kept(project, W, H)) : null);
    const photo = (this.photo = opts.photo ? { ...opts.photo, key: `${opts.photo.key}|${lies!.key}${kept ? `|${kept.key}` : ''}` } : null);
    const folds = photo ? yield* this.inParts(photo.folds(project)) : null;
    const crease = (this.crease = photo ? folds : creaseHeights(project));
    this.strips = photo ? stripsOf(input, ppm) : [];
    // (one sheet in every render mode: sheet/card.ts; crumpled, or never handled: none)
    // (the creases are not in it: the meshes make them finer than it could)
    const sheet = lies || opts.flat ? null : cardSheet(project, false, false);
    // (a page on its own has no fold to be seen: its creases run straight on to its edge)
    const dents = (this.marks = opts.flat ? null : cardPinches(project, undefined, true));
    // (a page of a folding card: the book bends it, so here only its picture gets the broken fibres and its sheets fine triangles)
    this.dented = opts.flat ? opts.dented : undefined;
    this.painted = this.dented ? cardPinches(project) : this.marks;
    this.lies = sheet?.key ?? '';
    const bent0 = lies?.z ?? (sheet ? this.bendOf(sheet) : () => 0);
    // (thin paper under wet brush paint waves: the card's own waves are part of its shape, a piece's come on top in layDown)
    const swell = (this.swell = opts.flat ? null : opts.swell !== undefined ? opts.swell : paintSwell(project)), own0 = swell?.card;
    const flat = own0 ? (x: number, y: number) => bent0(x, y) + own0(x, -y) : bent0, lain = kept ? (x: number, y: number) => flat(x, y) + kept.slow!(x, y) : flat;
    // (a wrinkled card's corners stand up a little; everything on it goes with them)
    const wrinkled = !crease && !opts.flat ? this.cardFolds(project, W, H, 0) : undefined, lift = wrinkled && cornerLift(wrinkled, W, H);
    const lies0 = kept ? (x: number, y: number) => lain(x, y) + kept.z(x, y) : crease ? (x: number, y: number) => flat(x, y) + crease.at(x, -y) : flat;
    const slow = lift ? (x: number, y: number) => lies0(x, y) + lift(x, y) : lies0;
    // (a sheet with a crease of its back on it rests on its valleys: nothing of it goes down into the table)
    const bow = dents ? (x: number, y: number) => slow(x, y) + dents.z(x, -y) + dents.deep : slow;
    this.lies += wrinkled ? `|lift ${wrinkled.slope.toFixed(4)} ${wrinkled.at.join()}` : '';
    this.lies += dents ? `|pinched ${hashSeed(JSON.stringify(project.pinches))}` : '';
    this.lies += own0 ? `|${swell!.key}` : '';
    this.cardMm = cardThick;
    this.folds = folds && { sharp: (x, y) => folds.sharp(x, -y), z: bow, ...(shared && lies!.level && !own0 && !kept && !dents && folds.piece ? { piece: folds.piece } : {}) };
    const rim = (this.rim = rimOf(project)), leaf = project.background.past, room = 2 + Math.ceil(Math.max(beyondCard(project)?.px ?? 0, leaf ? pastFoldPx(project, leaf) + 3 * ppm : 0) / ppm);
    this.area = areaOf(leaf, W, H);
    this.air = hasHoles(project.burn) ? { key: `air|${hashSeed(project.burn!.data)}|${rim?.key ?? ''}`, rings: this.cardRings(project, W, H), bare: layoutOf(project).surround === 'cut' } : null;
    const size = (this.size = [W, H] as [number, number]);
    if (this.air) yield* this.pause();
    if (rim) {
      yield* this.pause();
      yield* this.inParts(rim.soon(!!photo));
    }
    const inCard = rim ? (x: number, y: number) => rim.inside(x, y) > 0 : (x: number, y: number) => x >= -1e-6 && x <= W + 1e-6 && y <= 1e-6 && y >= -H - 1e-6;
    // (the room round the card for what sticks out grows by whole cells of one lattice. What lies within 2 mm of the card is laid on the
    // ground of a card with no room, the same with room or without, and has no room in its keys: a piece taken over the edge, or put on the
    // table beside the card, is not all the others built anew)
    const cell = photo?.cellMm ?? CELL_MM, off = room > 2 ? Math.ceil((room - 2) / cell) : 0;
    // (what a card as ever does not have in its keys)
    const roomy = off ? [`room ${off}`] : [], near = rim ? [rim.key] : [], special = [...near, ...roomy];
    const lands: Land[] = [];
    for (const n of off ? [0, off] : [0]) {
      const ground = n ? makeGrid(-2 - n * cell, -H - 2 - n * cell, W + 2 + n * cell, 2 + n * cell, 0, photo?.cellMm) : makeGrid(-2, -H - 2, W + 2, 2, 0, photo?.cellMm);
      const bareKey = [project.id, W, H, cardPaper.stiffness, cardThick, crease?.key, photo?.key, this.lies, ground.cell, ...(n ? roomy : [])].join('|');
      const was = this.bares.find((b) => b.key === bareKey), known = was?.z ?? null, z = known ?? new Float32Array(ground.z.length);
      for (let j = 0; j < ground.h; j++) {
        if (photo && !known && j % 8 === 7) yield* this.pause();
        for (let i = 0; i < ground.w; i++) {
          const k = j * ground.w + i, x = ground.x0 + i * ground.cell, y = ground.y0 + j * ground.cell;
          // (its bend goes on for 2 mm; from there on what sticks out is not bent by it any more)
          if (!known) z[k] = cardThick + (n ? bow(Math.min(W + 2, Math.max(-2, x)), Math.min(2, Math.max(-H - 2, y))) : bow(x, y));
          // (beside it lies the table; the bend itself goes on, for what reaches over the edge)
          if (inCard(x, y) || (leaf && within(this.area, x, y))) ground.z[k] = z[k];
        }
      }
      this.bares = [{ key: bareKey, z }, ...this.bares.filter((b) => b.key !== bareKey)].slice(0, 2);
      // (next to the edge the table would be mixed in, and beyond it paper that sticks out lies about as high as the card)
      const card: Grid = { ...ground, z }, edgy = n ? special.length : near.length;
      const groundAt = edgy
        ? (X: number, Y: number) => { const g = sampleGrid(ground, X, Y); return this.toEdge(X, Y, size) < ground.cell ? Math.max(g, sampleGrid(card, X, Y)) : g; }
        : (X: number, Y: number) => sampleGrid(ground, X, Y);
      lands.push({ ground, z, groundAt, special: n ? special : near });
    }
    // (the ground of a card with no room, and the one with it; what is laid down on either is laid down on both, one cell for one cell)
    const inner = lands[0], outer = lands[lands.length - 1], { ground, groundAt } = outer;
    const landOf = (b: { x0: number; y0: number; x1: number; y1: number }): Land => (b.x0 >= -2 && b.x1 <= W + 2 && b.y0 >= -H - 2 && b.y1 <= 2 ? inner : outer);
    const stampAll = (top: Grid, covers: (x: number, y: number) => boolean, known?: Covered): void => { for (const l of lands) stamp(l.ground, top, covers, known); };
    // (where a piece's top covers the ground is asked once for that top and lattice: kept with the top, which is kept with its mesh under the mesh's key)
    const knownOf = (top: Grid): Covered => {
      let k = this.covered.get(top);
      if (!k || k.cell !== ground.cell) this.covered.set(top, (k = covered(top, ground.cell)));
      return k;
    };
    // (the live pictures paint windows over the finished card: candle/pass.ts)
    this.through = [];
    this.holes = photo ? (input.candle?.windows ?? []).filter((q) => (q.rl.layer.opacity ?? 1) > 0.001 && q.rl.built).map((q) => photo.hole({
      id: q.rl.layer.id, at: q.at, tissue: q.tissue, look: q.rl.built!.pieces[0]?.look, seed: q.rl.layer.seed,
      rings: q.rl.built!.pieces.flatMap((p) => {
        const F = frameOf(mat3Mul(q.rl.layerMatrix, mat3Translate(p.x, p.y)), ppm);
        return p.rings.map((r) => r.map(([x, y]) => toWorld(F, (x - p.x) * F.sx, -(y - p.y) * F.sy)));
      }),
    }, project)) : [];
    const used = new Set<string>();
    const sheets: Sheet3D[] = [], theCard = function* (this: SceneBuilder): Generator<void, Sheet3D> {
      const s = yield* this.cardSheet(input, W, H, cardThick, kept ? lain : slow, used, lies?.outline);
      if (kept?.creases) s.creases = kept.creases;
      if (folds?.cracks) s.cracked = true;
      return s;
    };
    // (with workers it is made while they lay what lies on it: of the card they only need its heights)
    const side = !!photo && !!opts.beside;
    if (!side) sheets.push(yield* theCard.call(this));
    yield* this.pause();
    const solids: Solid3D[] = [];
    /** World boxes of what is placed, for "what lies under this piece" in the mesh keys. */
    const placed: { x0: number; y0: number; x1: number; y1: number; version: string }[] = [];
    this.hotNear = [];
    this.hotRest = [];
    this.overStrand = new Map();
    this.stuck = project.liesAs === 1;
    /** What was glued down, and presses on what it was glued over. */
    const covers = this.stuck && !crease ? coversOf(input.layers, ppm, RAISED_MM) : [];
    this.lain = [];
    this.lainAs = [];
    this.opens = new Map();
    let topMm = cardThick;
    const inks: Ink3D[] = [];
    /** Tape and other films do not lift what is glued on after them; the post's ink lies on them all the same. */
    const films: { top: Parameters<typeof stamp>[1]; cover: Parameters<typeof stamp>[2]; version: string }[] = [];
    type Made = { sheet: Sheet3D; version: string; box: { x0: number; y0: number; x1: number; y1: number }; film?: (typeof films)[number]; pads: Solid3D['mesh'] | null; outline: { rings: Ring[]; as: string } | null };
    /** A sheet that was laid down takes its place among the others. */
    const take = (m: Made | null): void => {
      if (!m) return;
      if (m.outline) this.lain.push(m.outline.rings), this.lainAs.push(m.outline.as);
      if (m.film) films.push(m.film);
      else placed.push({ ...m.box, version: m.version });
      topMm = Math.max(topMm, highest(m.sheet.mesh.position));
      sheets.push(m.sheet);
      if (m.pads) solids.push({ id: `${m.sheet.id}#foam`, layerId: m.sheet.layerId, kind: 'foam', above: sheets.length - 1, mesh: m.pads, meshVersion: m.version, color: [0.86, 0.86, 0.83], roughness: 0.95, opacity: 1, ior: 1.45 });
    };
    const abreast = photo && opts.beside ? new Abreast<Made | null, ReturnType<SceneBuilder['hand']>>(opts.beside, (to) => { const was = this.hand(); Object.assign(this, to); return was; }, take) : null;
    /** What lies there and has not taken its place yet. */
    const laid = (): { x0: number; y0: number; x1: number; y1: number; version: string }[] => (abreast ? [...abreast.made()].flatMap((m) => (m && !m.film ? [{ ...m.box, version: m.version }] : [])) : []);
    /** Before anything that looks at more than the sheets under one place: all that was begun is laid down. */
    const allLaid = abreast ? () => abreast.all() : function* (): Generator<void, void> {};
    // (the card itself: its place in the list is taken, and it is made when there is nothing else to do)
    if (abreast) {
      const card = {} as Sheet3D, make = theCard.bind(this);
      sheets.push(card);
      abreast.apart(this.hand(), (function* (): Generator<void, void> { Object.assign(card, yield* make()); })());
    }
    const allMade = abreast ? () => abreast.end() : allLaid;
    const marks = yield* this.peelFilm(input, W, H, inner, used);
    if (marks) yield* allLaid(), sheets.push(marks);
    // (in steep folds the film stands a little clear of the paper: the pieces lie on it, not in it)
    const film = marks && crease ? this.meshes.get(PEELS_ID)?.value.top : null;
    if (marks && film) {
      stampAll(film, inCard);
      placed.push({ x0: 0, y0: -H, x1: W, y1: 0, version: marks.meshVersion });
    }

    for (const [n, rl] of input.layers.entries()) {
      this.through = this.holes.filter((q) => n < q.at);
      if ((rl.layer.opacity ?? 1) <= 0.001) continue;
      const shaped = SHAPED.has(rl.layer.kind), out = sticksOut(project, rl.layer);
      this.strips = this.strips.filter((s) => s.id !== rl.layer.id);
      for (const piece of rl.built && shaped ? rl.built.pieces : [null]) {
        if (piece?.ink) {
          // (what was drawn on a piece goes with that piece: below, when all sheets are there)
          if (!piece.ink.on) yield* allMade(), inks.push(...inkOn(rl, piece, mat3Mul(rl.layerMatrix, mat3Translate(piece.x, piece.y)), ppm, sheets, sheets.length));
          continue;
        }
        const m = piece ? mat3Mul(rl.layerMatrix, mat3Translate(piece.x, piece.y)) : rl.layerMatrix;
        const F = frameOf(m, ppm);
        if (!(F.sx > 0) || !(F.sy > 0)) continue;
        const builder = this;
        const glue = function* (what: Decal['what']): Generator<void, Solid3D[]> {
          if (!isSolidGlue(rl, piece, what, !!photo)) return [];
          yield* allLaid();
          const made = yield* builder.inParts(glueSolidsSteps({
            input, what, photo: !!photo, rl, piece, later: opts.later, whose: opts.whose, mmPer: Math.sqrt(F.sx * F.sy), widthMm: W, heightMm: H, rim: builder.glueEnds(),
            toWorld: (x, y) => [F.a * x * F.sx - F.c * y * F.sy + F.e, F.b * x * F.sx - F.d * y * F.sy + F.f],
            ground: groundAt,
            version: String(hashSeed(F.a, F.b, F.c, F.d, F.e, F.f, F.sx, F.sy, cardThick, project.id, W, H, builder.lies, ...(crease ? [crease.key] : []), ...special, ...placed.map((p) => p.version))),
          } satisfies GlueSite));
          // (made between two sheets: over all before it, under all after it)
          solids.push(...made.map((s) => ({ ...s, above: sheets.length })));
          return made;
        };
        if (rl.layer.kind === 'craft' && rl.built?.craft) {
          yield* allLaid();
          const s = rl.built.craft;
          const posted = rl.layer.craft === 'post';
          if (posted) for (const f of films) stampAll(f.top, f.cover, knownOf(f.top));
          // (a button is not cut in two: beside a card with a shape it is not there, unless it may stick out)
          if (rim && !out && rim.inside(F.e, F.f) < 0) continue;
          const cx = F.e, cy = F.f, far = Math.hypot(Math.max(-s.x0, s.x0 + s.w) * F.sx, Math.max(-s.y0, s.y0 + s.h) * F.sy);
          const over = paperOver(input.layers, rl, ppm), yarn = rl.layer;
          for (const q of over?.pieces ?? []) this.overStrand.set(q, [...(this.overStrand.get(q) ?? []), ...over!.presses(q)]);
          const site: CraftSite = {
            layer: rl.layer, sprite: s, spriteVersion: rl.built.version, at: [F.a * F.sx, F.b * F.sx, -F.c * F.sy, -F.d * F.sy, F.e, F.f],
            ground: groundAt, photo: !!photo, onBall: solids.some((q) => q.pom && !q.stem), skill: craftSkill(project, rl.layer), pxPerMm: ppm, cotton: cottonLook(project, rl.layer), ...(rl.layer.handle ? { handle: handleLook(project, rl.layer) } : {}), ...(over ? { low: (X, Y) => lowUnder(yarn, over.at(X, Y)) } : {}), ...(photo ? {} : roundStrand(input, rl, inCard, crease ? () => 0 : bow)),
            version: String(hashSeed(...(over ? [over.key] : []), cardThick, project.id, W, H, this.lies, ...(crease ? [crease.key] : []), ...special, ...placed.filter((p) => p.x0 < cx + far && cx - far < p.x1 && p.y0 < cy + far && cy - far < p.y1).map((p) => p.version), ...(posted ? films.map((f) => f.version) : []))),
          };
          const made = yield* this.inParts(craftSolidsSteps(site));
          if (made.length) {
            solids.push(...made.map((q) => ({ ...q, above: sheets.length })));
            let top: ReturnType<typeof raiseOnCraft> = null;
            for (const l of lands) top = raiseOnCraft(l.ground, site, made);
            if (top) placed.push(top);
            continue;
          }
        }
        // (glue over a burnt hole looks at all the paper that was laid there)
        if (!piece && this.air) yield* allLaid();
        if (this.air && ((!piece && (rl.layer.kind === 'glue' || rl.layer.kind === 'glitter')) || isSolidGlue(rl, piece, piece ? 'under' : 'layer', !!photo))) yield* this.inParts(this.openSteps(wholeCard(W, H)));
        // (`asCut`: those no window goes through, as a worker makes them too)
        const trims: Trimmed[] | undefined = photo && piece && opts.beside ? (this.trims = []) : undefined, asCut = new Set<SheetSpec>(), specs = piece ? (yield* this.specs(rl, piece, F, W, H, out)).map((s) => { const q = this.holed(s); if (q === s) asCut.add(q); return q; }) : (shaped ? yield* this.filmSpecs(rl, F, W, H, ppm, out) : yield* this.flatSpec(rl, F, W, H)).map((s) => this.holed(s));
        this.trims = null;
        // (a piece laid on hot glue is held by that: none of its own glue is there, no smears beside it and nothing under it)
        // (the photo knows it from the press; every view from the strokes that run under the piece, glue/onHot.ts)
        if (piece && this.hotRest.length) yield* allLaid();
        const onHot = !!piece && (liesOnHotGlue(input.layers, rl, piece, ppm) || specs.some((s) => s.kind === 'paper' && !s.decal && this.liesOnHot(s)));
        const squeezed = piece && !onHot ? yield* glue('under') : [];
        // (a trace too thin to be a body stays a painted film)
        const smear = photo && !piece && rl.layer.kind === 'glue' ? yield* glue('layer') : null;
        const creased = rl.layer.pinches && piece ? pinchShape(rl.layer.pinches.list, (x, y) => [(x * rl.built!.buildScale - piece.x) * F.sx, (y * rl.built!.buildScale - piece.y) * F.sy]) : null;
        if (creased) for (const spec of specs) if (!spec.decal && (spec.kind === 'paper' || spec.kind === 'flap')) (spec.marks = creased), (spec.steep = this.photo ? 1 : LIVE_STEEP_PIECE), (spec.outlineKey += `|pinched ${hashSeed(JSON.stringify(rl.layer.pinches))}`);
        /** One sheet, once all that it lies on is there. `about`: done when all before it that its box touches is there as well (abreast.ts). */
        const layOne = function* (this: SceneBuilder, spec: SheetSpec, box: Made['box'], about?: Ask<null>): Generator<void, Made | null> {
          const placedAbout = function* (): Generator<void, void> { while (about && !about.done) { opts.beside!.waits = about; yield; } };
          // (a sheet reads the ground less than two cells beyond its box, and one beside it lies up to two beyond its own: latticeUnder. Long fibres and pads look further)
          const reach = (): number => 4 * ground.cell + (!photo && (hairs || raise >= RAISED_MM) ? FRINGE_MM : 0);
          const underOf = (far = reach()): string[] => [...placed, ...laid()].filter((p) => p.x0 < box.x1 + far && box.x0 < p.x1 + far && p.y0 < box.y1 + far && box.y0 < p.y1 + far).map((p) => p.version);
          const raise = spec.kind === 'paper' ? rl.elevationMm + (piece?.elevationMm ?? 0) : 0;
          const hairs = piece && (piece.look.cut.tool === 'torn' || spec.ripped) && spec.kind === 'paper' && !photo && fringeOf(piece.paper.id) ? edgeFibresStrength(project.finish) : 0;
          // (a film takes the heights under it along: what is laid on it later need not wait until it is made. As a rule the page is done with them before,
          // as it goes on with the first that can; this does not leave it to that)
          const land = abreast && spec.kind === 'film' ? copyUnder(landOf(box), box) : landOf(box);
          // (hot glue that reaches it holds a sheet flat from as far as 40 mm: said as it is asked now, before others are laid)
          const held = heldBy(spec, box);
          // (and the snippets that hang at its cut: one that stood up held the sheet above it like a tent pole. In 3D paper, where one works, only those: each time something was put down
          // the sheets it lies on were laid anew, and all that lies on them)
          if (covers.length && piece && ((photo && spec.kind === 'paper') || spec.kind === 'flap') && rl.elevationMm + piece.elevationMm < RAISED_MM) pressSheet(spec, pressedUnder(covers, n, rl.built!.pieces.indexOf(piece), box, spec.rings.map((g) => g.map(([u, v]) => toWorld(spec.frame, u, v))), spec.stiffness, steepest(spec.stiffness, piece.paper.id)));
          if (!photo && spec.kind === 'paper' && !spec.decal && covers.length && piece && rl.elevationMm + piece.elevationMm < RAISED_MM && isStuckDown(piece)) spec.flat = flattened(covers, n, rl.built!.pieces.indexOf(piece), box, () => spec.rings.map((g) => g.map(([u, v]) => toWorld(spec.frame, u, v))));
          const named = (...near: string[]): string => [spec.outlineKey, F.a, F.b, F.c, F.d, F.e, F.f, raise, spec.thickness(100), cardThick, project.id, cardPaper.stiffness, W, H, this.lies, ...near, ...(held ? [held] : []), ...(spec.pressed ? [`pressed ${spec.pressed.x0} ${spec.pressed.y0} ${spec.pressed.w} ${groundName(spec.pressed.left)}`] : []), ...(spec.flat ? [`flat ${spec.flat}`] : []), ...(hairs ? [`hairs ${hairs}`] : []), ...(crease ? [crease.key, crease.creased(rl.layer)] : []), ...(photo ? [photo.key, ...(piece ? this.strips.map((s) => s.key) : [])] : []), ...land.special, ...(spec.out ? ['out'] : []), ...(spec.rims ? [spec.rims === 'stiff' ? 'stiff rims' : 'rims'] : []), ...(this.dented ? [this.dented.key] : []), ...(swell?.on(rl.layer.id) ? [swell.key] : []), ...(this.stuck && piece ? [`stuck ${piece.look.glue.type} ${handOf(piece)}`] : []), ...(piece ? (this.overStrand.get(piece) ?? []).map((p) => p.name) : [])].join('|'), keyOf = (): string => named(...underOf());
          let hit = this.meshes.get(spec.id);
          // (what it is called goes by all about it. A film knows that in its first step. One that was laid before must know whether it still lies there; a new one is laid meanwhile)
          const first = !!about && !hit && spec.kind !== 'film';
          if (hit && spec.kind !== 'film') yield* placedAbout();
          let key = first ? '' : keyOf();
          // (something near it is another, which mostly changes nothing under this very sheet: then it lies as it lay. In a photo a sheet asks the others for more)
          const rest = photo ? undefined : named();
          // (long fibres sink down beside the sheet, pads stand on what is under it, covered or not: as far as its own fibres go, and a pad may stick out a little: a piece that is moved further off leaves it as it lies)
          const beside = (m: Mesh3D): string => {
            if (rest === undefined || !(hairs || raise >= RAISED_MM) || !m.index.length) return '';
            const [x0, y0, x1, y1] = boxOf(m), out = raise >= RAISED_MM ? 0.5 : 0;
            return ` ${groundName(supportUnder(land.ground, x0 - out, y0 - out, x1 + out, y1 + out, () => true).z)}`;
          };
          const on = hit?.cover && groundName(supportUnder(land.ground, box.x0, box.y0, box.x1, box.y1, hit.cover).z) + beside(hit.value.mesh);
          // (all about it is called as it was and still it lies on another ground: the edge of a sheet beside it reaches under its rim, half a cell past its outline)
          const sunk = !!hit?.cover && hit.key === key && hit.on !== on;
          if (hit?.cover && hit.key !== key && hit.rest === rest && hit.on === on) this.meshes.set(spec.id, (hit = { ...hit, key, version: hit.version ?? String(hashSeed(hit.key)) }));
          if (!hit || hit.key !== key || sunk) {
            const note: Laid | undefined = photo ? undefined : {}, swelling = spec.decal ? null : swell?.on(rl.layer.id), plain = piece && !swelling && !spec.decal && !spec.marks && asCut.has(spec) && !(specs.some((q) => q.kind === 'paper' && !q.decal && this.liesOnHot(q)));
            const apart = plain ? yield* this.apart(spec, rl, piece, raise, land, box, out, trims) : null;
            const made = apart ? apart.laid : yield* this.layDown(spec, raise, land, box, !!crease?.creased(rl.layer), hairs, swelling, note), creases = apart ? apart.creases : spec.life?.kept?.creases ?? null;
            // (cut out with a flame: every side of it is char, or the core would show as a pale line all round)
            // (and a hole's sides are char, not the colour of the sheet's core)
            const hole = made && piece?.byFire ? byHole(piece, F) : null, whole = !photo && !!piece?.look.cut.eaten;
            if (made && spec.kind === 'paper' && (hole || whole)) sidesFrom(made.mesh, (x, y) => (whole || hole!(x, y) < 0.6 ? 1 : 0), hole ?? undefined);
            if (first) {
              yield* placedAbout();
              key = keyOf();
            }
            const value = made ?? { mesh: EMPTY_MESH, top: null }, was = hit;
            // (laid down anew because something changed near it, and the same to the bit: the very same mesh, top and name, so that what is
            // worked out from them (thinned, the cover of its top, what lies on it) is found again. The new key, that it is not laid down again)
            const lying = note?.cover && { rest, on: note.on + beside(value.mesh), cover: note.cover };
            hit = was && sameBits(was.value, value) ? { key, value: was.value, version: was.version ?? String(hashSeed(was.key)), creases, ...lying } : { key, value, creases, ...lying, ...(sunk ? { version: String(hashSeed(`${key} ${lying && lying.on}`)) } : {}) };
            this.meshes.set(spec.id, hit);
          }
          const { mesh, top } = hit.value;
          if (!mesh.index.length || !top) return null;
          yield* this.pause();
          if (spec.kind !== 'film') stampAll(top, coverOf(spec, 0.5 * ground.cell), knownOf(top));
          const version = hit.version ?? String(hashSeed(key));
          const material = piece && !spec.decal ? yield* this.inParts(pieceMaterial(rl, piece, spec, F, project.finish.handling ?? 0, !this.photo, this.foilGoes)) : filmMaterial(rl, spec);
          const bentFace = photo && !!piece && spec.kind === 'paper' && isFelt(piece.paper.id) && (rl.layer.bentV === 1 || !!this.overStrand.get(piece)?.some((p) => p.close));
          const sheet: Sheet3D = {
            id: spec.id, layerId: rl.layer.id, kind: spec.kind, mesh, meshVersion: version,
            materialVersion: [piece?.version ?? '', spec.decal ? spec.decal.rect : '', material.faceColor, material.thicknessMm, material.backUp, material.lip ?? 0, ...(material.foil ? [material.foil] : []), material.trace ? Object.values(material.trace) : '', ...(bentFace ? ['bent'] : [])].join('|'), material, piece,
            castsShadow: spec.kind !== 'film', ...(photo && !crease && spec.kind === 'paper' && hit.creases ? { creases: hit.creases } : {}), ...(bentFace ? { bentFace } : {}), ...(folds?.cracks && spec.kind !== 'film' && crease!.creased(rl.layer) ? { cracked: true } : {}),
          };
          return {
            sheet, version, box, pads: hit.value.pads ?? null, ...(spec.kind === 'film' ? { film: { top, cover: coverOf(spec, 0.5 * ground.cell), version } } : {}),
            outline: spec.kind !== 'film' && this.air && !spec.decal ? { rings: spec.rings.map((r) => r.map(([u, v]) => toWorld(spec.frame, u, v))), as: [spec.outlineKey, F.a, F.b, F.c, F.d, F.e, F.f].join() } : null,
          };
        };
        for (const spec of specs) {
          if (spec.decal && (onHot || (smear ? smear.length > 0 : isSolidGlue(rl, piece, spec.decal.what)))) continue;
          const box = worldBox(spec);
          if (!box || (!spec.out && (box.x1 <= 0 || box.y0 >= 0 || box.x0 >= W || box.y1 <= -H))) continue;
          const outline = spec.rings;
          // (a snippet that something is glued over was squashed flat and is not to be seen: it lifts nothing)
          if (spec.kind === 'flap' && piece && covers.length && rl.elevationMm + piece.elevationMm < RAISED_MM) {
            const at = rl.built!.pieces.indexOf(piece), seen = spec.rings.filter((g) => !coveredBy(covers, n, at, [g.map(([u, v]) => toWorld(spec.frame, u, v))]));
            if (!seen.length) continue;
            if (seen.length < spec.rings.length) {
              // (nor the ground for what comes next: that goes by its edge, and a little beyond it)
              const gone = spec.rings.filter((g) => !seen.includes(g)), { edge } = spec;
              spec.edge = (u, v) => (GONE_BY.some(([a, b]) => inRings(gone, u + a, v + b)) ? -9 : edge(u, v));
              (spec.outlineKey += `|seen ${spec.rings.map((g) => (seen.includes(g) ? 1 : 0)).join('')}`), (spec.rings = seen);
            }
          }
          used.add(spec.id);
          if (abreast) yield* abreast.add({ box, ...(spec.kind === 'film' ? { reads: true } : { place: placeOf(outline.map((r) => r.map(([u, v]) => toWorld(spec.frame, u, v))), spec.over), ahead: () => this.ahead(spec) }) }, this.hand(), (about) => layOne.call(this, spec, box, about));
          else take(yield* layOne.call(this, spec, box));
        }
        // what comes later lies on the glue (but glue squeezed out from under a piece does not lift that piece)
        yield* this.pause();
        const laidGlue = [...squeezed, ...(smear ?? (onHot ? [] : yield* glue(piece ? 'over' : 'layer')))];
        for (const l of lands) if (l !== outer) raiseGround(l.ground, laidGlue);
        placed.push(...raiseGround(ground, laidGlue));
        const near = hotGlueNear(laidGlue);
        if (near) this.hotNear.push(near);
        for (const s of laidGlue) if (isGlueMesh(s.mesh) && s.mesh.rest) this.hotRest.push({ rest: s.mesh.rest, ground });
        yield* this.pause();
      }
    }
    opts.beside?.noMore?.();
    yield* allMade();
    spare.length = 0;
    for (const rl of input.layers) {
      if ((rl.layer.opacity ?? 1) <= 0.001) continue;
      for (const piece of rl.built?.pieces ?? []) {
        const on = piece.ink?.on;
        const host = on && input.layers.find((q) => q.layer.id === on.id);
        if (!on || !host?.built) continue;
        const own = sheets.filter((q) => q.layerId === on.id);
        // (Renderer.ts drawnOn: its base matrix is the host layer's, without the build scale)
        const base = mat3Mul(mat3Mul(host.layerMatrix, mat3Scale(host.built.buildScale, host.built.buildScale)), Float32Array.from(on.m));
        const m = mat3Mul(mat3Mul(base, mat3Scale(1 / rl.built!.buildScale, 1 / rl.built!.buildScale)), mat3Translate(piece.x, piece.y));
        if (own.length) inks.push(...inkOn(rl, piece, m, ppm, own, sheets.lastIndexOf(own[own.length - 1]) + 1));
      }
    }
    // (marks of hands go onto the finished sheets: nothing was laid another way because of them)
    for (const { host, place, rl } of input.hands ?? []) {
      const piece = rl.built!.pieces[0], lies = sheets.findIndex((q) => q.layerId === host), own = host === null ? (place === 'on' ? sheets.slice(0, 1) : sheets) : place === 'on' ? sheets.filter((q) => q.layerId === host) : sheets.slice(0, Math.max(0, lies));
      if ((host !== null && lies < 0) || !own.length) continue;
      // (each right after the very sheet it is on, whatever comes to lie over that later)
      for (const on of own) inks.push(...inkOn(rl, piece, mat3Mul(rl.layerMatrix, mat3Translate(piece.x, piece.y)), ppm, [on], sheets.indexOf(on) + 1));
    }
    if (solids.some((s) => s.pom && (!s.stem || s.stem.flat))) yield* this.inParts(pressPomsSteps(sheets, solids, new Map(input.layers.map((l, i) => [l.layer.id, i]))));
    for (const s of solids) topMm = Math.max(topMm, highest(s.mesh.position));
    for (const map of [this.tris, this.meshes, this.plans] as Map<string, unknown>[]) for (const k of [...map.keys()]) if (!used.has(k)) map.delete(k);

    const behind = this.holes.length ? yield* this.behind(input, ppm, W, H, bow, used) : [];
    sheets.push(...behind);
    const page = yield* this.pageBehind(input, W, H, bow, used);
    if (page) sheets.push(page);
    for (const q of this.holes) {
      const s = yield* this.tissue(q, W, H, bow, used, behind.length ? STACK * cardThick : 0);
      if (s) sheets.push(s);
    }
    // (its outline: everything was laid out on the flat card, now what is near the edge goes where the edge is)
    const edge = crease ? (yield* this.inParts(wavyEdgeSteps(project)))?.edge : undefined;
    if (edge) for (const s of [...sheets, ...solids]) {
      yield* this.pause();
      s.mesh = this.bend(s.mesh, edge);
      s.meshVersion += `~${hashSeed(edge.key)}`;
    }

    // (the rim of a burnt hole curls, and the films on the card with it. A photo does that itself, in finer triangles; the pages of a folded card are
    // made elsewhere, and stay flat there)
    const fire = photo || project.opening ? undefined : charredBy(project, W, H).charred;
    // (where the hole ends, how far every spot is from it, how it bends: each by itself, or the page stood still for all three)
    if (fire) {
      yield* this.pause();
      const at = firedRings({ ...project, burn: fireOf(project.burn) }, W, H, true)?.[0]?.[0];
      yield* this.pause();
      if (at) fire(at[0], at[1]);
      yield* this.pause();
    }
    const all = fire && [...sheets, ...solids].map((s) => s.meshVersion).join(), curl = fire && (yield* this.inParts(CURLS.steps(fire, all!, () => curlSteps(fire, W, H, gluedOn({ sheets, solids }), true, all!))));
    const bent = curl && sheets.find((s) => s.kind === 'card');
    // (thinned in steps: a large sheet cut up near a burn does not hold the page)
    if (curl && bent) bent.mesh = yield* this.inParts(thinSteps(bent.mesh, fire, 0, curl, BENT_MM, bent.material.thicknessMm));
    if (curl) for (const s of sheets) if ((s.kind === 'card' || s.kind === 'film') && s.mesh.index.length) {
      // (the marks on the card's own face: between corners of their own white paper came through)
      const rect = bent && !edge && s.id === PEELS_ID && s.material.decal?.rect;
      if (s !== bent) s.mesh = rect ? marksOver(bent!.mesh, rect) : yield* this.inParts(thinSteps(s.mesh, fire, 0, curl, BENT_MM));
      s.meshVersion += `~${hashSeed(curl.key)}`;
    }

    // (an edge that fire made is thin and lifts, on the card and on what was cut out with it; a photo does that itself, raytrace/shape/charred.ts)
    if (!photo && !project.opening) for (const s of sheets) {
      const edge = s.material.freshEdge ? s.material.burntEdge : undefined;
      if (!edge || !s.mesh.index.length) continue;
      // (its lift is worked out the first time it is asked: a sheet whose thinned mesh is kept never asks (thinned), and most burnt pieces
      // stay as they were when another piece is moved. What is glued on is read now, as it is now)
      const card = s.kind === 'card', holds = card ? holdingEdge(edge, { sheets, solids }) : null, key = ['edge', s.meshVersion, ...(holds?.names ?? [])].join(' '), mesh = s.mesh;
      // (what fire did to a piece is in the piece: the same one, in the same place, burns the same. And a card's edge goes by its outline, as its mesh does:
      // it is cut up as before when only what holds it down is another)
      const fire = s.piece ? s.materialVersion : s.meshVersion;
      let plan = this.plans.get(s.id);
      if (plan?.of !== fire) this.plans.set(s.id, (plan = { of: fire }));
      let made: Required<Curl> | null = null;
      const lifted = (): Required<Curl> => (made ??= edgeLift(edge, boxOf(mesh), card ? RIM_LIFT.card : RIM_LIFT.piece, key, holds ? gluedOn(holds) : [], plan)), lift: Curl = { key, at: (x, y) => lifted().at(x, y), ...(card ? { lattice: () => lifted().lattice() } : {}) };
      s.mesh = yield* this.inParts(thinSteps(s.mesh, edge, s.material.thicknessMm, lift, BENT_MM, 0, plan));
      if (card) for (const f of sheets) if (f.kind === 'film' && f.mesh.index.length) {
        let own = this.plans.get(f.id);
        if (own?.of !== fire) this.plans.set(f.id, (own = { of: fire }));
        f.mesh = yield* this.inParts(thinSteps(f.mesh, edge, 0, lift, BENT_MM, 0, own));
      }
      s.meshVersion += `~${hashSeed(lift.key)}`;
      // (the shadow maps end at topMm: what stands above it casts nothing)
      for (let k = 2; k < s.mesh.position.length; k += 3) if (s.mesh.position[k] > topMm) topMm = s.mesh.position[k];
    }

    // (three/foldShadows.ts: the ridges of a crumpled card stand higher than what is on it, and the maps cut them off)
    let ridges: Scene3D['ridges'];
    if (crease && project.crease && !photo && !opts.flat && foldShadows()) {
      for (let k = 2, z = sheets[0].mesh.position; k < z.length; k += 3) if (z[k] > topMm) topMm = z[k];
      ridges = ridgesOf(crease, W, H);
      for (const s of sheets) if (s.kind === 'card' || (s.kind === 'paper' && project.layers.some((l) => l.id === s.layerId && crease.creased(l)))) s.ridged = true;
    }

    let rims: RimsOn[] = [];
    if (poked) {
      rims = yield* this.inParts(bentRims(sheets, inks, poked, this.laidRims));
      // (the shadow maps end at topMm, and a hole poked from the other side has a collar)
      if ([...poked.values()].some((l) => l.some((h) => h.poke.b === 1))) topMm += COLLAR_MM;
    }

    const light = opts.light ?? computeLight(project, { cardThickMm: cardThick });
    const rig = light.rig!;
    const cam = cameraFor(project);
    this.stats.ms = typeof performance === 'undefined' ? 0 : performance.now() - t0;
    // (harness: a look at the meshes as they leave here)
    (globalThis as { __sceneSeen?: (sheets: Sheet3D[], solids: Solid3D[]) => void }).__sceneSeen?.(sheets, solids);
    return {
      version: String(hashSeed(...sheets.map((s) => `${s.id}:${s.meshVersion}:${s.materialVersion}`), ...solids.map((s) => `${s.id}:${s.meshVersion}`), ...inks.map((q) => [q.id, q.above, q.piece.version, ...q.toUv, q.opacity, ...q.under].join(':')), rigKey(rig))),
      widthMm: W, heightMm: H, cardThicknessMm: cardThick, topMm, ...(ridges ? { ridges } : {}), ...(folds?.cracks ? { cracks: folds.cracks } : {}), ...(room > 2 ? { roomMm: room - 2 } : {}), ...(rims.length ? { rims } : {}),
      table: layoutOf(project).surround === 'table' || hasHoles(project.burn) || poked?.has('card') || this.holes.length > 0,
      sheets, solids, inks,
      lights: areaLights(rig, W, H, cardThick),
      ambientSh: rig.sh.slice(),
      rig,
      camera: { position: [cam[0], -cam[1], cam[2]], target: [W / 2, -H / 2, cardThick] },
    };
  }

  /** Trims outlines (sheet mm) at the edge of the card, unless they may reach over it. `key` is empty when nothing does. */
  private *trim(rings: Ring[], F: Frame, W: number, H: number, out = false): Generator<void, Trimmed> {
    // (in a worker: as the page did it)
    const t = this.trimmed ? this.trimmed.shift()! : yield* this.trimNow(rings, F, W, H, out);
    this.trims?.push(t);
    return t;
  }
  /** What trim() says while the sheets of a piece are made (specs): noted here, or taken from there. */
  private trims: Trimmed[] | null = null;
  private trimmed: Trimmed[] | null = null;
  private *trimNow(rings: Ring[], F: Frame, W: number, H: number, out: boolean): Generator<void, Trimmed> {
    const { rim } = this;
    if (out) return { clipped: rings, key: '' };
    if (!rim) return trimBox(rings, F, W, H, this.area);
    const left = yield* this.inParts(rim.cut(rings.map((r) => r.map(([u, v]) => toWorld(F, u, v)))));
    return left ? { clipped: left.map((r) => r.map(([X, Y]) => toSheet(F, X, Y))), key: [F.a, F.b, F.c, F.d, F.e, F.f, rim.key].join(',') } : { clipped: rings, key: '' };
  }
  /** How far a point of the table (world mm) is from the edge of the card, + on it. */
  private toEdge(X: number, Y: number, [W, H]: readonly [number, number] = this.size): number {
    return this.rim ? this.rim.inside(X, Y) : Math.min(X, W - X, -Y, H + Y);
  }
  /** The card's own outlines, world mm, with the holes fire left in it. */
  private cardRings(project: Project, W: number, H: number): Ring[] {
    const { rim } = this, rings = cardRings(project, W, H);
    if (!rim) return rings;
    return hasHoles(project.burn) ? finish(rim.cut(rings)) ?? rings : rim.rings;
  }

  /** A sheet with the windows that were cut through it. */
  private holed(s: SheetSpec): SheetSpec {
    const F = s.frame, own = s.edge;
    let rings = s.rings;
    const by = this.through.filter((q) => {
      const left = q.cut(rings.map((r) => r.map(([u, v]) => toWorld(F, u, v))));
      if (left) rings = left.map((r) => r.map(([X, Y]) => toSheet(F, X, Y)));
      return left;
    });
    if (!by.length) return s;
    const round = (edge: SheetSpec['edge']): SheetSpec['edge'] => (u, v) => { const [X, Y] = toWorld(F, u, v); return by.reduce((d, q) => Math.min(d, q.outside(X, Y)), edge(u, v)); };
    return {
      ...s, rings, outlineKey: [s.outlineKey, F.a, F.b, F.c, F.d, F.e, F.f, ...by.map((q) => q.key)].join('|'),
      edge: round(own), ...(s.own ? { own: round(s.own) } : {}),
    };
  }

  /** Where glue ends: at the edge of the card, and at the windows that were cut through it. */
  private glueEnds(): Pick<Rim, 'key' | 'inside'> | null {
    const { rim, through, air, size } = this;
    const open = air ? this.openOf(wholeCard(...size)) : [];
    if (!through.length && !open.length) return rim;
    const hole = open.length ? distanceTo(open) : null;
    return {
      key: [rim?.key ?? '', ...through.map((q) => q.key), ...(hole ? [`${air!.key}|${this.lain.length}`] : [])].join('|'),
      inside: (X, Y) => through.reduce((d, q) => Math.min(d, q.outside(X, Y)), Math.min(rim ? rim.inside(X, Y) : Infinity, hole ? hole(X, Y) : Infinity)),
    };
  }

  /** The paper that was glued on so far, each piece's outline, sheet mm, y up. */
  private lain: Ring[][] = [];

  /**
   * Where in `paper` there is nothing to lie on since a fire: not the card any more, and no piece either. Glue and glitter are not there
   * (Standard shows none), whatever lies under the card.
   */
  private openOf(paper: Ring[]): Ring[] {
    return finish(this.openSteps(paper));
  }
  /**
   * The same in steps. Every blob of glue asks, and each piece glued on takes its part out of what the ones before it left: so the answer is carried on
   * from where it was. (Begun anew each time, a full card took ten seconds for each blob.)
   */
  private *openSteps(paper: Ring[]): Generator<void, Ring[]> {
    const { air, lain, lainAs, opens } = this;
    if (!air) return [];
    const name = paper.map((r) => r.join()).join(';');
    let at = opens.get(name);
    if (!at) opens.set(name, (at = { n: 0, open: yield* OPENS.steps(air.rings, name, () => cutAwaySteps(air.rings, paper)) }));
    for (; at.n < lain.length && at.open.length; at.n++) {
      const piece = lain[at.n], a = bounds(piece), b = bounds(at.open), was = at.open;
      if (a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY) at.open = yield* OPENS.steps(was, lainAs[at.n], () => cutAwaySteps(piece, was));
    }
    return at.open;
  }
  /** What is still open of each `paper` asked for, after so many of `lain`; and by what each of those is known. */
  private opens = new Map<string, { n: number; open: Ring[] }>();
  private lainAs: string[] = [];

  /**
   * What is glued behind the card, as far as a window shows it. Like the tissue it lies inside the card's thickness, where only the hole gives it
   * away: so all of it together is pressed as thin as `STACK` of the card. The later in the list, the nearer to the eye.
   */
  private *behind(input: RenderInput, ppm: number, W: number, H: number, bow: (x: number, y: number) => number, used: Set<string>): Generator<void, Sheet3D[]> {
    const holes = this.holes.map((q) => bounds(q.rings)), found: { rl: RenderLayer; piece: BuiltPiece; spec: SheetSpec; box: NonNullable<ReturnType<typeof worldBox>> }[] = [];
    for (const rl of input.candle?.behind ?? []) for (const piece of rl.built?.pieces ?? []) {
      if (piece.ink || (rl.layer.opacity ?? 1) <= 0.001) continue;
      const F = frameOf(mat3Mul(rl.layerMatrix, mat3Translate(piece.x, piece.y)), ppm);
      if (!(F.sx > 0) || !(F.sy > 0)) continue;
      for (const spec of yield* this.specs(rl, piece, F, W, H)) {
        const box = spec.kind === 'paper' ? worldBox(spec) : null;
        if (box && holes.some((b) => b.minX < box.x1 && box.x0 < b.maxX && b.minY < box.y1 && box.y0 < b.maxY)) found.push({ rl, piece, spec, box });
      }
    }
    const out: Sheet3D[] = [], room = (STACK * this.cardMm) / Math.max(1, found.length);
    for (const [n, { rl, piece, spec, box }] of found.entries()) {
      const F = spec.frame, press = Math.min(1, room / spec.thickness(100)), id = `behind/${spec.id}`;
      const thin: SheetSpec = { ...spec, id, bevel: spec.bevel * press, thickness: (d, u, v) => press * spec.thickness(d, u, v) };
      const key = [spec.outlineKey, F.a, F.b, F.c, F.d, F.e, F.f, this.photo!.key, this.crease?.key ?? '', this.cardMm, room, n].join('|');
      used.add(id);
      let hit = this.meshes.get(id);
      if (!hit || hit.key !== key) {
        const under = makeGrid(box.x0 - 1, box.y0 - 1, box.x1 + 1, box.y1 + 1, 0, 0.5), tri = yield* this.triFor(thin);
        for (let j = 0, k = 0; j < under.h; j++) for (let i = 0; i < under.w; i++, k++) under.z[k] = Math.max(0, bow(under.x0 + i * under.cell, under.y0 + j * under.cell)) + 0.005 + n * room;
        hit = { key, value: { mesh: tri ? yield* this.inParts(sheetMesh(tri, thin, under)) : EMPTY_MESH, top: null } };
        this.meshes.set(id, hit);
      }
      if (!hit.value.mesh.index.length) continue;
      const material = finish(pieceMaterial(rl, piece, spec, F, input.project.finish.handling ?? 0, false, this.foilGoes));
      out.push({ id, layerId: rl.layer.id, kind: 'paper', mesh: hit.value.mesh, meshVersion: String(hashSeed(key)), materialVersion: [piece.version, material.faceColor, material.thicknessMm, ...(material.folds ? [material.folds.slope, !!material.folds.marked] : [])].join('|'), material, piece, castsShadow: true });
      yield* this.pause();
    }
    return out;
  }

  /**
   * One page of a card that opens, with a hole through it: the inside page that lies behind it when the card is shut (burn/underPage.ts,
   * as Standard shows it). Lies at the very bottom of the card's thickness (under a dot that still hangs), so only a hole gives it away.
   */
  private *pageBehind(input: RenderInput, W: number, H: number, bow: (x: number, y: number) => number, used: Set<string>): Generator<void, Sheet3D | null> {
    const { underImage: image, project } = input;
    // (there is one only when a hole goes through; in a photo the card is laid whole here and punched afterwards, holes/whole.ts)
    if (!image) return null;
    const bg = project.background, paper = getPaperType(bg.paper.type), id = PAGE_BEHIND_ID, thick = 0.01, { rim } = this;
    const spec: SheetSpec = {
      id, layerId: null, kind: 'paper', piece: null, frame: { sx: 1, sy: 1, a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, mirrored: false },
      rings: rim?.rings ?? [[[0, 0], [W, 0], [W, -H], [0, -H]]], outlineKey: `behind|${W}|${H}${rim ? `|${rim.key}` : ''}`, spacing: 3,
      edge: rim ? (u, v) => rim.inside(u, v) : (u, v) => Math.min(u, W - u, -v, H + v), uvScale: [1 / W, 1 / H], grain: W >= H ? 0 : Math.PI / 2,
      thickness: () => thick, stiffness: 1, wave: 0, waveLength: 40, waveSeed: 0, raster: false, bevel: 0, decal: null,
    };
    used.add(id);
    const key = [spec.outlineKey, thick, this.lies, this.photo?.key ?? '', this.crease?.key ?? ''].join('|');
    let hit = this.meshes.get(id);
    if (!hit || hit.key !== key) {
      const under = makeGrid(0, -H, W, 0, 0, this.crease || this.photo ? 0.5 : this.lies ? 1 : 2), tri = yield* this.triFor(spec);
      for (let j = 0; j < under.h; j++) for (let i = 0; i < under.w; i++) under.z[j * under.w + i] = bow(i * under.cell, -H + j * under.cell) + 0.001;
      hit = { key, value: { mesh: tri ? yield* this.inParts(sheetMesh(tri, spec, under)) : EMPTY_MESH, top: null } };
      this.meshes.set(id, hit);
    }
    if (!hit.value.mesh.index.length) return null;
    let seen = this.pictured.get(image);
    if (!seen) this.pictured.set(image, (seen = { n: ++this.pictures, pixels: pixelsOf(image) }));
    const color = hexLinear(bg.paper.tint ?? paper.baseColor);
    return {
      id, layerId: null, kind: 'paper', mesh: hit.value.mesh, meshVersion: String(hashSeed(key)), materialVersion: `behind|${seen.n}`, piece: null, castsShadow: false,
      material: {
        paper, thicknessMm: thick, faceColor: color, coreColor: color, backColor: color, albedo: seen.pixels, picture: null, fields: null, mmPerTexel: 1,
        decal: null, backUp: false, cut: bg.edge, tornBandMm: 0, translucency: 0, gloss: bg.paper.gloss ?? paper.gloss, metallic: 0, seed: hashSeed(project.id, 'behind'),
      },
    };
  }
  private pictured = new WeakMap<ImageBitmap, { n: number; pixels: ImageData }>();
  private pictures = 0;

  /** The tissue paper behind a window. `over`: what lies between it and the table. It lies between the card and the table: where the card is, it is inside the card's thickness and not seen. */
  private *tissue(q: Hole, W: number, H: number, bow: (x: number, y: number) => number, used: Set<string>, over = 0): Generator<void, Sheet3D | null> {
    if (!q.scrap || !q.tissue) return null;
    const paper = getPaperType('tissue'), id = `${q.id}#tissue`, thick = paper.thicknessMm, scrap = q.scrap, seed = hashSeed(q.seed, 'tissue');
    const F: Frame = { sx: 1, sy: 1, a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, mirrored: false };
    const { clipped } = yield* this.trim(scrap.rings, F, W, H), { rim } = this;
    const spec: SheetSpec = {
      id, layerId: q.id, kind: 'paper', piece: null, frame: F, rings: clipped, outlineKey: `${q.key}|${W}|${H}|tissue${rim ? `|${rim.key}` : ''}`, spacing: 1.5,
      edge: (u, v) => Math.min(-scrap.outside(u, v), this.toEdge(u, v, [W, H])), uvScale: [1 / W, 1 / H], grain: Math.PI / 2, thickness: () => thick,
      stiffness: paper.stiffness, wave: 0, waveLength: 40, waveSeed: 0, raster: false, bevel: 0, decal: null,
    };
    const box = worldBox(spec);
    if (!box) return null;
    used.add(id);
    const key = [spec.outlineKey, this.photo!.key, this.crease?.key ?? '', ...(over ? [over] : [])].join('|');
    let hit = this.meshes.get(id);
    if (!hit || hit.key !== key) {
      const under = makeGrid(box.x0 - 1, box.y0 - 1, box.x1 + 1, box.y1 + 1, 0, 0.5), tri = yield* this.triFor(spec);
      for (let j = 0, k = 0; j < under.h; j++) for (let i = 0; i < under.w; i++, k++) {
        const x = under.x0 + i * under.cell, y = under.y0 + j * under.cell;
        under.z[k] = Math.max(0, bow(x, y)) + 0.01 + over + scrap.z(x, y);
      }
      hit = { key, value: { mesh: tri ? yield* this.inParts(sheetMesh(tri, spec, under)) : EMPTY_MESH, top: null } };
      this.meshes.set(id, hit);
    }
    if (!hit.value.mesh.index.length) return null;
    const color = hexLinear(q.tissue);
    return {
      id, layerId: q.id, kind: 'paper', mesh: hit.value.mesh, meshVersion: String(hashSeed(key)), materialVersion: `tissue|${q.tissue}|${seed}`, piece: null, castsShadow: true,
      material: {
        paper, thicknessMm: thick, faceColor: color, coreColor: color, backColor: color, albedo: null, picture: null, fields: null, mmPerTexel: 1, decal: null, backUp: false, cut: 'scissors',
        tornBandMm: 0, translucency: getPaperSurface(paper.id).sss.T, gloss: paper.gloss, metallic: 0, seed,
      },
    };
  }

  /** The card's own creases and puckers, card mm with y down. */
  private marks: PinchShape | null = null;
  /** ... those painted into its picture, and where a folding card's page will be bent (SceneOptions.dented). */
  private painted: PinchShape | null = null;
  private dented: SceneOptions['dented'];

  /** What bends the sheet by itself: a photo's dents, and its creases. The card's dents are not in `spec`. */
  private keptOf(spec: SheetSpec, own: boolean, play = 1) {
    const base = !own ? null : spec.kind === 'card' ? this.kept : spec.life?.kept ?? spec.grips;
    if (base && spec.piece && this.overStrand.has(spec.piece)) return withMarks({ ...base, key: `${base.key}|rubbed`, z: (u: number, v: number) => RUBBED_BEND * base.z(u, v) }, spec.marks);
    // (what hands bent in it is in the paper: that stays wherever it is glued down, raytrace/shape/grips.ts)
    const { pressed, frame } = spec, grips = spec.life?.grips ?? spec.grips, calm = base && play < 1 ? { ...base, key: `${base.key}|play`, z: grips ? (u: number, v: number) => play * base.z(u, v) + (1 - play) * grips.z(u, v) : (u: number, v: number) => play * base.z(u, v) } : base;
    return withMarks(calm && pressed ? { ...calm, z: (u: number, v: number) => heldUnder(pressed, ...toWorld(frame, u, v), calm.z(u, v)) } : calm, spec.marks);
  }

  /** How it lies by itself, if that is not known yet. */
  private *alive(spec: SheetSpec): Generator<void, void> {
    if (!spec.later) return;
    spec.life = yield* this.inParts(spec.later());
    spec.later = undefined;
    yield* this.pause();
  }
  /** The same triangles = the same string. */
  private triKey(spec: SheetSpec): string {
    const { folds, photo } = this, F = spec.frame;
    const near = spec.piece ? (this.overStrand.get(spec.piece) ?? []).filter((p) => p.close).map((p) => p.name).join() : '';
    return `${spec.outlineKey}${near && `|${near}`}${spec.round ? `|round ${spec.round}` : ''}${this.dented ? `|${this.dented.key}` : ''}${photo ? `|${photo.key}` : ''}${folds ? `|${[this.crease!.key, F.a, F.b, F.c, F.d, F.e, F.f]}` : ''}${this.nearFold(spec) ? `|over the fold ${[F.a, F.b, F.c, F.d, F.e, F.f]}` : ''}`;
  }
  /** A sheet that lies over the fold of a page has small triangles there: it bends. Null: it does not. */
  private nearFold(spec: SheetSpec): ((u: number, v: number) => boolean) | null {
    const { area: [x0, y0, , y1], size: [W, H] } = this, F = spec.frame, across = x0 < 0 ? [1, 0, 0] : this.area[2] > W ? [1, 0, W] : y1 > 0 ? [0, 1, 0] : y0 < -H ? [0, 1, -H] : null;
    if (!across || spec.kind === 'card') return null;
    const b = worldBox(spec), [ex, ey, at] = across, lo = b && (ex ? b.x0 : b.y0), hi = b && (ex ? b.x1 : b.y1);
    if (lo === null || hi === null || lo > at - 0.01 || hi < at + 0.01) return null;
    return (u, v) => Math.abs(ex * (F.a * u + F.c * v + F.e) + ey * (F.b * u + F.d * v + F.f) - at) < FOLD_NEAR_MM;
  }
  private *triFor(spec: SheetSpec): Generator<void, Tri2D | null> {
    // (a final picture has finer ones of the same outline)
    const { folds, photo } = this, F = spec.frame;
    const hit = this.tris.get(spec.id), key = this.triKey(spec);
    if (hit && hit.key === key) return hit.value;
    this.stats.triangulated++;
    const { tear } = spec, kept = this.keptOf(spec, spec.kind === 'card' || !this.crease), fold = folds ? (u: number, v: number) => folds.sharp(F.a * u + F.c * v + F.e, F.b * u + F.d * v + F.f) : kept?.near;
    const fine = tear ? { mm: tear.fineMm, at: fold ? (u: number, v: number) => tear.fine(u, v) || fold(u, v) : tear.fine } : fold ? { mm: folds ? photo!.foldMm : kept!.mm, at: fold } : undefined;
    const { foil } = spec, was = fine, edged = foil ? { mm: Math.min(was?.mm ?? FOIL_FINE_MM, FOIL_FINE_MM), at: (u: number, v: number) => foil.near(u, v) || !!was?.at(u, v) } : was;
    const { dented } = this, bent = dented && spec.kind !== 'card' && !folds ? (u: number, v: number) => dented.near(F.a * u + F.c * v + F.e, F.b * u + F.d * v + F.f) : null;
    const nearFold = this.nearFold(spec), fold2 = nearFold ? (u: number, v: number) => nearFold(u, v) || !!bent?.(u, v) : bent;
    const close = fold2 ? { mm: Math.min(edged?.mm ?? FINE_MM, FINE_MM), at: edged ? (u: number, v: number) => edged.at(u, v) || fold2(u, v) : fold2 } : edged;
    const strand = spec.piece && spec.kind === 'paper' && nearClose(this.overStrand.get(spec.piece)), along = strand ? { mm: Math.min(close?.mm ?? 9, photo ? CLOSE_MM.photo : CLOSE_MM.live), at: (u: number, v: number) => strand(F.a * u + F.c * v + F.e, F.b * u + F.d * v + F.f) || !!close?.at(u, v) } : close;
    const clean = cleanRings(spec.rings, OUTLINE_EPS_MM);
    yield* this.pause();
    const value = yield* this.inParts(triangulateSteps(clean, spec.spacing, spec.edge, spec.round ? spec.round : foil ? (foil.bare ? 0 : FOIL_RIM_MM) : this.photo && (spec.kind === 'paper' || spec.kind === 'flap') ? this.photo.rimMm : 0, along, spec.round ? FELT_RIM_MM / 3 : 0));
    this.tris.set(spec.id, { key, value });
    return value;
  }

  /** Lays one sheet on what is there; `top` = its upper face on the ground lattice. `hairs`: how many long fibres stand out of its tear, 1 = as many as in real paper. */
  /** Paper that was pressed down over a cord or a strand of wool (craftbox/underPaper.ts). */
  private overStrand = new Map<BuiltPiece, Press[]>();
  /** A card made since its glued pieces lie on what is under them spot by spot (Project.liesAs, lieDown.ts). */
  private stuck = false;
  /** Per hot-glue layer laid so far: is there hot glue within `reach` mm of a place (world mm)? */
  private hotNear: ((X: number, Y: number, reach: number) => boolean)[] = [];
  /** ... and where a piece pressed onto such glue came to rest (glueMesh.ts rest), with the ground the pieces are laid on. */
  private hotRest: { rest: NonNullable<GlueMesh['rest']>; ground: Grid }[] = [];

  /**
   * Was this sheet pressed onto hot glue laid before it: is there a place inside its outline where the press left a piece's
   * underside and nothing lies there yet? (A piece laid later across that one, or across the roll beside it, was not.)
   */
  private liesOnHot(s: SheetSpec): boolean {
    const box = this.hotRest.length ? worldBox(s) : null;
    if (!box) return false;
    const inside = coverOf(s, 0);
    for (let Y = box.y0 + 0.25; Y < box.y1; Y += 0.5) for (let X = box.x0 + 0.25; X < box.x1; X += 0.5) {
      if (!inside(X, Y)) continue;
      for (const h of this.hotRest) { const z = h.rest(X, Y, 0); if (z === z && sampleGrid(h.ground, X, Y) < z + 0.08) return true; }
    }
    return false;
  }

  /** Of a sheet that may not be laid yet: its triangles. */
  private *ahead(spec: SheetSpec): Generator<void, void> {
    yield* this.alive(spec);
    yield* this.triFor(spec);
  }
  /** Asks a worker to lay this sheet, and waits for it. Null: nobody can, or the page has taken it over: then it lays it itself. */
  private *apart(spec: SheetSpec, rl: RenderLayer, piece: BuiltPiece, raise: number, land: Land, box: Box, out: boolean, trims: Trimmed[] | undefined): Generator<void, LayGot | null> {
    const { beside, photo } = this;
    // (what has functions in it that a worker cannot be given: creases on a card that has other heights as well, a bit of foil folded over)
    const { crease, folds } = this;
    if (!beside?.lay || !photo || !trims || (crease && !folds?.piece) || this.dented || spec.foil?.bare || !photo.key.startsWith(LIFE.key)) return null;
    const { strips, rimmed, foiled, foilGoes, handling, cardMm, size, rim } = this, key = this.triKey(spec), had = this.tris.get(spec.id), tri = had?.key === key ? { value: had.value } : null;
    const bytes = piece.fields.byteLength + (piece.glue?.byteLength ?? 0) + (piece.worn?.byteLength ?? 0);
    const ask = beside.lay(() => ({
      id: spec.id, piece: bareOf(piece), layer: rl.layer, elevationMm: rl.elevationMm, frame: spec.frame, size, out, rings: spec.rings, outlineKey: spec.outlineKey, raise, box, pressed: spec.pressed ?? null, land: cutOut(land.ground, land.z, box),
      hand: { photoKey: photo.key, strips, area: this.area, rimmed, foiled, foilGoes, handling, cardMm, overStrand: this.overStrand.get(piece) ?? null, stuck: this.stuck }, rim: rim && packRim(rim), trims, tri,
      crease: crease && { key: crease.key, creased: crease.creased(rl.layer), ...folds!.piece!(box.x0 - 1, -box.y1 - 1, box.x1 + 1, -box.y0 + 1) },
    }), spec.id, bytes);
    while (!ask.done) { beside.waits = ask; yield; }
    if (!ask.got) return null;
    this.stats.meshed++;
    if (!tri) this.stats.triangulated++, this.tris.set(spec.id, { key, value: ask.got.tri });
    return ask.got;
  }
  /** For a worker: one sheet, from what apart() tells of it. `beside`: what was settled before, and takes what settles now. */
  *layApart(a: LayAsk, beside: Beside): Generator<void, Omit<LayGot, 'settled'>> {
    const { hand, piece } = a;
    Object.assign(this, { photo: { ...LIFE, key: hand.photoKey }, beside, strips: hand.strips, area: hand.area, rimmed: hand.rimmed, foiled: hand.foiled, foilGoes: hand.foilGoes, handling: hand.handling, cardMm: hand.cardMm, overStrand: new Map(hand.overStrand ? [[piece, hand.overStrand]] : []), stuck: hand.stuck, size: a.size, rim: a.rim && unpackRim(a.rim), trimmed: a.trims.slice(), papers: true });
    if (a.crease) {
      const { key, creased, heights, folds } = a.crease, at = heightIn(heights), fold = foldIn(folds);
      this.crease = { key, at, creased: () => creased };
      this.folds = { sharp: (x, y) => fold(x, -y), z: (x, y) => 0 + at(x, -y) };
    }
    const all = yield* this.specs({ layer: a.layer, elevationMm: a.elevationMm } as RenderLayer, piece, a.frame, a.size[0], a.size[1], a.out), spec = all.find((s) => s.id === a.id);
    if (spec) pressSheet(spec, a.pressed);
    if (!spec) throw new Error(`no sheet ${a.id} in its piece`);
    spec.rings = a.rings;
    spec.outlineKey = a.outlineKey;
    if (a.tri) this.tris.set(a.id, { key: this.triKey(spec), value: a.tri.value });
    const laid = yield* this.layDown(spec, a.raise, { ground: { ...a.land.of, z: a.land.ground }, z: a.land.bare, cut: a.land, groundAt: () => NaN, special: [] }, a.box, !!a.crease?.creased);
    return { laid, tri: this.tris.get(a.id)?.value ?? null, creases: spec.life?.kept?.creases ?? null };
  }

  private *layDown(spec: SheetSpec, raise: number, { ground, z: whole, cut }: Land, box: { x0: number; y0: number; x1: number; y1: number }, creased = false, hairs = 0, swelling: ((x: number, y: number) => number) | null = null, note?: Laid): Generator<void, { mesh: Mesh3D; top: Grid; pads: Solid3D['mesh'] | null } | null> {
    yield* this.alive(spec);
    const tri = yield* this.triFor(spec);
    if (!tri) return null;
    yield* this.pause();
    this.stats.meshed++;
    const F = spec.frame;
    // (where each point of the lattice lies on the sheet, and how far from its edge: asked for once, not by everything that walks over the lattice below)
    const { i0, j0, ...lattice } = latticeUnder(ground, box.x0, box.y0, box.x1, box.y1), many = lattice.w * lattice.h, under = { i0, j0, w: lattice.w, h: lattice.h }, [lies, bare] = cut ? [heightsAt(cut, cut.ground, under), heightsAt(cut, cut.bare, under)] : [partOf(ground, ground.z, under), partOf(ground, whole, under)], places = lent(3 * many), U = places.subarray(0, many), V = places.subarray(many, 2 * many), D = places.subarray(2 * many, 3 * many);
    for (let j = 0; j < lattice.h; j++) {
      if (j % 24 === 23) yield* this.pause();
      placeRow(F, lattice, j, U, V);
      for (let k = j * lattice.w, end = k + lattice.w; k < end; k++) D[k] = spec.edge(U[k], V[k]);
    }
    const support: Grid = { ...lattice, z: new Float32Array(many).fill(NONE) }, grow = ground.cell + (spec.over ?? 0);
    const cover = note && (note.cover = new Uint8Array(many));
    for (let k = 0; k < many; k++) if (D[k] > -grow && inRaster(spec, U[k], V[k])) (support.z[k] = lies[k]), cover && (cover[k] = 1);
    if (note) note.on = groundName(support.z);
    const strips = stripsNear(this.strips, box), loose = (k: number): number => looseUnder(strips, lattice.x0 + (k % lattice.w) * lattice.cell, lattice.y0 + Math.floor(k / lattice.w) * lattice.cell);
    // (a letter that lies quite beside the card, on nothing: on the table)
    if ((this.rim || spec.out) && (!spec.out || support.z.some((v) => v > 0))) {
      // (beyond its edge the card goes on, for what lies on it: paper does not fold down there)
      const soft = spec.out ? SAG_MM * (1 - 0.6 * spec.stiffness) : 0;
      for (let j = 0, k = 0; j < support.h; j++) for (let i = 0; i < support.w; i++, k++) {
        const d = -this.toEdge(support.x0 + i * support.cell, support.y0 + j * support.cell);
        if (d < 0) continue;
        const flat = bare[k], most = 0.9 * flat;
        support.z[k] = Math.max(support.z[k], flat - (soft ? most * (1 - Math.exp((-soft * (d / SAG_AT_MM) ** 4) / most)) : 0));
      }
    }
    yield* this.pause();
    const own = spec.own ?? spec.edge;
    const raised = raise >= RAISED_MM;
    // (over a cord: on the air a hand left beside it as well)
    const onStrand = spec.piece ? this.overStrand.get(spec.piece) : undefined, pressed = !!onStrand?.length && !raised;
    const close = pressed && !creased && onStrand!.every((p) => p.close), under0 = close ? support.z.slice() : null;
    const tents = pressed ? yield* this.inParts(tentsOn(support, lies, bare, onStrand!, !!this.photo)) : null, gives = tents?.where;
    yield* this.pause();
    // held up on pads it stays as flat as the highest thing under it asks for; glued down it follows
    // (glued paper follows the long bend of the card. Laid over the bent card itself, drape() would round every edge down to the lowest
    // spot under the piece and lift it again too far: thin tips stood half a millimetre up)
    // (what was on the card when it was crumpled has the very same folds: only what it lies on besides the card is draped over)
    const same = creased && this.folds, bent = (same || ((this.photo || this.lies) && !this.crease)) ? new Float32Array(support.z.length) : null;
    if (bent) {
      bent.set(bare);
    }
    const flat: Grid = bent ? { ...support, z: less(support.z, bent) } : support;
    // (photo: paper gives way as paper does. A crumpled card has done all its bending, and tape is no paper)
    const paper = this.photo && spec.piece && !raised && !creased && !this.crease ? { thicknessMm: spec.thickness(100), seed: spec.waveSeed, beside: this.beside, ...(onStrand ? { rubbed: pressed ? PRESSED_ON : RUBBED } : {}), held: (X: number, Y: number) => { const [u, v] = toSheet(F, X, Y); return Math.max(spec.life?.held?.(u, v) ?? 1, spec.free ? 1 - spec.free(u, v) : 0); } } : null;
    // (pressed close beside a strand: a laying of its own, which does not widen it)
    const laid = close ? yield* this.inParts(layClose(flat, (k) => (bent ? 0 : bare[k]), (k) => under0![k] - (bent ? bare[k] : 0), onStrand!, 1.6 * 9 ** spec.stiffness, spec.spacing * 0.5)) : null;
    // (and where it would still bend two ways at once there, as a glued sheet does: in flat faces)
    // (felt and crepe stretch, and stay round)
    if (laid && paper && !STRETCHES.has(spec.piece!.paper.id)) { const on = { ...flat, z: Float32Array.from(under0!, (v, k) => (v > NONE / 2 ? v - (bent ? bare[k] : 0) : v)) }, pl = yield* this.inParts(this.photo!.lay(on, { ...paper, rubbed: PRESSED_ON })); yield* this.inParts(oneWay(laid.b, pl, on, TWO_WAYS_CLOSE)); }
    // (from here on it only has to keep clear of what lies there, not of the air beside it)
    if (laid) for (let k = 0; k < many; k++) support.z[k] = laid.clear[k] > NONE / 2 ? laid.clear[k] + (bent ? bare[k] : 0) : NONE;
    // (glued down: on whatever is there, spot by spot. Over a cord it has a way of its own)
    const stuck = this.stuck && spec.piece && spec.kind === 'paper' && !raised && !creased && !this.crease && !onStrand && isStuckDown(spec.piece);
    // (pressed down over the edge of another and stuck there it has no waves and no bow of its own left: it lay on nothing that asked for them)
    const over = stuck && laps(flat), calm = over ? 0 : 1;
    // (3D paper: nor has one that others were glued over. With it each band of a rainbow lay on the humps of the one before, and the sixth stood 5 mm high)
    const keeps = this.photo ? 1 : calm * (1 - (spec.flat ?? 0));
    const b = laid ? laid.b : stuck ? yield* this.inParts(lieDown(flat, spec.piece!, spec.stiffness, spec.spacing * 0.5)) : paper ? yield* this.inParts(this.photo!.lay(flat, paper)) : yield* this.inParts(drapeSteps(flat, creased ? CREASED_MM : raised ? 4000 : onStrand ? Math.min(pressed ? bendOver(0.35 * spec.stiffness) : bendOver(spec.stiffness), bendRadiusMm(spec.stiffness)) : bendRadiusMm(spec.stiffness) * (spec.life?.held && this.photo ? this.photo.over * (spec.thicker ?? 1) : 1), spec.spacing * 0.5, pressed ? 0.04 : undefined));
    if (over && paper) yield* this.inParts(oneWay(b, yield* this.inParts(this.photo!.lay(flat, { ...paper, rubbed: RUBBED_DOWN })), flat));
    if (bent && !same) for (let i = 0; i < bent.length; i++) b.z[i] += bent[i];
    const covered = raised ? null : spec.pressed, asLaid = covered ? b.z.slice() : null;
    yield* this.pause();
    // paper is never quite flat: a slow wave, and a hair of air under loosely glued parts
    const wave = raised ? 0.05 : keeps * spec.wave + 0.45 * raise, waves = fbmAt(spec.waveSeed, spec.waveLength, 2);
    // (and the edges of a strip, all of which lies close to what was rubbed down on it: as in a photo)
    const edges = !this.photo && spec.flat && !raised && isStrip(spec.rings) ? 1 - RUBBED_FLAT * spec.flat : 1;
    const lift = spec.lift ? new Float32Array(b.z.length) : null, held = spec.life?.held;
    for (let j = 0; j < b.h; j++) {
      if (j % 48 === 47) yield* this.pause();
      for (let i = 0; i < b.w; i++) {
        const u = U[j * b.w + i], v = V[j * b.w + i];
        const w = wave > 0 ? Math.max(0, 0.5 + 0.6 * waves(u, v)) : 0;
        if (lift) lift[j * b.w + i] = edges * spec.lift!(u, v);
        b.z[j * b.w + i] += wave * w * (held && !raised && w > 0 ? 1 - held(u, v) : 1) * (spec.free ? spec.free(u, v) : 1) + (raised ? raise : 0);
      }
    }
    yield* this.pause();
    // (a loose edge bows up over some millimetres, tissue less, card more)
    if (lift) {
      soften(lift, support, 2.4 + 4 * spec.stiffness);
      let peak = 0, top: readonly [number, number] = [0, 0];
      if (held && !raised && spec.kind === 'paper') for (let j = 0, k = 0; j < b.h; j++) for (let i = 0; i < b.w; i++, k++) if (lift[k] > peak) {
        if (D[k] > 0) { peak = lift[k]; top = [U[k], V[k]]; }
      }
      const { look } = spec.piece ?? {}, up = peak > 0 && look ? this.photo!.comesUp(spec.piece!, { mm: Math.sqrt(F.sx * F.sy), skill: look.cut.skill, peak, at: top, edge: own }) : null;
      for (let j = 0, k = 0; j < b.h; j++) for (let i = 0; i < b.w; i++, k++) {
        if (i === 0 && j % 24 === 23) yield* this.pause();
        let z = held && lift[k] > 0 ? this.photo!.lifted(lift[k], spec.piece ?? undefined) : lift[k];
        if (up) z = Math.max(z, up(U[k], V[k]) * loose(k));
        b.z[k] += z;
      }
    }
    if (spec.life && !raised) for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) {
      if (i === 0 && j % 24 === 23) yield* this.pause();
      const k = j * b.w + i, u = U[k], v = V[k];
      b.z[k] += calm * spec.life(u, v, own === spec.edge ? D[k] : own(u, v)) * (spec.piece ? loose(k) : 1) * (spec.free ? spec.free(u, v) : 1);
    }
    yield* this.pause();
    if (paper) {
      if (gives && !laid) for (const g of new Set([support, flat])) for (let k = 0; k < gives.length; k++) g.z[k] -= GIVES_MM * gives[k];
      const rise = bent ? { ...b, z: less(b.z, bent) } : b;
      const was = laid && rise.z.slice();
      yield* this.inParts(this.photo!.asPaper(rise, flat, paper));
      if (was) for (let i = 0; i < was.length; i++) rise.z[i] += laid!.near[i] * (was[i] - rise.z[i]);
      if (bent) for (let i = 0; i < bent.length; i++) b.z[i] = rise.z[i] + bent[i];
    }
    // (where a thumb creased it)
    const crease = tents?.creased;
    if (crease) for (let k = 0; k < crease.length; k++) b.z[k] += crease[k];
    // (wet paint on this sheet: its waves come on top of whatever else lifts it, a corner that stands up stays up)
    if (swelling) for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) b.z[j * b.w + i] += swelling(b.x0 + i * b.cell, -(b.y0 + j * b.cell));
    if (spec.handled && !raised && !this.crease) for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) {
      if (i === 0 && j % 24 === 23) yield* this.pause();
      const k = j * b.w + i;
      b.z[k] += spec.handled(U[k], V[k], keeps) * (spec.piece ? loose(k) : 1);
    }
    yield* this.pause();
    if (covered) pressFlat(b, asLaid!, covered);
    const kept = this.keptOf(spec, !raised && !this.crease, calm), bends = kept && paper ? new Float32Array(b.z.length) : null;
    if (bends) for (let j = 0; j < b.h; j++) {
      if (j % 24 === 23) yield* this.pause();
      for (let i = 0; i < b.w; i++) bends[j * b.w + i] = kept!.z(U[j * b.w + i], V[j * b.w + i]);
    }
    // (every wave above only adds height, so a piece would float: glued down, it touches somewhere. With its bend, which is low in another place than the waves)
    if (spec.piece && !raised && (spec.life || !this.photo)) {
      let gap = Infinity;
      const gaps: number[] = [];
      for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) {
        if (i === 0 && j % 48 === 47) yield* this.pause();
        const k = j * b.w + i;
        if (!(D[k] > 0)) continue;
        if (paper) gaps.push(b.z[k] + (bends?.[k] ?? 0) - support.z[k]);
        else gap = Math.min(gap, b.z[k] + (same ? bent![k] : 0) - support.z[k]);
      }
      // (photo: not on the point of one tip, but on the lowest fiftieth of it)
      if (gaps.length) gap = Float32Array.from(gaps).sort()[Math.floor(0.02 * gaps.length)];
      if (gap < Infinity && gap > SETTLED_MM) {
        const down = gap - SETTLED_MM;
        if (paper) {
          // (what lies on a higher sheet cannot come down with the rest: from there it runs out in some mm. As a cliff it was a row of dark facets)
          const stays = new Float32Array(b.z.length);
          for (let i = 0; i < stays.length; i++) stays[i] = Math.min(down, Math.max(0, support.z[i] + SETTLED_MM - (bends?.[i] ?? 0) - (b.z[i] - down)));
          runOut(stays, b.w, b.h, RUNS_OUT * b.cell);
          yield* this.pause();
          for (let i = 0; i < stays.length; i++) b.z[i] += stays[i] - down;
        } else for (let i = 0; i < b.z.length; i++) b.z[i] -= down;
      }
    }
    yield* this.pause();
    const { cardMm } = this, kinks = kept ? (X: number, Y: number) => kept.z(...toSheet(F, X, Y)) : undefined;
    if ((paper || laid) && !same) yield* this.inParts(clearOf(b, support, onCard(tri.xy, F), tri.index, Math.min(0.08, 0.5 * spec.thickness(100)), kinks));
    let mesh = yield* this.inParts(sheetMesh(tri, spec, b, same ? (X, Y) => cardMm + same.z(X, Y) : undefined, kinks));
    if (hairs > 0) mesh = addFringe(mesh, tri, fringeOf(spec.piece!.paper.id)!, hashSeed(spec.piece!.seed, spec.id, 'fringe'), hairs, (X, Y) => sampleGrid(ground, X, Y),
      spec.rippedAt && ((X, Y) => spec.rippedAt!(...toSheet(F, X, Y))));
    // (a photo has finer ones, raytrace/matter/feltHairs.ts)
    if (spec.round && !this.photo) mesh = yield* this.inParts(addFuzz(mesh, tri, hashSeed(spec.piece?.seed ?? 0, spec.id, 'fuzz')));
    if (same && bent) for (let i = 0; i < bent.length; i++) b.z[i] += bent[i];
    yield* this.pause();
    const top: Grid = { ...b, z: new Float32Array(b.z.length) };
    for (let j = 0; j < b.h; j++) {
      if (j % 48 === 47) yield* this.pause();
      for (let i = 0; i < b.w; i++) {
        const k = j * b.w + i, u = U[k], v = V[k];
        top.z[k] = b.z[k] + spec.thickness(Math.max(0, D[k]), u, v) + (bends?.[k] ?? (kept ? kept.z(u, v) : 0)) + (spec.foil ? spec.foil.z(u, v) : 0);
      }
    }
    // each pad stands on the highest paper under it and ends a hair below the sheet
    const blocks: Block[] = [];
    const stands = raised && spec.pads?.length && cut ? putBack(cut) : ground;
    for (const r of raised ? spec.pads ?? [] : []) {
      const ring = r.map(([u, v]) => [F.a * u + F.c * v + F.e, F.b * u + F.d * v + F.f] as [number, number]);
      let z0 = -Infinity, z1 = Infinity;
      const see = (x: number, y: number) => {
        z0 = Math.max(z0, sampleGrid(stands, x, y));
        z1 = Math.min(z1, sampleGrid(b, x, y));
      };
      for (const [x, y] of ring) see(x, y);
      const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
      for (let x = Math.min(...xs); x < Math.max(...xs); x += ground.cell) for (let y = Math.min(...ys); y < Math.max(...ys); y += ground.cell) if (pointInRing(x, y, ring)) see(x, y);
      if (z1 - z0 > 0.3) blocks.push({ ring, z0: z0 + GAP_MM, z1: z1 - GAP_MM });
    }
    back(places);
    return { mesh, top, pads: blocks.length ? prisms(blocks) : null };
  }

  /** The card's own wrinkles, where they are folds (sheet/folds.ts). */
  private cardFolds(project: Project, W: number, H: number, grain: number): SheetFolds | undefined {
    const pp = cardPaperOf(project), id = getPaperType(pp.type).id;
    return sheetFolds(id, pp, [hash01(project.id, 'bx') * 300, hash01(project.id, 'by') * 300], W, H, [W / 2, -H / 2], grain, { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, mirrored: false });
  }

  private *cardSheet(input: RenderInput, W: number, H: number, thick: number, bow: (x: number, y: number) => number, used: Set<string>, outline?: Ring): Generator<void, Sheet3D> {
    const { project } = input;
    const bg = project.background;
    const paper = getPaperType(bg.paper.type);
    // (the edge of a hole that was poked is a cut like the card's own: no fire was there)
    const { rim } = this, poked = pokedEdge(project), ofCard = rim ? (u: number, v: number) => rim.inside(u, v) : (u: number, v: number) => Math.min(u, W - u, -v, H + v), toRim = poked ? (u: number, v: number) => Math.min(ofCard(u, v), poked(u, v)) : ofCard;
    // (torn as its pieces are: the same two lines, the same thickness between them)
    const lines = this.photo ? rim?.tear : undefined, tear = lines && this.photo!.tear(lines.field, lines.mm, hashSeed(project.id, 'card', 'tear'));
    const wrinkles = this.cardFolds(project, W, H, W >= H ? 0 : Math.PI / 2);
    // (a plain card's outline goes in and out with its folds; fire, creases and a torn or cut shape make their own)
    const ragKey = wrinkles && !project.burn && !this.crease && !rim && !this.holes.length && ragMm(wrinkles.slope) ? `|rag${wrinkles.slope.toFixed(4)} ${wrinkles.at.join()} ${smoothedPicture()[0]}` : '';
    const spec: SheetSpec = {
      id: 'card', layerId: null, kind: 'card', piece: null,
      frame: { sx: 1, sy: 1, a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, mirrored: false },
      // (fire and creases make an outline of their own)
      rings: this.holes.reduce((r, q) => q.cut(r) ?? r, outline && !project.burn && !this.crease && !rim ? [outline] : this.cardRings(project, W, H)).map((r) => (ragKey ? ragged(r, wrinkles!) : r)),
      outlineKey: `card|${W}|${H}${this.crease ? '|creased' : this.lies ? '|bent' : ''}${project.burn ? `|${hashSeed(project.burn.data)}` : ''}${this.holes.map((q) => `|${q.key}`).join('')}${rim ? `|${rim.key}` : ''}${ragKey}${this.marks ? `|pinched ${hashSeed(JSON.stringify(project.pinches))}` : ''}`,
      spacing: this.crease || this.marks ? 1.3 : this.photo ? 2 : this.lies ? 3 : 6,
      edge: this.holes.length ? (u, v) => this.holes.reduce((d, q) => Math.min(d, q.outside(u, v)), toRim(u, v)) : toRim,
      uvScale: [1 / W, 1 / H],
      // the card's machine direction runs along its long side
      grain: W >= H ? 0 : Math.PI / 2,
      thickness: tear ? (_, u, v) => (u === undefined ? thick : thick * tear.share(u, v!)) : () => thick, ...(tear ? { tear } : {}),
      stiffness: 1, wave: 0, waveLength: 40, waveSeed: 0, raster: false, bevel: tear ? 0 : Math.min(0.12, 0.25 * thick), decal: null,
    };
    if (this.marks) (spec.marks = this.marks), (spec.steep = this.photo ? 1 : LIVE_STEEP);
    // (what fire made of the outline is told from what the scissors made by the card's own line, to a hair)
    const own = rim && project.burn ? exactlyOn(rim.rings, toRim) : toRim;
    if (project.burn && hasHoles(project.burn)) {
      const fire = fireDistance(spec.rings, own);
      spec.square = (u, v) => fire(u, v) < 0.5;
    }
    if (project.burn && !this.photo) {
      // thin where fire took it, from both faces alike; whole again a millimetre in, and wherever no fire came near
      // (a photo thins it itself, in finer triangles: raytrace/shape/charred.ts thinBurnt; both at once would turn the rim inside out)
      const fire = fireDistance(spec.rings, own), whole = spec.thickness;
      spec.thickness = (d, u, v) => (u === undefined ? whole(d) : (whole(d, u, v) * (1 + burntLeft(fire(u, v!)))) / 2);
      spec.under = (u, v) => (thick * (1 - burntLeft(fire(u, v)))) / 2;
    }
    used.add('card');
    const key = `${spec.outlineKey}|${thick}|${project.id}|${paper.stiffness}|${this.lies}${this.crease ? `|${this.crease.key}` : ''}${this.photo ? `|${this.photo.key}` : ''}`;
    let hit = this.meshes.get('card');
    if (!hit || hit.key !== key) {
      this.stats.meshed++;
      const under = makeGrid(0, -H, W, 0, 0, this.crease || this.photo || this.marks ? 0.5 : this.lies ? 1 : 2);
      for (let j = 0; j < under.h; j++) {
        if (this.photo && j % 16 === 15) yield* this.pause();
        for (let i = 0; i < under.w; i++) under.z[j * under.w + i] = bow(i * under.cell, -H + j * under.cell);
      }
      const tri = (yield* this.triFor(spec))!;
      hit = { key, value: { mesh: yield* this.inParts(this.folds ? sheetMesh(tri, spec, makeGrid(0, -H, W, 0, 0, 2), this.folds.z) : sheetMesh(tri, spec, under, undefined, this.keptOf(spec, true)?.z)), top: null } };
      // (a card whose own edge was burnt, made since fire takes the sides too: char along that edge, not the core)
      const burnt = !this.photo && project.burnedAs && cardEdgeTool(project) === 'burned' ? this.firedCard(project, W, H).burntEdge : undefined;
      if (project.burn || burnt) sidesFrom(hit.value.mesh, burnt ? (u, v) => (burnt(u, v) < 0.6 ? 1 : own(u, v)) : own, project.burn ? fireDistance(spec.rings, own) : undefined);
      this.meshes.set('card', hit);
    }
    const img = input.backgroundImage;
    const face = hexLinear(img ? bg.paper.tint ?? paper.baseColor : bg.color);
    let picture: SheetMaterial['picture'] = null;
    if (img) {
      const r = pictureRect(img.width, img.height, project.canvas.widthPx, project.canvas.heightPx, framingOf(bg));
      const cw = project.canvas.widthPx, ch = project.canvas.heightPx;
      picture = { image: img, offset: [-r.x / r.w, -r.y / r.h], scale: [cw / r.w, ch / r.h] };
    }
    const { core, back } = sidesOf(paper, face, !!img, hexLinear);
    const material: SheetMaterial = {
      paper, thicknessMm: thick, faceColor: face, coreColor: core, backColor: back, ownColour: colouredThrough(paper, !!img),
      albedo: null, picture, fields: null, mmPerTexel: 1, decal: null, backUp: false, cut: bg.edge, tornBandMm: lines ? tornBand(paper) : 0,
      translucency: 0, gloss: bg.paper.gloss ?? paper.gloss, metallic: paper.metallic ?? 0, seed: hashSeed(project.id, 'card'), clouds: cloudsAt(300 * hash01(project.id, 'bx'), 300 * hash01(project.id, 'by'), W >= H ? 0 : Math.PI / 2, W >= H ? 0 : Math.PI / 2), ...this.firedCard(project, W, H),
      ...(project.burnedAs && cardEdgeTool(project) === 'burned' ? { freshEdge: true } : {}),
      folds: this.cardFolds(project, W, H, spec.grain),
    };
    // (3D paper has no shader that draws a burnt edge, as Standard does: it is painted into the card's picture)
    if (!this.photo && !img && project.burnedAs && material.burntEdge && cardEdgeTool(project) === 'burned') material.albedo = yield* this.singedFor(W, H, material.burntEdge, !!project.background.shape, bg.color);
    else if (!this.photo && this.singed?.picture) this.singed = { of: this.singed.of, edge: this.singed.edge };
    const { painted: marks } = this;
    if (marks && picture) {
      const painted = printedPicture(img!, picture.offset, picture.scale, W, H, marks);
      if (painted) picture.image = painted;
    } else if (marks) (material.marked = true), (material.albedo = cardPicture(W, H, bg.color, marks, material.albedo as Picture | null | undefined));
    return {
      id: 'card', layerId: null, kind: 'card', mesh: hit.value.mesh, meshVersion: String(hashSeed(key)),
      materialVersion: JSON.stringify([bg, project.id, img ? project.background.imageAssetId : null, ...(material.albedo ? [rim?.key] : []), ...(marks ? [project.pinches] : []), ...(img && project.crackedAs ? [cardWearKey(project), project.finish.handling] : [])]), material, castsShadow: true, piece: null, ...(lines ? { tear: lines } : {}),
    };
  }

  /** What lifted pieces left on the card (project.peels): a film over the box around all marks, painted from the app's own (render/flat.ts). */
  private *peelFilm(input: RenderInput, W: number, H: number, land: Land, used: Set<string>): Generator<void, Sheet3D | null> {
    const { peels = [], background, burn, spill } = input.project;
    if (!peels.length && !burn && !spill) return null;
    // (a burnt card: the film covers the whole card and has the card's holes)
    let [x0, y0, x1, y1] = burn || spill ? [0, 0, W, H] : [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of peels) {
      const r = 0.5 * Math.hypot(p.w, p.h) + 2;
      x0 = Math.min(x0, p.x - r); y0 = Math.min(y0, p.y - r); x1 = Math.max(x1, p.x + r); y1 = Math.max(y1, p.y + r);
    }
    const spec = yield* this.box(PEELS_ID, null, [x0, y0, x1, y1], W, H, 'flat', 1);
    if (!spec) return null;
    used.add(PEELS_ID);
    if (burn) {
      spec.rings = this.cardRings(input.project, W, H);
      spec.outlineKey += `|${hashSeed(burn.data)}`;
    }
    for (const q of this.holes) {
      const left = q.cut(spec.rings);
      if (left) (spec.rings = left), (spec.outlineKey += `|${q.key}`);
    }
    if (spill) spec.outlineKey += `|${hashSeed(spill.data)}`;
    if (this.crease) {
      // (coarser it would stand clear of the valleys, and over the pieces that lie in them)
      spec.spacing = Math.min(1, spec.spacing);
      spec.outlineKey += '|creased';
    }
    const paper = getPaperType(background.paper.type);
    const key = [spec.outlineKey, background.paper.thicknessMm ?? paper.thicknessMm, input.project.id, paper.stiffness, W, H, this.lies, ...(this.crease ? [this.crease.key] : []), ...(this.photo ? [this.photo.key] : [])].join('|');
    let hit = this.meshes.get(PEELS_ID);
    if (!hit || hit.key !== key) {
      // (it is the card's own face: on creased paper it goes down into every crease, under the pieces)
      const made = yield* this.layDown(spec, 0, land, worldBox(spec)!, !!this.crease);
      hit = { key, value: made ?? { mesh: EMPTY_MESH, top: null } };
      this.meshes.set(PEELS_ID, hit);
    }
    if (!hit.value.mesh.index.length) return null;
    const face: RGB3 = [0.9, 0.9, 0.88];
    return {
      id: PEELS_ID, layerId: null, kind: 'film', mesh: hit.value.mesh, meshVersion: String(hashSeed(key)), materialVersion: String(hashSeed(burn?.data ?? '', spill?.data ?? '', ...peels.flatMap((p) => [p.seed, p.strength, p.x, p.y]))),
      material: {
        paper: getPaperType('printer'), thicknessMm: FILM_MM, faceColor: face, coreColor: face, backColor: face, albedo: null, picture: null, fields: null, mmPerTexel: 1,
        decal: spec.decal, backUp: false, cut: 'clean', tornBandMm: 0, translucency: 0, gloss: 0.1, metallic: 0, seed: hashSeed(PEELS_ID), ...charredBy(input.project, W, H),
      },
      piece: null, castsShadow: false,
    };
  }

  /** finish.handling of the card being built. */
  private handling = 0;
  /** Project.rimmedAs of the card being built. */
  private rimmed: 0 | 1 | 2 = 0;
  /** Project.foiledAs of the card being built: the seed of its photo's fine patterns (RtScene.seed). */
  private foiled: number | null = null;
  /** ... and its 2: the creases go with the piece, and both views have the same at its edge. */
  private foilGoes = false;

  /** The sheets of a piece: itself, then its folded-over flaps. */
  private *specs(rl: RenderLayer, piece: BuiltPiece, F: Frame, W: number, H: number, over0 = false): Generator<void, SheetSpec[]> {
    const paper = piece.paper;
    const look = piece.look;
    const snow = rl.layer.kind === 'shape' && rl.layer.snow && look.paper.thicknessMm === undefined ? this.photo?.snow : undefined, full = look.paper.thicknessMm ?? paper.thicknessMm;
    const torn = look.cut.tool === 'torn';
    // (foil has no thickness one could see, and its creases run out over its edge: sheet/foilEdge.ts)
    const foil = this.foiled !== null && isCutFoil(look, rl.layer);
    const thick = thicknessFor(paper, handSkill(look, 'materials'), piece.seed, foil && look.paper.thicknessMm === undefined ? FOIL_MM : snow ? Math.min(snow.thicknessMm, full) : full);
    // a half fetched back from the desk is torn along one run only (its second line, G below 0, marks it): thinned there as a torn piece
    const ripped = !torn && rl.layer.kind !== 'craft' && !!rl.layer.fromDesk?.torn;
    const band = torn || ripped ? tornBand(paper) : 0;
    // torn paper thins out towards the edge: fibres pull out of the sheet instead of ending in a wall
    const tear = (torn || ripped) && this.photo ? this.photo.tear((ch, u, v) => fieldAt(piece, ch, u / F.sx, -v / F.sy), Math.sqrt(F.sx * F.sy), hashSeed(piece.seed, piece.key, 'tear')) : undefined;
    const thinned = (d: number) => thick * (0.22 + 0.78 * smooth(0, band, d));
    // (not a sticker's film, and not a tear: a blade's rim)
    const rims = !!this.photo && !!this.rimmed && !foil && !torn && !ripped && look.paper.vinyl === undefined && !look.paper.clearFilm, squeezed = hashSeed(piece.seed, piece.key, 'rim');
    const bladed = this.photo && !foil ? (d: number, u?: number, v?: number) => thick * this.photo!.rim(look.cut.skill, d, rims && u !== undefined ? [u, v!, squeezed] : undefined) : () => thick;
    // (a mat of fibres has no sharp rim: cut, it springs back round)
    const round = isFelt(paper.id) && !torn && !ripped;
    const thickness = round ? (d: number) => thick * feltRound(d) : ripped
      ? rippedThickness(bladed, tear ? (_, u, v) => thick * tear.share(u, v) : (d) => thinned(d), (u, v) => fieldAt(piece, 1, u / F.sx, -v / F.sy))
      : tear ? (_: number, u?: number, v?: number) => (u === undefined ? thick : thick * tear.share(u, v!)) : torn ? thinned : bladed;
    const mm = Math.sqrt(F.sx * F.sy);
    const toMm = (r: readonly (readonly number[])[], ox: number, oy: number): Ring => r.map(([x, y]) => [(x - ox) * F.sx, -(y - oy) * F.sy]);
    const id = `${rl.layer.id}/${piece.key}`;
    const size = Math.max(piece.width * F.sx, piece.height * F.sy);
    // (a vinyl sticker lies flat, stuck all over; with air under it its mesh must be fine enough for a bubble of 2 mm)
    const vinyl = look.paper.vinyl !== undefined;
    const spacing = vinyl && piece.worn ? (this.photo ? 0.4 : 0.6) : Math.min(1.6, Math.max(0.7, size / 45)) * (this.photo ? 0.6 : 1);
    // (the standard renderer's angle, in this y-up frame)
    const lid = rl.layer.id;
    const grain = -paperGrainAngle(piece, (hash01(lid, 'grain') < 0.5 ? 0 : Math.PI / 2) + (hash01(lid, piece.key, 'gw') - 0.5) * 0.07);
    const liftMm = LIFT_MM * (0.7 + 0.3 * (1 - paper.stiffness)) * (snow?.lift ?? 1);
    // (a piece that was set higher, in a style that lies flat: in a photo its loose edges stand clear by about that, in true mm)
    const stands = this.photo && rl.elevationMm < RAISED_MM ? 0.7 * Math.max(0, rl.layer.elevationMm - 0.4) : 0;
    const field = (ch: number, u: number, v: number) => fieldAt(piece, ch, u / F.sx, -v / F.sy);
    // how far it leaves the flat goes with its size: a letter hardly, a big tree a little
    const own = 0.4 + 0.9 * smooth(14, 40, Math.max(piece.width - 2 * piece.pad, piece.height - 2 * piece.pad) * mm);
    // (in a photo, a print on photo paper is one stiff sheet: it takes no dents from the hand and curls as a whole)
    const stiffPrint = !!this.photo && (paper.id === 'glossy-photo' || paper.id === 'matte-photo') && (look.paper.wrinkle ?? 0) < 0.15;
    const leaned = !torn && bladesLean(look.cut), wander = torn ? 0 : rimWander(look.cut), spot = paperSpot(rl.layer.id, piece.key);
    const bends = {
      // (a hand-glued piece is never flat: its tone drifts, ref 08 kids-cutout-collage-flowers)
      stiffness: snow ? Math.min(snow.stiffness, paper.stiffness) : paper.stiffness, wave: (0.1 + 0.16 * paper.cockle) * own * (stiffPrint ? 0.3 : 1), waveLength: (22 + 26 * paper.stiffness) * 0.7, waveSeed: hashSeed(piece.seed, piece.key, 'warp'), raster: true, decal: null,
      // a blade or a tear never leaves a square wall: scissors squeeze it, about a third of the thickness
      bevel: torn || foil ? 0 : Math.min(0.1, 0.45 * thick),
      // (and from drawV 7 that slant is wide here and gone there: model/rimWander.ts, on the same places as in Standard)
      // (and with coreV as broad as the blades leaned there, snip by snip, read from the piece's fields as Standard does: cut/lean.ts)
      rim: leaned ? (u: number, v: number) => leanOut(fieldAt(piece, 2, u / F.sx, -v / F.sy)) : wander ? (u: number, v: number) => rimShare(u + spot[0], spot[1] - v, wander) : undefined,
      ...(leaned ? { broad: true as const } : {}),
      // (grey board is cut upright: it was taken for pale paper, whose side leans, since it has the colour that was measured)
      ...(rims ? { rims: this.rimmed === 2 && look.paper.type === 'greyboard' ? 'stiff' as const : true as const } : {}),
      ...(round ? { round: FELT_RIM_MM } : {}),
    };
    const base = { ...bends, layerId: rl.layer.id, piece, frame: F, uvScale: [1 / (piece.width * F.sx), 1 / (piece.height * F.sy)] as [number, number], grain, thickness, tear, spacing, ripped, rippedAt: ripped ? (u: number, v: number) => fieldAt(piece, 1, u / F.sx, -v / F.sy) < -0.5 : undefined, ...(over0 ? { out: true } : {}) };
    // the card's edge trims what hangs over it
    let rings = piece.rings.filter((r) => r.length > 2).map((r) => toMm(r, piece.x, piece.y));
    // (handled: how the card was, and how this piece was wrinkled; scissors' and knife's pieces only, a tear has no such corners)
    const marked = !!rl.layer.handV && !torn && !ripped && !look.paper.clearFilm && !snow && !stiffPrint;
    const wear = marked ? Math.min(1.5, Math.sqrt(this.handling / 0.25)) + 2 * Math.min(1, Math.max(0, look.paper.wrinkle ?? 0)) : 0;
    // (from mark 2 on the worn corners are in the piece itself, build/cornerPiece.ts; mark 1 keeps these)
    // (from mark 4 on paper that a child held is kinked, not waved: raytrace/shape/grips.ts)
    const gripped = marked && rl.layer.handV === 4 && !vinyl;
    if (gripped) base.wave *= 1 - crispOf(look.cut.skill);
    const often = marked && rl.layer.handV === 1 ? cornerChance(look.cut.skill, wear) : 0;
    const wrinkles = sheetFolds(paper.id, look.paper, paperSpot(rl.layer.id, piece.key), piece.width * F.sx, piece.height * F.sy, [(piece.width * F.sx) / 2, -(piece.height * F.sy) / 2], grain, F);
    const hurt = often ? remembered(HURT, piece, `${F.sx}|${F.sy}|${often}`, () => knocked(rings, hashSeed(piece.seed, piece.key), often, (Math.min(piece.width, piece.height) - 2 * piece.pad) * Math.sqrt(F.sx * F.sy))) : null;
    if (hurt) rings = hurt.rings;
    // (where a fold meets its edge the outline has a small kink)
    const nick = gripped && look.glue.type !== 'foam-pads' ? nicked(rings, gripsOn(piece, mm, look.paper.thicknessMm ?? paper.thicknessMm, handOf(piece)), hashSeed(piece.seed, piece.key)) : null;
    if (nick) rings = nick.rings;
    // (and its edge goes in and out with its own folds)
    if (wrinkles && ragMm(wrinkles.slope)) rings = rings.map((r) => ragged(r, wrinkles));
    const relief = foil ? this.reliefOf(rl, piece, F, grain) : null;
    const crinkled = relief && remembered(CRINKLED, piece, `${F.sx}|${F.sy}|${look.cut.skill}|${relief.key}|${hurt?.key ?? ''}`, () => foilOutline(rings, relief, { skill: look.cut.skill, seed: hashSeed(piece.seed, piece.key, 'foil edge'), inside: (u, v) => fieldAt(piece, 0, u / F.sx, -v / F.sy) * mm }));
    if (crinkled) rings = crinkled.rings;
    const { clipped, key: clipKey } = yield* this.trim(rings, F, W, H, over0);
    rings = clipped;
    const shape = `${piece.version}|${F.sx}|${F.sy}|${clipKey}${hurt ? `|${hurt.key}` : ''}${wrinkles ? `|rag${wrinkles.slope.toFixed(4)} ${smoothedPicture()[0]}` : ''}${relief ? `|foil ${look.cut.skill} ${relief.key}` : ''}${gripped ? '|gripped' : ''}${nick ? `|${nick.key}` : ''}`;
    const out: SheetSpec[] = [];
    const uncut = (u: number, v: number) => fieldAt(piece, 0, u / F.sx, -v / F.sy) * mm;
    const cutLine = nick ? (u: number, v: number) => nick.edge(uncut(u, v), u, v) : hurt ? (u: number, v: number) => hurt.edge(uncut(u, v), u, v) : uncut;
    const { rim, area } = this;
    const edge = (u: number, v: number) => {
      const d = cutLine(u, v);
      if (!clipKey) return d;
      const X = F.a * u + F.c * v + F.e, Y = F.b * u + F.d * v + F.f;
      return rim ? Math.min(d, rim.inside(X, Y)) : Math.min(d, X - area[0], area[2] - X, area[3] - Y, Y - area[1]);
    };
    if (rim && clipKey) Object.assign(base, { own: cutLine });
    if (look.paper.clearFilm) {
      // see-through film, ink and air bubbles under it: a picture on a real sheet with the outline of the sticker
      const spec: SheetSpec = {
        ...base, id, kind: 'paper', rings, outlineKey: shape, edge, thickness: () => STICKER_MM, tear: undefined, stiffness: 0.12, wave: 0.02, bevel: 0,
        decal: { what: 'flat', rect: [0, 0, 1, 1], opacity: rl.layer.opacity ?? 1 },
      };
      const b = worldBox(spec);
      if (!b) return [];
      spec.decal!.rect = [b.x0 - 0.5, -b.y1 - 0.5, b.x1 + 0.5, -b.y0 + 0.5];
      return [spec];
    }
    const foam = look.glue.type === 'foam-pads' && !!piece.glue;
    const under = piece.glue && !foam && shows(piece, 1) ? yield* this.film(rl, piece, F, W, H, 'under') : null;
    if (under) out.push(under);
    // (a flap's own rise belongs to the flap, not to the paper it was folded from)
    const flaps = hasFlap(piece);
    // (stiff card on hot glue stays flat: within 8 mm of hot glue an edge is held, further out it stands up a third as much at most)
    let pressedOn: boolean | undefined;
    const onHot = (u: number, v: number): number => {
      if (!this.hotRest.length) return 1;
      pressedOn ??= out.some((s) => s.kind === 'paper' && !s.decal && this.liesOnHot(s));
      if (!pressedOn) return 1;
      const X = F.e + F.a * u + F.c * v, Y = F.f + F.b * u + F.d * v;
      return this.hotNear.some((n) => n(X, Y, 8)) ? 0 : this.hotNear.some((n) => n(X, Y, 40)) ? 1 / 3 : 1;
    };
    // (worn corners go to the mesh as they are, with what was handled: the soft lift smoothed a bend of some mm away in a photo)
    const corner = piece.worn && !this.crease && rl.elevationMm < RAISED_MM ? { ...piece, fields: piece.worn } : null;
    const loosely = (u: number, v: number) => (corner ? fieldAt(corner, 0, u / F.sx, -v / F.sy) : field(3, u, v));
    const lift = (u: number, v: number) => (liftMm + stands) * Math.max(0, loosely(u, v)) * (flaps ? 1 - smooth(0.05, 0.6, field(1, u, v)) : 1) * onHot(u, v);
    const { photo } = this, later = vinyl || !photo ? undefined : function* (): Generator<void, Lies> {
      const loose = yield* photo.pieceSteps(piece, { mm, skill: look.cut.skill, grain, spacing, gripped });
      // (paper lace has no broad parts that could swell)
      return snow ? Object.assign((u: number, v: number, e: number) => snow.lift * loose(u, v, e), { held: loose.held }) : loose;
    };
    if (photo) yield* this.pause();
    // (3D paper: the bends a photo gives, for pieces made from now on)
    const own3d = marked && !this.photo && !vinyl ? remembered(BEND, piece, `${mm}|${look.cut.skill}|${grain}${gripped ? '|gripped' : ''}`, () => { const { bend, grips } = LIFE.piece(piece, { mm, skill: look.cut.skill, grain, spacing, gripped }); return { bend, grips }; }) : undefined, bend = own3d?.bend;
    const handled = hurt || bend || corner ? (u: number, v: number, keeps: number) => (hurt?.up(u, v) ?? 0) + (bend && keeps ? keeps * bend(u, v) : 0) + (corner ? fieldAt(corner, 1, u / F.sx, -v / F.sy) : 0) : undefined;
    let pads: Ring[] | undefined;
    if (foam) {
      // the glue map has each pad: the part under the paper in R, what sticks out in G
      pads = (yield* this.trim(remembered(PADS, piece, '', () => traced(piece, (i) => Math.max(piece.glue![4 * i], piece.glue![4 * i + 1]) / 255)).map((r) => toMm(r, 0, 0)), F, W, H)).clipped;
    }
    out.push({ ...base, id, kind: 'paper', rings, outlineKey: shape, edge, lift, later, ...(vinyl ? { wave: 0.015, stiffness: 0.1 } : {}),...(handled && !foam ? { handled } : {}), ...(own3d?.grips && !foam ? { grips: own3d.grips } : {}), ...(this.hotRest.length ? { free: onHot } : {}), pads, thicker: Math.min(4, Math.max(0.25, (full / paper.thicknessMm) ** 2)) });
    if (relief && crinkled) {
      const { z, rim } = foilLift(relief, edge, look.cut.skill);
      // (tape over an edge holds it down)
      const sheet = out[out.length - 1], tape = this.strips, held = tape.length ? (u: number, v: number) => z(u, v) * looseUnder(tape, F.a * u + F.c * v + F.e, F.b * u + F.d * v + F.f) : z;
      sheet.foil = { z: held, near: (u, v) => edge(u, v) < FOIL_LIFT_MM, lean: rim, bare: false };
      for (const [i, bit] of crinkled.folded.entries()) {
        const inside = (yield* this.trim([bit.ring], F, W, H, over0)).clipped;
        if (inside.length) out.push({ ...base, id: `${id}#folded${i}`, kind: 'flap', rings: inside, outlineKey: `${shape}|folded${i}`, edge: foldedEdge(bit), wave: 0, thickness: () => thick, foil: { z: foldedLift(bit), near: () => true, lean: foldedLift(bit), bare: true } });
      }
    }
    if (flaps) {
      const fr = (yield* this.trim(remembered(FLAPS, piece, '', () => traced(piece, (i) => piece.fields[4 * i + 1])).map((r) => toMm(r, 0, 0)), F, W, H, over0)).clipped;
      const flapEdge = (u: number, v: number) => (fieldAt(piece, 1, u / F.sx, -v / F.sy) - 0.5) * 2 * spacing;
      if (fr.length) out.push({ ...base, id: `${id}#flap`, kind: 'flap', rings: fr, outlineKey: `${shape}|flap`, edge: flapEdge, thickness: () => thick, lift: (u, v) => liftMm * Math.max(0, field(3, u, v)) });
    }
    const type = look.glue.type;
    const over = type === 'tape-corners' || type === 'glitter-glue' || type === 'hot-glue' ? yield* this.film(rl, piece, F, W, H, 'over', over0 && type === 'tape-corners') : null;
    if (over) out.push(over);
    return out;
  }

  /** The creases of a piece of foil as this view draws them, at sheet mm. */
  private reliefOf(rl: RenderLayer, piece: BuiltPiece, F: Frame, grain: number): FoilRelief {
    const seed = hashSeed(rl.layer.id, piece.key), { look, paper } = piece, p = paperPbr(paper, 'front', { wrinkle: this.photo || this.foilGoes ? undefined : look.paper.wrinkle });
    if (!this.photo && !this.foilGoes) {
      const c = Math.cos(grain), s = Math.sin(grain), h = facetFoil(seed, FACET_CELLS * p.crumpleMm, p.crumpleSlope);
      return { key: `facets ${seed} ${grain} ${p.crumpleSlope}`, height: (u, v) => FACET_SHARE * h(u * c + v * s, -u * s + v * c), slow: () => 0.25 };
    }
    const scene = this.foilGoes ? 0 : this.foiled!, made = photoFoil(scene, fleckOf(seed), p.crumpleSlope * FOIL_CRUMPLE);
    // (the same creases in both views, where they are on the piece, y down: SheetMaterial.lain takes those of a photo's face there too)
    if (this.foilGoes) return { key: `own creases ${seed} ${p.crumpleSlope}`, height: (u, v) => made.height(u, -v), slow: (u, v) => made.slow(u, -v) };
    // (on a card of before, a photo's creases lie on the card, not on the piece: they are asked for where it lies, y down)
    const at = <T,>(f: (x: number, y: number) => T) => (u: number, v: number): T => f(F.a * u + F.c * v + F.e, -(F.b * u + F.d * v + F.f));
    return { key: `creases ${scene} ${seed} ${p.crumpleSlope} ${[F.a, F.b, F.c, F.d, F.e, F.f]}`, height: at(made.height), slow: at(made.slow) };
  }

  /** A film over a box of the card (canvas mm), painted by the app's glue passes. */
  private *box(id: string, layerId: string | null, r: [number, number, number, number], W: number, H: number, what: Decal['what'], opacity: number, out = false): Generator<void, SheetSpec | null> {
    const [x0, y0, x1, y1] = out ? r : [Math.max(0, r[0]), Math.max(0, r[1]), Math.min(W, r[2]), Math.min(H, r[3])];
    if (!(x1 - x0 > 0.5) || !(y1 - y0 > 0.5)) return null;
    const rect: Decal['rect'] = [x0, y0, x1, y1];
    const spec: SheetSpec = {
      id, layerId, kind: 'film', piece: null,
      frame: { sx: 1, sy: 1, a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, mirrored: false },
      rings: [[[x0, -y0], [x1, -y0], [x1, -y1], [x0, -y1]]],
      outlineKey: `film|${rect.join()}`,
      spacing: Math.min(3, Math.max(0.9, Math.max(x1 - x0, y1 - y0) / 60)),
      edge: (u, v) => Math.min(u - x0, x1 - u, -y0 - v, v + y1),
      uvScale: [1, 1], grain: 0, thickness: () => FILM_MM,
      stiffness: 0, wave: 0, waveLength: 40, waveSeed: 0, raster: false, bevel: 0,
      decal: { what, rect, opacity }, ...(out ? { out: true } : {}),
    };
    // (where the card burnt away, glue would hang in the air, over a table too. A whole layer of it stays where a piece lies: openOf)
    const { rim, air } = this;
    if (air && what === 'under') {
      const rings = FILMS.get(air.rings, spec.outlineKey, () => keptInside(air.rings, spec.rings));
      return rings.length ? { ...spec, rings, outlineKey: `${spec.outlineKey}|${air.key}` } : null;
    }
    if (air && what === 'layer') {
      const open = this.openOf(spec.rings);
      if (open.length) {
        const rings = cutAway(open, spec.rings);
        return rings.length ? { ...spec, rings, outlineKey: `${spec.outlineKey}|${air.key}|${hashSeed(open.map((r) => r.join()).join(';'))}` } : null;
      }
    }
    const left = rim && !out ? yield* this.inParts(rim.cut(spec.rings)) : null, own = spec.edge;
    if (!left) return spec;
    return left.length ? { ...spec, rings: left, outlineKey: `${spec.outlineKey}|${rim!.key}`, edge: (u, v) => Math.min(own(u, v), rim!.inside(u, v)) } : null;
  }

  /** The flat picture of a layer without a shape of its own: a craft thing's sprite and the shadow it throws, else the whole card. */
  private *flatSpec(rl: RenderLayer, F: Frame, W: number, H: number): Generator<void, SheetSpec[]> {
    if (!rl.built) return [];
    const c = rl.built.craft;
    let r: [number, number, number, number] = [0, 0, W, H];
    if (c) {
      const q = [[c.x0, c.y0], [c.x0 + c.w, c.y0], [c.x0, c.y0 + c.h], [c.x0 + c.w, c.y0 + c.h]].map(([x, y]) => [F.a * x * F.sx - F.c * y * F.sy + F.e, -(F.b * x * F.sx - F.d * y * F.sy + F.f)]);
      const l = rl.layer;
      const m = l.kind === 'craft' ? 2.5 * craftTopMm(l.craft, l.sizeMm, l.handle) * Math.abs(l.transform.scale) : 10;
      const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
      r = [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m];
    }
    const s = yield* this.box(rl.layer.id, rl.layer.id, r, W, H, 'flat', rl.layer.opacity ?? 1);
    return s ? [s] : [];
  }

  private papers = false;
  private *film(rl: RenderLayer, piece: BuiltPiece, F: Frame, W: number, H: number, what: 'under' | 'over', out = false): Generator<void, SheetSpec | null> {
    // (a worker is asked for papers alone)
    if (this.papers) return null;
    const q = [[0, 0], [piece.width, 0], [0, piece.height], [piece.width, piece.height]].map(([x, y]) => [F.a * x * F.sx - F.c * y * F.sy + F.e, -(F.b * x * F.sx - F.d * y * F.sy + F.f)]);
    // (corner tape reaches past the piece's rect)
    const m = what === 'over' ? 14 : 0;
    const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
    return yield* this.box(`${rl.layer.id}/${piece.key}#${what}`, rl.layer.id, [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m], W, H, what, rl.layer.opacity ?? 1, out);
  }

  /** Tape (a strip of its own), glue strokes and glitter (films). */
  private *filmSpecs(rl: RenderLayer, F: Frame, W: number, H: number, ppm: number, out = false): Generator<void, SheetSpec[]> {
    const l = rl.layer;
    if (l.kind === 'glitter') {
      const s = l.depositId ? yield* this.box(l.id, l.id, [0, 0, W, H], W, H, 'layer', l.opacity ?? 1) : null;
      return s ? [s] : [];
    }
    if (l.kind === 'glue') {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const st of l.strokes) {
        const r = 0.75 * st.widthMm + 5;
        for (const [x, y] of st.points) {
          const X = F.a * x * F.sx - F.c * y * F.sy + F.e, Y = -(F.b * x * F.sx - F.d * y * F.sy + F.f);
          x0 = Math.min(x0, X - r); y0 = Math.min(y0, Y - r); x1 = Math.max(x1, X + r); y1 = Math.max(y1, Y + r);
        }
      }
      const s = x1 > x0 ? yield* this.box(l.id, l.id, [x0, y0, x1, y1], W, H, 'layer', l.opacity ?? 1) : null;
      return s ? [s] : [];
    }
    if (l.kind !== 'tape') return [];
    const hu = 0.5 * Math.max(1, l.lengthMm) * ppm * F.sx, hv = 0.5 * Math.max(1, l.widthMm) * ppm * F.sy;
    // (torn ends and frayed sides reach past the nominal strip: room for them, the film says where the tape ends)
    const mu = hu + 3, mv = hv + 1;
    const strip: Ring[] = [[[-mu, -mv], [mu, -mv], [mu, mv], [-mu, mv]]], own = rl.ownEdge;
    // (across a torn edge it tore on a line of its own, build/ownTear.ts tapeTear; canvas px there)
    const { clipped, key } = own
      ? { clipped: keptInside(own.keep.map((r) => r.map(([x, y]) => [x / ppm, -y / ppm]) as Ring), strip.map((r) => r.map(([u, v]) => toWorld(F, u, v)))).map((r) => r.map(([X, Y]) => toSheet(F, X, Y))), key: `own|${own.key}` }
      : yield* this.trim(strip, F, W, H, out);
    const { rim, area } = this;
    if (!clipped.length) return [];
    const thick = TAPE_MM[l.tape] ?? 0.1;
    const edge = (u: number, v: number) => {
      const d = Math.min(hu - Math.abs(u), hv - Math.abs(v));
      if (!key) return d;
      const X = F.a * u + F.c * v + F.e, Y = F.b * u + F.d * v + F.f;
      if (own) return Math.min(d, ownEdgeAt(own, X * ppm, -Y * ppm));
      return rim ? Math.min(d, rim.inside(X, Y)) : Math.min(d, X - area[0], area[2] - X, area[3] - Y, Y - area[1]);
    };
    const spec: SheetSpec = {
      ...(out ? { out: true } : {}),
      id: l.id, layerId: l.id, kind: 'tape', piece: null, frame: F, rings: clipped, outlineKey: `tape|${hu}|${hv}|${key}`,
      spacing: this.photo ? 0.3 : 0.8, edge, uvScale: [1, 1], grain: 0, thickness: () => thick,
      // (creped paper gives along the strip: it bridges a notch in what lies under it and goes down a step in a slope)
        stiffness: this.photo ? 0.35 : 0.12, wave: 0.02, life: this.photo?.tape(l), over: this.photo ? 3 : 0, waveLength: 14, waveSeed: hashSeed(l.seed, 'warp'), raster: false, bevel: 0,
      decal: { what: 'layer', rect: [0, 0, 1, 1], opacity: l.opacity ?? 1 },
    };
    const b = worldBox(spec);
    if (!b) return [];
    spec.decal!.rect = [b.x0 - 1, -b.y1 - 1, b.x1 + 1, -b.y0 + 1];
    return [spec];
  }
}

/** A strip of tape: its frame, half its length and width, mm. */
interface Strip { id: string; key: string; F: Frame; hu: number; hv: number }
function stripsOf(input: RenderInput, ppm: number): Strip[] {
  return input.layers.flatMap((rl) => {
    const l = rl.layer;
    if (l.kind !== 'tape' || (l.opacity ?? 1) <= 0.001) return [];
    const F = frameOf(rl.layerMatrix, ppm);
    if (!(F.sx > 0) || !(F.sy > 0)) return [];
    const hu = 0.5 * Math.max(1, l.lengthMm) * ppm * F.sx, hv = 0.5 * Math.max(1, l.widthMm) * ppm * F.sy;
    return [{ id: l.id, key: [F.a, F.b, F.c, F.d, F.e, F.f, hu, hv].map((x) => x.toFixed(3)).join(), F, hu, hv }];
  });
}
/** How free paper is to rise here: under a strip hardly, some millimetres beside it again as before. */
function looseUnder(strips: readonly Strip[], X: number, Y: number): number {
  let k = 1;
  for (const s of strips) {
    const [u, v] = toSheet(s.F, X, Y);
    k = Math.min(k, 0.1 + 0.9 * smooth(-0.5, 7, Math.hypot(Math.max(0, Math.abs(u) - s.hu), Math.max(0, Math.abs(v) - s.hv))));
  }
  return k;
}

/** Those strips that reach into this box: of the others looseUnder() says 1 all over it. */
function stripsNear(strips: readonly Strip[], b: { x0: number; y0: number; x1: number; y1: number }): Strip[] {
  // (a cell or two of the lattice beyond the box are asked about as well)
  const far = 0.5 * Math.hypot(b.x1 - b.x0, b.y1 - b.y0) + 8.5;
  return strips.filter((s) => { const [u, v] = toSheet(s.F, 0.5 * (b.x0 + b.x1), 0.5 * (b.y0 + b.y1)); return Math.hypot(Math.max(0, Math.abs(u) - s.hu), Math.max(0, Math.abs(v) - s.hv)) < far; });
}

/** An ink piece on each of `sheets` it reaches. `m`: its texels -> canvas px. */
function inkOn(rl: RenderLayer, piece: BuiltPiece, m: Mat3, pxPerMm: number, sheets: readonly Sheet3D[], above: number): Ink3D[] {
  const t = mat3Invert(m);
  if (!t.every(Number.isFinite) || !(piece.width > 0) || !(piece.height > 0)) return [];
  const u = pxPerMm / piece.width, v = pxPerMm / piece.height;
  const toUv: Ink3D['toUv'] = [t[0] * u, t[1] * v, -t[3] * u, -t[4] * v, t[6] / piece.width, t[7] / piece.height];
  const id = `${rl.layer.id}/${piece.key}`;
  return sheets
    .filter((s) => !s.material.decal && s.kind !== 'tape' && reaches(s.mesh, toUv))
    .map((s) => ({ id: `${id}@${s.id}`, layerId: rl.layer.id, sheet: s.id, above, piece, toUv, opacity: rl.layer.opacity ?? 1, under: s.piece ? meanColor(s.piece) : s.material.picture ? [0.2, 0.2, 0.2] : s.material.faceColor }));
}

/** Does any of the sheet lie under the picture (by boxes in the picture's own frame)? */
function reaches(m: Mesh3D, [a, b, c, d, e, f]: Ink3D['toUv']): boolean {
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  const p = m.position;
  for (let k = 0; k < p.length; k += 3) {
    const u = a * p[k] + c * p[k + 1] + e, v = b * p[k] + d * p[k + 1] + f;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  return u1 > 0 && u0 < 1 && v1 > 0 && v0 < 1;
}

/** A piece whose picture is on average this close to its core (linear colour) is pale all over (SheetMaterial.rims). */
const PALE_ALL_OVER = 0.09;

const EMPTY_MESH: Mesh3D = {
  position: new Float32Array(0), normal: new Float32Array(0), uv: new Float32Array(0), paperMm: new Float32Array(0), edgeMm: new Float32Array(0), index: new Uint32Array(0),
  groups: [{ part: 'front', start: 0, count: 0 }, { part: 'back', start: 0, count: 0 }, { part: 'wall', start: 0, count: 0 }],
};

function tornBand(paper: { tearCoreMm: number }): number {
  return Math.max(0.3, paper.tearCoreMm);
}

/** Anything in this channel of the piece's glue map? */
const glueCache = new WeakMap<BuiltPiece, boolean>();
function shows(p: BuiltPiece, ch: number): boolean {
  let v = glueCache.get(p);
  if (v === undefined) {
    v = false;
    const g = p.glue!;
    for (let i = ch; i < g.length && !v; i += 4) v = g[i] > 10;
    glueCache.set(p, v);
  }
  return v;
}

const flapCache = new WeakMap<BuiltPiece, boolean>();
function hasFlap(p: BuiltPiece): boolean {
  let v = flapCache.get(p);
  if (v === undefined) {
    let n = 0;
    for (let i = 1; i < p.fields.length; i += 4) if (p.fields[i] > 0.5) n++;
    flapCache.set(p, (v = n > 30));
  }
  return v;
}

/** Trims rings (sheet mm) at the card rectangle. `key` is empty when nothing hangs over. */
const areaOf = (leaf: Project['background']['past'], W: number, H: number): readonly [number, number, number, number] => {
  const side = leaf && foldSide(leaf);
  return [side === 0 ? -W : 0, side === 3 ? -2 * H : -H, side === 2 ? 2 * W : W, side === 1 ? H : 0];
};
const within = ([x0, y0, x1, y1]: readonly [number, number, number, number], x: number, y: number): boolean => x >= x0 && x <= x1 && y >= y0 && y <= y1;

function trimBox(rings: Ring[], F: Frame, W: number, H: number, [x0, y0, x1, y1]: readonly [number, number, number, number]): { clipped: Ring[]; key: string } {
  let over = false;
  const world = rings.map((r) =>
    r.map(([u, v]) => {
      const X = F.a * u + F.c * v + F.e, Y = F.b * u + F.d * v + F.f;
      if (X < x0 || X > x1 || Y > y1 || Y < y0) over = true;
      return [X, Y] as [number, number];
    }),
  );
  if (!over) return { clipped: rings, key: '' };
  const clipped = world
    .map((r) => clipRing(r, x0, y0, x1, y1))
    .filter((r) => r.length > 2)
    .map((r) => r.map(([X, Y]) => toSheet(F, X, Y)) as Ring);
  return { clipped, key: [F.a, F.b, F.c, F.d, F.e, F.f, W, H, ...(x0 < 0 || y0 < -H || x1 > W || y1 > 0 ? [x0, y0, x1, y1] : [])].join(',') };
}

const toWorld = (F: Frame, u: number, v: number): [number, number] => [F.a * u + F.c * v + F.e, F.b * u + F.d * v + F.f];

/** A snippet that is left out is left out so far round its outline too, mm. */
const GONE_BY = [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [0.35, 0.35], [-0.35, 0.35], [0.35, -0.35], [-0.35, -0.35]] as const;
/** Presses a sheet down where something was glued over it, and the crinkled edge of foil with it. */
function pressSheet(s: SheetSpec, pressed: Pressed | null): void {
  s.pressed = pressed;
  const { foil, frame } = s;
  if (pressed && foil && !foil.bare) s.foil = { ...foil, z: (u, v) => heldUnder(pressed, ...toWorld(frame, u, v), foil.z(u, v)) };
}

function toSheet(F: Frame, X: number, Y: number): [number, number] {
  const x = X - F.e, y = Y - F.f;
  const det = cross2(F.a, F.b, F.c, F.d);
  return [(F.d * x - F.c * y) / det, (F.a * y - F.b * x) / det];
}

/** Points of a flat sheet, where they lie on the card. */
function onCard(xy: ArrayLike<number>, F: Frame): Float32Array {
  const out = new Float32Array(xy.length);
  for (let i = 0; i < xy.length; i += 2) (out[i] = F.a * xy[i] + F.c * xy[i + 1] + F.e), (out[i + 1] = F.b * xy[i] + F.d * xy[i + 1] + F.f);
  return out;
}

/** How hot glue near a sheet holds it (SheetSpec.free), for its name: that is one answer for each cell of hotGlueNear(). Empty: it lies free. */
function heldBy(s: SheetSpec, b: Box): string {
  if (!s.free) return '';
  const C = NEAR_CELL_MM, all: number[] = [];
  for (let j = Math.floor(b.y0 / C) - 1; j <= Math.floor(b.y1 / C) + 1; j++) for (let i = Math.floor(b.x0 / C) - 1; i <= Math.floor(b.x1 / C) + 1; i++) all.push(s.free(...toSheet(s.frame, (i + 0.5) * C, (j + 0.5) * C)));
  return all.some((k) => k < 1) ? `held ${hashSeed(all.join())}` : '';
}

/** No fibre that stands out of a tear reaches further (fringe.ts), mm. */
const FRINGE_MM = 6;
/** Told of a sheet as it is laid, for the next time: the cells it covers, and what was under them (groundName). */
interface Laid { cover?: Uint8Array; on?: string }
/** Large lists that one sheet after the other is worked out in: made anew for each, they were most of the memory a worker held. */
const spare: Float64Array[] = [];
function lent(n: number): Float64Array {
  const i = spare.findIndex((a) => a.length >= n);
  return i < 0 ? new Float64Array(n) : spare.splice(i, 1)[0];
}
function back(a: Float64Array): void {
  // (the largest two are enough: a sheet or two are on their way at a time)
  spare.push(a);
  spare.sort((x, y) => x.length - y.length);
  if (spare.length > 2) spare.shift();
}
/** Where the points of a row of a lattice lie on a sheet (toSheet). */
function placeRow(F: Frame, g: Omit<Grid, 'z'>, j: number, U: Float64Array, V: Float64Array): void {
  const det = cross2(F.a, F.b, F.c, F.d), y = g.y0 + j * g.cell - F.f;
  for (let i = 0, k = j * g.w; i < g.w; i++, k++) {
    const x = g.x0 + i * g.cell - F.e;
    U[k] = (F.d * x - F.c * y) / det;
    V[k] = (F.a * y - F.b * x) / det;
  }
}
/** (the rasters end at the piece's rect: outside it there is no paper) */
function inRaster(s: SheetSpec, u: number, v: number): boolean {
  if (!s.raster) return true;
  const tx = u * s.uvScale[0], ty = -v * s.uvScale[1];
  return tx > -0.01 && ty > -0.01 && tx < 1.01 && ty < 1.01;
}
function coverOf(s: SheetSpec, grow: number): (X: number, Y: number) => boolean {
  return (X, Y) => {
    const [u, v] = toSheet(s.frame, X, Y);
    // (the rasters end at the piece's rect: outside it there is no paper)
    if (!s.raster) return s.edge(u, v) > -grow;
    const tx = u * s.uvScale[0], ty = -v * s.uvScale[1];
    return tx > -0.01 && ty > -0.01 && tx < 1.01 && ty < 1.01 && s.edge(u, v) > -grow;
  };
}

function worldBox(s: SheetSpec): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const F = s.frame;
  for (const r of s.rings)
    for (const [u, v] of r) {
      const X = F.a * u + F.c * v + F.e, Y = F.b * u + F.d * v + F.f;
      x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y);
    }
  return x1 > x0 ? { x0, y0, x1, y1 } : null;
}

/** The lip a dull blade left, as Renderer.ts has it: punched dots come out of a punch, whatever tool is chosen. */
function bladeLipOf(piece: BuiltPiece): number {
  const { cut, paper } = piece.look;
  if (paper.clearFilm) return 0;
  if (cut.punched) return bladeLip('punch', cut.skill);
  return cut.tool === 'knife' ? bladeLip('knife', cut.skill) : 0;
}

/** The drawn line round the template, where the standard renderer has one (Renderer.ts pieceImperf: same seeds, same odds). */
function traceOf(rl: RenderLayer, piece: BuiltPiece, print: ReturnType<typeof resolvePrintMode>, handling: number, mm: number): SheetMaterial['trace'] {
  const { look } = piece;
  if (!(handling > 0) || (rl.layer.kind !== 'shape' && rl.layer.kind !== 'text')) return null;
  const { imp2, imp3 } = imperfections({
    handling, paper: piece.paper, paperParams: look.paper, skill: look.cut.skill, glueAmount: 0, print, kind: rl.layer.kind, sheetKey: rl.layer.id, pieceKey: `${piece.seed}:${piece.key}`,
    sizeMm: [(piece.width - 2 * piece.pad) * mm, (piece.height - 2 * piece.pad) * mm], scan: false,
  });
  return imp2[3] > 0 ? { widthMm: imp3[0], wanderMm: imp3[1], bias: imp3[2], marker: imp3[3] > 0.5 } : null;
}

/** SheetMaterial.clouds. x, y: where the flat renderer starts on its papers (Renderer.ts u_seedOff); angle: of the grain there (y down); grain: here (y up). */
function cloudsAt(x: number, y: number, angle: number, grain: number): [number, number, number] {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [Math.cos(angle + grain) < 0 ? -1 : 1, x * c + y * s, y * c - x * s];
}

type Picture = NonNullable<SheetMaterial['albedo']>;
/** A picture's pixels, as both 3D renderers take them. */
function pixelsOf(image: ImageBitmap): ImageData {
  const g = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(image, 0, 0);
  return g.getImageData(0, 0, image.width, image.height);
}
/** A piece cut out with the Burned edge, its picture browned along the edge. Kept by the picture it was made from. */
const singedPieces = new WeakMap<object, Picture>();
/** The same by what it is and where it lies, as long as somebody has it: the page strip's small pictures are made from copies of the pieces on screen. */
const singedAlike = new Map<string, WeakRef<Picture>>();
/** Made beside the page for a piece that is not in a scene yet (singeAsk), by the same name; each is taken once. */
const singedAhead = new Map<string, Picture>();
const SINGED_AHEAD = 48;
const singeName = (piece: BuiltPiece, F: Frame): string => [piece.version, piece.width, piece.height, F.a, F.b, F.c, F.d, F.e, F.f, F.sx, F.sy].join('|');
/** The outline of a piece on the sheet, mm, y up. */
const ringsOn = (piece: BuiltPiece, F: Frame): Ring[] => piece.rings.filter((r) => r.length > 2).map((r) => r.map(([x, y]) => {
  const u = (x - piece.x) * F.sx, v = -(y - piece.y) * F.sy;
  return [F.a * u + F.c * v + F.e, F.b * u + F.d * v + F.f] as [number, number];
}));
const toSinge = (piece: BuiltPiece, F: Frame): ToSinge => ({
  data: piece.albedo.data, w: piece.width, h: piece.height, inside: Uint8Array.from({ length: piece.width * piece.height }, (_, k) => (piece.fields[4 * k] <= 0 ? 0 : 1)),
  rings: ringsOn(piece, F), on: [F.a, F.b, F.c, F.d, F.e, F.f, F.sx, F.sy],
});
/** What 3D paper will have to paint for a piece that was just built, for a worker to do meanwhile; `came` takes it. Null: nothing. */
export function singeAsk(piece: BuiltPiece, matrix: Mat3, pxPerMm: number): { ask: ToSinge; came(data: Uint8ClampedArray): void } | null {
  if (piece.look.cut.tool !== 'burned' || !piece.look.cut.eaten) return null;
  const F = frameOf(matrix, pxPerMm), name = singeName(piece, F), { albedo } = piece;
  if (singedPieces.has(albedo) || singedAhead.has(name) || singedAlike.get(name)?.deref()) return null;
  return {
    ask: toSinge(piece, F),
    came(data) {
      singedAhead.set(name, { ...albedo, data } as Picture);
      if (singedAhead.size > SINGED_AHEAD) singedAhead.delete(singedAhead.keys().next().value!);
    },
  };
}
function* singedAlbedo(piece: BuiltPiece, F: Frame): Generator<void, Picture> {
  let made = singedPieces.get(piece.albedo);
  if (!made) {
    const name = singeName(piece, F);
    made = singedAlike.get(name)?.deref() ?? singedAhead.get(name);
    singedAhead.delete(name);
    if (!made) {
      const ask = toSinge(piece, F);
      made = { ...piece.albedo, data: yield* singePieceSteps({ ...ask, data: new Uint8ClampedArray(ask.data) }) } as Picture;
    }
    for (const [k, ref] of singedAlike) if (!ref.deref()) singedAlike.delete(k);
    singedAlike.set(name, new WeakRef(made));
    singedPieces.set(piece.albedo, made);
  }
  return made;
}

/** What is printed on a card whose own edge was burnt: nothing (white), but the brown along the edge. Row 0 at the top, as a piece's picture. */
function* singedCard(W: number, H: number, edge: (x: number, y: number) => number, shaped: boolean, colour: string): Generator<void, Picture> {
  const paper = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) || 0) as [number, number, number];
  const k = Math.min(5, Math.sqrt(1.6e6 / (W * H))), w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k));
  const data = new Uint8ClampedArray(w * h * 4);
  data.fill(255);
  const at = (i: number, j: number): [number, number] => [((i + 0.5) * W) / w, ((j + 0.5) * H) / h];
  // (a rectangle's edge is never far from the card's sides: its middle is not asked)
  yield* singeSteps(data, w, h, (i, j) => { const [x, y] = at(i, j); return !shaped && Math.min(x, W - x, y, H - y) > 25 ? 99 : edge(x, -y); }, at, paper);
  return { width: w, height: h, data } as Picture;
}

/** How a piece lies, as a photo's shader takes it (matter/body.ts foilOwn): its turn and 10, or 20 where it is mirrored, and where its own corner is, mm, y down. */
export const lainAs = (F: Pick<Frame, 'a' | 'b' | 'c' | 'd' | 'e' | 'f'>): [number, number, number] => {
  const turn = Math.atan2(-F.b, F.a);
  return [(F.a * F.d - F.b * F.c < 0 ? 20 : 10) + (turn < 0 ? turn + 2 * Math.PI : turn), F.e, -F.f];
};
function* pieceMaterial(rl: RenderLayer, piece: BuiltPiece, spec: SheetSpec, F: Frame, handling: number, paint = false, goes = false): Generator<void, SheetMaterial> {
  const { look, paper } = piece;
  const lay = rl.layer;
  const print = resolvePrintMode(look.paper, paper);
  const { core, back, own } = pieceSides(lay, piece, print);
  // (3D paper colours the light that comes through a see-through sheet by the sheet's colour: cut from paper of one colour, that is the
  // colour chosen, not the paper's usual one, pink for tissue, which turned blue pieces purple)
  const face = paint && own && getPaperSurface(paper.id).sss.T >= 0.3 ? meanColor(piece) : hexLinear(sheetHex(lay, piece, print));
  const thick = spec.thickness(100);
  // (cut foil: metal right through, and a bit folded over is bare metal. The back of the whole piece keeps to model/paperSides.ts, as on doors)
  const foil = spec.foil && { foil: spec.foil.bare ? 'back' as const : 'cut' as const, coreColor: spec.foil.bare ? BARE_FOIL : own || print === 'none' ? meanColor(piece) : face, ...(spec.foil.bare ? { faceColor: BARE_FOIL, backColor: BARE_FOIL, albedo: null, backUp: false } : {}) };
  // (cut out with a flame: its whole outline is the rim of a burn)
  const burnt = look.cut.tool === 'burned' && spec.kind === 'paper' ? byEdge(edgeFire(ringsOn(piece, F))) : null;
  const T = getPaperSurface(paper.id).sss.T;
  const made: SheetMaterial = {
    paper, thicknessMm: thick, faceColor: face,
    coreColor: core,
    backColor: back,
    ownColour: own,
    // (with a crease: the picture without its painted light, the mesh bends)
    albedo: (paint && piece.soft) || piece.plain || piece.albedo,
    picture: null,
    fields: { width: piece.width, height: piece.height, data: piece.fields },
    mmPerTexel: Math.sqrt(F.sx * F.sy),
    decal: null,
    backUp: spec.kind === 'flap',
    cut: look.cut.tool,

    ...(spec.rims ? { rims: spec.rims === 'stiff' ? spec.rims : Math.hypot(...meanColor(piece).map((c, i) => c - core[i])) < PALE_ALL_OVER ? 'pale' as const : 'printed' as const } : {}),
    // (a half fetched from the desk was torn whatever cut it: the band shows only where its second line is, G below 0)
    tornBandMm: look.cut.tool === 'torn' || (lay.kind !== 'craft' && lay.fromDesk?.torn) ? tornBand(paper) : 0,
    lip: bladeLipOf(piece),
    trace: traceOf(rl, piece, print, handling, Math.sqrt(F.sx * F.sy)),
    ...(rl.layer.burn?.met ? { burned: true } : {}),
    translucency: T > 0 ? 1 / (1 + (1 / T - 1) * (thick / paper.thicknessMm)) : 0,
    gloss: look.paper.gloss ?? paper.gloss,
    metallic: paper.metallic ?? 0,
    seed: hashSeed(lay.id, piece.key),
    clouds: cloudsAt(...paperSpot(lay.id, piece.key), -spec.grain, spec.grain),
    folds: sheetFolds(paper.id, look.paper, paperSpot(lay.id, piece.key), piece.width * F.sx, piece.height * F.sy, [(piece.width * F.sx) / 2, -(piece.height * F.sy) / 2], spec.grain, F),
    ...burnt,
    ...foil,
    ...(goes && !paint && paper.id === 'foil' ? { lain: lainAs(F) } : {}),
    ...(burnt && look.cut.eaten ? { freshEdge: true } : {}),
  };
  if (piece.byFire && spec.kind === 'paper') {
    const hole = byHole(piece, F), edge = made.charred;
    made.charred = edge ? (x, y) => Math.min(hole(x, y), edge(x, y)) : hole;
  }
  // (3D paper draws no scorch of its own: it goes into the picture. A final picture lays it over: raytrace/shape/charred.ts)
  if (paint && burnt && look.cut.eaten) made.albedo = yield* singedAlbedo(piece, F);
  return made;
}

/** Without the app's own painting: the tape's colour, or a colourless film. */
function filmMaterial(rl: RenderLayer, spec: SheetSpec): SheetMaterial {
  const l = rl.layer;
  const sticker = spec.piece?.look.paper.clearFilm ? spec.piece.look.paper : null;
  const face: RGB3 = l.kind === 'tape' ? hexLinear(l.color) : [0.9, 0.9, 0.88];
  return {
    paper: getPaperType('printer'), thicknessMm: spec.thickness(0), faceColor: face, coreColor: face, backColor: face,
    albedo: null, picture: null, fields: null, mmPerTexel: 1, decal: spec.decal, backUp: false, cut: 'clean', tornBandMm: 0,
    translucency: 0, gloss: sticker ? sticker.gloss ?? 0.6 : l.kind === 'tape' && l.tape !== 'masking' && l.tape !== 'washi' ? 0.6 : 0.1, metallic: 0, seed: hashSeed(l.id),
  };
}

function rigKey(r: RigGpu): string {
  return [r.n, ...r.pos, ...r.col, ...r.fall, ...r.sh].map((v) => Math.fround(v)).join(',');
}

function areaLights(r: RigGpu, W: number, H: number, z: number): AreaLight3D[] {
  const out: AreaLight3D[] = [];
  for (let i = 0; i < r.n; i++) {
    const finite = r.pos[4 * i + 3] > 0.5;
    const p: [number, number, number] = [r.pos[4 * i], -r.pos[4 * i + 1], r.pos[4 * i + 2]];
    const v = finite ? [p[0] - W / 2, p[1] + H / 2, p[2] - z] : p;
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    out.push({
      position: finite ? p : null,
      direction: [v[0] / l, v[1] / l, v[2] / l],
      color: [r.col[4 * i], r.col[4 * i + 1], r.col[4 * i + 2]],
      // (a lamp at infinity has no size in the rig: its highlight's half-angle says how soft it is)
      radius: finite ? Math.sqrt(Math.max(0, r.fall[4 * i + 1])) : Math.sin(r.shape[4 * i] * 0.5),
      falloff: finite ? { d2a2: r.fall[4 * i], a2: r.fall[4 * i + 1], tau: r.fall[4 * i + 3] } : null,
    });
  }
  return out;
}

/** Linear RGB a white surface with unit normal `n` shows at `p` from light `l` alone, nothing in the way (the app's own falloff). */
export function irradianceAt(l: AreaLight3D, p: readonly number[], n: readonly number[]): RGB3 {
  let d: readonly number[] = l.direction;
  const lz0 = Math.max(1e-3, l.direction[2]);
  let flat = 1;
  if (l.position && l.falloff) {
    const v = [l.position[0] - p[0], l.position[1] - p[1], l.position[2] - p[2]];
    const d2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
    const len = Math.sqrt(d2) || 1;
    d = [v[0] / len, v[1] / len, v[2] / len];
    // how much a flat surface here gets, against the card centre (tempered by tau)
    flat = Math.pow(((Math.max(1e-3, d[2]) / lz0) * l.falloff.d2a2) / (d2 + l.falloff.a2), l.falloff.tau);
  }
  const c = (Math.max(0, d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / Math.max(0.05, d[2])) * flat;
  return [l.color[0] * c, l.color[1] * c, l.color[2] * c];
}

/** Ambient light on a white surface with unit normal `n`, nothing in the way (linear RGB). */
export function ambientAt(s: Pick<Scene3D, 'ambientSh'>, n: readonly number[]): RGB3 {
  const x = n[0], y = -n[1], z = n[2], c = s.ambientSh;
  const b = [1, y, z, x, x * y, y * z, 3 * z * z - 1, x * z, x * x - y * y];
  const e: RGB3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < 9; i++) e[k] += c[3 * i + k] * b[i];
    e[k] = Math.max(0, e[k]);
  }
  return e;
}

export function buildScene3D(input: RenderInput, opts: SceneOptions = {}): Scene3D {
  return new SceneBuilder().build(input, opts);
}

/** The card's outline in sheet mm (y up), with the holes fire left in it. */
function cardRings(project: Project, W: number, H: number): Ring[] {
  return firedRings(project, W, H, false) ?? [[[0, 0], [W, 0], [W, -H], [0, -H]]];
}

/** The holes are traced on a lattice of this, mm (their ragged edge has teeth of 0.4 mm and up), and then drawn with no more points than they need, mm. */
const TRACE_MM = 0.2, TRACE_EPS_MM = 0.03;
/** What fire left of the card (`gone` false) or took (true), sheet mm, y up; null: nothing burnt away. */
function firedRings(project: Project, W: number, H: number, gone: boolean): Ring[] | null {
  const burn = project.burn;
  if (!burn) return null;
  if (burn.pokes) {
    // (poked: cut along the very line of each hole)
    const fire = fireOf(burn), only = { ...project, burn: fire }, holes = pokedRings(project);
    if (gone) return [...(firedRings(only, W, H, true) ?? []), ...holes];
    return without(holes, cardRings(only, W, H));
  }
  return FIRED.get(burn, `${W} ${H} ${project.canvas.widthPx} ${project.canvas.heightPx} ${gone}`, () => fireTraced(burn, project, W, H, gone));
}
/** (four of them, for a card and a page: what is left and what is gone) */
const FIRED = new KeptFew<Ring[] | null>(4);
function fireTraced(burn: BurnMap, project: Project, W: number, H: number, gone: boolean): Ring[] | null {
  const g = decodeBurn(burn);
  if (!g.gone.some((v) => v > 127)) return null;
  const w = Math.max(2, Math.round(W / TRACE_MM)), h = Math.max(2, Math.round(H / TRACE_MM));
  const field = new Float32Array(w * h);
  const k = project.canvas.widthPx / w, ky = project.canvas.heightPx / h;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) field[j * w + i] = sampleBurn(g, g.gone, (i + 0.5) * k, (j + 0.5) * ky);
  if (!gone) for (let i = 0; i < field.length; i++) field[i] = 1 - field[i];
  return marchingSquares(field, w, h, 0.5, { minVertices: 6 }).map((r) => rdp(r.map(([x, y]) => [(x / w) * W, (-y / h) * H] as [number, number]), TRACE_EPS_MM)).filter((r) => r.length > 2);
}

/** The holes that were poked through the card, each its own outline, sheet mm, y up. */
function pokedRings(project: Project): Ring[] {
  const { burn, canvas } = project, k = 25.4 / canvas.dpi;
  return burn?.pokes ? cardHoles(project, burn.pokes, fireOf(burn)).map((q) => q.ring.map(([x, y]): [number, number] => [x * k, -y * k])) : [];
}
/** Paper without holes: cut exactly where they lie clear of each other and of its edge, all others traced anew. */
export function without(holes: Ring[], paper: Ring[]): Ring[] {
  type Box = ReturnType<typeof bounds>;
  const apart = (a: Box, b: Box): boolean => a.minX > b.maxX || b.minX > a.maxX || a.minY > b.maxY || b.minY > a.maxY;
  const box = holes.map((r) => bounds([r])), clear: Ring[] = [], other: { rings: Ring[]; boxes: Box[] }[] = [];
  holes.forEach((r, i) => {
    if (box.every((b, j) => j === i || apart(box[i], b)) && liesWithin([r], paper)) return void clear.push(r);
    // (one that lies in another would count as an island of paper in it: each lot holds only holes that do not meet)
    let lot = other.find((o) => o.boxes.every((b) => apart(box[i], b)));
    if (!lot) other.push((lot = { rings: [], boxes: [] }));
    lot.rings.push(r), lot.boxes.push(box[i]);
  });
  return [...other.reduce((left, o) => cutAway(o.rings, left), paper), ...clear];
}
/** How far a spot is from the edge of a poked hole (sheet mm, y up), Infinity beyond a millimetre; null: there is none. */
export function pokedEdge(project: Project): ((x: number, y: number) => number) | null {
  if (!project.burn?.pokes) return null;
  const near = fireDistance(pokedRings(project), () => 1, 1);
  // ("a millimetre" all over the sheet would say that no spot is far enough from an edge for the lattice of a bent card: it was left without one)
  return (x, y) => { const d = near(x, y); return d < 1 ? d : Infinity; };
}

/** Sheets of pages that are not shown, at most: a full one has some 350 (SceneBuilder.turnTo). */
const MOST_PUT_ASIDE = 700;
/** Where a burnt rim curls in the live view its triangles are no longer than this, mm. */
const BENT_MM = 0.9;
/** How far a spot of the card is from what fire took of it (SheetMaterial.charred), worked out only when it is asked. */
export function charredBy(project: Project, W: number, H: number): Pick<SheetMaterial, 'charred'> {
  if (!hasHoles(fireOf(project.burn))) return {};
  return { charred: CHARRED.get(fireOf(project.burn)!, `${W} ${H} ${project.canvas.widthPx} ${project.canvas.heightPx}`, () => {
    let near: ((x: number, y: number) => number) | null = null;
    return (x, y) => (near ??= distanceTo(firedRings({ ...project, burn: fireOf(project.burn) }, W, H, true) ?? [], FIRE_MM))(x, y);
  }) };
}
const CHARRED = new KeptFew<(x: number, y: number) => number>(3);
/** How the rim bends (curlOf), by the fire, and the meshes of all that lies on the card. */
const CURLS = new KeptFew<Curl | null>(3);
/** What pieces glued on leave of an outline (SceneBuilder.openSteps), each by the outline and the piece. */
const OPENS = new KeptFew<Ring[]>(260);
/** So high the torn collar of a hole stands over its sheet, mm, at the most (holes/form.ts). */
const COLLAR_MM = 1;
const wholeCard = (W: number, H: number): Ring[] => [[[0, 0], [W, 0], [W, -H], [0, -H]]];
/** Films of glue where they end at a hole (SceneBuilder.film). */
const FILMS = new KeptFew<Ring[]>(64);

/** Points this near to the fold lie on it, mm; and so far past it a page goes on when only its own edges are asked for. */
/** A ground to lay sheets on (buildSteps): its grid, the bare card's heights on it, what is read off it, and the keys it adds. */
interface Land {
  ground: Grid;
  z: Float32Array;
  groundAt: (X: number, Y: number) => number;
  special: string[];
  /** Only these heights of it are to be read: they were put aside before more was laid on it, or a worker has no others. */
  cut?: Cut;
}
/** The numbers of a part of a lattice. */
function partOf(g: Grid, z: Float32Array, { i0, j0, w, h }: { i0: number; j0: number; w: number; h: number }): Float32Array {
  const o = new Float32Array(w * h);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) o[k] = z[Math.min(g.h - 1, j0 + j) * g.w + Math.min(g.w - 1, i0 + i)];
  return o;
}

/** The same with heights of its own under this box. */
function copyUnder(land: Land, box: Box): Land {
  return { ...land, cut: cutOut(land.ground, land.z, box) };
}

const FOLD_MM = 0.3, PAST_MM = 20;
/** How far a spot (sheet mm, y up) is from a hole that was burnt in a piece, mm: read off its texels (BuiltPiece.byFire). */
function byHole(piece: BuiltPiece, F: Frame): (x: number, y: number) => number {
  const { width: w, height: h } = piece, d = piece.byFire!, det = F.a * F.d - F.b * F.c;
  return (x, y) => {
    const X = x - F.e, Y = y - F.f, u = (F.d * X - F.c * Y) / det, v = (F.a * Y - F.b * X) / det;
    const i = Math.min(w - 1, Math.max(0, Math.round(u / F.sx - 0.5))), j = Math.min(h - 1, Math.max(0, Math.round(-v / F.sy - 0.5)));
    return d[j * w + i];
  };
}
const byEdge = (burntEdge: (x: number, y: number) => number): Pick<SheetMaterial, 'charred' | 'burntEdge'> => ({ charred: burntEdge, burntEdge });

/** A card's burnt edge as a builder keeps it: what it is known by (edgeName), how far a spot is from it, and the card's picture with its brown, by what that goes by besides. */
interface Singed { of: string; edge: Fire; picture?: { name: string; made: Picture } }
/** All that cardEdge() goes by: the size of the card, its outline, and which side of it is the fold. */
function edgeName(project: Project, W: number, H: number): string {
  const leaf = leafOf(project);
  return [W, H, rimOf(project)?.key ?? '', leaf ? `${leaf.fold} ${leaf.page}` : ''].join('|');
}
/** How far a spot is from the edge of a card that was burnt all round, but for the fold. */
function cardEdge(project: Project, W: number, H: number): Fire {
  const leaf = leafOf(project), far = leaf && (leaf.page === 'inside-left' || (leaf.fold === 'side' && leaf.page === 'back'));
  const past = (x: number, y: number): [number, number] | null => (!leaf ? null
    : leaf.fold === 'top' ? (far ? (y < FOLD_MM - H ? [x, -H - PAST_MM] : null) : y > -FOLD_MM ? [x, PAST_MM] : null)
      : far ? (x > W - FOLD_MM ? [W + PAST_MM, y] : null) : x < FOLD_MM ? [-PAST_MM, y] : null);
  return edgeFire(rimOf(project)?.rings ?? [[[0, 0], [W, 0], [W, -H], [0, -H]]], past);
}
/** What fire took of the card: holes, and its whole edge when that was burnt. `edge`: the answer of cardEdge(), if it is known. */
export function firedBy(project: Project, W: number, H: number, edge: Fire = cardEdge(project, W, H)): Pick<SheetMaterial, 'charred' | 'burntEdge'> {
  const { charred } = charredBy(project, W, H);
  if (cardEdgeTool(project) !== 'burned') return charred ? { charred } : {};
  return charred ? { charred: (x, y) => Math.min(charred(x, y), edge(x, y)), burntEdge: edge } : byEdge(edge);
}

/**
 * A hole this near to the edge of the card has taken the edge, mm: where the fire map runs out over the edge the tracing closes the hole a little
 * inside it, and a strip of paper as thin as a hair was left standing across the gap.
 */
const SLIVER_MM = 0.5;

/**
 * A page of a folded card that fire went through: its outline (its shape's, or the rectangle) without what burnt away, sheet mm, y up;
 * null: nothing burnt away. Holes clear of the edge are cut exactly; where the fire took the edge the outline is traced anew.
 */
export function burntRings(project: Project, W: number, H: number): Ring[] | null {
  const fired = hasHoles(project.burn) ? firedRings(project, W, H, true) : null;
  if (!fired?.length) return null;
  const over = (v: number, size: number): number => (v < SLIVER_MM ? -1 : v > size - SLIVER_MM ? size + 1 : v);
  const holes = fired.map((r) => r.map(([x, y]) => [over(x, W), -over(-y, H)] as [number, number]));
  const outline = rimOf(project)?.rings ?? [[[0, 0], [W, 0], [W, -H], [0, -H]]];
  if (project.burn?.pokes) return without(holes, outline);
  return liesWithin(holes, outline) ? [...outline, ...holes] : cutAway(holes, outline);
}