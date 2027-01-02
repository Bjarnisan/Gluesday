/**
 * Puts the holes that were poked through a layer (layer.pokes, docs/HOLES.md) on its built pieces: each becomes part of the paper's real outline (so
 * every renderer, the print, hit testing and shadows see it), and the paper round it is pushed down, torn and smudged. Loaded only for such layers.
 */
import { marchingSquares } from '../geometry/contour';
import { orient, rdp } from '../geometry/polygon';
import { liesWithin } from '../geometry/cutAway';
import type { Sprite } from '../craftbox/canvas';
import type { Poke, Pokes } from '../model/pokes';
import type { Vec2 } from '../model/types';
import { getPaperType } from '../model/papers';
import type { Layer, PrintModeId } from '../model/types';
import { pieceSides } from './pieceColour';
import { grainOf, pictureOf, reachOf, shapeIn, sheetOf, stampPaper, tornRim } from '../holes/sheetOf';
import type { HoleStamp } from '../holes/stamp';
import { heightAt, setHeight } from './marks/dent';
import { drawnGrip, gripAsInk, gripFrom } from './marks/gripParts';
import type { BuiltPiece } from './types';
import { finish } from '../util/steps';

export interface PokeOpts {
  pokes: Pokes;
  buildScale: number;
  /** Canvas px per mm. */
  pxPerMm: number;
  /** Changes with the holes (texture cache key). */
  tag: string;
}

interface Spot { stamp: HoleStamp; x: number; y: number; ring: Vec2[] }

/** A hole as it lies in a raster whose pixel (0, 0) sits at (x0, y0) build px; null: not in it. */
function spotIn(q: Poke, o: PokeOpts, x0: number, y0: number, w: number, h: number, paper: Parameters<typeof stampPaper>[0], angle: number, thickMm = paper.thicknessMm): Spot | null {
  const shape = shapeIn(q, grainOf(paper, angle), sheetOf(paper, thickMm));
  const k = o.pxPerMm * o.buildScale, m = q.m ?? [1, 0, 0, 1];
  const px: [number, number, number, number] = [m[0] * k, m[1] * k, m[2] * k, m[3] * k];
  const far = reachOf(shape), rx = Math.hypot(px[0], px[1]) * far + 2, ry = Math.hypot(px[2], px[3]) * far + 2;
  const cx = q.x * o.buildScale - x0, cy = q.y * o.buildScale - y0;
  const x = Math.max(0, Math.floor(cx - rx)), y = Math.max(0, Math.floor(cy - ry));
  const sw = Math.min(w, Math.ceil(cx + rx)) - x, sh = Math.min(h, Math.ceil(cy + ry)) - y;
  if (sw < 2 || sh < 2) return null;
  const ring = shape.ring.map(([u, v]): Vec2 => [cx + px[0] * u + px[1] * v + x0, cy + px[2] * u + px[3] * v + y0]);
  return { stamp: pictureOf(q, shape, stampPaper(paper), sw, sh, cx - x, cy - y, px), x, y, ring };
}

const srgb = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
/** What the torn rim of this piece shows, 0..1 as its picture has it. */
function rimOf(p: BuiltPiece, layer: Layer): [number, number, number] {
  const mode = p.look.paper.printMode, print = (mode && mode !== 'auto' ? mode : p.paper.defaultPrint) as PrintModeId;
  return tornRim(pieceSides(layer, p, print).core.map(srgb) as [number, number, number]);
}

export const pokePieces = (pieces: BuiltPiece[], layer: Layer, o: PokeOpts): BuiltPiece[] => finish(pokeSteps(pieces, layer, o));

/** The same, written in steps: it stops after each hole (util/stepRunner.ts), so that a card with many new holes keeps the page answering. */
export function* pokeSteps(pieces: BuiltPiece[], layer: Layer, o: PokeOpts): Generator<void, BuiltPiece[]> {
  const young = o.pokes.list.filter((q) => q.f === 2);
  if (!young.length) return yield* poke(pieces, layer, o);
  // (the piece without the new ones is kept with it: holes/whole.ts)
  const old = o.pokes.list.filter((q) => q.f !== 2), before = old.length ? yield* poke(pieces, layer, { ...o, pokes: { v: 1, list: old }, tag: `${o.tag}-1` }) : pieces;
  return (yield* poke(before, layer, { ...o, pokes: { v: 1, list: young } })).map((p, i) => (p === before[i] ? p : { ...p, whole: before[i] }));
}

function* poke(pieces: BuiltPiece[], layer: Layer, o: PokeOpts): Generator<void, BuiltPiece[]> {
  const out: BuiltPiece[] = [];
  for (const p of pieces) {
    const { width: w, height: h } = p;
    // (a piece without a stored grain angle is cut along 0)
    const spots: Spot[] = [];
    for (const q of o.pokes.list) {
      const s = spotIn(q, o, p.x, p.y, w, h, p.paper, p.grainAngle ?? 0, p.look.paper.thicknessMm);
      if (s) spots.push(s);
      yield;
    }
    out.push(pokedPiece(p, layer, o, spots));
    yield;
  }
  return out;
}

