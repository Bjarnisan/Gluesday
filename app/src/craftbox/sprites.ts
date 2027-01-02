/**
 * Craft box: each thing is built once on the CPU (in a piece worker) as a small relief "sprite" in build px: colour +
 * coverage, a normal, heights (top and underside, mm above what it lies on) and a few material numbers. The shaders
 * (craftPass.ts) light it with the card's own light rig and march its heights for the shadows.
 */
import { type Sprite, type Rgb, clamp, lerp, smooth, rng, noise, hexRgb, Canvas, boxBlur } from './canvas';
import { eyePair, type CraftSpec } from './model';
import { goldSprite } from './gold';
import { mendSprite } from './goldMend';
import { postSprite } from './postSprite';
import { STITCH_MM } from './stitches';
import { threadSprite } from './thread';
import { pinSprite } from './pinSprite';
import { kinked, paintPipe } from './pipe';
import { bow, fromAbove, tiesBows, tiesOnTop } from './knot';
import { comeToRest, type Rest } from './rest';
import { pomFire } from './pompom';
import { burntStem, paintTinsel } from './tinsel';
import { handleSprite } from './handleSprite';
import { pomSprite } from './pomSprite';
import { cottonSprite } from './cottonSprite';
import { seepReach, seepSpots, type Seep } from './seep';

/** The random numbers of one feature (the k-th hair of stretch s): they do not depend on what was drawn before it. */
const own = (seed: number, s: number, k: number) => rng((Math.imul(seed + 1, 73856093) ^ Math.imul(s + 1, 19349663) ^ Math.imul(k + 1, 83492791)) >>> 0);

/** A thin anti-aliased stroke through points (canvas-local px). */
function stroke(cv: Canvas, pts: number[], fullWidth: number, paint: (i: number, cov: number, t: number, across: number) => void): void {
  const width = fullWidth * cv.fine;
  // (coarse grid: a strand thinner than a px is drawn a px wide and as much fainter, so it lays down its whole area)
  const half = (cv.fine < 1 ? Math.max(width, 1) : width) / 2;
  const segs = pts.length / 2 - 1;
  for (let s = 0; s < segs; s++) {
    const ax = pts[2 * s], ay = pts[2 * s + 1], bx = pts[2 * s + 2], by = pts[2 * s + 3];
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy || 1e-6;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - half - 1)), x1 = Math.min(cv.w - 1, Math.ceil(Math.max(ax, bx) + half + 1));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - half - 1)), y1 = Math.min(cv.h - 1, Math.ceil(Math.max(ay, by) + half + 1));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay;
        let t = (px * dx + py * dy) / l2;
        // half open along the chain: joints are not painted twice
        if (t < 0 && s > 0) continue;
        if (t >= 1 && s < segs - 1) continue;
        t = clamp(t);
        const ex = px - dx * t, ey = py - dy * t;
        const cov = clamp(half + 0.5 - Math.sqrt(ex * ex + ey * ey)) * Math.min(1, width);
        if (cov > 0) paint(y * cv.w + x, cov, (s + t) / segs, clamp((px * dy - py * dx) / Math.sqrt(l2) / Math.max(half, 0.5), -1, 1));
      }
  }
}

/**
 * Craft glue that squeezed out: a few beads running together on ONE side of the thing (never a ring round it),
 * domed and glossy so the lamps catch them. A careful hand shows none.
 */
function glueSquish(cv: Canvas, cx: number, cy: number, R: number, slop: number, seed: number, spot = false): void {
  // (nothing shows from a Weekend crafter's hand upwards)
  if (slop < 0.36) return;
  const much = (slop - 0.36) / 0.64;
  const rand = rng(seed);
  const way = rand() * 6.283;
  const lobes: [number, number, number][] = [];
  const n = spot ? 6 : 2 + Math.round(much * 4 * (0.5 + rand()));
  for (let k = 0; k < n; k++) {
    const a = way + (rand() - 0.5) * 1.7;
    // (a spot: where the thing was pressed down before it dropped off)
    const d = spot ? R * rand() * 0.5 : R * (0.84 + rand() * 0.28 * much);
    lobes.push([cx + Math.cos(spot ? rand() * 6.283 : a) * d, cy + Math.sin(spot ? rand() * 6.283 : a) * d, spot ? R * (0.28 + rand() * 0.24) : R * (0.13 + rand() * 0.24) * (0.55 + much * 0.7)]);
  }
  const relief = new Float32Array(cv.n);
  const cover = new Float32Array(cv.n);
  for (let y = 0; y < cv.h; y++)
    for (let x = 0; x < cv.w; x++) {
      let f = 0;
      // (a ragged, uneven puddle, not a row of discs; the noise is looked up around the thing, never from the sprite's
      // corner, which is rounded differently at each size)
      const gx = (x + 0.5 - cx) / (R * 0.22), gy = (y + 0.5 - cy) / (R * 0.22);
      const u = x + 0.5 + noise(gx, gy, seed + 3) * R * 0.11;
      const v = y + 0.5 + noise(gx, gy, seed + 4) * R * 0.11;
      for (const [lx, ly, lr] of lobes) {
        const q = ((u - lx) ** 2 + (v - ly) ** 2) / (lr * lr * 2.6);
        if (q < 1) f += (1 - q) ** 2;
      }
      if (f < 0.3) continue;
      const i = y * cv.w + x;
      cover[i] = smooth(0.34, 0.44, f);
      relief[i] = 0.8 * Math.sqrt(clamp((f - 0.34) / 0.5));
    }
  cv.normals(Math.max(1, Math.round(0.12 * cv.ppm)), 1.3, relief);
  for (let i = 0; i < cv.n; i++) {
    if (cover[i] <= 0) continue;
    const thick = clamp(relief[i] / 0.6);
    cv.col.set([lerp(0.42, 0.95, thick), lerp(0.38, 0.93, thick), lerp(0.28, 0.84, thick)], 3 * i);
    cv.a[i] = cover[i] * (0.36 - 0.14 * thick);
    cv.top[i] = relief[i] * 0.7;
    cv.gloss[i] = 0.9;
    cv.rough[i] = 0.1;
    cv.op[i] = cover[i] * 0.3;
  }
}

/** The line of glue under a pipe cleaner is this much of its half width: under the middle of its fur. */
export const PIPE_GLUE = 0.65;

/**
 * White glue that came out beside a line of yarn and dried: clear, so the paper shows, a little darker and smoother, with a soft shine and
 * a faint ridge where it ends. `pts`: the line in the canvas's px, a sample every half mm; `R`: half the yarn's width, px.
 */
function paintSeeps(cv: Canvas, pts: number[][], seeps: readonly Seep[], R: number, ppm: number, seed: number): void {
  if (!seeps.length) return;
  const relief = new Float32Array(cv.n), cover = new Float32Array(cv.n), rim = new Float32Array(cv.n);
  const step = 0.5 * ppm;
  for (const q of seeps) {
    const half = (q.long! * R) / 2, from = Math.max(0, Math.floor(q.at - half / step)), to = Math.min(pts.length - 1, Math.ceil(q.at + half / step));
    const reachPx = (s: number): number => R * seepReach(q as Seep, (s - (q.at * step - half)) / (2 * half)) * (1 + 0.16 * noise(s / (0.9 * ppm), 0.5, seed + 61));
    const near = pts.slice(from, to + 1), pad = R * (1.2 + q.much) + 2;
    const x0 = Math.max(0, Math.floor(Math.min(...near.map((p) => p[0])) - pad)), x1 = Math.min(cv.w - 1, Math.ceil(Math.max(...near.map((p) => p[0])) + pad));
    const y0 = Math.max(0, Math.floor(Math.min(...near.map((p) => p[1])) - pad)), y1 = Math.min(cv.h - 1, Math.ceil(Math.max(...near.map((p) => p[1])) + pad));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        let best = Infinity, s = 0, side = 1;
        for (let m = from; m < to; m++) {
          const [ax, ay] = pts[m], dx = pts[m + 1][0] - ax, dy = pts[m + 1][1] - ay, l2 = dx * dx + dy * dy;
          if (!l2) continue;
          const ex = x + 0.5 - ax, ey = y + 0.5 - ay, t = clamp((ex * dx + ey * dy) / l2), d = Math.hypot(ex - dx * t, ey - dy * t);
          if (d < best) (best = d), (s = (m + t) * step), (side = -dy * ex + dx * ey >= 0 ? 1 : -1);
        }
        const whole = reachPx(s), reach = side === q.way ? whole : Math.min(whole, R * 0.72);
        const inside = reach - best;
        if (reach <= 0 || inside <= -0.5) continue;
        const i = y * cv.w + x, c = clamp(inside + 0.5);
        if (c <= cover[i]) continue;
        cover[i] = c;
        rim[i] = 1 - smooth(0, 0.35 * ppm, inside);
        relief[i] = 0.16 * smooth(0, 0.7 * ppm, inside) + 0.07 * Math.exp(-(((inside - 0.3 * ppm) / (0.2 * ppm)) ** 2));
      }
  }
  cv.normals(Math.max(1, Math.round(0.1 * ppm)), 0.7, relief);
  for (let i = 0; i < cv.n; i++) {
    if (cover[i] <= 0) continue;
    cv.col.set([0.45, 0.4, 0.3], 3 * i);
    cv.a[i] = cover[i] * (0.055 + 0.025 * rim[i]);
    cv.top[i] = relief[i];
    cv.gloss[i] = 0.7;
    cv.rough[i] = 0.16;
    cv.op[i] = cover[i] * 0.12;
  }
}

