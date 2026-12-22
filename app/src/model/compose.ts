/**
 * Arrange a card: where each piece goes, by recipe and skill level (docs/research/COMPOSITION.md sections 3 to 7).
 * Pure and seeded; used by the quick card (quick/composeCard.ts) and Arrange (model/arrange.ts). It decides where the maker MEANT to put things; the hand's slip and turn
 * (skillTasks place.piece) are added afterwards by the caller.
 */
import { LEVEL_STYLE, type Box, type LevelId, type Orientation, type Recipe } from './compositionRecipes';

export interface Card { w: number; h: number }

export type PieceKind = 'photo' | 'shape' | 'mat' | 'strip' | 'ground';

export interface Piece {
  id: string;
  kind: PieceKind;
  /** Width / height. */
  aspect: number;
  /** The one big shape of a card without a photo. */
  main?: boolean;
  /** Has an up and a down (a tree, not a dot): only the youngest stick it any way round. */
  hasUp?: boolean;
  /** Times the recipe's size for an accent: keeps a card's own big and small apart. */
  size?: number;
  /** Lies under the main thing in the gluing order, so it must not be placed over it. */
  below?: boolean;
  /** Locked pieces are obstacles and are returned exactly as given. */
  locked?: { x: number; y: number; w: number; h: number; rot: number };
}

/** Centre and size in mm, turn in radians (clockwise). */
export interface Placed { id: string; x: number; y: number; w: number; h: number; rot: number; accent?: boolean }

/** A run of letters that is set as one piece of lettering. */
export interface Run {
  /** Lines of this run; a child's card has one line per run. */
  lines: string[];
  x: number;
  y: number;
  /** The space the run has, mm. */
  w: number;
  h: number;
  capMm: number;
  /** Extra letter spacing in em. */
  spacing: number;
  rot: number;
}

export interface Composition {
  orientation: Orientation;
  mirrored: boolean;
  /** Bottom to top: the gluing order (locked pieces are not listed). */
  placed: Placed[];
  words: Run[];
}

export interface ComposeInput {
  card: Card;
  pieces: readonly Piece[];
  words?: string;
  /** Lettering that is already cut (a card being arranged): placed as whole blocks in the words' place, stacked in the order given. */
  blocks?: readonly Block[];
}

export interface Block { id: string; w: number; h: number }

type Rect = { x: number; y: number; w: number; h: number };

export function rngFor(seed: number): () => number {
  let a = (Math.imul(seed | 0, 2654435761) + 97) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, a: number, z: number): number => (v < a ? a : v > z ? z : v);
const isChild = (l: LevelId): boolean => l === 'daycare' || l === 'kindergarten';
const isMaster = (l: LevelId): boolean => l === 'master' || l === 'god';
/** Recipes whose point is their symmetry: Master leaves them symmetrical. */
const SYMMETRIC = new Set(['row-of-three', 'wreath', 'bands']);
/** Recipes that are off centre to begin with: Master keeps their places and only steps the sizes. */
const LOPSIDED = new Set(['thirds', 'corner-cluster', 'triangle-scatter']);
/** Longest side of an accent, % of the card's short side (COMPOSITION.md section 3). */
const ACCENT_MAX: Record<LevelId, number> = { daycare: 26, kindergarten: 20, weekend: 18, master: 21, god: 21 };

export const orientationOf = (card: Card): Orientation => (card.w > card.h ? 'landscape' : 'portrait');

/** How many pieces a card made from nothing should have (an existing card is never added to or thinned). */
export function suggestPieces(recipe: Recipe, level: LevelId, seed: number, orientation: Orientation): { fillers: number; mats: number; strips: number; ground: boolean } {
  const slots = recipe[orientation].slots;
  const n = (r: string) => slots.filter((s) => s.role === r).length;
  const r = rngFor(seed + 11);
  // one habit per card: a child makes "a few big things" or "lots of small ones"
  const many = habitMany(seed);
  const base = n('filler');
  let fillers = base;
  const childBase = Math.max(3, base);
  if (level === 'daycare') fillers = Math.round(childBase * (many ? 1.7 + r() * 0.3 : 0.7 + r() * 0.3)) + (many ? 2 : 0);
  else if (level === 'kindergarten') fillers = Math.round(childBase * (many ? 1.4 : 1)) + (many ? 1 : 0);
  else if (isMaster(level) && recipe.id === 'wreath') fillers = base * 2;
  else if (isMaster(level) && !SYMMETRIC.has(recipe.id)) fillers = Math.max(4, Math.round(base * 1.5));
  const mats = n('mat') === 0 ? 0 : level === 'daycare' ? (r() < 0.4 ? 1 : 0) : isMaster(level) ? 2 : 1;
  return { fillers, mats, strips: level === 'daycare' && r() < 0.6 ? 0 : isMaster(level) && recipe.id === 'bands' ? n('strip') * 3 : n('strip'), ground: n('ground') > 0 };
}

