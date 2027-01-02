/**
 * Lays writing and drawings with a bite (WrittenText.bite, StoredStroke.bite) on the sheets that lie under them: which sheet each dot of it falls on, the bumps of that sheet as
 * Standard draws them, and what happens where the line runs over the edge of a piece. There the tip rides on the upper sheet and does not come
 * down into the corner beside it: a gap as wide as the tip is thick, a jolt that shifts the line a little, and more colour on the edge itself.
 * Runs in the page when the writing or a sheet under it has come to rest; what it made is kept with the ink (settledInk).
 * A stroke of a drawing lies on the sheets that were under it when it was drawn (StoredStroke.on), wherever they have gone since; one with only the
 * card under it comes from the worker laid already (bedOf).
 * Where its sheet was creased, what lies on it broke with the fibres (worn.ts): writing, strokes of a drawing and poster paint alike.
 */
import { paperGrainAngle, paperSpot } from '../render/paperGrainAngle';
import { mat3Apply, mat3Invert, mat3Mul, mat3Scale, mat3Translate, type Mat3 } from '../render/glkit';
import type { RenderLayer } from '../render/contracts';
import { hash01 } from '../render/util';
import { getPaperType, isEmbossed } from '../model/papers';
import type { Layer, Project } from '../model/types';
import { hashSeed } from '../util/random';
import { fill } from './inkMix';
import { inkOnSheet, layOn, type Bed, type Sheet } from './marks/bed';
import type { Grip } from './marks/bite';
import { LEVEL } from './marks/dent';
import { drawnGrip, gripOver } from './marks/gripParts';
import { noise2 } from './marks/media';
import { reliefOf } from './marks/relief';
import { cardSheet, sheetOf } from './marks/sheets';
import { holesAsked, openUnder, type Open } from './overHoles';
import type { BuiltLayer, BuiltPiece } from './types';
import { cardWearKey, cardBreaks, crumpleBreaks, crumpleKey, paperIn, pinchBreaks, together, wearKey, wrinkleBreaks, type Broken } from './worn';

interface Host extends Sheet {
  /** Outline in texels of the ink, flat x, y lists. */
  rings: number[][];
  /** How high its face lies over what is round it, mm. */
  step: number;
  /** Its creases (worn.ts): known by, and where they broke what lies on it, at mm on the piece. Only on cards with the mark crackedAs. */
  worn?: string;
  broken?(): Broken | null;
}
/** Of what a tool leaves, how much goes with the fibres: ink breaks like print, graphite, wax and what was smeared on are rubbed in and go over the gap. */
const COMES_OFF: Record<Grip['tool'], number> = { felt: 0.94, pencil: 0.4, crayon: 0.45, rub: 0.45 }, PAINT_COMES_OFF = 0.96;

const scaleOf = (m: Mat3): number => Math.sqrt(Math.abs(m[0] * m[4] - m[1] * m[3]));
const FLAT = 1e9;

/** The sheets under the ink, the topmost first; the card is not among them. */
function hostsOf(project: Project, below: readonly RenderLayer[], ink: BuiltPiece, m: Mat3, pxPerMm: number): Host[] {
  const inv = mat3Invert(m), out: Host[] = [];
  for (let n = below.length - 1; n >= 0; n--) {
    const rl = below[n], built = rl.built;
    if (!built || built.craft || (rl.layer.opacity ?? 1) < 0.5) continue;
    const toInk = mat3Mul(inv, rl.layerMatrix), thick = rl.elevationMm;
    for (const p of [...built.pieces].reverse()) {
      if (p.ink || !p.rings.length) continue;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const rings = p.rings.map((r) => r.flatMap(([x, y]) => {
        const q = mat3Apply(toInk, x, y);
        (x0 = Math.min(x0, q[0])), (x1 = Math.max(x1, q[0])), (y0 = Math.min(y0, q[1])), (y1 = Math.max(y1, q[1]));
        return q;
      }));
      if (x1 < 0 || y1 < 0 || x0 > ink.width || y0 > ink.height) continue;
      const texel = mat3Mul(rl.layerMatrix, mat3Translate(p.x, p.y)), k = scaleOf(texel) / pxPerMm;
      const back = mat3Mul(mat3Invert(texel), m);
      out.push({
        ...sheetOf(rl, p), rings,
        toMm: back.map((v, i) => (i % 3 === 2 ? v : v * k)) as unknown as Mat3,
        step: thick + (p.look.paper.thicknessMm ?? p.paper.thicknessMm) + p.elevationMm,
        ...(project.crackedAs ? {
          worn: wearKey(p.paper.id, p.look.paper, rl.layer.pinches, numberOf),
          broken: () => together([wrinkleBreaks(p.paper.id, p.look.paper, paperSpot(rl.layer.id, p.key), p.width * k, p.height * k, paperIn(p, k)), pinchBreaks(rl.layer.pinches?.list, (x, y) => [(x * built.buildScale - p.x) * k, (y * built.buildScale - p.y) * k])]),
        } : {}),
      });
    }
  }
  return out;
}

