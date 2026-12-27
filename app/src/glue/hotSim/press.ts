/**
 * A piece of card pressed onto hot glue: the step AFTER the glue was laid, whichever solver laid it.
 *
 * In: the glue of a group as thickness per cell on level paper, and where the piece is. Out: the glue after the press
 * (thin and wide under the piece, a roll along the rim where it was squeezed out, some up on the piece where there was
 * too much), and how the piece came to rest: its height and its tilt.
 *
 * The slow, good one. The piece is a stiff plate that a hand pushes down with a few newtons at one point. Where glue
 * touches the plate it is a Reynolds squeeze film: pressure p with div(g^3 / (12 mu) grad p) = dg/dt, zero where the
 * glue is free. The plate's three speeds (down, and tipping about two axes) follow from the balance of the hand's
 * force and its moments against the glue's, so a bead under one side holds that side up. Thin glue between two papers
 * cools in a fraction of a second (time goes with thickness squared), its viscosity grows with it, and that is what
 * stops the plate. Glue only moves from cell to cell: the volume is kept exactly.
 *
 * Pure TypeScript: no DOM, no clock, no Math.random; the same input gives the same bytes.
 */

import { CARD, settleFree, type GluedPaper } from './free';
import { markNumbers, recall } from './memo';

export interface PressOptions {
  /** Thickness of the piece (mm). */
  paperMm: number;
  /** How hard it is pressed, 0..1 (0.5 = a normal hand). */
  pressing: number;
  /** LADDER value 0..1: a poor hand presses beside the middle. */
  skill: number;
  seed: number;
  /** The paper the glue lies on, and that of the piece (meet.ts gluedOn). Absent: plain card, as glue saved before had it. */
  on?: GluedPaper;
  piece?: GluedPaper;
}

export interface Pressed {
  /** Glue on the card per cell (mm): under the piece what lies between card and piece, beside it the free glue. */
  thick: Float32Array;
  /** Glue that came up over the edge, lying on the piece (mm). */
  over: Float32Array;
  /** Underside of the piece: z + ax (x - cx) + ay (y - cy), in mm, x and y at cell centres. */
  plate: { z: number; ax: number; ay: number; cx: number; cy: number };
  /** Lowest and highest point of the underside over the piece (mm). */
  gapLow: number;
  gapHigh: number;
  /** mm3: all glue before and after (the same but for rounding), what left from under the piece, what lies on it. */
  volumeIn: number;
  volumeOut: number;
  squeezed: number;
  onTop: number;
  /** The most the hand needed (N), seconds pressed, steps taken. */
  force: number;
  seconds: number;
  steps: number;
}

/** Viscosity of the hot glue as it meets the piece (N s / mm2; 8 Pa s). */
const MU0 = 8e-6;
/** Seconds in which glue 0.3 mm thin between two papers cools by one e-fold of viscosity. */
const COOL = 0.45;
/** No closer than this do two papers come (mm): their fibres. */
const GAP_MIN = 0.03;
/** Seconds a hand holds a piece down. */
const HOLD = 1.6;
/** Slope at which squeezed-out glue stands (rise per run). */
const SLOPE = 1.2;
/** So much higher than the piece's top must the roll stand before it comes over the edge (mm). */
const LIP = 1e9;

function unit(seed: number, n: number): number {
  let x = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(n | 0, 0x85ebca6b)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0;
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39) >>> 0;
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
}

/** Solves a 3 x 3 system (Cramer); the zero vector when it is singular. */
function solve3(m: number[], b: number[]): [number, number, number] {
  const [a, bq, c, d, e, f, g, h, i] = m;
  const det = a * (e * i - f * h) - bq * (d * i - f * g) + c * (d * h - e * g);
  if (!(Math.abs(det) > 1e-30)) return [0, 0, 0];
  return [
    (b[0] * (e * i - f * h) - bq * (b[1] * i - f * b[2]) + c * (b[1] * h - e * b[2])) / det,
    (a * (b[1] * i - f * b[2]) - b[0] * (d * i - f * g) + c * (d * b[2] - b[1] * g)) / det,
    (a * (e * b[2] - b[1] * h) - bq * (d * b[2] - b[1] * g) + b[0] * (d * h - e * g)) / det,
  ];
}

