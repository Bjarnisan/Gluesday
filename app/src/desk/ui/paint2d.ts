/**
 * The first DeskPainter (types.ts): scraps on a 2D canvas laid over the viewport. It draws what a scrap is made of: the paper
 * with its fibres and the rest of the print (mirrored and faint when it lies on its face), the edge its tool left, its
 * thickness and its shadow in the desk's own light. Sizes are millimetres, so edges look the same at every zoom.
 *
 * It decides nothing about what lies where; a WebGL pass in the renderer can take its place behind the same interface.
 */
import { dyedRim, tornRun } from '../../cut/tornLine';
import { ladderToResearch } from '../../model/skill';
import { getPaperType } from '../../model/papers';
import { colouredThrough, sidesOf } from '../../model/paperSides';
import type { GlueTypeId, ID, RGB, TapeKind } from '../../model/types';
import { hashSeed, mulberry32 } from '../../util/random';
import { pictureOf } from '../pictures';
import { DESK_UNIT_MM, type DeskPainter, DeskPaper, DeskScene, DeskView, PlacedScrap, ScrapKind, ScrapShape } from '../types';

/** The picture of an asset, or null while it is loading or gone (the paper is drawn blank). */
export type PictureSource = (id: ID) => CanvasImageSource | null;

// ---- colour ------------------------------------------------------------------------------------------------------------

type C3 = readonly [number, number, number];
export const toLin = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);
export const rgbOf = (hex: RGB): C3 => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as unknown as C3;
/** A paper colour as it looks in this light, `k` times as bright. */
export function lit(hex: RGB, light: C3, k = 1, alpha = 1): string {
  const c = rgbOf(hex).map((v, i) => Math.round(255 * Math.max(0, toSrgb(toLin(v) * light[i] * k))));
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}
const mix = (a: RGB, b: RGB, k: number): RGB => {
  const x = rgbOf(a), y = rgbOf(b);
  return `#${x.map((v, i) => Math.round(255 * (v + (y[i] - v) * k)).toString(16).padStart(2, '0')).join('')}`;
};

export function faceColour(p: DeskPaper, part: number): RGB {
  const c = Array.isArray(p.c) ? p.c[part % p.c.length] : p.c;
  return c ?? getPaperType(p.t).baseColor;
}
/** Something is printed on it (`own`: it shows the colour of its paper). */
const printed = (p: DeskPaper): boolean => !!p.pic || !p.own;
/** The back and the inside (model/paperSides.ts): the paper's own colour all through, or its unprinted side and pale core. */
const sides = (p: DeskPaper, part: number) => sidesOf(getPaperType(p.t), faceColour(p, part), printed(p), (hex) => hex);
export const backColour = (p: DeskPaper, part: number): RGB => sides(p, part).back;

/** Height above the desk that throws the shadow, mm. */
function liftMm(s: ScrapShape, r: number): number {
  const t = getPaperType(s.paper.t).thicknessMm;
  const FLAT: Partial<Record<ScrapKind, number>> = { sheet: 0.5, piece: 0.6, half: 0.9, liner: 0.4, letter: 0.4, snip: 0.7, strip: 0.9, hole: 0.3, dot: 0.2 + ((s.seed >>> 7) % 100) / 220, sliver: 0.25, char: 0.25, ash: 0.15, 'tape-end': 0.3 };
  return s.kind === 'ball' || s.kind === 'wad' ? r * 0.75 : t + (FLAT[s.kind] ?? 0.3);
}

const GLUE_LOOK: Readonly<Record<GlueTypeId, { c: RGB; a: number; shine: number }>> = {
  none: { c: '#ffffff', a: 0, shine: 0 },
  'glue-stick': { c: '#e9e6f2', a: 0.24, shine: 0.05 },
  pva: { c: '#f4f3ee', a: 0.34, shine: 0.3 },
  spray: { c: '#efeee8', a: 0.12, shine: 0 },
  'rubber-cement': { c: '#dfc58c', a: 0.4, shine: 0.22 },
  'hot-glue': { c: '#f3e9c9', a: 0.62, shine: 0.45 },
  'glitter-glue': { c: '#e4d3ee', a: 0.42, shine: 0.35 },
  'foam-pads': { c: '#ffffff', a: 0, shine: 0 },
  'tape-corners': { c: '#ffffff', a: 0, shine: 0 },
  stitched: { c: '#ffffff', a: 0, shine: 0 },
};
const TAPE_ALPHA: Readonly<Record<TapeKind, number>> = { clear: 0.38, masking: 0.93, washi: 0.86, duct: 1, electrical: 1, glitter: 1 };

// ---- fibres ------------------------------------------------------------------------------------------------------------