const habitMany = (seed: number): boolean => rngFor(seed + 5)() < 0.5;

const toMm = (b: Box, card: Card, mirrored: boolean): Rect => ({
  x: ((mirrored ? 100 - b.x : b.x) / 100) * card.w,
  y: (b.y / 100) * card.h,
  w: (b.w / 100) * card.w,
  h: (b.h / 100) * card.h,
});

function fit(aspect: number, box: Rect): { w: number; h: number } {
  return aspect > box.w / box.h ? { w: box.w, h: box.w / aspect } : { w: box.h * aspect, h: box.h };
}

/** The upright box round a turned piece. */
export function extent(p: { x: number; y: number; w: number; h: number; rot: number }): Rect {
  const c = Math.abs(Math.cos(p.rot)), s = Math.abs(Math.sin(p.rot));
  return { x: p.x, y: p.y, w: p.w * c + p.h * s, h: p.w * s + p.h * c };
}

export function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2);
  const h = Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Keeps a piece `m` mm from the edge, shrinking it if the card is too small for it. */
function inside(p: Placed, card: Card, m: number): void {
  const e = extent(p);
  const k = Math.min(1, (card.w - 2 * m) / e.w, (card.h - 2 * m) / e.h);
  if (k < 1) { p.w *= k; p.h *= k; }
  const f = extent(p);
  p.x = clamp(p.x, m + f.w / 2, card.w - m - f.w / 2);
  p.y = clamp(p.y, m + f.h / 2, card.h - m - f.h / 2);
}