/** Carries the edge height outwards a few px, so normals taken at a thing's edge are not those of a cliff. */
function skirt(h: Float32Array, w: number, rows: number, passes = 3): Float32Array {
  let cur = h.slice();
  for (let p = 0; p < passes; p++) {
    const next = cur.slice();
    for (let y = 1; y < rows - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (cur[i] > 0) continue;
        next[i] = Math.max(cur[i - 1], cur[i + 1], cur[i - w], cur[i + w]);
      }
    cur = next;
  }
  return cur;
}

/* ------------------------------------------------------------------ button */

function button(it: CraftSpec, ppm: number): Sprite {
  const R = (it.sizeMm / 2) * ppm;
  const slop = 1 - it.skill;
  const pad = Math.ceil(R * 1.3) + 4;
  const S = 2 * (Math.ceil(R) + pad);
  const cv = new Canvas(-S / 2, -S / 2, S, S, ppm);
  const rand = rng(it.seed);
  const mid = S / 2;
  const colour = hexRgb(it.color);
  const T = it.sizeMm * 0.19; // thickness mm
  const gap = 0.25;
  // a careless hand puts it down beside the spot it put the glue on
  const offA = rand() * 6.283;
  const offD = R * 0.34 * slop * slop * (0.5 + rand());
  const c = mid + Math.cos(offA) * offD;
  const cy = mid + Math.sin(offA) * offD;
  if (!it.sewn) glueSquish(cv, mid, mid, R, slop, it.seed + 11);
  const holeA = (rand() - 0.5) * 2.6 * slop;
  const holeD = R * 0.23;
  const holeR = R * 0.105;
  const holes: [number, number][] = [0, 1, 2, 3].map((k) => {
    const a = holeA + Math.PI / 4 + (k * Math.PI) / 2;
    return [c + Math.cos(a) * holeD, cy + Math.sin(a) * holeD];
  });
  // one edge stands proud: it was not pressed flat
  const tilt = slop * slop * 0.75 * T * (0.6 + rand() * 0.6);
  const tiltA = rand() * 6.283;
  const relief = new Float32Array(cv.n);
  const body = new Uint8Array(cv.n);
  for (let y = 0; y < cv.h; y++)
    for (let x = 0; x < cv.w; x++) {
      const i = y * cv.w + x;
      const px = x + 0.5 - c, py = y + 0.5 - cy;
      const r = Math.hypot(px, py);
      let cov = clamp(R - r + 0.5);
      if (cov <= 0) continue;
      let hole = 1e9;
      for (const [hx, hy] of holes) hole = Math.min(hole, Math.hypot(x + 0.5 - hx, y + 0.5 - hy) - holeR);
      // (glued flat, a button's holes are dim pits: the card does not shine through them)
      const pit = clamp(0.5 - hole);
      const q = r / R;
      // a fat rounded rim, a step down into a shallow dish
      const dish = 0.6 + 0.06 * q * q;
      const rimT = clamp((q - 0.84) / 0.16, -1, 1);
      let h = lerp(dish, 0.62 + 0.38 * Math.sqrt(1 - rimT * rimT), smooth(0.62, 0.74, q)) * T;
      if (q > 0.84) h = lerp(0.45, 1, Math.sqrt(1 - clamp((q - 0.84) / 0.16) ** 2)) * T;
      h -= (1 - smooth(0, holeR * 0.6, hole)) * T * 0.14;
      const lean = ((px * Math.cos(tiltA) + py * Math.sin(tiltA)) / R) * tilt + tilt;
      relief[i] = h + lean;
      if (cov > 0.4) body[i] = 1;
      const mx = px / ppm, my = py / ppm;
      const marble = noise(mx * 0.7, my * 0.28, it.seed) * 0.09 + noise(mx * 3, my * 3, it.seed + 5) * 0.025;
      const col: Rgb = [colour[0] * (1 + marble), colour[1] * (1 + marble * 1.3), colour[2] * (1 + marble * 1.3)];
      for (let j = 0; j < 3; j++) col[j] *= 1 - 0.68 * pit;
      cv.put(i, cov, col, gap + h + lean, { gloss: 0.5 * (1 - pit), rough: 0.24, bot: gap + lean, occ: hole < holeR ? 0.82 : 1, op: 1 });
      cv.top[i] = gap + h + lean;
    }
  // normals of the plastic only (the glue keeps its own outside it)
  const keep = [cv.nx.slice(), cv.ny.slice(), cv.nz.slice(), cv.sx.slice(), cv.sy.slice()];
  cv.normals(1, 1, skirt(relief, cv.w, cv.h));
  for (let i = 0; i < cv.n; i++)
    if (!body[i]) [cv.nx[i], cv.ny[i], cv.nz[i], cv.sx[i], cv.sy[i]] = keep.map((k) => k[i]);

  // sewing thread through the holes (a button from the sewing box)
  const neat = slop <= 0.15;
  const light = colour[0] + colour[1] + colour[2] > 2.2;
  const drawn = rand() < 0.6 || light ? ([0.2, 0.19, 0.22] as Rgb) : ([0.94, 0.91, 0.83] as Rgb);
  // matching thread: the button's own colour, a shade apart so the stitch still reads
  const thread: Rgb = it.sewn ? hexRgb(it.sewn) : neat ? (colour.map((v) => v * (light ? 0.74 : 0.62)) as Rgb) : drawn;
  const lift = tilt + T * 0.6 + gap;
  const sew = (ax: number, ay: number, bx: number, by: number, bow: number, h0: number, h1: number, width = 0.42, tied = false, calm = false) => {
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const pts: number[] = [], turns = calm ? (11 * len) / ppm : 26;
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      const b = Math.sin(Math.PI * t) * bow + (k % 12 && !calm ? (rand() - 0.5) * slop * 0.25 * ppm : 0);
      pts.push(lerp(ax, bx, t) - (dy / len) * b, lerp(ay, by, t) + (dx / len) * b);
    }
    // the shade the thread lays on the button beside it
    stroke(cv, pts.map((v, k) => v + (k % 2 ? 0.3 : 0.2) * ppm), width * ppm * 1.15, (i, cov) => {
      if (body[i]) for (let j = 0; j < 3; j++) cv.col[3 * i + j] *= 1 - 0.34 * cov;
    });
    stroke(cv, pts, width * ppm, (i, cov, t, across) => {
      const hump = Math.sin(Math.PI * clamp(t, 0.04, 0.96));
      const round = Math.sqrt(1 - across * across * 0.8);
      // darker where it dips into the hole, and the twist of the thread across it
      const dip = tied ? 0.45 + 0.55 * smooth(0, 0.24, Math.min(t, 1 - t)) : 0.66 + 0.34 * hump;
      const shade = dip * (0.82 + 0.18 * Math.sin(t * turns + across * 3.4)) * (0.8 + 0.2 * round);
      cv.put(i, cov, [thread[0] * shade, thread[1] * shade, thread[2] * shade], lerp(h0, h1, t) + 0.2 * hump + 0.12 * round, { gloss: 0.05, rough: 0.6, occ: 0.6 + 0.4 * round, op: 0.8 });
      cv.nx[i] = lerp(cv.nx[i], (dy / len) * across * 0.75, cov);
      cv.ny[i] = lerp(cv.ny[i], (-dx / len) * across * 0.75, cov);
      cv.nz[i] = lerp(cv.nz[i], round, cov);
      cv.sx[i] = cv.nx[i];
      cv.sy[i] = cv.ny[i];
    });
  };
  // (a button that is really sewn on has thread through all four holes)
  const pairs = neat ? ([[0, 2], [1, 3]] as const) : !it.sewn && slop > 0.55 && rand() < 0.6 ? ([[0, 2]] as const) : ([[0, 1], [3, 2]] as const);
  // an everyday hand pulls one plain stitch through each pair of holes; a master and a small child double it
  const plain = !neat && slop <= 0.55;
  for (const [a, b] of pairs)
    if (plain) sew(holes[a][0], holes[a][1], holes[b][0], holes[b][1], (rand() - 0.5) * 0.25 * ppm, lift, lift, 0.62, true);
    else for (let strand = 0; strand < 2; strand++) sew(holes[a][0], holes[a][1], holes[b][0], holes[b][1], (strand - 0.5) * (neat ? 0.46 : 0.32 + slop * 0.9) * ppm, lift, lift);
  // (where a careless hand tied its two ends off on top there is a knot, and they are cut short: two turns over each other, pulled askew)
  if (tiesOnTop(slop) && it.knot) {
    const at = rng(it.seed + 71), W = 0.46, [a, b] = [holes[0], holes[2]], f = 0.4 + 0.2 * at(), kx = lerp(a[0], b[0], f) + (at() - 0.5) * 0.4 * ppm, ky = lerp(a[1], b[1], f) + (at() - 0.5) * 0.4 * ppm, way = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (const h of [a, b]) sew(h[0], h[1], kx, ky, (at() - 0.5) * 0.4 * ppm, lift, lift + 0.3, W, false, true);
    for (const side of [1, -1]) {
      const to = way + side * (1.0 + 0.9 * at()), d = clamp(R * (0.34 + 0.24 * at()), 2 * ppm, 4.2 * ppm);
      sew(kx, ky, kx + Math.cos(to) * d, ky + Math.sin(to) * d, (at() - 0.5) * 0.45 * d, lift + 0.45, lift + 0.05, W, false, true);
    }
    for (const [n, lean] of [0.6, -0.45].entries()) {
      const to = way + Math.PI / 2 + lean + 0.3 * (at() - 0.5), c = Math.cos(to) * 0.85 * W * ppm, s = Math.sin(to) * 0.85 * W * ppm, off = (n - 0.5) * 0.9 * W * ppm, x = kx + Math.cos(way) * off, y = ky + Math.sin(way) * off;
      sew(x - c, y - s, x + c, y + s, (at() - 0.5) * 0.3 * W * ppm, lift + 0.5 + 0.2 * n, lift + 0.5 + 0.2 * n, 1.35 * W, true, true);
    }
  }
  // the ends a careless hand did not trim
  else if (tiesOnTop(slop))
    for (let k = 0; k < 2; k++) {
      const h = holes[k * 2];
      const a = rand() * 6.283;
      const d = R * (0.8 + rand() * 0.9 * slop);
      sew(h[0], h[1], h[0] + Math.cos(a) * d, h[1] + Math.sin(a) * d, (rand() - 0.5) * R * 0.8, lift, gap + 0.3);
    }
  return cv.sprite(false);
}

