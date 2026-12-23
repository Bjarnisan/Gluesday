/**
 * "Arrange": new places, turns and sizes for what is already on a card, by recipe and skill. Pure and seeded; the command
 * that applies it is state/arrange.ts. Never changes colours, papers or words, never adds, removes or reorders a piece.
 * The pieces are sorted into the main thing, the words and the small things; compose.ts decides where those go.
 */
import { isWatercolour } from './papers';
import { compose, extent, orientationOf, overlapArea, rngFor, type Block, type Card, type Piece, type Placed } from './compose';
import { LEVEL_STYLE, RECIPES, type LevelId, type Orientation, type Recipe } from './compositionRecipes';
import { groupIndex } from './groups';
import { nearestStop } from './skill';
import { SCALE_MAX, SCALE_MIN } from '../engine/layerGeometry';
import type { ID, Layer, Project, Transform } from './types';

type Pt = [number, number];
/** The true cut outlines of each layer in canvas px (engine.outlines). A layer without any is left alone. */
export type Outlines = (id: ID) => Pt[][];

export interface ArrangeResult {
  /** Only the layers that change. */
  transforms: Map<ID, Transform>;
  recipe: Recipe['id'] | null;
  /** Things the user should know, in plain words. */
  notes: string[];
}

interface Box { x: number; y: number; w: number; h: number }

export interface Item {
  layer: Layer;
  z: number;
  rings: Pt[][];
  box: Box;
}

/** One or more layers that move as one rigid thing. */
export interface Unit {
  items: Item[];
  /** The layer whose turn is the unit's own. */
  host: Item;
  box: Box;
  fixed: boolean;
}

const boxOf = (pts: readonly Pt[]): Box => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
};

const turn = (x: number, y: number, a: number): Pt => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

/** On any of the rings: a shape cut as overlapping parts (the tiers of a tree) counts where either part is. */
export function inRings(x: number, y: number, rings: readonly Pt[][]): boolean {
  return rings.some((ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}

/** Share of a piece (sampled over its own shape) that lies on the other one. */
function shareOn(a: Item, b: Item): number {
  let all = 0, on = 0;
  const n = 14;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x = a.box.x + ((i + 0.5) / n - 0.5) * a.box.w;
      const y = a.box.y + ((j + 0.5) / n - 0.5) * a.box.h;
      if (!inRings(x, y, a.rings)) continue;
      all++;
      if (inRings(x, y, b.rings)) on++;
    }
  }
  if (all) return on / all;
  // a thin smear can slip between the samples
  const pts = a.rings.flat();
  return pts.filter(([x, y]) => inRings(x, y, b.rings)).length / Math.max(1, pts.length);
}

const area = (b: Box): number => b.w * b.h;
const isFollower = (l: Layer): boolean => l.kind === 'tape' || l.kind === 'glue';
export const isWords = (u: Unit): boolean => u.items.some((i) => i.layer.kind === 'text') && !u.items.some((i) => i.layer.kind === 'image');
const hasPhoto = (u: Unit): boolean => u.items.some((i) => i.layer.kind === 'image' && !i.layer.sticker);
const unitOf = (items: Item[], fixed: boolean): Unit => {
  const host = items.reduce((a, b) => (area(b.box) > area(a.box) ? b : a));
  return { items, host, fixed, box: boxOf(items.flatMap((i) => i.rings.flat())) };
};

/** Full-card and painted sheets are the card's background, not pieces on it. */
export function isBackground(it: Item, W: number, H: number): boolean {
  const wide = it.box.w >= 0.8 * W, tall = it.box.h >= 0.6 * H;
  if (it.layer.kind === 'text') return false;
  if (wide && tall) return true;
  const paper = it.layer.look?.paper?.type;
  return !!paper && isWatercolour(paper) && area(it.box) >= 0.45 * W * H;
}

interface Sorted { units: Unit[]; loose: Item[]; followers: Map<Item, Unit> }

