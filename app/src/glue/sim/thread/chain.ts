/**
 * The glue between the nozzle and the paper as a thick thread in three dimensions.
 *
 * A chain of points; each piece between two points has a fixed VOLUME and a temperature, so it gets thinner when it is
 * stretched and fatter when it is pushed together. Molten glue has no shape to spring back to: it only resists being
 * deformed FAST. Each time step is therefore solved like an elastic rod whose rest shape is the shape of the step before
 * (the idea of "discrete viscous threads", Bergou et al. 2010), with
 *   stretching   force 3 mu A (dl/dt) / l          (Trouton: a thread is three times as stiff as the liquid),
 *   bending      moment 3 mu I (d curvature / dt), the old curvature carried along with the turning thread,
 *   surface tension  pi gamma a along the thread (pulls a hot thin thread back into the blob),
 *   gravity and (tiny) inertia.
 * No twist: it matters little for what lands where. The step is implicit (a banded Newton solve), because the viscous
 * forces are a million times stiffer than the inertia.
 *
 * What touches the paper, or glue lying on it, sticks at once and is handed to the world as landed thread. A thread that is
 * drawn thin cools in a fraction of a second, sets, and stays as a hair. Nothing here is random.
 */
import type { Strand } from '../bench';
import { airCooling, viscosity, type ThreadParams } from './params';

/** fix: 0 free, 1 stuck to the paper or to glue on it, 2 the mouth of the nozzle. */
export interface TNode { x: number; y: number; z: number; vx: number; vy: number; vz: number; fix: number }
export interface TSeg { vol: number; T: number; dead: boolean; pull: number }
/** segs[j] joins nodes[j] and nodes[j + 1]; the nozzle, when the chain hangs from it, is the last node. */
export interface Chain { nodes: TNode[]; segs: TSeg[] }

export interface Nozzle {
  x: number; y: number; z: number;
  /** Direction in which the glue leaves (unit). */
  dx: number; dy: number; dz: number;
  /** Flow (mm3/s). */
  q: number;
}

export interface World {
  /** Top of whatever lies at (x, y): the ground plus the glue on it (mm). */
  surface(x: number, y: number): number;
  /** Nothing is higher than this (mm). */
  ceiling(): number;
  /** 0..1: how molten the glue lying there is (0 on bare paper). */
  hotAt(x: number, y: number): number;
  /** A piece of thread has come to rest. `a` is its radius. */
  land(x0: number, y0: number, x1: number, y1: number, vol: number, T: number, a: number): void;
  /** Glue squeezed out around the nozzle (the thread was fatter than it was long). `area` = volume per mm of travel. */
  dab(x: number, y: number, vol: number, T: number, area: number): void;
  strand(s: Strand, vol: number): void;
  lost(vol: number): void;
  /** The next of a fixed row of numbers in -1..1 (not random: the same every run). */
  jitter(): number;
}

const W = 9;
let band = new Float64Array(0), rhs = new Float64Array(0);
let sL0 = new Float64Array(0), sK = new Float64Array(0), sF = new Float64Array(0), sMuI = new Float64Array(0);
let nKb = new Float64Array(0), nC0 = new Float64Array(0), nT0 = new Float64Array(0), nPred = new Float64Array(0), nM = new Float64Array(0), nOld = new Float64Array(0);

function room(n: number): void {
  if (nM.length >= n + 2) return;
  const k = n + 64;
  band = new Float64Array(3 * k * W); rhs = new Float64Array(3 * k);
  sL0 = new Float64Array(k); sK = new Float64Array(k); sF = new Float64Array(k); sMuI = new Float64Array(k);
  nKb = new Float64Array(k); nC0 = new Float64Array(3 * k); nT0 = new Float64Array(3 * k); nPred = new Float64Array(3 * k); nM = new Float64Array(k); nOld = new Float64Array(3 * k);
}

