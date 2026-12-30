/**
 * The maps the ageing shader reads, made once from the user's card: the card as it is, the card without the pieces that
 * will let go (what was behind them), and for every pixel what it is made of, how far it is from an edge and which piece
 * it belongs to. The card is only read: nothing here writes to the project.
 */
import type { BuiltLayer, BuiltPiece } from '../build/types';
import { effectiveDefault } from '../state/pieceDefaults';
import { Engine, engine, layerMatrix } from '../engine/Engine';
import { createOffscreenEngine, type OffscreenEngine } from '../engine/offscreen';
import { craftSkill } from '../craftbox/model';
import { tapeOutline, tapePose } from '../glue/tapePose';
import { captureFor, resolveCapture, withCapture } from '../model/capture';
import { groupIndex } from '../model/groups';
import { resolveLook } from '../model/look';
import { asCut, asStraight } from '../model/cardShapes';
import type { Layer, Project } from '../model/types';
import { mat3Apply, type Mat3 } from '../render/glkit';
import { candleOut } from '../model/candle';
import type { RenderInput, RenderLayer } from '../render/contracts';
import { resolvePrintMode } from '../render/Renderer';
import { getPaperType } from '../model/papers';
import * as M from './model';
import { stainTint } from '../build/spillPiece';
import type { SpillMap } from '../model/spill';

// ---- the engine that draws the flat card ---------------------------------------------------------

/** Always the Standard renderer: the live one when it is in use, else one of its own (3D paper, Ray traced). */
function drawEngine(): { get: () => Promise<Engine>; dispose: () => void } {
  let off: OffscreenEngine | null = null;
  return {
    async get() {
      if (engine.getRenderMode() === 'standard') return engine;
      if (!off) {
        off = createOffscreenEngine();
        off.engine.shapes = true;
        off.engine.setProject(engine.getProject()!);
      }
      return off.engine;
    },
    dispose() {
      off?.dispose();
      off = null;
    },
  };
}

/** The card with nothing photographed about it: its own light, no camera look, no table. */
function flatCard(p: Project): Project {
  const capture = captureFor('clean', { clean: { vignette: 0, grain: 0 }, whiteBalance: 'mood', seed: resolveCapture(p.finish).seed });
  return { ...candleOut(asStraight(asCut(p))), finish: withCapture({ ...p.finish, showSurface: false }, capture) };
}

// ---- patches: a small mask (and colour) somewhere on the card ------------------------------------

interface Patch {
  x: number;
  y: number;
  w: number;
  h: number;
  /** RGBA: colour and coverage. */
  rgba: Uint8ClampedArray;
  /** mm * 25 from its own cut edge (null: near enough to the middle). */
  edge: Uint8ClampedArray | null;
  /** RGB: what spilt cocoa multiplies the colour by (white = clean). Absent: none on it. */
  stain?: Uint8ClampedArray;
}

export interface Unit {
  layerId: string;
  /** Index into the layer's built pieces, or -1: the whole layer. */
  piece: number;
  patches: Patch[];
  cls: number;
  ink: number;
  skill: number;
  /** What holds it (a material class), for what is left behind. */
  fix: number;
  /** Median years it holds (Infinity: it cannot let go). */
  holds: number;
  heavy: number;
  /** How much longer it stays for its size (model.stickiness). */
  stay: number;
  /** Colour comes from the lit picture, not from the maps (tape, glue, glitter: see-through). */
  lit: boolean;
  /** Ink drawn on top of a piece: it goes where that piece goes. */
  drawn: boolean;
  glitter: boolean;
  what: string;
  own?: [number, number, number, number];
}

type Box = [number, number, number, number];

function boxOf(points: [number, number][], W: number, H: number, pad: number): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const bx = Math.max(0, Math.floor(x0 - pad)), by = Math.max(0, Math.floor(y0 - pad));
  const w = Math.min(W, Math.ceil(x1 + pad)) - bx, h = Math.min(H, Math.ceil(y1 + pad)) - by;
  return w > 0 && h > 0 ? [bx, by, w, h] : null;
}

const scratch = (w: number, h: number) => new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;