const TILE_PX = 256, TILE_MM = 24;
let fibres: HTMLCanvasElement | null = null;
/** A tile of paper fibres, light and dark, that repeats without a seam. */
function fibreTile(): HTMLCanvasElement {
  if (fibres) return fibres;
  const c = document.createElement('canvas');
  c.width = c.height = TILE_PX;
  const g = c.getContext('2d')!;
  const r = mulberry32(hashSeed('desk', 'fibres'));
  g.lineCap = 'round';
  for (let i = 0; i < 2600; i++) {
    const x = r() * TILE_PX, y = r() * TILE_PX, a = (r() - 0.5) * 1.5, l = 2 + 7 * r(), b = (r() - 0.5) * 5;
    g.strokeStyle = r() < 0.5 ? `rgba(0,0,0,${0.03 + 0.07 * r()})` : `rgba(255,255,255,${0.03 + 0.08 * r()})`;
    g.lineWidth = 0.4 + 0.6 * r();
    for (const ox of [-TILE_PX, 0, TILE_PX])
      for (const oy of [-TILE_PX, 0, TILE_PX]) {
        if (x + ox < -20 || x + ox > TILE_PX + 20 || y + oy < -20 || y + oy > TILE_PX + 20) continue;
        g.beginPath();
        g.moveTo(x + ox, y + oy);
        g.quadraticCurveTo(x + ox + Math.cos(a) * l * 0.5 - b, y + oy + Math.sin(a) * l * 0.5 + b, x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
        g.stroke();
      }
  }
  return (fibres = c);
}

// ---- outlines ----------------------------------------------------------------------------------------------------------

interface Prepared {
  /** The paper (even-odd). */
  body: Path2D;
  /** The edge the tool cut; null when none of it is. */
  cut: Path2D | null;
  /** The cut edge and the rip as lines of points, for bands of uneven width. */
  cutLines: Line[];
  ripLines: Line[];
  bands: Map<string, Path2D>;
  /** Which way is out of the paper along a line (cut/tornLine.ts TornRunOpts.out). */
  out: 1 | -1;
  /** Largest distance from the middle, mm. */
  r: number;
}
type Line = { pts: readonly (readonly [number, number])[]; close: boolean };

/**
 * A band along a line whose width wanders between about 0.4 and 1.6 times `mm`: torn fibres and scorch marks are never even.
 * It is as wide on both sides of the line; the caller clips it to the paper.
 */
function band(p: Prepared, which: 'cut' | 'rip', mm: number, seed: number): Path2D {
  const key = `${which}${mm.toFixed(3)}`;
  const hit = p.bands.get(key);
  if (hit) return hit;
  const path = new Path2D();
  const r = mulberry32(hashSeed(seed, which, Math.round(mm * 1000)));
  const ph = [r() * 9, r() * 9, r() * 9];
  for (const { pts, close } of which === 'cut' ? p.cutLines : p.ripLines) {
    const step = Math.max(0.35, mm * 0.5);
    let s = 0;
    let last: { a: number[]; b: number[] } | null = null;
    const n = close ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 1e-9) continue;
      const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
      const m = Math.max(1, Math.round(l / step));
      for (let j = 0; j <= m; j++) {
        const q = (l * j) / m, x = a[0] + ((b[0] - a[0]) * j) / m, y = a[1] + ((b[1] - a[1]) * j) / m;
        const u = (s + q) / Math.max(0.8, mm);
        const w = mm * Math.max(0.35, 0.95 + 0.34 * Math.sin(u * 0.55 + ph[0]) + 0.24 * Math.sin(u * 1.7 + ph[1]) + 0.3 * (r() - 0.5));
        const now = { a: [x + nx * w, y + ny * w], b: [x - nx * w, y - ny * w] };
        if (last) {
          path.moveTo(last.a[0], last.a[1]);
          path.lineTo(now.a[0], now.a[1]);
          path.lineTo(now.b[0], now.b[1]);
          path.lineTo(last.b[0], last.b[1]);
          path.closePath();
        }
        last = now;
      }
      s += l;
    }
  }
  p.bands.set(key, path);
  return path;
}
/**
 * The band of a tear along a line, as wide as the tear cut's rule says (cut/tornLine.ts tornRun) times `k`. It lies on
 * both sides of the line; the caller clips it to the paper.
 */
function tearBand(p: Prepared, which: 'cut' | 'rip', paper: DeskPaper, dyed: boolean, k: number): Path2D {
  const key = `tear ${which}${k}${dyed}`;
  const hit = p.bands.get(key);
  if (hit) return hit;
  const t = getPaperType(paper.t);
  const path = new Path2D();
  for (const { pts, close } of which === 'cut' ? p.cutLines : p.ripLines) {
    const along = tornRun(close ? [...pts, pts[0]] : pts, { paper: { id: paper.t, tearCoreMm: t.tearCoreMm, tearFibreMm: t.tearFiberMm }, r: paper.r ?? ladderToResearch(0.5), dyed, out: p.out, grain: paper.g });
    for (let i = 1; i < along.length; i++) {
      const a = along[i - 1], b = along[i], u = a.gap * k, w = b.gap * k;
      path.moveTo(a.x + a.nx * u, a.y + a.ny * u);
      path.lineTo(b.x + b.nx * w, b.y + b.ny * w);
      path.lineTo(b.x - b.nx * w, b.y - b.ny * w);
      path.lineTo(a.x - a.nx * u, a.y - a.ny * u);
      path.closePath();
    }
  }
  p.bands.set(key, path);
  return path;
}

