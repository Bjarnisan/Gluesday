/**
 * three/scene3d (the card as real sheets, shared by the 3D modes) -> the ray tracer's scene. Pure: no DOM except the
 * card picture, which the caller hands in as pixels.
 *
 * Axes: scene3d has y up, the tracer the card canvas's y down, so y changes sign here and nowhere else.
 */
import { edges, rowOf, unbrokenEdges, type SheetsBeside } from './shape/sheetsBeside';
import { down, sheetMeshes } from './sheetMeshes';
import type { YarnLine } from '../craftbox/sprites';
import { DRY_WHITE, SEEPED, SQUEEZED, seated, squeezedGlue } from './shape/squeezed';
import type { NeedleShape } from '../craftbox/holes';
import { cordFibres, fibresReady, isHalo, laidLines, yarnFibres, yarnMeshesSteps, type yarnMeshes, type YarnLook } from './shape/yarn';
import { givenWay, isPale, PALE_FUR, pipeMeshesSteps, pressUnder } from './shape/pipe';
import { tinselMeshes } from './shape/tinsel';
import { bothSides, pileOf, pomMeshesSteps } from './shape/pom';
import { PEELS_ID } from '../three/scene3d/ids';
import { WET_WHITE } from '../three/scene3d/glue';
import { brokenColour, openedFibres } from './shape/creases';
import { ambientAt, type Ink3D, type Scene3D, type Sheet3D, type Skin3D, type Solid3D } from '../three/scene3d';
import { CLEAR_GLUE, GLITTER_GLUE, MILK_GLUE } from '../three/render/markLook';
import { isGlueMesh, type GlueMesh } from '../three/scene3d/glueMesh';
import { hardSkin, isSoft, softSkin } from './craft';
import { WOOL_FIBRE, woolHairs, woolMap, woolThickness } from './matter/wool';
import { cutFilm, flakeSkin, inkFilm, paintedTriangles, type RtFilm } from './films';
import { paleFibres, faceAsk, sheetMaterialsSteps } from './materials';
import { BRUSHED_WET, DRIED, HOT, WET, brushedOut, domedSteps } from './matter/bead';
import { creaseTexture } from './matter/crease';
import { roughOf } from '../build/marks/bite';
import { bubbleMesh, threadMesh } from './matter/field';
import { driedStick } from './matter/stick';
import { glueMatter, tapeMatter } from './matter/table';
import { browned, realTape } from './shape/tapeReal';
import type { Quality } from './quality';
import { hashSeed } from '../util/random';
import { dustSteps } from './matter/dust';
import { finish } from '../util/steps';
import { barePaper, withoutBandSteps } from './shape/bare';
import { CHAR, FACE_MM, THROUGH_MM, WALL_MM, byFire, charredFilm, colourOn, edgeMarksSteps, offWhite, overSide, singed, thinBurntSteps, toEdges, unmarked, type InMarks } from './shape/charred';
import { edgeSteps, type EdgeBody } from './shape/edges';
import { filmSideSteps, rimOf, withoutPaintedHairs } from './shape/film';
import { edgeLookOf, feltColour } from './shape/look';
import { feltHairs, hairColour } from './matter/feltHairs';
import { FELT_RIM_MM, isFelt } from '../three/scene3d/feltRim';
import { lifted, pressedSteps, type Rise, topOfSteps } from './shape/onGlue';
import { envRadiance, luminance, type RtEnv, type RtMaterial, type RtMesh, type RtRigLight, type RtScene, type RtTexture, type V3 } from './scene';

export interface AdapterOptions {
  /** 'photo': cut edges, fibres, tape and glue as real bodies (shape/). Absent: live. */
  quality?: Quality;
  /** The card's picture as pixels (background image), sRGB. */
  cardPicture?: RtTexture | null;
  /** The darkest a print gets on the card (materials.ts). */
  cardInk?: number;
  /** What the card lies on: a picture of the table over `rect` (canvas mm: x, y, width, height), or a plain colour. */
  ground: { texture: RtTexture; rect: [number, number, number, number] } | { color: V3 };
  /** What to show, canvas mm. */
  view: RtScene['view'];
  seed: number;
  /** Workers to make the sheets of a photo with (shape/sheetsBeside.ts); the same scene. */
  beside?: SheetsBeside;
  /** A trace of dust on a photographed card (matter/dust.ts); absent or 0: none. */
  dust?: number;
  /** The number it goes by; absent: `seed`. */
  dustSeed?: number;
  /** Photo: foil mirrors the room (matter/mirror.ts); absent: as on cards made before that. 2: under clear tape too. */
  mirrors?: 1 | 2 | 3;
  /** Photo: dark paper shows the sheen of its surface (cards with the mark sheenAs). */
  sheen?: boolean;
  /** How much the card was handled (shape/outline.ts wearOf). */
  wear?: number;
  /** Id of the card: which sheets of paper it was made from (model/pulp.ts). */
  card?: string;
  /** Paper without a flaw, and the corner of the card that is bent already (matter/nature.ts). */
  perfect?: boolean;
  bent?: number;
  /** How old the card's own sheet is, 0..1. */
  aged?: number;
  /** What mirrors see (room.ts). */
  room?: RtScene['room'];
  /** Which tape a tape layer is (the scene does not say). */
  tape?: ReadonlyMap<string, string>;
  /** The strips among them drawn as real tape lies (glue/tapeSkill.ts tapeReal). */
  tapeReal?: ReadonlySet<string>;
  /** The strips of creped paper among them that burnt as paper (burn/tape.ts). */
  tapeBurnt?: ReadonlySet<string>;
  /** ... and which way it runs, radians. */
  tapeTurn?: ReadonlyMap<string, number>;
  /** Which strips of tape have the flakes of today (TapeLayer.flakeV). */
  tapeFlakes?: ReadonlySet<string>;
  /** Pieces of felt: a photo gives them hairs (matter/feltHairs.ts). */
  felt?: ReadonlySet<string>;
  /** Which layers are loose (poured) glitter. */
  glitter?: ReadonlySet<string>;
  /** Yarn by its layer: how it is made, and where on the card (canvas axes) a point of it lies, mm. For a photo. */
  yarn?: ReadonlyMap<string, { lines: () => readonly YarnLine[]; look: YarnLook; to: (x: number, y: number) => [number, number]; holes?: () => readonly NeedleShape[]; /** Where paper glued on over it presses its hairs flat (canvas axes, mm). */ under?: (x: number, y: number) => boolean }>;
  /** Which layers are glued with a glue stick, or are strokes of one. */
  stick?: ReadonlySet<string>;
  /** The painted tape, glue and glitter by sheet id (films.ts). Without it tape is a plain strip, glue and glitter are left out. */
  films?: ReadonlyMap<string, RtFilm>;
  /** One page of a folded card: what the page on the other side of its board shows (shape/standing.ts otherSide). */
  otherSide?: { color: V3; texture?: RtTexture; uv?: [number, number, number, number] };
}