export function compose(recipe: Recipe, level: LevelId, seed: number, input: ComposeInput): Composition {
  const { card, pieces } = input;
  const st = LEVEL_STYLE[level];
  const orientation = orientationOf(card);
  const variant = recipe[orientation];
  const S = Math.min(card.w, card.h) / 100;
  const r = rngFor(seed);
  const gauss = () => clamp(Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r()), -1.8, 1.8);
  const between = (a: number, b: number) => a + (b - a) * r();
  const mirrored = r() < 0.5;
  const child = isChild(level);
  const asym = isMaster(level) && !SYMMETRIC.has(recipe.id) && !LOPSIDED.has(recipe.id);

  const slotsOf = (role: string): Rect[] => variant.slots.filter((s) => s.role === role).map((s) => toMm(s, card, mirrored));
  const photo = pieces.find((p) => p.kind === 'photo');
  const hero = photo ?? pieces.find((p) => p.kind === 'shape' && p.main);
  const text = input.words?.trim() ?? '';
  const blocks = input.blocks ?? [];
  const lettered = text !== '' || blocks.length > 0;
  const textOnly = !hero && lettered;
  let focalBox = slotsOf('focal')[0];
  let wordBox = slotsOf('greeting')[0];
  if (textOnly) wordBox = toMm(variant.textOnly, card, mirrored);
  if (!lettered && focalBox && wordBox) {
    // no words: the main thing grows down over their place
    const top = Math.min(focalBox.y - focalBox.h / 2, wordBox.y - wordBox.h / 2);
    const bottom = Math.max(focalBox.y + focalBox.h / 2, wordBox.y + wordBox.h / 2);
    focalBox = { ...focalBox, y: (top + bottom) / 2, h: bottom - top };
  }
  // Master leans the main thing off the middle; a card of words only stays centred
  if (asym && focalBox && !textOnly && Math.abs(focalBox.x - card.w / 2) < card.w * 0.03) {
    const lean = (mirrored ? -1 : 1) * card.w * 0.1;
    focalBox = { ...focalBox, x: focalBox.x + lean, w: focalBox.w * 0.88 };
    if (wordBox && Math.abs(wordBox.x - card.w / 2) < card.w * 0.03) wordBox = { ...wordBox, x: wordBox.x + lean * 0.4, w: wordBox.w - Math.abs(lean) * 0.8 };
  }

  const placed: Placed[] = [];
  const fixed: Placed[] = pieces.filter((p) => p.locked).map((p) => ({ id: p.id, ...p.locked! })); // own flag: a fixed place on the card, not a layer's lock
  const free = pieces.filter((p) => !p.locked); // own flag: the same

  const put = (p: Piece, box: Rect, scale: number, opts: { scatter?: number; tilt?: boolean } = {}): Placed => {
    const size = fit(p.aspect, box);
    const q: Placed = { id: p.id, x: box.x, y: box.y, w: size.w * scale, h: size.h * scale, rot: 0 };
    const sc = (opts.scatter ?? 1) * st.planScatter * S;
    q.x += gauss() * sc;
    q.y += gauss() * sc;
    if (opts.tilt !== false) {
      q.rot = (clamp(gauss() * st.tiltSd, -st.tiltMax, st.tiltMax) * Math.PI) / 180;
      if (p.hasUp !== false && r() < st.anyWayRound) q.rot += (r() < 0.5 ? 0.5 : 1) * Math.PI;
    }
    placed.push(q);
    return q;
  };

  // --- backgrounds: ground, strips, mats ---
  const bgBoxes = { ground: slotsOf('ground'), strip: slotsOf('strip') };
  const count: Record<string, number> = { ground: 0, strip: 0 };
  for (const p of free.filter((q) => q.kind === 'ground' || q.kind === 'strip')) {
    const kind = p.kind as 'ground' | 'strip';
    const i = count[kind]++;
    const places = bgBoxes[kind];
    let box = places[i] ?? places[0] ?? { x: card.w / 2, y: card.h * 0.92, w: card.w, h: card.h * 0.14 };
    if (places.length && i >= places.length) {
      // a second round: thin lines just above and below each band
      const of = places[i % places.length];
      const up = Math.floor(i / places.length) % 2 ? -1 : 1;
      box = { ...of, y: of.y + up * (of.h / 2 + 2.4 * S), h: 1.4 * S };
    }
    const jag = level === 'daycare' ? 1 : level === 'kindergarten' ? 0.4 : 0;
    placed.push({ id: p.id, x: box.x + gauss() * 3 * S * jag, y: box.y + gauss() * 3 * S * jag, w: box.w * (jag ? 1 - 0.12 * jag * r() : box.w > card.w * 0.98 ? 1.04 : 1), h: box.h, rot: gauss() * 0.06 * jag });
  }

  // --- the main thing ---
  let focal: Placed | undefined;
  if (hero && focalBox) {
    const scale = child ? between(st.sizeFactor[0], Math.min(1.1, st.sizeFactor[1])) : 1;
    const mats = free.filter((p) => p.kind === 'mat');
    const border = [3.2, 1.5];
    const outer = mats.length >= 2 ? (level === 'master' || level === 'god' ? 5.5 : 6) : mats.length ? (child ? 6 : 3.2) : 0;
    const box = { ...focalBox, w: focalBox.w - 2 * outer, h: focalBox.h - 2 * outer };
    if (child && lettered) { box.y -= box.h * 0.05; box.h *= 0.9; }
    focal = put(hero, box, scale, { scatter: level === 'daycare' ? 0.6 : 0.4, tilt: false });
    focal.rot = level === 'daycare' ? gauss() * 0.2 : level === 'kindergarten' ? gauss() * 0.07 : 0;
    // mats: outermost first; a child's are uneven
    const widths = mats.length >= 2 ? [outer, outer - (level === 'weekend' ? border[0] : border[1] + 1.2)] : [outer];
    placed.pop();
    mats.forEach((m, i) => {
      const b = widths[i] ?? 1.5;
      const off = level === 'daycare' ? 2.5 * S : level === 'kindergarten' ? 1.2 * S : 0;
      placed.push({ id: m.id, x: focal!.x + gauss() * off, y: focal!.y + gauss() * off, w: focal!.w + 2 * b, h: focal!.h + 2 * b, rot: focal!.rot + (child ? gauss() * 0.08 : 0) });
    });
    placed.push(focal);
    if (!child) inside(focal, card, st.margin * S + outer);
  }

  // --- the words ---
  let words = text && wordBox ? layWords(text, level, wordBox, card, seed) : [];
  if (recipe.id === 'bands' && textOnly && !child && words.length) words = bandWords(words[0], placed, pieces, card, S);
  const wordRects = words.map((w) => extent({ x: w.x, y: w.y, w: w.w, h: w.h, rot: w.rot }));
  const lettering = blocks.length && wordBox ? layBlocks(blocks, level, wordBox, card, seed) : [];
  wordRects.push(...lettering.map(extent));
  placed.push(...lettering);

  // --- the accents ---
  const fillers = free.filter((p) => p.kind === 'shape' && p !== hero);
  let slots = slotsOf('filler');
  if (!slots.length) slots = [{ x: card.w * 0.12, y: card.h * 0.1, w: card.w * 0.13, h: card.h * 0.09 }, { x: card.w * 0.88, y: card.h * 0.1, w: card.w * 0.13, h: card.h * 0.09 }];
  const heroRect = focal ? extent(focal) : (wordRects[0] ?? { x: card.w / 2, y: card.h / 2, w: card.w * 0.6, h: card.h * 0.3 });
  const accents: Placed[] = [];
  const many = habitMany(seed);
  fillers.forEach((p, i) => {
    if (asym) {
      // a cluster of three sizes on one shoulder of the main thing, one or two small answers diagonally opposite
      const side = mirrored ? -1 : 1;
      const d = clamp(Math.max(...slots.map((s) => Math.min(s.w, s.h))), 14 * S, (ACCENT_MAX[level] / 1.3) * S);
      const hx = heroRect.x - side * heroRect.w / 2, ty = heroRect.y - heroRect.h / 2;
      const lx = heroRect.x + side * heroRect.w / 2, by = heroRect.y + heroRect.h / 2;
      const plan = [
        { x: hx, y: ty + d * 0.35, k: 1.3 },
        { x: hx - side * d * 0.25, y: ty + d * 1.15, k: 0.78 },
        { x: lx, y: by - d * 0.55, k: 0.55 },
        { x: hx + side * d * 0.75, y: ty + d * 0.05, k: 0.5 },
        { x: lx - side * d * 0.5, y: by + d * 0.15, k: 0.42 },
      ];
      const t = plan[i % plan.length];
      const ring = 1 + Math.floor(i / plan.length) * 0.35;
      const q = put(p, { x: t.x, y: t.y * ring, w: d * t.k, h: d * t.k }, 1, { tilt: true });
      q.accent = i === 0 || i === 2 || i === 4;
      accents.push(q);
      return;
    }
    let box = slots[i % slots.length];
    if (level === 'weekend' && recipe.id === 'hero-over-words' && focal && i < 2) {
      // a pair at the foot of the main thing, not one in each top corner: that looks like a template
      const side = mirrored ? -1 : 1;
      const k = i ? 0.75 : 1.25;
      box = { x: heroRect.x - side * heroRect.w * (i ? 0.54 : 0.44), y: heroRect.y + heroRect.h / 2 - box.h * (i ? 1.35 : 0.35), w: box.w * k, h: box.h * k };
    }
    const extra = Math.floor(i / slots.length);
    if (extra && isMaster(level) && LOPSIDED.has(recipe.id)) {
      // small satellites above the pieces already there: one group, not strays
      box = { ...box, x: box.x + (i % 2 ? 1 : -1) * box.w * 0.45, y: box.y - box.h * 0.6, w: box.w * 0.7, h: box.h * 0.7 };
    } else if (extra && isMaster(level)) {
      // a second, smaller tier stacked above or below, so that mirrored places stay mirrored
      const away = box.y < card.h / 2 ? 1 : -1;
      box = { ...box, y: box.y + away * box.h * 0.95, w: box.w * 0.55, h: box.h * 0.55 };
    } else if (extra) {
      // more pieces than places: a child heaps them near the first, others start a second round
      const a = r() * 2 * Math.PI, far = level === 'daycare' ? 1.1 : 1.35;
      box = { ...box, x: box.x + Math.cos(a) * box.w * far, y: box.y + Math.abs(Math.sin(a)) * box.h * far, w: box.w * 0.8, h: box.h * 0.8 };
    }
    let scale = between(st.sizeFactor[0], st.sizeFactor[1]) * (p.size ?? 1);
    if (child) scale *= many ? 0.8 : 1.1;
    if (isMaster(level)) scale *= LOPSIDED.has(recipe.id) ? [1, 0.65, 0.45][i % 3] : SYMMETRIC.has(recipe.id) ? (i < 2 ? 1.1 : i < 4 ? 0.8 : 0.65) : 1;
    const b = { ...box, x: box.x + (card.w / 2 - box.x) * st.centrePull * r() * 1.4, y: box.y + (card.h / 2 - box.y) * st.centrePull * r() };
    const q = put(p, b, scale);
    const big = (ACCENT_MAX[level] * S) / Math.max(q.w, q.h);
    if (big < 1) { q.w *= big; q.h *= big; }
    // Master's one accent colour, in two places, also where the recipe stays symmetrical
    if (isMaster(level)) q.accent = i < 2;
    accents.push(q);
  });

  // --- checks ---
  const margin = st.margin * S;
  if (!child) {
    const solids: Rect[] = [...fixed.map(extent)];
    for (const q of accents) {
      inside(q, card, margin);
      const under = focal && pieces.find((p) => p.id === q.id)?.below;
      separate(q, card, margin, st.minGap * S, under && focal ? [...wordRects, extent(focal)] : wordRects, solids, focal && !under ? extent(focal) : undefined);
      solids.push(extent(q));
    }
  } else {
    for (const q of accents) {
      // the centre stays on the card; the youngest may hang over
      q.x = clamp(q.x, q.w * 0.3, card.w - q.w * 0.3);
      q.y = clamp(q.y, q.h * 0.3, card.h - q.h * 0.3);
      if (st.margin >= 0) inside(q, card, margin);
      if (photo && focal) limitCover(q, [extent(focal)], 0.06, card);
      else if (focal) limitCover(q, [extent(focal)], level === 'daycare' ? 0.25 : 0.12, card);
      // the whole block of words, not line by line: a piece must not settle between two lines
      if (wordRects.length) limitCover(q, [around(wordRects)], st.wordsCovered, card);
    }
  }
  // a child glues in any order: some accents go under the main thing
  const under = level === 'daycare' && focal ? new Set(accents.filter(() => r() < 0.35).map((q) => q.id)) : new Set<string>();
  const low = placed.filter((q) => under.has(q.id));
  const rest = placed.filter((q) => !under.has(q.id));
  return { orientation, mirrored, placed: [...low, ...rest], words };
}