/** For every dot of `at`, how far it is (texels) to the nearest dot of another sheet that lies higher (`up`) or lower, and how high that step is. */
function edges(owner: Uint8Array, w: number, h: number, up: boolean, steps: readonly number[]): { far: Float32Array; step: Float32Array } {
  const far = new Float32Array(w * h).fill(FLAT), step = new Float32Array(w * h);
  const look = (i: number, j: number, d: number): void => {
    const a = owner[i], b = owner[j];
    if (a === b) {
      if (far[j] + d < far[i]) (far[i] = far[j] + d), (step[i] = step[j]);
    } else if (b > a === up && 0.5 * d < far[i]) (far[i] = 0.5 * d), (step[i] = steps[Math.max(a, b)]);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x) look(i, i - 1, 1);
      if (y) look(i, i - w, 1);
      if (x && y) look(i, i - w - 1, 1.414);
      if (y && x < w - 1) look(i, i - w + 1, 1.414);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (x < w - 1) look(i, i + 1, 1);
      if (y < h - 1) look(i, i + w, 1);
      if (x < w - 1 && y < h - 1) look(i, i + w + 1, 1.414);
      if (x && y < h - 1) look(i, i + w - 1, 1.414);
    }
  return { far, step };
}

/** How round the end of the tool is, mm: a blunt end stays further from the corner. */
const TIP_MM: Record<Grip['tool'], number> = { crayon: 1.5, felt: 0.7, pencil: 0.35, rub: 3 };

/** The writing where it runs over edges of sheets. `owner`: 0 the card, else the higher the later it was laid. */
function stepped(g: Grip, owner: Uint8Array, w: number, h: number, mm: number, steps: readonly number[], seed: number): Grip {
  const rgba = g.rgba.slice(), press = g.press.slice(), dent = g.dent?.slice();
  const up = edges(owner, w, h, true, steps), low = edges(owner, w, h, false, steps), n1 = noise2(seed + 1), n2 = noise2(seed + 2), n3 = noise2(seed + 3), tip = TIP_MM[g.tool];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x, d = up.far[i] * mm;
      if (d < 4) {
        // beside the edge, on the lower sheet: the line comes down beside where it was, and swings back
        const s = up.step[i], jolt = (Math.min(0.34, 0.12 + 0.5 * s) * Math.exp(-d / 1.5)) / mm;
        const X = Math.round(x + (n1((x * mm) / 2.6, (y * mm) / 2.6) - 0.5) * 2.6 * jolt), Y = Math.round(y + (n2((x * mm) / 2.6, (y * mm) / 2.6) - 0.5) * 2.6 * jolt);
        const j = X < 0 || Y < 0 || X >= w || Y >= h ? -1 : Y * w + X;
        for (let q = 0; q < 4; q++) rgba[i * 4 + q] = j < 0 ? 0 : g.rgba[j * 4 + q];
        const gap = Math.min(1.1, 0.75 * Math.sqrt(2 * tip * s)) * (0.45 + 1.1 * n3((x * mm) / 0.9, (y * mm) / 0.9)), t = Math.max(0, Math.min(1, (d - 0.55 * gap) / (0.6 * gap + 0.03)));
        press[i] = j < 0 ? 0 : g.press[j] * t * t * (3 - 2 * t);
        if (dent) dent[i] = j < 0 ? LEVEL : LEVEL + (g.dent![j] - LEVEL) * t;
      } else if (low.far[i] * mm < 0.6 && press[i]) {
        // on the edge itself all the weight stands on a line
        const k = Math.exp(-(((low.far[i] * mm) / 0.22) ** 2));
        press[i] = Math.min(255, press[i] * (1 + 0.45 * k));
        rgba[i * 4 + 3] = Math.min(255, rgba[i * 4 + 3] * (1 + 0.22 * k));
      }
    }
  return { ...g, rgba, press, ...(dent ? { dent } : {}) };
}

