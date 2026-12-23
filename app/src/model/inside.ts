/**
 * Pieces and the edge of a card with a shape: which ones are cut off by it, which ones stick out so far that hardly any of them is
 * glued on, and where they go when they are moved inside (CUT-193). It uses what Arrange knows about pieces (what moves with what), but
 * makes no new layout: each piece goes the shortest way that brings it in, clear of the others, and is made smaller only when it has
 * no room as it is, never so small that it cannot be read. Pure; the command is ui/cardShape/inside.ts.
 */
import { SCALE_MIN } from '../engine/layerGeometry';
import { distanceTo } from '../geometry/cutAway';
import { bounds, type Ring } from '../geometry/polygon';
import { carry, frameOf, inRings, isBackground, isWords, sortPieces, type Frame, type Item, type Outlines, type Unit } from './arrange';
import { canStickOut, sticksOut } from './cardShapes';
import type { ID, Project, Transform } from './types';

/** Less of a piece than this on the card, and it will not stay there. */
export const GLUED_LEAST = 0.25;
/** So much of it lies on the card after it was moved further in. */
const GLUED_GOOD = 0.55;
/** A piece has to lose this much (mm) before it counts as cut off: hands are not that exact. */
const LOST_MM = 0.8;
/** The smallest letters that can be read at arm's length, and the smallest piece one can still pick up, mm. */
const LETTER_MM = 4, PIECE_MM = 8;
/** Nothing is made smaller than this share of itself: rather say that it has no room. */
const SMALLEST = 0.4;

type P2 = [number, number];
/** mm, the card's own corner = 0, y down. */
interface Card { mm: number; W: number; H: number; dist: (x: number, y: number) => number; box: ReturnType<typeof bounds> }

export interface AtEdge {
  /** Cut off by the edge: what moves as one (a picture with its tape), and which pieces of it lose something. */
  cut: Unit[];
  lost: Set<ID>;
  /** Stick out, with less than a quarter of them (of one of their letters) glued on. */
  hanging: Unit[];
}

export interface Inside {
  transforms: Map<ID, Transform>;
  moved: Unit[];
  smaller: Unit[];
  /** They do not fit, even smaller. */
  noRoom: Unit[];
  /** Locked or stuck down. */
  held: Unit[];
}

const cardOf = (p: Project, rings: readonly Ring[]): Card => {
  const mm = p.canvas.dpi / 25.4, own = rings.map((r) => r.map(([x, y]): P2 => [x / mm, y / mm]));
  return { mm, W: p.canvas.widthPx / mm, H: p.canvas.heightPx / mm, dist: distanceTo(own), box: bounds(own) };
};

/** Points all over a set of outlines, mm; of something very thin its outline. */
function spread(rings: readonly P2[][], mm: number, n = 12): P2[] {
  const b = bounds(rings), out: P2[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = b.minX + ((i + 0.5) / n) * (b.maxX - b.minX), y = b.minY + ((j + 0.5) / n) * (b.maxY - b.minY);
    if (inRings(x, y, rings)) out.push([x / mm, y / mm]);
  }
  return out.length >= 6 ? out : rings.flat().map(([x, y]): P2 => [x / mm, y / mm]);
}
const rim = (items: readonly Item[], mm: number): P2[] =>
  items.flatMap((i) => i.rings.flatMap((r) => r.filter((_, k) => k % Math.max(1, Math.floor(r.length / 48)) === 0).map(([x, y]): P2 => [x / mm, y / mm])));
const share = (pts: readonly P2[], on: (x: number, y: number) => boolean): number => pts.filter(([x, y]) => on(x, y)).length / Math.max(1, pts.length);

/** The parts of a unit that hold or fall by themselves: each letter of a word, else the piece. */
const partsOf = (u: Unit, mm: number): P2[][] =>
  u.items.filter((i) => canStickOut(i.layer) && i.layer.kind !== 'tape').flatMap((i) => (i.layer.kind === 'text' ? i.rings.map((r) => spread([r], mm, 7)) : [spread(i.rings, mm)]));

/** A band from one side of the card to the other, a ground, a full sheet: it is meant to be trimmed with the card. */
function meantToBeCut(u: Unit, W: number, H: number): boolean {
  const { x, y, w, h } = u.box, near = 0.03;
  if (u.items.length === 1 && isBackground(u.items[0], W, H)) return true;
  if (!u.items.every((i) => i.layer.kind === 'shape' || i.layer.kind === 'tape')) return false;
  return (x - w / 2 <= near * W && x + w / 2 >= (1 - near) * W) || (y - h / 2 <= near * H && y + h / 2 >= (1 - near) * H);
}

interface Sorted { units: Unit[]; followers: Map<Item, Unit>; card: Card; at: AtEdge }