/** Draws a source image of `sw` x `sh` px, whose pixel (u, v) lies at m * (x + u, y + v) on the card. */
function placed(source: ImageData, m: Mat3, x: number, y: number, W: number, H: number): { box: Box; data: Uint8ClampedArray } | null {
  const sw = source.width, sh = source.height;
  const corners = [[x, y], [x + sw, y], [x, y + sh], [x + sw, y + sh]].map(([u, v]) => mat3Apply(m, u, v));
  const box = boxOf(corners, W, H, 1);
  if (!box) return null;
  const src = new OffscreenCanvas(sw, sh);
  src.getContext('2d')!.putImageData(source, 0, 0);
  const g = scratch(box[2], box[3]);
  const o = mat3Apply(m, x, y), ex = mat3Apply(m, x + 1, y), ey = mat3Apply(m, x, y + 1);
  g.setTransform(ex[0] - o[0], ex[1] - o[1], ey[0] - o[0], ey[1] - o[1], o[0] - box[0], o[1] - box[1]);
  g.drawImage(src, 0, 0);
  return { box, data: g.getImageData(0, 0, box[2], box[3]).data };
}

function piecePatch(p: BuiltPiece, m: Mat3, W: number, H: number, pxmm: number): Patch | null {
  const n = p.width * p.height;
  const col = new ImageData(p.width, p.height);
  col.data.set(p.albedo.data);
  if (p.ink) {
    const at = placed(col, m, p.x, p.y, W, H);
    return at && { x: at.box[0], y: at.box[1], w: at.box[2], h: at.box[3], rgba: at.data, edge: null };
  }
  // build px to mm on the card
  const o = mat3Apply(m, 0, 0), ex = mat3Apply(m, 1, 0);
  const mm = Math.hypot(ex[0] - o[0], ex[1] - o[1]) / pxmm;
  const edge = new ImageData(p.width, p.height);
  for (let i = 0; i < n; i++) {
    const sdf = p.fields[i * 4];
    col.data[i * 4 + 3] = Math.max(0, Math.min(1, sdf + 0.5)) * 255;
    edge.data[i * 4] = Math.max(0, sdf * mm * 25);
    edge.data[i * 4 + 3] = 255;
  }
  const at = placed(col, m, p.x, p.y, W, H);
  if (!at) return null;
  const e = placed(edge, m, p.x, p.y, W, H)!;
  const dist = new Uint8ClampedArray(at.box[2] * at.box[3]);
  for (let i = 0; i < dist.length; i++) dist[i] = e.data[i * 4];
  return { x: at.box[0], y: at.box[1], w: at.box[2], h: at.box[3], rgba: at.data, edge: dist };
}

/** The cocoa on a raster of a layer's pieces, placed on the card like the raster itself. */
function stainOn(patch: Patch, map: SpillMap, buildScale: number, x: number, y: number, w: number, h: number, mat: Mat3, W: number, H: number, pxmm: number): Patch {
  const data = stainTint(x, y, w, h, { map, buildScale, pxPerMm: pxmm * buildScale, tag: '' });
  if (!data) return patch;
  const img = new ImageData(w, h);
  img.data.set(data);
  const at = placed(img, mat, x, y, W, H);
  if (!at) return patch;
  const d = at.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255;
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * a + 255 * (1 - a);
  }
  return { ...patch, stain: d };
}

function pathPatch(box: Box, draw: (g: OffscreenCanvasRenderingContext2D) => void): Patch {
  const [x, y, w, h] = box;
  const g = scratch(w, h);
  g.translate(-x, -y);
  g.fillStyle = g.strokeStyle = '#000';
  draw(g);
  return { x, y, w, h, rgba: g.getImageData(0, 0, w, h).data, edge: null };
}

/** Where two renders of the same card differ. */
function diffPatch(a: ImageData, b: ImageData): Patch | null {
  const W = a.width, H = a.height;
  const rgba = new Uint8ClampedArray(W * H * 4);
  let any = false;
  for (let i = 0; i < rgba.length; i += 4) {
    const d = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
    if (d > 24) (rgba[i + 3] = 255), (any = true);
  }
  return any ? { x: 0, y: 0, w: W, h: H, rgba, edge: null } : null;
}

// ---- what is on the card ------------------------------------------------------------------------

const WHAT: Record<string, string> = { image: 'a picture comes loose', text: 'a letter falls off', shape: 'a piece of paper comes loose', tape: 'a strip of tape lets go', button: 'a button drops off', eyes: 'the googly eyes drop off', cotton: 'the cotton wool comes away', yarn: 'the yarn comes unstuck', pompom: 'the pom-pom drops off' };