/**
 * Presses the piece that covers the cells where `under` is 1 onto the glue `thick` (w x h cells of `cell` mm, level paper).
 */
export function pressPiece(w: number, h: number, cell: number, thick: Float32Array, under: Uint8Array, o: PressOptions): Pressed {
  // (remembered by all that goes in, memo.ts: a press on glue that is as it was)
  const made = recall(() => `press|${markNumbers(w, h, cell, thick, under, JSON.stringify(o))}`, () => pressPieceAnew(w, h, cell, thick, under, o));
  return { ...made, thick: Float32Array.from(made.thick), over: Float32Array.from(made.over), plate: { ...made.plate } };
}
function pressPieceAnew(w: number, h: number, cell: number, thick: Float32Array, under: Uint8Array, o: PressOptions): Pressed {
  const n = w * h, v = Float32Array.from(thick), over = new Float32Array(n);
  let volumeIn = 0, cx = 0, cy = 0, cells = 0, top = 0;
  for (let k = 0; k < n; k++) {
    volumeIn += v[k];
    if (!under[k]) continue;
    cx += ((k % w) + 0.5) * cell; cy += (Math.floor(k / w) + 0.5) * cell; cells++;
    if (v[k] > top) top = v[k];
  }
  volumeIn *= cell * cell;
  cx /= Math.max(1, cells); cy /= Math.max(1, cells);
  const done = (z: number, ax: number, ay: number, force: number, seconds: number, steps: number, squeezed: number): Pressed => {
    let lo = Infinity, hi = -Infinity, out = 0, onTop = 0;
    for (let k = 0; k < n; k++) {
      out += v[k] + over[k]; onTop += over[k];
      if (!under[k]) continue;
      const g = z + ax * (((k % w) + 0.5) * cell - cx) + ay * ((Math.floor(k / w) + 0.5) * cell - cy);
      if (g < lo) lo = g;
      if (g > hi) hi = g;
    }
    const a = cell * cell;
    return { thick: v, over, plate: { z, ax, ay, cx, cy }, gapLow: cells ? lo : 0, gapHigh: cells ? hi : 0, volumeIn, volumeOut: out * a, squeezed: squeezed * a, onTop: onTop * a, force, seconds, steps };
  };
  if (!cells || top <= GAP_MIN) return done(GAP_MIN, 0, 0, 0, 0, 0, 0);

  // the piece's cells, and where each is from its middle
  const X = new Float32Array(n), Y = new Float32Array(n);
  let r2 = 0;
  for (let k = 0; k < n; k++) {
    X[k] = ((k % w) + 0.5) * cell - cx; Y[k] = (Math.floor(k / w) + 0.5) * cell - cy;
    if (under[k]) r2 += X[k] * X[k] + Y[k] * Y[k];
  }
  r2 = Math.max(1, r2 / cells);
  const hand = Math.max(0, Math.min(1, o.pressing)), skill = Math.max(0, Math.min(1, o.skill));
  const F = 3 + 9 * hand;
  // (a poor hand presses beside the middle)
  const off = 0.45 * (1 - skill) * Math.sqrt(r2), dir = 2 * Math.PI * unit(o.seed, 1);
  const hx = off * Math.cos(dir), hy = off * Math.sin(dir);

  let z = top, ax = 0, ay = 0, t = 0, force = 0, steps = 0, squeezed = 0;
  const gap = new Float32Array(n), full = new Uint8Array(n), cold = new Float32Array(n), mu = new Float32Array(n).fill(MU0);
  const fresh = new Uint8Array(n);
  // pressures for: the excess, and one unit of each of the plate's three speeds
  const P = [new Float32Array(n), new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  const src = new Float32Array(n), diag = new Float32Array(n), cE = new Float32Array(n), cS = new Float32Array(n);
  const r = new Float32Array(n), zv = new Float32Array(n), d = new Float32Array(n), q = new Float32Array(n);
  // the cells the plate touches, in order, and which of their four neighbours it touches too (bits: left, right, up, down):
  // the solver goes through these alone, many times over
  const touching = new Int32Array(n), near4 = new Uint8Array(n);
  let touched = 0;
  const gather = (): void => {
    touched = 0;
    for (let k = 0; k < n; k++) {
      if (!full[k]) continue;
      const i = k % w;
      near4[k] = (i > 0 && full[k - 1] ? 1 : 0) | (i < w - 1 && full[k + 1] ? 2 : 0) | (k >= w && full[k - w] ? 4 : 0) | (k < n - w && full[k + w] ? 8 : 0);
      touching[touched++] = k;
    }
  };
  const A = (p: Float32Array, out: Float32Array): void => {
    for (let t = 0; t < touched; t++) {
      const k = touching[t], near = near4[k];
      let s = diag[k] * p[k];
      if (near & 1) s -= cE[k - 1] * p[k - 1];
      if (near & 2) s -= cE[k] * p[k + 1];
      if (near & 4) s -= cS[k - w] * p[k - w];
      if (near & 8) s -= cS[k] * p[k + w];
      out[k] = s;
    }
  };
  /** Conjugate gradients on the glue that touches the plate, from what `p` holds. */
  const cg = (p: Float32Array, its: number): void => {
    A(p, q);
    let rz = 0, b2 = 0;
    for (let k = 0; k < n; k++) {
      if (!full[k]) { p[k] = 0; continue; }
      r[k] = src[k] - q[k]; zv[k] = r[k] / diag[k]; d[k] = zv[k]; rz += r[k] * zv[k]; b2 += src[k] * src[k];
    }
    if (!(b2 > 0)) { p.fill(0); return; }
    for (let it = 0; it < its && rz > 1e-12 * b2; it++) {
      A(d, q);
      let dq = 0;
      for (let t = 0; t < touched; t++) { const k = touching[t]; dq += d[k] * q[k]; }
      if (!(dq > 0)) break;
      const a = rz / dq;
      let rz2 = 0;
      for (let t = 0; t < touched; t++) {
        const k = touching[t];
        p[k] += a * d[k]; r[k] -= a * q[k]; zv[k] = r[k] / diag[k]; rz2 += r[k] * zv[k];
      }
      const b = rz2 / rz;
      rz = rz2;
      for (let t = 0; t < touched; t++) { const k = touching[t]; d[k] = zv[k] + b * d[k]; }
    }
  };
  /** Squeezed-out glue stands no steeper than SLOPE, and comes over the edge where its roll is higher than the piece. */
  const slump = (passes: number): void => {
    const lim = SLOPE * cell;
    for (let pass = 0; pass < passes; pass++)
      for (let k = 0; k < n; k++) {
        const i = k % w;
        for (let s = 0; s < 2; s++) {
          if (s ? k >= n - w : i >= w - 1) continue;
          const m = s ? k + w : k + 1;
          if (!fresh[k] && !fresh[m]) continue;
          const ku = under[k], mu2 = under[m];
          if (!ku && !mu2) {
            const dv = v[k] - v[m];
            if (dv > lim && fresh[k]) { const x = 0.25 * (dv - lim); v[k] -= x; v[m] += x; fresh[m] = 1; }
            else if (dv < -lim && fresh[m]) { const x = 0.25 * (-dv - lim); v[m] -= x; v[k] += x; fresh[k] = 1; }
          } else if (ku && mu2) {
            // on the piece
            if (!(over[k] > 0) && !(over[m] > 0)) continue;
            const dv = over[k] - over[m];
            if (dv > lim) { const x = 0.25 * (dv - lim); over[k] -= x; over[m] += x; fresh[m] = 1; }
            else if (dv < -lim) { const x = 0.25 * (-dv - lim); over[m] -= x; over[k] += x; fresh[k] = 1; }
          } else {
            // the edge: a free cell beside one of the piece
            const a = ku ? m : k, b = ku ? k : m;
            if (!fresh[a]) continue;
            const up = v[a] - (gap[b] + o.paperMm + over[b]) - LIP;
            if (up > 0) { const x = 0.25 * up; v[a] -= x; over[b] += x; fresh[b] = 1; }
          }
        }
      }
  };

  for (; steps < 700 && t < HOLD; steps++) {
    // where the plate is, which glue touches it and how much is too much
    let count = 0, excess = 0;
    for (let k = 0; k < n; k++) {
      full[k] = 0;
      if (!under[k]) continue;
      gap[k] = z + ax * X[k] + ay * Y[k];
      if (v[k] > 0 && v[k] >= gap[k] - 1e-4) { full[k] = 1; count++; if (v[k] > gap[k]) excess += v[k] - gap[k]; }
    }
    // how easily glue goes from a cell to the one right of it and the one below it (mm5 / (N s))
    for (let k = 0; k < n; k++) {
      cE[k] = cS[k] = 0;
      const i = k % w;
      for (let s = 0; s < 2; s++) {
        if (s ? k >= n - w : i >= w - 1) continue;
        const m = s ? k + w : k + 1;
        if (!full[k] && !full[m]) continue;
        const g = under[k] && under[m] ? 0.5 * (gap[k] + gap[m]) : under[k] ? gap[k] : gap[m];
        const c = (g * g * g) / (12 * Math.max(mu[k], mu[m]));
        if (s) cS[k] = c; else cE[k] = c;
      }
    }
    let any = 0;
    for (let k = 0; k < n; k++) {
      if (!full[k]) continue;
      const i = k % w;
      diag[k] = (i > 0 ? cE[k - 1] : 0) + cE[k] + (k >= w ? cS[k - w] : 0) + cS[k];
      if (!(diag[k] > 0)) { full[k] = 0; count--; } else any = 1;
    }
    // the plate's speeds from the balance of forces: G u + f0 = hand
    const G = [0, 0, 0, 0, 0, 0, 0, 0, 0], f0 = [0, 0, 0], a2 = cell * cell;
    // (air and the hand's own slowness: never faster than 20 mm/s)
    const air = F / 20;
    G[0] += air; G[4] += air * r2; G[8] += air * r2;
    // (paper on paper: stiff, and stiffer the closer)
    for (let k = 0; k < n; k++) {
      if (!under[k] || gap[k] > GAP_MIN + 0.03) continue;
      const near = Math.max(1e-3, gap[k] - GAP_MIN), b = 2 * (0.01 / near) ** 2 * a2, f = [1, X[k], Y[k]];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) G[3 * i + j] += b * f[i] * f[j];
    }
    const dtGuess = 0.01;
    if (any) {
      gather();
      for (let s = 0; s < 4; s++) {
        if (s === 0 && !(excess > 0)) { P[0].fill(0); continue; }
        for (let k = 0; k < n; k++) src[k] = !full[k] ? 0 : s === 0 ? (Math.max(0, v[k] - gap[k]) / dtGuess) * a2 : s === 1 ? a2 : s === 2 ? X[k] * a2 : Y[k] * a2;
        cg(P[s], 60);
      }
      for (let k = 0; k < n; k++) {
        if (!full[k]) continue;
        const f = [1, X[k], Y[k]];
        for (let i = 0; i < 3; i++) {
          f0[i] += P[0][k] * f[i] * a2;
          for (let j = 0; j < 3; j++) G[3 * i + j] += P[j + 1][k] * f[i] * a2;
        }
      }
    }
    const u = solve3(G, [F - f0[0], F * hx - f0[1], F * hy - f0[2]]);
    // a step in which no point of the plate moves more than 0.012 mm
    let fast = 1e-9;
    for (let k = 0; k < n; k++) if (under[k]) fast = Math.max(fast, Math.abs(u[0] + u[1] * X[k] + u[2] * Y[k]));
    const dt = Math.min(HOLD - t, 0.04, 0.012 / fast);
    // move the glue along the pressure (the excess goes in the time it was reckoned for)
    let push = 0;
    if (any) {
      const p = r;
      for (let k = 0; k < n; k++) {
        p[k] = full[k] ? P[0][k] * (dtGuess / dt) + u[0] * P[1][k] + u[1] * P[2][k] + u[2] * P[3][k] : 0;
        if (full[k]) push += p[k] * a2;
      }
      for (let k = 0; k < n; k++) {
        for (let s = 0; s < 2; s++) {
          const c = s ? cS[k] : cE[k];
          if (!(c > 0)) continue;
          const m = s ? k + w : k + 1;
          let x = (c * (p[k] - p[m]) * dt) / a2;
          const from = x > 0 ? k : m, to = x > 0 ? m : k;
          x = Math.min(Math.abs(x), v[from]);
          if (!(x > 0)) continue;
          v[from] -= x; v[to] += x;
          if (under[from] && !under[to]) { squeezed += x; fresh[to] = 1; } else if (!under[from] && under[to]) squeezed -= x;
        }
      }
    }
    if (push > force) force = Math.min(push, F);
    // the plate comes down and tips
    z -= u[0] * dt; ax -= u[1] * dt; ay -= u[2] * dt;
    let low = Infinity;
    for (let k = 0; k < n; k++) if (under[k]) low = Math.min(low, z + ax * X[k] + ay * Y[k]);
    if (low < GAP_MIN) z += GAP_MIN - low;
    // glue between the papers cools: sooner the thinner it is
    for (let k = 0; k < n; k++) {
      if (!full[k]) continue;
      cold[k] = Math.min(14, cold[k] + dt / (COOL * (Math.max(gap[k], GAP_MIN) / 0.3) ** 2));
      mu[k] = MU0 * Math.exp(cold[k]);
    }
    for (let k = 0; k < n; k++) if (under[k]) gap[k] = z + ax * X[k] + ay * Y[k];
    slump(2);
    t += dt;
    if (fast < 2e-3 && excess * a2 < 1e-3 * volumeIn && steps > 5) { t = Math.min(HOLD, t); break; }
  }
  // what the solve left too high under the piece holds it up: nothing is cut away
  let lift = 0;
  for (let k = 0; k < n; k++) {
    if (!under[k]) continue;
    gap[k] = z + ax * X[k] + ay * Y[k];
    if (v[k] - gap[k] > lift) lift = v[k] - gap[k];
  }
  // (an odd cell higher than its neighbours gives its surplus to them first)
  for (let pass = 0; pass < 40 && lift > 0.003; pass++) {
    lift = 0;
    for (let k = 0; k < n; k++) {
      if (!under[k]) continue;
      const e = v[k] - gap[k];
      if (!(e > 0)) continue;
      const i = k % w, nb = [i > 0 ? k - 1 : -1, i < w - 1 ? k + 1 : -1, k >= w ? k - w : -1, k < n - w ? k + w : -1];
      let room = 0;
      const can = nb.map((m) => (m < 0 ? 0 : under[m] ? Math.max(0, gap[m] - v[m]) : 1e3));
      for (const c of can) room += c;
      if (!(room > 0)) { if (e > lift) lift = e; continue; }
      const give = Math.min(e, room);
      for (let s = 0; s < 4; s++) {
        if (!(can[s] > 0)) continue;
        const x = (give * can[s]) / room, m = nb[s];
        v[m] += x;
        if (!under[m]) { squeezed += x; fresh[m] = 1; }
      }
      v[k] -= give;
      if (e - give > lift) lift = e - give;
    }
  }
  z += Math.max(0, lift);
  for (let k = 0; k < n; k++) if (under[k]) gap[k] = z + ax * X[k] + ay * Y[k];
  slump(12);
  // the glue that came out finds its shape as a liquid: round, at the contact angle, against the paper's side (./free.ts)
  const wall = new Float32Array(n), wetOut = new Uint8Array(n);
  for (let k = 0; k < n; k++) { if (under[k]) wall[k] = gap[k] + o.paperMm; else if (fresh[k] && v[k] > 0) wetOut[k] = 1; }
  settleFree(w, h, cell, v, wetOut, wall, o.seed, o.on ?? { ...CARD, thickMm: o.paperMm }, { ...(o.piece ?? CARD), thickMm: o.paperMm });
  return done(z, ax, ay, force, t, steps, squeezed);
}
