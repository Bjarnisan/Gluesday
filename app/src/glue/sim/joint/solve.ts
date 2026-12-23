/**
 * The joint hot glue (exp/glue-joint): one chain from the hand to the glue on the card, built from the four studies.
 *
 *   hand      ../bead/hand.ts    pauses, lifts, height, regrips: the ONLY source of unevenness (never noise on width)
 *   gun       ../bead/gun.ts     trigger -> flow and temperature at the nozzle (delay, ooze, stroke, heater)
 *   air       ../thread/chain.ts the thread between nozzle and glue: lag, coils, hairs that set in the air
 *   card      ./field.ts         height field with film's contact line, alive only behind the nozzle; press with a rim
 *
 * Also handed out: the landing temperature of the glue (dull and glossy parts) and where a pressed piece rests.
 * PURE: no clock, no randomness; the same input gives the same bytes. `ms` is 0: the caller measures.
 */
import type { GlueCase, GlueResult, GlueSolver, HandSample, Strand } from '../bench';
import { runGun } from '../bead/gun';
import { humanHand } from '../bead/hand';
import type { Gun } from '../bead/material';
import { leftovers, maintain, segRadius, stepChain, type Chain, type Nozzle, type World } from '../thread/chain';
import { JointField } from './field';
import { JOINT_GUN, JOINT_THREAD, JP, SPREAD_SECONDS } from './params';

export interface JointOptions {
  /** 1 God-like .. 0 Daycare, and the seed of the hand. Left out: the case is taken as it is (a steady hand). */
  skill?: number;
  seed?: number;
  gun?: Gun;
  /** Glue (mm3) that hung on the nozzle when the stroke began: carried over from the stroke before. */
  drop?: number;
  /** Where the pressed piece is (true = under it); the whole sheet when left out. */
  pressArea?: (x: number, y: number) => boolean;
  /** For the cost figures only: where the time goes (ms in the thread, in the field). */
  clock?: () => number;
}

export interface JointResult extends GlueResult {
  /** Temperature (C) at which the glue of each cell landed, 0 where there is none: hot = glossy, cool = dull. */
  landTemp: Float32Array;
  /** For a pressed piece: thickness (mm) of the glue that carries it in each cell under it, 0 where nothing touches it, -1 beside the piece. Null without a press. */
  rest: Float32Array | null;
  /** Height (mm over the paper) the piece came to rest at, the largest force it took (N), and whether set glue held it up. */
  pressGap: number;
  pressForce: number;
  pressHeld: boolean;
  /** Glue (mm3) left on the nozzle (give it to the next stroke as `drop`), fallen beside the sheet, and changed by rounding. volumeIn = volumeOut + onNozzle + lost - mended. */
  onNozzle: number;
  lost: number;
  mended: number;
  /** The hand that was used (longer than the case when it waited or regripped). */
  hand: HandSample[];
  msThread: number;
  msField: number;
}

