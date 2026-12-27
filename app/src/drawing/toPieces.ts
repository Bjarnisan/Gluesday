/**
 * The things a drawing is made of -> ordinary paper pieces on the person's own card, one layer each. The outlines stay
 * the drawer's. How a piece is cut and glued comes from the card (style and skill), like any other piece; the skill
 * also decides how truly the pieces land where they were drawn (the same hand as for any other piece, `place.piece`).
 */
import { taskLevel } from '../model/pieceDefaults';
import { createShapeLayer } from '../model/factory';
import { effectiveDefault } from '../state/pieceDefaults';
import { taskSkill } from '../model/skillTasks';
import { pxPerMm } from '../model/units';
import type { Project, ShapeLayer, Vec2 } from '../model/types';
import { length, type Drawing, type Item, type Pt } from './vectorize';

export interface Choices {
  /** 0 = every colour found; else the most colours of paper used. */
  colours: 0 | 3 | 5;
  /** Keep the pencil and black pen lines as strips of dark paper. */
  penLines: boolean;
  /** An outline drawn but not coloured in becomes a solid shape of paper; else it stays its lines. */
  fill: boolean;
}

export const DEFAULT_CHOICES: Choices = { colours: 0, penLines: true, fill: true };

/** Is the point inside the closed outline? */
function inside([x, y]: Pt, ring: Pt[]): boolean {
  let yes = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) yes = !yes;
  }
  return yes;
}

/** A point of the piece itself: the middle of a shape, half way along a line. */
const middle = (i: Item): Pt => (i.kind === 'line' ? i.pts[i.pts.length >> 1] : [i.pts.reduce((s, p) => s + p[0], 0) / i.pts.length, i.pts.reduce((s, p) => s + p[1], 0) / i.pts.length]);

const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

/** The items to cut under these choices, each with the colour of its paper. */
export function chosen(d: Drawing, c: Choices): { item: Item; color: string }[] {
  const items = d.items.filter((i) => (c.penLines || !i.pen) && i.only !== (c.fill ? 'lines' : 'filled'));
  let repaint = (i: Item) => i.color;
  if (c.colours) {
    // the sheets of paper on the table: one per pen, the most used first (white and black are always there)
    const used = new Map<string, { area: number; color: string; best: number }>();
    for (const i of items) {
      if (i.ink === 'white' || i.ink === 'black') continue;
      const u = used.get(i.ink) ?? { area: 0, color: i.color, best: 0 };
      u.area += i.area;
      if (i.area > u.best) (u.best = i.area), (u.color = i.color);
      used.set(i.ink, u);
    }
    const sheets = [...used.values()].sort((a, b) => b.area - a.area).slice(0, c.colours).map((u) => u.color);
    repaint = (i) => {
      if (i.ink === 'white' || i.ink === 'black' || !sheets.length) return i.color;
      const own = rgb(used.get(i.ink)!.color);
      const dist = (s: string) => rgb(s).reduce((t, v, k) => t + (v - own[k]) ** 2, 0);
      return sheets.reduce((a, b) => (dist(b) < dist(a) ? b : a));
    };
  }
  const out = items.map((item) => ({ item, color: repaint(item) }));
  if (!c.colours) return out;
  // a piece lying on another must not take the other's paper, or it vanishes into it
  const sheets = [...new Set(out.filter((o) => o.item.ink !== 'white' && o.item.ink !== 'black').map((o) => o.color))];
  out.forEach((top, k) => {
    if (top.item.ink === 'white' || top.item.ink === 'black') return;
    const at = middle(top.item);
    // every paper it lies on (a shape may sit on a patch that sits on a larger one). A piece of about its own size under
    // it is the same thing twice (an apple in two crayons), not its background
    const under = new Set<string>();
    for (let j = 0; j < k; j++) if (out[j].item.kind !== 'line' && out[j].item.area > top.item.area * 2.5 && inside(at, out[j].item.pts)) under.add(out[j].color);
    if (!under.has(top.color)) return;
    const own = rgb(top.item.color);
    const dist = (s: string) => rgb(s).reduce((t, v, n) => t + (v - own[n]) ** 2, 0);
    top.color = sheets.filter((s) => !under.has(s)).sort((a, b) => dist(a) - dist(b))[0] ?? top.item.color;
  });
  return out;
}

