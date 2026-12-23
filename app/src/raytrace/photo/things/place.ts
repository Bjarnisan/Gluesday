/**
 * Where the things lie. Never on the card, never where their shadow reaches it, partly out of the picture as in a real photo, and
 * wholly on the mat or wholly off it. All of it follows from the card's own seed. Canvas mm, y down. Pure.
 */

export interface Footprint {
  /** Circles that cover the thing: x, y, radius, in its own frame. */
  cover: [number, number, number][];
  high: number;
  /** How much of it the picture should show: least, wished, most (0..1). */
  show: [number, number, number];
  /** It lies about like this (radians), give or take. */
  turn: number;
  give: number;
  /** Close to this point rather than anywhere (the curls go beside the pencil's point). */
  by?: [number, number];
  /** How far round that point, mm (44). */
  spread?: number;
  /** Left out rather than put where the things do not gather. */
  only?: boolean;
  /** A tool: a picture shows a good part of it or does not have it at all (a cap alone is an unknown tube). */
  tool?: boolean;
  /** A point of it, in its own frame, that the picture must show: the point of a pencil. */
  face?: [number, number];
  /** Between the card and the camera it would pull the eye from the card: not there at all, or only lying along the card's edge. */
  front?: 'never' | 'along';
}

export interface Ground {
  /** The card takes 0..w by 0..h. */
  w: number;
  h: number;
  /** How far a point is from the card and from what it hides; none = from its box, a sheet that lies there. */
  from?: (x: number, y: number) => number;
  /** How far a shadow goes over the table for every mm of height. */
  shadow: [number, number];
  /** Where a point of the table shows in the picture, -1..1 both ways inside it. */
  seen: (x: number, y: number, up: number) => [number, number];
  /** Which of the two is under a circle: 1 = the mat, -1 = the wood, 0 = over the mat's edge. */
  under: (x: number, y: number, r: number) => number;
  /** The things gather where this is true: one or two sides of the card. */
  favour?: (x: number, y: number) => boolean;
  /** Between the card and the camera, and which way the card's edge runs there (radians). */
  front?: { is: (x: number, y: number) => boolean; along: number };
}

export interface Pose {
  x: number;
  y: number;
  turn: number;
  /** The circles as they lie on the table. */
  cover: [number, number, number][];
  mat: boolean;
  /** From its footprint. */
  high: number;
  tool?: boolean;
}

/** Table left free between the card and anything. */
const GAP = 7;
const TRIES = 900;

export const fromCard = (x: number, y: number, w: number, h: number): number => Math.hypot(Math.max(0, -x, x - w), Math.max(0, -y, y - h));

/** Shows some of itself or of its shadow in this view, but less than a good third of itself. `high`: how high it stands; `shadow`: how
 *  far that goes over the table for every mm of height. */
export function sliver(cover: readonly [number, number, number][], high: number, seen: (x: number, y: number, up: number) => [number, number], shadow: readonly [number, number] = [0, 0]): boolean {
  const within = (x: number, y: number, up: number, edge: number): boolean => seen(x, y, up).every((v) => Math.abs(v) < edge);
  let inside = 0, any = false;
  for (const [x, y, r] of cover) {
    if (within(x, y, high / 2, 0.97)) inside++;
    // (the edge of a wide or tall thing may show while the line through its middle does not)
    for (let k = 0; k <= 64; k++) {
      // (its middle, and points close round it: a corner of the picture can cut a small bit off a wide circle)
      const a = k < 64 ? r * Math.cos((k * Math.PI) / 32) : 0, b = k < 64 ? r * Math.sin((k * Math.PI) / 32) : 0;
      any ||= within(x + a, y + b, 0, 1.02) || within(x + a, y + b, high, 1.02);
      // (a shadow with nothing to throw it is a smudge)
      any ||= within(x + a + shadow[0] * high * 0.5, y + b + shadow[1] * high * 0.5, 0, 1.02) || within(x + a + shadow[0] * high, y + b + shadow[1] * high, 0, 1.02);
    }
  }
  return any && inside < 0.34 * cover.length;
}

