/**
 * EXPERIMENT (the card comes alive): how a paper piece can move and nothing else. Curl (paper wrapping a cylinder), a cup,
 * a crease (the photo's head), rocking on a corner, standing on its bottom edge, turning over, turning round, going somewhere.
 * No stretching: every step is a rotation or an isometric bend (the cup is kept shallow).
 */

export type V3 = [number, number, number];

export interface Curl {
  /** Direction in the piece (unit) towards the end that lifts. */
  nx: number;
  ny: number;
  /** Where along that direction the paper leaves the flat, mm from the centre. */
  s0: number;
  /** Radius of the bend, mm, and the most it wraps (rad). */
  r: number;
  max: number;
}

export interface Pose {
  /** Card mm of the piece's centre (before standing it up). */
  x: number;
  y: number;
  /** Height of its lowest point above the card, mm. */
  z: number;
  /** Heading. */
  rot: number;
  /** Standing up on the bottom edge (0 flat, PI/2 upright). */
  pitch: number;
  /** Rocking in its own plane round a corner. */
  roll: number;
  pivot: [number, number];
  /** Turned over (PI = lying on its back). */
  flip: number;
  curls: Curl[];
  /** Points pulled up (+) or down, mm at the rim. */
  cup: number;
  /** A photo's head: turned (yaw) and raised (nod) at the neck crease. */
  yaw: number;
  nod: number;
}

export interface Body {
  w: number;
  h: number;
  /** The neck crease (piece v, mm) and the head's axis (piece u, mm). */
  neck: number;
  axis: number;
}

export const home = (x: number, y: number, z: number): Pose => ({ x, y, z, rot: 0, pitch: 0, roll: 0, pivot: [0, 0], flip: 0, curls: [], cup: 0, yaw: 0, nod: 0 });

const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Piece point (u, v) mm (+ w above the sheet) -> offset from the piece's place; z still needs the pose's lift. */
export function deform(b: Body, p: Pose, u: number, v: number, w = 0): V3 {
  let x = u, y = v, z = w;
  if (p.cup) {
    const R = Math.max(b.w, b.h) / 2;
    const q = (x * x + y * y) / (R * R);
    z += p.cup * q;
    x *= 1 - 0.0016 * Math.abs(p.cup) * q;
    y *= 1 - 0.0016 * Math.abs(p.cup) * q;
  }
  if (p.yaw || p.nod) {
    const k = smooth((b.neck - v + 6) / 12); // the head side of the neck crease
    if (k > 0) {
      // the head cocks sideways at the crease, twists (more the further from the neck) and comes up off the card
      const cock = p.yaw * 0.4 * k;
      const du0 = x - b.axis, dv0 = y - b.neck;
      const du = du0 * Math.cos(cock) - dv0 * Math.sin(cock);
      const dv = du0 * Math.sin(cock) + dv0 * Math.cos(cock);
      const tw = p.yaw * smooth(-dv / 18);
      const n = p.nod * k;
      x = b.axis + du * Math.cos(tw);
      y = b.neck + dv * Math.cos(n);
      z = Math.max(0, z - Math.min(0, dv) * Math.sin(n) + du * Math.sin(tw));
    }
  }
  for (const c of p.curls) {
    const s = u * c.nx + v * c.ny;
    const d = s - c.s0;
    if (d <= 0) continue;
    const th = Math.min(d / c.r, Math.abs(c.max));
    const rest = d - th * c.r;
    const along = c.r * Math.sin(th) + rest * Math.cos(th);
    const up = c.r * (1 - Math.cos(th)) + rest * Math.sin(th);
    x += (along - d) * c.nx;
    y += (along - d) * c.ny;
    z += up * Math.sign(c.max);
  }
  if (p.roll) {
    const [pu, pv] = p.pivot;
    const c = Math.cos(p.roll), s = Math.sin(p.roll);
    const du = x - pu, dv = y - pv;
    x = pu + du * c - dv * s;
    y = pv + du * s + dv * c;
  }
  if (p.pitch) {
    const pv = b.h / 2;
    const c = Math.cos(p.pitch), s = Math.sin(p.pitch);
    const dv = y - pv;
    y = pv + dv * c + z * s;
    z = -dv * s + z * c;
  }
  if (p.flip) {
    const c = Math.cos(p.flip), s = Math.sin(p.flip);
    const y0 = y;
    y = y0 * c - z * s;
    z = y0 * s + z * c;
  }
  const c = Math.cos(p.rot), s = Math.sin(p.rot);
  return [x * c - y * s, x * s + y * c, z];
}

/** What to add to deform().z so that the lowest point of the outline is at p.z. */
export function liftOf(b: Body, p: Pose, outline: readonly (readonly [number, number])[]): number {
  let lo = Infinity;
  for (const [u, v] of outline) lo = Math.min(lo, deform(b, p, u, v)[2]);
  return p.z - lo;
}
