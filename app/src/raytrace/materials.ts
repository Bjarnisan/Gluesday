/** What a sheet of the 3D scene is made of, for the tracer: its three materials and the picture printed on its face. */
import { finish } from '../util/steps';
import { TORN_LINE_BIAS } from '../build/rasterize';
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
import { dabsOf, marksOf, pencilAt, traced, yDown } from './matter/nature';
import { matterOf } from './matter/table';
import { paperDetailOf, withOwn } from './paper';
import type { RtMaterial, RtPrint, RtTexture, V3 } from './scene';
import { FOIL_CRUMPLE } from '../sheet/foilRelief';
import { smoothedFolds, smoothedOf } from './smoothed';
import { coreTone, frayed, hazy } from './shape/tear';

const v3 = (a: readonly number[]): V3 => [a[0], a[1], a[2]];
const decoded = (v: number): number => (v <= 10.31 ? v / 3294.6 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));
const encoded = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));
/**
 * Both are asked several times for every texel of every face, and a power is slow. A byte is looked up. Of light, a stretch of 1/STRETCHES in which
 * every value gives the same byte knows it; where the byte changes on the way (-1) it is worked out. So both say what they said, to the last bit.
 */
const STRETCHES = 1 << 15, bytes = Float64Array.from({ length: 256 }, (_, v) => decoded(v));
let light: Int16Array | null = null;
const lights = (): Int16Array => (light ??= Int16Array.from({ length: STRETCHES }, (_, i) => { const a = encoded((i / STRETCHES) * (1 - 1e-9)), b = encoded(((i + 1) / STRETCHES) * (1 + 1e-9)); return a === b ? a : -1; }));
const dec = (v: number): number => { const b = v & 255; return b === v ? bytes[b] : decoded(v); };
const enc = (v: number): number => {
  if (!(v >= 0 && v < 1)) return encoded(v);
  const b = (light ?? lights())[(v * STRETCHES) | 0];
  return b >= 0 ? b : encoded(v);
};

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

const step3 = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Alpha of a face where the printed skin is torn off (photo quality): no coating there. */
export const BARE = 128;
/**
 * Loose fibres of dyed paper, linear: the same colour, about 15 % lighter, with a trace of white (measured on references/03
 * rainbow-dyed-through: hue kept, 0.01 to 0.03 of white). white: 0.04 for single fibres that stand up, 0.02 for the band they grow on.
 */
export const paleFibres = (c: readonly number[], white = 0.04): V3 => [0, 1, 2].map((i) => Math.min(0.92, 1.15 * c[i] + white * (1 - c[i]))) as V3;
/**
 * Photo quality: a texel of the torn band, linear. The build knows where the printed skin ends (cut/tornLine.ts): wide on one side of
 * a tear and nearly gone on the other. e, front: mm to the outline and to the end of that skin, inside positive. back: 1 = here the
 * back came away instead, and the print runs to the edge. dyed: the paper has one colour through and through, and is only paler there,
 * since loose fibres scatter more; else its core shows. haze: over how many mm to both sides of its end the print fades. Returns the share of the texel that is bare.
 */
export function tornBand(col: V3, core: V3, e: number, front: number, back: number, dyed: boolean, haze = 0.05): number {
  if (dyed) {
    const pale = paleFibres(col, 0.02), k = (1 - step3(-0.04, 0.04, front)) * (1 - back) * (0.75 + 0.25 * Math.min(1, Math.max(0, -front / Math.max(e - front, 0.05))));
    for (let c = 0; c < 3; c++) col[c] += (pale[c] - col[c]) * k;
    return front < 0 ? 1 - back : 0;
  }
  const k = (1 - step3(-haze, haze, front)) * (1 - back);
  for (let c = 0; c < 3; c++) col[c] += (core[c] - col[c]) * k;
  return k;
}

