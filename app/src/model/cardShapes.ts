/**
 * Cards that are not rectangles: which shapes there are, where each one lies on the card's paper, and what sticks out over the edge.
 * This is the drawn line, before anybody cuts along it; the line that is really cut is made in cut/cardOutline.ts, which every view
 * asks. Pure: no DOM.
 *
 * Coordinates: card px, (0, 0) = the upper left corner of the card's rectangle, y down. A shape keeps its proportions where a
 * stretched one would look wrong: it is as large as fits, in the middle.
 */
import { groupIndex } from './groups';
import type { Background, CraftLayer, Layer, Project, Vec2 } from './types';

export const CARD_SHAPE_VERSION = 1;
/** The hole size of a new stamp edge: holes and teeth in the proportion of a real stamp's perforation. */
export const STAMP_HOLE_USUAL = 0.5;

/** Without `rect`: that is a card without a shape. The most used first (the order of the pictures one chooses from). */
export const CARD_SHAPE_KINDS = ['rounded', 'circle', 'heart', 'star', 'tree', 'bauble', 'house', 'tag', 'stamp', 'oval'] as const;
export type CardShapeKind = (typeof CARD_SHAPE_KINDS)[number] | 'own';

export interface CardShape {
  v: typeof CARD_SHAPE_VERSION;
  kind: CardShapeKind;
  /** 'own' only: the outline in its own box, 0..1 each way, and how wide the box is for its height. */
  ring?: [number, number][];
  aspect?: number;
  /** 'own' only, a line drawn on the card: where its box lies, in shares of the card (x, y, w, h). Absent = as large as fits. */
  box?: [number, number, number, number];
  /** 'stamp' only: how large the punched holes are, 0..1 (STAMP_HOLE_USUAL for a new card). Absent = the small holes of cards made before the choice. */
  hole?: number;
  /** A card that folds is cut flat at the bottom, so that it can stand (FOOTED shapes; new cards). Absent = the drawn line as it is. */
  foot?: 1;
  /** Never saved, only on a page taken out of a card that opens (pageProject): how it is folded, and which of its pages this is. */
  leaf?: Leaf;
}
/** The shapes that come to a point or are round at the bottom: folded, they cannot stand unless the foot is cut flat. */
export const FOOTED: readonly CardShapeKind[] = ['circle', 'heart', 'oval', 'bauble'];
export interface Leaf {
  fold: 'side' | 'top';
  page: 'front' | 'inside-left' | 'inside-right' | 'back';
}
/** The page of a card that opens which is looked at here. Null = a single card. */
export const leafOf = (p: { opening?: Project['opening']; background: Pick<Background, 'shape' | 'leaf'> }): Leaf | null =>
  p.opening ? { fold: p.opening.fold, page: p.opening.open } : (p.background.shape?.leaf ?? p.background.leaf ?? null);
const leaves = new WeakMap<CardShape, Map<string, CardShape>>();
/** The shape as one page of a card that opens has it (the same object every time). Null: a single card's. */
export function withLeaf(s: CardShape, leaf: Leaf | null): CardShape {
  if (!leaf && !s.leaf) return s;
  const key = leaf ? `${leaf.fold}|${leaf.page}` : '';
  let of = leaves.get(s);
  if (!of) leaves.set(s, (of = new Map()));
  let made = of.get(key);
  if (!made) {
    made = { ...s };
    delete made.leaf;
    if (leaf) made.leaf = { ...leaf };
    of.set(key, made);
  }
  return made;
}

export const CARD_SHAPE_NAMES: Record<CardShapeKind | 'rect', string> = {
  rect: 'Rectangle', rounded: 'Rounded corners', circle: 'Circle', oval: 'Oval', heart: 'Heart', star: 'Star', bauble: 'Bauble',
  tree: 'Tree', house: 'House', tag: 'Gift tag', stamp: 'Stamp edge', own: 'My own shape',
};

export type OverEdge = 'cut' | 'out';

type Ring = Vec2[];

