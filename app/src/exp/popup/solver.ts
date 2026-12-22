/**
 * EXPERIMENT (pop-up): the paper engineering. Pure geometry, no three.js, no DOM.
 *
 * PARALLEL FOLDS (box layers, a card with its fold at the back that opens like a theatre): in the cross-section every point
 * is p * u1 + q * u2 from the fold, u1 along the floor page, u2 up the wall page. A standing piece is the line p = a, a strut
 * the line q = b: together with the two pages they make parallelograms, so every length holds at every opening, and the whole
 * construction at any angle is a linear image of the one at 90 degrees: what does not cross there never crosses.
 *
 * V-FOLDS (a card lying open with its fold running towards the viewer): docs/research/PAPER_BENDING.md 3.4. The two halves of
 * a piece are glued on lines at ALPHA to the fold, their centre crease stands at BETA to the glue lines (90 here).
 */
export type V3 = [number, number, number];
/** A piece of silhouette: x from the piece's middle, v up from its bottom (mm). */
export interface Rect { x0: number; x1: number; v0: number; v1: number }

export const MARGIN = 5;
/** Least distance between two layers (tabs need room). */
export const GAP = 10;
export const TAB = 7;

export const solidAt = (rects: readonly Rect[], x: number, v: number): boolean => rects.some((r) => x >= r.x0 && x <= r.x1 && v >= r.v0 && v <= r.v1);

export interface PieceIn {
  id: string;
  /** Middle of the piece, mm from the card's left side. */
  cx: number;
  w: number;
  h: number;
  /** Silhouette. */
  rects: Rect[];
  /** The depth wished for: distance of the layer from the fold, mm. */
  wishA: number;
  /** Two struts at the sides (an arch) instead of one. */
  sides?: boolean;
}

export interface Strut {
  /** Card x of the strip, mm. */
  x0: number;
  x1: number;
  /** Height up the piece where it is glued. */
  b: number;
  /** Where it ends: a piece behind (its id, at pBack), or the wall page (null, 0). */
  back: string | null;
  pBack: number;
}

export interface Layer {
  piece: PieceIn;
  a: number;
  struts: Strut[];
  /** A card post behind a piece whose own foot is too narrow to glue. */
  post: Rect | null;
  /** Spans (x from the piece's middle) glued to the floor page. */
  tabs: [number, number][];
}

export interface Parallel {
  W: number;
  D: number;
  layers: Layer[];
  /** Pieces that do not fit: they stay glued flat. */
  flat: { id: string; why: string }[];
}

/** The runs of paper along one height of the silhouette. */
function runsAt(rects: readonly Rect[], v: number, w: number): [number, number][] {
  const out: [number, number][] = [];
  let from: number | null = null;
  for (let x = -w / 2; x <= w / 2 + 0.5; x += 0.5) {
    const s = x <= w / 2 && solidAt(rects, x, v);
    if (s && from === null) from = x;
    if (!s && from !== null) {
      out.push([from, x - 0.5]);
      from = null;
    }
  }
  return out;
}

/** Feet of a piece: tabs under its own wide feet, else a post behind it that reaches up into it. */
function feet(p: PieceIn): { tabs: [number, number][]; post: Rect | null } {
  const own = runsAt(p.rects, 1, p.w).filter(([a, b]) => b - a >= 8);
  if (own.length && own.reduce((n, [a, b]) => n + b - a, 0) >= Math.min(14, 0.3 * p.w)) return { tabs: own, post: null };
  const half = Math.max(4, Math.min(14, 0.11 * p.w));
  // up to where the post is well hidden in the paper
  let top = 0.3 * p.h;
  for (let v = 2; v < 0.7 * p.h; v += 2) {
    if (solidAt(p.rects, -half * 0.6, v) && solidAt(p.rects, half * 0.6, v)) {
      top = v + 14;
      break;
    }
  }
  return { tabs: [[-half, half]], post: { x0: -half, x1: half, v0: 0, v1: Math.min(top, 0.8 * p.h) } };
}

