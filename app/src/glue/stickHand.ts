/**
 * Glue stick put on as a hand puts it on (GLU-155: film, streaks and rim as approved; this is where the strokes go and how
 * they begin and end. Pieces made from now on: drawV 8, GlueParams.v 3). The earlier painter (painters.ts) lays straight,
 * parallel, square-ended bands along the piece's axis. A hand goes to and fro across the piece, or round inside its outline;
 * each stroke bends with the wrist, lands with a round, slanted front, gets thinner, overlaps its neighbour or misses a
 * strip. A clumsier hand does all of that more, and goes further past the edge; a perfect one not at all.
 */
import { clamp01, lerp, noise1, noise2, smoothstep } from './noise';
import type { Rng } from '../util/random';
import type { GlueField } from './field';

export interface StickHand {
  amount: number;
  mess: number;
  /** Linear size factor of the piece (messSizeScale). */
  size: number;
  /** Ladder skill of the gluing hand, 0 Daycare .. 1 God-like. */
  skill: number;
}

type P = [number, number];

export interface StickStroke {
  /** Path of the stick's middle, mm. */
  pts: P[];
  /** Half the stick's width, mm. */
  half: number;
  press: number;
  /** Slant of the landing front, -1..1. */
  slant: number;
  /** Length over which it gets thinner at the end, mm. */
  tail: number;
  seed: number;
}

/** A stroke from a to b as a wrist draws it: an arc of `bend` mm at its middle and a slight wander. */
function arc(rng: Rng, a: P, b: P, bend: number, wander: number): P[] {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const n = Math.max(2, Math.ceil(len / 9));
  const seed = rng.int(0, 1 << 30);
  // (the wrist turns faster at one end than the other)
  const skew = rng.range(0.75, 1.35);
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const off = bend * Math.sin(Math.PI * t ** skew) + wander * 2 * (noise1((t * len) / 14, seed) - 0.5);
    out.push([a[0] + dx * t - (dy / len) * off, a[1] + dy * t + (dx / len) * off]);
  }
  return out;
}

/** To and fro across the part of the shape where `sd >= inset`, in direction `theta`. */
function toAndFro(f: GlueField, rng: Rng, theta: number, half: number, over: () => number, spacing: number, clumsy: number, inset: number, short: number): P[][] {
  const c = Math.cos(theta), s = Math.sin(theta);
  const us: number[] = [], vs: number[] = [];
  let vmin = Infinity, vmax = -Infinity;
  for (let j = 0, k = 0; j < f.h; j++) {
    const y = f.Y(j);
    for (let i = 0; i < f.w; i++, k++) {
      if (!f.inside[k] || f.sd[k] < inset) continue;
      const x = f.X(i);
      const v = -x * s + y * c;
      us.push(x * c + y * s);
      vs.push(v);
      if (v < vmin) vmin = v;
      if (v > vmax) vmax = v;
    }
  }
  if (!us.length) return [];
  const lo = new Float32Array(Math.ceil(vmax - vmin) + 1).fill(Infinity);
  const hi = new Float32Array(lo.length).fill(-Infinity);
  for (let i = 0; i < us.length; i++) {
    const b = Math.floor(vs[i] - vmin);
    if (us[i] < lo[b]) lo[b] = us[i];
    if (us[i] > hi[b]) hi[b] = us[i];
  }
  const v0 = vmin + half * short - over(), v1 = vmax - half * short + over();
  const centres: number[] = [];
  if (v1 - v0 < spacing * 0.3) centres.push((vmin + vmax) / 2 + rng.gauss() * clumsy * 2);
  else {
    const n = Math.max(2, Math.round((v1 - v0) / spacing) + 1);
    for (let i = 0; i < n; i++) centres.push(lerp(v0, v1, i / (n - 1)) + rng.gauss() * spacing * (0.04 + 0.2 * clumsy));
  }
  const out: P[][] = [];
  let forward = rng.chance(0.5);
  // the whole to and fro fans a little, and bends the way the wrist turns
  const wrist = rng.chance(0.5) ? 1 : -1;
  const fan = rng.range(-0.3, 0.3) * (0.4 + clumsy);
  let at = 0;
  for (const vc of centres) {
    const turned = centres.length > 1 ? fan * (at++ / (centres.length - 1) - 0.5) : 0;
    let a = Infinity, b = -Infinity;
    // the chord near the middle of the stroke: the ends follow the outline, not the stroke's widest reach
    for (let d = -3; d <= 3; d++) {
      const bin = Math.max(0, Math.min(lo.length - 1, Math.round(vc - vmin) + d));
      if (lo[bin] < a) a = lo[bin];
      if (hi[bin] > b) b = hi[bin];
    }
    if (!isFinite(a)) continue;
    let u0 = a + half * short - over(), u1 = b - half * short + over();
    if (u1 - u0 < 4) {
      const mid = (a + b) / 2;
      u0 = mid - 2;
      u1 = mid + 2;
    }
    if (!forward) [u0, u1] = [u1, u0];
    forward = !forward;
    const tilt = (turned + rng.gauss() * (0.05 + 0.1 * clumsy)) * (u1 - u0);
    const p0: P = [u0 * c - (vc - tilt / 2) * s, u0 * s + (vc - tilt / 2) * c];
    const p1: P = [u1 * c - (vc + tilt / 2) * s, u1 * s + (vc + tilt / 2) * c];
    const len = Math.abs(u1 - u0);
    const bend = wrist * (forward ? 1 : -1) * Math.min(len * 0.2, 11) * rng.range(0.3, 0.7 + 0.5 * clumsy);
    out.push(arc(rng, p0, p1, bend, 0.4 + 2 * clumsy));
  }
  return out;
}