/** Stacks ready-cut lettering in the words' place at one common scale; a child's is off square and uneven in size. */
function layBlocks(blocks: readonly Block[], level: LevelId, box: Rect, card: Card, seed: number): Placed[] {
  const st = LEVEL_STYLE[level];
  const S = Math.min(card.w, card.h) / 100;
  const r = rngFor(seed + 31);
  const jag = level === 'daycare' ? 1 : level === 'kindergarten' ? 0.45 : 0;
  const wide = Math.max(...blocks.map((b) => b.w)), tall = blocks.reduce((h, b) => h + b.h * 1.15, 0);
  // the lettering keeps the size it was cut at unless the card asks otherwise: the recipe's place may make it larger,
  // but only makes it smaller when it would not fit on the card
  const inSlot = Math.min(box.w / wide, box.h / tall);
  let k = Math.max(Math.min(inSlot, 1.4), Math.min(1, (0.86 * card.w) / wide, (box.h * 1.5) / tall));
  if (jag) k *= 1 + (r() - 0.4) * 0.45 * jag;
  const total = blocks.reduce((h, b) => h + b.h * k * 1.15, 0);
  let y = box.y - total / 2;
  return blocks.map((b) => {
    const q: Placed = { id: b.id, x: box.x + (r() - 0.5) * 12 * S * jag, y: y + (b.h * k * 1.15) / 2, w: b.w * k, h: b.h * k, rot: (r() - 0.5) * 0.24 * jag };
    y += b.h * k * 1.15;
    inside(q, card, Math.max(2, st.margin) * S);
    return q;
  });
}