/** Banded Cholesky, lower band: entry (r, c <= r) at band[r * W + r - c]. Solves in place; the answer is left in `rhs`. */
function solve(N: number): void {
  const kd = W - 1;
  for (let j = 0; j < N; j++) {
    let d = band[j * W];
    const k0 = Math.max(0, j - kd);
    for (let k = k0; k < j; k++) { const l = band[j * W + j - k]; d -= l * l; }
    d = Math.sqrt(d > 1e-12 ? d : 1e-12);
    band[j * W] = d;
    const iMax = Math.min(N - 1, j + kd);
    for (let i = j + 1; i <= iMax; i++) {
      let s = band[i * W + i - j];
      for (let k = Math.max(0, i - kd); k < j; k++) s -= band[i * W + i - k] * band[j * W + j - k];
      band[i * W + i - j] = s / d;
    }
  }
  for (let i = 0; i < N; i++) {
    let s = rhs[i];
    for (let k = Math.max(0, i - kd); k < i; k++) s -= band[i * W + i - k] * rhs[k];
    rhs[i] = s / band[i * W];
  }
  for (let i = N - 1; i >= 0; i--) {
    let s = rhs[i];
    const kMax = Math.min(N - 1, i + kd);
    for (let k = i + 1; k <= kMax; k++) s -= band[k * W + k - i] * rhs[k];
    rhs[i] = s / band[i * W];
  }
}

/** Adds s * I to the block of nodes (a, b), a >= b. */
function addI(a: number, b: number, s: number): void {
  for (let p = 0; p < 3; p++) band[(3 * a + p) * W + 3 * (a - b)] += s;
}

export const segLen = (c: Chain, j: number): number => {
  const a = c.nodes[j], b = c.nodes[j + 1];
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
};
export const segRadius = (c: Chain, j: number): number => Math.sqrt(c.segs[j].vol / (Math.PI * Math.max(1e-6, segLen(c, j))));

/** Radius of the thread at a point: the fatter of the live pieces that meet there. */
function nodeRadius(c: Chain, i: number): number {
  let a = 0;
  if (i > 0 && !c.segs[i - 1].dead) a = Math.max(a, segRadius(c, i - 1));
  if (i < c.segs.length && !c.segs[i].dead) a = Math.max(a, segRadius(c, i));
  return a;
}