/* ------------------------------------------------------------------ googly eyes */

function eyes(it: CraftSpec, ppm: number): Sprite {
  const R = (it.sizeMm / 2) * ppm;
  const slop = 1 - it.skill;
  const rand = rng(it.seed + 1);
  const pair = eyePair(it.sizeMm, it.skill, it.seed);
  const reach = Math.ceil(Math.max(...pair.map((e) => Math.max(Math.abs(e.x), Math.abs(e.y)))) * ppm + R * 2.4) + 4;
  const cv = new Canvas(-reach, -reach, reach * 2, reach * 2, ppm);
  // the loose pupils: resting the same way when made with care, anywhere when not
  const gravity = (it.down ?? Math.PI / 2) - 0.5;
  // (a master turns both pupils exactly the same way)
  const looks = [-1, 1].map((side) => gravity + (slop <= 0.15 ? 0 : slop < 0.3 ? (rand() - 0.5) * 0.25 : side * slop * (0.9 + rand() * 1.6)));
  const stacks = pair.map((p, k) => {
    const cx = reach + p.x * ppm, cy = reach + p.y * ppm;
    const rr = p.r * ppm;
    if (p.fell) glueSquish(cv, reach + p.fell.x * ppm, reach + p.fell.y * ppm, rr, slop, it.seed + 77, true);
    else glueSquish(cv, cx, cy, rr, slop, it.seed + 7 * k + 3);
    return { cx, cy, rr, look: looks[k] };
  });
  for (const e of stacks) {
    const Rmm = e.rr / ppm;
    const base = 0.2;
    const flange = 0.7; // white card + the welded rim of the clear shell
    const dome = Rmm * 0.56;
    const pr = e.rr * 0.54;
    const room = e.rr * 0.82 - pr;
    const pdx = e.cx + Math.cos(e.look) * room, pdy = e.cy + Math.sin(e.look) * room;
    for (let y = Math.floor(e.cy - e.rr - 1); y <= e.cy + e.rr + 1; y++)
      for (let x = Math.floor(e.cx - e.rr - 1); x <= e.cx + e.rr + 1; x++) {
        const px = x + 0.5 - e.cx, py = y + 0.5 - e.cy;
        const r = Math.hypot(px, py);
        const cov = clamp(e.rr - r + 0.5);
        if (cov <= 0) continue;
        const i = y * cv.w + x;
        const q = r / e.rr;
        const dq = Math.min(q / 0.86, 1);
        const domeH = q < 0.86 ? dome * Math.sqrt(Math.max(0, 1 - dq * dq * 0.92)) - dome * 0.28 : 0;
        const dp = Math.hypot(x + 0.5 - pdx, y + 0.5 - pdy) - pr;
        const pupil = clamp(0.5 - dp);
        let v = 0.95 - 0.2 * smooth(0.66, 0.84, q) * (1 - smooth(0.84, 0.88, q)); // grey where the shell wall turns down
        if (q > 0.86) v = 0.84 + 0.08 * Math.sin((q - 0.86) * 40);
        v *= 1 - 0.28 * (1 - smooth(0, e.rr * 0.16, dp)) * (1 - pupil); // the disc's own soft shade on the card under it
        const col: Rgb = [lerp(v, 0.055, pupil), lerp(v, 0.055, pupil), lerp(v * 0.985, 0.062, pupil)];
        cv.col.set(col, 3 * i);
        cv.a[i] = Math.max(cov, cv.a[i]);
        cv.top[i] = base + flange + Math.max(0, domeH);
        cv.bot[i] = 0;
        cv.op[i] = cov;
        cv.occ[i] = 1;
        cv.wrap[i] = 0.3;
        cv.gloss[i] = 1;
        cv.rough[i] = 0.03;
        // diffuse: what is seen through the clear shell is flat; the highlight rides the dome
        const flat = q > 0.9 ? (q - 0.9) * 4 : 0;
        cv.nx[i] = (px / (r || 1)) * flat;
        cv.ny[i] = (py / (r || 1)) * flat;
        cv.nz[i] = Math.sqrt(Math.max(0, 1 - flat * flat));
        const slope = q < 0.86 ? (dome / Rmm / 0.86) * ((dq * 0.92) / Math.sqrt(Math.max(0.08, 1 - dq * dq * 0.92))) : 0.45 * Math.sin((q - 0.86) * 45);
        const k = 1 / Math.hypot(slope, 1);
        cv.sx[i] = (px / (r || 1)) * slope * k;
        cv.sy[i] = (py / (r || 1)) * slope * k;
      }
  }
  return cv.sprite(false);
}

/* ------------------------------------------------------------------ yarn */

/**
 * Catmull-Rom through the drawn points, sampled every `step` mm. All in mm, so that every build size has exactly the
 * same points: what is placed on them must not move between the coarse look and the full build.
 */
function resample(pathPx: [number, number][], ppm: number, step: number): [number, number][] {
  const path = pathPx.map(([x, y]) => [x / ppm, y / ppm] as [number, number]);
  const dense: [number, number][] = [];
  const P = (i: number) => path[clamp(i, 0, path.length - 1)];
  for (let s = 0; s < path.length - 1; s++) {
    const [a, b, c, d] = [P(s - 1), P(s), P(s + 1), P(s + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) * 12));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      dense.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - 3 * c[j] + d[j] - a[j]) * t * t * t)) as [number, number]);
    }
  }
  dense.push(path[path.length - 1]);
  // points at exact distances along the curve, so that a coarse build has the same ones as the full build
  const out: [number, number][] = [dense[0]];
  let done = 0, next = step;
  for (let i = 1; i < dense.length; i++) {
    const [ax, ay] = dense[i - 1];
    const dx = dense[i][0] - ax, dy = dense[i][1] - ay;
    const d = Math.sqrt(dx * dx + dy * dy);
    for (; d > 0 && next <= done + d + 1e-7; next += step) out.push([ax + (dx * (next - done)) / d, ay + (dy * (next - done)) / d]);
    done += d;
  }
  return out.map(([x, y]) => [x * ppm, y * ppm] as [number, number]);
}

/** Where yarn lies: the line of its middle, mm around its own origin, how high it stands off the card there, how thick it is (1: as thick as it says), and where
 *  glue came out beside it: at which point, in which direction, how much (0..1). */
export interface YarnLine { pts: [number, number][]; lift: number[]; thin: number; glue?: { at: number; way: number; much: number; long?: number; lean?: number }[]; /** New white glue under it, dried clear (seep.ts); else the puddles of before. */ dried?: true; /** A thread: its last point is a cut end. */ fray?: boolean; /** It has come to rest (rest.ts): its half width and half height at each point, 1: round; `held`: how far paper pressed close over it holds its plies together there, 0..1 (underPaper.ts, underV 3). */ rest?: { wide: number[]; low: number[]; held?: number[] }; /** This end of it is inside a knot (knot.ts), and not cut: nothing comes undone there. */ shut?: [boolean, boolean]; /** It is wound through a knot, up and down: its points are as far apart along that way, not as seen from above. */ wound?: true; /** Tinsel that burnt (tinsel.ts burntStem): how far at each point, 0..1, how high its wires lie there, and how far along the stem that was, mm. */ burnt?: { char: number[]; rest: number[]; was: number[] } }

/** How a strand lies, by what it is made from: asked for its picture and for its lines. */
const rested = new WeakMap<CraftSpec, { ppm: number; rest: Rest }>();

/** The lines of a yarn (its bows are lines of their own), for who makes it another way (raytrace/shape/yarn.ts). `ppm`: px per mm of its path. */
export function yarnLines(it: CraftSpec, ppm: number): YarnLine[] {
  const out: YarnLine[] = [];
  yarn(it, ppm, 1, out);
  return out;
}

/**
 * Where a line of yarn goes over itself (`where`: points of the part above), the part below is in its shade close by: darkest against it, gone a width
 * of the yarn further on. `r`: half its width, px, and mm. The view's own march through the relief would lay a hard-edged box there (its rays meet the
 * part above or they do not); light that goes round through the fibres (wrap) is what softens that, as in wool.
 */
