/**
 * The hand between a bench case and the solver (exp/glue-film). The case is the INTENTION; this is what a hand of a given
 * skill did with it. PURE and repeatable from the seed.
 *
 * Position comes from the program's own hand (glue/handPath.ts): drift off the line, late corrections, cut corners, tremor.
 * handPath gives no height, speed or trigger over time (it turns them straight into width and thickness factors, which is
 * what this experiment replaces by physics), so they are made here in the same spirit and with the same sizes per level
 * (the tables below repeat the private ones of handPath.ts; trigger and lift are new, estimated):
 *  - height: the nozzle strays between almost touching and twice as high, and at Daycare is lifted off for a moment;
 *  - speed: the hand hesitates and hurries (the time of each stroke as a whole is kept, so a later press still fits);
 *  - trigger: the squeeze is uneven; at Daycare it is pumped, between almost nothing and all the way.
 * God-like (skill 1) gets the case back untouched: no mistakes.
 */
import type { GlueCase, HandSample } from '../bench';
import { handDot, handPath } from '../../handPath';
import { hash1, noise1 } from '../../noise';

/** Values at Daycare, Kindergarten, Weekend crafter, Master, God-like. */
type L5 = readonly [number, number, number, number, number];
const at = (v: L5, skill: number): number => {
  const q = Math.max(0, Math.min(1, skill)) * 4, i = Math.min(3, Math.floor(q));
  return v[i] + (v[i + 1] - v[i]) * (q - i);
};
/** As in handPath.ts: how far the height strays (1 = touching or twice as high), how unevenly the hand moves. */
const HEIGHT: L5 = [0.9, 0.55, 0.25, 0.08, 0];
const PACE: L5 = [0.75, 0.5, 0.25, 0.08, 0];
/** Lifting off for a moment, per 100 mm (as handPath.ts LIFT). */
const LIFT: L5 = [1.6, 0.5, 0, 0, 0];
/** How unevenly the trigger is squeezed (share of the squeeze). [E] */
const SQUEEZE: L5 = [0.9, 0.6, 0.2, 0.05, 0];

/** The tool is at work (not travelling in the air) below this height (mm). */
const WORK = 6;