const prepared = new WeakMap<ScrapShape['rings'], Prepared>();
function prepare(s: ScrapShape): Prepared {
  const hit = prepared.get(s.rings);
  if (hit) return hit;
  const body = new Path2D();
  const cutLines: Line[] = [];
  let r = 0;
  const trace = (p: Path2D, ring: readonly (readonly [number, number])[], from: number, to: number, close: boolean): void => {
    p.moveTo(ring[from][0], ring[from][1]);
    for (let i = from + 1; i <= to; i++) p.lineTo(ring[i][0], ring[i][1]);
    if (close) p.closePath();
  };
  for (const ring of s.rings) {
    trace(body, ring, 0, ring.length - 1, true);
    for (const [x, y] of ring) r = Math.max(r, Math.hypot(x, y));
  }
  let cut: Path2D | null = null;
  const span = s.edge.span;
  if (span === 'all') {
    cut = new Path2D();
    // (a sheet with windows: the windows are the cut edge, its own border is the edge of the paper as bought)
    s.rings.forEach((ring, i) => (i || (s.kind !== 'sheet' && !(s.kind === 'liner' && s.rings.length > 1))) && (trace(cut!, ring, 0, ring.length - 1, true), cutLines.push({ pts: ring, close: true })));
  } else if (span !== 'none') {
    cut = new Path2D();
    trace(cut, s.rings[span.ring], span.from, span.to, false);
    cutLines.push({ pts: s.rings[span.ring].slice(span.from, span.to + 1), close: false });
  }
  const ripLines = (s.rip ?? []).map((q): Line => ({ pts: s.rings[q.ring].slice(q.from, q.to + 1), close: false }));
  // (the sign of the outer ring's area: its holes run the other way round, so it holds for them too)
  const first = s.rings[0] ?? [];
  const twice = first.reduce((a, [x, y], i) => a + x * first[(i + 1) % first.length][1] - first[(i + 1) % first.length][0] * y, 0);
  const out: Prepared = { body, cut, cutLines, ripLines, bands: new Map(), r, out: twice < 0 ? -1 : 1 };
  prepared.set(s.rings, out);
  return out;
}

type Pt = readonly [number, number];
/** Triangles between scattered points in a ring and its outline: rings of points at uneven depths, stitched by angle. */
function crumple(ring: readonly Pt[], radius: number, r: () => number): (readonly [Pt, Pt, Pt])[] {
  const ang = (q: Pt): number => Math.atan2(q[1], q[0]);
  const rings: Pt[][] = [[...ring].sort((a, b) => ang(a) - ang(b))];
  for (const [f, m] of [[0.8, 17], [0.55, 12], [0.28, 6]] as const)
    rings.push(Array.from({ length: m }, (_, i): Pt => {
      const a = ((i + 0.85 * (r() - 0.5)) / m) * 2 * Math.PI + f * 4;
      const d = radius * Math.min(0.88, f * (0.74 + 0.5 * r()));
      return [Math.cos(a) * d, Math.sin(a) * d];
    }).sort((a, b) => ang(a) - ang(b)));
  const out: (readonly [Pt, Pt, Pt])[] = [];
  for (let j = 0; j + 1 < rings.length; j++) {
    const A = rings[j], B = rings[j + 1];
    let i = 0, q = 0;
    while (i < A.length || q < B.length) {
      const a = A[i % A.length], b = B[q % B.length];
      const na = i < A.length ? (i + 1 < A.length ? ang(A[i + 1]) : ang(A[0]) + 2 * Math.PI) : Infinity;
      const nb = q < B.length ? (q + 1 < B.length ? ang(B[q + 1]) : ang(B[0]) + 2 * Math.PI) : Infinity;
      if (na <= nb) out.push([a, A[(i + 1) % A.length], b]), i++;
      else out.push([a, B[(q + 1) % B.length], b]), q++;
    }
  }
  const last = rings[rings.length - 1];
  const mid: Pt = [(r() - 0.5) * 0.12 * radius, (r() - 0.5) * 0.12 * radius];
  last.forEach((a, i) => out.push([a, last[(i + 1) % last.length], mid]));
  return out;
}

// ---- the painter -------------------------------------------------------------------------------------------------------

/** A scrap as drawn: its picture, for one size, face, turn and light. */
interface Sprite {
  img: ImageBitmap;
  k: number;
  rot: number;
  faceDown: boolean;
  light: string;
  pic: CanvasImageSource | null;
}
/** Scraps bigger than this on the screen are drawn directly, and all sprites together hold at most this many px. */
const SPRITE_PX = 1_200_000, SPRITES_PX = 36_000_000;

export class DeskPaint2D implements DeskPainter {
  /** Where the pen draws: the canvas itself, or the sheet a sprite is made on. */
  private g: CanvasRenderingContext2D;
  private readonly home: CanvasRenderingContext2D;
  private readonly sprites = new Map<ScrapShape['rings'], Sprite>();
  private spritePx = 0;
  /** What this picture spent on sprites so far, ms. */
  private spent = 0;
  private bench: OffscreenCanvas | null = null;
  constructor(private readonly canvas: HTMLCanvasElement, private readonly picture: PictureSource) {
    const g = canvas.getContext('2d');
    if (!g) throw new Error('no 2D canvas');
    this.g = this.home = g;
  }

  private drop(key: ScrapShape['rings'], sp: Sprite): void {
    this.spritePx -= sp.img.width * sp.img.height;
    sp.img.close();
    this.sprites.delete(key);
  }

