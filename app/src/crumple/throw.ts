/**
 * The throw: the ball as one stiff, lumpy body under gravity over a desk, with the points that stick out of it as its contacts.
 * Because those points are the ball's own, it bounces askew, loses its spin unevenly and wobbles to rest on one of its flat sides.
 * Millimetres, seconds. Pure.
 */
export type V3 = [number, number, number];
/** Unit quaternion: x, y, z, w. */
export type Quat = [number, number, number, number];
export type M3 = readonly number[];

export const qMul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qAxis = ([x, y, z]: V3, a: number): Quat => {
  const l = Math.hypot(x, y, z) || 1, s = Math.sin(a / 2) / l;
  return [x * s, y * s, z * s, Math.cos(a / 2)];
};
export const qBack = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
/** From "not turned" to `q`, the short way round. */
export const qPart = (q: Quat, u: number): Quat => {
  const s = q[3] < 0 ? -1 : 1;
  return qAxis([q[0] * s, q[1] * s, q[2] * s], 2 * Math.acos(Math.min(1, q[3] * s)) * u);
};
export const qMat = ([x, y, z, w]: Quat): M3 => [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
const apply = (m: M3, x: number, y: number, z: number): V3 => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];

export const G = 9810;
/** Speed (not height) kept in a bounce: 0.52 = 27 % of the height. A slow touch is swallowed by the paper. */
const BOUNCE = 0.52;
const BOUNCE_FROM = 90;
const BOUNCE_FULL = 420;
const GRIP = 0.42;
/** Small steps of the calculation in one picture of 1/60 s. */
const STEPS = 20;
const DT = 1 / (60 * STEPS);

export interface Pose { p: V3; q: Quat }
export interface Flight {
  /** 60 a second, from the moment it leaves the hand until it lies still. */
  poses: Pose[];
  /** When it hits the desk after having been in the air, s, and how fast (mm/s). */
  hits: { t: number; speed: number }[];
  seconds: number;
}

/** The body: points about its own middle, only those that stick out, and how hard it is to turn. */
export interface Body { pts: Float64Array; inertia: M3; inverse: M3; reach: number }
export function bodyOf(pos: ArrayLike<number>): { body: Body; middle: V3 } {
  const n = pos.length / 3;
  const c: V3 = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[k] += pos[i * 3 + k] / n;
  let xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3] - c[0], y = pos[i * 3 + 1] - c[1], z = pos[i * 3 + 2] - c[2];
    xx += (y * y + z * z) / n; yy += (x * x + z * z) / n; zz += (x * x + y * y) / n;
    xy -= (x * y) / n; xz -= (x * z) / n; yz -= (y * z) / n;
  }
  const out = new Set<number>();
  for (let k = 0; k < 150; k++) {
    const z = 1 - (2 * k + 1) / 150, r = Math.sqrt(1 - z * z), a = k * 2.399963;
    const dx = r * Math.cos(a), dy = r * Math.sin(a);
    let best = -Infinity, at = 0;
    for (let i = 0; i < n; i++) {
      const v = pos[i * 3] * dx + pos[i * 3 + 1] * dy + pos[i * 3 + 2] * z;
      if (v > best) (best = v), (at = i);
    }
    out.add(at);
  }
  const pts = new Float64Array(out.size * 3);
  let reach = 0;
  [...out].forEach((i, k) => {
    for (let e = 0; e < 3; e++) pts[k * 3 + e] = pos[i * 3 + e] - c[e];
    reach = Math.max(reach, Math.hypot(pts[k * 3], pts[k * 3 + 1], pts[k * 3 + 2]));
  });
  const inertia = [xx, xy, xz, xy, yy, yz, xz, yz, zz];
  return { body: { pts, inertia, inverse: inverted(inertia), reach }, middle: c };
}
function inverted(m: M3): M3 {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const k = 1 / (a * A + b * B + c * C);
  return [A * k, (c * h - b * i) * k, (b * f - c * e) * k, B * k, (a * i - c * g) * k, (c * d - a * f) * k, C * k, (b * g - a * h) * k, (a * e - b * d) * k];
}

