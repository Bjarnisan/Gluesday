/**
 * Which cut-out is glued on top of which (docs/AUTO_CARD.md): what stood nearer to the camera comes later. Only pairs that touch
 * matter, so the question is asked pair by pair, along the line where the two meet, and the order is made from the answers.
 *
 * The owner (26 Dec): "make sure that pieces are added in the correct order. Maybe add a small depth estimation model for
 * figuring out the order". With a depth picture (backend/ai/depth.py) the two sides of the shared line are compared in it. Without one (the model is
 * not on this computer), and where it does not say, by what a person goes by as well: what cuts another in two is in front of it, so is what
 * fills a deep notch in it, and of two things on the same ground the one that stands lower in the picture is nearer (alone that
 * is right for 18 of 19 pairs in two photos; a shallow notch is not a sign: an arm held out makes one too). Pure.
 */

/** The parts of a photo from the first glued on to the one on top. */
export function gluedInOrder<P extends { small: Uint8Array }>(found: { small: { width: number; height: number; depth: Uint8Array | null } }, parts: readonly P[]): P[] {
  return backToFront({ ...found.small, masks: parts.map((p) => p.small) }).map((i) => parts[i]);
}

export interface OrderInput {
  width: number;
  height: number;
  /** 0..255 per part, all of one size. */
  masks: readonly Uint8Array[];
  /** 0 = far .. 255 = near, same size; null: not known. */
  depth: Uint8Array | null;
}

/** So far apart (px) two parts still touch. */
const BESIDE = 3;
/** So much of a part inside another: it lies on it (a hat on a head). */
const ON_IT = 0.8;
/** A piece of a part that is at least so much of it counts when the part is in several. */
const HALF = 0.06;
/** A step in the depth picture (of 255) that is a full answer. */
const STEP = 10;

interface Part {
  on: Uint8Array;
  count: number;
  rim: number[];
  bottom: number;
  hull: Uint8Array;
  /** When it is in several pieces: which (1..) every pixel is of; null: in one. */
  pieces: Uint8Array | null;
}

function partOf(mask: Uint8Array, w: number, h: number): Part {
  const on = new Uint8Array(w * h), rim: number[] = [];
  let count = 0;
  for (let i = 0; i < on.length; i++) if (mask[i] > 127) (on[i] = 1), count++;
  const rows = new Uint32Array(h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!on[i]) continue;
      rows[y]++;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !on[i - 1] || !on[i + 1] || !on[i - w] || !on[i + w]) rim.push(i);
    }
  // (where it stands: not its very last pixel, which may be a stray one)
  let bottom = h - 1, below = 0;
  while (bottom > 0 && (below += rows[bottom]) < 0.01 * count) bottom--;
  return { on, count, rim, bottom, hull: hullOf(rim, w, h), pieces: piecesOf(on, count, w, h) };
}

function piecesOf(on: Uint8Array, count: number, w: number, h: number): Uint8Array | null {
  const of = new Uint8Array(w * h), seen = new Uint8Array(w * h);
  let n = 0;
  for (let s = 0; s < on.length; s++) {
    if (!on[s] || seen[s]) continue;
    const list = [s];
    seen[s] = 1;
    for (let k = 0; k < list.length; k++) {
      const i = list[k], x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < on.length && on[j] && !seen[j]) (seen[j] = 1), list.push(j);
    }
    if (list.length < HALF * count || n === 255) continue;
    n++;
    for (const i of list) of[i] = n;
  }
  return n > 1 ? of : null;
}

/** Does `b` lie across `a`: two pieces of a, both up against it? */
function splits(b: Part, a: Part, w: number, h: number): boolean {
  if (!a.pieces) return false;
  const met = new Map<number, number>();
  for (const i of b.rim) {
    const x = i % w, y = Math.floor(i / w), here = new Set<number>();
    for (let v = -BESIDE; v <= BESIDE; v++) for (let u = -BESIDE; u <= BESIDE; u++) if (x + u >= 0 && x + u < w && y + v >= 0 && y + v < h) here.add(a.pieces[(y + v) * w + x + u]);
    for (const p of here) if (p) met.set(p, (met.get(p) ?? 0) + 1);
  }
  return [...met.values()].filter((n) => n >= 4).length > 1;
}