/** Duct tape mirrors 0.45 of its colour; painted without its sheen it shows 0.7 of it (glue/shaders.ts TK 3). */
const DUCT_METAL = 0.45 / 0.7;
/** How much of a loose glitter flake is mirror; the rest shows its painted colour. */
const LOOSE_METAL = 0.6;
/** Cotton wool: this share of its light goes round inside it (three/render/craftLook.ts). */
const WOOL_ROUND = 0.47;
/** ... and this share of what falls on it comes through. */
const WOOL_LOOSE = 0.5;
/** Films in one place lie at the same height: each is raised this much over the one below it, mm, and those of a tall pile less. No two that cross may share a height: a ray would meet only one of them (a nose coloured in with 20 strokes was half blank). */
const FILM_STEP = 0.004;
const FILM_STEPS = 12, FILM_MORE = 0.0015, FILM_MOST = 160;
const filmHeight = (step: number): number => FILM_STEP * Math.min(step, FILM_STEPS) + FILM_MORE * Math.max(0, step - FILM_STEPS);

/**
 * The app's ambient light is stored as what a surface RECEIVES per direction (irradiance / pi, 9 coefficients). A tracer
 * needs what the room SENDS from each direction: every band divided by the cosine lobe's share of it (1, 2/3, 1/4).
 * Nine numbers cannot hold a sharp window, and the result is clipped at 0, so it is scaled to give a flat sheet exactly
 * what the app gives it.
 */
export function roomRadiance(ambientSh: Float32Array): RtEnv {
  const sh = new Float32Array(27);
  for (let i = 0; i < 9; i++) for (let c = 0; c < 3; c++) sh[i * 3 + c] = ambientSh[i * 3 + c] * (i === 0 ? 1 : i < 4 ? 1.5 : 4);
  const env: RtEnv = { zenith: [0, 0, 0], horizon: [0, 0, 0], sh };
  const want = ambientAt({ ambientSh }, [0, 0, 1]);
  const got: V3 = [0, 0, 0];
  const N = 32;
  for (let i = 0; i < N; i++) for (let j = 0; j < 2 * N; j++) {
    const s2 = (i + 0.5) / N, ph = ((j + 0.5) / N) * Math.PI;
    const L = envRadiance(env, [Math.sqrt(s2) * Math.cos(ph), Math.sqrt(s2) * Math.sin(ph), Math.sqrt(1 - s2)]);
    for (let c = 0; c < 3; c++) got[c] += L[c] / (2 * N * N);
  }
  for (let c = 0; c < 3; c++) {
    const k = got[c] > 1e-6 ? want[c] / got[c] : 1;
    for (let i = 0; i < 9; i++) sh[i * 3 + c] *= k;
  }
  return env;
}

const v3 = (a: readonly number[], flipY = false): V3 => [a[0], flipY ? -a[1] : a[1], a[2]];

/** A face in two: what is within `mm` of its outline, and the rest. */
function byEdge(face: RtMesh, edgeMm: Float32Array, mm: number): [RtMesh, RtMesh] {
  const near: number[] = [], rest: number[] = [], I = face.indices;
  for (let k = 0; k < I.length; k += 3) (Math.min(edgeMm[I[k]], edgeMm[I[k + 1]], edgeMm[I[k + 2]]) < mm ? near : rest).push(I[k], I[k + 1], I[k + 2]);
  return [{ ...face, indices: Uint32Array.from(near) }, { ...face, indices: Uint32Array.from(rest) }];
}

/** Where the front of a sheet lies in the picture of what is written on it. */
function inkUvs(s: Sheet3D, q: Ink3D): Float32Array {
  // (a sheet that was bent says where its points were before)
  const { position: p, inkXY: xy } = s.mesh, [a, b, c, d, e, f] = q.toUv, o = new Float32Array((p.length / 3) * 2);
  for (let i = 0; i < o.length; i += 2) {
    const x = xy ? xy[i] : p[1.5 * i], y = xy ? xy[i + 1] : p[1.5 * i + 1];
    o[i] = a * x + c * y + e;
    o[i + 1] = b * x + d * y + f;
  }
  return o;
}

function* edgeOf(s: Sheet3D, cardMm: readonly [number, number], unbroken = false): Generator<void, EdgeBody> {
  const made = unbroken ? unbrokenEdges : edges;
  let e = made.get(s.mesh);
  if (!e) made.set(s.mesh, (e = yield* edgeSteps(sheetMeshes(s)[2], edgeLookOf(s, cardMm, unbroken))));
  return e;
}
/** What burnt, spilt and torn off paper left on the card. */
const marks = (s: Sheet3D, painted: RtFilm): RtFilm => {
  const { charred } = s.material, [x0, y0, x1, y1] = s.material.decal!.rect, own = offWhite(painted);
  const whole = toEdges(own, [x1 - x0, y1 - y0]);
  return charred ? charredFilm(whole, [x0, y0, x1, y1], charred) : whole;
};
/** Where a spot of the card is in that picture. */
const inMarks = (s: Sheet3D): InMarks => {
  const [x0, y0, x1, y1] = s.material.decal!.rect, was = s.material.drawnAt;
  return (x, y) => { const [X, Y] = was ? was(x, y) : [x, y]; return [(X - x0) / (x1 - x0), (-Y - y0) / (y1 - y0)]; };
};
/** A loose fibre: so thin that a ray must not start far inside it. */
const FIBRE_MM = 0.012;

/** Glue rougher than this was brushed out and dried dull: a film, not the glossy body of a bead. */
const DULL_GLUE = 0.5;

/** What of glue differs from any other solid. */
function glueMaterial(g: GlueMesh, color: V3, opacity: number, roughness: number): Partial<RtMaterial> {
  // (harness only, &plain=1: the glue in one plain opaque colour, to judge its shape without its look)
  if ((globalThis as { __gluePlain?: boolean }).__gluePlain) return { color: [0.9, 0.3, 0.55], opacity: 1 };
  const clear = CLEAR_GLUE[g.look];
  // (glue brushed out dull has no second, sharper shine, and mirrors no dim room that would have to darken it: only a final picture has such)
  const body = clear && roughness > DULL_GLUE ? { ...clear, soft: 0, wet: 0.06, room: 1, flank: 0.5 * clear.flank } : clear;
  // (what is seen in a flat film is the dim room round the camera, which the traced room does not have: the card is dimmed instead: 0.18, so that dried white glue changes it as much as in Standard and 3D paper)
  if (body) return { body: { ...body, wet: body.wet + 0.18 * (1 - body.room), rim: body.rim * 1.5 }, opacity: g.opacity };
  if (g.look === 'milk') return { opacity: opacity * g.opacity, color: color.map((c) => c * MILK_GLUE.tone) as V3, dome: MILK_GLUE.slope };
  if (g.look !== 'glitter') return { opacity: opacity * g.opacity };
  const G = GLITTER_GLUE, wet = !!g.wet, pure = !!g.clear;
  return {
    // (a clear gel has no milk of its own, wet or not: the flakes keep their colour)
    color: wet && !pure ? (color.map((c, i) => c + (G.milk[i] - c) * G.milkShare) as V3) : color, metal: wet && !pure ? G.wetMetal : G.metal, flakeMm: G.flakeMm,
    opacity: g.opacity, gel: { origin: [g.origin[0], -g.origin[1]], seed: g.seed % 97, wet, ...(pure ? { clear: true } : {}), ...(g.sparse ? { sparse: true } : {}) },
  };
}
/** Clear glue: thickness, distance to the outline; glitter glue: distance to the outline, density of the flakes. */
function glueUvs(g: GlueMesh): Float32Array {
  const a = g.look === 'glitter' ? 1 : 0;
  return Float32Array.from({ length: g.glue.length / 2 }, (_, i) => g.glue[4 * (i >> 1) + a + (i & 1)]);
}

