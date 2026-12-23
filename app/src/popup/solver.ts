/**
 * Pop-up card: the paper engineering. Pure geometry, no DOM. One mechanism: parallel folds (docs/POPUP.md).
 *
 * The card opens to 90 degrees: the wall page (the card's own picture) stands, the floor page lies in front of it. In the
 * cross-section every point is p * floor + q * wall from the fold. A standing piece is the line p = a, a paper strip the
 * line q = b: with the two pages they make parallelograms, so every length holds at every opening, and the construction at
 * any angle is a linear image of the one at 90 degrees: what does not cross there never crosses.
 *
 * All lengths in mm.
 */
export type V3 = [number, number, number];

/** A piece of silhouette: x from the piece's middle, v up from its bottom. */
export interface Rect {
  x0: number;
  x1: number;
  v0: number;
  v1: number;
}

/** Nothing of the closed card comes nearer its edge than this: room for cutting and paper thickness. */
export const MARGIN = 5;
/** The foot's glue tab. */
export const TAB = 9;
/** The glue tab at each end of a strip. */
export const STRUT_TAB = 8;
/** Least depth between two pieces that stand behind one another (more than a tab). */
export const GAP = 11;
/** More pieces than this are fiddly to build: the rest stay flat unless asked for. */
export const AUTO_MOST = 6;

export const solidAt = (rects: readonly Rect[], x: number, v: number): boolean => rects.some((r) => x >= r.x0 && x <= r.x1 && v >= r.v0 && v <= r.v1);

export interface PieceIn {
  id: string;
  /** Middle of the piece, from the card's left side. */
  cx: number;
  w: number;
  h: number;
  /** Silhouette. */
  rects: Rect[];
  /** Its bottom on the flat card, from the top edge: lower in the picture stands nearer the viewer. */
  bottom: number;
  /** Stacking order on the flat card (higher lies on top). */
  z: number;
  /** Pieces it lies on top of: they must stand behind it. */
  over: string[];
  /** It is several loose bits of paper. */
  loose?: boolean;
  /** The person's own choice; absent: the program chooses. */
  want?: boolean;
}

/**
 * Something printed on the back wall that a strip should not cross: x from the card's left side, v up from the fold.
 * strong: words or a face, never covered. Else decoration, covered only when there is no other place.
 */
export interface Keep {
  /** The piece it is cut out with: when that one stands, this is not on the wall any more. */
  owner: string;
  x0: number;
  x1: number;
  v0: number;
  v1: number;
  strong: boolean;
  /** Words: a standing piece may not hide them. They move to the floor, in front. */
  words?: boolean;
}

/** Words that go from the wall to the floor: `dy` mm further down the flat card. `top`: their distance from the fold. */
export interface Moved {
  id: string;
  dy: number;
  x0: number;
  x1: number;
  top: number;
  h: number;
}

/** How the card is looked at: this much wall height is lost per mm of depth (eyes 24 to 40 degrees above the floor). */
const SIGHT = [0.45, 0.85] as const;

/** Does a standing piece hide any of this box on the wall? (A little to the sides too: nobody looks dead straight.) */
export function hidden(box: { x0: number; x1: number; v0: number; v1: number }, l: { a: number; piece: Pick<PieceIn, 'cx' | 'rects'> }): boolean {
  let area = 0;
  const low = SIGHT[0] * l.a, high = SIGHT[1] * l.a, side = 0.2 * l.a;
  for (const r of l.piece.rects) {
    const w = Math.min(box.x1, l.piece.cx + r.x1 + side) - Math.max(box.x0, l.piece.cx + r.x0 - side);
    const h = Math.min(box.v1, r.v1 - low) - Math.max(box.v0, r.v0 - high);
    if (w > 0 && h > 0) area = Math.max(area, w * h);
  }
  return area > 2;
}