/** What moves with what. */
export function sortPieces(project: Project, outlines: Outlines, tied: readonly (readonly ID[])[] = []): Sorted {
  const { widthPx: W, heightPx: H } = project.canvas;
  const gi = groupIndex(project);
  const items: Item[] = [];
  project.layers.forEach((layer, z) => {
    if (layer.kind === 'glitter' || !gi.visible(layer)) return;
    const rings = outlines(layer.id);
    if (!rings.length) return;
    items.push({ layer, z, rings, box: boxOf(rings.flat()) });
  });

  const byGroup = new Map<ID, Item[]>();
  const topOf = (id: ID): ID => gi.ancestors(id).at(-1) ?? id;
  // pieces joined by tape (and their groups) go as one
  const join = new Map<ID, ID>();
  const tieRoot = (id: ID): ID => (join.has(id) ? tieRoot(join.get(id)!) : id);
  for (const set of tied) {
    for (const id of set.slice(1)) {
      const a = tieRoot(topOf(set[0])), b = tieRoot(topOf(id));
      if (a !== b) join.set(b, a);
    }
  }
  for (const it of items) {
    const top = tieRoot(topOf(it.layer.id));
    byGroup.set(top, [...(byGroup.get(top) ?? []), it]);
  }
  const units: Unit[] = [];
  const followersAlone: Item[] = [];
  for (const members of byGroup.values()) {
    const fixed = members.some((m) => gi.locked(m.layer));
    if (members.length === 1) {
      const it = members[0];
      if (isFollower(it.layer)) { if (!fixed) followersAlone.push(it); continue; }
      if (isBackground(it, W, H)) continue;
    }
    units.push(unitOf(members, fixed));
  }

  // a piece lying on another one, or a mat under it, travels with it (biggest hosts first, so chains collapse)
  const order = [...units].sort((a, b) => area(b.box) - area(a.box));
  const home = new Map<Unit, Unit>();
  const root = (u: Unit): Unit => (home.has(u) ? root(home.get(u)!) : u);
  for (const u of [...order].reverse()) {
    if (u.fixed) continue;
    let best: Unit | undefined;
    for (const h of order) {
      if (h === u || root(h) === u) continue;
      const above = u.host.z > h.host.z;
      const small = area(u.box) < 0.25 * area(h.box) && !isWords(u) && !hasPhoto(u) && !hasPhoto(h);
      const label = isWords(u) && !isWords(h) && !hasPhoto(h) && area(u.box) <= 1.2 * area(h.box);
      if (above && (small || label) && shareOn(u.host, h.host) >= 0.8) { best = h; break; }
    }
    // a mat: a plain sheet just under a photo, showing as a border round it
    if (!best && !isWords(u) && !hasPhoto(u) && u.items.length === 1) {
      const photo = order.find((h) => hasPhoto(h) && !h.fixed && h.host.z > u.host.z && area(u.box) <= 3 * area(h.box) && shareOn(h.host, u.host) >= 0.9);
      if (photo) best = photo;
    }
    if (best) home.set(u, root(best));
  }
  const merged = new Map<Unit, Item[]>();
  for (const u of units) merged.set(root(u), [...(merged.get(root(u)) ?? []), ...u.items]);
  const out = [...merged].map(([r, its]) => {
    const u = unitOf(its, r.fixed);
    // a mat is bigger than its photo, but the photo decides what is upright
    u.host = its.find((i) => i.layer.kind === 'image' && !i.layer.sticker) ?? u.host;
    return u;
  });

  const loose: Item[] = [];
  const followers = new Map<Item, Unit>();
  for (const f of followersAlone) {
    let best: Unit | undefined;
    let most = 0.12;
    for (const u of out) {
      const s = Math.max(...u.items.map((i) => shareOn(f, i)));
      // the higher of two equally covered pieces is the one the tape was pressed on
      if (s > most || (best && s === most && u.host.z > best.host.z)) { most = s; best = u; }
    }
    if (best) followers.set(f, best);
    else loose.push(f);
  }
  return { units: out, loose, followers };
}

export interface Frame { cx: number; cy: number; w: number; h: number; a: number }

/** The unit's box in its own upright frame. */
export function frameOf(u: Unit): Frame {
  const a = u.host.layer.transform.rotation;
  const b = boxOf(u.items.flatMap((i) => i.rings.flat()).map(([x, y]) => turn(x, y, -a)));
  const [cx, cy] = turn(b.x, b.y, a);
  return { cx, cy, w: b.w, h: b.h, a };
}