interface Settled {
  /** What everything under it was and where, as cheap to ask as it can be: this is asked for every frame. */
  asked: string;
  /** What of that reached the writing. */
  key: string;
  piece: BuiltPiece;
}
const settled = new WeakMap<BuiltPiece, Settled>();
const numbers = new WeakMap<object, number>();
let last = 0;
/** The same number for the same object. */
const numberOf = (o: object): number => numbers.get(o) ?? (numbers.set(o, ++last), last);

/** The card under a layer with this matrix, for the worker; and by what settledInk knows that a stroke lies on it. */
export function bedOf(project: Project, matrix: Mat3): { bed: Bed; laid: string } {
  const pxPerMm = project.canvas.dpi / 25.4;
  return { bed: { ...cardSheet(project), from: Array.from(matrix, (v, i) => (i % 3 === 2 ? v : v / pxPerMm)) }, laid: laidAs(project, matrix) };
}
const laidAs = (project: Project, matrix: Mat3): string => [project.id, project.background.paper.type, project.canvas.widthPx >= project.canvas.heightPx, matrix.join()].join('|');

/** What of the card's creases reaches what is written or drawn on it: of its own sheet, and of the crumpling if it was there then. '' : nothing. */
const fallenOn = (project: Project, l: Layer): string => (project.crackedAs ? [cardWearKey({ ...project, crease: undefined }), crumpleKey(project, l)].filter(Boolean).join(' ') : '');
/** ... and of a sheet under it. */
const creasedBy = (project: Project, { layer, built }: RenderLayer): string => (project.crackedAs && built?.pieces[0] ? wearKey(built.pieces[0].paper.id, built.pieces[0].look.paper, layer.pinches, numberOf) : '');
/** Poster paint: it asks nothing of its sheet, but breaks with it. */
const isPaint = (project: Project, p: BuiltPiece): boolean => !!project.crackedAs && !!p.ink && !p.ink.grip && !p.ink.multiply;
/** The same paint, on sheets that may be creased. */
function settledPaint(project: Project, rl: RenderLayer, p: BuiltPiece, below: readonly RenderLayer[], pxPerMm: number, asked: string): BuiltPiece {
  const had = settled.get(p);
  if (had?.asked === asked) return had.piece;
  const m = mat3Mul(rl.layerMatrix, mat3Translate(p.x, p.y)), piece = settle(project, rl, p, m, hostsOf(project, below, p, m, pxPerMm), pxPerMm, asked, null);
  settled.set(p, { asked, key: asked, piece });
  return piece;
}

/** So long it may take at most in one picture on the screen (ms), when many strokes have to be laid anew: the others follow in the next ones. */
const LAY_MS = 8;
export interface Around {
  /** A layer as it is built now. */
  of: (id: string) => { layer: Layer; built: BuiltLayer } | null;
  thick: (layer: Layer) => number;
  /** (on the screen) More is to be laid: draw again. */
  more?: () => void;
}
/** The same drawing, each stroke on the sheets it was drawn on. */
function settledStrokes(project: Project, rl: RenderLayer, below: readonly RenderLayer[], keep: boolean, around: Around): RenderLayer {
  const built = rl.built!, pxPerMm = project.canvas.dpi / 25.4, here = laidAs(project, rl.layerMatrix), from = performance.now();
  const base = mat3Mul(rl.layerMatrix, mat3Scale(built.buildScale, built.buildScale)), sheets = new Map<string, RenderLayer | null>();
  // (where the piece lay when the stroke was drawn, seen from where the drawing lies now: its bumps go with the stroke)
  const sheetOf = ({ id, m }: { id: string; m: readonly number[] }): RenderLayer | null => {
    const key = `${id} ${m.join()}`;
    if (!sheets.has(key)) {
      const q = around.of(id), k = q && 1 / q.built.buildScale;
      sheets.set(key, q && { ...q, baseHeightMm: 0, elevationMm: around.thick(q.layer), layerMatrix: mat3Mul(mat3Mul(base, mat3Invert(Float32Array.from(m))), mat3Scale(k!, k!)) });
    }
    return sheets.get(key)!;
  };
  const holes = holesAsked(project, below, numberOf), fallen = fallenOn(project, rl.layer), paint = built.pieces.some((p) => isPaint(project, p)) ? under(project, rl, below, fallen) : '';
  let waits = false;
  const pieces = built.pieces.map((p) => {
    const over = p.ink?.over;
    if (isPaint(project, p)) return keep ? settled.get(p)?.piece ?? p : settledPaint(project, rl, p, below, pxPerMm, paint);
    if (!over || !p.ink?.grip) return p;
    const had = settled.get(p);
    if (keep) return had?.piece ?? p;
    if (!over.length && p.ink.laid === here && !holes && !fallen) return p;
    const on = over.map(sheetOf).filter((q) => q !== null), asked = [here, holes, ...on.map((q) => `${q.layer.id} ${numberOf(q.built!.pieces)} ${q.elevationMm} ${q.layerMatrix.join()}${creasedBy(project, q)}`), ...(fallen ? [fallen] : [])].join('|');
    if (had?.asked === asked) return had.piece;
    if (around.more && performance.now() - from > LAY_MS) return (waits = true), had?.piece ?? p;
    const m = mat3Mul(rl.layerMatrix, mat3Translate(p.x, p.y)), open = holes ? openUnder(project, below, m, p.width, p.height) : null;
    const piece = !open && !fallen && !over.length && p.ink.laid === here ? p : settle(project, rl, p, m, hostsOf(project, [...on].reverse(), p, m, pxPerMm), pxPerMm, asked, open, inkOnSheet(bedOf(project, rl.layerMatrix).bed, p.x, p.y));
    settled.set(p, { asked, key: asked, piece });
    return piece;
  });
  if (waits) around.more!();
  return pieces.some((p, i) => p !== built.pieces[i]) ? { ...rl, built: withPieces(built, pieces) } : rl;
}