/** A strut at card x `x` from layer `l`, as high as it can go without cutting through anything. */
function strutAt(l: Layer, behind: readonly Layer[], x: number, half: number): Strut | null {
  const p = l.piece;
  const paper = [...p.rects, ...(l.post ? [l.post] : [])];
  for (const f of [0.72, 0.62, 0.52, 0.42, 0.32, 0.22]) {
    const b = f * p.h;
    const xs = [x - half, x, x + half];
    if (!xs.every((X) => solidAt(paper, X - p.cx, b))) continue;
    let back: Strut | null = { x0: x - half, x1: x + half, b, back: null, pBack: 0 };
    // nearest layer behind first: it either carries the strut, stays clear of it, or forbids this height
    for (let j = behind.length - 1; j >= 0; j--) {
      const q = behind[j];
      const theirs = [...q.piece.rects, ...(q.post ? [q.post] : [])];
      const lo = x - half - q.piece.cx - 1, hi = x + half - q.piece.cx + 1;
      const touches = theirs.some((r) => r.x1 > lo && r.x0 < hi && r.v1 > b - 2 && r.v0 < b + 2);
      if (!touches) continue;
      const carries = xs.every((X) => solidAt(theirs, X - q.piece.cx, b) && solidAt(theirs, X - q.piece.cx, b + 2) && solidAt(theirs, X - q.piece.cx, b - 2));
      if (carries) back = { x0: x - half, x1: x + half, b, back: q.piece.id, pBack: q.a };
      else back = null;
      break;
    }
    if (back) return back;
  }
  return null;
}

/** `pieces` from the back of the stage to the front. */
export function solveParallel(pieces: readonly PieceIn[], W: number, D: number): Parallel {
  const out: Parallel = { W, D, layers: [], flat: [] };
  let last = 0;
  for (const p of pieces) {
    const a = Math.min(p.wishA, D - MARGIN - p.h);
    if (p.cx - p.w / 2 < 1 || p.cx + p.w / 2 > W - 1) {
      out.flat.push({ id: p.id, why: 'wider than the page where it stands' });
      continue;
    }
    if (a < Math.max(TAB + 3, last + GAP)) {
      out.flat.push({ id: p.id, why: 'too tall: it would stick out of the closed card' });
      continue;
    }
    const l: Layer = { piece: p, a, struts: [], ...feet(p) };
    const half = Math.max(3.5, Math.min(5, 0.07 * p.w));
    const tries = p.sides ? [[-0.44], [0.44]] : [[0, -0.14, 0.14, -0.27, 0.27, -0.36, 0.36]];
    for (const set of tries) {
      let best: Strut | null = null;
      for (const f of set) {
        const s = strutAt(l, out.layers, p.cx + f * p.w, half);
        // the middle if it can be high enough, else the highest
        if (s && (!best || s.b > best.b + 0.08 * p.h)) best = s;
      }
      if (best) l.struts.push(best);
    }
    if (l.struts.length < tries.length) {
      out.flat.push({ id: p.id, why: 'nowhere to put its strut' });
      continue;
    }
    out.layers.push(l);
    last = a;
  }
  return out;
}

/** One flat part in the world. `owner`: the piece; parts glued to each other may touch. */
export interface Quad { name: string; owner: string; q: V3[] }

/** Card opened to `theta` (radians), floor page towards -y, fold along x at height z0. */
export function parallelPoint(theta: number, x: number, p: number, q: number, z0 = 0): V3 {
  return [x, -p - q * Math.cos(theta), z0 + q * Math.sin(theta)];
}