/** The words that the standing pieces would hide, set down on the floor in front of them; null: there is no room. */
function moveWords(keep: readonly Keep[], layers: readonly { a: number; piece: PieceIn }[], D: number): Moved[] | null {
  const owners = [...new Set(keep.filter((k) => k.words && layers.some((l) => hidden(k, l))).map((k) => k.owner))];
  const front = Math.max(0, ...layers.map((l) => l.a)) + 4;
  const list = owners
    .map((id) => {
      const own = keep.filter((k) => k.owner === id);
      const top = D - Math.max(...own.map((k) => k.v1));
      return { id, x0: Math.min(...own.map((k) => k.x0)), x1: Math.max(...own.map((k) => k.x1)), row: top, top, h: Math.max(...own.map((k) => k.v1 - k.v0), D - Math.min(...own.map((k) => k.v0)) - top) };
    })
    .sort((a, b) => a.row - b.row);
  const beside = (a: { x0: number; x1: number }, b: { x0: number; x1: number }) => a.x1 <= b.x0 || b.x1 <= a.x0;
  // where they were, or further from the fold; one under another where they would meet
  list.forEach((m, i) => {
    m.top = Math.max(m.row, front);
    for (const o of list.slice(0, i)) if (!beside(o, m)) m.top = Math.max(m.top, o.top + o.h + 3);
  });
  // and all of them on the floor
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    m.top = Math.min(m.top, D - MARGIN - m.h);
    for (const o of list.slice(i + 1)) if (!beside(m, o)) m.top = Math.min(m.top, o.top - 3 - m.h);
    if (m.top < front - 1e-6) return null;
  }
  return list.map(({ row, ...m }) => ({ ...m, dy: m.top - row }));
}

export interface Strut {
  x0: number;
  x1: number;
  /** Height up the piece and up the wall. */
  b: number;
  /** Where it ends: a piece behind (its id, at depth pBack), or the wall page (null, 0). */
  back: string | null;
  pBack: number;
}

export interface Layer {
  piece: PieceIn;
  /** Distance from the fold, along the floor. */
  a: number;
  struts: Strut[];
  /** A card post behind a piece whose own foot is too thin to glue. */
  post: Rect | null;
  /** Spans (x from the piece's middle) folded back and glued to the floor. */
  tabs: [number, number][];
  /** A strip crosses some decoration on the wall: there was no other place for it. */
  covers?: boolean;
}

export type Why = 'you' | 'loose' | 'small' | 'wide' | 'background' | 'sky' | 'tall' | 'room' | 'strut' | 'words' | 'floor' | 'foot' | 'enough';

export const WHY: Record<Why, string> = {
  you: 'You chose to keep it flat.',
  loose: 'It is several loose bits of paper, so it stays on the back wall.',
  small: 'It is too small to stand on a foot of its own.',
  wide: 'It is wider than the card.',
  background: 'It is so big that it makes the background.',
  sky: 'It is high up in the picture, like something in the sky.',
  tall: 'It is too tall: with the card shut it would stick out.',
  room: 'There is no depth left for it between the pieces that stand.',
  strut: 'There is no spot on it for the paper strip that holds it up.',
  words: 'Its paper strip would have to cross words or a face on the back wall.',
  floor: 'It would hide words, and there is no room for them on the floor in front.',
  foot: 'Its bottom is too thin or split to stand on.',
  enough: `${AUTO_MOST} pieces already stand; more would be fiddly to build.`,
};

export interface Solution {
  W: number;
  /** Depth of the floor page (and height of the wall page). */
  D: number;
  /** Back to front. */
  layers: Layer[];
  /** Why each other piece stays flat. */
  flat: { id: string; why: Why }[];
  /** Words set down on the floor because a piece would hide them on the wall. */
  moved: Moved[];
}

/** The runs of paper along one height of the silhouette. */
export function runsAt(rects: readonly Rect[], v: number): [number, number][] {
  const spans = rects.filter((r) => v >= r.v0 && v < r.v1).map((r) => [r.x0, r.x1] as [number, number]);
  spans.sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [a, b] of spans) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 0.01) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** Feet of a piece: tabs under its own wide feet, else a post behind it that reaches up into it. */