/** How wide each shape may be for its height before it looks wrong. */
const ASPECT: Record<CardShapeKind, readonly [number, number]> = {
  rounded: [0, Infinity], oval: [0, Infinity], stamp: [0, Infinity],
  circle: [1, 1], heart: [0.9, 1.15], star: [0.98, 1.1], bauble: [0.82, 0.88], tree: [0.62, 0.86], house: [0.66, 1.1], tag: [0.48, 0.72], own: [1, 1],
};

/** The shape's box on a card of W x H px. */
export function shapeBox(s: CardShape, W: number, H: number): [number, number, number, number] {
  let [x, y, w, h] = [0, 0, W, H], [least, most] = ASPECT[s.kind];
  if (s.kind === 'own') {
    least = most = s.aspect ?? 1;
    if (s.box) [x, y, w, h] = [s.box[0] * W, s.box[1] * H, s.box[2] * W, s.box[3] * H];
  }
  // (a tag on a card that lies down points to the left)
  if (s.kind === 'tag' && W > H) [least, most] = [1 / most, 1 / least];
  const a = Math.min(most, Math.max(least, w / h));
  const bw = Math.min(w, h * a), bh = bw / a;
  return [x + (w - bw) / 2, y + (h - bh) / 2, bw, bh];
}

const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n: number): Ring =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
const oval = (cx: number, cy: number, rx: number, ry: number, n = 240): Ring => arc(cx, cy, rx, ry, 0, 360, n).slice(0, -1);

/** Rectangle with rounded corners, clockwise. */
function rounded(w: number, h: number, r: number): Ring {
  return [...arc(w - r, r, r, r, -90, 0, 12), ...arc(w - r, h - r, r, r, 0, 90, 12), ...arc(r, h - r, r, r, 90, 180, 12), ...arc(r, r, r, r, 180, 270, 12)];
}

/** Stretches a ring so that it fills 0..1 both ways. */
function toUnit(ring: Ring): Ring {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of ring) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return ring.map(([x, y]) => [(x - x0) / (x1 - x0 || 1), (y - y0) / (y1 - y0 || 1)]);
}

/** Smooth curves through (x, y, control in, control out): one cubic after the other. */
function cubics(start: Vec2, parts: readonly (readonly [number, number, number, number, number, number])[], n = 24): Ring {
  const out: Ring = [start];
  let [px, py] = start;
  for (const [ax, ay, bx, by, x, y] of parts) {
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      out.push([u * u * u * px + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * x, u * u * u * py + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * y]);
    }
    [px, py] = [x, y];
  }
  return out;
}

const HEART = (() => {
  const right = cubics([50, 24], [[54, 9, 66, 3, 77, 3], [91, 3, 100, 14, 100, 28], [100, 54, 68, 72, 50, 96]]);
  return toUnit([...right, ...right.slice(1, -1).reverse().map(([x, y]): Vec2 => [100 - x, y])]);
})();
const STAR = toUnit(Array.from({ length: 10 }, (_, i): Vec2 => {
  const a = ((-90 + 36 * i) * Math.PI) / 180, r = i % 2 ? 0.5 : 1;
  return [r * Math.cos(a), r * Math.sin(a)];
}));
const TREE = (() => {
  // (three storeys with drooping tips, and a stem wide enough to hold)
  const right: Ring = [[50, 0], [71, 27], [63, 27.5], [84, 55], [74, 55.5], [100, 87], [60, 87], [60, 100]];
  return toUnit([...right, ...right.slice(1).reverse().map(([x, y]): Vec2 => [100 - x, y])]);
})();
const HOUSE: Ring = [[0.5, 0], [0.68, 0.153], [0.68, 0.04], [0.82, 0.04], [0.82, 0.272], [1, 0.425], [0.92, 0.425], [0.92, 1], [0.08, 1], [0.08, 0.425], [0, 0.425]];

