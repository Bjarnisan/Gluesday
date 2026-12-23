/**
 * The pictures a leaving piece is drawn from (DOC-165, 175, 180): cut out of the last frame the engine showed, so the first
 * frame of the motion is the very pixels that were on screen. What another piece covered is filled in from the piece's own
 * print. Canvas 2D only; nothing here touches the WebGL renderer.
 */
import type { BuiltPiece } from '../../build/types';
import { ladderToResearch } from '../../model/skill';
import { dyedRim, tornRun } from '../../cut/tornLine';
import { getPaperType } from '../../model/papers';
import { colouredThrough } from '../../model/paperSides';
import { mulberry32, hashSeed } from '../../util/random';
import { thinRings, type PartPlan, type PiecePlan, type Side } from '../plan';
import { FAR_MM, inRings, ringBounds, sidePolygon } from '../rip';
import type { Pt } from '../types';

export type Canvas = HTMLCanvasElement;
export type Ctx = CanvasRenderingContext2D;

export function newCanvas(w: number, h: number): [Canvas, Ctx] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return [c, c.getContext('2d')!];
}

/** Card mm -> device px of the overlay: x = k mm + ox. */
export interface View {
  k: number;
  ox: number;
  oy: number;
}
/** A picture with its place on the card: px (0, 0) sits at (x, y) mm, k px per mm. */
export interface Sprite {
  canvas: Canvas;
  /** What torn dyed-through paper shows inside: the piece's own colour, a little paler. */
  inner?: string;
  k: number;
  x: number;
  y: number;
}

export function ringsPath(rings: readonly (readonly Pt[])[]): Path2D {
  const p = new Path2D();
  for (const r of rings) {
    r.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
    p.closePath();
  }
  return p;
}

/** The engine canvas as it is right now. */
export function takeShot(src: HTMLCanvasElement): Canvas {
  const [c, x] = newCanvas(src.width, src.height);
  x.drawImage(src, 0, 0);
  return c;
}

/** Room around the outline for its own shadow and glue, mm. */
const PATCH_PAD_MM = 5;

/** A rectangle of a shot around an outline, on whole device px (so it is drawn back pixel for pixel). */
export function patchOf(shot: Canvas, view: View, rings: readonly (readonly Pt[])[]): Sprite | null {
  const b = ringBounds(rings);
  const x0 = Math.max(0, Math.floor((b.x0 - PATCH_PAD_MM) * view.k + view.ox)), y0 = Math.max(0, Math.floor((b.y0 - PATCH_PAD_MM) * view.k + view.oy));
  const x1 = Math.min(shot.width, Math.ceil((b.x1 + PATCH_PAD_MM) * view.k + view.ox)), y1 = Math.min(shot.height, Math.ceil((b.y1 + PATCH_PAD_MM) * view.k + view.oy));
  if (x1 <= x0 || y1 <= y0) return null;
  const [c, x] = newCanvas(x1 - x0, y1 - y0);
  x.drawImage(shot, -x0, -y0);
  return { canvas: c, k: view.k, x: (x0 - view.ox) / view.k, y: (y0 - view.oy) / view.k };
}

export interface PrintSource {
  pieces: { piece: BuiltPiece; /** build px -> card mm */ m: readonly [number, number, number, number, number, number] }[];
}

const MAX_PX = 6_000_000;

/**
 * The piece alone: the shot inside its outline, and its own print where something lay on top or it was off screen.
 * `printed`: from the print alone, if there is one (a tilted shot is coarse, and shows the sides of the paper).
 */