/** One time step of one chain. `nz` when its last point is the nozzle. */
export function stepChain(P: ThreadParams, c: Chain, nz: Nozzle | null, world: World, dt: number): void {
  const n = c.nodes.length, m = n - 1;
  if (m < 1) return;
  room(n);
  const N = c.nodes, S = c.segs;
  for (let j = 0; j < m; j++) sL0[j] = Math.max(1e-4, segLen(c, j));
  for (let i = 0; i < n; i++) { nOld[3 * i] = N[i].x; nOld[3 * i + 1] = N[i].y; nOld[3 * i + 2] = N[i].z; }
  if (nz) {
    const top = N[m], s = S[m - 1];
    top.x = nz.x; top.y = nz.y; top.z = nz.z;
    const dv = nz.q * dt;
    s.T = (s.T * s.vol + P.tHot * dv) / (s.vol + dv);
    s.vol += dv;
    sL0[m - 1] += (nz.q / (Math.PI * P.rNozzle * P.rNozzle)) * dt;
  }
  let free = 0;
  for (let i = 0; i < n; i++) if (N[i].fix === 0) free++;
  // what each piece is made of now
  for (let j = 0; j < m; j++) {
    const s = S[j];
    if (s.dead) { sK[j] = 0; sF[j] = 0; sMuI[j] = 0; continue; }
    const A = s.vol / sL0[j], a = Math.sqrt(A / Math.PI), mu = viscosity(P, s.T);
    sK[j] = (3 * mu * A) / (sL0[j] * dt);
    // surface tension; a piece fatter than it is long is a drop, which does not pull
    const slender = Math.min(1, sL0[j] / (2 * a));
    sF[j] = Math.PI * P.gamma * a * slender * slender;
    sMuI[j] = (mu * A * A) / (4 * Math.PI);
    // cooling in the air
    s.T = P.tAir + (s.T - P.tAir) * Math.exp(-airCooling(P, a) * dt);
  }
  if (free > 0) {
    // bending: stiffness, and the curvature and direction of the step before
    const ghost = nz ? 1 : 0;
    for (let i = 1; i < m + ghost; i++) {
      const below = S[i - 1], above = i < m ? S[i] : null;
      let muI = 0, cnt = 0, l = 0;
      if (!below.dead) { muI += sMuI[i - 1]; cnt++; }
      if (above && !above.dead) { muI += sMuI[i]; cnt++; }
      l = above ? 0.5 * (sL0[i - 1] + sL0[i]) : sL0[i - 1];
      nKb[i] = cnt ? (3 * (muI / cnt)) / (dt * l * l * l) : 0;
      if (i < m) {
        for (let p = 0; p < 3; p++) {
          nC0[3 * i + p] = nOld[3 * (i - 1) + p] - 2 * nOld[3 * i + p] + nOld[3 * (i + 1) + p];
          nT0[3 * i + p] = nOld[3 * (i + 1) + p] - nOld[3 * (i - 1) + p];
        }
        const tl = Math.hypot(nT0[3 * i], nT0[3 * i + 1], nT0[3 * i + 2]) || 1;
        nT0[3 * i] /= tl; nT0[3 * i + 1] /= tl; nT0[3 * i + 2] /= tl;
      }
    }
    for (let i = 0; i < n; i++) {
      let vol = 0;
      if (i > 0 && !S[i - 1].dead) vol += S[i - 1].vol;
      if (i < m && !S[i].dead) vol += S[i].vol;
      nM[i] = Math.max(1e-9, 0.5 * P.rho * vol) / (dt * dt);
      const p = N[i];
      if (p.fix === 0) {
        nPred[3 * i] = p.x + dt * p.vx; nPred[3 * i + 1] = p.y + dt * p.vy; nPred[3 * i + 2] = p.z + dt * p.vz - dt * dt * P.g;
        p.x = nPred[3 * i]; p.y = nPred[3 * i + 1]; p.z = nPred[3 * i + 2];
      }
    }
    const gx = nz ? nz.x - nz.dx * sL0[m - 1] : 0, gy = nz ? nz.y - nz.dy * sL0[m - 1] : 0, gz = nz ? nz.z - nz.dz * sL0[m - 1] : 0;
    for (let it = 0; it < 3; it++) {
      band.fill(0, 0, 3 * n * W);
      rhs.fill(0, 0, 3 * n);
      for (let i = 0; i < n; i++) {
        const p = N[i];
        if (p.fix !== 0) continue;
        rhs[3 * i] -= nM[i] * (p.x - nPred[3 * i]); rhs[3 * i + 1] -= nM[i] * (p.y - nPred[3 * i + 1]); rhs[3 * i + 2] -= nM[i] * (p.z - nPred[3 * i + 2]);
        addI(i, i, nM[i]);
      }
      for (let j = 0; j < m; j++) {
        if (S[j].dead) continue;
        const a = N[j], b = N[j + 1];
        if (a.fix !== 0 && b.fix !== 0) continue;
        let ex = b.x - a.x, ey = b.y - a.y, ez = b.z - a.z;
        const l = Math.hypot(ex, ey, ez) || 1e-9;
        ex /= l; ey /= l; ez /= l;
        const F = sK[j] * (l - sL0[j]) + sF[j];
        const kt = sK[j], kn = Math.max(0, F / l);
        const fa = a.fix === 0, fb = b.fix === 0;
        const e = [ex, ey, ez];
        for (let p = 0; p < 3; p++) {
          if (fa) rhs[3 * j + p] += F * e[p];
          if (fb) rhs[3 * (j + 1) + p] -= F * e[p];
          for (let q = 0; q < 3; q++) {
            const K = (kt - kn) * e[p] * e[q] + (p === q ? kn : 0);
            if (fa && q <= p) band[(3 * j + p) * W + p - q] += K;
            if (fb && q <= p) band[(3 * (j + 1) + p) * W + p - q] += K;
            if (fa && fb) band[(3 * (j + 1) + p) * W + 3 + p - q] -= K;
          }
        }
      }
      for (let i = 1; i < m + ghost; i++) {
        const kb = nKb[i];
        if (kb <= 0) continue;
        const a = N[i - 1], b = N[i];
        const real = i < m;
        const cx = real ? N[i + 1].x : gx, cy = real ? N[i + 1].y : gy, cz = real ? N[i + 1].z : gz;
        let rx = a.x - 2 * b.x + cx, ry = a.y - 2 * b.y + cy, rz = a.z - 2 * b.z + cz;
        if (real) {
          // the old curvature, turned with the thread (smallest rotation from the old direction to the new one)
          let tx = cx - a.x, ty = cy - a.y, tz = cz - a.z;
          const tl = Math.hypot(tx, ty, tz) || 1;
          tx /= tl; ty /= tl; tz /= tl;
          const ox = nT0[3 * i], oy = nT0[3 * i + 1], oz = nT0[3 * i + 2];
          const c0x = nC0[3 * i], c0y = nC0[3 * i + 1], c0z = nC0[3 * i + 2];
          const co = ox * tx + oy * ty + oz * tz;
          if (co > -0.95) {
            const vx = oy * tz - oz * ty, vy = oz * tx - ox * tz, vz = ox * ty - oy * tx;
            const vc = (vx * c0x + vy * c0y + vz * c0z) / (1 + co);
            rx -= c0x * co + (vy * c0z - vz * c0y) + vx * vc;
            ry -= c0y * co + (vz * c0x - vx * c0z) + vy * vc;
            rz -= c0z * co + (vx * c0y - vy * c0x) + vz * vc;
          } else { rx -= c0x; ry -= c0y; rz -= c0z; }
        }
        const fa = a.fix === 0, fb = b.fix === 0, fc = real && N[i + 1].fix === 0;
        if (fa) { rhs[3 * (i - 1)] -= kb * rx; rhs[3 * (i - 1) + 1] -= kb * ry; rhs[3 * (i - 1) + 2] -= kb * rz; addI(i - 1, i - 1, kb); }
        if (fb) { rhs[3 * i] += 2 * kb * rx; rhs[3 * i + 1] += 2 * kb * ry; rhs[3 * i + 2] += 2 * kb * rz; addI(i, i, 4 * kb); }
        if (fc) { rhs[3 * (i + 1)] -= kb * rx; rhs[3 * (i + 1) + 1] -= kb * ry; rhs[3 * (i + 1) + 2] -= kb * rz; addI(i + 1, i + 1, kb); }
        if (fa && fb) addI(i, i - 1, -2 * kb);
        if (fb && fc) addI(i + 1, i, -2 * kb);
        if (fa && fc) addI(i + 1, i - 1, kb);
      }
      for (let i = 0; i < n; i++) if (N[i].fix !== 0) for (let p = 0; p < 3; p++) { band[(3 * i + p) * W] = 1; rhs[3 * i + p] = 0; }
      solve(3 * n);
      let big = 0;
      for (let i = 0; i < n; i++) {
        const p = N[i];
        if (p.fix !== 0) continue;
        let ux = rhs[3 * i], uy = rhs[3 * i + 1], uz = rhs[3 * i + 2];
        const u = Math.hypot(ux, uy, uz);
        if (!(u < 1e6)) { ux = uy = uz = 0; }
        else if (u > 1.5) { ux *= 1.5 / u; uy *= 1.5 / u; uz *= 1.5 / u; }
        p.x += ux; p.y += uy; p.z += uz;
        if (u > big) big = u;
      }
      if (big < 1e-5) break;
    }
  }
  // the pull in each piece (for breaking), speeds, and what has touched down
  for (let j = 0; j < m; j++) S[j].pull = S[j].dead ? 0 : sK[j] * (segLen(c, j) - sL0[j]);
  for (let i = 0; i < n; i++) {
    const p = N[i];
    if (p.fix !== 0) continue;
    p.vx = (p.x - nOld[3 * i]) / dt; p.vy = (p.y - nOld[3 * i + 1]) / dt; p.vz = (p.z - nOld[3 * i + 2]) / dt;
    const a = nodeRadius(c, i);
    if (p.z - a > world.ceiling()) continue;
    const top = world.surface(p.x, p.y);
    if (p.z <= top + 0.9 * a) {
      p.fix = 1;
      p.z = Math.max(p.z, top + 0.3 * a);
      p.vx = p.vy = p.vz = 0;
    }
  }
}