export function skilledHand(c: GlueCase, skill: number, seed: number): GlueCase {
  if (skill >= 0.999) return c;
  const src = c.hand, n = src.length;
  const high = at(HEIGHT, skill), pace = at(PACE, skill), lift = at(LIFT, skill), sq = at(SQUEEZE, skill);
  const ox = new Float64Array(n), oy = new Float64Array(n), zf = new Float64Array(n).fill(1), zadd = new Float64Array(n), speed = new Float64Array(n).fill(1);
  const fixed = new Uint8Array(n);
  const trig = new Float64Array(n).fill(1);
  // strokes: stretches where the tool is down
  let stroke = 0;
  for (let a = 0; a < n; ) {
    if (src[a].z >= WORK) {
      a++;
      continue;
    }
    let b = a;
    while (b + 1 < n && src[b + 1].z < WORK) b++;
    const sd = seed * 131 + stroke++ * 977 + 7;
    // arc length of the intention
    const u = new Float64Array(b - a + 1);
    for (let i = a + 1; i <= b; i++) u[i - a] = u[i - a - 1] + Math.hypot(src[i].x - src[i - 1].x, src[i].y - src[i - 1].y);
    const total = u[b - a];
    const pts: [number, number][] = [[src[a].x, src[a].y]];
    for (let i = a + 1; i <= b; i++) {
      const p = pts[pts.length - 1];
      if (Math.hypot(src[i].x - p[0], src[i].y - p[1]) >= 0.25) pts.push([src[i].x, src[i].y]);
    }
    const walk = pts.length > 1 ? handPath(pts, skill, sd) : null;
    const dot = handDot(skill, sd);
    for (let i = a; i <= b; i++) {
      const s = u[i - a];
      fixed[i] = 1;
      if (walk) {
        // handPath walks the intention in steps of 0.5 mm: point k of its path belongs to arc length k / 2
        const f = Math.min(walk.pts.length - 1.001, Math.max(0, s / 0.5)), k = Math.floor(f), q = f - k;
        const wx = walk.pts[k][0] + (walk.pts[k + 1][0] - walk.pts[k][0]) * q, wy = walk.pts[k][1] + (walk.pts[k + 1][1] - walk.pts[k][1]) * q;
        ox[i] = wx - src[i].x;
        oy[i] = wy - src[i].y;
      } else {
        // a dot: beside the mark, and too much or too little
        ox[i] = dot.dx;
        oy[i] = dot.dy;
        trig[i] = Math.min(1.4, dot.size);
      }
      const zn = Math.max(-1, Math.min(1, 3.2 * (noise1(s / 17 + src[i].t * 0.15, sd + 13) - 0.5) + 1.2 * (noise1(s / 6 + src[i].t * 0.4, sd + 14) - 0.5)));
      zf[i] = 1 + high * zn;
      for (let j = Math.floor(s / 40) - 1; j <= Math.floor(s / 40) + 1; j++) {
        if (j < 0 || hash1(300 + j, sd) > lift * 0.4) continue;
        const cc = (j + 0.2 + 0.6 * hash1(330 + j, sd)) * 40;
        if (cc > total - 3) continue;
        zadd[i] = Math.max(zadd[i], 4.5 * Math.exp(-(((s - cc) / 1.8) ** 2)));
      }
      // (a child stops dead to look at what it has done, then hurries on)
      speed[i] = Math.max(0.15, 1 + pace * 2.3 * (noise1(s / 8, sd + 9) - 0.55));
      // (squeezed in pumps rather than held: the noise is pushed towards its ends)
      trig[i] *= 1 + sq * Math.max(-1, Math.min(1, 3.2 * (noise1(src[i].t / 0.5, sd + 21) - 0.5)));
    }
    a = b + 1;
  }
  // in the air between strokes the hand finds its way from one miss to the next
  for (let i = 0; i < n; ) {
    if (fixed[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < n && !fixed[j]) j++;
    const ax = i > 0 ? ox[i - 1] : 0, ay = i > 0 ? oy[i - 1] : 0, bx = j < n ? ox[j] : ax, by = j < n ? oy[j] : ay;
    for (let k = i; k < j; k++) {
      const q = (k - i + 1) / (j - i + 1);
      ox[k] = ax + (bx - ax) * q;
      oy[k] = ay + (by - ay) * q;
    }
    i = j;
  }
  // the hand's own clock: slow where it hesitates. Each stroke keeps its length in time.
  const tau = new Float64Array(n);
  for (let i = 1; i < n; i++) tau[i] = tau[i - 1] + (src[i].t - src[i - 1].t) / speed[i];
  for (let a = 0; a < n; ) {
    if (!fixed[a]) {
      a++;
      continue;
    }
    let b = a;
    while (b + 1 < n && fixed[b + 1]) b++;
    const want = src[b].t - src[a].t, got = tau[b] - tau[a];
    if (got > 0 && want > 0) {
      const f = want / got, base = tau[a];
      const shift = tau[b] - (base + want);
      for (let i = a; i <= b; i++) tau[i] = base + (tau[i] - base) * f;
      for (let i = b + 1; i < n; i++) tau[i] -= shift;
    }
    a = b + 1;
  }
  const t0 = src[0].t, off = tau[0];
  const out: HandSample[] = [];
  const dt = n > 1 ? src[1].t - src[0].t : 0.005;
  const steps = Math.round((tau[n - 1] - off) / dt);
  let i = 0;
  for (let s = 0; s <= steps; s++) {
    const t = off + s * dt;
    while (i < n - 2 && tau[i + 1] < t) i++;
    const q = tau[i + 1] > tau[i] ? Math.max(0, Math.min(1, (t - tau[i]) / (tau[i + 1] - tau[i]))) : 0;
    const A = src[i], B = src[Math.min(n - 1, i + 1)], j = Math.min(n - 1, i + 1);
    const mix = (a: number, b: number) => a + (b - a) * q;
    out.push({
      t: t0 + s * dt,
      x: Math.max(2, Math.min(c.w - 2, mix(A.x + ox[i], B.x + ox[j]))),
      y: Math.max(2, Math.min(c.h - 2, mix(A.y + oy[i], B.y + oy[j]))),
      z: Math.max(0.15, mix(A.z * zf[i] + zadd[i], B.z * zf[j] + zadd[j])),
      tilt: mix(A.tilt, B.tilt),
      lean: mix(A.lean, B.lean),
      trigger: Math.max(0, Math.min(1, mix(A.trigger * trig[i], B.trigger * trig[j]))),
      force: mix(A.force, B.force),
    });
  }
  return { ...c, hand: out };
}