function unitsOf(project: Project, input: RenderInput, W: number, H: number): Unit[] {
  const pxmm = project.canvas.dpi / 25.4;
  const units: Unit[] = [];
  const base = { piece: -1, ink: 0, holds: Infinity, heavy: 0, stay: 1, lit: false, drawn: false, glitter: false, fix: M.materialIndex('nothing'), what: '' };
  for (const rl of input.layers) {
    const l: Layer = rl.layer;
    const built: BuiltLayer | null = rl.built;
    if (l.kind === 'glitter') continue; // from the difference of two pictures, below
    if (l.kind === 'tape') {
      const m = layerMatrix(l, null);
      const ring = tapeOutline(tapePose(l), l.lengthMm, l.widthMm).map(([x, y]) => mat3Apply(m, x * pxmm, y * pxmm));
      const box = boxOf(ring, W, H, 2);
      if (!box) continue;
      const patch = pathPatch(box, (g) => {
        g.beginPath();
        ring.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.fill();
      });
      const cls = M.tapeClass(l.tape);
      const solid = { clear: 0.38, masking: 0.92, washi: 0.82, duct: 1, electrical: 1, glitter: 1 }[l.tape];
      const hex = parseInt(l.color.slice(1, 7), 16);
      const own: Unit['own'] = [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, solid];
      units.push({ ...base, own, layerId: l.id, patches: [patch], cls, fix: cls, holds: M.TAPE_YEARS[l.tape], lit: true, what: WHAT.tape, skill: l.laid?.skill ?? effectiveDefault(project, 'skill') });
      continue;
    }
    if (l.kind === 'glue') {
      const m = layerMatrix(l, null);
      const lines = l.strokes.map((s) => ({ width: s.widthMm * pxmm * Math.abs(l.transform.scale), pts: s.points.map(([x, y]) => mat3Apply(m, x, y)) })).filter((s) => s.pts.length);
      const pad = Math.max(0, ...lines.map((s) => s.width)) + 2;
      const box = boxOf(lines.flatMap((s) => s.pts), W, H, pad);
      if (!box) continue;
      const patch = pathPatch(box, (g) => {
        g.lineCap = 'round';
        g.lineJoin = 'round';
        for (const s of lines) {
          g.lineWidth = s.width;
          g.beginPath();
          s.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
          g.lineTo(s.pts[s.pts.length - 1][0] + 0.01, s.pts[s.pts.length - 1][1]);
          g.stroke();
        }
      });
      units.push({ ...base, layerId: l.id, patches: [patch], cls: M.glueClass(l.glue), lit: true, skill: l.laid?.skill ?? effectiveDefault(project, 'skill') });
      continue;
    }
    if (!built) continue;
    const m = rl.layerMatrix;
    if (l.kind === 'craft') {
      const s = built.craft;
      // (holes are part of the paper: they age with it and never come off)
      if (!s || l.craft === 'pins') continue;
      const img = new ImageData(s.w, s.h);
      img.data.set(s.alb);
      const at = placed(img, m, s.x0, s.y0, W, H);
      if (!at) continue;
      const plain: Patch = { x: at.box[0], y: at.box[1], w: at.box[2], h: at.box[3], rgba: at.data, edge: null };
      const patch = l.spill ? stainOn(plain, l.spill, built.buildScale, s.x0, s.y0, s.w, s.h, m, W, H, pxmm) : plain;
      for (let i = 3; i < at.data.length; i += 4) if (at.data[i] < 110) at.data[i] = 0;
      // (thread, and a button sewn on, are held by stitches: nothing to let go of)
      const glue = l.craft === 'thread' || l.sewn ? 'stitched' : resolveLook(project, l).glue.type;
      units.push({ ...base, layerId: l.id, patches: [patch], cls: M.materialIndex(l.craft === 'thread' || l.craft === 'pompom' ? 'yarn' : l.craft), fix: M.glueClass(glue), holds: M.GLUE_YEARS[glue], heavy: l.craft === 'button' || l.craft === 'eyes' || l.craft === 'pompom' ? 1 : 0.5, what: WHAT[l.craft], skill: craftSkill(project, l) });
      continue;
    }
    built.pieces.forEach((p, i) => {
      const drawn = piecePatch(p, m, W, H, pxmm);
      if (!drawn) return;
      const patch = l.spill && !p.paper.metallic ? stainOn(drawn, l.spill, built.buildScale, p.x, p.y, p.width, p.height, m, W, H, pxmm) : drawn;
      const look = p.look;
      const written = l.kind === 'text' ? l.written : undefined;
      const picture = l.kind === 'image' || (l.kind === 'shape' && l.fill.kind === 'image');
      const cls = M.paperClass(p.paper.id);
      const mode = resolvePrintMode(look.paper, p.paper);
      const ink = p.ink ? M.markClass(written?.tool ?? 'felt') : M.inkClass(p.paper.id, mode, { picture, sticker: 'sticker' in l && !!l.sticker });
      const glue = look.glue.type;
      units.push({ ...base, layerId: l.id, piece: i, patches: [patch], cls, ink, skill: look.cut.skill, fix: M.glueClass(glue), holds: p.ink ? Infinity : M.GLUE_YEARS[glue], lit: false, drawn: !!p.ink, what: WHAT[l.kind] });
    });
  }
  for (const u of units) {
    const layer = input.layers.find((r) => r.layer.id === u.layerId)!.layer;
    let area = 0;
    const { rgba } = u.patches[0];
    for (let i = 3; i < rgba.length; i += 4) if (rgba[i] >= 128) area++;
    u.stay = M.stickiness(area / (pxmm * pxmm), layer.kind === 'text' && !u.drawn && !layer.written);
  }
  return units;
}

