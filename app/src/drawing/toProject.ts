/**
 * EXPERIMENT (drawing becomes paper): the found things -> an ordinary Gluesday card, one layer each, so every piece can
 * be moved, peeled and recut. Skill changes only how it is GLUED (place, turn, glue), never the child's outline.
 */
import { createProject, createShapeLayer, createGlueLayer } from '../model/factory';
import { createCraftLayer } from '../craftbox/model';
import { pxPerMm } from '../model/units';
import type { Layer, Project, Vec2 } from '../model/types';
import { containers, type Drawing, type Item, type Pt } from './vectorize';

export interface Placed {
  item: Item;
  layer: Layer;
  /** Outline or path on the card, canvas px, where it was glued. */
  pts: Vec2[];
  color: string;
}

const CARD_MM = { w: 210, h: 148 };
const WHITE = '#f1ece0';

/** A seeded generator, so a card is the same every time. */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export function toProject(d: Drawing, skill: number, name = 'My drawing'): { project: Project; placed: Placed[] } {
  const p = createProject({ name, styleId: 'cutglue', sizeMm: CARD_MM, dpi: 220 });
  const ppm = pxPerMm(p.canvas.dpi);
  const sw = d.sheet.x1 - d.sheet.x0, sh = d.sheet.y1 - d.sheet.y0;
  const s = Math.min(p.canvas.widthPx / sw, p.canvas.heightPx / sh);
  const ox = (p.canvas.widthPx - sw * s) / 2, oy = (p.canvas.heightPx - sh * s) / 2;
  const toCard = ([x, y]: Pt): Vec2 => [ox + (x - d.sheet.x0) * s, oy + (y - d.sheet.y0) * s];
  const slop = 1 - skill;
  const rand = rng(77);
  const placed: Placed[] = [];

  d.items.forEach((item, n) => {
    const pts = item.pts.map(toCard);
    // the same pen on its own colour would vanish: that one thing is cut from white paper
    const under = containers(item, d.items);
    const color = item.kind !== 'fill' && under.length && under[under.length - 1].ink === item.ink ? WHITE : item.color;
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const local = pts.map(([x, y]) => [x - cx, y - cy] as Vec2);
    // how crooked this hand glues it
    const dx = (rand() - 0.5) * 7 * ppm * slop * slop, dy = (rand() - 0.5) * 7 * ppm * slop * slop;
    const turn = (rand() - 0.5) * 0.22 * slop * slop * (item.kind === 'line' ? 0.5 : 1);
    const widthMm = (item.width * s) / ppm;
    const dia = (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / ppm) * 1;
    let layer: Layer;
    const label = `${color === WHITE ? 'white' : item.ink} ${item.kind === 'fill' ? 'shape' : item.kind} ${n + 1}`;
    if (item.kind === 'line') {
      layer = createCraftLayer('yarn', cx, cy, {
        path: local,
        color,
        sizeMm: Math.max(1.3, Math.min(3.2, widthMm * 0.85)),
        yarn: item.ink === 'black' || item.ink === 'grey' ? 'cord' : 'wool',
        name: label,
        seed: 100 + n,
      });
      // the string follows the child's line at every level
      layer.look = { cut: { skill: 0.8 } };
    } else if (item.kind === 'dot' && dia >= 6.5) {
      layer = createCraftLayer('button', cx, cy, { color, sizeMm: Math.min(16, dia * 1.05), name: label, seed: 100 + n });
      layer.look = { cut: { skill: 0.9 } };
    } else {
      const shape = createShapeLayer(p, 'polygon', color);
      shape.name = label;
      shape.seed = 100 + n;
      shape.points = local;
      shape.width = Math.max(...xs) - Math.min(...xs);
      shape.height = Math.max(...ys) - Math.min(...ys);
      shape.transform = { x: cx, y: cy, rotation: 0, scale: 1, flipX: false };
      shape.look = {
        cut: { tool: item.scribble ? 'torn' : 'scissors', skill: 0.9, marginMm: 0, roughness: item.scribble ? 0.1 : 0 },
        paper: { type: 'construction', printMode: 'none', wrinkle: item.scribble ? 0.55 : 0.08 },
        glue: { type: 'glue-stick', amount: 0.45 + 0.5 * slop, mess: 0.02 + 0.4 * slop * slop, lift: 0.04 + 0.5 * slop * slop },
      };
      layer = shape;
    }
    layer.transform = { ...layer.transform, x: cx + dx, y: cy + dy, rotation: turn };
    const c = Math.cos(turn), sn = Math.sin(turn);
    const where = local.map(([x, y]) => [cx + dx + x * c - y * sn, cy + dy + x * sn + y * c] as Vec2);

    // too much white glue, squeezed out from under the edge
    if (slop > 0.6 && item.kind !== 'line' && (item.kind === 'fill' || rand() < 0.5)) {
      const glue = createGlueLayer(p);
      glue.glue = 'pva';
      glue.name = `glue under ${label}`;
      glue.seed = 500 + n;
      const at = Math.floor(rand() * where.length);
      const len = Math.max(3, Math.floor(where.length * (0.1 + 0.18 * rand())));
      const run = Array.from({ length: len }, (_, k) => where[(at + k) % where.length]);
      const mid: Vec2 = [cx + dx, cy + dy];
      const out = run.map(([x, y]) => {
        const l = Math.hypot(x - mid[0], y - mid[1]) || 1;
        return [x + ((x - mid[0]) / l) * 0.7 * ppm, y + ((y - mid[1]) / l) * 0.7 * ppm] as Vec2;
      });
      glue.strokes = [{ points: out, widthMm: 1.6 + rand() * 2.4 }];
      p.layers.push(glue);
    }
    p.layers.push(layer);
    placed.push({ item, layer, pts: where, color });
  });
  p.finish = { ...p.finish, handling: 0.1 + 0.6 * slop };
  return { project: p, placed };
}