/** Round inside the outline, the stick's edge about `over()` mm past it, in one to three goes. */
function roundTheOutline(f: GlueField, rng: Rng, half: number, over: () => number, clumsy: number): P[][] {
  const step = 3;
  const e = f.mm;
  const out = (x: number, y: number): P => {
    const gx = f.sdAt(x + e, y) - f.sdAt(x - e, y);
    const gy = f.sdAt(x, y + e) - f.sdAt(x, y - e);
    const l = Math.hypot(gx, gy) || 1;
    return [-gx / l, -gy / l];
  };
  let target = Math.max(1, half - over());
  // a cell on that line to start from
  const starts: number[] = [];
  for (let k = 0; k < f.sd.length; k++) if (f.inside[k] && Math.abs(f.sd[k] - target) < e) starts.push(k);
  if (!starts.length) return [];
  const k0 = starts[rng.int(0, starts.length - 1)];
  let x = f.X(k0 % f.w), y = f.Y(Math.floor(k0 / f.w));
  const turn = rng.chance(0.5) ? 1 : -1;
  let edge = 0;
  for (let k = 0; k < f.sd.length; k++) if (f.inside[k] && f.sd[k] < f.mm * 1.01) edge++;
  const total = edge * f.mm * rng.range(0.85, 1.1);
  const all: P[] = [];
  const seed = rng.int(0, 1 << 30);
  for (let s = 0; s <= total; s += step) {
    const n = out(x, y);
    const tx = -n[1] * turn, ty = n[0] * turn;
    x += tx * step;
    y += ty * step;
    // (not on the line at one width from the edge: a hand does not keep that)
    const goal = Math.max(0.5, target + 4 * (noise1(s / 31, seed + 1) - 0.5) * (0.4 + clumsy));
    for (let it = 0; it < 3; it++) {
      const m = out(x, y);
      const d = Math.max(-step, Math.min(step, f.sdAt(x, y) - goal));
      x += m[0] * d;
      y += m[1] * d;
    }
    const m = out(x, y);
    const w = (2 + 4 * clumsy) * (noise1(s / 19, seed) - 0.5);
    // (a shape with notches or thin arms has no such line to go round: to and fro it then)
    if (Math.abs(f.sdAt(x, y) - goal) > 2) return [];
    all.push([x + m[0] * w, y + m[1] * w]);
  }
  // a hand rounds the corners
  for (let pass = 0; pass < 3; pass++) for (let i = 1; i + 1 < all.length; i++) all[i] = [(all[i - 1][0] + 2 * all[i][0] + all[i + 1][0]) / 4, (all[i - 1][1] + 2 * all[i][1] + all[i + 1][1]) / 4];
  const goes = Math.max(1, Math.min(3, Math.round((all.length * step) / 90)));
  const lines: P[][] = [];
  for (let g = 0; g < goes; g++) {
    // (each go starts before the last one ended, or a little after it)
    const a = Math.max(0, Math.floor((g / goes) * all.length) + (g ? rng.int(-3, 1) : 0));
    const b = Math.min(all.length, Math.floor(((g + 1) / goes) * all.length));
    const shift = rng.gauss() * (0.5 + 2 * clumsy);
    const part = all.slice(a, b).filter((_, i, list) => i % 3 === 0 || i === list.length - 1).map(([px, py]): P => {
      const m = out(px, py);
      return [px + m[0] * shift, py + m[1] * shift];
    });
    if (part.length > 1) lines.push(part);
  }
  return lines;
}