/** The same writing, on its sheets. `below`: what was laid before it. `around`: what a drawing asks for the sheets it is on. `keep`: a hand is moving something, what there is will do. */
export function settledInk(project: Project, rl: RenderLayer, below: readonly RenderLayer[], keep: boolean, around?: Around): RenderLayer {
  if (around && rl.built!.pieces.some((p) => p.ink?.over)) return settledStrokes(project, rl, below, keep, around);
  const built = rl.built!, takes = (p: BuiltPiece): boolean => !!p.ink?.grip || isPaint(project, p);
  if (!built.pieces.some(takes)) return rl;
  const had = built.pieces.map((p) => (takes(p) ? settled.get(p) : undefined));
  // (writing that does not ask the bumps of its sheet, on one that is whole, is what it was)
  const made = (pieces: BuiltPiece[]): RenderLayer => (pieces.every((p, i) => p === built.pieces[i]) ? rl : { ...rl, built: withPieces(built, pieces) });
  if (keep) return made(built.pieces.map((p, i) => had[i]?.piece ?? p));
  const pxPerMm = project.canvas.dpi / 25.4, fallen = fallenOn(project, rl.layer), bed = [built.pieces.some(drawnGrip) ? holesAsked(project, below, numberOf) : '', under(project, rl, below, fallen)].join('|');
  if (built.pieces.every((p, i) => !takes(p) || had[i]?.asked === bed)) return made(built.pieces.map((p, i) => had[i]?.piece ?? p));
  return made(built.pieces.map((p, i) => {
    if (!takes(p)) return p;
    const m = mat3Mul(rl.layerMatrix, mat3Translate(p.x, p.y)), hosts = hostsOf(project, below, p, m, pxPerMm);
    const open = drawnGrip(p) ? openUnder(project, below, m, p.width, p.height) : null;
    const key = [...(open ? [open.sign] : []), project.id, project.background.paper.type, m.join(), ...hosts.map((q) => [q.paper, ...q.spot, ...q.grain, ...Array.from(q.toMm), q.step, q.rings.length, q.rings[0]?.length, ...(q.worn ? [q.worn] : [])].join()), ...(fallen ? [fallen] : [])].join('|');
    const piece = had[i]?.key === key ? had[i]!.piece : settle(project, rl, p, m, hosts, pxPerMm, key, open);
    settled.set(p, { asked: bed, key, piece });
    return piece;
  }));
}
/** What lies under a layer, and how it is creased, as cheap to ask as it can be. */
const under = (project: Project, rl: RenderLayer, below: readonly RenderLayer[], fallen: string): string => [project.id, project.background.paper.type, rl.layerMatrix.join(), ...below.map((q) => `${q.layer.id} ${q.built ? numberOf(q.built.pieces) : ''} ${q.layerMatrix.join()} ${q.elevationMm} ${q.layer.opacity}${creasedBy(project, q)}`), ...(fallen ? [fallen] : [])].join('|');

