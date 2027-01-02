/** What lies where on a card, from its built pieces: colours, edges, who is on top. Card mm, y down. Pure. */
import { colouredThrough } from '../model/paperSides';
import { getPaperType } from '../model/papers';
import type { Project } from '../model/types';
import type { BuiltPiece } from '../build/types';
import type { RenderLayer } from '../render/contracts';
import { clamp01, noise2 } from '../glue/noise';
import { roughOf } from '../build/marks/bite';
import { reliefOf, type SheetSpot } from '../build/marks/relief';
import { cardSheet, sheetOf } from '../build/marks/sheets';
import { finish } from '../util/steps';

export type V3 = [number, number, number];
export type P = [number, number];
/** An affine map: x' = a x + c y + e, y' = b x + d y + f. */
export type M = [number, number, number, number, number, number];

export const times = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export const inverse = ([a, b, c, d, e, f]: M): M | null => {
  const q = a * d - b * c;
  return Math.abs(q) < 1e-12 ? null : [d / q, -b / q, -c / q, a / q, (c * f - d * e) / q, (b * e - a * f) / q];
};
export const put = (m: M, x: number, y: number): P => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

export interface Lying {
  /** Its place in RenderInput.layers. */
  n: number;
  rl: RenderLayer;
  piece: BuiltPiece;
  /** Layer px -> card mm, and card mm -> texel of the piece. */
  to: M;
  from: M;
  box: [number, number, number, number];
  /** sRGB, 0..1: the middling colour of its face. */
  color: V3;
  /** Its colour comes off: soft dyed paper. 0 = nothing does (a print, foil, a sticker), 1 = construction paper. */
  chalky: number;
  /** A photo, or words: nothing is laid over it. */
  spared: boolean;
  /** mm of the card for one texel. */
  mm: number;
}
export interface Edge { at: P; /** Out of the paper. */ out: P; /** 0 a straight edge, 1 a sharp corner that sticks out. */ sticks: number }
/** A sheet at a place: how rough it is to what goes over it, and how high it stands there (0 its deepest pit, 1 its highest bump). */
export interface Tooth { rough: number; high: number }
/** The bumps of a sheet; where the graphics card that bakes the paper is not to be had (gpu/loss.ts), ones of our own: no mark is worth a picture that fails. */
function bumpsOf(s: SheetSpot): (x: number, y: number) => number {
  try {
    return reliefOf(s);
  } catch {
    return (x, y) => clamp01(0.5 + 1.6 * (0.6 * noise2(1.7 * (x + s.spot[0]), 1.7 * (y + s.spot[1]), 5) + 0.4 * noise2(3.9 * x, 3.9 * y, 6) - 0.5));
  }
}
/** What is seen at a place: a piece, or the card itself (null); `color` of it. */
export interface Seen { on: Lying | null; color: V3 }