/** Where the stick goes on a piece: its strokes, seeded. */
export function stickStrokes(f: GlueField, rng: Rng, h: StickHand): StickStroke[] {
  const A = h.amount, M = h.mess, sz = h.size;
  const clumsy = 1 - clamp01(h.skill);
  let maxSd = 0;
  for (let k = 0; k < f.sd.length; k++) if (f.inside[k] && f.sd[k] > maxSd) maxSd = f.sd[k];
  if (!(maxSd > 0)) return [];
  const along = f.axis;
  const c = Math.cos(along), s = Math.sin(along);
  let vmin = Infinity, vmax = -Infinity, umin = Infinity, umax = -Infinity, mx = 0, my = 0, n = 0;
  for (let j = 0, k = 0; j < f.h; j++) {
    const y = f.Y(j);
    for (let i = 0; i < f.w; i++, k++) {
      if (!f.inside[k]) continue;
      const x = f.X(i);
      const u = x * c + y * s, v = -x * s + y * c;
      if (u < umin) umin = u;
      if (u > umax) umax = u;
      if (v < vmin) vmin = v;
      if (v > vmax) vmax = v;
      mx += x;
      my += y;
      n++;
    }
  }
  const across = vmax - vmin;
  const width = Math.min(rng.range(15, 20), Math.max(5, across * 1.05 + 1 + M * 5 * sz));
  const half = width / 2;
  // how far the stick's edge goes past the piece's edge, or stops short of it
  const over = (): number => Math.min(10, M * rng.range(1, 11) + clumsy * 0.8 + rng.range(-1.5, 0.5) * (1 - A)) * sz;
  const spacing = width * lerp(0.86, 0.6, A);
  // where a stroke's middle stops, in half widths from the far side of the piece: further in where the film past the edge shows
  const short = lerp(0.45, 0.8, smoothstep(0, 0.4, M));
  let lines: P[][];
  if (across < 9) {
    // a narrow piece: one short swipe along it
    const cx = mx / n, cy = my / n, r = Math.max(2, ((umax - umin) / 2) * 0.8);
    const th = along + rng.gauss() * (0.1 + 0.4 * clumsy);
    lines = [arc(rng, [cx - Math.cos(th) * r, cy - Math.sin(th) * r], [cx + Math.cos(th) * r, cy + Math.sin(th) * r], rng.gauss() * r * 0.15, clumsy)];
  } else {
    const round = maxSd > width * 0.85 && rng.chance(0.45) ? roundTheOutline(f, rng, half, over, clumsy) : [];
    if (round.length) {
    lines = round;
    // and to and fro over the middle
    const th = along + rng.range(0.6, 2.5);
    lines.push(...toAndFro(f, rng, th, half, () => 0, spacing, clumsy, width * 0.6, 0.45));
    } else {
    // across the piece, never upright or level with it
    const slant = (rng.chance(0.5) ? 1 : -1) * rng.range(0.25, 0.7);
    lines = toAndFro(f, rng, along + Math.PI / 2 + slant, half, over, spacing, clumsy, 0, short);
    // a lot of glue, and a clumsy hand, go over a place again
    if (A > 0.6 && rng.chance((A - 0.4) * (0.4 + clumsy))) {
      const again = toAndFro(f, rng, along + rng.gauss() * 0.5, half, over, spacing * 2.2, clumsy, 0, short);
      lines.push(...again);
    }
    }
  }
  // no further past the edge than a hand strays: what goes further is brought back (the map also ends there, and a stroke cut
  // off by its end would be square again)
  const past = 0.5 + 12 * M * sz;
  const e = f.mm;
  const back = ([x, y]: P): P => {
    for (let it = 0; it < 4; it++) {
      const lack = half - past - f.sdAt(x, y);
      if (lack <= 0.2) break;
      const gx = f.sdAt(x + e, y) - f.sdAt(x - e, y), gy = f.sdAt(x, y + e) - f.sdAt(x, y - e);
      const l = Math.hypot(gx, gy);
      if (!l) break;
      x += (gx / l) * lack;
      y += (gy / l) * lack;
    }
    return [x, y];
  };
  return lines.map((pts) => ({
    pts: pts.map(back),
    half: half * rng.range(0.9, 1.04),
    press: rng.range(0.72 - 0.12 * clumsy, 1),
    slant: rng.range(-0.8, 0.8),
    tail: rng.range(6, 18),
    seed: rng.int(0, 1 << 30),
  }));
}