function underItself(cv: Canvas, where: readonly [number, number][], r: number, rMm: number, few = false): void {
  const { w, h, top, a } = cv, was = top.slice(), near = new Uint8Array(w * h), FAR = Array.from({ length: few ? 6 : 12 }, (_, k) => 0.08 + (few ? 0.33 : 0.165) * k), ways = Array.from({ length: few ? 10 : 16 }, (_, k) => [Math.cos((k * Math.PI) / (few ? 5 : 8)), Math.sin((k * Math.PI) / (few ? 5 : 8))]), room = (few ? 4.8 : 3.2) * r;
  for (const [px, py] of where) for (let y = Math.max(0, Math.floor(py - room)); y < Math.min(h, py + room); y++) near.fill(1, y * w + Math.max(0, Math.floor(px - room)), y * w + Math.max(0, Math.min(w, Math.ceil(px + room))));
  for (let i = 0; i < near.length; i++) {
    if (!near[i] || a[i] < 0.3) continue;
    const x = i % w, y = (i - x) / w;
    let most = 0;
    for (const far of FAR) for (const [cx, cy] of ways) {
      const X = Math.round(x + cx * far * r), Y = Math.round(y + cy * far * r), k = Y * w + X;
      if (X < 0 || Y < 0 || X >= w || Y >= h || a[k] < 0.9) continue;
      most = Math.max(most, clamp((was[k] - was[i] - 0.5 * rMm) / rMm) * (1 - far / 2));
    }
    if (!most) continue;
    const shade = most * most;
    cv.occ[i] *= 1 - 0.35 * shade;
    for (let j = 0; j < 3; j++) cv.col[3 * i + j] *= 1 - 0.36 * shade;
    cv.wrap[i] = lerp(cv.wrap[i], 1, Math.min(1, 5 * most));
  }
}