// ---- preparing a card -----------------------------------------------------------------------------

export interface Prepared {
  project: Project;
  W: number;
  H: number;
  pxmm: number;
  lit: ImageData;
  /** The card without its glitter (null: it has none). */
  bare: ImageData | null;
  glitter: Patch | null;
  glint: [number, number, number];
  glitterSkill: number;
  units: Unit[];
  input: RenderInput;
  render: (edit?: (i: RenderInput) => RenderInput) => Promise<ImageData>;
  dispose: () => void;
}

export async function prepare(project: Project): Promise<Prepared> {
  const draw = drawEngine();
  const flat = flatCard(project);
  const W = project.canvas.widthPx, H = project.canvas.heightPx;
  const render = async (edit?: (i: RenderInput) => RenderInput): Promise<ImageData> => {
    const eng = await draw.get();
    const bmp = await createImageBitmap(await eng.exportPng(1, 'final', flat, undefined, edit));
    const g = scratch(W, H);
    g.drawImage(bmp, 0, 0, W, H);
    bmp.close();
    return g.getImageData(0, 0, W, H);
  };
  const lit = await render();
  const input = (await draw.get()).renderInput(flat);
  const glitterLayers = input.layers.filter((r) => r.layer.kind === 'glitter');
  let bare: ImageData | null = null, glitter: Patch | null = null;
  const glint: [number, number, number] = [0.9, 0.75, 0.35];
  let glitterSkill = effectiveDefault(project, 'skill');
  if (glitterLayers.length) {
    bare = await render((i) => ({ ...i, layers: i.layers.filter((r) => r.layer.kind !== 'glitter') }));
    glitter = diffPatch(lit, bare);
    if (glitter) {
      const sum = [0, 0, 0];
      let n = 0;
      for (let i = 0; i < W * H * 4; i += 4)
        if (glitter.rgba[i + 3]) (sum[0] += lit.data[i]), (sum[1] += lit.data[i + 1]), (sum[2] += lit.data[i + 2]), n++;
      for (let c = 0; c < 3; c++) glint[c] = sum[c] / n / 255;
    }
    for (const r of glitterLayers) if (r.layer.kind === 'glitter') for (const a of r.layer.actions) glitterSkill = a.skill;
  }
  return { project, W, H, pxmm: project.canvas.dpi / 25.4, lit, bare, glitter, glint, glitterSkill, units: unitsOf(project, input, W, H), input, render, dispose: draw.dispose };
}

// ---- one life story -------------------------------------------------------------------------------

export interface Faller {
  id: number;
  at: number;
  /** Centre of the piece, and how far it ends from there (card px). */
  cx: number;
  cy: number;
  dx: number;
  dy: number;
  turn: number;
  /** It falls (lifts clear of the card) or only slides. */
  falls: boolean;
  /** For a see-through piece: its own colour and how solid it is (all 0: drawn as pictured). */
  own: [number, number, number, number];
  /** Half the size of its box, card px. */
  rx: number;
  ry: number;
}

export interface Surface {
  c: ImageData;
  a: Uint8Array;
  m: Uint8Array;
  k: Uint8Array;
  /** what cocoa multiplies the pieces' own colour by (white = none); absent when no piece has any */
  s?: Uint8Array;
}

