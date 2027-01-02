/** What a sheet of the 3D scene is made of, for the tracer: its three materials and the picture printed on its face. */
import { finish } from '../util/steps';
import { hash01 } from '../render/util';
import { fbm2D } from '../geometry/noise';
import { meanColor } from '../build/pieceColour';
import { gainOf, getPaperSurface, isOpaqueSheet, paleness, whiteness } from '../model/papers';
import { resolvePrintMode } from '../render/Renderer';
import { paperSpot } from '../render/paperGrainAngle';
import { mulberry32 } from '../three/material/noise';
import { paperPbr, type PaperPbr } from '../three/material/params';
import { TAPE_T } from '../model/transmission';
import type { TapeKind } from '../model/types';
import { TOOTH_CELLS } from '../three/material/textures';
import type { Sheet3D } from '../three/scene3d';
import { backPage } from './matter/backPage';
import { looseOf, natureOf, whiteOf } from '../model/pulp';
import { ageOf } from './matter/age';
import { BOARD_FLECKS, cutPale, dyedOf, flecksOf } from '../model/measuredPaper';
import { dabsOf, marksOf, traced, yDown } from './matter/nature';
import { matterOf } from './matter/table';
import { paperDetailOf, withOwn } from './paper';
import { BARE, dec, enc, paintFace, paleFibres, tornBand, type FacePlan } from './shape/face';
import type { RtMaterial, RtPrint, RtTexture, V3 } from './scene';
import { FOIL_CRUMPLE } from '../sheet/foilRelief';
import { smoothedFolds, smoothedOf } from './smoothed';

export { BARE, paleFibres, tornBand };

const v3 = (a: readonly number[]): V3 => [a[0], a[1], a[2]];
/** How much of a foil is mirror (the rest keeps a facet that looks into a dark corner from going black), and how much deeper its crumples
 * are drawn than in the 3D paper mode: the eye looks straight down with parallel rays, so only the crumples tell the facets apart. */
const FOIL_METAL = 0.93;

/** Glitter chips are partly mirror: the paper type's own metallic share. */
const GLITTER_METAL = 0.65;

/** No two pieces are quite the same shade: the one this piece has in 3D paper (three/material/index.ts pShade), times its colour. */
function shadeOf(paper: Sheet3D['material']['paper'], seed: number, pale: number, lum: number): number {
  const r = mulberry32(seed >>> 0);
  for (let k = 0; k < 4; k++) r(); // (there these four place the pattern)
  return 1 + (r() - 0.5) * 0.036 * gainOf(getPaperSurface(paper.id), lum, pale) * (1 - whiteness(pale));
}

/** x0, y0, x1, y1 of a sheet, mm, as the tracer sees it. */
function boxOf(s: Sheet3D): [number, number, number, number] {
  const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity], P = s.mesh.position;
  for (let i = 0; i < P.length; i += 3) (b[0] = Math.min(b[0], P[i])), (b[1] = Math.min(b[1], P[i + 1])), (b[2] = Math.max(b[2], P[i])), (b[3] = Math.max(b[3], P[i + 1]));
  return b;
}

/** Which way a sheet's grain runs on the table: its mesh carries mm along the grain (three/scene3d/types.ts paperMm). */
export function grainOf(mesh: Pick<Sheet3D['mesh'], 'position' | 'paperMm' | 'edgeMm'>): number {
  const P = mesh.position, S = mesh.paperMm, n = P.length / 3;
  // (fibres that stick out of a tear lie as they like: three/scene3d/fringe.ts)
  const inside = (i: number): boolean => mesh.edgeMm[i] > 0;
  let far = 0, side = 0, most = 0;
  for (let i = 1; i < n; i++) { const d = Math.hypot(P[3 * i] - P[0], P[3 * i + 1] - P[1]); if (d > most && inside(i)) (most = d), (far = i); }
  const ax = P[3 * far] - P[0], ay = P[3 * far + 1] - P[1];
  let det = 0;
  for (let i = 1; i < n; i++) { const d = ax * (P[3 * i + 1] - P[1]) - ay * (P[3 * i] - P[0]); if (Math.abs(d) > Math.abs(det) && inside(i)) (det = d), (side = i); }
  if (!det) return 0;
  const bx = P[3 * side] - P[0], by = P[3 * side + 1] - P[1], a = S[2 * far] - S[0], b = S[2 * side] - S[0];
  return Math.atan2((ax * b - bx * a) / det, (a * by - b * ay) / det);
}