/** Lay the strokes into a deposit map, 0..1. */
export function stickDeposit(f: GlueField, strokes: StickStroke[], h: StickHand): Float32Array {
  const n = f.sd.length, mm = f.mm;
  const clumsy = 1 - clamp01(h.skill);
  const dryness = (1 - h.amount) * 0.22;
  const skip = 0.35 + 0.45 * clumsy;
  const dep = new Float32Array(n);
  const dist = new Float32Array(n).fill(Infinity), lus = new Float32Array(n), lvs = new Float32Array(n);
  const seed = strokes[0]?.seed ?? 0;
  const touched: number[] = [];
  for (const L of strokes) {
    const R = L.half * 1.12 + 0.4, R2 = R * R;
    let len = 0;
    for (let i = 0; i + 1 < L.pts.length; i++) len += Math.hypot(L.pts[i + 1][0] - L.pts[i][0], L.pts[i + 1][1] - L.pts[i][1]);
    if (!(len > 0)) continue;
    let s0 = 0;
    for (let q = 0; q + 1 < L.pts.length; q++) {
      const [ax, ay] = L.pts[q], [bx, by] = L.pts[q + 1];
      const sl = Math.hypot(bx - ax, by - ay);
      if (!(sl > 0)) continue;
      const dx = (bx - ax) / sl, dy = (by - ay) / sl;
      const first = q === 0, last = q + 2 === L.pts.length;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - R) / mm - 0.5)), i1 = Math.min(f.w - 1, Math.ceil((Math.max(ax, bx) + R) / mm - 0.5));
      const j0 = Math.max(0, Math.floor((Math.min(ay, by) - R) / mm - 0.5)), j1 = Math.min(f.h - 1, Math.ceil((Math.max(ay, by) + R) / mm - 0.5));
      for (let j = j0; j <= j1; j++) {
        const py = (j + 0.5) * mm - ay;
        // only the strip beside this piece of the path: past its ends the next piece covers (but the stroke's own two ends are round)
        const from = first ? -R : -R * 0.22, to = sl + (last ? R : R * 0.22);
        let xa = -Infinity, xb = Infinity;
        if (dy > 1e-6 || dy < -1e-6) {
          const p = (py * dx - R) / dy, q2 = (py * dx + R) / dy;
          xa = Math.min(p, q2);
          xb = Math.max(p, q2);
        }
        if (dx > 1e-6 || dx < -1e-6) {
          const p = (from - py * dy) / dx, q2 = (to - py * dy) / dx;
          xa = Math.max(xa, Math.min(p, q2));
          xb = Math.min(xb, Math.max(p, q2));
        }
        const r0 = Math.max(i0, Math.floor((ax + xa) / mm - 0.5)), r1 = Math.min(i1, Math.ceil((ax + xb) / mm - 0.5));
        for (let i = r0; i <= r1; i++) {
          const px = (i + 0.5) * mm - ax;
          const t = px * dx + py * dy;
          const tc = t < 0 ? 0 : t > sl ? sl : t;
          const ex = px - dx * tc, ey = py - dy * tc;
          const d2 = ex * ex + ey * ey;
          const k = j * f.w + i;
          if (d2 > R2 || d2 >= dist[k]) continue;
          if (dist[k] === Infinity) touched.push(k);
          dist[k] = d2;
          lus[k] = s0 + (first && t < 0 ? t : last && t > sl ? t : tc);
          lvs[k] = py * dx - px * dy;
        }
      }
      s0 += sl;
    }
    // streak noise on a lattice (0.25 mm across, 2.5 mm along), as the flat swaths had it
    const luStep = 2.5, lvStep = 0.25, lu0 = -R - 1, lv0 = -R - 0.5;
    const nLu = Math.ceil((len + 2 * R + 2) / luStep) + 2, nLv = Math.ceil((2 * R + 1) / lvStep) + 2;
    const st = new Float32Array(nLu * nLv), skips = new Float32Array(nLu * nLv), widths = new Float32Array(nLu);
    for (let u = 0; u < nLu; u++) {
      const lu = lu0 + u * luStep;
      widths[u] = noise1(lu / 11, L.seed + 5) - 0.5;
      for (let v = 0; v < nLv; v++) {
        const lv = lv0 + v * lvStep;
        st[u * nLv + v] = 0.62 * noise2(lv * 1.3 + 11, lu * 0.045, L.seed) + 0.38 * noise2(lv * 3.6 - 7, lu * 0.09, L.seed + 1);
        // places the stick skips, drawn out the way it went: the paper's tooth and a dry side of the stick
        skips[u * nLv + v] = 1 - skip * smoothstep(0.66, 0.84, noise2(lu * 0.055, lv * 0.32, L.seed + 21));
      }
    }
    const tail = Math.min(L.tail, len * 0.6);
    for (const k of touched) {
      const lu = lus[k], lv = lvs[k];
      let d0 = dist[k];
      dist[k] = Infinity;
      if (dep[k] > 0.99) continue;
      d0 = Math.sqrt(d0);
      // the stick stands a little tilted: its front is blunter than a circle, and slanted
      const front = lu + 0.45 * L.slant * lv;
      if (front < 0) d0 = Math.max(d0, Math.sqrt(lv * lv + front * front * 2.56));
      const q = lu > len - tail ? Math.min(1.3, (lu - (len - tail)) / tail) : 0;
      const fu = (lu - lu0) / luStep, fv = (lv - lv0) / lvStep;
      const ui = Math.max(0, Math.min(nLu - 2, Math.floor(fu))), vi = Math.max(0, Math.min(nLv - 2, Math.floor(fv)));
      const tu = clamp01(fu - ui), tv = clamp01(fv - vi);
      // the width comes and goes as the stick tilts, and narrows where it is lifted off
      const half = L.half * (1 + (0.08 + 0.16 * clumsy) * lerp(widths[ui], widths[ui + 1], tu)) * (1 - 0.45 * q * q);
      if (d0 >= half + 0.55) continue;
      // a ragged side
      let e = 1;
      if (d0 > half - 1.45) {
        const rough = d0 + 1.1 * (noise2(((k % f.w) + 0.5) * mm * 0.8, (Math.floor(k / f.w) + 0.5) * mm * 0.8, L.seed + 9) - 0.5);
        if (rough >= half) continue;
        e = smoothstep(half, half - 0.9, rough);
      }
      const o = ui * nLv + vi;
      const sv = lerp(lerp(st[o], st[o + 1], tv), lerp(st[o + nLv], st[o + nLv + 1], tv), tu);
      let d = 0.8 * L.press * e * (0.34 + 0.8 * smoothstep(0.22 + dryness, 0.62 + dryness, sv)) * lerp(skips[o], skips[o + nLv], tu);
      // a little more where the stick lands
      if (lu < 9) d *= 1 + 0.3 * Math.exp(-Math.max(0, lu) / 2);
      if (q > 0) {
        d *= smoothstep(1.15, 0.2, q);
        if (sv < q * 0.8) d *= 0.15;
      }
      dep[k] = 1 - (1 - dep[k]) * (1 - clamp01(d));
    }
    touched.length = 0;
  }
  // a practised hand runs the stick along the edges too, so that no edge or corner is left without (inside the piece only:
  // what is under the paper holds it down and feeds the thin line pressed out at its edge)
  const careful = smoothstep(0, 0.75, h.skill);
  if (careful > 0) {
    for (let k = 0; k < n; k++) {
      if (!f.inside[k] || f.sd[k] > 3) continue;
      const v = careful * (0.12 + 0.45 * noise2((((k % f.w) + 0.5) * mm) / 6, ((Math.floor(k / f.w) + 0.5) * mm) / 6, seed));
      if (v > dep[k]) dep[k] = v;
    }
  }
  return dep;
}