export function fromScene3D(sc: Scene3D, o: AdapterOptions): RtScene {
  return finish(fromScene3DSteps(sc, o));
}

/** What is seen through a needle hole; linear. */
const UNDER = [0.12, 0.092, 0.07] as const;
/** And what shows beside a thread that fills its hole (CraftLayer.fitV): paper bent down into it, in shade, not the dark under the card. */
const PRESSED = [0.42, 0.39, 0.34] as const;
/** holes: of a sewn thing, the clean needle holes (a careless hand's are real holes in the paper, shape/laced.ts), as shapes lying on what is sewn. */
type Yarns = Map<Solid3D, ReturnType<typeof yarnMeshes> & { look: YarnLook; wire?: RtMesh; burnt?: RtMesh; holes?: Flat; fit?: true }>;
type Flat = Pick<RtMesh, 'positions' | 'normals' | 'indices'>;

/** A clean hole: a shallow bowl, its walls turned inward, so that the light finds an edge. */
function holeMeshes(holes: readonly NeedleShape[], to: (x: number, y: number) => [number, number], ground: (x: number, y: number) => number, low = false): Flat {
  const p: number[] = [], nor: number[] = [], ix: number[] = [];
  const add = ([x, y]: readonly [number, number], up: number): void => { const [X, Y] = to(x, y); p.push(X, Y, ground(X, Y) + up); };
  for (const h of holes) {
    if (h.lip > 0) continue;
    const n = h.ring.length, mid: [number, number] = [h.ring.reduce((v, q) => v + q[0], 0) / n, h.ring.reduce((v, q) => v + q[1], 0) / n];
    const c = p.length / 3;
    add(mid, low ? 0.012 : 0.035);
    nor.push(0, 0, 1);
    for (const q of h.ring) {
      add(q, low ? 0.035 : 0.095);
      const [X, Y] = to(mid[0], mid[1]), [U, V] = to(q[0], q[1]), far = Math.hypot(X - U, Y - V) || 1;
      nor.push((0.6 * (X - U)) / far, (0.6 * (Y - V)) / far, 0.8);
    }
    for (let k = 0; k < n; k++) ix.push(c, c + 1 + k, c + 1 + ((k + 1) % n));
  }
  return { positions: Float32Array.from(p), normals: Float32Array.from(nor), indices: Uint32Array.from(ix) };
}

/**
 * The outer hairs of a handle against the lamp: thin dyed nylon is clearer and paler at its tips, and its skin sends a little white on. As deep as the fur under them
 * the rim on the lamp's side stayed as dark as the rest of it. By eye.
 */
const LIT_RIM = { through: 0.7, paler: 1.25, white: 0.025 };
/** Share of the light on what lies under a clear dome that comes straight from above: with the dome's own steep foot it was a ring of dark hairlines. */
const CLEAR_DOME = 0.9;

/** What a pipe cleaner is of: its hairs further in and further out, or the deep strips of film and those that flash. */
function pipeMatter(c: V3, tinsel: boolean, crisp = true): [RtMaterial, RtMaterial] {
  if (!tinsel) return [{ color: c, texture: undefined, transmit: 0.22, thicknessMm: isPale(c) ? PALE_FUR : FIBRE_MM, roughness: 0.7, f0: 0, tooth: 0 }, { color: c, transmit: 0.38, thicknessMm: isPale(c) ? PALE_FUR : FIBRE_MM, roughness: 0.6, f0: 0.004, tooth: 0 }];
  // (the flashing strips: nearly white, with a breath of the dye)
  // (a deep dye keeps its colour in its flash too, as the everyday views paint it: half white, red film read pink. Its other
  // strips are the dye itself, not three quarters of it)
  const most = Math.max(c[0], c[1], c[2], 0.01), dyed = 1 - Math.min(c[0], c[1], c[2]) / most, deep = crisp ? 1 : 0.75, white = crisp ? 0.72 - 0.56 * dyed : 0.75 - 0.25 * dyed, pale = (v: number): number => (v / most) * (1 - white) + white;
  return [{ color: [c[0] * deep, c[1] * deep, c[2] * deep], texture: undefined, transmit: 0, thicknessMm: 0.03, roughness: 0.14, f0: 0.04, tooth: 0, metal: 0.9 }, { color: [pale(c[0]), pale(c[1]), pale(c[2])], texture: undefined, transmit: 0, thicknessMm: 0.03, roughness: 0.1, f0: 0.04, tooth: 0, metal: 0.95 }];
}
const pipeWire = (tinsel: boolean): RtMaterial => (tinsel ? { color: [0.82, 0.82, 0.84], transmit: 0, thicknessMm: 0.3, roughness: 0.3, f0: 0.04, tooth: 0, metal: 0.7 } : { color: [0.36, 0.36, 0.38], transmit: 0, thicknessMm: 0.3, roughness: 0.32, f0: 0.5, tooth: 0 });

/** The yarn as bodies on what lies below it, by its solid, and the scene with the glue that came out beside it, just under it. */
function* layYarn(sc: Scene3D, yarns: NonNullable<AdapterOptions['yarn']>): Generator<void, { sc: Scene3D; made: Yarns; beside: Set<Solid3D> }> {
  const made: Yarns = new Map(), beside = new Set<Solid3D>();
  const solids: Solid3D[] = [];
  for (const [n, s] of sc.solids.entries()) {
    const y = s.skin?.part === 'body' && !s.skin.wool ? yarns.get(s.layerId ?? '') : undefined;
    if (!y) { solids.push(s); continue; }
    yield;
    const above = s.above ?? sc.sheets.length, asIs = (x: number, z: number): [number, number] => [x, z], lines = y.look.thread || y.look.pipe !== undefined ? y.lines().map((l) => ({ ...l, pts: l.pts.map(([a, b]) => y.to(a, b)) })) : laidLines(y.lines(), y.look.sizeMm, y.to);
    const below = [...sc.sheets.slice(0, above).filter((q) => q.kind !== 'film').map((q) => sheetMeshes(q)[0]), ...sc.solids.slice(0, n).filter((q) => q.kind === 'craft' && (q.skin?.part === 'body' || q.pom?.part === 'inside')).map((q): RtMesh => (y.look.pipe !== undefined && made.get(q)?.look.pipe !== undefined ? givenWay(made.get(q)!.body) : made.get(q)?.body) ?? { positions: down(q.mesh.position), normals: down(q.mesh.normal), indices: q.mesh.index, material: 0 })];
    yield;
    const ground = yield* topOfSteps(below, down(s.mesh.position), 3 * y.look.sizeMm);
    yield;
    made.set(s, { ...(y.look.pipe === undefined ? yield* yarnMeshesSteps(lines, y.look, asIs, ground, 0, y.under) : y.look.tinsel ? tinselMeshes(lines, y.look, y.look.pipe, ground, 0) : yield* pipeMeshesSteps(lines, y.look, y.look.pipe, ground, 0)), look: y.look });
    if (y.look.pipe !== undefined) for (const q of sc.solids.slice(0, n)) {
      const under = made.get(q);
      if (under?.look.pipe !== undefined) for (const m of [under.body, under.hairs]) pressUnder(m, lines, ground, y.look.sizeMm / 2);
    }
    if (y.look.thread) {
      if (y.holes) made.get(s)!.holes = holeMeshes(y.holes(), y.to, ground, y.look.fit);
        if (y.look.fit && made.get(s)!.holes) made.get(s)!.fit = true;
      solids.push(s);
      continue;
    }
    yield;
    const glue = squeezedGlue(lines, y.look.sizeMm, y.look.seed, asIs, ground, sc.widthMm, sc.heightMm).map((mesh, i): Solid3D => ({ ...WET_WHITE, ...(lines.some((l) => l.dried) ? DRY_WHITE : {}), id: `${s.id}#glue-${i}`, layerId: s.layerId, above, mesh, meshVersion: s.meshVersion }));
    for (const g of glue) beside.add(g);
    solids.push(...glue, s);
  }
  return { sc: { ...sc, solids }, made, beside };
}