function pokedPiece(p: BuiltPiece, layer: Layer, o: PokeOpts, spots: Spot[]): BuiltPiece {
  const { width: w, height: h } = p;
  if (!spots.length) return p;
  const albedo = new Uint8ClampedArray(p.albedo.data), fields = new Float32Array(p.fields);
  const glue = p.glue ? new Uint8ClampedArray(p.glue) : null, ink = p.ink ? { ...p.ink, map: new Uint8ClampedArray(p.ink.map) } : undefined;
  const core = rimOf(p, layer), grip = drawnGrip(p), full = grip && { rgba: grip.rgba.slice(), map: gripAsInk(grip).map };
  let touched = false;
  for (const { stamp: s, x, y } of spots)
    for (let j = 0; j < s.h; j++)
      for (let i = 0; i < s.w; i++) {
        const a = j * s.w + i, k = (y + j) * w + x + i, at = 4 * k;
        const open = s.open[a];
        if (ink) {
          // (ink has no paper of its own: it is gone where the hole is)
          if (open <= 0) continue;
          touched = true;
          albedo[at + 3] *= 1 - open;
          if (full) full.rgba[at + 3] *= 1 - open;
          const pressed = ink.dent ? heightAt(ink.map, k) : 0;
          for (let c = 0; c < 4; c++) ink.map[at + c] *= 1 - open;
          if (ink.dent) setHeight(ink.map, k, pressed * (1 - open));
          continue;
        }
        // (the rim of a hole made just before is no edge any more where this one opens it)
        if (fields[at] <= 0) {
          fields[at] = Math.min(fields[at], Math.max(-p.pad, -s.sdf[a]));
          continue;
        }
        const c = s.core[a], lit = s.lit[a];
        if (c !== 0 || lit !== 1) for (let q = 0; q < 3; q++) albedo[at + q] = (albedo[at + q] * (1 - c) + 255 * core[q] * c) * lit;
        const cut = Math.max(-p.pad, -s.sdf[a]);
        if (cut < fields[at]) {
          fields[at] = cut;
          if (cut <= 0) touched = true;
          if (fields[at + 1] < -0.5) fields[at + 1] = Math.min(fields[at + 1], cut - 24);
        }
        if (open > 0.5) {
          fields[at + 1] = Math.min(0, fields[at + 1]);
          if (glue) glue[at] = glue[at + 1] = glue[at + 2] = glue[at + 3] = 0;
        }
      }
  if (!touched) return p;
  if (ink && grip && full) ink.grip = gripFrom(grip, full.rgba, full.map);
  return { ...p, albedo: { width: w, height: h, data: albedo }, fields, glue, ink, rings: ink ? p.rings : opened(p, spots.map((s) => s.ring), fields), version: `${p.version}:${o.tag}` };
}

/** The outline with the holes: as exact as they were made where they lie clear of everything, else traced again from the picture. */
function opened(p: BuiltPiece, holes: Vec2[][], fields: Float32Array): BuiltPiece['rings'] {
  const inPaper = holes.filter((r) => r.some(([x, y]) => x > p.x && y > p.y && x < p.x + p.width && y < p.y + p.height));
  const box = inPaper.map((r) => [Math.min(...r.map((v) => v[0])), Math.min(...r.map((v) => v[1])), Math.max(...r.map((v) => v[0])), Math.max(...r.map((v) => v[1]))]);
  const meet = box.some((a, i) => box.some((b, j) => j > i && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]));
  if (!meet) {
    const within = inPaper.filter((r) => liesWithin([r], p.rings));
    // (one that lies wholly in what is no paper opens nothing)
    if (within.length === inPaper.length) return [...p.rings, ...within.map((r) => orient(r, false))];
  }
  const sd = new Float32Array(p.width * p.height);
  for (let k = 0; k < sd.length; k++) sd[k] = fields[4 * k];
  return marchingSquares(sd, p.width, p.height, 0, { minVertices: 6 })
    .map((r) => rdp(r, 0.35).map(([x, y]) => [x + p.x, y + p.y] as Vec2))
    .filter((r) => r.length > 2);
}

/** A craft box thing or a seam: wool and thread are parted by the hole. (The tool leaves buttons and eyes alone: they are too hard, holes/make.ts.) */
export function pokeSprite(sprite: Sprite, o: PokeOpts): Sprite {
  const spots = o.pokes.list.map((q) => spotIn(q, o, sprite.x0, sprite.y0, sprite.w, sprite.h, getPaperType('printer'), 0)).filter((s) => s !== null);
  if (!spots.length) return sprite;
  const alb = new Uint8Array(sprite.alb);
  for (const { stamp: s, x, y } of spots) for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) alb[4 * ((y + j) * sprite.w + x + i) + 3] *= 1 - s.open[j * s.w + i];
  return { ...sprite, alb };
}