/** Photo quality: light that gets through a sheet of copy paper (80 g), one way. Over black it is 90 to 92 % as light as over a pile of itself (its opacity), which makes 0.15 to 0.17. */
const COPY_T = 0.17;
const wideOf = (b: readonly number[]): number => Math.min(b[2] - b[0], b[3] - b[1]);
/** Smaller pieces get no pencil line: in the strokes of a letter two of them run side by side and look like a pattern. */
const TRACED_MM = 22;

const faces = new WeakMap<object, { key: string; tex: RtTexture }>();

/** What the picture of a sheet's face is painted from (shape/face.ts), and what it is known by. Null = plain paper colour. */
export function facePlan(s: Sheet3D, print: Pick<PaperPbr, 'print' | 'inkFloor'>, photo = false, shade = 1, pencil = false): { of: object; key: string; plan: FacePlan } | null {
  const m = s.material;
  if (!m.albedo) return null;
  const silhouette = s.piece ? resolvePrintMode(s.piece.look.paper, m.paper) === 'silhouette' : false;
  const page = photo && !m.backUp ? { paper: { id: m.paper.id, showThrough: m.paper.showThrough }, thicknessMm: m.thicknessMm, spot: s.piece ? paperSpot(s.layerId!, s.piece.key) : [0, 0] as [number, number], through: s.piece?.look.paper.showThrough } : null;
  const shows = page && backPage(page.paper, page.thicknessMm, page.spot, page.through) ? page : null;
  const key = [s.materialVersion, s.piece?.look.cut?.marginFill, m.mmPerTexel, m.tornBandMm, m.coreColor, m.backUp, silhouette, photo, shows ? m.thicknessMm : 0, shade, pencil].join('|');
  const fill = s.piece?.look.cut?.marginFill, flat = silhouette || m.backUp;
  return {
    of: m.albedo, key,
    plan: {
      width: m.albedo.width, height: m.albedo.height, data: m.albedo.data, fields: m.fields?.data ?? null, mmPerTexel: m.mmPerTexel, tornBandMm: m.tornBandMm, torn: m.cut === 'torn', seed: m.seed,
      core: v3(m.coreColor), sheet: v3(m.faceColor), plain: flat ? v3(m.backUp ? m.backColor : m.faceColor) : null, inkFloor: !flat && print.print !== 'none' ? print.inkFloor : null,
      // (alpha = the drawn shape. A tear wanders outside it, and with no margin fill the print goes on there: so does its ink)
      // (of a coat that split the alpha is the coat: all of it is printed, and where it is gone the core is bare)
      runs: ((fill === 'source' || fill === 'subject') && !s.piece!.look.paper.clearFilm) || !!s.piece?.split, split: !!s.piece?.split && !flat, page: shows, shade, photo, pencil,
    },
  };
}
/** The picture painted for this plan before, or `tex`, which is kept as that. */
export const faceKept = (p: { of: object; key: string }, tex?: RtTexture): RtTexture | null => {
  if (tex) return faces.set(p.of, { key: p.key, tex }), tex;
  const hit = faces.get(p.of);
  return hit?.key === p.key ? hit.tex : null;
};
function* faceOf(p: NonNullable<ReturnType<typeof facePlan>>): Generator<void, RtTexture | null> {
  return faceKept(p) ?? faceKept(p, yield* paintFace(p.plan));
}