  /**
   * Draws a scrap by its sprite, made now if there is none that fits. While things move an older one will do, turned and
   * scaled. False when it is too big for one (or the browser has no OffscreenCanvas).
   */
  private bySprite(s: PlacedScrap, p: Prepared, k: number, x: number, y: number, v: DeskView): boolean {
    if (typeof OffscreenCanvas === 'undefined') return false;
    const pic = (s.shot ? pictureOf(s.shot)?.canvas : null) ?? (s.paper.pic ? this.picture(s.paper.pic.a) : null);
    const light = v.light.dir.join() + v.light.rgb.join();
    let sp = this.sprites.get(s.rings);
    if (sp && (sp.faceDown !== s.faceDown || sp.light !== light || sp.pic !== pic || (!v.draft && (sp.k !== k || Math.abs(sp.rot - s.rot) > 1e-4)) || k > sp.k * 2.5)) {
      this.drop(s.rings, sp);
      sp = undefined;
    }
    if (!sp) {
      // (fifty offcuts of a word land at once: all of them drawn for the first picture of their fading in held the page up for a good picture)
      if (v.comingMs !== undefined && (s.alpha ?? 1) < 1 && this.spent > v.comingMs) return true;
      const from = performance.now();
      const half = Math.ceil(p.r * k + Math.max(6, liftMm(s, p.r) * k * 2.7) + 2);
      const size = half * 2;
      if (size * size > SPRITE_PX) return false;
      for (const [key, old] of this.sprites) {
        if (this.spritePx + size * size <= SPRITES_PX) break;
        this.drop(key, old);
      }
      const b = (this.bench ??= new OffscreenCanvas(size, size));
      if (b.width !== size) b.width = b.height = size;
      const pen = b.getContext('2d');
      if (!pen) return false;
      const main = this.g;
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, size, size);
      this.g = pen as unknown as CanvasRenderingContext2D;
      try {
        this.scrap({ ...s, alpha: 1 }, p, k, half, half, v);
      } finally {
        this.g = main;
      }
      sp = { img: b.transferToImageBitmap(), k, rot: s.rot, faceDown: s.faceDown, light, pic };
      this.sprites.set(s.rings, sp);
      this.spritePx += size * size;
      this.spent += performance.now() - from;
    }
    const { g } = this;
    const q = k / sp.k, turn = s.rot - sp.rot, half = sp.img.width / 2;
    g.globalAlpha = s.alpha ?? 1;
    // (at rest: on whole pixels, so nothing is resampled)
    if (q === 1 && Math.abs(turn) < 1e-4) g.setTransform(1, 0, 0, 1, Math.round(x), Math.round(y));
    else g.setTransform(q * Math.cos(turn), q * Math.sin(turn), -q * Math.sin(turn), q * Math.cos(turn), x, y);
    g.drawImage(sp.img, -half, -half);
    return true;
  }

  dispose(): void {
    for (const [key, sp] of this.sprites) this.drop(key, sp);
    this.canvas.width = this.canvas.height = 0;
  }

  paint(scene: DeskScene, v: DeskView): void {
    for (const _ of this.steps(scene, v, this.canvas));
  }

  /** The same picture, on this canvas or on one out of sight, scrap by scrap: each step tells about how many px it drew. */
  *steps(scene: DeskScene, v: DeskView, canvas: HTMLCanvasElement | OffscreenCanvas): Generator<number, void, void> {
    const g = canvas === this.canvas ? this.home : (canvas.getContext('2d') as unknown as CanvasRenderingContext2D | null);
    if (!g) return;
    this.spent = 0;
    const W = Math.max(1, Math.round(v.width * v.dpr)), H = Math.max(1, Math.round(v.height * v.dpr));
    if (canvas.width !== W || canvas.height !== H) (canvas.width = W), (canvas.height = H);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.clearRect(0, 0, W, H);
    if (!scene.scraps.length) return;
    const k = v.pxPerMm * v.dpr, ox = v.x * v.dpr, oy = v.y * v.dpr;
    // nothing is ever painted on the card (or on the photograph of it): wiped at the end, the canvas being bare before. (A clip of the
    // frame round it was drawn on the graphics card as a picture of the clip for each draw: thousands of uploads for the specks of glitter.)
    const c = { x0: 0, y0: 0, x1: scene.card.w, y1: scene.card.h };
    const o = v.keepOut ? { x0: Math.min(c.x0, v.keepOut.x0), y0: Math.min(c.y0, v.keepOut.y0), x1: Math.max(c.x1, v.keepOut.x1), y1: Math.max(c.y1, v.keepOut.y1) } : c;
    g.save();
    for (const s of scene.scraps) {
      if (s.alpha !== undefined && s.alpha <= 0.004) continue;
      let px = 40_000; // (a film or some specks: many small dots)
      this.g = g;
      try {
        g.globalAlpha = s.alpha ?? 1;
        if (s.kind === 'film') this.film(s, k, ox, oy, v);
        else if (s.kind === 'specks') this.specks(s, k, ox, oy, v);
        else {
          const p = prepare(s);
          const x = ox + s.x * k, y = oy + s.y * k, r = (p.r + 12) * k;
          if (x + r < 0 || y + r < 0 || x - r > W || y - r > H) continue;
          px = 4 * p.r * p.r * k * k;
          if (!this.bySprite(s, p, k, x, y, v)) this.scrap(s, p, k, x, y, v);
        }
      } finally {
        this.g = this.home;
      }
      yield px;
    }
    g.restore();
    g.globalAlpha = 1;
    // (except a scrap in somebody's hand, on its way onto the card)
    if (!v.overCard) g.clearRect(ox + o.x0 * k, oy + o.y0 * k, (o.x1 - o.x0) * k, (o.y1 - o.y0) * k);
  }

  /** Puts the pen in the scrap's own frame (mm), `dx`, `dy` device px away from its place. */
  private frame(s: PlacedScrap, k: number, x: number, y: number, dx = 0, dy = 0): void {
    const c = Math.cos(s.rot) * k, n = Math.sin(s.rot) * k, m = !!s.faceDown !== !!s.flip ? -1 : 1;
    this.g.setTransform(m * c, m * n, -n, c, x + dx, y + dy);
  }

  private scrap(s: PlacedScrap, p: Prepared, k: number, x: number, y: number, v: DeskView): void {
    const { g } = this;
    const { dir, rgb } = v.light;
    const alpha = s.alpha ?? 1;
    const lift = liftMm(s, p.r) * k;
    const flat = Math.hypot(dir[0], dir[1]) || 1;
    const len = Math.min(2.2, flat / Math.max(0.2, dir[2]));
    const sx = (-dir[0] / flat) * len, sy = (-dir[1] / flat) * len;
    const see = s.tape ? TAPE_ALPHA[s.tape] : s.clear ? 0.4 : 1 - 0.45 * getPaperType(s.paper.t).translucency;

    // shadow: a dark core at the contact, softer further out
    const m = lift > 1.2 ? Math.min(9, Math.max(3, Math.ceil((lift * len) / 2.5))) : 1;
    const steps = Array.from({ length: m }, (_, i) => (m === 1 ? [0.8, 0.34] : [0.25 + (0.95 * i) / (m - 1), (0.56 / m) * (1.35 - (0.7 * i) / (m - 1))]));
    g.fillStyle = '#0b0805';
    for (const [d, a] of steps) {
      g.globalAlpha = alpha * a * (0.4 + 0.6 * see);
      this.frame(s, k, x, y, sx * lift * d, sy * lift * d);
      g.fill(p.body, 'evenodd');
    }
    g.globalAlpha = alpha;

    if (s.kind === 'ball' || s.kind === 'wad') return this.ball(s, p, k, x, y, v, see);
    const shot = s.shot && !s.faceDown ? pictureOf(s.shot) : undefined;
    if (shot) {
      // the last frame of its delete, as it was: turned by what the desk has turned it since
      const turn = s.rot - shot.turn, c = Math.cos(turn) * k, n = Math.sin(turn) * k;
      g.setTransform(c, n, -n, c, x, y);
      g.drawImage(shot.canvas, -shot.wMm / 2, -shot.hMm / 2, shot.wMm, shot.hMm);
      g.setTransform(1, 0, 0, 1, 0, 0);
      return;
    }

    const t = getPaperType(s.paper.t);
    const colour = s.kind === 'char' ? '#1d1712' : s.kind === 'ash' ? '#a39d95' : s.faceDown ? backColour(s.paper, s.part) : faceColour(s.paper, s.part);
    // the side of the sheet: seen as a thin darker line on the side away from the light
    const thick = t.thicknessMm * k * 0.8;
    if (thick > 0.35 && see === 1) {
      g.fillStyle = lit(s.kind === 'char' ? '#0d0a08' : colouredThrough(t, printed(s.paper)) ? colour : t.coreColor, rgb, 0.45);
      this.frame(s, k, x, y, (-dir[0] / flat) * thick, (-dir[1] / flat) * thick);
      g.fill(p.body, 'evenodd');
    }
    this.frame(s, k, x, y);
    g.globalAlpha = alpha * see;
    // paper never lies quite flat: each scrap catches the light a little differently
    const tilt = 0.93 + 0.12 * ((hashSeed(s.seed, 'tilt') % 1000) / 1000);
    g.fillStyle = lit(colour, rgb, tilt);
    g.fill(p.body, 'evenodd');
    if (s.kind === 'char' || s.kind === 'ash') return;

    const big = p.r * k > 9;
    const pic = s.paper.pic ? this.picture(s.paper.pic.a) : null;
    const through = s.faceDown ? Math.min(0.3, t.showThrough * 0.45 + (t.thicknessMm < 0.16 ? 0.07 : 0)) : 1;
    const bands = p.cut && k > 1.2;
    if ((pic && through > 0.01) || bands) {
      g.save();
      g.clip(p.body, 'evenodd');
      if (pic && s.paper.pic && through > 0.01) {
        const q = s.paper.pic;
        g.globalAlpha = alpha * see * through;
        g.drawImage(pic, q.crop[0], q.crop[1], q.crop[2], q.crop[3], -q.w / 2 - s.off[0], -q.h / 2 - s.off[1], q.w, q.h);
        // the photo in the desk's light
        const l = (rgb[0] + rgb[1] + rgb[2]) / 3;
        if (l < 1) {
          g.globalAlpha = alpha * through * (1 - toSrgb(l * tilt));
          g.fillStyle = '#000';
          g.fill(p.body, 'evenodd');
        }
        g.globalAlpha = alpha * see;
      }
      if (bands) this.edge(s, p, k, rgb, colour);
      g.restore();
    }
    // fibres run with the grain of the piece
    if (big && t.fiberStrength > 0.02 && !s.tape) {
      const f = g.createPattern(fibreTile(), 'repeat');
      if (f) {
        const m = TILE_MM / TILE_PX;
        const a = s.paper.g ?? 0;
        f.setTransform(new DOMMatrix([Math.cos(a) * m, Math.sin(a) * m, -Math.sin(a) * m, Math.cos(a) * m, -s.off[0], -s.off[1]]));
        g.globalAlpha = alpha * see * Math.min(1, 0.25 + t.fiberStrength);
        g.fillStyle = f;
        g.fill(p.body, 'evenodd');
      }
    }
    if (s.ink) this.ink(s, p, k, rgb, alpha * see * (s.faceDown ? through : 1));
    if (s.kind === 'dot') this.cup(s, p, k, alpha * see, lit(colour, rgb, 1.02));
    if (big) this.sheen(s, p, k, x, y, v, s.tape ? 0.35 : s.kind === 'liner' ? 0.4 : s.faceDown ? 0.05 : t.gloss, alpha * see);
    g.globalAlpha = alpha;
  }

  /**
   * A punched dot is not flat: the die dishes it, so one side of it turns to the light and the other away, each dot its own way
   * and by its own amount; where the die came down the rim is rounded over on part of the way round.
   */
  private cup(s: PlacedScrap, p: Prepared, k: number, alpha: number, edge: string): void {
    if (p.r * k < 2) return;
    const { g } = this, r = mulberry32(hashSeed(s.seed, 'cup'));
    const a = r() * 2 * Math.PI, much = 0.45 + 0.55 * r(), c = Math.cos(a) * p.r, n = Math.sin(a) * p.r;
    g.save();
    g.clip(p.body, 'evenodd');
    const fall = g.createLinearGradient(-c, -n, c, n);
    fall.addColorStop(0, `rgba(255,255,255,${0.2 * much})`);
    fall.addColorStop(0.45, 'rgba(255,255,255,0)');
    fall.addColorStop(0.62, 'rgba(30,22,14,0)');
    fall.addColorStop(1, `rgba(30,22,14,${0.24 * much})`);
    g.globalAlpha = alpha;
    g.fillStyle = fall;
    g.fill(p.body, 'evenodd');
    // the side the die pressed round: a soft shade that gathers towards one edge (no stroked rim: it read as dashes)
    const round = g.createRadialGradient(-c * 0.14, -n * 0.14, p.r * 0.72, -c * 0.14, -n * 0.14, p.r * 1.14);
    round.addColorStop(0, 'rgba(30,22,14,0)');
    round.addColorStop(1, `rgba(30,22,14,${0.26 * much})`);
    g.fillStyle = round;
    g.fill(p.body, 'evenodd');
    g.restore();
    // a faint burr on the other side: a fibre or two that the die did not sever
    g.globalAlpha = alpha * 0.75;
    g.strokeStyle = g.fillStyle = edge;
    g.lineCap = 'round';
    for (let i = Math.floor(3.5 * r()); i > 0; i--) {
      const q = a + (r() - 0.5) * 1.8, long = 0.05 + 0.12 * r(), lean = (r() - 0.5) * 1.6, x = Math.cos(q) * p.r * 0.985, y = Math.sin(q) * p.r * 0.985;
      g.lineWidth = Math.max(0.35 / k, 0.035);
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(q) * long * 0.6, y + Math.sin(q) * long * 0.6, x + Math.cos(q + lean) * long, y + Math.sin(q + lean) * long);
      g.stroke();
    }
  }

  /** What was drawn on the piece: felt-tip soaks in, the others lie on top. */
  private ink(s: PlacedScrap, p: Prepared, k: number, rgb: C3, alpha: number): void {
    const { g } = this;
    g.save();
    g.clip(p.body, 'evenodd');
    g.lineCap = g.lineJoin = 'round';
    for (const line of s.ink!) {
      g.globalCompositeOperation = line.t === 'felt' ? 'multiply' : 'source-over';
      g.globalAlpha = alpha * (line.t === 'pencil' ? 0.75 : 0.92);
      g.strokeStyle = lit(line.c, rgb);
      g.lineWidth = Math.max(line.w * DESK_UNIT_MM, 0.7 / k);
      g.beginPath();
      for (let i = 0; i < line.p.length; i += 2) {
        const x = line.p[i] * DESK_UNIT_MM - s.off[0], y = line.p[i + 1] * DESK_UNIT_MM - s.off[1];
        if (!i) g.moveTo(x, y);
        g.lineTo(x, y);
      }
      g.stroke();
    }
    g.restore();
  }

  /** The edge its tool left, in mm: drawn inside the paper (the caller clips). */
  private edge(s: PlacedScrap, p: Prepared, k: number, rgb: C3, colour: RGB): void {
    const { g } = this;
    const t = getPaperType(s.paper.t);
    const a0 = g.globalAlpha;
    const cut = p.cut!;
    const strip = (which: 'cut' | 'rip', mm: number, style: string, a: number): void => {
      if (mm * k < 0.5) return which === 'cut' ? line(mm, style, a) : undefined; // (thinner than a pixel: a plain line does)
      g.globalAlpha = a0 * a;
      g.fillStyle = style;
      g.fill(band(p, which, mm, s.seed), 'nonzero');
    };
    /** The bare lip of a tear: on one face only. */
    const lip = (which: 'cut' | 'rip', top: boolean): void => {
      // (as wide as on the card; the face without the lip shows only a little of it)
      const own = s.paper.own || (t.dyedThrough && !s.paper.pic);
      const core = own ? `#${dyedRim(rgbOf(colour).map((v) => v * 255) as [number, number, number]).map((v) => v.toString(16).padStart(2, '0')).join('')}` : t.coreColor;
      // (a dyed sheet has only loose fibres there, fading inwards on the card: half as strong on the average)
      g.globalAlpha = a0 * (own ? 0.45 : 0.95);
      g.fillStyle = lit(core, rgb, 1);
      g.fill(tearBand(p, which, s.paper, !!s.paper.own, top ? 1 : 0.28), 'nonzero');
    };
    const line = (mm: number, style: string, a: number): void => {
      g.lineWidth = Math.max(mm * 2, 0.7 / k);
      g.strokeStyle = style;
      g.globalAlpha = a0 * a;
      g.stroke(cut);
    };
    g.lineJoin = 'round';
    switch (s.edge.tool) {
      case 'torn': {
        // the piece shows the lip on top, its waste on the back
        lip('cut', (s.edge.side === 'piece') !== s.faceDown);
        break;
      }
      case 'burned': {
        const h = s.edge.heatMm;
        strip('cut', h * 1.5, lit('#b98748', rgb), 0.16);
        strip('cut', h * 1.05, lit('#96632f', rgb), 0.24);
        strip('cut', h * 0.72, lit('#6b3f1b', rgb), 0.38);
        strip('cut', h * 0.42, lit('#3a2212', rgb), 0.62);
        strip('cut', h * 0.2, lit('#130e0a', rgb), 0.92);
        break;
      }
      case 'laser': {
        const h = s.edge.heatMm;
        if (h > 0) {
          if (s.edge.smoke) {
            g.save();
            g.translate(s.edge.smoke[0] * h * 1.4, s.edge.smoke[1] * h * 1.4);
            line(h * 2.4, lit('#8a6a48', rgb), 0.16);
            g.restore();
          }
          line(h, lit('#8d5f35', rgb), 0.35);
          line(h * 0.35, lit('#4a2c16', rgb), 0.75);
        }
        break;
      }
      case 'folded':
        line(0.5, lit(colour, rgb, 0.7), 0.4);
        break;
      default: {
        // scissors and knives press one side of the line down and leave the other standing: mirrored on the waste
        const up = (s.edge.side === 'waste') !== s.faceDown;
        line(s.edge.tool === 'knife' ? 0.09 : 0.2, up ? lit(mix(colour, '#ffffff', 0.55), rgb, 1.08) : lit(colour, rgb, 0.62), 0.55);
      }
    }
    // where it was ripped: a half that lies face up shows its core, as it does fetched back onto the card
    if (p.ripLines.length) lip('rip', !s.faceDown);
    g.globalAlpha = a0;
  }

  /** Light across the sheet: a slow gradient, stronger on glossy stock. */
  private sheen(s: PlacedScrap, p: Prepared, k: number, x: number, y: number, v: DeskView, gloss: number, alpha: number): void {
    const { g } = this;
    const a = Math.atan2(v.light.dir[1], v.light.dir[0]) - s.rot;
    const m = !!s.faceDown !== !!s.flip ? -1 : 1;
    const dx = m * Math.cos(a) * p.r, dy = Math.sin(a) * p.r;
    const f = g.createLinearGradient(dx, dy, -dx, -dy);
    const at = 0.2 + 0.4 * ((hashSeed(s.seed, 'sheen') % 100) / 100);
    f.addColorStop(0, `rgba(255,255,255,${0.05 + 0.1 * gloss})`);
    f.addColorStop(at, `rgba(255,255,255,${0.02 + 0.22 * gloss * gloss})`);
    f.addColorStop(Math.min(0.95, at + 0.22), 'rgba(255,255,255,0)');
    f.addColorStop(1, `rgba(0,0,0,${0.07 + 0.05 * gloss})`);
    this.frame(s, k, x, y);
    g.globalAlpha = alpha;
    g.fillStyle = f;
    g.fill(p.body, 'evenodd');
  }

  /** Crumpled paper: many small faces at uneven slopes on a round body, creased where they meet. */
  private ball(s: PlacedScrap, p: Prepared, k: number, x: number, y: number, v: DeskView, see: number): void {
    const { g } = this;
    const alpha = (s.alpha ?? 1) * see;
    const { dir, rgb } = v.light;
    const face = faceColour(s.paper, s.part), back = backColour(s.paper, s.part);
    const pic = s.paper.pic ? this.picture(s.paper.pic.a) : null;
    this.frame(s, k, x, y);
    g.globalAlpha = alpha;
    g.fillStyle = lit(face, rgb, 0.7);
    g.fill(p.body);
    const r = mulberry32(hashSeed(s.seed, 'facets'));
    const c = Math.cos(-s.rot), n = Math.sin(-s.rot);
    const lx = c * dir[0] - n * dir[1], ly = n * dir[0] + c * dir[1];
    // which side of the sheet is out: patches, not single faces
    const ph = [r() * 7, r() * 7, r() * 7];
    const turned = (q: Pt): boolean => Math.sin((q[0] / p.r) * 2.3 + ph[0]) + Math.sin((q[1] / p.r) * 2.7 + ph[1]) + 0.7 * Math.sin(((q[0] - q[1]) / p.r) * 3.1 + ph[2]) > 1.05;
    const tris = crumple(s.rings[0], p.r, r);
    g.save();
    g.clip(p.body);
    g.lineJoin = 'round';
    if (pic && s.paper.pic) {
      // (under the faces, so that no bare paper shines through between two of them)
      const q = s.paper.pic.crop, w = p.r * 3;
      g.save();
      g.rotate(ph[0]);
      g.drawImage(pic, q[0], q[1], q[2], q[3], -w / 2, -w / 2, w, w);
      g.restore();
    }
    for (const tri of tris) {
      const mid: Pt = [(tri[0][0] + tri[1][0] + tri[2][0]) / 3, (tri[0][1] + tri[1][1] + tri[2][1]) / 3];
      // the slope of the ball itself plus the slope of this one face
      const nx = (mid[0] / p.r) * 0.95 + (r() - 0.5) * 0.85, ny = (mid[1] / p.r) * 0.95 + (r() - 0.5) * 0.85;
      const nz = Math.sqrt(Math.max(0.12, 1 - (mid[0] ** 2 + mid[1] ** 2) / (p.r * p.r)));
      const shade = Math.max(0, (nx * lx + ny * ly + nz * dir[2]) / Math.hypot(nx, ny, nz));
      const bright = 0.36 + 0.7 * shade;
      const f = new Path2D();
      f.moveTo(tri[0][0], tri[0][1]);
      f.lineTo(tri[1][0], tri[1][1]);
      f.lineTo(tri[2][0], tri[2][1]);
      f.closePath();
      const bare = turned(mid);
      g.fillStyle = g.strokeStyle = lit(bare ? back : face, rgb, bright);
      g.lineWidth = 0.9 / k;
      if (!pic || bare) {
        g.fill(f);
        g.stroke(f);
      } else if (s.paper.pic) {
        const q = s.paper.pic.crop, w = p.r * 3;
        g.save();
        g.clip(f);
        g.rotate(ph[0] + (r() - 0.5) * 0.7);
        g.translate((r() - 0.5) * p.r * 0.5, (r() - 0.5) * p.r * 0.5);
        g.drawImage(pic, q[0], q[1], q[2], q[3], -w / 2, -w / 2, w, w);
        g.restore();
        g.fillStyle = `rgba(0,0,0,${Math.max(0, 0.62 - 0.6 * bright)})`;
        g.fill(f);
      }
      // creases: some catch the light, most are thin dark lines
      if (p.r * k > 8) {
        const u = r();
        g.strokeStyle = u < 0.3 ? 'rgba(255,255,255,0.2)' : `rgba(0,0,0,${0.06 + 0.12 * r()})`;
        g.lineWidth = Math.max(0.12, 0.5 / k);
        g.beginPath();
        g.moveTo(tri[0][0], tri[0][1]);
        g.lineTo(tri[1][0], tri[1][1]);
        g.stroke();
      }
    }
    // the body as a whole: bright towards the lamp, dark underneath
    const o = g.createRadialGradient(lx * p.r * 0.5, ly * p.r * 0.5, p.r * 0.1, lx * p.r * 0.25, ly * p.r * 0.25, p.r * 1.35);
    o.addColorStop(0, 'rgba(255,255,255,0.12)');
    o.addColorStop(0.45, 'rgba(0,0,0,0)');
    o.addColorStop(1, 'rgba(0,0,0,0.42)');
    g.fillStyle = o;
    g.fill(p.body);
    g.restore();
  }

  private film(s: PlacedScrap, k: number, ox: number, oy: number, v: DeskView): void {
    const { g } = this;
    const look = GLUE_LOOK[s.glue ?? 'pva'] ?? GLUE_LOOK.pva;
    if (!s.discs || !look.a) return;
    const path = new Path2D();
    for (const [x, y, r] of s.discs) {
      path.moveTo(x + r, y);
      path.arc(x, y, r, 0, 2 * Math.PI);
    }
    const a = g.globalAlpha, h = 0.22;
    const { dir, rgb } = v.light;
    const at = (d: number): void => g.setTransform(k, 0, 0, k, ox - dir[0] * d * k, oy - dir[1] * d * k);
    if (look.shine) {
      at(h);
      g.globalAlpha = a * look.a * 0.6;
      g.fillStyle = '#120d08';
      g.fill(path);
      at(-h * 0.7);
      g.globalAlpha = a * look.shine;
      g.fillStyle = '#ffffff';
      g.fill(path);
    }
    at(0);
    g.globalAlpha = a * look.a;
    g.fillStyle = lit(look.c, rgb);
    g.fill(path);
  }

  private specks(s: PlacedScrap, k: number, ox: number, oy: number, v: DeskView): void {
    const { g } = this;
    if (!s.discs) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    const c = faceColour(s.paper, 0);
    const tones = [lit(c, v.light.rgb, 0.45), lit(c, v.light.rgb, 0.95), lit(mix(c, '#ffffff', 0.35), v.light.rgb, 1.2), '#fffdf4'];
    s.discs.forEach(([x, y, r], i) => {
      // (glitter mirrors the lamp or it does not: a few flakes flash, most stay dull)
      const u = (hashSeed(s.seed, i) % 100) / 100;
      const d = Math.max(0.8, r * 2 * k);
      g.fillStyle = tones[u < 0.35 ? 0 : u < 0.75 ? 1 : u < 0.94 ? 2 : 3];
      g.fillRect(ox + x * k - d / 2, oy + y * k - d / 2, d, d);
    });
  }
}