export interface StoryMaps {
  story: M.Story;
  top: Surface;
  under: Surface;
  /** The colour of the piece underneath the topmost loose one, and that piece's number. */
  b: Uint8Array;
  /** Per piece number: year, class of fixing, class of the thing, ageing rate. */
  fall: Float32Array;
  fallers: Faller[];
  captions: M.Caption[];
}

const MAX = 63;

/** A share of `top`'s pixels that lie on `low` (sampled). */
export function restsOn(top: Unit, low: Unit): number {
  const a = top.patches[0], b = low.patches[0];
  if (a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h) return 0;
  let all = 0, on = 0;
  for (let y = 0; y < a.h; y += 3)
    for (let x = 0; x < a.w; x += 3) {
      if (a.rgba[(y * a.w + x) * 4 + 3] < 128) continue;
      all++;
      const u = a.x + x - b.x, v = a.y + y - b.y;
      if (u >= 0 && v >= 0 && u < b.w && v < b.h && b.rgba[(v * b.w + u) * 4 + 3] >= 128) on++;
    }
  return all ? on / all : 0;
}

/** A piece with this much of another one stuck on it is held by it. */
const HELD = 0.12;

const keyOf = (p: Pick<Prepared, 'project'>, u: Unit) => `${p.project.id}/${u.layerId}/${u.piece}`;

/** Whether `above` is a thing that holds `u` down. Ink goes with its piece; a glue smear holds nothing. */
const holding = (above: Unit, u: Unit) => !above.drawn && !(above.lit && !above.own) && above.layerId !== u.layerId;

/**
 * Which units let go, when, in this story: the same card and story always give the same answer. A piece cannot leave
 * before what is stuck on top of it has.
 */
export function fallPlan(p: Pick<Prepared, 'project' | 'units'>, story: M.Story): Map<Unit, number> {
  const at = p.units.map((u) => (Number.isFinite(u.holds) ? M.fallYear(u.holds, u.skill, story, keyOf(p, u), u.heavy, u.stay) : Infinity));
  // from the top down, so that a stack is held from its top
  for (let i = p.units.length - 2; i >= 0; i--) {
    if (!Number.isFinite(at[i])) continue;
    for (let j = i + 1; j < p.units.length; j++) {
      if (!holding(p.units[j], p.units[i]) || at[j] <= at[i]) continue;
      if (restsOn(p.units[j], p.units[i]) > HELD) at[i] = at[j];
    }
  }
  const out = p.units.map((u, i) => [u, at[i]] as [Unit, number]).filter(([, y]) => Number.isFinite(y));
  return new Map(out.sort((a, b) => a[1] - b[1]).slice(0, MAX));
}

/** Which of the pieces that stay come to hang by one corner, and when: only ones with nothing stuck on them. */
export function hangPlan(p: Pick<Prepared, 'project' | 'units'>, story: M.Story, fallen: ReadonlyMap<Unit, number>): Map<Unit, number> {
  const out: [Unit, number][] = [];
  p.units.forEach((u, i) => {
    // paper pieces only: tape, glue and the craft things have no corner to hang by
    if (u.lit || u.drawn || u.piece < 0 || fallen.has(u) || !Number.isFinite(u.holds)) return;
    const at = M.hangYear(M.holdYears(u.holds, u.skill, story, keyOf(p, u), u.heavy, u.stay), keyOf(p, u));
    if (!Number.isFinite(at) || p.units.slice(i + 1).some((above) => holding(above, u) && !fallen.has(above) && restsOn(above, u) > 0.03)) return;
    out.push([u, at]);
  });
  return new Map(out.sort((a, b) => a[1] - b[1]).slice(0, Math.max(0, MAX - fallen.size)));
}

/** The point of a patch that lies farthest towards (sx, sy): where a corner of the piece is. */
function cornerOf(p: Patch, sx: number, sy: number): [number, number] {
  let best = -Infinity, at: [number, number] = [p.x, p.y];
  for (let y = 0; y < p.h; y += 2)
    for (let x = 0; x < p.w; x += 2)
      if (p.rgba[(y * p.w + x) * 4 + 3] >= 128 && x * sx + y * sy > best) (best = x * sx + y * sy), (at = [p.x + x, p.y + y]);
  return at;
}