/** 'cord': a tight hard twist. 'wool': soft knitting yarn, plump loose plies in a haze of fine fibres. `lines`: only says where it lies. */
function yarn(it: CraftSpec, ppm: number, fine: number, lines?: YarnLine[]): Sprite {
  const path: [number, number][] = it.path && it.path.length > 1 ? it.path : [[-25 * ppm, 0], [25 * ppm, 0]];
  const soft = it.yarn !== 'cord', tinsel = it.yarn === 'tinsel', pipe = it.yarn === 'pipe' || tinsel;
  const slop = 1 - it.skill;
  const rand = rng(it.seed);
  const r = (it.sizeMm / 2) * ppm * (soft ? 1.18 : 1);
  const line = resample(path, ppm, 0.5);
  // how far the hand wandered off the drawn line
  const drawn = line.map((p, i) => {
    const q = line[Math.min(line.length - 1, i + 1)], o = line[Math.max(0, i - 1)];
    const dx = q[0] - o[0], dy = q[1] - o[1];
    const l = Math.hypot(dx, dy) || 1;
    const s = i * 0.5; // mm
    const w = (noise(s / 9, 0.3, it.seed) * 5 * slop * slop + noise(s / 3, 0.7, it.seed + 1) * 1.6 * slop * slop + noise(s / 5, 0.1, it.seed + 2) * (pipe ? 0 : soft ? 0.25 : 0.12)) * ppm;
    return [p[0] - (dy / l) * w, p[1] + (dx / l) * w] as [number, number];
  });
  const drawnMm = (drawn.length - 1) * 0.5;
  // stretches that never touched the glue stand off the card and throw their own shadow
  const liftAs = (s: number) => slop * slop * it.sizeMm * 1.1 * Math.max(0, noise(s / 14, 2.2, it.seed + 4) * 1.6 - 0.45) + slop * it.sizeMm * 1.2 * smooth(drawnMm - 14, drawnMm, s) ** 2;
  // (CraftLayer.cordSim: a bundle of strands, not a drawn line)
  const known = it.rests ? rested.get(it) : undefined;
  const rest = known?.ppm === ppm ? known.rest : it.rests ? comeToRest(drawn.map(([x, y]) => [x / ppm, y / ppm]), 0.5, r / ppm, soft, drawn.map((_, i) => liftAs(i * 0.5)), it.held?.map((q) => q.map(([x, y]) => [x / ppm, y / ppm]))) : null;
  if (rest && rest !== known?.rest) rested.set(it, { ppm, rest });
  const laid = rest ? rest.pts.map(([x, y]): [number, number] => [x * ppm, y * ppm]) : drawn, total = (laid.length - 1) * 0.5;
  const restAt = (v: readonly number[], s: number): number => { const f = clamp(s * 2, 0, v.length - 1), i = Math.max(0, Math.min(v.length - 2, Math.floor(f))); return v[i] + ((v[i + 1] ?? v[i]) - v[i]) * (f - i); };
  const liftAt = rest ? (s: number) => restAt(rest.lift, s) : liftAs;
  // (with a real knot, knot.ts: where its bows lie, px)
  const tied = it.knot && !pipe && tiesBows(slop, total) ? ([[laid[0], laid[Math.min(6, laid.length - 1)]], [laid[laid.length - 1], laid[Math.max(0, laid.length - 7)]]] as const).map(([end, prev], e) => {
    const d = Math.hypot(end[0] - prev[0], end[1] - prev[1]) || 1;
    return { end, all: bow([end[0] / ppm, end[1] / ppm], [(end[0] - prev[0]) / d, (end[1] - prev[1]) / d], (2 * r) / ppm, it.seed + 61 + e, 0.5) };
  }) : null;
  const all = [laid, ...(tied?.flatMap((b) => b.all.map((l) => l.pts.map(([x, y]): [number, number] => [x * ppm, y * ppm]))) ?? [])].flat(), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const pad = Math.ceil(r * 3 + 5 * ppm + (slop <= 0.15 && !tied ? it.sizeMm * 3.4 * ppm : 0));
  const x0 = Math.floor(Math.min(...xs)) - pad, y0 = Math.floor(Math.min(...ys)) - pad;
  // (asked only where it lies, nothing is painted: a picture of one dot)
  const cv = new Canvas(x0, y0, lines ? 1 : Math.ceil(Math.max(...xs)) + pad - x0, lines ? 1 : Math.ceil(Math.max(...ys)) + pad - y0, ppm);
  cv.fine = fine;
  // (cotton string of today, CraftLayer.cordV: matt, plies not quite alike, a short fur, undone ends; else the hard even cord of before)
  const cotton = !soft && it.cord === 2;
  const dyed = hexRgb(it.color), dim = cotton ? 1 - 0.3 * Math.max(0, Math.max(...dyed) - 0.6) : 1;
  const colour = dyed.map((c) => c * dim) as typeof dyed;
  // glue first: a few dabs that squeezed out from under the strand
  const dabs = Math.round(slop * total * 0.045), squeezed: NonNullable<YarnLine['glue']> = [];
  // (new pieces: a thin line of glue under it that dried clear, seep.ts)
  const dried = it.v === 2 || pipe, seeps = dried ? seepSpots(laid.length, total, slop, it.seed).filter((q) => liftAt(q.at * 0.5) <= 0.1) : [];
  if (dried) squeezed.push(...seeps);
  if (dried && !lines) paintSeeps(cv, laid.map(([x, y]) => [x - x0, y - y0]), seeps, pipe ? r * PIPE_GLUE : r, ppm, it.seed);
  for (let k = 0; k < dabs; k++) {
    const i = Math.floor(rand() * (laid.length - 1));
    if (dried || liftAt(i * 0.5) > 0.1) continue;
    if (lines) {
      // (when and on which side: as glueSquish has it)
      if (slop >= 0.36) squeezed.push({ at: i, way: rng(it.seed + 40 + k)() * 6.283, much: (slop - 0.36) / 0.64 });
      continue;
    }
    glueSquish(cv, laid[i][0] - x0, laid[i][1] - y0, r * 1.7, slop, it.seed + 40 + k);
  }
  // (a pipe cleaner is laid the same way, and is its own thing from here: craftbox/pipe.ts)
  if (pipe) {
    const whole = kinked(laid, it.seed, slop, ppm), burnt = tinsel && it.fire ? burntStem(whole.map(([x, y]) => [x / ppm, y / ppm]), whole.map((_, i) => liftAt(i * 0.5)), pomFire(it.fire.map, it.fire.pxPerMm, it.sizeMm), it.sizeMm, it.seed) : null;
    const bent = burnt ? burnt.pts.map(([x, y]): [number, number] => [x * ppm, y * ppm]) : whole, lifted = burnt ? (s: number) => restAt(burnt.lift, s) : liftAt;
    if (lines) lines.push({ pts: bent.map(([x, y]) => [x / ppm, y / ppm]), lift: bent.map((_, i) => lifted(i * 0.5)), thin: PIPE_GLUE, glue: squeezed, dried: true, ...(burnt ? { burnt: { char: burnt.char, rest: burnt.rest, was: burnt.was } } : {}) });
    else if (tinsel) paintTinsel(cv, bent, { sizeMm: it.sizeMm, colour, seed: it.seed, slop, lift: lifted, burnt });
    else paintPipe(cv, bent, { sizeMm: it.sizeMm, colour, seed: it.seed, slop, lift: liftAt, crisp: it.pipeV === 2 });
    return cv.sprite(true);
  }
  const zbuf = new Float32Array(cv.n).fill(-1), whose = rest ? { s: new Float32Array(cv.n), d: new Float32Array(cv.n).fill(-1) } : null;
  const pitch = it.sizeMm * (soft ? 2.5 : 1.4); // one ply ridge per this many mm
  const slant = it.sizeMm * (soft ? 1.0 : 0.62);
  const strand = (pts: [number, number][], ox: number, oy: number, total: number, liftOf: (s: number) => number, thin: number, flat?: (Pick<Rest, 'wide' | 'low'> & { solid?: true }) | null, shut?: [boolean, boolean], own = 0) => {
  // (the bows are drawn in the picture, the line around the origin)
  if (lines) return void lines.push({ pts: pts.map(([x, y]) => [(x - ox + x0) / ppm, (y - oy + y0) / ppm]), lift: pts.map((_, i) => liftOf(i * 0.5)), thin, ...(flat ? { rest: { wide: flat.wide, low: flat.low } } : {}), ...(shut && { shut }), ...(own && { wound: true as const }), ...(lines.length ? {} : { glue: squeezed, ...(dried ? { dried: true as const } : {}) }) });
  for (let s = 0; s < pts.length - 1; s++) {
    const ax = pts[s][0] - ox, ay = pts[s][1] - oy, bx = pts[s + 1][0] - ox, by = pts[s + 1][1] - oy;
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len, ty = dy / len;
    const R = r * (own ? 1.35 * thin * 1.12 : flat ? 1.7 : 1.35);
    // a segment paints its own stretch (more where the line bends), not the whole round neighbourhood
    const spill = (a: number, b: number) => {
      if (a < 0 || b >= pts.length) return Infinity;
      const ux = pts[b][0] - pts[a][0], uy = pts[b][1] - pts[a][1];
      const l = Math.sqrt(ux * ux + uy * uy) || 1;
      return (ux * tx + uy * ty) / l < 0.5 ? Infinity : ((R * Math.abs(ux * ty - uy * tx)) / l + 1.5) / len;
    };
    const before = spill(s - 1, s), after = spill(s + 1, s + 2);
    const far = r * thin * (own ? 1.45 : flat ? 2.1 : 1.75);
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - R)); y <= Math.min(cv.h - 1, Math.max(ay, by) + R); y++)
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - R)); x <= Math.min(cv.w - 1, Math.max(ax, bx) + R); x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay;
        const along0 = (px * tx + py * ty) / len;
        if (along0 < -before || along0 > 1 + after) continue;
        const t = clamp(along0);
        const ex = px - dx * t, ey = py - dy * t;
        const d = Math.sqrt(ex * ex + ey * ey);
        if (d > far) continue;
        const sm = (s + (flat?.solid && (s === 0 || s === pts.length - 2) ? along0 : t)) * 0.5; // mm along the strand
        const side = px * ty - py * tx > 0 ? 1 : -1;
        const endThin = 0.7 + 0.3 * smooth(0, 3, Math.min(shut?.[0] ? 3 : sm, shut?.[1] ? 3 : total - sm));
        const rr = r * (1 + (soft ? 0.14 * noise(sm / 2.6, 0.5, it.seed + 3) + 0.06 * noise(sm / 0.9, 1.5, it.seed + 13) : 0.1 * noise(sm / 1.7, 0.5, it.seed + 3))) * endThin * thin * (flat ? restAt(flat.wide, sm) : 1);
        // (its half height: as it is broader it is lower)
        const hh = flat ? rr * restAt(flat.low, sm) ** 2 : rr;
        // (of a turn that goes down at its side the strand runs on over its round end)
        const v = ((flat?.solid ? Math.abs(px * ty - py * tx) : d) * side) / rr;
        // the plies bulge past the round outline, so it scallops
        const ang = Math.asin(clamp(v, -1, 1));
        const ph = ((sm + ang * slant) / pitch + (cotton ? 0.22 * noise(sm / 4, 3.5, it.seed + 17) : 0)) * Math.PI;
        // (which of its three plies this is: no two quite one lightness or thickness)
        const which = cotton ? ((Math.floor(ph / Math.PI) % 3) + 3) % 3 : 0, plyOwn = cotton ? noise(which * 3.3 + sm / 9, 0.5, it.seed + 19) : 0;
        // (new knitting yarn: four plies with the pitch and slant they have in a photo, raytrace/shape/yarn.ts WOOL2)
        const four = soft && it.v === 2;
        const turn = sm / (1.05 * it.sizeMm) + (ang * 4) / (2 * Math.PI) + (four ? 0.22 * noise(sm / 5, 3.5, it.seed + 17) : 0);
        const u = turn - Math.floor(turn), ply = Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2));
        const ridge = four ? ply : Math.abs(Math.sin(ph));
        const reff = rr * (four ? 0.87 + 0.16 * ply : soft ? 0.86 + 0.19 * Math.sqrt(ridge) : cotton ? (0.86 + 0.18 * Math.sqrt(ridge)) * (1 + 0.09 * plyOwn) : 0.9 + 0.14 * Math.sqrt(ridge));
        // (in a bend many places of it come over one spot: the nearest says how it looks there, or the plies break into patches)
        const q = clamp(d / reff), i = y * cv.w + x, mine = !!whose && whose.d[i] >= 0 && Math.abs(whose.s[i] - sm - own) < 3 * it.sizeMm;
        if (mine && q >= whose!.d[i]) continue;
        // fibres run along each ply, at a slant to the strand
        const across = sm - ang * slant, along = sm + ang * slant;
        const fibre = four
          ? noise(turn * 8, sm * 0.9 + Math.floor(turn) * 7, it.seed + 8) * 0.8 + noise(turn * 15, sm * 1.5, it.seed + 9) * 0.3
          : soft
          ? noise(along * 1.1, across * 7 + noise(along, across, it.seed + 21) * 2, it.seed + 8) * 0.7 + noise(along * 2.3, across * 13, it.seed + 9) * 0.45
          : noise(across * 0.9, along * 9, it.seed + 8) * 0.5 + noise((x0 + x + 0.5) / (0.14 * ppm), (y0 + y + 0.5) / (0.14 * ppm), it.seed + 9) * 0.3 + (cotton ? noise(along * 1.3, across * 8, it.seed + 23) * 0.4 : 0);
        // a soft yarn has no hard outline: its edge breaks up into fibres
        const ragged = cotton ? noise((x0 + x + 0.5) / (0.18 * ppm), (y0 + y + 0.5) / (0.18 * ppm), it.seed + 15) * 0.16 * rr : 0;
        const fuzz = soft ? (noise((x0 + x + 0.5) / (0.22 * ppm), (y0 + y + 0.5) / (0.22 * ppm), it.seed + 15) * (four ? 0.06 : 0.2) + fibre * (four ? 0.03 : 0.12)) * rr : 0;
        const cov = soft ? clamp((reff + fuzz - d) / ((four ? 0.42 : 0.28) * rr) + 0.45) : clamp(reff + ragged - d + 0.5);
        if (cov <= 0) continue;
        const round = Math.sqrt(1 - q * q);
        const lift = liftOf(sm);
        const h = lift + (hh / ppm) * (0.85 + round * (0.75 + (four ? 0.07 * ply : (soft ? 0.18 : 0.35) * Math.pow(ridge, 0.5))));
        const z = h + cov * 0.001;
        if (!mine && z <= zbuf[i] && cv.a[i] > 0.9) continue;
        zbuf[i] = z;
        if (whose) { whose.s[i] = sm + own; whose.d[i] = q; }
        // (each ply round from light to dark, a soft fold between, and no two quite one lightness)
        const tone = four ? (0.71 + 0.29 * smooth(0, 0.95, ply)) * (1 + 0.11 * fibre) * (1 + 0.09 * noise((((Math.floor(turn) % 4) + 4) % 4) * 3.3 + sm / 11, 0.5, it.seed + 19)) : soft ? (0.84 + 0.2 * Math.pow(ridge, 0.6)) * (1 + 0.2 * fibre) : cotton ? (0.86 + 0.19 * Math.pow(ridge, 0.5)) * (1 + 0.26 * fibre) * (1 + 0.08 * plyOwn + 0.07 * noise(sm / 3.5, 7.5, it.seed + 27)) : (0.9 + 0.13 * Math.pow(ridge, 0.4)) * (1 + 0.24 * fibre);
        const prev = cv.a[i];
        const k0 = cov / Math.max(cov, cov + prev * (1 - cov));
        // (new wool: under the plies' own shading the whole yarn is round, darkest on the side away from the lamp, upper left; and its dye is deep)
        const wide = clamp(v, -1, 1), body = four ? 0.9 * (1 - 0.22 * wide * wide + 0.24 * wide * (tx - ty) * 0.707) : 1;
        // (a turn of a knot goes down at both its sides: it looks outward there, and is darker)
        const down = flat?.solid ? smooth(0, 1, 1 - (ppm * Math.min(sm, total - sm)) / (1.05 * r)) : 0, under = 1 - 0.26 * down;
        for (let j = 0; j < 3; j++) cv.col[3 * i + j] = lerp(cv.col[3 * i + j], (four ? colour[j] ** 1.12 : colour[j]) * tone * body * under, k0);
        cv.a[i] = Math.max(prev, cov);
        cv.top[i] = h;
        cv.bot[i] = flat?.solid ? 0 : lift + (hh / ppm) * (1 - round) * 0.5;
        cv.op[i] = Math.max(cv.op[i], cov);
        cv.occ[i] = four ? 0.76 + 0.24 * smooth(0, 0.9, ply) : soft ? 0.6 + 0.4 * Math.pow(ridge, 0.6) * (0.4 + 0.6 * round) : cotton ? 0.68 + 0.32 * Math.pow(ridge, 0.5) * (0.5 + 0.5 * round) : 0.66 + 0.34 * Math.pow(ridge, 0.5) * (0.5 + 0.5 * round);
        cv.gloss[i] = soft || cotton ? 0 : 0.06;
        cv.rough[i] = soft || cotton ? 0.9 : 0.7;
        cv.wrap[i] = four ? 0.55 : soft ? 0.72 : 0.45;
        // across the strand, plus the ply groove's slope along it
        const ac = clamp(v, -1, 1) * (soft ? 0.72 : 0.85);
        const al = -Math.cos(ph) * Math.sign(Math.sin(ph)) * (1 - ridge * 0.6) * (soft ? 0.34 : 0.3);
        let nx = ty * ac + tx * al, ny = -tx * ac + ty * al;
        if (four) {
          // (away from the middle of the ply it is in, along the way the plies are stacked)
          const ga = 1 / (1.05 * it.sizeMm), gc = 2 / (Math.PI * (rr / ppm)), g = Math.hypot(ga, gc), lean = ((2 * u - 1) * 0.48 * round * smooth(0, 0.6, ply)) / g;
          nx = ty * ac + lean * (ga * tx + gc * ty);
          ny = -tx * ac + lean * (ga * ty - gc * tx);
        }
        if (down) { const way = (sm < total / 2 ? -1 : 1) * 1.1 * down; nx += way * tx; ny += way * ty; }
        const nz = Math.max(0.3, round);
        const k = 1 / Math.hypot(nx, ny, nz);
        cv.nx[i] = nx * k;
        cv.ny[i] = ny * k;
        cv.nz[i] = nz * k;
        cv.sx[i] = nx * k;
        cv.sy[i] = ny * k;
      }
  }
  };
  // a master ties each end off in a small bow
  const bows = tiesBows(slop, total);
  strand(laid, x0, y0, total, liftAt, 1, rest, tied ? [true, true] : undefined);
  if (rest) underItself(cv, laid.filter((_, i) => rest.lift[i] > 0.4 * it.sizeMm).map(([x, y]): [number, number] => [x - x0, y - y0]), r, r / ppm);
  // (with a real knot, knot.ts)
  if (tied)
    for (const [e, { end, all }] of tied.entries()) {
      for (const [k, l] of (lines ? all : [...all.slice(0, 2), ...fromAbove(all[2], 0.5)]).entries()) strand(l.pts.map(([x, y]) => [x * ppm - x0, y * ppm - y0]), 0, 0, (l.pts.length - 1) * 0.5, (s) => restAt(l.lift, s), l.thin, l, l.shut, 1e4 * (5 * e + k + 1));
      if (!lines) underItself(cv, [[end[0] - x0, end[1] - y0]], r, r / ppm, true);
    }
  else if (bows)
    for (const [end, prev] of [[laid[0], laid[Math.min(6, laid.length - 1)]], [laid[laid.length - 1], laid[Math.max(0, laid.length - 7)]]] as const) {
      const d = Math.hypot(end[0] - prev[0], end[1] - prev[1]) || 1;
      const dx = (end[0] - prev[0]) / d, dy = (end[1] - prev[1]) / d;
      const ex = end[0] - x0, ey = end[1] - y0;
      const L = it.sizeMm * 2.3 * ppm;
      const at = (along: number, across: number): [number, number] => [ex + dx * along - dy * across, ey + dy * along + dx * across];
      const curve = (f: (u: number) => [number, number], lenMm: number, high: number, thin: number) => {
        const n = Math.max(8, Math.round(lenMm / 0.5));
        strand(Array.from({ length: n + 1 }, (_, i) => f(i / n)), 0, 0, n * 0.5, () => high, thin);
      };
      for (const side of [-1, 1]) {
        curve((u) => at(L * 0.45 * Math.sin(2 * Math.PI * u) * side, side * L * Math.sin(Math.PI * u)), it.sizeMm * 6, it.sizeMm * 0.35, 0.72);
        curve((u) => at(L * (0.25 + 0.95 * u), side * L * (0.15 + 0.55 * u * u)), it.sizeMm * 3, 0.1, 0.62);
      }
      // the knot in the middle
      curve((u) => at(Math.cos(2 * Math.PI * u) * r * 0.75, Math.sin(2 * Math.PI * u) * r * 0.9), it.sizeMm * 3, it.sizeMm * 0.7, 0.85);
    }
  if (lines) return cv.sprite(true);
  const newWool = soft && it.v === 2;
  // the halo of loose fibres, and the frayed ends
  const hair = (rand: () => number, px: number, py: number, dir: number, lenMm: number, h: number, alpha: number, wide: number, curl = 1.1, bow = 0, casts = 0.5) => {
    const pts = [px, py];
    let a = dir;
    for (let k = 0; k < 7; k++) {
      a += (rand() - 0.5) * curl - bow;
      px += Math.cos(a) * (lenMm / 7) * ppm;
      py += Math.sin(a) * (lenMm / 7) * ppm;
      pts.push(px, py);
    }
    const tone = (newWool || cotton ? 0.82 : 0.9) + rand() * 0.35, lighter = newWool || cotton ? 0.01 : 0.04;
    stroke(cv, pts, wide, (i, cov) => {
      if (cv.a[i] > 0.95 && (Math.imul(i, 2654435761 | 0) >>> 0) > 0.3 * 4294967296) return;
      const flat = cv.a[i] < 0.3;
      cv.put(i, cov * alpha, [colour[0] * tone + lighter, colour[1] * tone + lighter, colour[2] * tone + lighter], h, { gloss: 0, rough: 0.8, occ: 0.95, wrap: 0.7, op: casts });
      if (flat) {
        cv.nx[i] = 0;
        cv.ny[i] = 0;
        cv.nz[i] = 1;
      }
    });
  };
  // (its plies part a little where it was cut)
  if (newWool && !bows)
    for (const [end, prev, which] of [[laid[0], laid[Math.min(5, laid.length - 1)], 0], [laid[laid.length - 1], laid[Math.max(0, laid.length - 6)], 1]] as const) {
      const d = Math.hypot(end[0] - prev[0], end[1] - prev[1]) || 1, dx = (end[0] - prev[0]) / d, dy = (end[1] - prev[1]) / d;
      const rand = own(it.seed + 2, which, 0);
      // (four soft tufts, one a ply, each a bunch of fine fibres going much the same way)
      for (let q = 0; q < 4; q++) {
        const way = Math.atan2(dy, dx) + (q - 1.5) * 0.28 + (rand() - 0.5) * 0.3, long = it.sizeMm * (0.45 + 0.65 * rand()), across = (q - 1.5) * r * 0.34;
        for (let k = 0; k < 16; k++) hair(rand, end[0] - x0 - dy * (across + (rand() - 0.5) * r * 0.25) - dx * r * 0.6, end[1] - y0 + dx * (across + (rand() - 0.5) * r * 0.25) - dy * r * 0.6, way + (rand() - 0.5) * 0.35, long * (0.6 + 0.6 * rand()) + 0.3, (r / ppm) * (0.2 + 0.4 * rand()), 0.25 + rand() * 0.25, 0.8 + rand() * 0.7, 1.3, 0, 0.1);
      }
    }
  // (new yarn is furrier; a yarn of 1.0.0 stays as it was)
  const perSample = newWool || cotton ? 0 : soft ? 17 : 9;
  // (cotton: a short fur that leans along the string and is thick here and thin there, a few single fibres over the twist, and where it
  // was cut the three plies come undone)
  if (cotton) {
    for (let s = 0; s < laid.length - 1; s++) {
      const gather = Math.max(0, 0.6 + 0.8 * noise(s * 0.5 / 1.7, 1.5, it.seed + 29));
      for (let k = 0; k < 14; k++) {
        const rand = own(it.seed, s, k);
        if (rand() > gather) continue;
        const t = rand(), dx = laid[s + 1][0] - laid[s][0], dy = laid[s + 1][1] - laid[s][1], l = Math.hypot(dx, dy) || 1;
        const side = rand() < 0.5 ? -1 : 1, back = rand() < 0.5 ? Math.PI : 0, over = k === 0 && rand() < 0.5;
        const at = side * r * (over ? 0.7 * rand() : 0.8 + 0.2 * rand()), px = laid[s][0] - x0 + dx * t - (dy / l) * at, py = laid[s][1] - y0 + dy * t + (dx / l) * at;
        const out = side * (back ? -1 : 1) * (over ? -(0.6 + 0.8 * rand()) : 0.2 + rand() * 0.9);
        hair(rand, px, py, Math.atan2(dy, dx) + back + out, over ? 0.8 + rand() * 1.4 : 0.15 + rand() ** 2 * 0.9, liftAt(s * 0.5) + (r / ppm) * (over ? 1.8 : 0.5 + rand()), 0.25 + rand() * 0.4, 0.45 + rand() * 0.4, 0.7, 0, 0.08);
      }
    }
    if (!bows)
      for (const [end, prev, which] of [[laid[0], laid[Math.min(5, laid.length - 1)], 0], [laid[laid.length - 1], laid[Math.max(0, laid.length - 6)], 1]] as const) {
        const d = Math.hypot(end[0] - prev[0], end[1] - prev[1]) || 1, dx = (end[0] - prev[0]) / d, dy = (end[1] - prev[1]) / d;
        const rand = own(it.seed + 2, which, 0);
        for (let q = 0; q < 3; q++) {
          const way = Math.atan2(dy, dx) + (q - 1) * 0.4 + (rand() - 0.5) * 0.4, long = it.sizeMm * (0.5 + rand()), across = (q - 1) * r * 0.45;
          for (let k = 0; k < 9; k++) hair(rand, end[0] - x0 - dy * across - dx * r * 0.5, end[1] - y0 + dx * across - dy * r * 0.5, way + (rand() - 0.5) * 0.6, long * (0.4 + 0.8 * rand()) + 0.2, (r / ppm) * (0.3 + rand() * 0.6), 0.4 + rand() * 0.4, 0.6 + rand() * 0.6, 0.9, 0, 0.1);
        }
      }
  }
  // (fine fibres that leave the ply on the slant it runs at, bow off and come back to it; a few wander)
  if (newWool)
    for (let s = 0; s < laid.length - 1; s++)
      for (let k = 0; k < 22; k++) {
        const rand = own(it.seed, s, k);
        const t = rand(), dx = laid[s + 1][0] - laid[s][0], dy = laid[s + 1][1] - laid[s][1], l = Math.hypot(dx, dy) || 1;
        const off = rand() * 2 - 1, side = off < 0 ? -1 : 1, back = rand() < 0.5 ? Math.PI : 0, wander = k === 0;
        const at = off * r * 1.05, px = laid[s][0] - x0 + dx * t - (dy / l) * at, py = laid[s][1] - y0 + dy * t + (dx / l) * at;
        // (along the ply at this place, turned outward)
        const lie = Math.atan2(dy, dx) - Math.atan(0.75 * Math.sqrt(1 - off * off)) + back;
        const away = side * (back ? -1 : 1), out = (0.35 + 0.8 * rand()) * Math.abs(off) + 0.15;
        const len = wander ? 1.8 + rand() * 2 : 0.7 + rand() ** 2 * 1.4;
        hair(rand, px, py, lie + away * out, len, liftAt(s * 0.5) + (r / ppm) * (0.2 + rand() * 0.5), 0.2 + rand() * 0.32, 0.5 + rand() * 0.35, wander ? 1.5 : 0.5, away * out * (wander ? 0.1 : 0.24), 0.08);
      }
  for (let s = 0; s < laid.length - 1; s++) {
    for (let k = 0; k < perSample; k++) {
      const rand = own(it.seed, s, k);
      const t = rand();
      const dx = laid[s + 1][0] - laid[s][0], dy = laid[s + 1][1] - laid[s][1];
      const dir = Math.atan2(dy, dx) + (rand() < 0.5 ? 1 : -1) * (0.3 + rand() * 1.2);
      const px = laid[s][0] - x0 + dx * t + Math.cos(dir) * r * 0.75, py = laid[s][1] - y0 + dy * t + Math.sin(dir) * r * 0.75;
      const len = soft ? 0.3 + rand() ** 3 * 2.4 : 0.35 + rand() ** 3 * 1.6;
      hair(rand, px, py, dir, len, liftAt(s * 0.5) + (r / ppm) * (0.5 + rand()), soft ? 0.14 + rand() * 0.34 : 0.25 + rand() * 0.45, soft ? 0.5 + rand() * 0.6 : 0.6 + rand() * 0.5, soft ? 1.7 : 1.1);
    }
  }
  for (const [end, prev] of bows || newWool || cotton ? [] : ([[laid[0], laid[Math.min(3, laid.length - 1)]], [laid[laid.length - 1], laid[Math.max(0, laid.length - 4)]]] as const)) {
    const dir = Math.atan2(end[1] - prev[1], end[0] - prev[0]);
    for (let k = 0; k < (soft ? 22 : 9) + slop * 14; k++) {
      const rand = own(it.seed + 1, end === laid[0] ? 0 : 1, k);
      hair(rand, end[0] - x0 + (rand() - 0.5) * r, end[1] - y0 + (rand() - 0.5) * r, dir + (rand() - 0.5) * (0.7 + slop * 1.4), 0.8 + rand() * (1.4 + slop * 3), (r / ppm) * (0.5 + rand()), soft ? 0.55 : 0.75, 0.9 + (rand() * r * 0.14) / fine);
    }
  }
  return cv.sprite(true);
}