/** Where one layer goes when its frame is carried to a new centre, turn and size. */
export function carry(layer: Layer, from: Frame, to: { x: number; y: number; rot: number }, k: number): Transform {
  const t = layer.transform;
  const da = to.rot - from.a;
  const [dx, dy] = turn((t.x - from.cx) * k, (t.y - from.cy) * k, da);
  const sized = layer.kind === 'tape' ? t.scale : Math.min(SCALE_MAX, Math.max(SCALE_MIN, t.scale * k));
  const rotation = Math.atan2(Math.sin(t.rotation + da), Math.cos(t.rotation + da));
  return { ...t, x: to.x + dx, y: to.y + dy, rotation, scale: sized };
}

/** Several photos make one main thing: side by side or stacked, all the same height. */
function cluster(frames: Frame[]): { w: number; h: number; at: { x: number; y: number; k: number }[] } {
  const gap = 4, height = 100;
  const widths = frames.map((f) => (f.w / f.h) * height);
  const inRows = (rows: number) => {
    const per = Math.ceil(frames.length / rows);
    const lines = Array.from({ length: Math.ceil(frames.length / per) }, (_, r) => widths.slice(r * per, (r + 1) * per));
    const w = Math.max(...lines.map((l) => l.reduce((s, x) => s + x, 0) + gap * (l.length - 1)));
    return { lines, w, h: lines.length * height + gap * (lines.length - 1) };
  };
  // the number of rows that comes closest to a slightly upright block, so that the whole can be large
  const off = (b: { w: number; h: number }) => Math.abs(Math.log(b.w / b.h / 0.9));
  const { lines, w: W, h: Hh } = frames.map((_, i) => inRows(i + 1)).reduce((a, b) => (off(b) < off(a) ? b : a));
  const at: { x: number; y: number; k: number }[] = [];
  lines.forEach((line, r) => {
    let x = -(line.reduce((s, w) => s + w, 0) + gap * (line.length - 1)) / 2;
    for (const w of line) {
      at.push({ x: x + w / 2, y: -Hh / 2 + r * (height + gap) + height / 2, k: height / frames[at.length].h });
      x += w + gap;
    }
  });
  return { w: W, h: Hh, at };
}

export function arrangeLevel(project: Project): LevelId {
  return nearestStop(project.pieceDefaults?.skill ?? 0.5).id;
}

function pickRecipe(level: LevelId, seed: number, has: { hero: boolean; strips: boolean; orientation: Orientation }, previous?: string): Recipe {
  // a recipe with a small place for the main thing would shrink someone's photo to a stamp
  const roomy = (r: Recipe) => !has.hero || r[has.orientation].slots.some((s) => s.role === 'focal' && s.w * s.h >= 2000);
  const fits = RECIPES.filter((r) => r.weight[level] > 0 && r.id !== previous && roomy(r) && (r.id !== 'bands' || has.strips || !has.hero));
  const r = rngFor(seed * 31 + 7);
  let left = r() * fits.reduce((s, x) => s + x.weight[level], 0);
  return fits.find((x) => (left -= x.weight[level]) < 0) ?? fits[fits.length - 1];
}

export interface ArrangeOptions {
  /** Sets of layers joined by tape (model/tapeHold.ts): each moves as one. */
  tied?: readonly (readonly ID[])[];
  seed: number;
  /** The recipe of the arrangement on the card now, so the next one differs. */
  previous?: string;
  /** For tests and contact sheets: this recipe, not a picked one. */
  recipe?: Recipe['id'];
  level?: LevelId;
}