function look(p: Project, outlines: Outlines, rings: readonly Ring[], tied: readonly (readonly ID[])[]): Sorted {
  const { widthPx: W, heightPx: H } = p.canvas, card = cardOf(p, rings), sorted = sortPieces(p, outlines, tied), at: AtEdge = { cut: [], lost: new Set(), hanging: [] };
  const units = sorted.units.filter((u) => !meantToBeCut(u, W, H) && !u.items.every((i) => i.layer.behind));
  for (const u of units) {
    const out = u.items.filter((i) => sticksOut(p, i.layer)), rest = u.items.filter((i) => canStickOut(i.layer) && i.layer.kind !== 'tape' && !i.layer.behind && !out.includes(i));
    const lost = rest.filter((i) => rim([i], card.mm).some(([x, y]) => card.dist(x, y) > LOST_MM));
    if (lost.length) {
      at.cut.push(u);
      for (const i of lost) at.lost.add(i.layer.id);
    } else if (out.length) {
      // (on the card, or on another piece that lies there: that holds as well)
      const under = units.filter((o) => o !== u && o.host.z < u.host.z), held = (x: number, y: number): boolean => card.dist(x, y) < 0 || under.some((o) => o.items.some((i) => sticksOut(p, i.layer) && inRings(x * card.mm, y * card.mm, i.rings)));
      const beyond = rim(out, card.mm).some(([x, y]) => card.dist(x, y) > LOST_MM);
      if (beyond && partsOf(u, card.mm).some((pts) => share(pts, held) < GLUED_LEAST)) at.hanging.push(u);
    }
  }
  return { units, followers: sorted.followers, card, at };
}

/** Which pieces the edge of this card cuts off, and which ones hang beside it. `rings`: the card's outline, card px. */
export const atEdge = (p: Project, outlines: Outlines, rings: readonly Ring[], tied: readonly (readonly ID[])[] = []): AtEdge => look(p, outlines, rings, tied).at;

/** How small this may become, as a share of its size now. */
function leastOf(u: Unit, f: Frame, mm: number): number {
  let k = Math.max(SMALLEST, Math.min(1, PIECE_MM / (Math.max(f.w, f.h) / mm)));
  for (const { layer: l } of u.items) {
    if (l.kind === 'text') k = Math.max(k, Math.min(1, LETTER_MM / (l.sizeMm * l.transform.scale)));
    k = Math.max(k, Math.min(1, SCALE_MIN / l.transform.scale));
  }
  return k;
}

/** Where the others lie, so that nothing lands on a face or a word. */
class Taken {
  private static readonly CELL = 1.5;
  private readonly w: number;
  private readonly h: number;
  private readonly on: Uint8Array;
  constructor(card: Card) {
    this.w = Math.ceil(card.W / Taken.CELL) + 1;
    this.h = Math.ceil(card.H / Taken.CELL) + 1;
    this.on = new Uint8Array(this.w * this.h);
  }
  put(rings: readonly P2[][], weight: number): void {
    const b = bounds(rings), c = Taken.CELL;
    for (let j = Math.max(0, Math.floor(b.minY / c)); j < Math.min(this.h, b.maxY / c + 1); j++) for (let i = Math.max(0, Math.floor(b.minX / c)); i < Math.min(this.w, b.maxX / c + 1); i++) if (inRings((i + 0.5) * c, (j + 0.5) * c, rings)) this.on[j * this.w + i] = Math.max(this.on[j * this.w + i], weight);
  }
  at(x: number, y: number): number {
    const i = Math.floor(x / Taken.CELL), j = Math.floor(y / Taken.CELL);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? 0 : this.on[j * this.w + i];
  }
}

/** What a step to the side, a smaller piece and a covered neighbour cost: smaller is the last thing one does. */
const SMALLER = 3, COVERS = 3;
/** So large a share of the card is its main thing, which finds its place before the words do. */
const MAIN = 0.12;