/* ------------------------------------------------------------------ cotton wool */

function cotton(it: CraftSpec, ppm: number, fine: number): Sprite {
  const rand = rng(it.seed);
  const slop = 1 - it.skill;
  const W = it.sizeMm;
  // puffs (mm around the origin): a tuft, or a drift along a drawn line
  const puffs: { x: number; y: number; r: number; h: number }[] = [];
  const at = (x: number, y: number, rr: number) => puffs.push({ x, y, r: rr, h: Math.min(8, rr * (0.7 + rand() * 0.55)) });
  if (it.path && it.path.length > 1) {
    const line = resample(it.path, ppm, W * 0.2);
    line.forEach((p, i) => {
      const end = 0.65 + 0.35 * Math.sin((Math.PI * (i + 0.5)) / line.length);
      at(p[0] / ppm + (rand() - 0.5) * W * (0.1 + 0.3 * slop), p[1] / ppm + (rand() - 0.5) * W * (0.1 + 0.35 * slop), W * 0.22 * end * (1 + (rand() - 0.5) * (0.4 + slop)));
    });
  } else {
    at(0, 0, W * 0.27);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * 6.283 + rand() * 0.8;
      const d = W * (0.19 + rand() * (0.1 + 0.16 * slop));
      at(Math.cos(a) * d, Math.sin(a) * d * 0.75, W * (0.12 + rand() * (0.08 + 0.06 * slop)));
    }
  }
  // at Daycare tufts end up stuck where they should not be
  if (slop > 0.84) {
    const main = puffs.length;
    for (let k = 0; k < 3; k++) {
      const from = puffs[Math.floor(rand() * main)];
      const a = rand() * 6.283;
      const d = W * (0.55 + rand() * 0.4);
      at(from.x + Math.cos(a) * d, from.y - Math.abs(Math.sin(a)) * d * (k ? 1 : -1), W * (0.055 + rand() * 0.06));
    }
  }
  const stray = 9 + slop * 5;
  const minX = Math.min(...puffs.map((p) => p.x - p.r)) - stray, maxX = Math.max(...puffs.map((p) => p.x + p.r)) + stray;
  const minY = Math.min(...puffs.map((p) => p.y - p.r)) - stray, maxY = Math.max(...puffs.map((p) => p.y + p.r)) + stray;
  const x0 = Math.floor(minX * ppm), y0 = Math.floor(minY * ppm);
  const cv = new Canvas(x0, y0, Math.ceil((maxX - minX) * ppm), Math.ceil((maxY - minY) * ppm), ppm);
  cv.fine = fine;
  const ox = -x0 / ppm, oy = -y0 / ppm;
  // the soft volume: rounded puffs with a lumpy, torn outline
  const vol = new Float32Array(cv.n);
  const body = new Float32Array(cv.n);
  for (let y = 0; y < cv.h; y++)
    for (let x = 0; x < cv.w; x++) {
      const i = y * cv.w + x;
      const mx = x / ppm - ox, my = y / ppm - oy;
      const n1 = noise(mx / 1.1, my / 1.1, it.seed + 1) * 0.8;
      const wx = mx + noise(mx / 3.4, my / 3.4, it.seed) * 2.1 + n1;
      const wy = my + noise(mx / 3.4, my / 3.4, it.seed + 2) * 2.1 + noise(mx / 1.1, my / 1.1, it.seed + 3) * 0.8;
      let h = 0, d = 0;
      for (const p of puffs) {
        const ux = wx - p.x, uy = wy - p.y, pr = p.r * 1.12;
        const q2 = (ux * ux + uy * uy) / (pr * pr);
        if (q2 >= 1) continue;
        const q = Math.sqrt(q2);
        h = Math.max(h, p.h * Math.sqrt(1 - q * q));
        d = Math.max(d, 1 - smooth(0.35, 1, q));
      }
      const lumps = 1 + 0.22 * noise(mx / 4.2, my / 4.2, it.seed + 4) + 0.025 * noise(mx / 1.4, my / 1.4, it.seed + 5);
      vol[i] = h * lumps;
      body[i] = d;
    }
  // glue that shows beside the wool where too much was put down
  glueSquish(cv, ox * ppm, oy * ppm, W * ppm * 0.3, slop, it.seed + 90);
  // the dense heart: thinner outwards and in patches, so the card shows through like through real wool
  for (let i = 0; i < cv.n; i++) {
    if (body[i] <= 0) continue;
    const x = x0 + (i % cv.w) + 0.5, y = y0 + ((i / cv.w) | 0) + 0.5;
    const patch = noise(x / ppm / 3.4, y / ppm / 3.4, it.seed + 6) * 0.7 + noise(x / ppm / 1.2, y / ppm / 1.2, it.seed + 16) * 0.3;
    const a = clamp(Math.pow(body[i], 1.15) * (1.34 + 0.08 * patch));
    const m = 0.02 * noise(x / ppm / 0.5, y / ppm / 0.5, it.seed + 7);
    cv.put(i, a, [0.975 + m, 0.972 + m, 0.965 + m], vol[i] * 0.9, { gloss: 0, rough: 0.9, occ: 0.98, wrap: 1, op: 0.78 });
  }
  // fibres, from the bottom of the wool to its top: they are what makes it read as wool
  const area = puffs.reduce((s, p) => s + p.r * p.r * Math.PI, 0);
  const nf = Math.min(22000, Math.round(area * 17));
  for (let k = 0; k < nf; k++) {
    const layer = (k + 0.5) / nf;
    const p = puffs[Math.floor(rand() * puffs.length)];
    const a0 = rand() * 6.283;
    const escape = rand() < 0.045 + slop * 0.04;
    const d = Math.sqrt(rand()) * p.r * (escape ? 1.15 : 1.02);
    let x = (ox + p.x + Math.cos(a0) * d) * ppm, y = (oy + p.y + Math.sin(a0) * d) * ppm;
    let dir = escape ? a0 + (rand() - 0.5) * 1.8 : a0 + 1.57 + (rand() - 0.5) * 2.6;
    const curl = (rand() - 0.5) * 1.3;
    const len = (escape ? 1.5 + rand() * (2.6 + slop * 2) : 1 + rand() * 2.8) * ppm;
    const pts = [x, y];
    for (let s = 0; s < 8; s++) {
      dir += curl * 0.55 + (rand() - 0.5) * 0.8;
      x += (Math.cos(dir) * len) / 8;
      y += (Math.sin(dir) * len) / 8;
      pts.push(x, y);
    }
    // dull strands lie between bright ones
    const tone = (rand() < 0.2 ? 0.92 : 0.96) + 0.03 * layer + rand() * 0.02;
    const col: Rgb = [tone, tone * 0.995, tone * 0.98];
    const alpha = escape ? 0.26 + rand() * 0.3 : 0.13 + rand() * 0.2;
    stroke(cv, pts, escape ? 0.55 : 0.55 + rand() * 0.8, (i, cov) => {
      const h = vol[i] * (0.55 + 0.5 * layer) + 0.25;
      cv.put(i, cov * alpha, col, h, { gloss: 0, rough: 0.9, occ: 0.9 + 0.1 * layer, wrap: 1, op: 0.32 });
    });
  }
  // long wisps drawn out of the tuft: they are what keeps the edge airy
  const wisps = Math.round(area * 0.22);
  for (let k = 0; k < wisps; k++) {
    const p = puffs[Math.floor(rand() * puffs.length)];
    const a0 = rand() * 6.283;
    let x = (ox + p.x + Math.cos(a0) * p.r * 0.8) * ppm, y = (oy + p.y + Math.sin(a0) * p.r * 0.8) * ppm;
    let dir = a0 + (rand() - 0.5) * 1.8;
    const step = ((3 + rand() * (4 + slop * 3)) * ppm) / 10;
    const pts = [x, y];
    for (let s = 0; s < 10; s++) {
      dir += (rand() - 0.5) * 0.8;
      x += Math.cos(dir) * step;
      y += Math.sin(dir) * step;
      pts.push(x, y);
    }
    const tone = 0.9 + rand() * 0.08;
    const alpha = 0.1 + rand() * 0.2;
    stroke(cv, pts, 0.6 + rand() * 0.5, (i, cov, t) => cv.put(i, cov * alpha * (1 - 0.6 * t), [tone, tone * 0.995, tone * 0.98], vol[i] * 0.6 + 0.3, { gloss: 0, rough: 0.9, occ: 0.95, wrap: 1, op: 0.3 }));
  }
  // normals: the broad volume only (single fibres would glitter)
  const soft = Math.max(2, Math.round(0.7 * ppm));
  const smoothVol = boxBlur(boxBlur(vol, cv.w, cv.h, soft), cv.w, cv.h, soft);
  cv.normals(1, 1.55, smoothVol);
  // crevices between puffs, and the side away from the lamps, sit in the wool's own shade
  const wide = Math.max(4, Math.round(2.6 * ppm));
  const broad = boxBlur(boxBlur(vol, cv.w, cv.h, wide), cv.w, cv.h, wide);
  const off = Math.round(1.6 * ppm);
  for (let y = 0; y < cv.h; y++)
    for (let x = 0; x < cv.w; x++) {
      const i = y * cv.w + x;
      const crevice = clamp((broad[i] - vol[i]) / 1.3) * body[i];
      // (the card's main light comes from the upper left)
      const up = smoothVol[clamp(y - off, 0, cv.h - 1) * cv.w + clamp(x - off, 0, cv.w - 1)];
      const behind = clamp((up - smoothVol[i]) / 2.2);
      cv.occ[i] = clamp(cv.occ[i] * (1 - 0.22 * crevice - 0.25 * behind) + 0.06 * clamp((vol[i] - broad[i]) / 1.4));
      cv.bot[i] = 0;
    }
  return cv.sprite(false);
}