/** The bauble with its cap, `w` x `h`: a round ball at the bottom, the cap and its ring on top. */
function bauble(w: number, h: number): Ring[] {
  const r = w / 2, cy = h - r, neck = w * 0.13, ring = Math.min(w * 0.08, (h - w) * 0.36), cap = ring * 1.72;
  const from = (Math.asin(neck / r) * 180) / Math.PI;
  const ball = arc(w / 2, cy, r, r, -90 + from, 270 - from, 200), loop = arc(w / 2, ring, ring, ring, 134, 406, 40);
  return [[...ball, [w / 2 - neck, cap], ...loop, [w / 2 + neck, cap]], oval(w / 2, ring, ring * 0.45, ring * 0.45, 40).reverse()];
}

export interface DrawnShape {
  /** What is cut along. */
  rings: Ring[];
  /** Holes made with a punch, never with the scissors: middle and radius. */
  punched: { x: number; y: number; r: number }[];
}

/** The drawn line of a shape on a card of W x H px. ('stamp': the straight rectangle; its holes are cut/cardOutline.ts.) */
export function drawnShape(s: CardShape, W: number, H: number, pxPerMm: number): DrawnShape {
  const [x0, y0, w, h] = shapeBox(s, W, H), short = Math.min(w, h);
  const put = (ring: Ring): Ring => ring.map(([x, y]) => [x0 + x, y0 + y]);
  const fill = (ring: Ring): Ring => put(ring.map(([x, y]) => [x * w, y * h]));
  switch (s.kind) {
    case 'rounded':
      return { rings: [put(rounded(w, h, Math.min(short / 2, Math.max(3 * pxPerMm, short * 0.085))))], punched: [] };
    case 'circle':
    case 'oval':
      return { rings: [oval(x0 + w / 2, y0 + h / 2, w / 2, h / 2)], punched: [] };
    case 'heart':
      return { rings: [fill(HEART)], punched: [] };
    case 'star':
      return { rings: [fill(STAR)], punched: [] };
    case 'tree':
      return { rings: [fill(TREE)], punched: [] };
    case 'house':
      return { rings: [fill(HOUSE)], punched: [] };
    case 'bauble': {
      const [ball, hole] = bauble(w, h), b = hole.reduce((t, [x, y]) => [Math.min(t[0], x), Math.max(t[1], x), Math.min(t[2], y), Math.max(t[3], y)], [Infinity, -Infinity, Infinity, -Infinity]);
      return { rings: [put(ball)], punched: [{ x: x0 + (b[0] + b[1]) / 2, y: y0 + (b[2] + b[3]) / 2, r: (b[1] - b[0]) / 2 }] };
    }
    case 'tag': {
      // upright: the clipped corners are at the top; lying down: at the left
      const flat = W > H, a = flat ? h : w, c = a * 0.27, r = Math.min(3.5 * pxPerMm, a * 0.07);
      const up: Ring = flat ? [[0, c], [c, 0], [w, 0], [w, h], [c, h], [0, h - c]] : [[c, 0], [w - c, 0], [w, c], [w, h], [0, h], [0, c]];
      return { rings: [put(up)], punched: [flat ? { x: x0 + c * 0.78, y: y0 + h / 2, r } : { x: x0 + w / 2, y: y0 + c * 0.78, r }] };
    }
    case 'own':
      return { rings: s.ring && s.ring.length >= 3 ? [fill(s.ring)] : [put(rounded(w, h, 0))], punched: [] };
    default:
      return { rings: [[[0, 0], [W, 0], [W, H], [0, H]]], punched: [] };
  }
}

/** A shape of one's own from an outline in any unit. `on`: a card of this size, the outline stays where it was drawn on it. */
export function ownShape(outline: readonly Vec2[], on?: { w: number; h: number }): CardShape | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const pts = on ? outline.map(([x, y]): Vec2 => [Math.min(on.w, Math.max(0, x)), Math.min(on.h, Math.max(0, y))]) : outline;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const w = x1 - x0, h = y1 - y0;
  if (pts.length < 3 || !(w > 0) || !(h > 0)) return null;
  const ring = thin(pts.map(([x, y]): Vec2 => [(x - x0) / w, (y - y0) / h]), 0.0015).map(([x, y]): [number, number] => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]);
  if (ring.length < 3) return null;
  const round = (v: number) => Math.round(v * 1e5) / 1e5;
  return { v: CARD_SHAPE_VERSION, kind: 'own', ring, aspect: round(w / h), ...(on ? { box: [round(x0 / on.w), round(y0 / on.h), round(w / on.w), round(h / on.h)] as [number, number, number, number] } : {}) };
}