export function arrange(project: Project, outlines: Outlines, opts: ArrangeOptions): ArrangeResult {
  const { widthPx: W, heightPx: H, dpi } = project.canvas;
  const pxmm = dpi / 25.4;
  const card = { w: W / pxmm, h: H / pxmm };
  const level = opts.level ?? arrangeLevel(project);
  const child = level === 'daycare' || level === 'kindergarten';
  const { units, loose, followers } = sortPieces(project, outlines, opts.tied);
  const none: ArrangeResult = { transforms: new Map(), recipe: null, notes: ['Nothing to arrange: there are no loose or unlocked pieces on the card'] };
  const free = units.filter((u) => !u.fixed);
  if (!free.length) return none;

  // --- what is what ---
  const frames = new Map(free.map((u) => [u, frameOf(u)]));
  const size = (u: Unit): number => frames.get(u)!.w * frames.get(u)!.h;
  const strips = free.filter((u) => u.items.length === 1 && u.host.layer.kind === 'shape' && frames.get(u)!.w >= 0.8 * W && frames.get(u)!.h <= 0.35 * H);
  const words = free.filter((u) => !strips.includes(u) && isWords(u)).sort((a, b) => a.box.y - b.box.y);
  const rest = free.filter((u) => !strips.includes(u) && !words.includes(u)).sort((a, b) => size(b) - size(a));
  const lockedMain = units.some((u) => u.fixed && hasPhoto(u) && area(u.box) >= 0.12 * W * H);
  const photos = rest.filter(hasPhoto);
  let heroes: Unit[] = [];
  if (!lockedMain) {
    if (photos.length) heroes = photos.filter((u) => size(u) >= 0.45 * size(photos[0]));
    else if (rest.length) {
      const median = size(rest[Math.floor(rest.length / 2)]);
      if (rest.length <= 2 || size(rest[0]) >= 1.6 * median) heroes = [rest[0]];
    }
  }
  // the pieces keep the order they are glued in, left to right
  heroes.sort((a, b) => a.host.z - b.host.z);
  const small = rest.filter((u) => !heroes.includes(u));
  const recipe = opts.recipe ? RECIPES.find((r) => r.id === opts.recipe)! : pickRecipe(level, opts.seed, { hero: heroes.length > 0, strips: strips.length > 0, orientation: orientationOf(card) }, opts.previous);

  // --- ask compose ---
  const pieces: Piece[] = [];
  const mm = (b: Box) => ({ x: b.x / pxmm, y: b.y / pxmm, w: b.w / pxmm, h: b.h / pxmm, rot: 0 });
  const group = heroes.length > 1 ? cluster(heroes.map((u) => frames.get(u)!)) : null;
  if (heroes.length) {
    const f = frames.get(heroes[0])!;
    const photo = heroes.some(hasPhoto);
    pieces.push({ id: 'hero', kind: photo ? 'photo' : 'shape', main: true, aspect: group ? group.w / group.h : f.w / f.h });
  }
  const typical = small.length ? size(small[Math.floor(small.length / 2)]) : 1;
  const crowd = Math.min(1, Math.sqrt(12 / Math.max(1, small.length)));
  const heroZ = heroes.length ? Math.max(...heroes.map((u) => u.host.z)) : -1;
  // more than a handful is not a layout any more: they are strewn afterwards, round what compose has placed
  const many = small.length > 5;
  if (!many) small.forEach((u, i) => {
    const f = frames.get(u)!;
    pieces.push({ id: `s${i}`, kind: 'shape', aspect: f.w / f.h, size: Math.min(1.4, Math.max(0.7, Math.sqrt(size(u) / typical))) * crowd, below: level !== 'daycare' && u.host.z < heroZ });
  });
  strips.forEach((u, i) => pieces.push({ id: `t${i}`, kind: 'strip', aspect: frames.get(u)!.w / frames.get(u)!.h }));
  units.filter((u) => u.fixed).forEach((u, i) => pieces.push({ id: `f${i}`, kind: 'shape', aspect: 1, locked: mm(u.box) }));
  const blocks: Block[] = words.map((u, i) => ({ id: `w${i}`, w: frames.get(u)!.w / pxmm, h: frames.get(u)!.h / pxmm }));
  const made = compose(recipe, level, opts.seed, { card, pieces, blocks });
  const placed = new Map(made.placed.map((p) => [p.id, p]));
  if (many) {
    const own = small.map((u, i) => ({ id: `s${i}`, w: frames.get(u)!.w / pxmm, h: frames.get(u)!.h / pxmm, below: u.host.z < heroZ, like: u.host.layer.kind === 'shape' ? ` ${JSON.stringify(u.host.layer.fill)}` : u.host.layer.kind }));
    const taken = units.filter((u) => u.fixed).map((u) => mm(u.box));
    for (const q of strew(own, level, opts.seed, card, placed.get('hero'), words.flatMap((_, i) => placed.get(`w${i}`) ?? []), taken)) placed.set(q.id, q);
  }
  if (child) unbury(placed, small, heroZ, card);

  // --- apply ---
  const transforms = new Map<ID, Transform>();
  const moved = new Map<Unit, { from: Frame; to: { x: number; y: number; rot: number }; k: number }>();
  const move = (u: Unit, from: Frame, to: { x: number; y: number; rot: number }, k: number) => {
    moved.set(u, { from, to, k });
    for (const it of u.items) transforms.set(it.layer.id, carry(it.layer, from, to, k));
  };
  const apply = (u: Unit, q: Placed | undefined) => {
    if (!q) return;
    const f = frames.get(u)!;
    move(u, f, { x: q.x * pxmm, y: q.y * pxmm, rot: q.rot }, Math.min((q.w * pxmm) / f.w, (q.h * pxmm) / f.h));
  };
  small.forEach((u, i) => apply(u, placed.get(`s${i}`)));
  words.forEach((u, i) => apply(u, placed.get(`w${i}`)));
  strips.forEach((u, i) => {
    const q = placed.get(`t${i}`);
    if (!q) return;
    apply(u, q);
    if (u.items.length === 1) {
      // a band is stretched to its place, not scaled whole
      const f = frames.get(u)!, t = transforms.get(u.host.layer.id)!, old = u.host.layer.transform;
      const scale = Math.min(SCALE_MAX, Math.max(SCALE_MIN, (old.scale * q.h * pxmm) / f.h));
      transforms.set(u.host.layer.id, { ...t, scale, aspect: (old.aspect ?? 1) * ((q.w * pxmm) / f.w) / (scale / old.scale) });
    }
  });
  const hq = placed.get('hero');
  if (hq) {
    if (group) {
      const s = (hq.w * pxmm) / group.w;
      heroes.forEach((u, i) => {
        const c = group.at[i];
        const [dx, dy] = turn(c.x * s, c.y * s, hq.rot);
        move(u, frames.get(u)!, { x: hq.x * pxmm + dx, y: hq.y * pxmm + dy, rot: hq.rot }, c.k * s);
      });
    } else apply(heroes[0], hq);
  }
  for (const [f, u] of followers) {
    const m = moved.get(u);
    if (m) transforms.set(f.layer.id, carry(f.layer, m.from, m.to, m.k));
  }

  return { transforms, recipe: recipe.id, notes: notesFor(project, loose, transforms, followers, moved, outlines) };
}