/* ------------------------------------------------------------------ split pin */

/**
 * The head of a split pin (brass paper fastener): a thin round plate, nearly flat, with its rim pressed down on the paper. No holes and
 * no thread; the two legs go through the paper and lie folded out behind it.
 */
function pin(it: CraftSpec, ppm: number): Sprite {
  const R = (it.sizeMm / 2) * ppm;
  const slop = 1 - it.skill;
  const S = 2 * (Math.ceil(R) + 4);
  const cv = new Canvas(-S / 2, -S / 2, S, S, ppm);
  const rand = rng(it.seed);
  const base = hexRgb(it.color);
  const T = it.sizeMm * 0.13;
  // pushed in askew: one side of the head stands off the paper
  const tilt = slop * slop * 0.35 * (0.4 + rand() * 0.6);
  const ta = rand() * 6.283;
  const grain = rand() * 6.283;
  const relief = new Float32Array(cv.n);
  for (let y = 0; y < cv.h; y++)
    for (let x = 0; x < cv.w; x++) {
      const i = y * cv.w + x;
      const px = (x + 0.5 - S / 2) / R;
      const py = (y + 0.5 - S / 2) / R;
      const q = Math.hypot(px, py);
      const cov = clamp((1 - q) * R + 0.5);
      if (cov <= 0) continue;
      const r = Math.min(q, 1);
      // a shallow dome, steep only at the rolled rim
      const h = T * (0.86 + 0.14 * (1 - r * r)) * Math.sqrt(1 - smooth(0.86, 1.02, r) ** 2);
      const lean = (px * Math.cos(ta) + py * Math.sin(ta) + 1) * tilt * 0.5;
      relief[i] = h + lean;
      // metal shows the room: light above left, a dark band where it turns away, a thin bright line on the far rim
      const up = -px * 0.62 - py * 0.78;
      const brush = noise((px * Math.cos(grain) + py * Math.sin(grain)) * 22, (py * Math.cos(grain) - px * Math.sin(grain)) * 1.6, it.seed) * 0.05;
      const rim = smooth(0.84, 0.93, r);
      const shine = 1 + 0.13 * up * (1 - rim) + rim * (0.42 * smooth(0.1, 0.8, up) - 0.34 * smooth(-0.2, 0.7, -up)) + 0.1 * smooth(0.76, 0.84, r) * (1 - rim) + brush;
      // one broad soft sheen across the plate, as on a coin
      const spot = Math.exp(-((px * 0.78 - py * 0.62 + 0.12) ** 2) * 9) * 0.13 * (1 - rim);
      const c: Rgb = [base[0] * shine + spot, base[1] * shine + spot * 0.93, base[2] * shine + spot * 0.7];
      cv.put(i, cov, c, h + lean, { gloss: 0.75, rough: 0.22, bot: lean, occ: 1, op: 1 });
      cv.top[i] = h + lean;
    }
  cv.normals(1, 0.45, skirt(relief, cv.w, cv.h));
  return cv.sprite(false);
}

