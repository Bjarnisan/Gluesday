/**
 * What it makes: ordinary layers of the app, always with Daycare settings whatever the card's level is (safety-scissor cuts,
 * construction paper, far too much school glue), marked as its own (`sibling: 1`).
 */
import { createGlueLayer, createShapeLayer, createTextLayer } from '../model/factory';
import { packStroke } from '../build/drawing';
import { TIP_MM } from '../ui/viewport/drawStore';
import { DEFAULT_STICKER } from '../model/sticker';
import type { GlueLayer, Layer, LookOverrides, Project, ShapeLayer, TextLayer, Vec2 } from '../model/types';
import { mmToPx } from '../model/units';
import { FAVOURITE } from './mind';
import { PAPER } from '../model/paperColours';

export const DAYCARE: LookOverrides = {
  cut: { tool: 'scissors', skill: 0 },
  paper: { type: 'construction', printMode: 'none' },
  glue: { type: 'pva', amount: 1, mess: 0.9 },
};

export type Rnd = () => number;

/** A new piece: where it goes, and the room it needs (mm). */
export interface Thing {
  layer: Layer;
  w: number;
  h: number;
}

const own = <T extends Layer>(l: T, name: string): T => {
  l.name = name;
  l.sibling = 1;
  return l;
};

export function place(l: Layer, [x, y]: Vec2, rotation = 0, scale = l.transform.scale): void {
  l.transform = { ...l.transform, x, y, rotation, scale };
}