/** One small piece of the fine work: rank 0 is the largest, in the middle of the swag. */
export interface Fine { x: number; y: number; size: number; rot: number; rank: number }

/**
 * What only the God-like level does: many small pieces in graded sizes. A swag that hugs the open side of the main thing
 * with a small answer opposite; a closed ring round the words (wreath); a graded row above and below a card of words.
 * `focal` is the main thing with its mats; `square` = it has corners. Smallest first: the gluing order.
 */
export function fineWork(recipe: Recipe, card: Card, words: readonly Run[], focal: Placed | undefined, square: boolean, mirrored: boolean): Fine[] {
  const S = Math.min(card.w, card.h) / 100;
  const out: Fine[] = [];
  const text = words.map((w) => extent(w));
  const block = text.length ? around(text) : undefined;
  const hero = focal && extent(focal);
  const margin = 6 * S;
  const add = (x: number, y: number, size: number, rot: number, rank: number): boolean => {
    const e = { x, y, w: size, h: size };
    if (x < margin + size / 2 || x > card.w - margin - size / 2 || y < margin + size / 2 || y > card.h - margin - size / 2) return false;
    if (block && overlapArea({ ...e, w: size + 4 * S, h: size + 4 * S }, block) > 0) return false;
    // never on each other: an even row, or none
    if (out.some((q) => Math.hypot(q.x - x, q.y - y) < 0.42 * (q.size + size))) return false;
    out.push({ x, y, size, rot, rank });
    return true;
  };
  if (recipe.id === 'wreath' && block) {
    const rx = card.w / 2 - margin - 6 * S, ry = Math.min(card.h / 2 - margin - 6 * S, rx * 1.25);
    // the free stretches of the ring (the main thing and the words may interrupt it), each filled from end to end with
    // one and the same gap, and alike from both ends
    const N = 720, near = 10 * S;
    const at = (i: number, wide = 1): [number, number, number] => { const a = (i / N) * 2 * Math.PI - Math.PI / 2; return [card.w / 2 + Math.cos(a) * rx * wide, block.y + Math.sin(a) * ry * wide, a]; };
    const free = Array.from({ length: N }, (_, i) => {
      const [x, y] = at(i), e = { x, y, w: near, h: near };
      return (!hero || overlapArea(e, hero) <= 0.02 * near * near) && overlapArea({ x, y, w: near + 3 * S, h: near + 3 * S }, block) === 0 &&
        y - near * 0.6 > margin && y + near * 0.6 < card.h - margin;
    });
    const step = (i: number): number => { const [x, y] = at(i), [u, v] = at(i + 1); return Math.hypot(u - x, v - y); };
    const sizes = (n: number, k: number, closed: boolean): number => [12, 8, 10, 7][(closed ? k : Math.min(k, n - 1 - k)) % 4] * S;
    const start = free.indexOf(false);
    const closed = start < 0;
    for (let i = 0; i < N; ) {
      const from = closed ? 0 : start + i;
      let to = from;
      while (to < from + N && free[to % N]) to++;
      i += to - from + 1;
      let long = 0;
      for (let k = from; k < to - (closed ? 0 : 1); k++) long += step(k);
      if (long < 14 * S) continue;
      const need = (n: number): number => { let t = 0; for (let k = 0; k < (closed ? n : n - 1); k++) t += (sizes(n, k, closed) + sizes(n, (k + 1) % n, closed)) / 2; return t; };
      let n = closed ? 4 : 2;
      while (need(n + (closed ? 4 : 1)) + (n + (closed ? 4 : 0)) * 2.6 * S <= long) n += closed ? 4 : 1;
      const gap = (long - need(n)) / (closed ? n : n - 1);
      let k = 0, gone = 0, next = 0;
      for (let q = from; q <= to && k < n; q++) {
        if (gone >= next - 1e-6 || q === to) {
          const [x, y, a] = at(q % N, k % 2 ? 0.97 : 1.02);
          add(x, y, sizes(n, k, closed), a + Math.PI / 2, k % 4);
          next += (sizes(n, k, closed) + sizes(n, (k + 1) % n, closed)) / 2 + gap;
          k++;
        }
        gone += step(q);
      }
    }
  } else if (!hero) {
    if (!block) return out;
    for (const dir of [-1, 1]) {
      const y = block.y + dir * (block.h / 2 + 11 * S);
      for (let k = -4; k <= 4; k++) add(card.w / 2 + Math.sign(k) * (Math.abs(k) * 10 - k * k * 0.45) * S, y, (11 - Math.abs(k) * 1.6) * S, k * 0.2, Math.abs(k));
    }
  } else {
    const middle = Math.abs(hero.x - card.w / 2) < 3 * S;
    const ox = middle ? (mirrored ? -1 : 1) : hero.x < card.w / 2 ? 1 : -1;
    const oy = block && block.y < hero.y ? 1 : -1;
    const swag = (sx: number, sy: number, n: number, biggest: number): void => {
      const rx = hero.w / 2 + (square ? 0 : biggest * 0.3), ry = hero.h / 2 + (square ? 0 : biggest * 0.3);
      // every second piece is a small one between two larger, so that it reads as a spray and not as a row of buttons
      const sizeAt = (k: number): number => biggest * (1 - (k / (n + 1)) * 0.62) * (k % 2 ? 0.6 : 1);
      for (const dir of [1, -1]) {
        let a = Math.atan2(sy * 0.75 * ry, sx * rx), far = 0;
        for (let k = 0; k <= n; k++) {
          const size = sizeAt(k);
          if (k || dir > 0) {
            let laid: boolean;
            if (square) {
              // along the two edges that meet in the corner
              const x = hero.x + sx * (rx - (dir > 0 ? far : 0)), y = hero.y + sy * (ry - (dir > 0 ? 0 : far));
              const off = (k % 4 === 1 ? 0.3 : k % 4 === 3 ? -0.2 : 0) * biggest;
              laid = add(x + (dir > 0 ? 0 : sx * off), y + (dir > 0 ? sy * off : 0), size, Math.atan2(sy, sx) + dir * k * 0.35, k);
            } else laid = add(hero.x + Math.cos(a) * rx * (k % 4 === 1 ? 1.06 : 1), hero.y + Math.sin(a) * ry * (k % 4 === 1 ? 1.06 : 1), size, a + (dir * Math.PI) / 2, k);
            // the arm ends where something is in the way: no hole in the row
            if (!laid && k) break;
          }
          // the same gap between all of them, measured along the curve
          const step = (size + sizeAt(k + 1)) / 2 + 0.6 * S;
          far += step;
          for (let i = 0; i < 12; i++) a += (dir * step) / 12 / Math.hypot(rx * Math.sin(a), ry * Math.cos(a));
        }
      }
    };
    swag(ox, oy, square ? 6 : 7, 17 * S);
    swag(-ox, -oy, 2, 9 * S);
  }
  return out.sort((a, b) => a.size - b.size);
}