export function spriteOf(shot: Canvas, view: View, rings: Pt[][], covers: Path2D | null, print: PrintSource | null, printed = false): Sprite {
  const b = ringBounds(rings);
  let x0 = Math.floor(b.x0 * view.k + view.ox) - 1, y0 = Math.floor(b.y0 * view.k + view.oy) - 1;
  let w = Math.ceil(b.x1 * view.k + view.ox) + 1 - x0, h = Math.ceil(b.y1 * view.k + view.oy) + 1 - y0;
  // a hugely zoomed piece: only what is near the window is worth keeping
  if (w * h > MAX_PX) {
    const nx0 = Math.max(x0, -shot.width / 2), ny0 = Math.max(y0, -shot.height / 2);
    w = Math.min(x0 + w, shot.width * 1.5) - nx0;
    h = Math.min(y0 + h, shot.height * 1.5) - ny0;
    x0 = Math.floor(nx0);
    y0 = Math.floor(ny0);
  }
  const [c, x] = newCanvas(w, h);
  const outside = x0 < 0 || y0 < 0 || x0 + w > shot.width || y0 + h > shot.height;
  const mm = (): void => x.setTransform(view.k, 0, 0, view.k, view.ox - x0, view.oy - y0);
  const outline = ringsPath(rings);
  if (print && (covers || outside || printed)) {
    mm();
    x.save();
    x.clip(outline, 'evenodd');
    for (const { piece, m } of print.pieces) {
      const [pc, px] = newCanvas(piece.width, piece.height);
      const img = px.createImageData(piece.width, piece.height);
      img.data.set(piece.albedo.data);
      for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255; // (its alpha marks the subject, not the paper)
      px.putImageData(img, 0, 0);
      x.save();
      x.transform(...m);
      x.clip(ringsPath(piece.rings), 'evenodd');
      x.drawImage(pc, piece.x, piece.y);
      x.restore();
    }
    x.restore();
    matchTone(x, c, shot, view, x0, y0, thinRings(rings), covers);
    if (printed) return { canvas: c, k: view.k, x: (x0 - view.ox) / view.k, y: (y0 - view.oy) / view.k };
  }
  // the shot goes on top, wherever nothing covered the piece
  const [s, sx] = newCanvas(w, h);
  sx.drawImage(shot, -x0, -y0);
  sx.globalCompositeOperation = 'destination-in';
  sx.setTransform(view.k, 0, 0, view.k, view.ox - x0, view.oy - y0);
  sx.fill(outline, 'evenodd');
  if (covers) {
    sx.globalCompositeOperation = 'destination-out';
    sx.fill(covers);
    sx.lineWidth = 0.35;
    sx.stroke(covers); // (the thin contact shadow along the covering edge)
  }
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.drawImage(s, 0, 0);
  return { canvas: c, k: view.k, x: (x0 - view.ox) / view.k, y: (y0 - view.oy) / view.k };
}

/**
 * Brings the plain print to the light and ink of the photographed part: one straight line per colour channel, fitted to the
 * points both show (print darkens, light tints; a single factor would turn white margins pink next to a green print).
 */
function matchTone(x: Ctx, c: Canvas, shot: Canvas, view: View, x0: number, y0: number, rings: Pt[][], covers: Path2D | null): void {
  const N = 40;
  const [, a] = newCanvas(N, N);
  const [, b] = newCanvas(N, N);
  a.imageSmoothingQuality = b.imageSmoothingQuality = 'medium';
  a.drawImage(c, 0, 0, N, N);
  b.drawImage(shot, x0, y0, c.width, c.height, 0, 0, N, N);
  const A = a.getImageData(0, 0, N, N).data, B = b.getImageData(0, 0, N, N).data;
  const both: number[] = [];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const X = x0 + ((i + 0.5) / N) * c.width, Y = y0 + ((j + 0.5) / N) * c.height;
      if (X < 2 || Y < 2 || X > shot.width - 2 || Y > shot.height - 2) continue;
      const mx = (X - view.ox) / view.k, my = (Y - view.oy) / view.k;
      const o = (j * N + i) * 4;
      if (A[o + 3] < 250 || !inRings(rings, mx, my) || (covers && a.isPointInPath(covers, mx, my))) continue;
      both.push(o);
    }
  if (both.length < 8) return;
  const img = x.getImageData(0, 0, c.width, c.height);
  for (let ch = 0; ch < 3; ch++) {
    const { slope, base } = fitLine(both.map((o) => [A[o + ch], B[o + ch]]));
    const lut = Uint8ClampedArray.from({ length: 256 }, (_, v) => base + slope * v);
    for (let q = ch; q < img.data.length; q += 4) img.data[q] = lut[img.data[q]];
  }
  x.putImageData(img, 0, 0);
}

/** Least squares through the points, pulled towards a plain shift when they hardly vary. */
export function fitLine(pts: readonly (readonly [number, number])[]): { slope: number; base: number } {
  const n = pts.length;
  let mx = 0, my = 0, xx = 0, xy = 0;
  for (const [x, y] of pts) {
    mx += x / n;
    my += y / n;
  }
  for (const [x, y] of pts) {
    xx += ((x - mx) * (x - mx)) / n;
    xy += ((x - mx) * (y - my)) / n;
  }
  const PULL = 120;
  const slope = Math.min(1.3, Math.max(0.5, (xy + 0.9 * PULL) / (xx + PULL)));
  return { slope, base: my - slope * mx };
}