/** The print on a face, for the shader: dots, toner and ink in the fibres (faceTexture holds the continuous tone). */
export function printOf(p: PaperPbr, sheet: V3, more?: Pick<RtPrint, 'riso' | 'place'>): RtPrint | undefined {
  if (p.print === 'none') return undefined;
  const kind = p.print === 'photocopy' ? 'photocopy' : p.print === 'ink' ? 'ink' : 'screen';
  return { kind, absorption: p.inkAbsorption, floor: p.inkFloor, cellMm: 25.4 / p.lpi, dotGain: p.dotGain, sheet, ...more };
}

export interface SheetLook {
  front: RtMaterial;
  back: RtMaterial;
  wall: RtMaterial;
  /** Colour of the front as pixels (it replaces front.color), or null. */
  face: RtTexture | null;
}

/** What is left on a stiff print of the slopes of crumpled paper: enough that what it mirrors is not ruled. */
const STIFF_CRUMPLE = 0.15;
/**
 * A print's coat in a photo. The coat takes all of the mirrored share (a height near zero): what was left to the broad lobe of the
 * sheet under it lay over the whole print as an even grey film. What it mirrors, and so where it shines, is one patch (matter/gleam.ts).
 */
const PRINT_SIGMA_UM = 0.001, PRINT_ALPHA = 0.06;

/**
 * The coat of a glossy print by who made it: a clumsy hand's print lies less flat on its glue (what it mirrors wavers more), and has been
 * held by the face now and then (Daycare: most prints; Kindergarten: fewer than half; from Weekend crafter on: none).
 */
export function printCoat(wave: number, skill: number, seed: number): { waveSlope: number; smudge?: number } {
  const clumsy = Math.max(0, 1 - skill), held = hash01(seed, 'finger') < 1.6 * (0.5 - skill);
  return { waveSlope: wave * (0.2 + 0.6 * clumsy), ...(held ? { smudge: 0.6 + 0.4 * clumsy } : {}) };
}

const onSheets = new WeakMap<RtTexture, { key: string; tex: RtTexture }>();

/** The card's own picture as ink on its sheet, as a piece's picture is (faceTexture): through the paper's colour, and black never quite black. */
function onSheet(pic: RtTexture, paper: V3, floor: number): RtTexture {
  const key = [...paper, floor].join('|'), hit = onSheets.get(pic);
  if (hit && hit.key === key) return hit.tex;
  const out = new Uint8Array(pic.data), lut = paper.map((c) => Uint8Array.from({ length: 256 }, (_, v) => enc(c * (floor + (1 - floor) * dec(v)))));
  for (let i = 0; i < out.length; i += 4) (out[i] = lut[0][out[i]]), (out[i + 1] = lut[1][out[i + 1]]), (out[i + 2] = lut[2][out[i + 2]]);
  const tex = { width: pic.width, height: pic.height, data: out };
  onSheets.set(pic, { key, tex });
  return tex;
}

/** What more than one part of a sheet's look goes by. */
function basicsOf(s: Sheet3D, o: LookOf) {
  const m = s.material;
  const print = s.piece ? resolvePrintMode(s.piece.look.paper, m.paper) : undefined;
  // (the screen the user chose: as three/material/fromSheet.ts)
  const lpi = s.piece?.look.paper.halftoneLpi || undefined;
  // (a piece without a print is cut from paper of its own colour: its clouds and pale fibres are those of a sheet dyed like that)
  const own = s.piece && !m.backUp && m.foil !== 'back' && (print === 'none' || print === 'silhouette') ? (print === 'none' && s.piece.albedo ? meanColor(s.piece) : v3(m.faceColor)) : undefined;
  const pale = own && paleness(...own), lum = own && 0.2126 * own[0] + 0.7152 * own[1] + 0.0722 * own[2];
  const shade = own ? shadeOf(m.paper, m.seed, pale!, lum!) : 1;
  // what this sheet is like, and what happened to it (a card seen from above is one sheet: its front and what is glued to it do not share marks)
  const sheet = own ?? (s.kind === 'card' ? v3(m.faceColor) : v3(m.backUp ? m.backColor : m.coreColor));
  const nature = o.quality === 'photo' && o.card !== undefined && !o.perfect ? natureOf(o.card, m.paper.id, sheet) : undefined;
  return { print, lpi, own, pale, lum, shade, sheet, nature };
}
/** The picture of its face as a plan (facePlan); null: it has none of its own (the card's own picture, where it has one, is another's). */
export function faceAsk(s: Sheet3D, o: LookOf): ReturnType<typeof facePlan> {
  const m = s.material, photo = o.quality === 'photo';
  if (s.kind === 'tape' || (s.kind === 'card' && !m.marked)) return null;
  const { print, lpi, own, shade, nature } = basicsOf(s, o), ink = paperPbr(m.paper, m.backUp ? 'back' : 'front', { print, lpi });
  if (s.kind === 'card') return facePlan(s, { ...ink, print: 'none' }, photo);
  return facePlan(s, ink, photo, shade, !!nature && !!own && !(m.tornBandMm > 0) && wideOf(boxOf(s)) > TRACED_MM && !o.drawnRemains && traced(m.seed, o.wear ?? 0));
}
/** How much of the surface sheen a colour (linear) is given: all of it on dark paper, none on paper light enough to drown it. */
export function darkSheen(c: readonly number[]): number {
  const t = Math.min(1, Math.max(0, (0.1 - (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])) / 0.08));
  return t * t * (3 - 2 * t);
}