const kept = new WeakMap<object, { pieces: readonly BuiltPiece[]; built: NonNullable<RenderLayer['built']> }>();
/** (the same built layer again while its pieces are the same: renderers know what they drew by it) */
function withPieces(built: NonNullable<RenderLayer['built']>, pieces: BuiltPiece[]): NonNullable<RenderLayer['built']> {
  const old = kept.get(built);
  if (old && old.pieces.every((p, i) => p === pieces[i])) return old.built;
  const now = { ...built, pieces, version: `${built.version}|${pieces.map((p) => p.version).join()}` };
  kept.set(built, { pieces, built: now });
  return now;
}

/** How much of a crayon or pencil stroke of a free drawing stays in the hollows of card with a surface, and from where to where up a rib it takes hold (0 the deepest hollow, 1 the top). */
const IN_HOLLOWS = 0.16, TAKES = [0.16, 0.5] as const;
const ridden = new WeakMap<BuiltPiece, { key: string; piece: BuiltPiece }>();
/**
 * A free drawing is made without knowing its sheet (build/drawn.ts). Where it lies on card with ribs or a weave pressed in, crayon and pencil ride on those
 * all the same: here they thin out over the hollows of the very sheet. (Felt pen runs into them, paint fills them.) Other paper: as it was drawn.
 */
export function riddenInk(project: Project, rl: RenderLayer, all: readonly RenderLayer[], keep: boolean): RenderLayer {
  // (asked for every picture: most cards have no such sheet)
  if (!isEmbossed(project.background.paper.type) && !all.some((q) => q.built?.pieces.some((p) => isEmbossed(p.paper.id) && !p.ink))) return rl;
  const built = rl.built!, pxPerMm = project.canvas.dpi / 25.4;
  const pieces = built.pieces.map((p) => {
    if (!p.ink?.dry || p.ink.grip) return p;
    const on = p.ink.on, under = on && all.find((q) => q.layer.id === on.id), sheet = under ? under.built?.pieces.find((q) => !q.ink) : undefined;
    const paper = on ? sheet?.paper.id : project.background.paper.type;
    if (!paper || !isEmbossed(paper)) return p;
    const had = ridden.get(p);
    if (had && keep) return had.piece;
    // (texel of the ink -> mm on its sheet: the card, or the piece it was drawn on)
    const here = mat3Translate(p.x, p.y), m = on ? mat3Mul(mat3Translate(-sheet!.x, -sheet!.y), mat3Mul(mat3Mul(mat3Scale(under!.built!.buildScale, under!.built!.buildScale), Float32Array.from(on.m)), mat3Mul(mat3Scale(1 / built.buildScale, 1 / built.buildScale), here))) : mat3Mul(rl.layerMatrix, here);
    const perMm = on ? scaleOf(under!.layerMatrix) / pxPerMm : 1 / pxPerMm, key = [paper, perMm, ...m].join();
    if (had?.key === key) return had.piece;
    const W = project.canvas.widthPx, H = project.canvas.heightPx, angle = on ? paperGrainAngle(sheet!, (hash01(under!.layer.id, 'grain') < 0.5 ? 0 : Math.PI / 2) + (hash01(under!.layer.id, sheet!.key, 'gw') - 0.5) * 0.07) : 0;
    const high = reliefOf({ paper, spot: on ? paperSpot(under!.layer.id, sheet!.key) : [hash01(project.id, 'bx') * 300, hash01(project.id, 'by') * 300], grain: on ? [Math.cos(angle), Math.sin(angle)] : W >= H ? [1, 0] : [0, 1] });
    const { width, height } = p, data = new Uint8ClampedArray(p.albedo.data), map = new Uint8ClampedArray(p.ink.map);
    for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) {
      if (!data[i + 3]) continue;
      const h = high((m[0] * (x + 0.5) + m[3] * (y + 0.5) + m[6]) * perMm, (m[1] * (x + 0.5) + m[4] * (y + 0.5) + m[7]) * perMm), t = Math.min(1, Math.max(0, (h - TAKES[0]) / (TAKES[1] - TAKES[0]))), k = IN_HOLLOWS + (1 - IN_HOLLOWS) * t * t * (3 - 2 * t);
      for (let c = 0; c < 4; c++) data[i + c] *= k;
      map[i] *= k;
      map[i + 1] *= k;
    }
    const piece: BuiltPiece = { ...p, albedo: { width, height, data }, version: `${p.version}|over${hashSeed(0, key).toString(36)}`, ink: { ...p.ink, map } };
    ridden.set(p, { key, piece });
    return piece;
  });
  return pieces.every((p, i) => p === built.pieces[i]) ? rl : { ...rl, built: withPieces(built, pieces) };
}