export function moveInside(p: Project, outlines: Outlines, rings: readonly Ring[], tied: readonly (readonly ID[])[] = []): Inside {
  const { units, followers, card, at } = look(p, outlines, rings, tied), { mm } = card, short = Math.min(card.box.maxX - card.box.minX, card.box.maxY - card.box.minY);
  const out: Inside = { transforms: new Map(), moved: [], smaller: [], noRoom: [], held: [] };
  const todo = [...at.cut, ...at.hanging], taken = new Taken(card), weight = (u: Unit): number => (isWords(u) ? 2 : 1);
  const inMm = (u: Unit): P2[][] => u.items.flatMap((i) => i.rings.map((r) => r.map(([x, y]): P2 => [x / mm, y / mm])));
  for (const u of units) if (!todo.includes(u) || u.fixed) taken.put(inMm(u), weight(u));
  const air = Math.min(2.5, 0.025 * short), step = Math.max(1.2, short / 70);
  // (the main thing first, then the words, then the rest from large to small)
  const size = (u: Unit): number => (u.box.w * u.box.h) / (p.canvas.widthPx * p.canvas.heightPx), rank = (u: Unit): number => (isWords(u) ? 1 : size(u) >= MAIN ? 0 : 2);
  todo.sort((a, b) => rank(a) - rank(b) || (isWords(a) ? a.box.y - b.box.y : size(b) - size(a)));
  for (const u of todo) {
    if (u.fixed) { out.held.push(u); continue; }
    const f = frameOf(u), cx = f.cx / mm, cy = f.cy / mm, all = at.cut.includes(u), least = leastOf(u, f, mm);
    const edge = rim(u.items.filter((i) => i.layer.kind !== 'tape' && i.layer.kind !== 'glue'), mm).map(([x, y]): P2 => [x - cx, y - cy]), parts = partsOf(u, mm).map((pts) => pts.map(([x, y]): P2 => [x - cx, y - cy])), inner = parts.flat();
    const fits = (x: number, y: number, k: number): boolean =>
      all ? edge.every(([a, b]) => card.dist(x + k * a, y + k * b) <= -air)
        : parts.every((pts) => share(pts, (a, b) => card.dist(x + k * a, y + k * b) < 0) >= GLUED_LEAST + 0.1) && share(inner, (a, b) => card.dist(x + k * a, y + k * b) < 0) >= GLUED_GOOD;
    const covers = (x: number, y: number, k: number): number => inner.reduce((s, [a, b]) => s + taken.at(x + k * a, y + k * b), 0) / inner.length;
    const before = covers(cx, cy, 1), price = (x: number, y: number, k: number): number => Math.hypot(x - cx, y - cy) / short + SMALLER * (1 - k) + COVERS * Math.max(0, covers(x, y, k) - before);
    let best: { x: number; y: number; k: number; cost: number } | null = null;
    const i0 = Math.floor((card.box.minX - cx) / step), i1 = Math.ceil((card.box.maxX - cx) / step), j0 = Math.floor((card.box.minY - cy) / step), j1 = Math.ceil((card.box.maxY - cy) / step);
    for (let k = 1; k > least - 0.04; k -= 0.05) {
      const size = Math.max(least, k);
      if (best && SMALLER * (1 - size) >= best.cost) break;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = cx + i * step, y = cy + j * step, near = Math.hypot(i, j) * step / short + SMALLER * (1 - size);
        if ((best && near >= best.cost) || !fits(x, y, size)) continue;
        const cost = price(x, y, size);
        if (!best || cost < best.cost - 1e-9) best = { x, y, k: size, cost };
      }
    }
    if (!best) { out.noRoom.push(u); taken.put(inMm(u), weight(u)); continue; }
    // the grid is coarse: back towards where it was, as far as it still fits, and as large as it still fits
    for (let d = step / 2, n = 0; n < 6; n++, d /= 2) {
      for (const [dx, dy, dk] of [[Math.sign(cx - best.x), 0, 0], [0, Math.sign(cy - best.y), 0], [0, 0, (0.05 * d) / step]]) {
        const x: number = Math.abs(cx - best.x) < d ? (dx ? cx : best.x) : best.x + dx * d, y: number = Math.abs(cy - best.y) < d ? (dy ? cy : best.y) : best.y + dy * d, k = Math.min(1, best.k + dk);
        if ((x === best.x && y === best.y && k === best.k) || !fits(x, y, k)) continue;
        const cost = price(x, y, k);
        if (cost < best.cost) best = { x, y, k, cost };
      }
    }
    const to = { x: best.x * mm, y: best.y * mm, rot: f.a }, { k } = best;
    for (const i of u.items) out.transforms.set(i.layer.id, carry(i.layer, f, to, k));
    for (const [t, host] of followers) if (host === u) out.transforms.set(t.layer.id, carry(t.layer, f, to, k));
    out.moved.push(u);
    if (k < 0.995) out.smaller.push(u);
    taken.put(inMm(u).map((r) => r.map(([x, y]): P2 => [best!.x + k * (x - cx), best!.y + k * (y - cy)])), weight(u));
  }
  return out;
}

/** The outlines of pieces that were just given new places, before they are cut anew. */
export function carriedOutlines(p: Project, outlines: Outlines, transforms: ReadonlyMap<ID, Transform>): { project: Project; outlines: Outlines } {
  const was = new Map(p.layers.map((l) => [l.id, l.transform]));
  const project = { ...p, layers: p.layers.map((l) => { const t = transforms.get(l.id); return t ? { ...l, transform: t } : l; }) };
  return {
    project,
    outlines: (id) => {
      const o = was.get(id), t = transforms.get(id), own = outlines(id);
      if (!o || !t) return own;
      const ky = t.scale / o.scale, kx = ky * ((t.aspect ?? 1) / (o.aspect ?? 1)), c0 = Math.cos(o.rotation), s0 = Math.sin(o.rotation), c = Math.cos(t.rotation), s = Math.sin(t.rotation);
      return own.map((r) => r.map(([x, y]): P2 => {
        const dx = x - o.x, dy = y - o.y, a = kx * (dx * c0 + dy * s0), b = ky * (-dx * s0 + dy * c0);
        return [t.x + a * c - b * s, t.y + a * s + b * c];
      }));
    },
  };
}