export function solveJoint(c: GlueCase, cell: number, o: JointOptions = {}): JointResult {
  const gun = o.gun ?? JOINT_GUN, P = JOINT_THREAD;
  const skill = o.skill ?? 1, clean = skill >= 0.999;
  // God-like: the case as it is, and a feeder without a stroke (what would drool in the air stays in the nozzle, below)
  const hand = clean ? c.hand.map((s) => ({ ...s })) : humanHand(c.hand, skill, o.seed ?? 1, { strokeSeconds: gun.stroke / gun.full });
  const g = runGun(hand, gun, { endless: clean });
  const w = Math.round(c.w / cell), h = Math.round(c.h / cell);
  const f = new JointField(w, h, cell, c.ground);
  const ground = c.ground ?? (() => 0);
  let groundMax = 0;
  for (let k = 0; k < f.n; k++) if (f.b[k] > groundMax) groundMax = f.b[k];
  const strands: Strand[] = [];
  let strandVol = 0, lost = 0, now = hand[0].t, seq = 12345, dT = 0;
  let lying: { s: Strand; x: number; y: number } | null = null;
  const world: World = {
    surface: (x, y) => (f.inside(x, y) ? f.surfaceAt(x, y) - 0.3 * f.hotAt(x, y, now) * Math.max(0, f.surfaceAt(x, y) - ground(x, y)) : ground(x, y)),
    ceiling: () => Math.max(groundMax, f.top) + 0.5,
    hotAt: (x, y) => (f.inside(x, y) ? f.hotAt(x, y, now) : 0),
    land: (x0, y0, x1, y1, vol, T, a) => {
      if (a < P.rHair) {
        // a hair lies on whatever is there
        const z0 = f.surfaceAt(x0, y0) + a, z1 = f.surfaceAt(x1, y1) + a;
        if (lying && Math.hypot(lying.x - x0, lying.y - y0) < 1e-6) { lying.s.pts.push([x1, y1, z1, a]); lying.x = x1; lying.y = y1; }
        else strands.push((lying = { s: { pts: [[x0, y0, z0, a], [x1, y1, z1, a]] }, x: x1, y: y1 }).s);
        strandVol += vol;
        return;
      }
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (0.6 * cell)));
      for (let k = 0; k < n; k++) {
        const q = (k + 0.5) / n;
        lost += f.deposit(x0 + (x1 - x0) * q, y0 + (y1 - y0) * q, a, vol / n, T + dT, now);
      }
    },
    dab: (x, y, vol, T) => { lost += f.deposit(x, y, P.rNozzle, vol, T + dT, now); },
    strand: (s, vol) => { strands.push(s); strandVol += vol; },
    lost: (vol) => { lost += vol; },
    jitter: () => {
      seq = (Math.imul(seq, 1664525) + 1013904223) | 0;
      return seq / 2147483648;
    },
  };
  let chains: Chain[] = [], noz: Chain | null = null;
  let volumeIn = 0, carried = o.drop ?? 0;
  const nz: Nozzle = { x: hand[0].x, y: hand[0].y, z: hand[0].z, dx: 0, dy: 0, dz: -1, q: 0 };
  const after = (): void => {
    const next: Chain[] = [];
    for (const ch of chains) for (const k of maintain(P, ch, world)) next.push(k);
    chains = next;
    noz = null;
    for (const ch of chains) if (ch.nodes[ch.nodes.length - 1].fix === 2) noz = ch;
  };
  let fieldT = now, msThread = 0, msField = 0;
  const tick = o.clock ?? (() => 0);
  const stepField = (dt: number): boolean => {
    const t = tick(), r = f.step(now, dt);
    msField += tick() - t;
    return r;
  };
  const FIELD_DT = 0.02;
  for (let i = 1; i < hand.length; i++) {
    const a = hand[i - 1], b = hand[i], span = b.t - a.t;
    if (span <= 0) continue;
    const sub = Math.max(1, Math.ceil(span / P.dt - 1e-9)), dt = span / sub;
    dT = g.temp[i] - P.tHot;
    for (let s = 1; s <= sub; s++) {
      const q = s / sub;
      now = a.t + span * q;
      nz.x = a.x + (b.x - a.x) * q; nz.y = a.y + (b.y - a.y) * q;
      nz.z = Math.max(a.z + (b.z - a.z) * q, ground(nz.x, nz.y) + 0.05);
      const tilt = a.tilt + (b.tilt - a.tilt) * q, lean = a.lean + (b.lean - a.lean) * q;
      nz.dx = -Math.sin(tilt) * Math.cos(lean); nz.dy = -Math.sin(tilt) * Math.sin(lean); nz.dz = -Math.cos(tilt);
      nz.q = g.q[i - 1] + (g.q[i] - g.q[i - 1]) * q;
      const gap = nz.z - ground(nz.x, nz.y);
      if (clean && gap > 3 && b.trigger <= 0) {
        // God-like: what would drool in the air stays in the nozzle, and no thread is drawn from the glue
        carried += nz.q * dt;
        volumeIn += nz.q * dt;
        nz.q = 0;
        if (noz) {
          const ch: Chain = noz;
          for (let j = 0; j < ch.segs.length; j++) if (!ch.segs[j].dead) carried += ch.segs[j].vol;
          chains = chains.filter((k) => k !== ch);
          noz = null;
        }
        continue;
      }
      volumeIn += nz.q * dt;
      if (!noz && (nz.q > 0 || carried > 0)) {
        const u = nz.q / (Math.PI * P.rNozzle * P.rNozzle), v0 = 0.02 + carried;
        noz = {
          nodes: [
            { x: nz.x + nz.dx * 0.3, y: nz.y + nz.dy * 0.3, z: nz.z + nz.dz * 0.3, vx: nz.dx * u, vy: nz.dy * u, vz: nz.dz * u, fix: 0 },
            { x: nz.x, y: nz.y, z: nz.z, vx: 0, vy: 0, vz: 0, fix: 2 },
          ],
          segs: [{ vol: v0, T: P.tHot, dead: false, pull: 0 }],
        };
        volumeIn += 0.02;
        carried = 0;
        chains.push(noz);
      }
      const t = tick();
      for (const ch of chains) stepChain(P, ch, ch === noz ? nz : null, world, dt);
      // (the gun leans, so only the rim around the hole is down in the glue, not the whole face)
      if (gap < 6) f.nozzle(nz.x, nz.y, nz.z, P.rNozzle + 0.3, now);
      after();
      msThread += tick() - t;
    }
    if (now - fieldT >= FIELD_DT - 1e-9) { stepField(now - fieldT); fieldT = now; }
  }
  // the gun is taken away: the thread breaks at its thinnest place; what is above it stays on the nozzle
  let onNozzle = carried;
  if (noz) {
    const ch: Chain = noz, m = ch.segs.length;
    let cut = m - 1, thin = 1e9;
    for (let j = 0; j < m; j++) {
      if (ch.segs[j].dead) continue;
      const r = segRadius(ch, j);
      if (r < thin) { thin = r; cut = j; }
    }
    for (let j = cut; j < m; j++) onNozzle += ch.segs[j].vol;
    chains = chains.filter((k) => k !== ch);
    if (cut >= 1) chains.push({ nodes: ch.nodes.slice(0, cut + 1), segs: ch.segs.slice(0, cut) });
    noz = null;
  }
  const end = now + P.settle;
  while (now < end - 1e-9 && chains.length) {
    now += 2 * P.dt;
    const t = tick();
    for (const ch of chains) stepChain(P, ch, null, world, 2 * P.dt);
    after();
    msThread += tick() - t;
    if (now - fieldT >= FIELD_DT - 1e-9) { stepField(now - fieldT); fieldT = now; }
  }
  for (const ch of chains) leftovers(ch, world);
  // the glue comes to rest
  const rest0 = Math.min(now + SPREAD_SECONDS * 1.6 + 0.4, c.press ? Math.max(now, c.press.t) : 1e9);
  while (now < rest0) { now += 0.04; if (!stepField(0.04)) break; }
  let rest: Float32Array | null = null, pressGap = 0;
  if (c.press) {
    const at = Math.max(now, c.press.t);
    pressGap = f.press(at, c.press.gap, c.press.over, o.pressArea ?? (() => true));
    now = at;
    const until = now + SPREAD_SECONDS * 1.6 + 0.4;
    while (now < until) { now += 0.04; if (!stepField(0.04)) break; }
    rest = new Float32Array(f.n);
    for (let k = 0; k < f.n; k++) rest[k] = !f.area![k] ? -1 : f.b[k] + f.base[k] + f.h[k] >= f.plate - 0.02 ? f.base[k] + f.h[k] : 0;
  }
  const height = new Float32Array(f.n), landTemp = new Float32Array(f.n);
  for (let k = 0; k < f.n; k++) {
    height[k] = f.base[k] + f.h[k];
    landTemp[k] = height[k] > 0 ? f.t0[k] : 0;
  }
  return {
    w, h, cell, height, strands, ms: 0, volumeIn, volumeOut: f.volume() + strandVol,
    landTemp, rest, pressGap, pressForce: f.force, pressHeld: f.held, onNozzle, lost, mended: f.mended, hand, msThread, msField,
  };
}

export const jointSolver: GlueSolver = (c, cell) => solveJoint(c, cell);