/** Of the slow clouds of a sheet, what a measured coloured one keeps (3 to 10 mm: real 0.5 to 1.5 %). */
const MEASURED_CLOUDS = 0.25;
type LookOf = { cardPicture?: RtTexture | null; /** The darkest a print on the card's picture gets, of its paper (cards with the mark printedAs); absent: the picture as it is. */ cardInk?: number; tape?: ReadonlyMap<string, string>; quality?: 'live' | 'photo'; card?: string; wear?: number; perfect?: boolean; bent?: number; aged?: number; wrinkled?: number; mirrors?: 1 | 2 | 3; sheen?: boolean; fibred?: boolean; /** Coloured paper as measured (mark measuredAs). */ measured?: 1 | 2 | 3 | 4; /** ... with measuredAs 3: the pale flecks of bright sheets as plain as measured. */ flecksFull?: boolean; /** ... with measuredAs 4 (measuredPaper.ts dyedOf). */ dyed?: boolean; /** The card's pencil remains are in the pieces' pictures already (mark tracedAs): none is added here. */ drawnRemains?: boolean };
export const sheetMaterials = (s: Sheet3D, o: LookOf, onPads = false): SheetLook => finish(sheetMaterialsSteps(s, o, onPads));
/** sheetMaterials() in small parts. */
export function* sheetMaterialsSteps(s: Sheet3D, o: LookOf, onPads = false): Generator<void, SheetLook> {
  const m = s.material;
  // light from under a raised piece, blocked where a foam pad is, would draw the pads on its face: opaque paper lets none through
  const dense = onPads && isOpaqueSheet(m.paper, m.thicknessMm);
  if (s.kind === 'tape') {
    const t = TAPE_T[(o.tape?.get(s.layerId ?? '') ?? 'masking') as TapeKind] ?? 0.4;
    const crepe = paperPbr({ ...m.paper, fiberStrength: 0.3 });
    const tape: RtMaterial = { color: v3(m.faceColor), transmit: t, thicknessMm: m.thicknessMm, roughness: Math.max(0.1, 0.6 - 0.6 * m.gloss), f0: 0.04, tooth: 0, netColor: true, paper: m.gloss > 0.3 ? undefined : paperDetailOf(crepe, m.seed) };
    return { front: tape, back: tape, wall: tape, face: null };
  }
  const { print, lpi, own, pale, lum, shade, sheet, nature } = basicsOf(s, o);
  // a glossy print is stiff and sealed: it takes no creases, dents or wear of its own (it curls as one sheet). Crumpled by the Wrinkles slider it does.
  const glossy = !!s.piece?.look.cut && m.paper.id === 'glossy-photo' && !m.backUp, stiff = glossy && (s.piece?.look.paper.wrinkle ?? 0) < 0.15;
  const marks = stiff ? undefined : nature && marksOf(m.seed, boxOf(s), o.wear ?? 0, s.kind === 'card', own || s.kind === 'card' ? 1 - whiteness(paleness(...sheet)) : 0, o.bent).map(yDown);
  const white = nature && whiteOf(m.paper.id, sheet, m.seed), dabs = white ? dabsOf(s.piece?.look.glue.type, m.thicknessMm, m.seed) : 0;
  const much = s.kind === 'card' ? o.aged : s.piece?.look.paper.aging;
  // (stains run the way the sheet ran through the machine: the same in both, though only a photo shows the pulp itself)
  const age = much ? ageOf(much, boxOf(s), o.card !== undefined && !o.perfect ? (nature ?? natureOf(o.card, m.paper.id, sheet))?.turn : 0) : undefined;
  const old = s.kind === 'card' ? o.wrinkled : s.piece?.look.paper.wrinkle, smoothed = m.folds ? smoothedFolds(m.folds) : old && !stiff ? smoothedOf(old, boxOf(s), m.seed) : undefined;
  const surface = (side: 'front' | 'back' | 'wall'): Omit<RtMaterial, 'color'> => {
    const p = paperPbr(m.gloss === m.paper.gloss ? m.paper : { ...m.paper, gloss: m.gloss }, side, { thicknessMm: m.thicknessMm, print, lpi, ...(side === 'front' ? { pale, lum } : {}) });
    const coated = p.coatSigmaUm > 0;
    const paper = side === 'wall' ? undefined : withOwn(paperDetailOf(p, m.seed), m.paper.id, p, side === 'back' ? v3(m.backColor) : own ?? v3(m.faceColor), () => grainOf(s.mesh));
    if (paper && p.metalness > 0) paper.crumple.slope *= FOIL_CRUMPLE;
    if (paper && p.metalness > 0 && m.lain && o.quality === 'photo') (paper.lain = m.lain), (paper.darkFlecks = 0);
    if (paper && stiff && side === 'front') paper.crumple.slope *= STIFF_CRUMPLE;
    if (paper && nature) (paper.nature = o.fibred ? { ...nature, loose: looseOf(o.card!, m.paper.id, sheet) } : nature), (paper.white = white && { ...white, dabs: side === 'front' ? dabs : 0 }), side === 'front' && (paper.marks = marks);
    // (measured coloured paper: a fine even grain in place of the streaked, uneven one, and its flecks by its colour)
    const even = !!o.measured && o.quality === 'photo' && !!paper && m.paper.id === 'construction';
    const board = !!o.measured && o.quality === 'photo' && !!paper && m.paper.id === 'greyboard';
    if (board) { delete paper.own; paper.tooth = { ...paper.tooth, slope: 0 }; }
    const soft = o.dyed && o.quality === 'photo' && paper ? dyedOf(sheet, m.paper.id) : null;
    if (soft && !even) { paper!.flecks = soft; paper!.darkFlecks = 0; if (paper!.nature) paper!.nature = { ...paper!.nature, loose: 0 }; }
    if (even || board) {
      paper.flecks = soft ?? (board ? BOARD_FLECKS : { ...flecksOf(sheet, o.measured === 1), ...(o.flecksFull ? { full: true as const } : {}) });
      paper.darkFlecks = 0;
      // (dark paper shows every unevenness of its dye many times over: a dark sheet takes it less)
      const dark = Math.min(1, Math.max(0.3, (0.2126 * sheet[0] + 0.7152 * sheet[1] + 0.0722 * sheet[2]) / 0.45));
      if (paper.nature) paper.nature = { ...paper.nature, loose: 0, grain: (paper.nature.grain ?? 1) * paper.flecks.rough, floc: paper.nature.floc * MEASURED_CLOUDS * dark, dye: (paper.nature.dye ?? 1) * dark * dark, clouds: (paper.nature.clouds ?? 1) * MEASURED_CLOUDS };
    }
    // (matte paper sends back some of the lamp off its surface whatever it was dyed: on dark paper that is most of what is seen towards the lamp)
    const greyed = o.sheen && o.quality === 'photo' && side !== 'wall' && !coated && !(p.metalness > 0) ? darkSheen(own ?? v3(m.faceColor)) : 0;
    return {
      thicknessMm: m.thicknessMm, tooth: 0, metal: p.metalness * FOIL_METAL,
      // as in three/material/index.ts: a glossy coating's sheen is not part of the paper's colour
      netColor: !(coated && p.coatSigmaUm < 0.3) && !greyed,
      ...(greyed ? { sheen: greyed } : {}),
      roughness: p.roughness ** 2,
      f0: 0.04 * p.specular,
      coat: coated ? { sigmaUm: p.coatSigmaUm, alpha: p.coatRoughness ** 2, peelSlope: p.peelSlope, peelTileMm: TOOTH_CELLS * p.peelMm, waveSlope: p.waveSlope, ...(glossy && side === 'front' && o.quality === 'photo' ? { ...printCoat(p.waveSlope, s.piece!.look.cut.skill, m.seed), sigmaUm: PRINT_SIGMA_UM, alpha: PRINT_ALPHA, peelSlope: p.peelSlope * 0.2 } : {}) } : undefined,
      flakeMm: p.flakeMm,
      ...(p.flakeMm > 0 ? { metal: GLITTER_METAL } : {}),
      ...(o.mirrors && o.quality === 'photo' && paper && p.metalness > 0 && !(p.flakeMm > 0) ? { mirrors: o.mirrors } : {}),
      transmit: side === 'wall' || dense ? 0 : o.quality === 'photo' && m.paper.id === 'printer' ? Math.max(p.transmittance, COPY_T) : p.transmittance,
      matter: even ? 'evened' : board ? 'board' : matterOf(m.paper.id, side),
      ...(age ? { age } : {}),
      ...(smoothed && side !== 'wall' ? { smoothed } : {}),
      paper,
    };
  };
  const up = m.backUp ? 'back' : 'front';
  const upPbr = paperPbr(m.paper, up, { print, lpi });
  // (a creased card of one colour has a picture of its own, the broken fibres: its colour is the paper's already, no ink on top of it)
  const picture = o.cardPicture && o.cardInk !== undefined ? onSheet(o.cardPicture, v3(m.faceColor), o.cardInk) : o.cardPicture;
  const wanted = s.kind === 'card' && picture ? null : faceAsk(s, o), face = s.kind === 'card' && picture ? picture : wanted && (yield* faceOf(wanted));
  // (a silhouette and a back side are plain paper; the card's own picture is shown as it is)
  const printed = s.kind !== 'card' && face && !m.backUp && print !== 'silhouette' ? printOf(upPbr, v3(m.faceColor), {
    riso: print === 'riso' || undefined,
    place: o.quality === 'photo' && s.piece && m.albedo ? [m.albedo.width * m.mmPerTexel, m.albedo.height * m.mmPerTexel, ...paperSpot(s.layerId!, s.piece.key)] : undefined,
  }) : undefined;
  // (a bit of foil folded over: bare metal, which mirrors the room and has its creases as its face does. As a dull metal without them it was a scrap of tan paper)
  if (m.foil === 'back') {
    const bare: RtMaterial = { ...surface(up), color: v3(m.faceColor) };
    return { front: bare, back: bare, wall: { ...bare, thicknessMm: 0.1, paper: undefined }, face: null };
  }
  return {
    front: { ...surface(up), color: v3(m.faceColor), print: printed },
    back: { ...surface(m.backUp ? 'front' : 'back'), color: v3(m.backColor) },
    // (foil is metal right through: its side is a thin line that catches the light, not a white one)
    wall: m.foil ? { ...surface(up), thicknessMm: 0.1, color: v3(m.coreColor), paper: undefined } : { ...surface('wall'), thicknessMm: 0.1, color: o.dyed && o.quality === 'photo' && dyedOf(sheet, m.paper.id) ? cutPale(v3(m.coreColor)) : v3(m.coreColor) },
    face,
  };
}