function feet(p: PieceIn): { tabs: [number, number][]; post: Rect | null } | null {
  const own = runsAt(p.rects, 0.5).filter(([a, b]) => b - a >= 8);
  if (own.length && own.reduce((n, [a, b]) => n + b - a, 0) >= Math.min(14, 0.3 * p.w)) return { tabs: own, post: null };
  const half = Math.max(4, Math.min(10, 0.11 * p.w));
  const filled = (v: number) => [-half, -half / 2, 0, half / 2, half].every((x) => solidAt(p.rects, x, v));
  // glued on 10 mm of paper, as low as there is such a place
  for (let v = 1; v + 10 <= Math.min(p.h, 0.75 * p.h + 10); v += 1) {
    if (filled(v) && filled(v + 5) && filled(v + 9.5)) return { tabs: [[-half, half]], post: { x0: -half, x1: half, v0: 0, v1: v + 10 } };
  }
  return null;
}

const xOverlap = (a: PieceIn, b: PieceIn) => Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 + 3;

/** The name of a piece's i-th strip, where its colour is looked up. */
export const stripKey = (piece: string, i: number): string => `${piece} ${i}`;

/**
 * How much of the wall a strip hides, seen from in front and above: what its glue area covers, and what lies under it
 * on the way to the piece (about 0.6 mm of wall per mm of depth). 0 nothing, 1 decoration, 2 words or a face.
 */
export function hides(keep: readonly Keep[], t: Strut, a: number): 0 | 1 | 2 {
  const low = t.b - Math.max(0.6 * a, t.back ? 0 : STRUT_TAB) - 1;
  const high = t.b - 0.6 * t.pBack + 1;
  let out: 0 | 1 | 2 = 0;
  for (const k of keep) {
    if (k.x1 <= t.x0 - 1 || k.x0 >= t.x1 + 1 || k.v1 <= low || k.v0 >= high) continue;
    if (k.strong) return 2;
    out = 1;
  }
  return out;
}

/** Seen from someone who looks down on the card a strip rises about this much behind the piece for each mm it is long: does the piece hide all of it? */
const isHidden = (l: Layer, t: Strut): boolean =>
  [t.x0, (t.x0 + t.x1) / 2, t.x1].every((x) => solidAt([...l.piece.rects, ...(l.post ? [l.post] : [])], x - l.piece.cx, t.b + 0.6 * (l.a - t.pBack)));
/** Lower than this share of its height a strip does not hold a piece upright. */
const LOWEST = 0.3;

/** A strip at card x `x` from layer `l`, where the piece hides it if there is such a place, else as high as it can go, without cutting through anything. */
function strutAt(l: Layer, behind: readonly Layer[], x: number, half: number, allowed: (t: Strut) => boolean): Strut | null {
  const p = l.piece;
  const paper = [...p.rects, ...(l.post ? [l.post] : [])];
  const xs = [x - half, x - half / 2, x, x + half / 2, x + half];
  // an end tab hangs STRUT_TAB below the strip's height: all of it needs paper under it
  const held = (rects: readonly Rect[], cx: number, b: number) => xs.every((X) => [0.5, STRUT_TAB / 2, STRUT_TAB - 0.5].every((d) => solidAt(rects, X - cx, b - d)));
  let high: Strut | null = null;
  for (const f of [0.78, 0.73, 0.68, 0.63, 0.58, 0.53, 0.48, 0.43, 0.38, 0.33, 0.28, 0.2, 0.84, 0.9]) {
    const b = Math.max(STRUT_TAB + 2, f * p.h);
    if (b > p.h || !held(paper, p.cx, b)) continue;
    let out: Strut | null = { x0: x - half, x1: x + half, b, back: null, pBack: 0 };
    // nearest layer behind first: it carries the strip, stays clear of it, or forbids this height
    for (let j = behind.length - 1; j >= 0; j--) {
      const q = behind[j];
      const theirs = [...q.piece.rects, ...(q.post ? [q.post] : [])];
      const lo = x - half - q.piece.cx - 1, hi = x + half - q.piece.cx + 1;
      if (!theirs.some((r) => r.x1 > lo && r.x0 < hi && r.v1 > b - 1.5 && r.v0 < b + 1.5)) continue;
      out = held(theirs, q.piece.cx, b) ? { x0: x - half, x1: x + half, b, back: q.piece.id, pBack: q.a } : null;
      break;
    }
    if (!out) continue;
    // nor along another strip at the same height
    const s = out;
    if (behind.some((q) => q.struts.some((t) => t.x1 > s.x0 - 1 && t.x0 < s.x1 + 1 && Math.abs(t.b - s.b) < 2 && q.a > s.pBack + 0.01))) continue;
    if (!allowed(s)) continue;
    high ??= s;
    if (b >= LOWEST * p.h && isHidden(l, s)) return s;
  }
  return high;
}