/** Pieces stand clear of the words, and either clearly apart or clearly overlapping each other. */
function separate(q: Placed, card: Card, margin: number, gap: number, words: readonly Rect[], others: readonly Rect[], focal?: Rect): void {
  const bad = (): boolean => {
    const e = extent(q);
    const grown = { ...e, w: e.w + gap, h: e.h + gap };
    if (words.some((w) => overlapArea(grown, w) > 0)) return true;
    // accents may lie over the edge of the main thing, but not on much of it
    if (focal && overlapArea(e, focal) > Math.min(0.55 * e.w * e.h, 0.09 * focal.w * focal.h)) return true;
    return others.some((o) => {
      const share = overlapArea(e, o) / Math.min(e.w * e.h, o.w * o.h);
      return share < 0.12 ? overlapArea(grown, o) > 0 : share > 0.35;
    });
  };
  if (!bad()) return;
  const x0 = q.x, y0 = q.y;
  for (let k = 1; k >= 0.1; k -= 0.12) {
    if (k < 1) { q.w *= 0.88; q.h *= 0.88; }
    const e = extent(q);
    let best: { x: number; y: number; d: number } | undefined;
    for (let y = margin + e.h / 2; y <= card.h - margin - e.h / 2; y += 2.5) {
      for (let x = margin + e.w / 2; x <= card.w - margin - e.w / 2; x += 2.5) {
        const d = (x - x0) ** 2 + (y - y0) ** 2;
        if (best && d >= best.d) continue;
        q.x = x; q.y = y;
        if (!bad()) best = { x, y, d };
      }
    }
    if (best) { q.x = best.x; q.y = best.y; return; }
  }
  // no room at all: the smallest size, in the corner furthest from the words
  const e = extent(q);
  q.x = margin + e.w / 2;
  q.y = margin + e.h / 2;
}

