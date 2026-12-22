/**
 * EXPERIMENT (little sibling): what it makes. Ordinary layers of the app with Daycare settings (safety-scissor cuts,
 * construction paper, far too much school glue), nothing of its own kind.
 */
import { createGlueLayer, createShapeLayer, createTextLayer } from '../model/factory';
import { glitterColorFor } from '../glue/gluePass';
import { DEFAULT_STICKER } from '../model/sticker';
import type { GlueLayer, Layer, LookOverrides, Project, ShapeKind, ShapeLayer, Vec2 } from '../model/types';
import { mmToPx } from '../model/units';
import { FAVOURITE } from './mind';

export const DAYCARE: LookOverrides = {
  cut: { tool: 'scissors', skill: 0 },
  paper: { type: 'construction', printMode: 'none' },
  glue: { type: 'pva', amount: 1, mess: 0.9 },
};

export type Rnd = () => number;

const at = (l: Layer, x: number, y: number, rotation = 0, scale = 1): void => {
  l.transform = { ...l.transform, x, y, rotation, scale };
};

function shape(p: Project, kind: ShapeKind, color: string, wMm: number, hMm: number, name: string): ShapeLayer {
  const l = createShapeLayer(p, kind, color);
  l.name = name;
  l.width = Math.round(mmToPx(wMm, p.canvas.dpi));
  l.height = Math.round(mmToPx(hMm, p.canvas.dpi));
  l.look = structuredClone(DAYCARE);
  return l;
}

/** A polygon given in mm around the piece's centre. */
function cutOut(p: Project, color: string, ring: Vec2[], name: string): ShapeLayer {
  const l = shape(p, 'polygon', color, 10, 10, name);
  l.points = ring.map(([x, y]) => [mmToPx(x, p.canvas.dpi), mmToPx(y, p.canvas.dpi)]);
  return l;
}

export function sun(p: Project, r: Rnd): Layer {
  const ring: Vec2[] = [];
  const rays = 9;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2;
    const step = (Math.PI * 2) / rays;
    for (const [da, rad] of [[-0.28, 9.5], [0, 15 + r() * 6], [0.28, 9.5]] as const) ring.push([Math.cos(a + da * step) * rad, Math.sin(a + da * step) * rad]);
  }
  const l = cutOut(p, '#f7c51d', ring, 'A sun');
  at(l, p.canvas.widthPx * 0.17, p.canvas.heightPx * 0.14, (r() - 0.5) * 0.6);
  return l;
}

/** Where a nose would be on a portrait photo (no face finder in the experiment). */
export function noseOf(photo: Layer, crop: { w: number; h: number }, sourceScale: number): Vec2 {
  const t = photo.transform;
  const dx = 0;
  const dy = (0.33 - 0.5) * crop.h * sourceScale * t.scale;
  return [t.x + dx * Math.cos(t.rotation) - dy * Math.sin(t.rotation), t.y + dx * Math.sin(t.rotation) + dy * Math.cos(t.rotation)];
}

export function noseSticker(p: Project, photo: Layer, r: Rnd): Layer {
  const l = shape(p, 'circle', '#e3242b', 12, 12, 'A nose sticker');
  l.sticker = { ...DEFAULT_STICKER, outlineMm: 0.8 };
  l.look = { cut: { tool: 'laser', skill: 0.5 }, paper: { type: 'glossy-photo', printMode: 'none' }, glue: { type: 'spray', amount: 0.3, mess: 0 } };
  const [x, y] = photo.kind === 'image' ? noseOf(photo, photo.crop, photo.sourceScale) : [photo.transform.x, photo.transform.y];
  at(l, x + (r() - 0.5) * mmToPx(2, p.canvas.dpi), y, (r() - 0.5) * 1.2);
  return l;
}

/** A scrap of your coloured paper, glued where you would never put it: across your lettering, or across the photo. */
export function scrap(p: Project, r: Rnd): Layer {
  const yours = p.layers.filter((l): l is ShapeLayer => l.kind === 'shape' && l.fill.kind === 'color');
  const colour = yours.length && yours[0].fill.kind === 'color' ? yours[Math.floor(r() * yours.length)].fill : null;
  const ring: Vec2[] = [[-17, -5], [-3, -9], [15, -4], [11, 3], [18, 8], [-6, 6], [-13, 9]].map(([x, y]) => [x + (r() - 0.5) * 3, y + (r() - 0.5) * 3]);
  const l = cutOut(p, colour?.kind === 'color' ? colour.color : '#2a9d3c', ring, 'A scrap');
  const over = p.layers.find((x) => x.kind === 'text') ?? p.layers.find((x) => x.kind === 'image');
  const x = over ? over.transform.x + p.canvas.widthPx * 0.27 : p.canvas.widthPx * 0.7;
  const y = over ? over.transform.y - mmToPx(5, p.canvas.dpi) : p.canvas.heightPx * 0.8;
  at(l, x, y, 0.35 + r() * 0.3);
  return l;
}