/** Where a piece that hangs by one corner has got to: turned about that corner, as an offset of its middle. */
function hung(patch: Patch, id: M.StoryId, pxmm: number, r: (w: string) => number): { dx: number; dy: number; turn: number } {
  const cx = patch.x + patch.w / 2, cy = patch.y + patch.h / 2;
  const side = r('corner') < 0.5 ? -1 : 1;
  // on the fridge the card stands, and the piece swings down from an upper corner; lying flat it is only nudged round
  const up = id === 'fridge' || r('end') < 0.5 ? -1 : 1;
  const [px, py] = cornerOf(patch, side, up);
  // a large sheet has not the room to swing far
  const small = Math.max(0.35, Math.min(1, Math.sqrt((300 * pxmm * pxmm) / (patch.w * patch.h))));
  let turn: number;
  if (id === 'fridge') {
    const down = Math.PI / 2 - Math.atan2(cy - py, cx - px);
    turn = Math.max(-0.7, Math.min(0.7, down * (0.6 + 0.3 * r('swing')))) * small;
  } else turn = side * (0.12 + 0.22 * r('swing')) * small;
  const c = Math.cos(turn), s = Math.sin(turn), vx = cx - px, vy = cy - py;
  return { dx: c * vx - s * vy - vx, dy: s * vx + c * vy - vy, turn };
}

/** Pixels within `r` px of a patch. */
function grown(p: Patch, W: number, H: number, r: number): Patch {
  const x = Math.max(0, p.x - r * 2), y = Math.max(0, p.y - r * 2);
  const w = Math.min(W, p.x + p.w + r * 2) - x, h = Math.min(H, p.y + p.h + r * 2) - y;
  const src = new OffscreenCanvas(p.w, p.h);
  const img = new ImageData(p.w, p.h);
  img.data.set(p.rgba);
  src.getContext('2d')!.putImageData(img, 0, 0);
  const g = scratch(w, h);
  g.filter = `blur(${r / 2}px)`;
  g.drawImage(src, p.x - x, p.y - y);
  return { x, y, w, h, rgba: g.getImageData(0, 0, w, h).data, edge: null };
}

/** How near each pixel is to something that stands up from the card: dust and coffee gather there. */
function haloOf(units: Unit[], W: number, H: number, pxmm: number): Uint8ClampedArray {
  const k = 4; // a quarter of the size is plenty for a soft band
  const w = Math.ceil(W / k), h = Math.ceil(H / k);
  const mask = scratch(w, h);
  for (const u of units) {
    if (u.drawn) continue;
    for (const p of u.patches) {
      const img = new ImageData(p.w, p.h);
      for (let i = 3; i < img.data.length; i += 4) img.data[i] = p.rgba[i];
      const c = new OffscreenCanvas(p.w, p.h);
      c.getContext('2d')!.putImageData(img, 0, 0);
      mask.drawImage(c, p.x / k, p.y / k, p.w / k, p.h / k);
    }
  }
  const soft = scratch(w, h);
  soft.filter = `blur(${(1.4 * pxmm) / k}px)`;
  soft.drawImage(mask.canvas, 0, 0);
  soft.filter = 'none';
  soft.globalCompositeOperation = 'destination-out';
  soft.drawImage(mask.canvas, 0, 0);
  const full = scratch(W, H);
  full.drawImage(soft.canvas, 0, 0, w * k, h * k);
  const d = full.getImageData(0, 0, W, H).data;
  const out = new Uint8ClampedArray(W * H);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] * 2;
  return out;
}

/** An empty surface: the card itself. */
function cardSurface(p: Prepared, c: ImageData): Surface {
  const { W, H, pxmm, project } = p;
  const bg = project.background;
  const paper = getPaperType(bg.paper.type);
  const picture = !!bg.imageAssetId;
  const cls = M.paperClass(bg.paper.type);
  const ink = M.inkClass(bg.paper.type, resolvePrintMode(bg.paper, paper), { picture, sticker: false });
  const rate = Math.round(M.agingRate(effectiveDefault(project, 'skill')) * 127.5);
  const hex = parseInt(bg.color.slice(1, 7), 16);
  const n = W * H;
  const a = new Uint8Array(n * 4), m = new Uint8Array(n * 4), k = new Uint8Array(n * 4);
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i += 4) {
      if (picture) (a[i] = c.data[i]), (a[i + 1] = c.data[i + 1]), (a[i + 2] = c.data[i + 2]);
      else (a[i] = hex >> 16), (a[i + 1] = (hex >> 8) & 255), (a[i + 2] = hex & 255);
      a[i + 3] = 255;
      m[i] = cls;
      m[i + 3] = rate;
      k[i] = Math.min(255, (Math.min(x, y, W - 1 - x, H - 1 - y) / pxmm) * 25);
      k[i + 2] = ink;
      k[i + 3] = 255;
    }
  return { c, a, m, k };
}