/** The same in small parts, one sheet at a time, for a page that has to answer in between. */
export function* fromScene3DSteps(given: Scene3D, o: AdapterOptions): Generator<void, RtScene> {
  const row = o.quality === 'photo' && o.beside ? yield* rowOf(given, (s) => (s.kind === 'card' && o.cardPicture ? null : faceAsk(s, o)), o.beside) : null;
  const scene = o.quality === 'photo' ? yield* thinBurntSteps(given, row?.made) : given;
  const { sc, made: yarns, beside } = o.quality === 'photo' && o.yarn?.size ? yield* layYarn(scene, o.yarn) : { sc: scene, made: new Map() as Yarns, beside: new Set<Solid3D>() };
  const materials: RtMaterial[] = [];
  const textures: RtTexture[] = [];
  const out: RtMesh[] = [];
  const texIx = new Map<RtTexture, number>();
  const tex = (t: RtTexture): number => {
    let i = texIx.get(t);
    if (i === undefined) texIx.set(t, (i = textures.push(t) - 1));
    return i;
  };

  // what the card lies on
  const pad = 400;
  const [gx, gy, gw, gh] = 'rect' in o.ground ? o.ground.rect : [-pad, -pad, sc.widthMm + 2 * pad, sc.heightMm + 2 * pad];
  materials.push({ color: 'color' in o.ground ? o.ground.color : [1, 1, 1], texture: 'texture' in o.ground ? tex(o.ground.texture) : undefined, transmit: 0, thicknessMm: 1, roughness: 0.4, f0: 0.03, tooth: 0 });
  const x0 = -pad, y0 = -pad, x1 = sc.widthMm + pad, y1 = sc.heightMm + pad;
  const gu = (x: number): number => Math.min(1, Math.max(0, (x - gx) / gw)), gv = (y: number): number => Math.min(1, Math.max(0, (y - gy) / gh));
  // 3 x 3 patches: the picture in the middle, its rim repeated outwards (only light bounced from outside the view sees that)
  const xs = [x0, Math.max(x0, gx), Math.min(x1, gx + gw), x1], ys = [y0, Math.max(y0, gy), Math.min(y1, gy + gh), y1];
  const gp: number[] = [], gn: number[] = [], gt: number[] = [], gi: number[] = [];
  for (const y of ys) for (const x of xs) { gp.push(x, y, 0); gn.push(0, 0, 1); gt.push(gu(x), gv(y)); }
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const a = j * 4 + i;
    if (xs[i + 1] > xs[i] && ys[j + 1] > ys[j]) gi.push(a, a + 1, a + 5, a, a + 5, a + 4);
  }
  out.push({ positions: new Float32Array(gp), normals: new Float32Array(gn), uvs: new Float32Array(gt), indices: new Uint32Array(gi), material: 0 });

  const photo = o.quality === 'photo';
  const cracks = photo && sc.cracks ? cutFilm(sc.cracks.data, sc.cracks.width, sc.cracks.height) : null;
  const placed: { box: [number, number, number, number]; step: number; dye: boolean }[] = [];
  /** The beads of glue as they dry, and how far they rise over the flat top that things were laid on. */
  const beads = new Map<Solid3D, RtMesh>(), rises: { above: number; rise: Rise }[] = [];
  if (photo) for (const [n, s] of sc.solids.entries()) {
    const glue = !s.skin && isGlueMesh(s.mesh) ? s.mesh : null, is = glue ? (glue.film && glue.look === 'pva' ? 'glue-film' as const : glueMatter(glue.look, s.roughness > DULL_GLUE)) : undefined;
    if (!glue || (is !== 'glue-dry' && is !== 'glue-film' && is !== 'glue-wet' && is !== 'glue-hot' && is !== 'glue-glitter')) continue;
    yield;
    const flat: RtMesh = { positions: down(s.mesh.position), normals: down(s.mesh.normal), uvs: glueUvs(glue), indices: s.mesh.index, material: 0 };
    const above = s.above ?? 0, over = [...sc.sheets.slice(above).filter((q) => q.kind !== 'film').map((q) => sheetMeshes(q)[1]), ...sc.solids.slice(n + 1).filter((q) => q.kind === 'craft' && q.skin?.part === 'body').map((q): RtMesh => yarns.get(q)?.body ?? { positions: down(q.mesh.position), normals: flat.normals, indices: q.mesh.index, material: 0 })];
    // (poured glitter was laid on it while it was wet and high)
    const strewn = sc.sheets.slice(above).some((q) => q.kind === 'film' && !!q.layerId && !!o.glitter?.has(q.layerId));
    // (hot glue in the glue gun study's shapes has its height already: it is not rounded again, glue/hotSim)
    // (dried white glue's film has its height and its rim already: no dome is made of it)
    const own = !!glue.sim || is === 'glue-film';
    yield;
    const dome = own ? { ...flat, positions: flat.positions.slice(), normals: flat.normals.slice() } : yield* domedSteps(flat, glue.topCount, is === 'glue-dry' && beside.has(s) ? SEEPED : is === 'glue-dry' ? (strewn ? { ...DRIED, thin: 1 } : DRIED) : is === 'glue-hot' ? HOT : beside.has(s) ? SQUEEZED : glue.brushed ? BRUSHED_WET : WET);
    yield;
    const made = yield* pressedSteps(flat, dome, glue.topCount, over, own);
    beads.set(s, beside.has(s) ? seated(made.bead) : made.bead);
    rises.push({ above, rise: made.rise });
  }
  const peels = photo ? sc.sheets.find((q) => q.id === PEELS_ID) : undefined, painted0 = peels && o.films?.get(PEELS_ID), marked = peels && painted0 ? { film: marks(peels, painted0), at: inMarks(peels) } : null;
  const tapeFilm = (s: Sheet3D, painted: RtFilm): RtFilm => {
    const wideMm = painted.crop[2] * (s.material.decal!.rect[2] - s.material.decal!.rect[0]);
    const kind = o.tape?.get(s.layerId ?? '');
    const film = realTape(withoutPaintedHairs(painted, wideMm, kind === 'clear'), kind, wideMm, s.material.seed);
    return o.tapeBurnt?.has(s.layerId ?? '') ? browned(film, s.material.faceColor) : film;
  };
  /** Felt pen and ballpoint: ink in the paper, with no skin of its own (that of a pen with a bite says how hard it bore down). */
  const soaks = (film: RtFilm): boolean => !film.skin || film.grip === 'felt' || film.grip === 'rub';
  /** A painted face, and under one that casts a shadow a second face that dims what comes up through it. */
  const addFilm = function* (s: Sheet3D, painted: RtFilm, ink?: Ink3D): Generator<void, void> {
    const film = photo && s.kind === 'tape' && !ink ? tapeFilm(s, painted) : photo && !ink && s.kind === 'film' && o.stick?.has(s.layerId ?? '') ? driedStick(painted) : marked && !ink && s === peels ? marked.film : painted;
    const [cx, cy, cw, ch] = film.crop, flat = sheetMeshes(s)[0], front = rises.length && !ink && s.kind === 'film' ? lifted(flat, rises.flatMap((q) => (q.above <= sc.sheets.indexOf(s) ? [q.rise] : []))) : flat, uvs = ink ? inkUvs(s, ink) : front.uvs!;
    const g = s.mesh.groups[0], indices = paintedTriangles(film, uvs, s.mesh.index, g.start, g.count);
    if (!indices.length) return;
    let box: [number, number, number, number];
    if (ink) {
      box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const i of indices) for (let c = 0; c < 2; c++) { const v = front.positions[3 * i + c]; box[c] = Math.min(box[c], v); box[c + 2] = Math.max(box[c + 2], v); }
    } else {
      const [x0, y0, x1, y1] = s.material.decal!.rect;
      box = [x0 + cx * (x1 - x0), y0 + cy * (y1 - y0), x0 + (cx + cw) * (x1 - x0), y0 + (cy + ch) * (y1 - y0)];
    }
    let step = ink ? 1 : 0;
    if (ink || s.kind === 'film') {
      // (felt-tip only filters the light, so strokes of it may lie in any order: the lowest height that is free)
      const dye = !!ink && soaks(film), met = placed.filter((p) => p.box[0] < box[2] && box[0] < p.box[2] && p.box[1] < box[3] && box[1] < p.box[3]);
      for (const p of met) if (!dye || !p.dye) step = Math.max(step, p.step + 1);
      if (dye) { const taken = new Set(met.map((p) => p.step)); while (taken.has(step)) step++; }
      step = Math.min(step, FILM_MOST);
      placed.push({ box, step, dye });
    }
    const thicknessMm = s.material.thicknessMm, shadow = !ink && s.castsShadow;
    const material: RtMaterial = { color: [1, 1, 1], texture: tex(film.tex), transmit: 0, thicknessMm, roughness: 0.6, f0: 0, tooth: 0, film: { crop: film.crop, shadow } };
    // (the painted relief of tape and glue is in their colour already)
    if (film.skin) material.skin = { texture: tex(film.skin), relief: ink ? 'own' : o.tape?.has(s.layerId ?? '') ? 'tape' : 'painted', metal: s.layerId && o.tape?.get(s.layerId) === 'duct' ? DUCT_METAL : 0 };
    // (dye takes from the light what it takes from a sheet of this colour: inkFilm)
    if (ink && photo) Object.assign(material, !soaks(film) ? { matter: 'ink-wax' } : { matter: 'ink-felt', color: ink.under });
    // (crayon and pencil are so thin that the grain of the paper shows through their shine and shade: matter/clear.ts, extra.y)
    if (ink?.piece.ink!.dry && photo) material.grain = 1;
    // (dried glue is no wax: it flowed over the fibres, covers evenly and has a skin of its own. Taken for wax it broke up into dots, and was never glossy)
    if (ink?.piece.ink!.gloss && photo) material.grain = 2;
    // (it asks the bumps of the sheet it is on: matter/grip.ts)
    if (film.grip && faces.has(s.id)) material.grip = { on: faces.get(s.id)!, tool: film.grip, rough: roughOf(s.material.paper.id) };
    if (film.dent) material.dent = true;
    if (!ink && s.layerId) Object.assign(material, { matter: tapeMatter(o.tape?.get(s.layerId), o.tapeReal?.has(s.layerId)), grain: o.tapeTurn?.get(s.layerId) });
    // (a tape takes its colour from its picture; here goes how opaque that must be for the strip to be there: meetClear in matter/clear.ts; any
    // other film is multiplied by its colour)
    if (photo && !ink && s.kind === 'tape' && material.matter) { const rim = rimOf(film.tex.data, 3, 4, o.tape?.get(s.layerId ?? '') === 'clear') / 255; material.color = [rim, rim, rim]; }
    // (glitter tape makes its own flakes in the shader, out of the tape's colour: the painted ones are only its outline)
    if (photo && !ink && s.kind === 'tape' && material.matter === 'tape-glitter') {
      material.color = s.material.faceColor;
      if (o.tapeFlakes?.has(s.layerId ?? '')) material.matter = 'tape-glitter-2';
    }
    if (!ink && s.layerId && o.glitter?.has(s.layerId)) {
      const [x0, , x1] = s.material.decal!.rect;
      material.skin = { texture: tex(flakeSkin(film.tex, cw * (x1 - x0))), relief: 'painted' };
      material.metal = LOOSE_METAL; material.matter = 'glitter';
    }
    const shifted = (by: (i: number) => number): Float32Array => front.positions.map((v, i) => v + by(i));
    out.push({ ...front, uvs, positions: step ? shifted((i) => (i % 3 === 2 ? filmHeight(step) : 0)) : front.positions, indices, material: materials.push(material) - 1 });
    if (!shadow) return;
    // (clear film has no side to be seen: a wall there was a dark line)
    const kind = o.tape?.get(s.layerId ?? '');
    if (photo && s.kind === 'tape' && kind !== 'clear') {
      // (and only tape of paper has fibres)
      const seed = s.material.seed, e = yield* filmSideSteps(front, film, s.material.decal!.rect, thicknessMm, { bulge: 0.004, rough: 0.012, burr: 0.006, hairs: kind === 'duct' || kind === 'electrical' ? 0 : 5, hairMm: 0.16, hairMax: 0.9, hairR: 0.008, band: 0, seed });
      if (e) {
        const base: RtMaterial = { color: e.color, transmit: 0, thicknessMm: 0.06, roughness: 0.6, f0: 0.04, tooth: 0 };
        out.push({ ...e.side, material: materials.push(base) - 1 });
        if (e.hairs) out.push({ ...e.hairs, material: materials.push({ ...base, thicknessMm: FIBRE_MM }) - 1 });
      }
    }
    materials.push({ ...material, skin: undefined, film: { crop: film.crop, shadow: true, under: true } });
    out.push({ ...front, positions: shifted((i) => -0.5 * thicknessMm * front.normals[i]), normals: front.normals.map((v) => -v), indices, material: materials.length - 1 });
  };

  const addCraft = (s: Solid3D, skin: Skin3D, uvs: Float32Array): void => {
    const { index } = s.mesh, mesh = { positions: down(s.mesh.position), normals: down(s.mesh.normal), uvs };
    if (!isSoft(skin)) {
      const k = hardSkin(skin);
      const own: V3 = skin.metal === 'powder' ? [1.02, 1.045, 1.2] : [1, 1, 1]; // (grains hide a part of the room from each other, their white glints take off some of the colour, and they scatter more than half of the light: without that the gold is black in lamplight)
        materials.push({ color: own, texture: tex(k.tex), transmit: 0, thicknessMm: 0.3, roughness: 0.3, f0: 0.04, tooth: 0, ...(skin.metal ? { metal: skin.metal === 'powder' ? 0.42 : 0.92 } : {}), skin: { texture: tex(k.skin), ...(skin.clear && photo ? { relief: 'soft' as const, round: CLEAR_DOME } : { relief: 'whole' as const }) } });
      out.push({ ...mesh, indices: index, material: materials.length - 1 });
      return;
    }
    if (photo && skin.wool && skin.part === 'body') {
      // (a cloud, matter/wool.ts: the mesh says how far it reaches, and at its corners how thick it is)
      const c = s.color, map = woolMap({ ...mesh, indices: index }, s.mesh.topCount ?? index.length);
      materials.push({ color: [c[0], c[1], c[2]], texture: tex(map.tex), transmit: 0, thicknessMm: 0.3, roughness: 1, f0: 0, tooth: 0, matter: 'wool', film: { crop: map.box, shadow: true }, behind: { color: [map.low, map.high, 0] } });
      out.push({ ...mesh, uvs: woolThickness(mesh.positions), indices: index, material: materials.length - 1 });
      materials.push({ color: [c[0], c[1], c[2]], transmit: 0.45, thicknessMm: WOOL_FIBRE, roughness: 0.5, f0: 0.04, tooth: 0 });
      out.push({ ...woolHairs({ ...mesh, indices: index }, s.mesh.topCount ?? index.length, hashSeed(s.id)), material: materials.length - 1 });
      return;
    }
    // (the loose fibres of yarn and thread are bodies too, not a picture)
    if (photo && !skin.wool && skin.part !== 'body' && o.yarn?.has(s.layerId ?? '')) return;
    const yarn = yarns.get(s);
    if (yarn) {
      const c = yarn.look.thread ?? s.color, m = materials.length, f = yarnFibres(Math.max(c[0], c[1], c[2]), isHalo(yarn.look));
      materials.push({ color: [c[0] / f.mean, c[1] / f.mean, c[2] / f.mean], texture: tex(f.tex), transmit: 0, thicknessMm: 0.3, roughness: yarn.look.thread && yarn.look.sizeMm <= 1.3 ? 0.55 : 0.8, f0: yarn.look.thread && yarn.look.sizeMm <= 1.3 ? 0.04 : 0.02, tooth: 0 }, { color: [c[0], c[1], c[2]], transmit: 0.45, thicknessMm: FIBRE_MM, roughness: 0.6, f0: 0.03, tooth: 0 });
      // (a pipe cleaner is fine dyed nylon: deep in its colour right to the tips, which a little light comes through. No white sheen
      // on every hair: with so many it washed red to salmon)
      if (yarn.look.pipe !== undefined) {
        const own = pipeMatter([c[0], c[1], c[2]], false);
        Object.assign(materials[m], own[0]);
        Object.assign(materials[m + 1], own[1]);
      }
      // (tinsel is film with metal on it: it mirrors in its dye. Its wires are bright, tinned)
      if (yarn.look.tinsel) {
        const own = pipeMatter([c[0], c[1], c[2]], true, !!yarn.look.crisp);
        Object.assign(materials[m], own[0]);
        Object.assign(materials[m + 1], own[1]);
      }
      // (cotton string has no sheen at all, on its plies or its hairs)
      if (yarn.look.cotton) {
        const cf = cordFibres(Math.max(c[0], c[1], c[2])), k = cf.dim / cf.mean;
        Object.assign(materials[m], { color: [c[0] * k, c[1] * k, c[2] * k], texture: tex(cf.tex), roughness: 1, f0: 0 });
        Object.assign(materials[m + 1], { color: [c[0] * cf.dim, c[1] * cf.dim, c[2] * cf.dim], roughness: 1, f0: 0 });
      }
      out.push({ ...yarn.body, material: m }, { ...yarn.hairs, material: m + 1 });
      // (a pipe cleaner's bare wire: dull steel)
      if (yarn.wire?.indices.length) out.push({ ...yarn.wire, material: materials.push(pipeWire(!!yarn.look.tinsel)) - 1 });
      // (soot on wire and on the last shreds of film: black, and dull)
      if (yarn.burnt) out.push({ ...yarn.burnt, material: materials.push({ color: [0.022, 0.02, 0.019], transmit: 0, thicknessMm: 0.3, roughness: 0.55, f0: 0.05, tooth: 0 }) - 1 });
      if (yarn.holes?.indices.length) out.push({ ...yarn.holes, material: materials.push({ color: [...(yarn.fit ? PRESSED : UNDER)], transmit: 0, thicknessMm: 0.1, roughness: 1, f0: 0, tooth: 0 }) - 1 });
      return;
    }
    const film = softSkin(skin, photo && !skin.wool), top = s.mesh.topCount ?? index.length;
    if (!film) return;
    // seen from above; the underside only dims what comes up through it. Loose fibres are too thin for a shadow worth seeing
    const shadow = skin.part === 'body';
    for (const under of shadow ? [false, true] : [false]) {
      const indices = paintedTriangles(film, uvs, index, under ? top : 0, under ? index.length - top : top);
      if (!indices.length) continue;
      materials.push({ color: [1, 1, 1], texture: tex(film.tex), transmit: 0, thicknessMm: 0.3, roughness: 0.6, f0: 0, tooth: 0, film: { crop: film.crop, shadow, under, loose: skin.wool ? WOOL_LOOSE : 0 }, ...(skin.metal === 'tinsel' ? { metal: 0.7 } : {}), ...(under ? {} : { skin: { texture: tex(film.skin!), relief: skin.wool ? 'soft' : 'whole', round: skin.part === 'fuzz' ? 1 : skin.wool ? WOOL_ROUND : 0 } }) });
      out.push({ ...mesh, indices, material: materials.length - 1 });
    }
  };

  /** The material of a sheet's front, for what is written on it. */
  const faces = new Map<string, number>();
  /** Ink on the sheets below number `n`, in the order it was written. */
  const inks = [...sc.inks].sort((a, b) => a.above - b.above);
  let inked = 0;
  const addInks = function* (n: number): Generator<void, void> {
    for (; inked < inks.length && inks[inked].above <= n; inked++) {
      const q = inks[inked], s = sc.sheets.find((x) => x.id === q.sheet), film = s && inkFilm(q, photo);
      if (film) yield* addFilm(s, film, q);
    }
  };

  const onPads = new Set(sc.solids.filter((x) => x.kind === 'foam').map((x) => x.id));
  for (const [n, s] of sc.sheets.entries()) {
    yield;
    yield* addInks(n);
    const m = s.material, first = out.length, of = s.kind === 'card' ? 'card' : (s.layerId ?? undefined);
    const tag = (): void => { for (let i = first; i < out.length; i++) out[i] = { ...out[i], layerId: of }; };
    if (o.films && m.decal) {
      const film = o.films.get(s.id);
      if (film) yield* addFilm(s, film);
      tag();
      continue;
    }
    if (s.kind === 'film') continue;
    if (row) yield* row.made(s);
    const look = yield* sheetMaterialsSteps(s, o, onPads.has(`${s.id}#foam`));
    const face = look.face;
    const add = (x: RtMaterial): number => materials.push(x) - 1;
    const printed: RtMaterial = face ? { ...look.front, color: [1, 1, 1], texture: tex(face) } : look.front;
    // ink sits on one side but dims light going either way
    const page = s.kind === 'card' ? o.otherSide : undefined, there = page && { color: page.color, texture: page.texture && tex(page.texture), uv: page.uv };
    const behind = (x: RtMaterial, o2: RtMaterial): RtMaterial => (x.transmit > 0 ? { ...x, behind: there ?? { color: o2.color, texture: o2.texture } } : x);
    const pic = s.kind === 'card' && face ? m.picture : null, broken = photo ? s.creases : undefined;
    // (the card's picture may be larger than the card: its creases are not)
    if (broken) printed.creases = { texture: tex(creaseTexture(broken)), core: broken.opened ? openedFibres(look.wall.color) : look.wall.color, ...(pic ? { uv: [-pic.offset[0] / pic.scale[0], 1 / pic.scale[0], -pic.offset[1] / pic.scale[1], 1 / pic.scale[1]] } : {}) };
    const front = add(behind(printed, look.back)), back = add(behind(look.back, printed)), wall = add(look.wall);
    faces.set(s.id, front);
    const ms = sheetMeshes(s);
    const uvs = pic ? ms[0].uvs!.map((u, i) => u * pic.scale[i & 1] + pic.offset[i & 1]) : ms[0].uvs;
    // (where the card's own skin was torn off there is no picture and no coating)
    const [skin, bare] = photo ? yield* withoutBandSteps(s, ms[0], sc.widthMm, sc.heightMm) : [ms[0], null];
    // (no sheen on char: it is as dull as soot)
    const fire = photo ? m.charred : undefined, char = fire ? add({ ...look.wall, transmit: 0, color: CHAR, matter: undefined, roughness: 1, f0: 0 }) : -1;
    for (const [face, is] of [[{ ...skin, uvs }, front], [{ ...ms[1], uvs }, back]] as const) {
      // (the marks lie a hair over the paper: past their edge its white was a thin line round the hole)
      const [pale, dark] = fire ? byFire(face, fire, FACE_MM, row?.parted) : [face, null];
      // (felt bent over a strand: only what is near its outline goes round to its cut side)
      const [near, within] = s.bentFace && is === front ? byEdge(pale, s.mesh.edgeMm, FELT_RIM_MM) : [pale, null];
      out.push({ ...near, material: is });
      if (within?.indices.length) out.push({ ...within, material: add({ ...materials[front], bentFace: true }) });
      if (dark?.indices.length) out.push({ ...dark, material: char });
    }
    const known = row?.rim(s.mesh), rim = known !== undefined ? known && { film: known.film, mesh: { ...ms[0], positions: known.positions, uvs: known.uvs, indices: known.indices } } : photo && m.burntEdge ? yield* edgeMarksSteps(ms[0], m.burntEdge, colourOn({ ...ms[0], uvs }, face, look.front.color), m.freshEdge) : null;
    if (rim) out.push({ ...rim.mesh, material: add({ color: [1, 1, 1], texture: tex(rim.film.tex), transmit: 0, thicknessMm: 0.01, roughness: 0.8, f0: 0, tooth: 0, film: { crop: rim.film.crop, shadow: false } }) });
    if (bare) out.push({ ...bare, material: add(barePaper(behind(look.front, look.back), look.back, v3(m.faceColor), look.wall.color, !!face)) });
    if (cracks && s.cracked) {
      // (where the print broke in a crumpled card the white of the paper shows; a sheet of one colour all through is only paler there)
      const xy = s.mesh.inkXY, at = Float32Array.from({ length: (ms[0].positions.length / 3) * 2 }, (_, i) => (xy ? (i & 1 ? -xy[i] : xy[i]) : ms[0].positions[3 * (i >> 1) + (i & 1)]) / (i & 1 ? sc.heightMm : sc.widthMm));
      const g = s.mesh.groups[0], indices = paintedTriangles(cracks, at, s.mesh.index, g.start, g.count);
      if (indices.length) out.push({ ...ms[0], positions: ms[0].positions.map((v, i) => (i % 3 === 2 ? v + FILM_STEP : v)), uvs: at, indices, material: add({ color: brokenColour(m), texture: tex(cracks.tex), transmit: 0, thicknessMm: 0.01, roughness: 0.8, f0: 0, tooth: 0, film: { crop: cracks.crop, shadow: false } }) });
    }
    const edge = photo ? yield* edgeOf(s, [sc.widthMm, sc.heightMm]) : null;
    // (where the cut side was made by the fire there is no break of the tool: the char is as it was)
    const whole = fire && edge?.broken ? yield* edgeOf(s, [sc.widthMm, sc.heightMm], true) : null;
    const side = edge?.side ?? ms[2], [plain] = fire ? byFire(side, fire, WALL_MM, row?.parted) : [side], burnt = fire ? byFire(whole?.side ?? side, fire, WALL_MM, row?.parted)[1] : null, left = (q: RtMesh): RtMesh => (fire ? singed(q, fire, row?.parted) : q);
    // (the cut side of felt is the same mat as its face, matter/pile.ts)
    if (plain.indices.length) out.push({ ...plain, material: photo && isFelt(m.paper.id) ? front : wall, part: 'side' });
    const own = s.kind === 'card' ? marked : null, over = own && overSide(plain, own.film, own.at);
    if (over) out.push({ ...over, material: add({ color: [1, 1, 1], texture: tex(own.film.tex), transmit: 0, thicknessMm: 0.01, roughness: 0.8, f0: 0, tooth: 0, film: { crop: own.film.crop, shadow: false } }) });
    // (fire browns a sheet right through: under a rim that has curled up one sees its back. A page has its own marks there)
    const under = own && fire && !o.otherSide && overSide(byFire(ms[1], fire, THROUGH_MM)[1], own.film, own.at);
    if (under) out.push({ ...under, material: add({ color: [1, 1, 1], texture: tex(own.film.tex), transmit: 0, thicknessMm: 0.01, roughness: 0.8, f0: 0, tooth: 0, film: { crop: own.film.crop, shadow: false } }) });
    if (burnt?.indices.length) out.push({ ...burnt, material: char });
    if (photo && o.felt?.has(s.layerId ?? '')) {
      // (the few loose ones on top of the mat and out past its outline, of the dye the mat has: the mat itself is the material, matter/table.ts 'felted')
      const hairs = feltHairs(skin, hashSeed(s.id));
      // (by its core: a sheet with nothing printed on it is named by its paper's usual colour, red, whatever colour the piece was given)
      if (hairs.indices.length) out.push({ ...hairs, material: add({ color: hairColour(v3(m.coreColor)), transmit: 0.5, thicknessMm: FIBRE_MM, roughness: 0.9, f0: 0.001, tooth: 0 }) });
    }
    if (edge?.felt) out.push({ ...left(edge.felt), material: add({ ...look.wall, thicknessMm: FIBRE_MM, color: feltColour(paleFibres(look.wall.color, 0.07)) }) });
    if (edge?.broken) out.push({ ...left(edge.broken), material: add({ ...look.wall, thicknessMm: FIBRE_MM, color: feltColour(paleFibres(look.wall.color, 0.07)) }) });
    if (edge?.ripped) out.push({ ...left(edge.ripped), material: add({ ...look.wall, thicknessMm: FIBRE_MM, color: feltColour(paleFibres(look.wall.color)) }) });
    if (edge?.hairs) out.push({ ...(own ? unmarked(left(edge.hairs), own.film, own.at) : left(edge.hairs)), material: add({ ...look.wall, thicknessMm: FIBRE_MM, ...(m.cut === 'torn' ? { color: feltColour(paleFibres(look.wall.color)) } : {}) }) });
    tag();
  }
  yield;
  yield* addInks(Infinity);
  // (hot glue that knows its own threads: not the live view's as well)
  const spun = new Set(photo ? sc.solids.flatMap((s) => (isGlueMesh(s.mesh) && s.mesh.look !== 'thread' && s.mesh.strands?.length ? [s.layerId] : [])) : []);
  let bodies = out.length, whose: string | null | undefined;
  /** All bodies made since the last time are of that layer. */
  const named = (next?: string | null): void => { if (whose) for (let i = bodies; i < out.length; i++) out[i].body = whose; bodies = out.length; whose = next; };
  for (const s of sc.solids) {
    named(s.layerId);
    yield;
    if (spun.has(s.layerId) && isGlueMesh(s.mesh) && s.mesh.look === 'thread') continue;
    if (s.skin && s.mesh.uv) {
      const own = yarns.get(s)?.look;
      if (own) yield* fibresReady(own);
      addCraft(s, s.skin, s.mesh.uv);
      continue;
    }
    if (s.stem) {
      // (the same dyed nylon as one that lies flat; its hairs are seen from all sides)
      const c = v3(s.color), { part, tinsel } = s.stem, at = down(s.mesh.position), wire = part === 'wire';
      const m = pipeMatter(tinsel ? c : pileOf(c, 1.7), tinsel, true)[part === 'hairs' ? 1 : 0];
      // (film as thick as a pom-pom's: with its two faces any closer it mirrored its own other side, and was black)
      // (they stand free: the lamp is behind half of those one sees, and shines through them)
      if (!tinsel) m.transmit = part === 'hairs' ? (s.stem.lit ? LIT_RIM.through : 0.48) : 0.36;
      if (s.stem.lit) m.color = m.color.map((v) => Math.min(0.93, v * LIT_RIM.paler + LIT_RIM.white)) as V3;
      if (wire) out.push({ positions: at, normals: down(s.mesh.normal), uvs: new Float32Array((at.length / 3) * 2), indices: s.mesh.index, material: materials.push(pipeWire(tinsel)) - 1 });
      else { const two = bothSides(at, s.mesh.index, tinsel ? 0.008 : 0.003); out.push({ ...two, uvs: new Float32Array((two.positions.length / 3) * 2), material: materials.push(m) - 1 }); }
      continue;
    }
    if (s.strand) {
      if (s.strand.part === 'hairs' && s.strand.soft) continue; // (small cards: only 3D paper's own look makes fibres of them)
      // (the live view: the round strand of 3D paper, three/scene3d/strand.ts. In a photo it is made anew with all its fibres, layYarn)
      const c = v3(s.color), hairs = s.strand.part === 'hairs', f = s.strand.cotton ? cordFibres(Math.max(...c)) : { ...yarnFibres(Math.max(...c), s.strand.soft), dim: 1 }, k = hairs ? f.dim : f.dim / f.mean, fold = (v: number): number => Math.abs((((v % 2) + 3) % 2) - 1);
      const m = materials.push({ color: [c[0] * k, c[1] * k, c[2] * k], ...(hairs ? { transmit: 0.45 } : { texture: tex(f.tex), transmit: 0 }), thicknessMm: 0.3, roughness: 1, f0: 0.02, tooth: 0 }) - 1, at = down(s.mesh.position);
      if (!hairs) out.push({ positions: at, normals: down(s.mesh.normal), uvs: s.mesh.uv!.map(fold), indices: s.mesh.index, material: m });
      else { const two = bothSides(at, s.mesh.index, 0.003); out.push({ ...two, uvs: new Float32Array((two.positions.length / 3) * 2), material: m }); }
      continue;
    }
    if (s.pom) {
      out.push(...(yield* pomMeshesSteps(s, down(s.mesh.position), down(s.mesh.normal), (m) => materials.push(m) - 1)));
      continue;
    }
    const glue = isGlueMesh(s.mesh) ? s.mesh : null;
    // (threads drawn out of the glue of a piece: the bead's own clear matter, not a white solid)
    if (photo && glue?.drawn && glue.strands) {
      const its = { ...glue, look: 'hot' as const };
      if (glue.strands.length) out.push(threadMesh(glue.strands.map((p) => ({ pts: p.map(([x, y, ...rest]) => [x, -y, ...rest]) })), { x0: 0, y0: 0, z0: 0 }, materials.push({ transmit: 0, thicknessMm: 0.3, tooth: 0, roughness: 0.05, f0: ((s.ior - 1) / (s.ior + 1)) ** 2, color: v3(s.color), ...glueMaterial(its, v3(s.color), s.opacity, 0.2), matter: 'glue-hot' }) - 1));
      continue;
    }
    const base = { transmit: 0, thicknessMm: 0.3, tooth: 0, roughness: glue ? s.roughness ** 2 : Math.max(0.05, s.roughness), f0: ((s.ior - 1) / (s.ior + 1)) ** 2 };
    materials.push({ ...base, color: v3(s.color), opacity: s.opacity, ...(glue && { ...glueMaterial(glue, v3(s.color), s.opacity, s.roughness), matter: glue.set && glue.look === 'hot' ? (glue.foot === undefined ? 'glue-hot-set' as const : glue.shade ? 'glue-hot-shade' as const : 'glue-hot-foot' as const) : glue.look === 'pva' && beside.has(s) ? 'glue-seep' as const : glue.film && glue.look === 'pva' ? 'glue-film' as const : glueMatter(glue.look, s.roughness > DULL_GLUE) }) });
    // (what a point of glue needs to know: glueUvs)
    const body: RtMesh = { positions: down(s.mesh.position), normals: down(s.mesh.normal), uvs: glue ? glueUvs(glue) : undefined, indices: s.mesh.index, material: materials.length - 1 };
    const is = photo && glue ? materials[body.material].matter : undefined, dried = beads.get(s);
    const bead = dried ? { ...dried, material: body.material } : is === 'glue-smear' ? brushedOut(body, glue!.topCount) : body;
    // (the uv of glitter glue has no thickness to raise)
    out.push(is === 'glue-glitter' ? { ...bead, uvs: body.uvs } : bead);
    if (is !== 'glue-hot' && is !== 'glue-hot-set' && is !== 'glue-hot-foot' && is !== 'glue-hot-shade') continue;
    if (glue!.strands?.length) out.push(threadMesh(glue!.strands.map((p) => ({ pts: p.map(([x, y, ...rest]) => [x, -y, ...rest]) })), { x0: 0, y0: 0, z0: 0 }, glue!.set ? materials.push({ ...materials[body.material], matter: 'glue-hot' }) - 1 : body.material)); // (threads keep their own, approved look: a set bead's ripples are not theirs)
    if (glue!.bubbles?.length) out.push(bubbleMesh(glue!.bubbles.map(([x, y, z, r]) => [x, -y, z, r]), materials.push({ ...materials[body.material], matter: 'glue-air' }) - 1));
  }

  named();
  // (a trace of dust, where it would come to lie: matter/dust.ts)
  if (photo && o.dust) for (const d of yield* dustSteps(sc, o.dust, o.dustSeed ?? o.seed)) out.push({ ...d.mesh, material: materials.push(d.material) - 1, layerId: 'card' });

  const rigLights: RtRigLight[] = sc.lights
    .filter((l) => luminance(v3(l.color)) > 1e-5)
    .map((l) => ({ position: l.position ? v3(l.position, true) : null, direction: v3(l.direction, true), color: v3(l.color), radius: l.radius, falloff: l.falloff }));
  return { meshes: out, materials, textures, lights: [], rigLights, env: roomRadiance(sc.ambientSh), room: o.room, exposure: 1, view: o.view, cameraHeightMm: 0, seed: o.seed };
}
