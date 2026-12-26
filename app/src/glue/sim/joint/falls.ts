/**
 * Where the glue of the QUICK solver (./quick.ts) comes down: the slow solver's own thread in the air (../thread/chain.ts),
 * let down onto a plain field of caps instead of onto the film.
 *
 * Laid straight under the nozzle the quick glue lay beside the slow one, up to 1.8 mm with a Daycare hand (measured on 76
 * strokes): the gun leans, so from a nozzle held high the glue comes down to the side the gun points at, and it trails behind
 * the hand. The thread itself costs a few ms; it is the film that costs seconds.
 * PURE: no clock, no randomness.
 */
import type { HandSample } from '../bench';
import { leftovers, maintain, segRadius, stepChain, type Chain, type Nozzle, type World } from '../thread/chain';
import { JOINT_THREAD } from './params';

/** Cells of the plain field (mm). */
const CELL = 0.5;
/** The nozzle counts as low under the first and as gone over the second height above the glue (mm), as in ./good.ts. */
const LIFT_LOW = 2.5, LIFT_HIGH = 4;
/** The thread sinks this far into hot glue before it lies still (part of that glue's height), as in ./good.ts. */
const SINK = 0.3;
/** Glue squeezed out of a nozzle that is down in the lump goes on the way the gun points: mm per mm it is under. Learned from the slow dabs. */
const PUSH = 0.3;
/** Most that stays hanging on the nozzle when the thread breaks (mm3). */
const DROP = 1;
/** Points along landed thread (mm). */
const STEP = 0.3;

export interface Fallen { x: number[]; y: number[]; vol: number[] }

