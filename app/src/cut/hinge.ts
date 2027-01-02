/**
 * A card with a shape that opens. Two hearts joined at one point would fall apart: a folded card needs a straight stretch at its fold.
 * So the shape is pushed a little over the fold until the fold runs through enough paper, then made larger again as far as the page
 * allows, and what lies beyond the fold is left away (the other panel begins there). Pure: no DOM.
 *
 * Coordinates: card px as one looks at the FRONT, y down. A card that opens at the side has its fold at x = 0, one that opens upwards
 * at y = 0. The other pages are the same paper seen from its other side (cut/cardOutline.ts turns them).
 */
import { bounds, pointInRing, signedArea, type Ring } from '../geometry/polygon';
import { foldSide, FOOTED, shapeBox, type CardShape, type DrawnShape, type Leaf } from '../model/cardShapes';

export type Fold = 'side' | 'top';

/** The fold wants this share of the page's length; the further the shape has to go over it for that, the less will do. */
const WANTED = 0.28, ENOUGH = 0.15, FAR = 0.2;
/**
 * A side of the shape that lies on the fold (within so many mm) is cut well beyond it, further than any hand strays (mm): so it stays straight.
 * A shape that goes over the fold is followed so far first (mm), or it would get a shoulder where the line turns off.
 */
const NEAR = 0.3, BEYOND = 12, FOLLOWED = 5;
/** So far (mm) the bottom of a notch (between the halves of a heart) goes over the fold, or a hand that strays would leave a gap there. */
const CLEAR = 3;
/** Never more than this share of the shape goes over the fold. */
const MOST = 0.45;
/** Shapes that may be stretched one way (the others keep their proportions). */
const STRETCHES: readonly CardShape['kind'][] = ['rounded', 'oval', 'stamp'];

const swap = (r: Ring): Ring => r.map(([x, y]) => [y, x]);

/** How long the flat foot is, as a share of the page's width of paper: about a finger's width on a card in the hand. */
export const FOOT = 0.22;

/** The bottom of the outline cut off straight, where it has become FOOT wide: what a maker does with a heart that is to stand. */
function flatFoot(r: Ring, fold: Fold, pxPerMm: number): Ring {
  const b = bounds([r]), want = FOOT * (b.maxX - (fold === 'side' ? Math.max(0, b.minX) : b.minX)), across = swap(r);
  let at = b.maxY;
  while (at > (b.minY + b.maxY) / 2 && chordAt([across], at) < want) at -= 0.1 * pxPerMm;
  return r.flatMap((p, i): Ring => {
    const q = r[(i + 1) % r.length], me: Ring = p[1] <= at ? [[p[0], p[1]]] : [];
    return p[1] <= at === q[1] <= at ? me : [...me, [p[0] + ((q[0] - p[0]) * (at - p[1])) / (q[1] - p[1]), at]];
  });
}

/** The longest piece of the line x = `at` that lies on the paper (`all`: all of them together). */
export function chordAt(rings: readonly Ring[], at: number, all = false): number {
  const ys: number[] = [];
  for (const r of rings) for (let i = 0, n = r.length; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n];
    if ((a[0] > at) !== (b[0] > at)) ys.push(a[1] + ((b[1] - a[1]) * (at - a[0])) / (b[0] - a[0]));
  }
  ys.sort((a, b) => a - b);
  let most = 0;
  for (let i = 0; i + 1 < ys.length; i += 2) most = all ? most + ys[i + 1] - ys[i] : Math.max(most, ys[i + 1] - ys[i]);
  return most;
}