/** Lays one unit onto a surface. `id` > 0: a loose piece (b and near are filled in for it; `fall` says which holds longest). */
function lay(s: Surface, u: Unit, W: number, H: number, id: number, near: Patch | null, b: Uint8Array | null, fall?: Float32Array) {
  const { a, m, k, c } = s;
  const rate = Math.round(M.agingRate(u.skill) * 127.5);
  if (near) {
    for (let y = 0; y < near.h; y++)
      for (let x = 0, o = ((near.y + y) * W + near.x) * 4; x < near.w; x++, o += 4) if (near.rgba[(y * near.w + x) * 4 + 3] > 6 && !m[o + 1]) m[o + 2] = id;
  }
  for (const p of u.patches)
    for (let y = 0; y < p.h; y++) {
      for (let x = 0, o = ((p.y + y) * W + p.x) * 4, q = y * p.w * 4; x < p.w; x++, o += 4, q += 4) {
        const al = p.rgba[q + 3];
        if (al < 16) continue;
        // a loose piece owns its soft edge too, so no outline of it stays behind
        const owns = id ? al > 24 : al >= 128;
        if (owns && !u.drawn) {
          if (b) {
            const was = m[o + 1];
            // of the loose pieces beneath, the one that stays longest is remembered
            if (id && was && was !== id) {
              if (!b[o + 3] || fall![was * 4] > fall![b[o + 3] * 4]) (b[o] = a[o]), (b[o + 1] = a[o + 1]), (b[o + 2] = a[o + 2]), (b[o + 3] = was);
            }
            else if (!id) b[o + 3] = 0;
          }
          m[o + 1] = id;
          m[o + 2] = 0;
        }
        if (u.lit) {
          if (owns) (a[o] = c.data[o]), (a[o + 1] = c.data[o + 1]), (a[o + 2] = c.data[o + 2]);
        } else {
          const t = al / 255;
          a[o] += (p.rgba[q] - a[o]) * t;
          a[o + 1] += (p.rgba[q + 1] - a[o + 1]) * t;
          a[o + 2] += (p.rgba[q + 2] - a[o + 2]) * t;
        }
        if (s.s) {
          // (as the colour above is laid; what is pictured as lit keeps no stain of its own)
          if (u.lit) {
            if (owns) s.s[o] = s.s[o + 1] = s.s[o + 2] = 255;
          } else for (let c = 0; c < 3; c++) s.s[o + c] += ((p.stain ? p.stain[q + c] : 255) - s.s[o + c]) * (al / 255);
        }
        if (al >= 128) {
          if (!u.drawn) (m[o] = u.cls), (m[o + 3] = rate), (k[o] = p.edge ? p.edge[q / 4] : 255);
          k[o + 2] = u.ink;
        }
      }
    }
}