/** Their version of the thing you just made: smaller, their colour, their hand. A picture becomes a face. */
export function copyOf(p: Project, src: Layer, r: Rnd): Layer[] {
  const x = Math.min(p.canvas.widthPx * 0.82, src.transform.x + p.canvas.widthPx * 0.27);
  const y = Math.min(p.canvas.heightPx * 0.9, src.transform.y + p.canvas.heightPx * 0.04);
  const rot = 0.2 + r() * 0.25;
  if (src.kind === 'shape') {
    const colour = src.fill.kind === 'color' && src.fill.color.toLowerCase() === FAVOURITE ? '#ff70a6' : FAVOURITE;
    const l = shape(p, src.shape, colour, 10, 10, `Me too: ${src.name}`);
    l.width = src.width;
    l.height = src.height;
    l.points = src.points?.map(([a, b]) => [a, b]);
    at(l, x, y, rot, src.transform.scale * 0.7);
    return [l];
  }
  if (src.kind === 'text') {
    const l = createTextLayer(p, src.text);
    l.name = 'Me too: letters';
    l.sizeMm = src.sizeMm * 0.6;
    l.palette = [FAVOURITE];
    l.jitter = 1;
    l.look = structuredClone(DAYCARE);
    at(l, x, y, rot);
    return [l];
  }
  return [];
}

/** Far too much glue: a puddle that squiggles. */
export function puddle(p: Project, r: Rnd): GlueLayer {
  const l = createGlueLayer(p);
  l.name = 'So much glue';
  l.glue = 'pva';
  const cx = p.canvas.widthPx * 0.23, cy = p.canvas.heightPx * 0.6;
  const pts: Vec2[] = [];
  for (let i = 0; i <= 14; i++) pts.push([cx + mmToPx(-11 + (i % 2) * 20 + r() * 4, p.canvas.dpi), cy + mmToPx(-10 + i * 1.4 + r() * 2, p.canvas.dpi)]);
  l.strokes = [{ points: pts, widthMm: 8 }];
  return l;
}

/** The pour over their puddle, in card mm. */
export function puddlePath(p: Project, g: GlueLayer): Vec2[] {
  const mm = 25.4 / p.canvas.dpi;
  return (g.strokes[0]?.points ?? []).map(([x, y]) => [x * mm, y * mm]);
}

/** The wobbly signature "ME", its E the wrong way round, in glitter glue. */
export function signature(p: Project, r: Rnd): GlueLayer {
  const l = createGlueLayer(p);
  l.name = 'Signature';
  l.glue = 'glitter-glue';
  // (a glitter-glue colour follows the seed: look for a red one)
  for (let s = 1; s < 400; s++)
    if (glitterColorFor(s).c === '#c8283c') {
      l.seed = s;
      break;
    }
  const x0 = p.canvas.widthPx * 0.6, y0 = p.canvas.heightPx * 0.94;
  const stroke = (pts: Vec2[]) => ({
    widthMm: 3,
    points: pts.flatMap(([x, y], i): Vec2[] => {
      const q: Vec2 = [x0 + mmToPx(x + (r() - 0.5) * 1.2, p.canvas.dpi), y0 + mmToPx(y - x * 0.12 + (r() - 0.5) * 1.2, p.canvas.dpi)];
      if (i === 0) return [q];
      const [ax, ay] = pts[i - 1];
      const mid: Vec2 = [x0 + mmToPx((ax + x) / 2 + (r() - 0.5) * 1.6, p.canvas.dpi), y0 + mmToPx((ay + y) / 2 - ((ax + x) / 2) * 0.12 + (r() - 0.5) * 1.6, p.canvas.dpi)];
      return [mid, q];
    }),
  });
  l.strokes = [
    stroke([[0, 7], [1, -7], [6, 1], [11, -8], [13, 6]]),
    stroke([[19, -7], [28, -7], [27.5, 6], [18, 6.5]]),
    stroke([[27.5, -0.5], [20, 0]]),
  ];
  return l;
}