// ---- torn edges ----------------------------------------------------------------------------------------------------------------

/** The colour inside the paper: its white core, or for dyed-through paper the dye itself, a little paler where it tore. */
function innerColour(sprite: Sprite, plan: PiecePlan): string {
  const p = getPaperType(plan.paper.id);
  if (!(plan.own || p.dyedThrough) || (plan.kind !== 'paper' && plan.kind !== 'letter')) return p.coreColor;
  if (sprite.inner) return sprite.inner;
  const [, x] = newCanvas(1, 1);
  x.drawImage(sprite.canvas, 0, 0, 1, 1);
  const [r, g, b, a] = x.getImageData(0, 0, 1, 1).data;
  return (sprite.inner = a ? `rgb(${dyedRim([r, g, b]).join(', ')})` : p.coreColor);
}

/** The torn edge of one side of a tear: the inside of the paper, with a little fluff. */
function drawRim(x: Ctx, plan: PiecePlan, side: Side, seed: number, core: string): void {
  const p = getPaperType(plan.paper.id);
  const rng = mulberry32(hashSeed(seed, 'rim', side.left ? 1 : 0));
  const s = side.left ? -1 : 1;
  const n = side.path.length;
  // (as wide as the tear cut's rule makes it: a half that lands on the desk can be fetched back, and looks the same there)
  const along = tornRun(side.path, { paper: { id: plan.paper.id, tearCoreMm: plan.paper.tearCoreMm, tearFibreMm: plan.paper.tearFibreMm }, r: plan.tearR ?? ladderToResearch(0.5), dyed: !!plan.own, out: s, grain: plan.grain });
  const inner: Pt[] = along.map((q) => [q.x - q.nx * q.gap, q.y - q.ny * q.gap]);
  const edge: Pt[] = along.map((q) => [q.x, q.y]);
  x.save();
  x.globalCompositeOperation = 'source-atop';
  x.fillStyle = core;
  // (a dyed sheet has only loose fibres there, fading inwards on the card: half as strong on the average)
  x.globalAlpha = plan.own ? 0.45 : 1;
  x.fill(ringsPath([[...edge, ...inner.reverse()]]), 'nonzero');
  x.restore();
  if (p.edgeFuzz <= 0) return;
  x.strokeStyle = core;
  x.lineCap = 'round';
  x.lineWidth = 0.12 + 0.07 * p.edgeFuzz;
  x.globalAlpha = 0.85;
  x.beginPath();
  for (let i = 1; i < n - 1; i++) {
    const [px, py] = side.path[i];
    if (rng() > 0.4 + 0.45 * p.edgeFuzz || !inRings(plan.rings, px, py)) continue;
    const a = side.path[i - 1], b = side.path[i + 1];
    const dir = Math.atan2(b[1] - a[1], b[0] - a[0]) - (Math.PI / 2) * s + (rng() - 0.5) * 1.6;
    const len = Math.max(0.7, plan.paper.tearFibreMm) * (0.3 + 0.9 * rng()) * (side.left ? 0.6 : 1);
    x.moveTo(px, py);
    x.lineTo(px + Math.cos(dir) * len, py + Math.sin(dir) * len);
  }
  x.stroke();
  x.globalAlpha = 1;
}

/** Narrows the clip to one side of a tear. */
function clipSide(x: Ctx, s: Side): void {
  if (!s.bite) return x.clip(ringsPath([sidePolygon(s.path, FAR_MM, s.left)]));
  if (s.left) return x.clip(ringsPath([s.path]));
  // everything but the bite
  const all: Pt[] = [[-FAR_MM, -FAR_MM], [FAR_MM, -FAR_MM], [FAR_MM, FAR_MM], [-FAR_MM, FAR_MM]];
  x.clip(ringsPath([all, s.path]), 'evenodd');
}

/** Draws the sprite, clipped to some sides of tears, with their rims, in card mm (the transform is already set). */
function drawPart(x: Ctx, sprite: Sprite, plan: PiecePlan, sides: readonly Side[]): void {
  x.save();
  for (const s of sides) clipSide(x, s);
  x.drawImage(sprite.canvas, sprite.x, sprite.y, sprite.canvas.width / sprite.k, sprite.canvas.height / sprite.k);
  x.restore();
  if (sides.length) {
    const core = innerColour(sprite, plan);
    for (const s of sides) drawRim(x, plan, s, plan.outcome.seed, core);
  }
  // (a rim must not reach past the other tears)
  if (sides.length > 1) {
    x.save();
    x.globalCompositeOperation = 'destination-in';
    for (const s of sides.slice(1)) clipSide(x, s);
    x.restore();
  }
}