/** The drawn line of a shape, laid over the fold of a card of W x H px. It reaches past the fold: clipped only after it is cut (atHinge). */
export function overHinge(s: CardShape, drawn: DrawnShape, fold: Fold, W: number, H: number, pxPerMm: number): DrawnShape {
  if (s.kind === 'stamp') return drawn;
  const top = fold === 'top', rings = top ? drawn.rings.map(swap) : drawn.rings, across = top ? H : W, along = top ? W : H;
  const b = bounds(rings), w = b.maxX - b.minX, h = b.maxY - b.minY, step = Math.max(0.2 * pxPerMm, w / 800);
  let over = 0, best = -1;
  for (let d = Math.min(0.02 * pxPerMm, step / 2); d < MOST * w; d += step) {
    const c = chordAt(rings, b.minX + d), need = h * (WANTED + (ENOUGH - WANTED) * Math.min(1, d / (FAR * w)));
    if (c > best) { best = c; over = d; }
    if (c >= need) { over = d; break; }
  }
  // (as large as the page allows; a line drawn by hand gets back only what it lost)
  const room = (s.kind === 'own' && s.box ? w : across) / (w - over), stretch = STRETCHES.includes(s.kind);
  const kx = stretch ? room : Math.max(1, Math.min(room, along / h, 1.35)), ky = stretch ? 1 : kx;
  const box = shapeBox(s, W, H), mid = top ? box[0] + box[2] / 2 : box[1] + box[3] / 2;
  const cy = Math.min(along - (h * ky) / 2, Math.max((h * ky) / 2, mid)), my = (b.minY + b.maxY) / 2;
  const place = ([x, y]: readonly [number, number]): [number, number] => [(x - b.minX - over) * kx, cy + (y - my) * ky];
  // (the wall of a house whose roof goes over the fold: the paper is suddenly long there)
  const before = b.minX + over - 1.5 * step, at = b.minX + over, side = chordAt(rings, before, true) < 0.7 * chordAt(rings, at, true);
  if (!side && chordAt(rings, before) < 0.7 * chordAt(rings, at)) over += CLEAR * pxPerMm;
  const lost = over * kx, near = lost > pxPerMm && !side ? -Math.min(0.9 * lost, FOLLOWED * pxPerMm) : NEAR * pxPerMm, back = (r: Ring): Ring => (top ? swap(r) : r);
  const past = (r: Ring): Ring => r.flatMap((p, i): Ring => {
    const q = r[(i + 1) % r.length], me: [number, number] = p[0] <= near ? [p[0] - BEYOND * pxPerMm, p[1]] : [p[0], p[1]];
    return p[0] <= near === q[0] <= near ? [me] : [me, [near + 1e-3, p[1] + ((q[1] - p[1]) * (near - p[0])) / (q[0] - p[0])]];
  });
  const laid = rings.map((r) => back(past(r.map(place))));
  if (s.foot && FOOTED.includes(s.kind)) laid[0] = flatFoot(laid[0], fold, pxPerMm);
  return {
    rings: laid,
    punched: drawn.punched.flatMap(({ x, y, r }) => {
      const [px, py] = place(top ? [y, x] : [x, y]), q = r * Math.min(kx, ky);
      // (a hole in the fold would be half a hole in each panel, and the string would tear it)
      return px - q < 1.5 * pxPerMm ? [] : [top ? { x: py, y: px, r: q } : { x: px, y: py, r: q }];
    }),
  };
}

/**
 * The card unfolded: the front's outline and, over the fold, its mirror image (at x < 0, or y < 0), as one. `rings`: atHinge's, in any
 * unit. Nothing of it runs along the fold: that is not cut. Where the fold runs through the paper in several places, the gaps are holes.
 */
export function unfolded(rings: readonly Ring[], fold: Fold): Ring[] {
  const k = fold === 'side' ? 0 : 1, on = (p: readonly [number, number]) => Math.abs(p[k]) < 1e-6, key = (p: readonly [number, number]) => `${Math.round(p[0] * 1e4)}|${Math.round(p[1] * 1e4)}`;
  const over = (p: readonly [number, number]): [number, number] => (on(p) ? [p[0], p[1]] : k ? [p[0], -p[1]] : [-p[0], p[1]]);
  const out: Ring[] = [];
  for (const r of rings) {
    const n = r.length, first = r.findIndex((p, i) => on(p) && !on(r[(i + 1) % n]));
    if (first < 0) { out.push(r.map(([x, y]) => [x, y]), r.map(over).reverse()); continue; }
    // the stretches of the outline from the fold to the fold, each with its mirror image backwards
    const runs = new Map<string, Ring>();
    let run: Ring | null = null;
    for (let i = 0; i < n; i++) {
      const a = r[(first + i) % n], b = r[(first + i + 1) % n];
      if (on(a) && on(b)) continue;
      if (!run) run = [[a[0], a[1]]];
      run.push([b[0], b[1]]);
      if (!on(b)) continue;
      const back = run.map(over).reverse();
      runs.set(`f${key(run[0])}`, run);
      runs.set(`m${key(back[0])}`, back);
      run = null;
    }
    // (from the front one goes on over the fold into its mirror image, and from there back)
    while (runs.size) {
      const loop: Ring = [];
      for (let at = runs.keys().next().value as string; runs.has(at);) {
        const part = runs.get(at)!;
        runs.delete(at);
        loop.push(...part.slice(0, -1));
        at = `${at[0] === 'f' ? 'm' : 'f'}${key(part[part.length - 1])}`;
      }
      if (loop.length >= 3) out.push(loop);
    }
  }
  return out;
}

/**
 * The outlines of both leaves as one, seen from the page whose outlines these are (W x H, y down, in any unit), and in its own place: what lies over the fold ends there, and at the
 * fold there is no edge. Both leaves are one shape, for they were cut while the card was shut.
 */
export function bothLeaves(rings: readonly Ring[], leaf: Leaf, W: number, H: number): Ring[] {
  // (from the fold on, and back: its own inverse)
  const side = foldSide(leaf), turn = (r: Ring): Ring => r.map(([x, y]) => [side === 2 ? W - x : x, side === 3 ? H - y : y]);
  return unfolded(rings.map(turn), leaf.fold).map(turn);
}

/** A line that turns back by no more than this (mm) on its way along the fold is only cut by hand. */
const WOBBLE_MM = 1.5;
/**
 * The outlines of a page (as bothLeaves takes them) with the gap filled in that is between it and the other leaf: on both sides of where they hang together the line goes away from the fold,
 * and as long as it runs on along the fold there is the other leaf across from it. What spans from leaf to leaf is whole there.
 */
