/**
 * Keeps walking pieces from going through each other: each piece is a few circles along its long side, and every frame the
 * ones that would overlap are pushed apart, the little ones giving way. The push is carried from frame to frame and eases
 * off, so a piece walks round an obstacle instead of jumping. Pieces that lie over one another on the card (lettering on a
 * panel, a hat on a head) are left alone until they have parted once. Pure.
 */
export interface Disc {
  x: number;
  y: number;
  /** Heading, and the piece's size (mm). */
  rot: number;
  w: number;
  h: number;
  /** How readily it gives way: 0 = stuck fast. */
  give: number;
}

export function circles(b: Disc): [number, number, number][] {
  const long = Math.max(b.w, b.h), short = Math.max(1, Math.min(b.w, b.h));
  const n = Math.min(4, Math.max(1, Math.round(long / short)));
  const r = (short / 2) * 0.92;
  const a = b.rot + (b.h > b.w ? Math.PI / 2 : 0);
  return Array.from({ length: n }, (_, i): [number, number, number] => {
    const d = n === 1 ? 0 : (i / (n - 1) - 0.5) * (long - short);
    return [b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, r];
  });
}

/** How far b has to go to be clear of a (mm), or null when they are apart. */
export function overlap(a: Disc, b: Disc): [number, number] | null {
  let best = 0, px = 0, py = 0;
  for (const [ax, ay, ar] of circles(a))
    for (const [bx, by, br] of circles(b)) {
      const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy);
      const depth = ar + br - d;
      if (depth <= best) continue;
      best = depth;
      px = d > 0.01 ? (dx / d) * depth : depth;
      py = d > 0.01 ? (dy / d) * depth : 0;
    }
  return best > 0 ? [px, py] : null;
}

/**
 * frames[f][i] = piece i at frame f, unhindered. Returns, per frame, what to add to each piece's place.
 * A pair with one piece over three times the area of the other is no obstacle: the small one walks over the big one.
 */
export function separate(frames: readonly (readonly Disc[])[]): [number, number][][] {
  const n = frames[0]?.length ?? 0;
  const off: [number, number][] = Array.from({ length: n }, () => [0, 0]);
  const parted = new Set<number>();
  return frames.map((pieces) => {
    for (const o of off) (o[0] *= 0.9), (o[1] *= 0.9);
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
          const a = pieces[i], b = pieces[j];
          const big = a.w * a.h, small = b.w * b.h;
          if (Math.max(big, small) > 3 * Math.min(big, small) || a.give + b.give <= 0) continue;
          const push = overlap({ ...a, x: a.x + off[i][0], y: a.y + off[i][1] }, { ...b, x: b.x + off[j][0], y: b.y + off[j][1] });
          const key = i * n + j;
          if (!push) {
            if (pass === 0) parted.add(key);
            continue;
          }
          if (!parted.has(key)) continue;
          const ka = a.give / (a.give + b.give);
          off[i][0] -= push[0] * ka;
          off[i][1] -= push[1] * ka;
          off[j][0] += push[0] * (1 - ka);
          off[j][1] += push[1] * (1 - ka);
        }
    }
    return off.map((o): [number, number] => [o[0], o[1]]);
  });
}