/** The part with a rubber band round it, filled. */
function hullOf(rim: readonly number[], w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  const pts = rim.map((i) => [i % w, Math.floor(i / w)] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return out;
  const half = (list: readonly (readonly [number, number])[]) => {
    const s: (readonly [number, number])[] = [];
    for (const p of list) {
      while (s.length > 1 && (s[s.length - 1][0] - s[s.length - 2][0]) * (p[1] - s[s.length - 2][1]) - (s[s.length - 1][1] - s[s.length - 2][1]) * (p[0] - s[s.length - 2][0]) <= 0) s.pop();
      s.push(p);
    }
    return s.slice(0, -1);
  };
  const ring = [...half(pts), ...half([...pts].reverse())];
  for (let y = 0; y < h; y++) {
    let x0 = Infinity, x1 = -Infinity;
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k], b = ring[(k + 1) % ring.length];
      if (Math.min(a[1], b[1]) > y || Math.max(a[1], b[1]) < y) continue;
      for (const x of a[1] === b[1] ? [a[0], b[0]] : [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])]) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x));
    }
    for (let x = Math.ceil(x0); x <= x1; x++) out[y * w + x] = 1;
  }
  return out;
}

/** > 0: a is in front of b, < 0: behind it, 0: they do not touch, or nothing tells. How far from 0 is how sure. */
function front(a: Part, b: Part, w: number, h: number, depth: Uint8Array | null): number {
  let both = 0;
  for (let i = 0; i < a.on.length; i++) both += a.on[i] & b.on[i];
  if (both > ON_IT * a.count && a.count < b.count) return 2;
  if (both > ON_IT * b.count && b.count < a.count) return -2;
  // along the line where they meet: how near each is, a few pixels to its own side
  let met = 0, da = 0, db = 0, n = 0;
  const R = BESIDE + 3;
  for (const i of a.rim) {
    const x = i % w, y = Math.floor(i / w);
    let beside = false;
    for (let v = -BESIDE; v <= BESIDE && !beside; v++) for (let u = -BESIDE; u <= BESIDE; u++) if (x + u >= 0 && x + u < w && y + v >= 0 && y + v < h && b.on[(y + v) * w + x + u]) beside = true;
    if (!beside) continue;
    met++;
    if (!depth || met % 2) continue;
    let sa = 0, na = 0, sb = 0, nb = 0;
    for (let v = -R; v <= R; v += 2) for (let u = -R; u <= R; u += 2) {
      if (x + u < 0 || x + u >= w || y + v < 0 || y + v >= h) continue;
      const j = (y + v) * w + x + u;
      if (a.on[j] && !b.on[j]) (sa += depth[j]), na++;
      else if (b.on[j] && !a.on[j]) (sb += depth[j]), nb++;
    }
    if (na && nb) (da += sa / na), (db += sb / nb), n++;
  }
  if (met < 3) return 0;
  const step = n ? (da - db) / n / STEP : 0;
  const seen = Math.max(-1, Math.min(1, step));
  // (the depth picture answers alone when it answers clearly)
  if (Math.abs(seen) >= 0.6) return seen;
  let aIn = 0, bIn = 0;
  for (let i = 0; i < a.on.length; i++) (aIn += a.on[i] & b.hull[i]), (bIn += b.on[i] & a.hull[i]);
  const small = Math.min(a.count, b.count), acrossB = splits(a, b, w, h), acrossA = splits(b, a, w, h);
  if (acrossA !== acrossB) return seen + (acrossB ? 0.9 : -0.9);
  const bite = (2.5 * (aIn - bIn)) / small, notch = Math.sign(bite) * Math.max(0, Math.min(1, (Math.abs(bite) - 0.4) / 0.5)), lower = Math.max(-1, Math.min(1, (6 * (a.bottom - b.bottom)) / h));
  return seen + 0.45 * notch + 0.35 * lower;
}

/** The parts from the one glued on first (farthest away) to the one on top. */
export function backToFront({ width: w, height: h, masks, depth }: OrderInput): number[] {
  const parts = masks.map((m) => partOf(m, w, h)), n = parts.length;
  const over = parts.map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const f = front(parts[i], parts[j], w, h, depth);
    if (f > 0) over[i][j] = f;
    else over[j][i] = -f;
  }
  // the next one down is the one with the least still to go under it (a ring of answers is broken at its weakest)
  const left = new Set(parts.keys()), out: number[] = [];
  while (left.size) {
    let best = -1, bestCost = Infinity;
    for (const i of left) {
      let cost = 0;
      for (const j of left) cost += over[i][j];
      if (cost < bestCost - 1e-6 || (cost < bestCost + 1e-6 && parts[i].count > parts[best].count)) (best = i), (bestCost = cost);
    }
    left.delete(best);
    out.push(best);
  }
  return out;
}
