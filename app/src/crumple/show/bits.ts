/**
 * The pieces that come off the ball: when each lets go, and how it gets from the paper to the place on the desk where it will lie.
 * Bits of paper are light: pushed off by a press or a bounce they lose their speed in the air at once, turn over, sink slower than a
 * stone would and slide the last bit. Pure.
 */
import { mulberry } from '../sim';
import { qAxis, qMat, qMul, type M3, type V3 } from '../throw';

/** A bit of paper falls about half as fast as a stone (mm/s²): the air carries it. */
const FALL = 5200;

export interface Flutter {
  /** When it leaves, s; how long until it touches the desk, and until it lies still. */
  from: number;
  air: number;
  all: number;
  at(t: number): { at: V3; m: M3 };
}

/**
 * From `start` (the paper faces `normal` there) to `end`, where it lies turned by `rot` (rad, clockwise from above). World of
 * story.ts, mm. `kick`: speed it is thrown up with, mm/s.
 */
export function flutter(from: number, start: V3, normal: V3, end: readonly [number, number], rot: number, kick: number, size: number, seed: number): Flutter {
  const rnd = mulberry(seed);
  const air = (kick + Math.sqrt(kick * kick + 2 * FALL * Math.max(0, start[2]))) / FALL;
  const all = air + 0.2 + 0.1 * rnd();
  const dx = end[0] - start[0], dy = end[1] - start[1], far = Math.hypot(dx, dy) || 1;
  const tau = air * 0.95, whole = 1 - Math.exp(-all / tau);
  // it starts as it lay on the ball and turns over once or not at all before it lies flat
  const tilt = Math.acos(Math.min(1, Math.max(-1, normal[2])));
  const axis: V3 = Math.hypot(normal[0], normal[1]) > 1e-3 ? [-normal[1], normal[0], 0] : [1, 0, 0];
  const turns = tilt + (air > 0.17 ? 2 * Math.PI * (rnd() < 0.5 ? 1 : -1) : 0);
  const spin = (rnd() - 0.5) * 5, sway = (rnd() < 0.5 ? -1 : 1) * (5 + 7 * rnd());
  return {
    from, air, all,
    at(t) {
      const s = Math.min(all, Math.max(0, t));
      const u = Math.min(1, s / air);
      const along = (1 - Math.exp(-s / tau)) / whole;
      const side = sway * Math.sin(u * 5.2) * (1 - u);
      const a = turns * (1 - u) ** 1.25;
      const high = Math.max(0, start[2] + kick * s - 0.5 * FALL * s * s);
      return {
        at: [start[0] + dx * along - (dy / far) * side, start[1] + dy * along + (dx / far) * side, Math.max(u < 1 ? high : 0, Math.abs(Math.sin(a)) * size * 0.8) + 0.35],
        m: qMat(qMul(qAxis(axis, a), qAxis([0, 0, 1], -rot + spin * (1 - s / all) ** 2))),
      };
    },
  };
}

/** Which press first tore a piece off (0 ..), for every piece that is off in the end. A piece on another one goes when that one goes. */
export function whenOff(presses: readonly ReadonlyMap<string, { is: string; with?: string }>[]): Map<string, number> {
  const out = new Map<string, number>();
  const last = presses[presses.length - 1];
  const lead = (key: string): string => {
    const f = last.get(key);
    return f?.is === 'goes along' && f.with !== undefined ? lead(f.with) : key;
  };
  for (const key of last?.keys() ?? []) {
    const l = lead(key);
    if (last.get(l)?.is !== 'falls') continue;
    out.set(key, Math.max(0, presses.findIndex((p) => p.get(l)?.is === 'falls')));
  }
  return out;
}

/**
 * The moment each piece leaves, s. What a press tore off drops out of the hands while they turn and press again; what only the last one
 * loosened, and some of the rest, is shaken off where the ball hits the desk.
 */
export function planOff(off: ReadonlyMap<string, number>, presses: readonly number[], hits: readonly number[], now: number, seed: number): Map<string, number> {
  const rnd = mulberry(seed);
  const out = new Map<string, number>();
  const last = presses.length - 1;
  const bump = [hits[0], hits[0], hits[1]].filter((v) => v !== undefined);
  for (const [key, p] of off) {
    const shaken = bump.length > 0 && (p >= last || rnd() < 0.3);
    const a = presses[Math.min(last, Math.max(1, p + 1)) - (p + 1 >= last ? 1 : 0)] ?? 0, b = presses[last] ?? 0;
    const at = shaken ? bump[Math.floor(rnd() * bump.length)] + 0.03 * rnd() : a + (b - a) * rnd();
    out.set(key, shaken ? at : Math.max(at, now + 0.35 * rnd()));
  }
  return out;
}