function around(rects: readonly Rect[]): Rect {
  const x0 = Math.min(...rects.map((r) => r.x - r.w / 2)), x1 = Math.max(...rects.map((r) => r.x + r.w / 2));
  const y0 = Math.min(...rects.map((r) => r.y - r.h / 2)), y1 = Math.max(...rects.map((r) => r.y + r.h / 2));
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}

/** A child covers some of the words or the main thing, but not the lot. */
function limitCover(q: Placed, words: readonly Rect[], most: number, card: Card): void {
  const share = () => words.reduce((m, w) => Math.max(m, overlapArea(extent(q), w) / (w.w * w.h)), 0);
  for (let i = 0; i < 60 && share() > most; i++) {
    const w = words.reduce((a, b) => (overlapArea(extent(q), a) > overlapArea(extent(q), b) ? a : b));
    const dy = q.y < w.y ? -1 : 1;
    q.y += dy * card.h * 0.015;
    const e = extent(q);
    if (q.y < e.h * 0.3 || q.y > card.h - e.h * 0.3) { q.y -= dy * card.h * 0.015; q.w *= 0.9; q.h *= 0.9; }
  }
}

/** A card of words in bands: one line each, and a band of paper behind every second line. */
function bandWords(block: Run, placed: Placed[], pieces: readonly Piece[], card: Card, S: number): Run[] {
  const n = block.lines.length;
  const pitch = Math.min(block.capMm * 1.75, (card.h * 0.78) / n);
  const top = block.y - (pitch * n) / 2;
  const runs = block.lines.map((line, i) => ({ ...block, lines: [line], y: top + pitch * (i + 0.5), h: block.capMm, w: Math.min(block.w, widthOf(line, block.capMm, block.spacing)) }));
  const strips = placed.filter((p) => pieces.find((q) => q.id === p.id)?.kind === 'strip');
  // main bands behind the 2nd, 4th... line (a single line gets one); what is left over are pinstripes beside them
  const under = runs.filter((_, i) => (n === 1 ? i === 0 : i % 2 === 1));
  strips.forEach((s, i) => {
    const run = under[i % under.length];
    const round = Math.floor(i / under.length);
    s.x = card.w / 2;
    s.w = card.w * 1.04;
    s.rot = 0;
    s.h = round ? 1.4 * S : pitch;
    s.y = round ? run.y + (round % 2 ? -1 : 1) * (pitch / 2 + 2.4 * S) : run.y;
  });
  for (let i = strips.length - 1; i >= under.length * 3; i--) placed.splice(placed.indexOf(strips[i]), 1);
  return runs;
}

// --- words ----------------------------------------------------------------

/** Rough width of a cut capital, share of the capital height. The caller measures the real outlines and corrects. */
const GLYPH = 0.85;
const widthOf = (s: string, cap: number, spacing: number): number =>
  [...s].reduce((w, ch) => w + (ch === ' ' ? 0.5 : GLYPH + spacing) * cap, 0);

/** Best break into at most four lines for someone who plans: large letters first, then even lines. */
export function breakLines(text: string, boxW: number, boxH: number): string[] {
  const forced = text.split('\n').map((s) => s.trim()).filter(Boolean);
  if (forced.length > 1) return forced;
  const words = (forced[0] ?? '').split(/\s+/);
  let all: string[][] = [[words[0]]];
  for (let i = 1; i < words.length; i++) {
    all = all.flatMap((ls) => [[...ls.slice(0, -1), `${ls[ls.length - 1]} ${words[i]}`], [...ls, words[i]]]).filter((ls) => ls.length <= 4);
    if (all.length > 400) all = all.slice(0, 400);
  }
  const small = /(^|\s)(fra|from|til|to|og|and|i|på|of)$/i;
  const score = (ls: string[]) =>
    Math.min(boxW / Math.max(...ls.map((s) => widthOf(s, 1, 0.08))), boxH / (1 + (ls.length - 1) * 1.32)) * (ls.some((s) => small.test(s)) ? 0.75 : 1);
  const best = Math.max(...all.map(score));
  const uneven = (ls: string[]) => Math.max(...ls.map((s) => s.length)) - Math.min(...ls.map((s) => s.length));
  return all.filter((l) => score(l) >= best * 0.94).sort((a, b) => uneven(a) - uneven(b) || a.length - b.length)[0];
}

