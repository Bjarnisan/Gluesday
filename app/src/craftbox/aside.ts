/**
 * Where a strip of tinsel comes to be that runs into something hard beside its stem (CraftLayer.stemV 2), a googly eye or a button. It used to be lifted straight up until it was
 * free, and so lay on top of the thing. Film gives way sideways: it runs on along the wall it met, and a little of it up that wall. Over what is low, a sheet or the card, it is
 * lifted as before. mm, z up.
 */
type V3 = [number, number, number];

/** Ground that rises this much over a strip within BACK steps is a wall to it. */
const WALL_MM = 0.5, BACK = 3;
/** So far it is looked along at once; of what is left of a strip at the wall it goes on so much along it, and so much up. */
const LOOK_MM = 0.15, ALONG = 0.75, UP = 0.3;
/** It stays so far from the wall. */
const OFF_MM = 0.12;

/** The point `p` of a strip that grows at `from`, lifted out of the ground by `least`, or beside the wall it ran into. `p` is changed. `k`: any number of the strip's own. */
export function aside(p: V3, from: V3, k: number, ground: (x: number, y: number) => number, least: number): V3 {
  const dx = p[0] - from[0], dy = p[1] - from[1], long = Math.hypot(dx, dy);
  const lifted = (q: V3): V3 => { q[2] = Math.max(q[2], ground(q[0], q[1]) + least); return q; };
  if (long < LOOK_MM) return lifted(p);
  const n = Math.ceil(long / LOOK_MM), high = (k: number): number => ground(from[0] + (dx * k) / n, from[1] + (dy * k) / n);
  // (how high the ground is so far, from a little way back on: a strip that points down lies on it)
  const was: number[] = [high(0)];
  let i = 1;
  for (; i <= n; i++) {
    const g = high(i), lies = Math.max(from[2] + ((p[2] - from[2]) * i) / n, was[Math.max(0, i - BACK)]);
    if (g - lies > WALL_MM) break;
    was.push(g);
  }
  // (a stem that lies on something has it under its very wire)
  if (i > n || was[0] > from[2]) return lifted(p);
  const at = Math.max(0, i - BACK) / n, left = long * (1 - at), x = from[0] + dx * at, y = from[1] + dy * at, h = 2 * LOOK_MM;
  // which way the wall faces: away from where it is high
  let nx = ground(x - h, y) - ground(x + h, y), ny = ground(x, y - h) - ground(x, y + h);
  const steep = Math.hypot(nx, ny);
  if (steep < 1e-6) { nx = -dx / long; ny = -dy / long; } else { nx /= steep; ny /= steep; }
  // along it, the way the strip went; one that met it head on goes to either side
  const way = (-ny * dx + nx * dy) / long, side = Math.abs(way) > 0.15 ? Math.sign(way) : Math.sin(37.7 * k) < 0 ? -1 : 1;
  p[0] = x + nx * OFF_MM - ny * side * left * ALONG;
  p[1] = y + ny * OFF_MM + nx * side * left * ALONG;
  p[2] = Math.max(from[2] + (p[2] - from[2]) * at, was[Math.max(0, i - BACK)]) + left * UP;
  return lifted(p);
}