/**
 * Many small things: each keeps its own size (all scaled down together if they would not fit) and takes the best free spot.
 * A grown-up leaves clear gaps, along the edges, evenly, or gathered in two opposite corners; a child drops them about.
 * A Master lays them in mirrored pairs, like with like, so that the card has an axis.
 */
function strew(own: readonly { id: string; w: number; h: number; below: boolean; like: string }[], level: LevelId, seed: number, card: Card, hero: Placed | undefined, words: readonly Placed[], taken: readonly Box[]): Placed[] {
  const st = LEVEL_STYLE[level];
  const child = level === 'daycare' || level === 'kindergarten';
  const r = rngFor(seed + 41);
  const S = Math.min(card.w, card.h) / 100;
  const margin = (child ? 1 : st.margin) * S;
  const solid = [...words.map(extent), ...taken];
  const main = hero && extent(hero);
  const room = Math.max(0.2 * card.w * card.h, card.w * card.h - (main ? area(main) : 0) - solid.reduce((s, b) => s + area(b), 0));
  const capped = own.map((p) => {
    const k = Math.min(1, (20 * S) / Math.max(p.w, p.h));
    return { ...p, w: p.w * k, h: p.h * k };
  });
  const all = Math.min(1, Math.sqrt((0.28 * room) / capped.reduce((s, p) => s + p.w * p.h, 0)));
  const paired = level === 'master' || level === 'god';
  const style = child ? 'drop' : (['edges', 'even', 'corners'] as const)[Math.floor(r() * (paired ? 2 : 3))];
  const flip = r() < 0.5;
  const corners = [{ x: flip ? card.w : 0, y: 0 }, { x: flip ? 0 : card.w, y: card.h }];
  const out: Placed[] = [];
  const order = [...capped].sort((a, b) => b.w * b.h - a.w * a.h);
  // pairs of the same thing first, then whatever is left over, by size
  const twos: (typeof order)[] = [];
  if (paired) {
    const single: typeof order = [];
    for (const like of new Set(order.map((p) => p.like))) {
      const same = order.filter((p) => p.like === like);
      for (let i = 0; i + 1 < same.length; i += 2) twos.push([same[i], same[i + 1]]);
      if (same.length % 2) single.push(same[same.length - 1]);
    }
    single.sort((a, b) => b.w * b.h - a.w * a.h);
    for (let i = 0; i < single.length; i += 2) twos.push(single.slice(i, i + 2));
  }
  const turns = paired ? twos.sort((a, b) => b[0].w * b[0].h - a[0].w * a[0].h) : order.map((p) => [p]);
  for (const [n, pair] of turns.entries()) {
    const p = pair[0];
    const twin = pair[1];
    let rot = (Math.max(-st.tiltMax, Math.min(st.tiltMax, (r() - 0.5) * 3.4 * st.tiltSd)) * Math.PI) / 180;
    if (r() < st.anyWayRound) rot += (r() < 0.5 ? 0.5 : 1) * Math.PI;
    let best: { q: Placed; q2?: Placed; score: number } | undefined;
    for (let k = all; !best && k > 0.2 * all; k *= 0.85) {
      // a pair shares one size, so that the two sides weigh the same
      const size = twin ? Math.sqrt((p.w * p.h + twin.w * twin.h) / 2 / (p.w * p.h)) : 1;
      const e = extent({ x: 0, y: 0, w: p.w * k * size, h: p.h * k * size, rot });
      const x0 = margin + e.w / 2, x1 = card.w - x0, y0 = margin + e.h / 2, y1 = card.h - y0;
      const spots: [number, number][] = [];
      if (child) for (let i = 0; i < 40; i++) spots.push([x0 + r() * (x1 - x0), y0 + r() * (y1 - y0)]);
      else for (let y = y0; y <= y1; y += 2.5) for (let x = x0; x <= x1; x += 2.5) spots.push([x, y]);
      for (const [x, y] of spots) {
        const box = { x, y, w: e.w, h: e.h };
        const others = out.map(extent);
        const free = (at: Box, below: boolean) => {
          const grown = { ...at, w: at.w + st.minGap * S, h: at.h + st.minGap * S };
          return !solid.some((b) => overlapArea(grown, b) > (child ? st.wordsCovered * area(b) : 0))
            && !(main && overlapArea(at, main) > (below ? 0 : (child ? 0.5 : 0.15) * area(at)))
            && !others.some((o) => overlapArea(child ? at : grown, o) > (child ? 0.3 * Math.min(area(at), area(o)) : 0));
        };
        if (!free(box, p.below)) continue;
        // the twin goes to the mirrored place, clear of the first
        const other = { ...box, x: card.w - x };
        if (twin && (other.x - x < e.w + st.minGap * S || !free(other, twin.below))) continue;
        const near = Math.min(...[...others, ...solid, ...(main ? [main] : [])].map((o) => Math.hypot(x - o.x, y - o.y) - (o.w + o.h) / 4), 60);
        const edge = Math.min(x - e.w / 2, card.w - x - e.w / 2, y - e.h / 2, card.h - y - e.h / 2);
        const c = corners[n % 2];
        const score = style === 'drop' ? r() * 10
          : style === 'edges' ? Math.min(near, 22) - edge * 1.2
          : style === 'corners' ? -Math.hypot(x - c.x, y - c.y)
          : Math.min(near, edge * 2 + 6);
        if (!best || score > best.score) {
          best = { q: { id: p.id, x, y, w: p.w * k * size, h: p.h * k * size, rot }, q2: twin && mirrorOf(twin, { x: card.w - x, y, rot: -rot }, p.w * k * size, p.h * k * size), score };
        }
      }
    }
    // no room anywhere: small, in a top corner
    if (best) out.push(best.q, ...(best.q2 ? [best.q2] : []));
    else {
      // no mirrored room for a pair: one at a time; no room at all: small, in a top corner
      if (twin) turns.push([p], [twin]);
      else out.push({ id: p.id, x: margin + p.w * all * 0.15, y: margin + p.h * all * 0.15, w: p.w * all * 0.3, h: p.h * all * 0.3, rot });
    }
  }
  return out;
}