export function layWords(text: string, level: LevelId, box: Rect, card: Card, seed: number): Run[] {
  const st = LEVEL_STYLE[level];
  const S = Math.min(card.w, card.h) / 100;
  if (!isChild(level)) {
    const lines = breakLines(text, box.w, box.h);
    const cap = Math.min(st.capHeight[1] * S, box.w / Math.max(...lines.map((s) => widthOf(s, 1, 0.08))), box.h / (1 + (lines.length - 1) * 1.32));
    // the space the letters really take, not the whole slot: accents may use what is left
    const w = Math.min(box.w, Math.max(...lines.map((s) => widthOf(s, cap, 0.08))));
    const h = Math.min(box.h, cap * (1 + (lines.length - 1) * 1.32));
    return [{ lines, x: box.x, y: box.y, w, h, capMm: cap, spacing: 0.08, rot: 0 }];
  }
  const r = rngFor(seed + 23);
  const young = level === 'daycare';
  const margin = (young ? 2 : 4) * S;
  // a child's words are not bound to the adult's narrow column: they start near the left and use the whole card
  const left = margin + r() * (young ? 14 : 8) * S;
  const right = card.w - margin;
  let cap = clamp(box.h / 1.6, st.capHeight[0] * S, st.capHeight[1] * S);
  for (let attempt = 0; ; attempt++) {
    const runs = childRuns(text, young, cap, left, right, r);
    const last = runs[runs.length - 1];
    const total = last.y + last.capMm / 2;
    const room = Math.min(card.h - margin * 2, box.h * (young ? 1.7 : 1.35));
    if (total <= room || attempt > 12) {
      const top = clamp(box.y - total / 2, margin, Math.max(margin, card.h - margin - total));
      for (const run of runs) run.y += top;
      return runs;
    }
    cap *= 0.9;
  }
}

/** Sets words from the left without measuring first: squeeze at the end of a line, then carry on underneath. */
function childRuns(text: string, young: boolean, cap: number, left: number, right: number, r: () => number): Run[] {
  const runs: Run[] = [];
  const spacing = young ? 0.02 + r() * 0.3 : 0.05 + r() * 0.15;
  const slope = (r() - 0.5) * (young ? 0.16 : 0.07);
  let x = left;
  let y = cap / 2;
  let line = '';
  const push = (s: string, at: number, c: number, sp: number, dy = 0) => {
    const w = Math.min(widthOf(s, c, sp), right - at);
    runs.push({ lines: [s], x: at + w / 2, y: y + dy, w, h: c, capMm: c, spacing: sp, rot: slope + (r() - 0.5) * (young ? 0.08 : 0.02) });
  };
  const newLine = () => {
    if (line) push(line, x, cap, spacing);
    line = '';
    y += cap * (young ? 1.4 + r() * 0.3 : 1.45);
    x = left + (young ? r() * cap : 0);
  };
  const paragraphs = text.split('\n');
  paragraphs.forEach((para, pi) => {
    if (pi) newLine();
    for (const word of para.trim().split(/\s+/).filter(Boolean)) {
      let rest = word;
      for (;;) {
        const joined = line ? `${line} ${rest}` : rest;
        if (x + widthOf(joined, cap, spacing) <= right) { line = joined; break; }
        const at = x + (line ? widthOf(`${line} `, cap, spacing) : 0);
        const left_ = right - at;
        const squeezed = widthOf(rest, cap, 0);
        const least = young ? 0.6 : 0.75;
        if (left_ > 0 && squeezed * least <= left_ && squeezed > 0) {
          // the last letters are crowded in, smaller and lower
          const c = cap * Math.min(1, left_ / squeezed);
          if (line) push(line, x, cap, spacing);
          push(rest, at, c, 0, (cap - c) / 2);
          line = '';
          x = right;
          break;
        }
        if (young && left_ > cap * 2 && [...rest].length > 3) {
          // the youngest just carry on underneath, in the middle of a word
          const chars = [...rest];
          const n = clamp(Math.floor(left_ / ((GLYPH + spacing) * cap)), 2, chars.length - 1);
          line = line ? `${line} ${chars.slice(0, n).join('')}` : chars.slice(0, n).join('');
          rest = chars.slice(n).join('');
          newLine();
          continue;
        }
        if (line || x > left + cap) { newLine(); continue; }
        // a word longer than a whole line
        const chars = [...rest];
        if (young && chars.length > 3) {
          const n = clamp(Math.floor((right - x) / ((GLYPH + spacing) * cap)), 2, chars.length - 1);
          line = chars.slice(0, n).join('');
          rest = chars.slice(n).join('');
          newLine();
          continue;
        }
        const c = cap * Math.min(1, (right - x) / Math.max(1e-6, squeezed));
        push(rest, x, c, 0);
        x = right;
        break;
      }
    }
  });
  if (line) push(line, x, cap, spacing);
  return runs;
}