/** Leaves the hand at `from`, turned by `q0`, with speed `v` and spin `w` (rad/s). */
export function fly(body: Body, from: V3, v0: V3, w0: V3, q0: Quat = [0, 0, 0, 1]): Flight {
  const { pts, inverse, reach } = body;
  const n = pts.length / 3;
  const p: V3 = [...from], v: V3 = [...v0], w: V3 = [...w0];
  let q: Quat = q0;
  const poses: Pose[] = [{ p: [...p], q }];
  const hits: Flight['hits'] = [];
  let air = 0, quiet = 0, step = 0;
  let t = 0;
  // contacts of this step: arm, wanted speed away from the desk, pushes so far
  const arm = new Float64Array(n * 3), want = new Float64Array(n), push = new Float64Array(n * 3);
  // (a large ball takes longer to come to rest)
  const most = 2.2 * Math.max(1, Math.sqrt(reach / 34));
  while (t < most && quiet < 0.09) {
    t += DT;
    v[2] -= G * DT;
    for (let k = 0; k < 3; k++) (p[k] += v[k] * DT), (v[k] *= 1 - 0.25 * DT), (w[k] *= 1 - (air > 0.02 ? 0.4 : 3) * DT);
    const s = Math.hypot(w[0], w[1], w[2]);
    if (s > 1e-6) q = qMul(qAxis(w, s * DT), q);
    const l = Math.hypot(...q);
    q = q.map((x) => x / l) as Quat;
    air += DT;
    if (p[2] < reach) {
      const m = qMat(q);
      // the inverse inertia as the ball lies now: m * inverse * mT
      const a = [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => m[r * 3] * inverse[c] + m[r * 3 + 1] * inverse[3 + c] + m[r * 3 + 2] * inverse[6 + c]));
      const I = [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => a[r * 3] * m[c * 3] + a[r * 3 + 1] * m[c * 3 + 1] + a[r * 3 + 2] * m[c * 3 + 2]));
      let k = 0, deep = 0, hardest = 0;
      for (let i = 0; i < n; i++) {
        const z = m[6] * pts[i * 3] + m[7] * pts[i * 3 + 1] + m[8] * pts[i * 3 + 2];
        if (z + p[2] > 0) continue;
        const [x, y] = apply(m, pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
        deep = Math.min(deep, z + p[2]);
        const down = -(v[2] + w[0] * y - w[1] * x);
        hardest = Math.max(hardest, down);
        arm[k * 3] = x; arm[k * 3 + 1] = y; arm[k * 3 + 2] = z;
        want[k] = down > BOUNCE_FROM ? down * BOUNCE * Math.min(1, (down - BOUNCE_FROM) / (BOUNCE_FULL - BOUNCE_FROM)) : 0;
        push[k * 3] = push[k * 3 + 1] = push[k * 3 + 2] = 0;
        k++;
      }
      if (k) {
        if (air > 0.03 && hardest > 60) hits.push({ t, speed: hardest });
        air = 0;
        p[2] -= deep * 0.35;
        const hit = (i: number, dx: number, dy: number, dz: number, j: number): void => {
          v[0] += dx * j; v[1] += dy * j; v[2] += dz * j;
          const x = arm[i * 3], y = arm[i * 3 + 1], z = arm[i * 3 + 2];
          const tx = (y * dz - z * dy) * j, ty = (z * dx - x * dz) * j, tz = (x * dy - y * dx) * j;
          w[0] += I[0] * tx + I[1] * ty + I[2] * tz;
          w[1] += I[3] * tx + I[4] * ty + I[5] * tz;
          w[2] += I[6] * tx + I[7] * ty + I[8] * tz;
        };
        /** How easily the contact gives way along an axis. */
        const give = (i: number, dx: number, dy: number, dz: number): number => {
          const x = arm[i * 3], y = arm[i * 3 + 1], z = arm[i * 3 + 2];
          const tx = y * dz - z * dy, ty = z * dx - x * dz, tz = x * dy - y * dx;
          return 1 + tx * (I[0] * tx + I[1] * ty + I[2] * tz) + ty * (I[3] * tx + I[4] * ty + I[5] * tz) + tz * (I[6] * tx + I[7] * ty + I[8] * tz);
        };
        for (let round = 0; round < 6; round++)
          for (let i = 0; i < k; i++) {
            const x = arm[i * 3], y = arm[i * 3 + 1], z = arm[i * 3 + 2];
            const up = v[2] + w[0] * y - w[1] * x;
            const j = Math.max(-push[i * 3 + 2], (want[i] - up) / give(i, 0, 0, 1));
            push[i * 3 + 2] += j;
            hit(i, 0, 0, 1, j);
            const max = GRIP * push[i * 3 + 2];
            const sx = v[0] + w[1] * z - w[2] * y;
            const jx = Math.max(-max, Math.min(max, push[i * 3] - sx / give(i, 1, 0, 0))) - push[i * 3];
            push[i * 3] += jx;
            hit(i, 1, 0, 0, jx);
            const sy = v[1] + w[2] * x - w[0] * z;
            const jy = Math.max(-max, Math.min(max, push[i * 3 + 1] - sy / give(i, 0, 1, 0))) - push[i * 3 + 1];
            push[i * 3 + 1] += jy;
            hit(i, 0, 1, 0, jy);
          }
      }
      quiet = Math.hypot(...v) < 14 && Math.hypot(...w) < 0.6 ? quiet + DT : 0;
    }
    if (++step % STEPS === 0) poses.push({ p: [...p], q: [...q] as Quat });
  }
  return { poses, hits, seconds: (poses.length - 1) / 60 };
}

/** Speed to leave `from` with so that a body whose middle is `rest` high at touch-down is over `to` after `seconds`. */
export const aim = (from: V3, to: readonly [number, number], rest: number, seconds: number): V3 => [
  (to[0] - from[0]) / seconds,
  (to[1] - from[1]) / seconds,
  (rest - from[2]) / seconds + 0.5 * G * seconds,
];