function strandOf(c: Chain, from: number, to: number): Strand {
  const pts: [number, number, number, number][] = [];
  for (let i = from; i <= to; i++) {
    let a = 0, k = 0;
    if (i > from) { a += segRadius(c, i - 1); k++; }
    if (i < to) { a += segRadius(c, i); k++; }
    pts.push([c.nodes[i].x, c.nodes[i].y, c.nodes[i].z, k ? a / k : 0]);
  }
  return { pts };
}

const volOf = (c: Chain, from: number, to: number): number => { let v = 0; for (let j = from; j < to; j++) v += c.segs[j].vol; return v; };
const part = (c: Chain, from: number, to: number): Chain => ({ nodes: c.nodes.slice(from, to + 1), segs: c.segs.slice(from, to) });

/** Everything that changes the chain itself after a step: landing, breaking, cutting up, re-spacing. Returns what is left. */
export function maintain(P: ThreadParams, c: Chain, world: World): Chain[] {
  const N = c.nodes, S = c.segs;
  let m = S.length;
  if (m < 1) return [];
  // squeezed out around the nozzle: the thread between the glue and the nozzle is fatter than it is long
  if (N[m].fix === 2 && N[m - 1].fix === 1 && !S[m - 1].dead) {
    const l = Math.max(0.05, segLen(c, m - 1)), s = S[m - 1];
    const cap = Math.PI * 0.81 * l * l * l;
    if (s.vol > cap) {
      world.dab(N[m].x, N[m].y, s.vol - cap, s.T, s.vol / l);
      s.vol = cap;
    }
  }
  // a short fat arch between two places where the thread is stuck is not an arch but a lump: it has landed
  for (let p = 0; p < m; p++) {
    if (N[p].fix !== 1 || S[p].dead || N[p + 1].fix !== 0) continue;
    let q = p + 1, low = true;
    while (q <= m && N[q].fix === 0) {
      if (N[q].z - world.surface(N[q].x, N[q].y) > 2.2 * nodeRadius(c, q)) low = false;
      q++;
    }
    if (q <= m && N[q].fix === 1 && low) for (let i = p + 1; i < q; i++) { N[i].fix = 1; N[i].vx = N[i].vy = N[i].vz = 0; }
    p = q - 1;
  }
  for (let j = 0; j < m; j++) {
    const s = S[j];
    if (s.dead || N[j].fix !== 1 || N[j + 1].fix !== 1) continue;
    world.land(N[j].x, N[j].y, N[j + 1].x, N[j + 1].y, s.vol, s.T, segRadius(c, j));
    s.dead = true; s.vol = 0;
  }
  // breaking: drawn to nothing, or set and pulled harder than it can bear
  for (let j = 0; j < m; j++) {
    const s = S[j];
    if (s.dead) continue;
    const a = segRadius(c, j);
    if (a >= P.rBreak && !(s.T < P.tSet && s.pull > P.strength * Math.PI * a * a)) continue;
    const lo = j > 0 && !S[j - 1].dead ? S[j - 1] : null, hi = j < m - 1 && !S[j + 1].dead ? S[j + 1] : null;
    if (lo && hi) { lo.vol += s.vol / 2; hi.vol += s.vol / 2; }
    else if (lo) lo.vol += s.vol;
    else if (hi) hi.vol += s.vol;
    else world.lost(s.vol);
    return [...maintain(P, part(c, 0, j), world), ...maintain(P, part(c, j + 1, m), world)];
  }
  // landed pieces: keep one at each end (it holds the direction of the thread where it meets the glue), drop the rest
  while (S.length >= 2 && S[0].dead && S[1].dead) { S.shift(); N.shift(); }
  while (S.length >= 2 && S[S.length - 1].dead && S[S.length - 2].dead) { S.pop(); N.pop(); }
  m = S.length;
  if (m === 1 && S[0].dead) return [];
  for (let j = 1; j < m - 2; j++)
    if (S[j].dead && S[j + 1].dead) return [...maintain(P, part(c, 0, j + 1), world), ...maintain(P, part(c, j + 1, m), world)];
  // a set hair between two places where it is stuck: done, it is a strand
  for (let p = 0; p < m; p++) {
    if (N[p].fix !== 1 || S[p].dead) continue;
    let q = p + 1, cold = true;
    while (q <= m && N[q].fix === 0) q++;
    if (q > m || N[q].fix !== 1) { p = q - 1; continue; }
    for (let j = p; j < q; j++) if (S[j].T > P.tSet - 5) cold = false;
    if (cold) {
      world.strand(strandOf(c, p, q), volOf(c, p, q));
      return [...(p > 0 ? maintain(P, part(c, 0, p), world) : []), ...(q < m ? maintain(P, part(c, q, m), world) : [])];
    }
    p = q - 1;
  }
  // even spacing: split what was stretched long, join what was pushed short
  for (let j = 0; j < S.length && N.length < 600; j++) {
    const s = S[j];
    if (s.dead) continue;
    const l = segLen(c, j);
    if (l > 1.6 * P.ds) {
      const a = N[j], b = N[j + 1];
      const lowWet = a.fix === 1 && world.hotAt(a.x, a.y) > 0.5, highWet = b.fix === 2;
      const share = lowWet === highWet ? 0.5 : lowWet ? P.keep : 1 - P.keep;
      // (a thousandth of a millimetre off the line: nothing in the world is exactly in one plane, and a thread that is
      // can only fold, never coil)
      N.splice(j + 1, 0, { x: (a.x + b.x) / 2 + 0.001 * world.jitter(), y: (a.y + b.y) / 2 + 0.001 * world.jitter(), z: (a.z + b.z) / 2, vx: (a.vx + b.vx) / 2, vy: (a.vy + b.vy) / 2, vz: (a.vz + b.vz) / 2, fix: 0 });
      S.splice(j + 1, 0, { vol: s.vol * (1 - share), T: s.T, dead: false, pull: s.pull });
      s.vol *= share;
      j++;
    } else if (l < 0.35 * P.ds) {
      const up = j + 1 < S.length && !S[j + 1].dead && N[j + 1].fix === 0;
      const down = j > 0 && !S[j - 1].dead && N[j].fix === 0;
      if (!up && !down) continue;
      const k = up ? j + 1 : j - 1, o = S[k];
      s.T = (s.T * s.vol + o.T * o.vol) / (s.vol + o.vol);
      s.vol += o.vol;
      S.splice(k, 1);
      N.splice(up ? j + 1 : j, 1);
      if (!up) j--;
    }
  }
  return N.length >= 2 ? [c] : [];
}

/** What is left in the air when the simulation ends: strands. */
export function leftovers(c: Chain, world: World): void {
  const m = c.segs.length;
  let from = -1;
  for (let j = 0; j <= m; j++) {
    const live = j < m && !c.segs[j].dead;
    if (live && from < 0) from = j;
    if (!live && from >= 0) { world.strand(strandOf(c, from, j), volOf(c, from, j)); from = -1; }
  }
}