/** Lays out exactly these pieces, or says which one cannot be placed and why. */
function layOut(pieces: readonly PieceIn[], D: number, keep: readonly Keep[]): { layers: Layer[]; moved: Moved[] } | { fail: Why } {
  // back to front: what lies on top in the picture stands in front; otherwise what is higher in the picture stands behind
  const ids = new Set(pieces.map((p) => p.id));
  const left = [...pieces].sort((a, b) => a.bottom - b.bottom || a.z - b.z);
  const order: PieceIn[] = [];
  const placed = new Set<string>();
  while (left.length) {
    const i = left.findIndex((p) => p.over.every((id) => !ids.has(id) || placed.has(id)));
    const [p] = left.splice(Math.max(0, i), 1);
    order.push(p);
    placed.add(p.id);
  }
  // the deepest each may stand and still leave room for those in front of it
  const most = order.map((p) => D - MARGIN - p.h);
  for (let i = order.length - 1; i >= 0; i--) for (let k = i + 1; k < order.length; k++) if (xOverlap(order[i], order[k])) most[i] = Math.min(most[i], most[k] - GAP);
  const layers: Layer[] = [];
  const least = TAB + 3;
  const depth: number[] = [];
  for (let i = 0; i < order.length; i++) {
    const p = order[i];
    let lo = least;
    for (let j = 0; j < i; j++) if (xOverlap(order[j], p)) lo = Math.max(lo, depth[j] + GAP);
    if (lo > most[i] + 1e-9) return { fail: 'room' };
    // short strips (a real one is hardly seen), and every piece at a depth of its own: 18 mm at the back to 34 mm at the front
    const wish = order.length < 2 ? 26 : 18 + (16 * i) / (order.length - 1);
    depth.push(Math.max(lo, Math.min(most[i], wish)));
  }
  const moved = moveWords(keep.filter((k) => !ids.has(k.owner)), order.map((piece, i) => ({ piece, a: depth[i] })), D);
  if (!moved) return { fail: 'floor' };
  // what is left on the wall for the strips to keep off
  const wall = keep.filter((k) => !ids.has(k.owner) && !moved.some((m) => m.id === k.owner));
  const byDepth = order.map((p, i) => ({ p, a: depth[i] })).sort((x, y) => x.a - y.a);
  for (const { p, a } of byDepth) {
    const f = feet(p);
    if (!f) return { fail: 'foot' };
    const l: Layer = { piece: p, a, struts: [], ...f };
    // (at most about a third of the piece, but never too narrow to glue)
    const half = Math.max(3, Math.min(6, 0.16 * p.w, Math.max(4, 0.07 * p.w)));
    const place = (worst: number): Strut[] => {
      const allowed = (t: Strut) => hides(wall, t, a) <= worst;
      const first = (set: number[]) => {
        let best: Strut | null = null;
        for (const k of set) {
          const s = strutAt(l, layers, p.cx + k * p.w, half, allowed);
          // one that is not seen; of those the one nearer the middle, unless another can be clearly higher
          const better = s && best ? Number(isHidden(l, s)) - Number(isHidden(l, best)) : 1;
          if (s && (better > 0 || (better === 0 && s.b > best!.b + 0.08 * p.h))) best = s;
        }
        return best;
      };
      // a wide piece gets a strip on each side; else one, as near the middle as it can
      const two = p.w >= 70 ? [first([-0.32, -0.4, -0.22]), first([0.32, 0.4, 0.22])] : [];
      if (two.length && two[0] && two[1] && two[1].x0 > two[0].x1 + 2 && Math.min(two[0].b, two[1].b) >= LOWEST * p.h) return [two[0], two[1]];
      const one = first([0, -0.07, 0.07, -0.14, 0.14, -0.2, 0.2, -0.27, 0.27, -0.32, 0.32, -0.36, 0.36, -0.42, 0.42]);
      return one ? [one] : [];
    };
    l.struts = place(0);
    if (!l.struts.length) {
      l.struts = place(1);
      if (l.struts.length) l.covers = true;
      else return { fail: place(2).length ? 'words' : 'strut' };
    }
    layers.push(l);
  }
  return { layers, moved };
}