export async function storyMaps(p: Prepared, id: M.StoryId): Promise<StoryMaps> {
  const story = M.STORIES[id];
  const { W, H, pxmm, project } = p;
  const fallen = fallPlan(p, story);
  const hanging = hangPlan(p, story, fallen);
  const plan = new Map([...fallen, ...hanging]);
  const loose = [...plan.keys()];
  const number = new Map(loose.map((u, i) => [u, i + 1]));
  // the picture without the loose pieces (and without the glitter)
  let under = p.bare ?? p.lit;
  if (loose.length) {
    const out = new Set(loose.map((u) => `${u.layerId}/${u.piece}`));
    under = await p.render((input) => ({
      ...input,
      layers: input.layers.flatMap((r: RenderLayer): RenderLayer[] => {
        if (r.layer.kind === 'glitter' || out.has(`${r.layer.id}/-1`)) return [];
        const built = r.built;
        if (!built || !built.pieces.some((_, i) => out.has(`${r.layer.id}/${i}`))) return [r];
        const pieces = built.pieces.filter((_, i) => !out.has(`${r.layer.id}/${i}`));
        return pieces.length ? [{ ...r, built: { ...built, pieces, version: `${built.version}#years` } }] : [];
      }),
    }));
  }
  const top = cardSurface(p, p.lit), back = cardSurface(p, under);
  if (p.units.some((u) => u.patches.some((q) => q.stain))) (top.s = new Uint8Array(W * H * 4).fill(255)), (back.s = new Uint8Array(W * H * 4).fill(255));
  const b = new Uint8Array(W * H * 4);
  const fall = new Float32Array((MAX + 1) * 4);
  const fallers: Faller[] = [];
  const captions: M.Caption[] = [];
  const margin = 0.2 * H;
  for (const u of loose) fall.set([plan.get(u)!, u.fix, u.cls, M.agingRate(u.skill)], number.get(u)! * 4);

  for (const u of p.units) {
    const n = number.get(u) ?? 0;
    lay(top, u, W, H, n, n ? grown(u.patches[0], W, H, Math.round(2.4 * pxmm)) : null, b, fall);
    if (!n) {
      lay(back, u, W, H, 0, null, null);
      continue;
    }
    const patch = u.patches[0];
    // under: the lowest loose piece over each pixel
    for (let y = 0; y < patch.h; y++)
      for (let x = 0, o = ((patch.y + y) * W + patch.x) * 4; x < patch.w; x++, o += 4) if (patch.rgba[(y * patch.w + x) * 4 + 3] > 24 && !back.m[o + 1]) back.m[o + 1] = n;

    const at = plan.get(u)!;
    const hangs = hanging.has(u);
    captions.push({ at, text: hangs ? 'a piece swings loose by one corner' : u.what });
    const r = (w: string) => M.seeded(keyOf(p, u), id, w);
    if (hangs) {
      fallers.push({ id: n, at, cx: patch.x + patch.w / 2, cy: patch.y + patch.h / 2, ...hung(patch, id, pxmm, r), own: [0, 0, 0, 0], falls: false, rx: patch.w / 2 + 2, ry: patch.h / 2 + 2 });
      continue;
    }
    const cx = patch.x + patch.w / 2, cy = patch.y + patch.h / 2;
    const sign = r('side') < 0.5 ? -1 : 1;
    // in a box a loose piece stays where it is shaken to; glued paper on a fridge often only slides
    const slides = id === 'shoebox' || r('slide') < (id === 'fridge' ? 0.3 : 0.15);
    // it stays in the picture
    const wish = sign * (slides ? 2 + 9 * r('dx') : 6 + 30 * r('dx')) * pxmm;
    const dx = Math.max(patch.w * 0.45 - cx, Math.min(W - patch.w * 0.45 - cx, wish));
    fallers.push({
      id: n,
      at,
      cx,
      cy,
      dx,
      own: u.own ?? [0, 0, 0, 0],
      dy: slides ? (3 + 11 * r('dy')) * pxmm : H + Math.max(margin * (0.25 + 0.5 * r('dy')), 0.5 * Math.hypot(patch.w, patch.h)) - cy,
      turn: sign * (slides ? 0.05 + 0.25 * r('turn') : 0.4 + 1.5 * r('turn')),
      falls: !slides,
      rx: patch.w / 2 + 2,
      ry: patch.h / 2 + 2,
    });
  }

  const halo = haloOf(p.units, W, H, pxmm);
  const haloBack = loose.length ? haloOf(p.units.filter((u) => !number.has(u)), W, H, pxmm) : halo;
  for (let i = 0; i < W * H; i++) (top.k[i * 4 + 1] = halo[i]), (back.k[i * 4 + 1] = haloBack[i]);

  if (p.glitter) {
    const near = grown(p.glitter, W, H, Math.round(5 * pxmm));
    const flake = M.materialIndex('glitter-flakes');
    const rate = Math.round(M.agingRate(p.glitterSkill) * 127.5);
    for (let y = 0, i = 0; y < H; y++)
      for (let x = 0; x < W; x++, i += 4) {
        if (p.glitter.rgba[i + 3]) {
          top.m[i] = flake;
          top.m[i + 3] = rate;
          top.a[i] = p.lit.data[i];
          top.a[i + 1] = p.lit.data[i + 1];
          top.a[i + 2] = p.lit.data[i + 2];
          top.k[i + 2] = 0;
        } else top.k[i + 3] = 255 - Math.min(255, near.rgba[((y - near.y) * near.w + (x - near.x)) * 4 + 3] * 2 || 0);
      }
  }
  return { story, top, under: back, b, fall, fallers, captions: captions.sort((x, y) => x.at - y.at) };
}