/** The colour of its back when it is one colour all through (model/paperSides.ts), else null: the paper type has it. A letter has its own picture for that. */
export function ownBack(plan: PiecePlan): string | null {
  const p = getPaperType(plan.paper.id);
  if (plan.kind === 'sticker' || plan.kind === 'tape' || !colouredThrough(p, !plan.own)) return null;
  return plan.tint ?? (p.dyedThrough ? p.backColor : null);
}

/** The back of the paper with the same outline. */
function backOf(front: Canvas, plan: PiecePlan): Canvas {
  const p = getPaperType(plan.paper.id);
  const [c, x] = newCanvas(front.width, front.height);
  x.drawImage(front, 0, 0);
  // a dyed sheet is the same colour right through: its back is its own colour, not white
  const own = ownBack(plan);
  if (!plan.tint && plan.kind === 'letter' && colouredThrough(p, !plan.own)) return c;
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = plan.kind === 'sticker' ? '#f3f1ea' : plan.kind === 'tape' ? '#e9e4d2' : own ?? p.backColor;
  x.fillRect(0, 0, c.width, c.height);
  // a little of the print shows through thin paper
  x.globalCompositeOperation = 'source-atop';
  x.globalAlpha = plan.kind === 'tape' ? 0.6 : Math.min(0.5, 0.05 + p.showThrough + p.translucency * 0.6);
  x.drawImage(front, 0, 0);
  return c;
}

/** A part turned so that it bends (or tears) along its x axis: strips of it are upright slices, which draw fast. */
export interface Bar {
  front: Canvas;
  back: Canvas;
  k: number;
  /** Card mm of the bar's start, halfway up; its length and width, mm; the angle of its x axis. */
  o: Pt;
  L: number;
  W: number;
  angle: number;
}
/** Motion hides fine detail: bars and parts are kept to about this many px. */
const BAR_PX = 1_000_000;
const BAR_PAD = 1.5;

export function makeBar(sprite: Sprite, plan: PiecePlan, angle: number, sides: readonly Side[], rings: Pt[][] = plan.rings): Bar {
  const c = Math.cos(angle), s = Math.sin(angle);
  // (`rings`: what the bar has to span, so that a part is not peeled through the empty space beside it)
  const b = ringBounds(rings.map((r) => r.map(([x, y]): Pt => [x * c + y * s, -x * s + y * c])));
  const x0 = b.x0 - BAR_PAD, y0 = b.y0 - BAR_PAD;
  const L = b.x1 - b.x0 + 2 * BAR_PAD, W = b.y1 - b.y0 + 2 * BAR_PAD;
  const k = Math.min(sprite.k, Math.sqrt(BAR_PX / (L * W)));
  const [front, x] = newCanvas(L * k, W * k);
  x.setTransform(k * c, -k * s, k * s, k * c, -x0 * k, -y0 * k);
  drawPart(x, sprite, plan, sides);
  const v = y0 + W / 2;
  return { front, back: backOf(front, plan), k, o: [x0 * c - v * s, x0 * s + v * c], L, W, angle };
}

/** A part as a flat picture centred on it: for tosses and as the texture of a crumple. */
export interface PartPicture {
  front: Canvas;
  k: number;
  wMm: number;
  hMm: number;
}
export function makePart(sprite: Sprite, plan: PiecePlan, part: PartPlan): PartPicture {
  const b = ringBounds(part.outline);
  const [cx, cy] = part.centre;
  const wMm = 2 * Math.max(b.x1 - cx, cx - b.x0) + 2 * BAR_PAD, hMm = 2 * Math.max(b.y1 - cy, cy - b.y0) + 2 * BAR_PAD;
  const k = Math.min(sprite.k, Math.sqrt(BAR_PX / (wMm * hMm)));
  const [front, x] = newCanvas(wMm * k, hMm * k);
  x.setTransform(k, 0, 0, k, (wMm / 2 - cx) * k, (hMm / 2 - cy) * k);
  drawPart(x, sprite, plan, part.sides);
  return { front, k, wMm, hMm };
}