/** The glue as points where it came down. `q`: what the gun gives at each sample (mm3/s); `wide`: about how wide the glue lies (mm); `hot`: C. */
export function falls(hand: readonly HandSample[], q: ArrayLike<number>, w: number, h: number, wide: number, hot: number): Fallen {
  const P = { ...JOINT_THREAD, tHot: hot }, nx = Math.ceil(w / CELL), ny = Math.ceil(h / CELL), high = new Float32Array(nx * ny);
  const out: Fallen = { x: [], y: [], vol: [] };
  // the shape every bit of glue adds to the plain field
  const R = Math.max(1, wide / 2), n = Math.ceil(R / CELL), cap: [number, number, number][] = [];
  let sum = 0, top = 0;
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
    const u = 1 - ((i * CELL) ** 2 + (j * CELL) ** 2) / (R * R);
    if (u > 0) { cap.push([i, j, u]); sum += u; }
  }
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : high[Math.floor(y / CELL) * nx + Math.floor(x / CELL)]);
  const put = (x: number, y: number, vol: number): void => {
    if (vol <= 0 || x < 0 || y < 0 || x >= w || y >= h) return;
    out.x.push(x); out.y.push(y); out.vol.push(vol);
    const i0 = Math.floor(x / CELL), j0 = Math.floor(y / CELL), f = vol / (sum * CELL * CELL);
    for (const [i, j, u] of cap) {
      const a = i0 + i, b = j0 + j;
      if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
      const k = b * nx + a;
      high[k] += f * u;
      if (high[k] > top) top = high[k];
    }
  };
  const nz: Nozzle = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: -1, q: 0 };
  let seq = 12345;
  const world: World = {
    surface: (x, y) => at(x, y) * (1 - SINK),
    ceiling: () => top + 1,
    hotAt: (x, y) => (at(x, y) > 0.02 ? 1 : 0),
    land: (x0, y0, x1, y1, vol, _T, a) => {
      // (a hair is no glue for the shape: threads are drawn on their own)
      if (a < P.rHair) return;
      const m = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / STEP));
      for (let k = 0; k < m; k++) put(x0 + ((x1 - x0) * (k + 0.5)) / m, y0 + ((y1 - y0) * (k + 0.5)) / m, vol / m);
    },
    dab: (x, y, vol) => { const under = Math.max(0, at(x, y) - nz.z) * PUSH; put(x + nz.dx * under, y + nz.dy * under, vol); },
    strand: (s, vol) => {
      // fatter than long: a lump, not a thread (as in ./good.ts)
      const p = s.pts, a = p[0], b = p[p.length - 1];
      let len = 0, fat = 0;
      for (let i = 0; i < p.length; i++) {
        if (i > 0) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]);
        if (p[i][3] > fat) fat = p[i][3];
      }
      if (len < 2 * fat) put((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, vol);
    },
    lost: () => {},
    jitter: () => { seq = (Math.imul(seq, 1664525) + 1013904223) | 0; return seq / 2147483648; },
  };
  let chains: Chain[] = [], noz: Chain | null = null, armed = false, carried = 0;
  const after = (): void => {
    const next: Chain[] = [];
    for (const ch of chains) for (const k of maintain(P, ch, world)) next.push(k);
    chains = next;
    noz = null;
    for (const ch of chains) if (ch.nodes[ch.nodes.length - 1].fix === 2) noz = ch;
  };
  /** The thread breaks where it is thinnest: what hangs above stays on the nozzle, more than a drop of it runs down first. */
  const cut = (): void => {
    if (!noz) return;
    const ch: Chain = noz, m = ch.segs.length;
    let c = m - 1, thin = 1e9;
    for (let j = 0; j < m; j++) {
      if (ch.segs[j].dead) continue;
      const r = segRadius(ch, j);
      if (r < thin) { thin = r; c = j; }
    }
    for (let j = c; j < m; j++) carried += ch.segs[j].vol;
    if (carried > DROP) { put(ch.nodes[0].x, ch.nodes[0].y, carried - DROP); carried = DROP; }
    chains = chains.filter((k) => k !== ch);
    noz = null;
    if (c >= 1) chains.push({ nodes: ch.nodes.slice(0, c + 1), segs: ch.segs.slice(0, c) });
  };
  for (let i = 1; i < hand.length; i++) {
    const a = hand[i - 1], b = hand[i], span = b.t - a.t;
    if (span <= 0) continue;
    const sub = Math.max(1, Math.ceil(span / P.dt - 1e-9)), dt = span / sub;
    nz.dx = -Math.sin(b.tilt) * Math.cos(b.lean); nz.dy = -Math.sin(b.tilt) * Math.sin(b.lean); nz.dz = -Math.cos(b.tilt);
    for (let s = 1; s <= sub; s++) {
      const f = s / sub;
      nz.x = a.x + (b.x - a.x) * f; nz.y = a.y + (b.y - a.y) * f; nz.z = Math.max(a.z + (b.z - a.z) * f, 0.05);
      nz.q = q[i - 1] + (q[i] - q[i - 1]) * f;
      const up = nz.z - world.surface(nz.x, nz.y);
      if (up < LIFT_LOW && nz.q > 1) armed = true;
      else if (armed && up > LIFT_HIGH && b.trigger <= 0) { armed = false; cut(); }
      if (!noz && (nz.q > 1e-3 || (carried > 0 && up < LIFT_LOW))) {
        const u = nz.q / (Math.PI * P.rNozzle * P.rNozzle);
        noz = {
          nodes: [
            { x: nz.x + nz.dx * 0.3, y: nz.y + nz.dy * 0.3, z: nz.z + nz.dz * 0.3, vx: nz.dx * u, vy: nz.dy * u, vz: nz.dz * u, fix: 0 },
            { x: nz.x, y: nz.y, z: nz.z, vx: 0, vy: 0, vz: 0, fix: 2 },
          ],
          segs: [{ vol: 0.02 + carried, T: hot, dead: false, pull: 0 }],
        };
        carried = 0;
        chains.push(noz);
      }
      for (const ch of chains) stepChain(P, ch, ch === noz ? nz : null, world, dt);
      after();
    }
  }
  cut();
  for (let t = 0; t < 1 && chains.length; t += 2 * P.dt) {
    for (const ch of chains) stepChain(P, ch, null, world, 2 * P.dt);
    after();
  }
  for (const ch of chains) leftovers(ch, world);
  return out;
}