/** How easily the colour of a paper comes off. */
const CHALKY: Partial<Record<string, number>> = { construction: 1, tissue: 0.8, crepe: 1, handmade: 0.6, cardstock: 0.45, kraft: 0.25, newspaper: 0.5, printer: 0.3, felt: 0 };
export const lightOf = ([r, g, b]: V3): number => 0.2126 * r ** 2.2 + 0.7152 * g ** 2.2 + 0.0722 * b ** 2.2;
export const hex = (c: string): V3 => { const n = parseInt(c.replace('#', '').slice(0, 6), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

/** Signed distance (mm, + on the paper) to the cut edge at a card place; -Infinity beyond the piece's picture. */
export function inside(q: Lying, x: number, y: number): number {
  const [u, v] = put(q.from, x, y), i = Math.floor(u), j = Math.floor(v), { width, height, fields } = q.piece;
  return i < 0 || j < 0 || i >= width || j >= height ? -Infinity : fields[4 * (j * width + i)] * q.mm;
}
/** The same beyond the piece's picture too, where it is only about right: how far it is to the picture, and on from there. */
export function offEdge(q: Lying, x: number, y: number): number {
  const [u, v] = put(q.from, x, y), { width, height, fields } = q.piece, i = Math.min(width - 1, Math.max(0, Math.floor(u))), j = Math.min(height - 1, Math.max(0, Math.floor(v)));
  return fields[4 * (j * width + i)] * q.mm - q.mm * Math.hypot(Math.max(0, -u, u - width), Math.max(0, -v, v - height));
}
/** Which way is out of the piece round here, by some mm of its edge: at a notch or a step the edge itself may look anywhere. */
export function facing(q: Lying, [x, y]: P, r = 5): P {
  let a = 0, b = 0;
  for (let i = 0; i < 16; i++) { const c = Math.cos((i * Math.PI) / 8), s = Math.sin((i * Math.PI) / 8), d = Math.max(-r, Math.min(r, offEdge(q, x + r * c, y + r * s))); a -= c * d; b -= s * d; }
  const l = Math.hypot(a, b);
  return l > 1e-6 ? [a / l, b / l] : [1, 0];
}

export class Ground {
  readonly pieces: Lying[] = [];
  readonly w: number;
  readonly h: number;
  readonly card: V3;
  /** Null: a picture is printed on the card, and what it shows is not for dirt. */
  readonly plain: boolean;

  /** `layers` null: they are laid on it afterwards (inSteps). */
  constructor(readonly project: Project, layers: readonly RenderLayer[] | null, pxPerMm: number) {
    this.w = project.canvas.widthPx / pxPerMm;
    this.h = project.canvas.heightPx / pxPerMm;
    this.card = hex(project.background.paper.tint ?? project.background.color);
    this.plain = !project.background.imageAssetId;
    if (layers) finish(this.lay(layers, pxPerMm));
  }
  /** The same for a page that goes on answering: every outline and the colour of every piece of a full card are looked at, which was one stop. */
  static *inSteps(project: Project, layers: readonly RenderLayer[], pxPerMm: number): Generator<void, Ground> {
    const g = new Ground(project, null, pxPerMm);
    yield* g.lay(layers, pxPerMm);
    return g;
  }
  private *lay(layers: readonly RenderLayer[], pxPerMm: number): Generator<void, void> {
    const k = 1 / pxPerMm;
    for (const [n, rl] of layers.entries()) {
      if ((rl.layer.opacity ?? 1) < 0.9 || !rl.built || rl.built.craft) continue;
      yield;
      const L = rl.layerMatrix, to: M = [L[0] * k, L[1] * k, L[3] * k, L[4] * k, L[6] * k, L[7] * k];
      for (const piece of rl.built.pieces) {
        if (piece.ink || !piece.rings.length) continue;
        const back = inverse(times(to, [1, 0, 0, 1, piece.x, piece.y]));
        if (!back) continue;
        const box: Lying['box'] = [Infinity, Infinity, -Infinity, -Infinity];
        for (const r of piece.rings) for (const [x, y] of r) { const [X, Y] = put(to, x, y); box[0] = Math.min(box[0], X); box[1] = Math.min(box[1], Y); box[2] = Math.max(box[2], X); box[3] = Math.max(box[3], Y); }
        const { kind } = rl.layer, dyed = piece.look.paper.printMode === 'none' || colouredThrough(piece.paper, false) && kind !== 'image';
        this.pieces.push({
          n, rl, piece, to, from: back, box, mm: Math.sqrt(Math.abs(to[0] * to[3] - to[1] * to[2])), color: meanColour(piece),
          chalky: dyed && kind !== 'image' && piece.look.paper.vinyl === undefined ? (CHALKY[piece.paper.id] ?? 0) : 0,
          spared: kind === 'image' || kind === 'text',
        });
      }
    }
  }

  /** The top of everything up to layer `below` (all of it, if absent) at a place; null beside the card with nothing there. */
  at(x: number, y: number, below = Infinity): Seen | null {
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const q = this.pieces[i];
      if (q.n >= below || x < q.box[0] || y < q.box[1] || x > q.box[2] || y > q.box[3] || inside(q, x, y) <= 0) continue;
      return { on: q, color: q.color };
    }
    return x > 0 && y > 0 && x < this.w && y < this.h && this.plain ? { on: null, color: this.card } : null;
  }

  private readonly teeth = new Map<Lying | null, { rough: number; high: (x: number, y: number) => number }>();
  /** The tooth of whatever lies on top up to layer `below` at a place: the bumps that Standard draws there (build/marks/relief.ts). */
  toothAt(x: number, y: number, below = Infinity): Tooth {
    const q = this.at(x, y, below)?.on ?? null;
    let t = this.teeth.get(q);
    if (!t) {
      const s = q ? sheetOf(q.rl, q.piece) : cardSheet(this.project);
      this.teeth.set(q, (t = { rough: roughOf(s.paper), high: bumpsOf(s) }));
    }
    const [u, v] = q ? put(q.from, x, y) : [x, y], k = q ? q.mm : 1;
    return { rough: t.rough, high: t.high(u * k, v * k) };
  }

  /** Is the card's own sheet one plain rectangle of soft paper? (A card with a shape, a torn or burnt one has no four corners.) */
  get square(): boolean {
    const p = this.project;
    return this.plain && p.background.edge === 'clean' && !p.background.shape && !p.burn && !getPaperType(p.background.paper.type).metallic;
  }
}

function meanColour({ albedo: { data, width, height }, fields }: BuiltPiece): V3 {
  const sum = [0, 0, 0], step = Math.max(1, Math.round(Math.sqrt((width * height) / 900)));
  let n = 0;
  for (let y = step >> 1; y < height; y += step) for (let x = step >> 1; x < width; x += step) {
    const i = 4 * (y * width + x);
    if (fields[i] <= 1) continue;
    for (let c = 0; c < 3; c++) sum[c] += data[i + c] / 255;
    n++;
  }
  return n ? [sum[0] / n, sum[1] / n, sum[2] / n] : [0.8, 0.8, 0.8];
}

/** The cut edge of a piece, a point every `step` mm. */
export function edgesOf(q: Lying, step = 1): Edge[] {
  const out: Edge[] = [];
  for (const ring of q.piece.rings) {
    const r = ring.map(([x, y]) => put(q.to, x, y)), at: P[] = [];
    let left = step / 2;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (; left < l; left += step) at.push([a[0] + ((b[0] - a[0]) * left) / l, a[1] + ((b[1] - a[1]) * left) / l]);
      left -= l;
    }
    const n = at.length, far = Math.max(1, Math.round(3.5 / step));
    if (n < 4 * far) continue;
    for (let i = 0; i < n; i++) {
      const a = at[(i + n - far) % n], p = at[i], b = at[(i + far) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      let nx = dy / l, ny = -dx / l;
      if (inside(q, p[0] + 0.7 * nx, p[1] + 0.7 * ny) > inside(q, p[0] - 0.7 * nx, p[1] - 0.7 * ny)) { nx = -nx; ny = -ny; }
      // (how far the edge stands out over the line from before to behind it)
      const over = ((p[0] - (a[0] + b[0]) / 2) * nx + (p[1] - (a[1] + b[1]) / 2) * ny) / 3.5;
      out.push({ at: p, out: [nx, ny], sticks: Math.min(1, Math.max(0, over * 1.5)) });
    }
  }
  return out;
}