/** The twin of a pair, as large as its partner in the longer direction. */
function mirrorOf(twin: { id: string; w: number; h: number }, at: { x: number; y: number; rot: number }, w: number, h: number): Placed {
  const k = Math.max(w, h) / Math.max(twin.w, twin.h);
  return { id: twin.id, ...at, w: twin.w * k, h: twin.h * k };
}

/** A child glues things over the main thing, but the card must still show it: at most 15% of it under other pieces. */
function unbury(placed: Map<string, Placed>, small: readonly Unit[], heroZ: number, card: { w: number; h: number }): void {
  const hero = placed.get('hero');
  if (!hero) return;
  const over = small.flatMap((u, i) => (u.host.z > heroZ && placed.has(`s${i}`) ? [placed.get(`s${i}`)!] : []));
  const on = (q: Placed, x: number, y: number) => {
    const [dx, dy] = turn(x - q.x, y - q.y, -q.rot);
    return Math.abs(dx) <= q.w / 2 && Math.abs(dy) <= q.h / 2;
  };
  for (let pass = 0; pass < 200; pass++) {
    const hits = new Map<Placed, number>();
    let covered = 0;
    for (let i = 0; i < 24; i++) {
      for (let j = 0; j < 24; j++) {
        const [dx, dy] = turn(((i + 0.5) / 24 - 0.5) * hero.w, ((j + 0.5) / 24 - 0.5) * hero.h, hero.rot);
        const by = over.filter((q) => on(q, hero.x + dx, hero.y + dy));
        if (by.length) covered++;
        for (const q of by) hits.set(q, (hits.get(q) ?? 0) + 1);
      }
    }
    if (covered <= 0.15 * 576 || !hits.size) return;
    const q = [...hits].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    const a = Math.atan2(q.y - hero.y || 1, q.x - hero.x || 1);
    q.x = Math.min(card.w - q.w * 0.3, Math.max(q.w * 0.3, q.x + Math.cos(a) * card.w * 0.03));
    q.y = Math.min(card.h - q.h * 0.3, Math.max(q.h * 0.3, q.y + Math.sin(a) * card.h * 0.03));
    q.w *= 0.96;
    q.h *= 0.96;
  }
}