/** A line as a strip of paper: the outline `half` px either side of the path, ends slightly round. */
export function strip(path: Vec2[], half: number): Vec2[] {
  const left: Vec2[] = [], right: Vec2[] = [];
  const n = path.length;
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    left.push([path[i][0] + nx * half, path[i][1] + ny * half]);
    right.push([path[i][0] - nx * half, path[i][1] - ny * half]);
  }
  const cap = (at: Vec2, from: Vec2): Vec2 => {
    const l = Math.hypot(at[0] - from[0], at[1] - from[1]) || 1;
    return [at[0] + ((at[0] - from[0]) / l) * half, at[1] + ((at[1] - from[1]) / l) * half];
  };
  return [cap(path[0], path[1]), ...left, cap(path[n - 1], path[n - 2]), ...right.reverse()];
}

/** A strip that comes back to where it started cannot be one outline: it is cut in two. */
export function openPaths(path: Pt[], width: number): Pt[][] {
  const a = path[0], b = path[path.length - 1];
  if (path.length < 8 || length(path) < 6 * width || Math.hypot(a[0] - b[0], a[1] - b[1]) > 2.5 * width) return [path];
  const m = path.length >> 1;
  return [path.slice(0, m + 1), path.slice(m)];
}

/** A seeded generator, so the same drawing lands the same way every time. */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** A bell-shaped number around 0, never more than two and a half widths out. */
const bell = (rand: () => number) => Math.max(-2.5, Math.min(2.5, Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand())));

/** The drawing fitted into the middle of the card. God-like puts every piece exactly where it was drawn. */
export function toPieces(project: Project, d: Drawing, choices: Choices): ShapeLayer[] {
  const { widthPx: W, heightPx: H, dpi } = project.canvas;
  const ppm = pxPerMm(dpi);
  const s = Math.min((W * 0.94) / d.w, (H * 0.94) / d.h);
  const ox = (W - d.w * s) / 2, oy = (H - d.h * s) / 2;
  const { posSdMm, rotSdDeg } = taskSkill(taskLevel(project, 'placing'), 'place.piece').measures;
  // a picture put together from many pieces: the hand's slip, but never so far that it falls apart
  const slip = (Math.min(2.5, Math.max(0, posSdMm.value)) * ppm) / 2;
  const turn = (Math.min(4, Math.max(0, rotSdDeg.chance)) * Math.PI) / 180 / 2;
  const rand = rng(77);
  // pieces of one stroke group land together, so an outline stays on its colour
  const off = new Map<number, { dx: number; dy: number }>();
  const layers: ShapeLayer[] = [];
  const names = new Map<string, number>();

  for (const { item, color } of chosen(d, choices)) {
    let at = off.get(item.group);
    if (!at) off.set(item.group, (at = { dx: bell(rand) * slip, dy: bell(rand) * slip }));
    const own = { dx: bell(rand) * slip * 0.5, dy: bell(rand) * slip * 0.5 };
    // a turned strip would leave its outline; a filled shape can sit a little crooked
    const crooked = item.kind === 'line' ? 0 : bell(rand) * turn;
    const toCard = ([x, y]: Pt): Vec2 => [ox + x * s + at!.dx + own.dx, oy + y * s + at!.dy + own.dy];
    const outlines =
      item.kind === 'line'
        ? openPaths(item.pts, item.width).map((p) => strip(p.map(toCard), (Math.max(1.2, Math.min(3, ((item.width * s) / ppm) * 0.85)) * ppm) / 2))
        : [item.pts.map(toCard)];
    for (const pts of outlines) {
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const layer = createShapeLayer(project, 'polygon', color);
      const what = `${item.ink === 'black' ? 'dark' : item.ink} ${item.kind === 'line' ? 'strip' : item.kind === 'dot' ? 'dot' : 'shape'}`;
      const n = (names.get(what) ?? 0) + 1;
      names.set(what, n);
      layer.name = `Drawing: ${what} ${n}`;
      layer.seed = 1000 + layers.length;
      layer.points = pts.map(([x, y]) => [x - cx, y - cy] as Vec2);
      layer.width = Math.max(1, x1 - x0);
      layer.height = Math.max(1, y1 - y0);
      layer.transform = { x: cx, y: cy, rotation: crooked, scale: 1, flipX: false };
      layer.look = { cut: { tool: 'scissors', marginMm: 0, roughness: 0.05 }, paper: { type: 'construction', printMode: 'none' } };
      layers.push(layer);
    }
  }
  return layers;
}