/** A polygon given in mm around the piece's centre. */
function cutOut(p: Project, color: string, ring: Vec2[], name: string): Thing {
  const l = createShapeLayer(p, 'polygon', color);
  const xs = ring.map((q) => q[0]), ys = ring.map((q) => q[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  l.points = ring.map(([x, y]) => [mmToPx(x, p.canvas.dpi), mmToPx(y, p.canvas.dpi)]);
  l.width = Math.round(mmToPx(w, p.canvas.dpi));
  l.height = Math.round(mmToPx(h, p.canvas.dpi));
  l.look = structuredClone(DAYCARE);
  return { layer: own(l, name), w, h };
}

const spiky = (points: number, inner: number, outer: number, r: Rnd): Vec2[] =>
  Array.from({ length: points * 2 }, (_, i): Vec2 => {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const rad = i % 2 ? inner : outer * (0.85 + r() * 0.3);
    return [Math.cos(a) * rad, Math.sin(a) * rad];
  });

export const sun = (p: Project, r: Rnd): Thing => cutOut(p, '#f7c51d', spiky(9, 7, 12, r), 'A sun');
export const star = (p: Project, r: Rnd): Thing => cutOut(p, FAVOURITE, spiky(5, 3.2, 8, r), 'A star for yours');

export function heart(p: Project, r: Rnd): Thing {
  const ring: Vec2[] = [[0, 8], [-9, -1], [-8, -7], [-4, -8], [0, -4], [4, -8], [8, -7], [9, -1]].map(([x, y]) => [x + (r() - 0.5) * 1.5, y + (r() - 0.5) * 1.5]);
  const t = cutOut(p, PAPER.brightRed, ring, 'A heart sticker');
  (t.layer as ShapeLayer).sticker = { ...DEFAULT_STICKER, outlineMm: 0.8 };
  return t;
}

/** A scrap of its favourite paper: a present. */
export function scrap(p: Project, r: Rnd): Thing {
  const ring: Vec2[] = [[-12, -4], [-2, -7], [11, -3], [8, 2], [13, 6], [-4, 5], [-9, 7]].map(([x, y]) => [x + (r() - 0.5) * 3, y + (r() - 0.5) * 3]);
  return cutOut(p, FAVOURITE, ring, 'A purple present');
}

/** Their version of a piece of yours: smaller, their colour, their hand. `box`: how big yours is (mm). */
export function copyOf(p: Project, src: Layer, box: { w: number; h: number }): Thing | null {
  const k = Math.min(0.65, 34 / Math.max(box.w, box.h));
  if (src.kind === 'shape') {
    const colour = src.fill.kind === 'color' && src.fill.color.toLowerCase() === FAVOURITE ? PAPER.pink : FAVOURITE;
    const l = createShapeLayer(p, src.shape, colour);
    l.width = src.width;
    l.height = src.height;
    l.points = src.points?.map(([a, b]) => [a, b]);
    l.look = structuredClone(DAYCARE);
    l.transform = { ...l.transform, scale: src.transform.scale * k };
    return { layer: own(l, `A copy of your ${src.name.toLowerCase()}`), w: box.w * k, h: box.h * k };
  }
  if (src.kind === 'text' && !src.written) {
    const l: TextLayer = createTextLayer(p, src.text.trim().split(/\s+/)[0].slice(0, 8));
    l.sizeMm = Math.max(7, Math.min(12, src.sizeMm * 0.5));
    l.palette = [FAVOURITE];
    l.jitter = 1;
    l.look = structuredClone(DAYCARE);
    return { layer: own(l, 'Its own letters'), w: l.text.length * l.sizeMm * 0.85, h: l.sizeMm * 1.5 };
  }
  return null;
}

/** Far too much glue: a puddle that squiggles, about 22 × 16 mm around `c`. */
export function puddle(p: Project, c: Vec2, r: Rnd): GlueLayer {
  const l = createGlueLayer(p);
  l.glue = 'pva';
  l.laid = { v: 1, skill: 0 };
  const pts: Vec2[] = [];
  for (let i = 0; i <= 10; i++) pts.push([c[0] + mmToPx(-9 + (i % 2) * 16 + r() * 2, p.canvas.dpi), c[1] + mmToPx(-7 + i * 1.4 + r(), p.canvas.dpi)]);
  l.strokes = [{ points: pts, widthMm: 5 }];
  return own(l, 'Lots of glue');
}

/** The pour over its puddle, in card mm. */
export function puddlePath(p: Project, g: GlueLayer): Vec2[] {
  const mm = 25.4 / p.canvas.dpi;
  return g.strokes[0].points.map(([x, y]) => [x * mm, y * mm]);
}

/** The room the signature needs, mm. */
export const SIGN_W = 36;
export const SIGN_H = 20;

/**
 * The wobbly signature "ME", its E the wrong way round, in purple crayon (a drawing of the app's own), around `c`,
 * `k` times the usual size.
 */
export function signature(p: Project, c: Vec2, r: Rnd, k = 1): TextLayer {
  const perMm = p.canvas.dpi / 25.4;
  // (a drawing lies over the whole card: its points are mm from the card's middle)
  const mx = (c[0] - p.canvas.widthPx / 2) / perMm, my = (c[1] - p.canvas.heightPx / 2) / perMm;
  const at = ([x, y]: Vec2): number[] => [mx + (x - 14) * k + (r() - 0.5) * 0.9, my + (y - (x - 14) * 0.1) * k + (r() - 0.5) * 0.9];
  /** A line through these corners, a few wobbly points to each stretch. */
  const stroke = (pts: Vec2[]) => {
    const points = [at(pts[0])];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      for (let n = 1; n <= 4; n++) points.push(at([ax + ((bx - ax) * n) / 4, ay + ((by - ay) * n) / 4]));
    }
    return packStroke('crayon', FAVOURITE, TIP_MM.crayon * 1.3 * k, points, 0, Math.floor(r() * 1e6));
  };
  const l = createTextLayer(p, ' ');
  l.text = '';
  l.written = {
    v: 1,
    tool: 'crayon',
    strokes: [
      stroke([[0, 6], [1, -6], [5, 1], [9, -7], [11, 5]]),
      // (the E, the wrong way round)
      stroke([[18, -7], [28, -6], [27.5, 6], [18, 6.5]]),
      stroke([[27.5, -0.5], [20, 0]]),
    ],
  };
  l.look = structuredClone(DAYCARE);
  l.transform = { ...l.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2, rotation: 0, scale: 1 };
  return own(l, 'Its name on your card');
}