function notesFor(project: Project, loose: readonly Item[], transforms: Map<ID, Transform>, followers: Map<Item, Unit>, moved: Map<Unit, unknown>, outlines: Outlines): string[] {
  const notes: string[] = [];
  // does something left behind now lie across the words or the photo?
  const landed = project.layers.flatMap((l) => {
    const t = transforms.get(l.id);
    if (!t || (l.kind !== 'text' && l.kind !== 'image')) return [];
    const o = l.transform, k = t.scale / o.scale, da = t.rotation - o.rotation;
    return [outlines(l.id).map((ring) => ring.map(([x, y]): Pt => {
      const [dx, dy] = turn((x - o.x) * k, (y - o.y) * k, da);
      return [t.x + dx, t.y + dy];
    }))];
  });
  const across = loose.filter((f) => landed.some((rings) => shareOn(f, { ...f, rings, box: boxOf(rings.flat()) }) > 0.15));
  if (across.length) {
    const what = across.every((f) => f.layer.kind === 'tape') ? 'loose tape' : across.every((f) => f.layer.kind === 'glue') ? 'loose glue' : 'loose tape and glue';
    notes.push(`The ${what} stayed where it was and now lies across a picture or words — move it, or undo`);
  }
  for (const l of project.layers) {
    if (l.kind !== 'glitter' || !l.follow) continue;
    const under = [...followers.keys()].filter((f) => l.follow!.glue.includes(f.layer.id));
    const hosts = new Set(under.map((f) => followers.get(f)!).filter((u) => moved.has(u)));
    if (hosts.size > 1 || (under.length && under.length < l.follow.glue.length)) notes.push(`The glitter “${l.name}” lies on glue that went two ways, so it stayed put`);
  }
  return notes;
}