/** Why a piece can never stand on this card, whatever the others do. */
export function never(p: PieceIn, W: number, D: number): Why | null {
  if (p.loose) return 'loose';
  if (p.w < 10 || p.h < 14) return 'small';
  if (p.w > W - 4) return 'wide';
  if (p.h > D - MARGIN - (TAB + 3)) return 'tall';
  return null;
}

/**
 * Chooses which pieces stand, where and how high. The person's own choices come first, then the largest pieces; one that
 * cannot be fitted with those already chosen stays flat, with the reason.
 */
export function solve(pieces: readonly PieceIn[], W: number, D: number, keep: readonly Keep[] = []): Solution {
  const flat: Solution['flat'] = [];
  const candidates: PieceIn[] = [];
  for (const p of pieces) {
    const no = p.want === false ? 'you' : never(p, W, D) ?? (p.want === undefined && (p.w > 0.8 * W || p.w * p.h > 0.4 * W * D) ? 'background' : p.want === undefined && p.bottom < 0.4 * D ? 'sky' : null);
    if (no) flat.push({ id: p.id, why: no });
    else candidates.push(p);
  }
  // (a middle-sized piece makes a better stage than the very biggest)
  const rank = (p: PieceIn) => (p.want ? 1e9 : 0) + p.w * p.h;
  candidates.sort((a, b) => rank(b) - rank(a) || a.z - b.z);
  let chosen: PieceIn[] = [];
  let layers: Layer[] = [];
  let down: Moved[] = [];
  for (const p of candidates) {
    // inside the card sideways: a piece at the very edge is moved in a little
    const inside = { ...p, cx: Math.max(p.w / 2 + 2, Math.min(W - p.w / 2 - 2, p.cx)) };
    if (p.want === undefined && chosen.length >= AUTO_MOST) {
      flat.push({ id: p.id, why: 'enough' });
      continue;
    }
    const r = layOut([...chosen, inside], D, keep);
    if ('fail' in r) flat.push({ id: p.id, why: r.fail });
    else {
      chosen = [...chosen, inside];
      layers = r.layers;
      down = r.moved;
    }
  }
  return { W, D, layers, flat, moved: down };
}

// ---------------------------------------------------------------------------------------------------- the shapes in space

/** One flat part in the world. `owner`: the piece; parts glued to each other may touch. */
export interface Quad {
  name: string;
  owner: string;
  q: V3[];
}

/** Card opened to `theta` (radians). x to the right, the floor page towards -y, z up, the fold along x. */
export function point(theta: number, x: number, p: number, q: number): V3 {
  return [x, -p - q * Math.cos(theta), q * Math.sin(theta)];
}

export function quads(s: Solution, theta: number): Quad[] {
  const at = (x: number, p: number, q: number) => point(theta, x, p, q);
  const out: Quad[] = [];
  for (const l of s.layers) {
    const { id, cx } = l.piece;
    [...l.piece.rects, ...(l.post ? [l.post] : [])].forEach((r, i) => {
      out.push({ name: `${id} face ${i}`, owner: id, q: [at(cx + r.x0, l.a, r.v0), at(cx + r.x1, l.a, r.v0), at(cx + r.x1, l.a, r.v1), at(cx + r.x0, l.a, r.v1)] });
    });
    l.tabs.forEach(([a, b], i) => out.push({ name: `${id} tab ${i}`, owner: id, q: [at(cx + a, l.a - TAB, 0), at(cx + b, l.a - TAB, 0), at(cx + b, l.a, 0), at(cx + a, l.a, 0)] }));
    l.struts.forEach((t, i) => out.push({ name: `${id} strip ${i}`, owner: id, q: [at(t.x0, t.pBack, t.b), at(t.x1, t.pBack, t.b), at(t.x1, l.a, t.b), at(t.x0, l.a, t.b)] }));
  }
  return out;
}