/** A sheet that what is drawn lies on, the card among them. */
type Under = Sheet & Partial<Pick<Host, 'step' | 'worn' | 'broken'>>;
/** How much is broken at every dot of the writing, 0..1, by the sheet it falls on and by the crumpled card if it was written before that was crumpled. Null: nothing is. */
function breaksUnder(project: Project, rl: RenderLayer, sheets: readonly Under[], owner: Uint8Array, w: number, m: Mat3): ((i: number) => number) | null {
  const each = sheets.map((s, k) => (k ? s.broken?.() ?? null : null)), all = crumpleBreaks(project, rl.layer), card = cardBreaks({ ...project, crease: undefined });
  if (!all && !card && !each.some(Boolean)) return null;
  return (i) => {
    const x = (i % w) + 0.5, y = Math.floor(i / w) + 0.5, k = owner[i], t = sheets[k].toMm, X = m[0] * x + m[3] * y + m[6], Y = m[1] * x + m[4] * y + m[7];
    const here = k ? each[k]?.(t[0] * x + t[3] * y + t[6], t[1] * x + t[4] * y + t[7]) ?? 0 : card?.(X, Y) ?? 0;
    return all ? Math.max(here, all(X, Y)) : here;
  };
}
/** The writing without what came off with the paper's broken fibres. */
function worn(g: Grip, broken: (i: number) => number, sheets: readonly Under[], owner: Uint8Array): Grip {
  const rgba = g.rgba.slice(), press = g.press.slice(), much = sheets.map((s) => COMES_OFF[g.tool] * (1 - 0.15 * getPaperType(s.paper).inkAbsorption));
  for (let i = 0; i < press.length; i++) {
    if (!press[i]) continue;
    const left = 1 - much[owner[i]] * broken(i);
    if (left > 0.99) continue;
    rgba[i * 4 + 3] *= left;
    press[i] *= left;
  }
  return { ...g, rgba, press };
}
/** Poster paint lies on the paper as a skin of its own (its picture has its colour times how much of it is there). */
function paintBroken(p: BuiltPiece, broken: (i: number) => number, key: string): BuiltPiece {
  const data = new Uint8ClampedArray(p.albedo.data);
  for (let i = 0, o = 0; o < data.length; i++, o += 4) if (data[o + 3]) {
    const left = 1 - PAINT_COMES_OFF * broken(i);
    if (left < 0.99) for (let c = 0; c < 4; c++) data[o + c] *= left;
  }
  return { ...p, albedo: { width: p.width, height: p.height, data }, version: `${p.version}|on${hashSeed(0, key).toString(36)}` };
}


/** `card`: the way to the card as the worker reckons it, for what it may have laid before: reckoned here, in numbers half as long, a dot here and there came out a step lighter. */
function settle(project: Project, rl: RenderLayer, p: BuiltPiece, m: Mat3, hosts: Host[], pxPerMm: number, key: string, open: Open | null, card?: Sheet): BuiltPiece {
  const { width: w, height: h } = p, n = w * h, owner = new Uint8Array(n), top = Math.min(hosts.length, 254);
  for (let k = top - 1; k >= 0; k--) fill(owner, w, h, hosts[k].rings, top - k);
  const sheets: Under[] = [card ?? { ...cardSheet(project), toMm: m.map((v, i) => (i % 3 === 2 ? v : v / pxPerMm)) }, ...hosts.slice(0, top).reverse()], mm = scaleOf(m) / pxPerMm;
  const own = p.ink!.grip, broken = project.crackedAs ? breaksUnder(project, rl, sheets, owner, w, m) : null;
  if (!own) return broken ? paintBroken(p, broken, key) : p;
  const whole = top ? stepped(own, owner, w, h, mm, sheets.map((s) => s.step ?? 0), hashSeed(p.seed, 'edge')) : own, laid = broken ? worn(whole, broken, sheets, owner) : whole;
  // (a hole in the card only where the card is what it lies on)
  if (open) for (let i = 0; i < n; i++) if (owner[i]) open.at[i] = 0;
  const grip = open ? gripOver(laid, open.at) : laid;
  const ink = layOn(grip, w, h, sheets, top ? owner : undefined);
  return { ...p, albedo: { width: w, height: h, data: ink.rgba }, version: `${p.version}|on${hashSeed(0, key).toString(36)}`, ink: { ...p.ink, multiply: ink.multiply, map: ink.map, dry: ink.dry, grip, ...(ink.dent ? { dent: true } : {}) } };
}