/** The outline round points of the table (corners in turn). */
export function outline(points: readonly (readonly [number, number])[]): [number, number][] {
  const p = points.map(([x, y]): [number, number] => [x, y]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (from: [number, number][]): [number, number][] => {
    const out: [number, number][] = [];
    for (const q of from) {
      while (out.length > 1 && (out[out.length - 1][0] - out[out.length - 2][0]) * (q[1] - out[out.length - 2][1]) - (out[out.length - 1][1] - out[out.length - 2][1]) * (q[0] - out[out.length - 2][0]) <= 0) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return [...half(p), ...half([...p].reverse())];
}

/** How far a point is from such an outline; 0 = inside. */
export function fromOutline(o: readonly [number, number][], x: number, y: number): number {
  let inside = true, best = Infinity;
  for (let i = 0; i < o.length; i++) {
    const [ax, ay] = o[i], [bx, by] = o[(i + 1) % o.length], ex = bx - ax, ey = by - ay;
    if (ex * (y - ay) - ey * (x - ax) < 0) inside = false;
    const t = Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * ex, y - ay - t * ey));
  }
  return inside ? 0 : best;
}

/** A place for each, in this order; null = there is none. */
export function place(rnd: () => number, things: readonly Footprint[], g: Ground): (Pose | null)[] {
  const taken: [number, number, number][] = [], from = g.from ?? ((x: number, y: number) => fromCard(x, y, g.w, g.h));
  return things.map((t) => {
    let best: Pose | null = null, top = -Infinity;
    for (let i = 0; i < TRIES; i++) {
      // (both ends of a thing and its own turn are drawn every time, so that one card's draws do not depend on the ground)
      const u = rnd(), v = rnd(), k = rnd(), taste = rnd();
      const turn = t.turn + (2 * k - 1) * t.give;
      const spread = t.spread ?? 44;
      const x = t.by ? t.by[0] + (u - 0.5) * spread : -110 + u * (g.w + 220), y = t.by ? t.by[1] + (v - 0.5) * spread : -110 + v * (g.h + 220);
      const c = Math.cos(turn), s = Math.sin(turn);
      const cover = t.cover.map(([a, b, r]): [number, number, number] => [x + c * a - s * b, y + s * a + c * b, r]);
      const gap = Math.max(GAP, 0.6 * t.high);
      let ok = true, shown = 0, near = 0, side = 0;
      for (const [px, py, r] of cover) {
        const d = from(px, py);
        const under = g.under(px, py, r);
        if (d < r + gap || [0.5, 1].some((k) => from(px + g.shadow[0] * t.high * k, py + g.shadow[1] * t.high * k) < r + 3) || !under || (side && under !== side)
          || taken.some((q) => Math.hypot(q[0] - px, q[1] - py) < q[2] + r + 1)) {
          ok = false;
          break;
        }
        side = under;
        near += d / cover.length;
        // (what stands high shows higher up in the picture)
        const [a, b] = g.seen(px, py, t.high / 2);
        if (Math.abs(a) < 0.97 && Math.abs(b) < 0.97) shown += 1 / cover.length;
      }
      if (t.only && g.favour && !g.favour(x, y)) continue;
      // (by its middle)
      if (t.front && g.front?.is(cover.reduce((a, q) => a + q[0], 0) / cover.length, cover.reduce((a, q) => a + q[1], 0) / cover.length) && (t.front === 'never' || Math.abs(Math.sin(turn - g.front.along)) > 0.3)) continue;
      if (t.face && g.seen(x + c * t.face[0] - s * t.face[1], y + s * t.face[0] + c * t.face[1], t.high / 2).some((a) => Math.abs(a) > 0.93)) continue;
      if (!ok || shown < t.show[0] - 1e-6 || shown > t.show[2] + 1e-6) continue;
      const score = -Math.abs(shown - t.show[1]) - 0.004 * near + 0.25 * taste - (g.favour && !g.favour(x, y) ? 3 : 0);
      if (score > top) {
        top = score;
        best = { x, y, turn, cover, mat: side > 0, high: t.high, tool: t.tool };
      }
    }
    if (best) taken.push(...best.cover);
    return best;
  });
}