export function parallelQuads(s: Parallel, theta: number): Quad[] {
  const at = (x: number, p: number, q: number) => parallelPoint(theta, x, p, q);
  const out: Quad[] = [];
  for (const l of s.layers) {
    const id = l.piece.id;
    const all = [...l.piece.rects, ...(l.post ? [l.post] : [])];
    all.forEach((r, i) => {
      const x0 = l.piece.cx + r.x0, x1 = l.piece.cx + r.x1;
      out.push({ name: `${id} face ${i}`, owner: id, q: [at(x0, l.a, r.v0), at(x1, l.a, r.v0), at(x1, l.a, r.v1), at(x0, l.a, r.v1)] });
    });
    l.tabs.forEach(([a, b], i) => {
      const x0 = l.piece.cx + a, x1 = l.piece.cx + b;
      out.push({ name: `${id} tab ${i}`, owner: id, q: [at(x0, l.a - TAB, 0), at(x1, l.a - TAB, 0), at(x1, l.a, 0), at(x0, l.a, 0)] });
    });
    l.struts.forEach((t, i) => out.push({ name: `${id} strut ${i}`, owner: id, q: [at(t.x0, t.pBack, t.b), at(t.x1, t.pBack, t.b), at(t.x1, l.a, t.b), at(t.x0, l.a, t.b)] }));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------- V-folds

export const ALPHA = (75 * Math.PI) / 180;
export const BETA = Math.PI / 2;

/** Elevation of the centre crease above the fold's own direction, card open to `theta`. */
export function vElevation(theta: number, alpha = ALPHA, beta = BETA): number {
  const k = Math.sin(alpha) * Math.cos(theta / 2);
  const R = Math.hypot(Math.cos(alpha), k);
  return Math.atan2(k, Math.cos(alpha)) + Math.acos(Math.max(-1, Math.min(1, Math.cos(beta) / R)));
}

export interface VPiece {
  id: string;
  /** Apex on the fold, mm from the back edge of the card. */
  y: number;
  /** Half width along the glue line, height along the crease. */
  half: number;
  h: number;
}

/** Does it stay inside the closed card (page W wide, D along the fold)? */
export function vFits(p: VPiece, W: number, D: number): boolean {
  const gam = vElevation(0);
  for (const s of [0, p.half]) for (const v of [0, p.h]) {
    const along = p.y + s * Math.cos(ALPHA) + v * Math.cos(gam);
    const across = s * Math.sin(ALPHA) + v * Math.sin(gam);
    if (along < MARGIN || along > D - MARGIN || across > W - MARGIN) return false;
  }
  return true;
}

/**
 * The frame of one half (side -1 = left page, lying still; +1 = the page that swings). Fold along x = W, running to -y (the
 * viewer). `o` apex, `g` out along the glue line, `c` up the crease, `n` the face turned to the viewer.
 */
export function vFrame(theta: number, W: number, y: number, side: -1 | 1, z0 = 0): { o: V3; g: V3; c: V3; n: V3 } {
  const u: V3 = side < 0 ? [-1, 0, 0] : [-Math.cos(theta), 0, Math.sin(theta)];
  const m: V3 = [-Math.cos(theta / 2), 0, Math.sin(theta / 2)];
  const gam = vElevation(theta);
  const g: V3 = [Math.sin(ALPHA) * u[0], -Math.cos(ALPHA), Math.sin(ALPHA) * u[2]];
  const c: V3 = [Math.sin(gam) * m[0], -Math.cos(gam), Math.sin(gam) * m[2]];
  // (x runs out to the left on the left half, so there the face is c x g, not g x c)
  const [a, b] = side < 0 ? [c, g] : [g, c];
  const n: V3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return { o: [W, -y, z0], g, c, n };
}

export function vPoint(theta: number, W: number, y: number, s: number, v: number, z0 = 0): V3 {
  const f = vFrame(theta, W, y, s < 0 ? -1 : 1, z0);
  const d = Math.abs(s);
  return [f.o[0] + d * f.g[0] + v * f.c[0], f.o[1] + d * f.g[1] + v * f.c[1], f.o[2] + d * f.g[2] + v * f.c[2]];
}

export function vQuads(pieces: readonly VPiece[], W: number, theta: number): Quad[] {
  return pieces.flatMap((p) => ([-1, 1] as const).map((side) => ({
    name: `${p.id} half ${side}`,
    owner: p.id,
    q: [vPoint(theta, W, p.y, side * 1e-4, 0), vPoint(theta, W, p.y, side * p.half, 0), vPoint(theta, W, p.y, side * p.half, p.h), vPoint(theta, W, p.y, side * 1e-4, p.h)],
  })));
}

// ---------------------------------------------------------------------------------------------------- the check

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Does the segment pass through the inside of the triangle (ends and rims not counted)? */
function pierces(a: V3, b: V3, t: V3[]): boolean {
  const d = sub(b, a), e1 = sub(t[1], t[0]), e2 = sub(t[2], t[0]);
  const h = cross(d, e2), det = dot(e1, h);
  if (Math.abs(det) < 1e-7) return false;
  const s = sub(a, t[0]), u = dot(s, h) / det, q = cross(s, e1), v = dot(d, q) / det, k = dot(e2, q) / det;
  const eps = 1e-3;
  return u > eps && v > eps && u + v < 1 - eps && k > eps && k < 1 - eps;
}

/** Shrunk a little towards its middle: paper that is glued edge to face is not paper cutting through paper. */
function shrink(q: V3[], mm: number): V3[] {
  const c = q.reduce((s, p) => [s[0] + p[0] / q.length, s[1] + p[1] / q.length, s[2] + p[2] / q.length] as V3, [0, 0, 0] as V3);
  return q.map((p) => {
    const d = sub(p, c), len = Math.hypot(...d) || 1, k = Math.max(0, 1 - mm / len);
    return [c[0] + d[0] * k, c[1] + d[1] * k, c[2] + d[2] * k];
  });
}

/** Pairs of parts of different pieces that cut through each other. */
export function crossings(quads: readonly Quad[]): string[] {
  const out: string[] = [];
  const small = quads.map((x) => shrink(x.q, 0.3));
  for (let i = 0; i < quads.length; i++)
    for (let j = 0; j < quads.length; j++) {
      if (quads[i].owner === quads[j].owner) continue;
      const a = small[i], b = small[j];
      if (a.some((p, k) => pierces(p, a[(k + 1) % 4], [b[0], b[1], b[2]]) || pierces(p, a[(k + 1) % 4], [b[0], b[2], b[3]]))) out.push(`${quads[i].name} x ${quads[j].name}`);
    }
  return out;
}