/** `fine` below 1: a coarse first look, at that fraction of the px per mm of the full build. */
export function buildSprite(it: CraftSpec, pxPerMm: number, fine = 1): Sprite {
  switch (it.kind) {
    case 'button':
      return button(it, pxPerMm);
    case 'eyes':
      return eyes(it, pxPerMm);
    case 'yarn':
      if (it.handle) return handleSprite(it, it.handle, pxPerMm, fine);
      return it.rests ? { ...yarn(it, pxPerMm, fine), lines: yarnLines(it, pxPerMm) } : yarn(it, pxPerMm, fine);
    case 'cotton':
      return it.cottonV === 2 ? cottonSprite(it, pxPerMm, fine, glueSquish) : cotton(it, pxPerMm, fine);
    case 'pin':
      return pin(it, pxPerMm);
    case 'gold':
      return it.mend ? mendSprite(it, pxPerMm) : goldSprite(it, pxPerMm);
    case 'post':
      return postSprite(it, pxPerMm);
    case 'pins':
      return pinSprite(it.holes ?? [], pxPerMm);
    case 'pompom':
      return pomSprite(it, pxPerMm, fine, glueSquish);
    case 'thread':
      return threadSprite(
        { strokes: it.strokes ?? [], stitch: it.stitch ?? 'back', color: it.color, sizeMm: it.sizeMm, skill: it.skill, seed: it.seed, len: it.len ?? STITCH_MM, room: it.room ?? 40, seam: it.seam, show: it.show, ...(it.v === 2 ? { v: 2 as const } : {}), ...(it.holeV === 2 ? { holeV: 2 as const } : {}), ...(it.fitV === 1 ? { fitV: 1 as const } : {}) },
        pxPerMm,
        fine,
      );
  }
}