export function spanned(rings: readonly Ring[], leaf: Leaf, W: number, H: number, perMm: number): Ring[] {
  const side = foldSide(leaf), k = side % 2 ? 0 : 1, far = (p: readonly [number, number]): number => (side === 0 ? p[0] : side === 1 ? p[1] : side === 2 ? W - p[0] : H - p[1]);
  return rings.map((r, n): Ring => {
    const on = r.flatMap((p, i) => (far(p) < 1e-6 ? [i] : []));
    if (n || on.length < 2) return r.map(([x, y]) => [x, y]);
    // from the last point on the fold on either side: on along the ring, until the line comes back
    const ends = ([-1, 1] as const).map((sign) => {
      const from = on.reduce((a, b) => (sign * r[b][k] > sign * r[a][k] ? b : a)), next = far(r[(from + 1) % r.length]) > 1e-6 ? 1 : -1;
      let best = from;
      for (let i = 1, at = from; i < r.length; i++) {
        at = (at + next + r.length) % r.length;
        if (far(r[at]) < 1e-6) break;
        if (sign * r[at][k] > sign * r[best][k]) best = at;
        else if (sign * (r[best][k] - r[at][k]) > WOBBLE_MM * perMm) break;
      }
      return { best, next };
    });
    const [a, b] = ends, foot = (i: number): [number, number] => (side === 0 ? [0, r[i][1]] : side === 1 ? [r[i][0], 0] : side === 2 ? [W, r[i][1]] : [r[i][0], H]);
    if (a.next === b.next) return r.map(([x, y]) => [x, y]);
    // (away from the fold, from one peak to the other, and back along the fold)
    const out: Ring = [];
    for (let i = a.best; ; i = (i + a.next + r.length) % r.length) { out.push([r[i][0], r[i][1]]); if (i === b.best || out.length > r.length) break; }
    out.push(foot(b.best), foot(a.best));
    return a.next > 0 ? out : out.reverse();
  });
}

/** What of a ring lies at x >= 0: the largest piece, closed along the line. Null = nothing. */
function clipped(r: Ring): Ring | null {
  const n = r.length, first = r.findIndex((p, i) => p[0] < 0 && r[(i + 1) % n][0] >= 0);
  if (first < 0) return r.every((p) => p[0] >= 0) ? r : null;
  // runs of points on the page, each with the place where it comes in and where it goes out
  const runs: { pts: Ring; from: number; to: number }[] = [];
  const cross = (a: readonly [number, number], b: readonly [number, number]) => a[1] + ((b[1] - a[1]) * -a[0]) / (b[0] - a[0]);
  let run: { pts: Ring; from: number; to: number } | null = null;
  for (let k = 0; k < n; k++) {
    const a = r[(first + k) % n], b = r[(first + k + 1) % n];
    if (a[0] < 0 && b[0] >= 0) run = { pts: [[b[0], b[1]]], from: cross(a, b), to: 0 };
    else if (run && b[0] >= 0) run.pts.push([b[0], b[1]]);
    else if (run && a[0] >= 0) { run.to = cross(a, b); runs.push(run); run = null; }
  }
  const ends = runs.flatMap((q, i) => [{ y: q.from, i, in: true }, { y: q.to, i, in: false }]).sort((a, b) => a.y - b.y);
  const done = new Set<number>();
  let best: Ring | null = null, area = 0;
  for (let i = 0; i < runs.length; i++) {
    if (done.has(i)) continue;
    const loop: Ring = [];
    for (let at = i; !done.has(at);) {
      done.add(at);
      loop.push([0, runs[at].from], ...runs[at].pts, [0, runs[at].to]);
      const out = ends.findIndex((e) => e.i === at && !e.in), next = ends[out ^ 1];
      if (!next?.in) break;
      at = next.i;
    }
    const a = Math.abs(signedArea(loop));
    if (a > area) { area = a; best = loop; }
  }
  return best && best.filter((p, i, all) => { const q = all[(i + 1) % all.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; });
}

/** Cut off at the fold. The first ring is the card, the others are holes in it; `front`, when there, goes ring by ring with them. */
export function atHinge(cut: { rings: Ring[]; front: Ring[]; thin: number[] }, fold: Fold): { rings: Ring[]; front: Ring[]; thin: number[] } {
  const top = fold === 'top', turn = (r: Ring): Ring => (top ? swap(r) : r), rings: Ring[] = [], front: Ring[] = [];
  const paper = cut.rings.length ? clipped(turn(cut.rings[0])) : null;
  if (!paper) return cut;
  cut.rings.forEach((r, i) => {
    const t = turn(r), f = cut.front[i] && turn(cut.front[i]);
    // (a hole that the fold runs through stays paper)
    if (i && !(t.every((p) => p[0] > 0) && pointInRing(t[0][0], t[0][1], paper))) return;
    rings.push(turn(i ? t : paper));
    if (f) front.push(turn(i ? f : clipped(f) ?? paper));
  });
  const thin: number[] = [];
  for (let i = 0; i + 2 < cut.thin.length; i += 3) if (cut.thin[i + (top ? 1 : 0)] > 0) thin.push(cut.thin[i], cut.thin[i + 1], cut.thin[i + 2]);
  return { rings, front, thin };
}