/** The printed face of a piece: its print, the bare core along a torn edge, dark slits (and creases, but for a photo). Null = plain paper colour. */
function* faceTexture(s: Sheet3D, pbr: PaperPbr, photo = false, shade = 1, pencil = false): Generator<void, RtTexture | null> {
  const m = s.material;
  if (!m.albedo) return null;
  const silhouette = s.piece ? resolvePrintMode(s.piece.look.paper, m.paper) === 'silhouette' : false;
  const page = photo && !m.backUp ? backPage(m.paper, m.thicknessMm, s.piece ? paperSpot(s.layerId!, s.piece.key) : [0, 0], s.piece?.look.paper.showThrough) : null;
  const key = [s.materialVersion, s.piece?.look.cut?.marginFill, m.mmPerTexel, m.tornBandMm, m.coreColor, m.backUp, silhouette, photo, page ? m.thicknessMm : 0, shade, pencil].join('|');
  const hit = faces.get(m.albedo);
  if (hit && hit.key === key) return hit.tex;
  const { width, height, data } = m.albedo;
  const out = new Uint8Array(data.length);
  out.set(data);
  const f = m.fields?.data;
  const core = m.coreColor.map(enc), plain = (m.backUp ? m.backColor : m.faceColor).map(enc);
  const flat = silhouette || m.backUp;
  // a printed picture is what the ink lets through on this sheet's own colour, and black ink is never quite black
  const ink = !flat && pbr.print !== 'none' ? m.faceColor.map((c) => Uint8Array.from({ length: 256 }, (_, v) => enc(c * (pbr.inkFloor + (1 - pbr.inkFloor) * dec(v))))) : null;
  // (alpha = the drawn shape. A tear wanders outside it, and with no margin fill the print goes on there: so does its ink)
  const fill = s.piece?.look.cut?.marginFill, runs = (fill === 'source' || fill === 'subject') && !s.piece!.look.paper.clearFilm;
  if (f || flat || ink || page || shade !== 1) {
    // (a stop after so many texels; those along a tear cost the most)
    for (let i = 0, some = 0; i < width * height; i++) {
      if (++some > 40000) { some = 0; yield; }
      let r = flat ? plain[0] : data[4 * i], g = flat ? plain[1] : data[4 * i + 1], b = flat ? plain[2] : data[4 * i + 2];
      if (ink && (runs || data[4 * i + 3] > 0)) {
        const k = runs ? 1 : data[4 * i + 3] / 255;
        r += (ink[0][r] - r) * k;
        g += (ink[1][g] - g) * k;
        b += (ink[2][b] - b) * k;
      }
      if (page || shade !== 1) {
        const k = shade * (page ? page((i % width) * m.mmPerTexel, Math.floor(i / width) * m.mmPerTexel) : 1);
        if (k !== 1) (r = enc(k * dec(r))), (g = enc(k * dec(g))), (b = enc(k * dec(b)));
      }
      let bare = 0;
      if (f) {
        if (m.tornBandMm > 0 && (photo || f[4 * i + 1] < -0.5)) {
          // (the second line rides in G, below 0: build/rasterize.ts. The same band in the view and in the photo)
          if (f[4 * i + 1] < -0.5) {
            some += 6;
            const c: V3 = [dec(r), dec(g), dec(b)];
            const front = (f[4 * i + 1] + TORN_LINE_BIAS) * m.mmPerTexel, near = photo && front < 0.6, X = (i % width) * m.mmPerTexel, Y = -Math.floor(i / width) * m.mmPerTexel, tone = near ? coreTone(X, Y, m.seed) : 1;
            bare = tornBand(c, tone === 1 ? m.coreColor : (m.coreColor.map((v) => v * tone) as V3), f[4 * i] * m.mmPerTexel, front + (near ? frayed(X, Y, m.seed) : 0), Math.min(1, Math.max(0, -f[4 * i + 2])), !ink, near ? hazy(X, Y, m.seed) : undefined) * (photo ? 1 : 0);
            r = enc(c[0]); g = enc(c[1]); b = enc(c[2]);
          }
        } else if (m.tornBandMm > 0 && m.cut === 'torn') { // (all the way round: only what the tear cut made)
          const d = f[4 * i] * m.mmPerTexel;
          if (d < m.tornBandMm * 2) {
            const x = (i % width) * m.mmPerTexel, y = Math.floor(i / width) * m.mmPerTexel;
            const w = m.tornBandMm * (0.75 + 1.1 * fbm2D(x, y, m.seed, 1.6, 3));
            const k = Math.min(1, Math.max(0, (w - d) / 0.12 + 0.5));
            r += (core[0] - r) * k;
            g += (core[1] - g) * k;
            b += (core[2] - b) * k;
          }
        }
        if (pencil && f[4 * i] > 0) {
          // (graphite: grey on pale paper, a dull trace on deep colours)
          const k = 0.38 * pencilAt((i % width) * m.mmPerTexel, Math.floor(i / width) * m.mmPerTexel, f[4 * i] * m.mmPerTexel, m.seed);
          if (k > 0.004) (r += (88 - r) * k), (g += (88 - g) * k), (b += (92 - b) * k);
        }
        // (in a photo a fold is no dark line: shape/kinks.ts and matter/crease.ts. A slit is: there the distance to the edge is next to nothing)
        const dark = 1 - 0.35 * Math.min(1, Math.max(0, f[4 * i + 2])) * (photo ? Math.min(1, Math.max(0, (6 - f[4 * i]) / 4)) : 1);
        r *= dark;
        g *= dark;
        b *= dark;
      }
      out[4 * i] = r;
      out[4 * i + 1] = g;
      out[4 * i + 2] = b;
      out[4 * i + 3] = bare > 0.5 ? BARE : 255;
    }
  }
  const tex = { width, height, data: out };
  faces.set(m.albedo, { key, tex });
  return tex;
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

/** How much of the surface sheen a colour (linear) is given: all of it on dark paper, none on paper light enough to drown it. */
export function darkSheen(c: readonly number[]): number {
  const t = Math.min(1, Math.max(0, (0.1 - (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])) / 0.08));
  return t * t * (3 - 2 * t);
}