/** Fewer points for the same line: none of those left out was further than `off` from it. */
function thin(pts: readonly Vec2[], off: number): Vec2[] {
  if (pts.length < 4) return [...pts];
  const keep = new Uint8Array(pts.length), far = pts.reduce((b, p, i) => (Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) > Math.hypot(pts[b][0] - pts[0][0], pts[b][1] - pts[0][1]) ? i : b), 0);
  const n = pts.length, todo: [number, number][] = [[0, far], [far, n]];
  keep[0] = keep[far] = 1;
  while (todo.length) {
    const [a, b] = todo.pop()!, A = pts[a], B = pts[b % n], dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy);
    let worst = off, at = -1;
    for (let i = a + 1; i < b; i++) {
      const p = pts[i], d = l > 1e-9 ? Math.abs((p[0] - A[0]) * dy - (p[1] - A[1]) * dx) / l : Math.hypot(p[0] - A[0], p[1] - A[1]);
      if (d > worst) { worst = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const MAX_POINTS = 3000;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** An untrusted `background.shape`. Undefined = a rectangle (also for a shape this version does not know). */
export function normalizeShape(raw: unknown): CardShape | undefined {
  const o = raw as Partial<CardShape> | null;
  if (!o || typeof o !== 'object' || o.v !== CARD_SHAPE_VERSION) return undefined;
  if (o.kind !== 'own') {
    if (!(CARD_SHAPE_KINDS as readonly unknown[]).includes(o.kind)) return undefined;
    const hole = o.kind === 'stamp' && num(o.hole) ? { hole: Math.min(1, Math.max(0, o.hole)) } : {};
    const foot = o.foot === 1 && FOOTED.includes(o.kind as CardShapeKind) ? { foot: 1 as const } : {};
    return { v: CARD_SHAPE_VERSION, kind: o.kind as CardShapeKind, ...hole, ...foot };
  }
  if (!Array.isArray(o.ring) || o.ring.length < 3 || o.ring.length > MAX_POINTS) return undefined;
  if (!o.ring.every((p) => Array.isArray(p) && num(p[0]) && num(p[1]) && p[0] >= -0.001 && p[1] >= -0.001 && p[0] <= 1.001 && p[1] <= 1.001)) return undefined;
  if (!num(o.aspect) || o.aspect < 0.05 || o.aspect > 20) return undefined;
  const b = o.box, box = Array.isArray(b) && b.length === 4 && b.every(num) && b[0] >= 0 && b[1] >= 0 && b[2] > 0.02 && b[3] > 0.02 && b[0] + b[2] <= 1.001 && b[1] + b[3] <= 1.001;
  return { v: CARD_SHAPE_VERSION, kind: 'own', ring: o.ring.map(([x, y]) => [x, y]), aspect: o.aspect, ...(box ? { box: [b[0], b[1], b[2], b[3]] as [number, number, number, number] } : {}) };
}

export const normalizeOverEdge = (raw: unknown): OverEdge | undefined => (raw === 'out' || raw === 'cut' ? raw : undefined);

// ---------------------------------------------------------------------------------------------- what sticks out

/** Glue, glitter and what is written end at the card's edge, whatever is chosen: there is nothing beyond it to lie on. */
export const canStickOut = (l: Pick<Layer, 'kind'>): boolean => l.kind === 'image' || l.kind === 'text' || l.kind === 'shape' || l.kind === 'craft' || l.kind === 'tape';

/** A pipe cleaner that stands up: scissors along the card's edge pass under it. */
const isHandle = (l: Pick<Layer, 'kind'>): boolean => l.kind === 'craft' && !!(l as CraftLayer).handle;

type Card = { background: Pick<Background, 'overEdge'> };
/** Does this piece reach over the card's edge, when it lies there? Its own choice, else the card's. */
export const sticksOut = (p: Card, l: Pick<Layer, 'kind' | 'overEdge'>): boolean => isHandle(l) || canStickOut(l) && (l.overEdge ?? p.background?.overEdge ?? 'cut') === 'out';

/**
 * The card while a hand holds pieces: those are whole wherever they are, also on a card (or for a piece) that trims at the edge,
 * and are trimmed when it lets go. The card itself when nothing differs.
 */
export function wholeInHand<P extends Pick<Project, 'background' | 'layers'>>(p: P, held: ReadonlySet<string>): P {
  let some = false;
  const layers = p.layers.map((l) => {
    if (!held.has(l.id) || !canStickOut(l) || sticksOut(p, l)) return l;
    some = true;
    let r = lifted.get(l);
    if (!r) lifted.set(l, (r = { ...l, overEdge: 'out' }));
    return r;
  });
  return some ? { ...p, layers } : p;
}
const lifted = new WeakMap<Layer, Layer>();

/** May this piece reach over the card's edge where it lies? Says yes a little early (an edge that is torn or has a shape lies further in). */
export function reachesEdge(p: Pick<Project, 'canvas' | 'background'>, l: Layer): boolean {
  if (p.background.shape) return true;
  const { widthPx: W, heightPx: H, dpi } = p.canvas, mm = dpi / 25.4, m = (p.background.edge === 'clean' ? 2 : 8) * mm;
  const [w, h] = halfSize(l, mm), c = Math.abs(Math.cos(l.transform.rotation)), s = Math.abs(Math.sin(l.transform.rotation));
  const hx = w * c + h * s + m, hy = w * s + h * c + m, { x, y } = l.transform;
  return x - hx < 0 || y - hy < 0 || x + hx > W || y + hy > H;
}

/** Half the size of a piece's box before it is turned, card px: near enough to know how much room the picture needs around the card. */
export function halfSize(l: Layer, pxPerMm: number): Vec2 {
  const sy = Math.abs(l.transform.scale), sx = sy * (l.transform.aspect ?? 1);
  switch (l.kind) {
    case 'image':
      return [(l.crop.w * l.sourceScale * sx) / 2, (l.crop.h * l.sourceScale * sy) / 2];
    case 'shape':
      return [(l.width * sx) / 2, (l.height * sy) / 2];
    case 'tape':
      return [(l.lengthMm * pxPerMm * sx) / 2, (l.widthMm * pxPerMm * sy) / 2];
    case 'text': {
      const lines = l.text.split('\n'), longest = Math.max(1, ...lines.map((t) => t.trim().length)), cap = l.sizeMm * pxPerMm;
      return [(longest * (1 + l.letterSpacing) * cap * sx) / 2, ((1 + (lines.length - 1) * l.lineSpacing) * cap * sy) / 2];
    }
    case 'craft': {
      if (l.handle && l.path?.length) return handleBox(l, pxPerMm, sx, sy);
      const r = (l.sizeMm * pxPerMm) / 2, far = (i: 0 | 1) => r + Math.max(0, ...(l.path ?? []).map((q) => Math.abs(q[i])));
      return [far(0) * sx, far(1) * sy];
    }
    default:
      return [0, 0];
  }
}

/** The four corners of a piece's box as it lies on the card, `more` px larger on every side. */
export function pieceBox(l: Layer, pxPerMm: number, more = 0): Vec2[] {
  const [w, h] = halfSize(l, pxPerMm), c = Math.cos(l.transform.rotation), s = Math.sin(l.transform.rotation), x = w + more, y = h + more;
  return ([[-x, -y], [x, -y], [x, y], [-x, y]] as const).map(([u, v]) => [l.transform.x + u * c - v * s, l.transform.y + u * s + v * c]);
}

/** (its arch lies past its feet, on one side of them only; the box is taken even on both) */
function handleBox(l: CraftLayer, pxPerMm: number, sx: number, sy: number): Vec2 {
  const h = l.handle!, a = l.path![0], b = l.path![l.path!.length - 1], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, out = (1.12 * h.heightMm * Math.sin((h.lean * Math.PI) / 180) + Math.sign(h.lean) * l.sizeMm) * pxPerMm, wide = 1.5 * l.sizeMm * pxPerMm;
  const at = [a, b, [a[0] + (dy / d) * out, a[1] - (dx / d) * out], [b[0] + (dy / d) * out, b[1] - (dx / d) * out]], far = (i: 0 | 1): number => wide + Math.max(...at.map((q) => Math.abs(q[i])));
  return [far(0) * sx, far(1) * sy];
}

/** The room around the card, in shares of its short side: few steps, so that the picture does not grow with every pixel of a drag. */
const STEPS = [0.08, 0.16, 0.28, 0.45] as const;

/** The box (px) around the card (its rectangle, or `card`: the box of its shape) and everything that sticks out of it. */
export function boxPx(p: Laid, card?: readonly [number, number, number, number], every = false): [number, number, number, number] {
  const { widthPx: W, heightPx: H, dpi } = p.canvas, box: [number, number, number, number] = card ? [...card] : [0, 0, W, H];
  if (!p.background || !p.layers) return box;
  const shown = groupIndex(p);
  for (const l of p.layers) {
    if (!shown.visible(l) || l.behind || !(every ? canStickOut(l) : sticksOut({ background: p.background }, l))) continue;
    const [w, h] = halfSize(l, dpi / 25.4), c = Math.abs(Math.cos(l.transform.rotation)), s = Math.abs(Math.sin(l.transform.rotation));
    const hx = w * c + h * s, hy = w * s + h * c, { x, y } = l.transform;
    box[0] = Math.min(box[0], x - hx); box[1] = Math.min(box[1], y - hy); box[2] = Math.max(box[2], x + hx); box[3] = Math.max(box[3], y + hy);
  }
  return box;
}

/** On which side of a page its fold is: 0 left, 1 top, 2 right, 3 bottom. */
export const foldSide = ({ fold, page }: Leaf): 0 | 1 | 2 | 3 => (fold === 'top' ? (page === 'inside-left' ? 3 : 1) : page === 'inside-left' || page === 'back' ? 2 : 0);
/** How far (px) anything on a page reaches over its fold; 0: nothing does. */
export function pastFoldPx(p: Laid, leaf: Leaf): number {
  const { widthPx: W, heightPx: H } = p.canvas, b = boxPx(p, undefined, true), side = foldSide(leaf);
  return Math.max(0, Math.min(side % 2 ? H : W, [-b[0], -b[1], b[2] - W, b[3] - H][side]));
}

/** That box in mm (x0, y0, x1, y1), for a camera that has to have all of it in the picture. Undefined: nothing sticks out. */
export function reachOf(p: Laid): [number, number, number, number] | undefined {
  if (p.opening || !beyondCard(p)?.px) return undefined;
  const mm = p.canvas.dpi / 25.4;
  return boxPx(p).map((v) => v / mm) as [number, number, number, number];
}

/** How much room (px) the picture needs around the card for what sticks out of it. 0 = nothing does. */
export function stickOutPx(p: Laid): number {
  const { widthPx: W, heightPx: H, dpi } = p.canvas, mm = dpi / 25.4, short = Math.min(W, H);
  const b = boxPx(p), over = Math.max(-b[0], -b[1], b[2] - W, b[3] - H);
  // (a piece that only touches the edge needs none)
  if (over <= 0.5 * mm) return 0;
  const need = (over + 3 * mm) / short;
  return Math.round(short * (STEPS.find((v) => v >= need) ?? STEPS[STEPS.length - 1]));
}

/** The steps of the room a screen draws, side by side, in shares of the short side. Finer than STEPS: that room costs no file. */
export const SHOWN_STEP = 0.04;

/**
 * The part of the file's picture (`frame`: the card with the same room on all four sides) that a screen has to draw where there is
 * nothing around the card: room only on the sides where something sticks out, never more than the file's. What is left out has no paper.
 */
export function shownRect(p: Laid, frame: readonly [number, number, number, number]): [number, number, number, number] {
  const { widthPx: W, heightPx: H, dpi } = p.canvas, mm = dpi / 25.4, step = SHOWN_STEP * Math.min(W, H);
  const b = boxPx(p), over = [-b[0], -b[1], b[2] - W, b[3] - H], file = [-frame[0], -frame[1], frame[2] - W, frame[3] - H];
  // (3 mm more, as stickOutPx: for torn and rough edges and soft shadows. 1 mm on a side with nothing over it: the card's own edge is
  // drawn a little past its line, and a picture that ends there cuts it)
  const [l, t, r, d] = over.map((v, i) => Math.min(file[i], Math.round(v <= 0.5 * mm ? mm : Math.ceil((v + 3 * mm) / step) * step)));
  return [0 - l, 0 - t, W + r, H + d];
}

/** How far (mm) past the card's rectangle a piece may tear on its own line (build/ownTear.ts), with its hairs. */
const OWN_TEAR_MM = 2.5;
/** The room (px) that needs, on a torn card with something across its edge and no room of its own yet: else the picture would cut it straight. */
function tornRoom(p: Laid): number {
  if (p.background?.edge !== 'torn') return 0;
  const { widthPx: W, heightPx: H, dpi } = p.canvas, b = boxPx(p, undefined, true);
  return b[0] < 0 || b[1] < 0 || b[2] > W || b[3] > H ? Math.round((OWN_TEAR_MM * dpi) / 25.4) : 0;
}

type Laid = { canvas: Pick<Project['canvas'], 'widthPx' | 'heightPx' | 'dpi'> } & Partial<Pick<Project, 'background' | 'layers' | 'groups' | 'opening' | 'edgeSeen'>>;
const rooms = new WeakMap<readonly Layer[], { bg: Background; canvas: Laid['canvas']; groups: Laid['groups']; seen: Laid['edgeSeen']; room: Beyond | undefined }>();
/** `edge`: nothing but the card's edge itself asks for it (no shape, nothing sticking out). */
export type Beyond = { px: number; edge?: true };
/** Torn, burnt or fancy, on a card made since that is seen without a table too (Project.edgeSeen). */
const ownEdge = (p: Partial<Pick<Project, 'background' | 'edgeSeen'>>): boolean => !!p.edgeSeen && !!p.background && p.background.edge !== 'clean';
/**
 * The card is not simply its rectangle: it has a shape, something sticks out of it, or its edge is torn or fancy. `px`: how much room
 * that needs around it.
 * Undefined: a card as ever.
 */
export function beyondCard(p: Laid): Beyond | undefined {
  const { background: bg, layers, canvas } = p;
  if (!bg) return undefined;
  if (!layers) return bg.shape ? { px: 0 } : ownEdge(p) ? { px: 0, edge: true } : undefined;
  const had = rooms.get(layers);
  if (had && had.bg === bg && had.canvas === canvas && had.groups === p.groups && had.seen === p.edgeSeen) return had.room;
  const px = stickOutPx(p), room: Beyond | undefined = bg.shape || px > 0 ? { px } : ownEdge(p) ? { px: tornRoom(p), edge: true } : undefined;
  rooms.set(layers, { bg, canvas, groups: p.groups, seen: p.edgeSeen, room });
  return room;
}

/** The card as a view shows it that knows rectangles only (until that view is built): without its shape, everything cut off at the edge. */
export function asRectangle(p: Project): Project {
  if (!hasShapeOrOver(p)) return asStraight(p);
  let r = plain.get(p);
  if (!r) plain.set(p, (r = { ...p, edgeSeen: undefined, background: plainCard(p.background), layers: p.layers.some((l) => l.overEdge) ? p.layers.map((l) => (l.overEdge ? plainPiece(l) : l)) : p.layers }));
  return r;
}
/**
 * The card as it is drawn where its torn or fancy edge cannot be seen without a table: a picture that cannot be see-through, paper, a
 * film that lays its pictures over its own table. (A card with a shape keeps it. The same object every time.)
 */
export function asStraight(p: Project): Project {
  if (!ownEdge(p)) return p;
  let r = unseen.get(p);
  if (!r) unseen.set(p, (r = { ...p, edgeSeen: undefined }));
  return r;
}
const unseen = new WeakMap<Project, Project>();
/** The card with its shape, but nothing sticking out of it: for a view that lays its own pictures exactly over the card. */
export function asCut(p: Project): Project {
  if (!over(p.background) && !p.layers.some(over)) return p;
  let r = trimmed.get(p);
  if (!r) trimmed.set(p, (r = { ...asRectangle(p), background: { ...p.background, overEdge: undefined } }));
  return r;
}
const over = (o: { overEdge?: Background['overEdge'] }): boolean => o.overEdge === 'out' || o.overEdge === 'gap';
const trimmed = new WeakMap<Project, Project>();
/**
 * A page of a card that opens, as every view draws it (Project.crossedAs 2). What may stick out of a card with a shape is whole between the two leaves, where they part above and below the
 * fold, and is cut off everywhere else, as on every other card that opens. From leaf to leaf it lies on both and bends in the fold; what hung out beside them would go through the table when
 * the card stands. (Its edge is seen as it was: asCut forgets edgeSeen.)
 */
export function asPage(p: Project): Project {
  if (p.crossedAs !== 2) return asCut(p);
  if (p.background.overEdge !== 'out' && !p.layers.some((l) => l.overEdge === 'out')) return p;
  let r = paged.get(p);
  if (!r) {
    const to = p.background.shape ? 'gap' : undefined, turn = p.background.shape ? spanning : plainPiece;
    paged.set(p, (r = { ...p, background: p.background.overEdge === 'out' ? { ...p.background, overEdge: to } : p.background, layers: p.layers.some((l) => l.overEdge === 'out') ? p.layers.map((l) => (l.overEdge === 'out' ? turn(l) : l)) : p.layers }));
  }
  return r;
}
const paged = new WeakMap<Project, Project>(), spans = new WeakMap<Layer, Layer>();
function spanning(l: Layer): Layer {
  let r = spans.get(l);
  if (!r) spans.set(l, (r = { ...l, overEdge: 'gap' }));
  return r;
}
/** Is this piece whole between the leaves? (asPage) */
export const spansGap = (p: Card, l: Pick<Layer, 'kind' | 'overEdge'>): boolean => canStickOut(l) && (l.overEdge ?? p.background?.overEdge) === 'gap';
const plain = new WeakMap<Project, Project>();
const bare = new WeakMap<object, object>();
/** The card without its outline and with nothing sticking out. (The same object every time: the views keep what they made for it.) */
function plainCard(b: Background): Background {
  let r = bare.get(b) as Background | undefined;
  if (!r) {
    r = { ...b };
    delete r.shape;
    delete r.overEdge;
    bare.set(b, r);
  }
  return r;
}
/** A piece that follows the card at its edge. Its own `shape` (a ShapeLayer's heart, lasso...) is the piece itself and stays. */
function plainPiece(l: Layer): Layer {
  let r = bare.get(l) as Layer | undefined;
  if (!r) {
    r = { ...l };
    delete r.overEdge;
    bare.set(l, r);
  }
  return r;
}

/** Is there anything on this card that a view for rectangles leaves out? */
export const hasShapeOrOver = (p: Pick<Project, 'background' | 'layers'>): boolean => !!p.background.shape || p.background.overEdge === 'out' || p.layers.some((l) => l.overEdge === 'out');