/** Of the slow clouds of a sheet, what a measured coloured one keeps (3 to 10 mm: real 0.5 to 1.5 %). */
const MEASURED_CLOUDS = 0.25;
type LookOf = { cardPicture?: RtTexture | null; /** The darkest a print on the card's picture gets, of its paper (cards with the mark printedAs); absent: the picture as it is. */ cardInk?: number; tape?: ReadonlyMap<string, string>; quality?: 'live' | 'photo'; card?: string; wear?: number; perfect?: boolean; bent?: number; aged?: number; wrinkled?: number; mirrors?: 1 | 2; sheen?: boolean; fibred?: boolean; /** Coloured paper as measured (mark measuredAs). */ measured?: boolean; /** ... with measuredAs 3. */ flecksFull?: boolean; /** ... with measuredAs 4 (measuredPaper.ts dyedOf). */ dyed?: boolean; /** The card's pencil remains are in the pieces' pictures already (mark tracedAs): none is added here. */ drawnRemains?: boolean };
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
      paper.flecks = soft ?? (board ? BOARD_FLECKS : { ...flecksOf(sheet), ...(o.flecksFull ? { full: true as const } : {}) });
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
  const face = s.kind === 'card' ? (picture ?? (m.marked ? yield* faceTexture(s, { ...upPbr, print: 'none' }, o.quality === 'photo') : null)) : yield* faceTexture(s, upPbr, o.quality === 'photo', shade, !!nature && !!own && !(m.tornBandMm > 0) && wideOf(boxOf(s)) > TRACED_MM && !o.drawnRemains && traced(m.seed, o.wear ?? 0));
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
