/**
 * Shared test bench for the glue flow experiments (exp/glue-*). Every approach gets the same hand and trigger and gives back
 * the same kind of result, so that they can be compared fairly. PURE: no DOM, no clock, no randomness.
 *
 * Canvas millimetres: x to the right, y DOWN, z up from the paper. Time in seconds.
 * The cases here are the INTENTION (steady hand, clean trigger). A hand model may be put between a case and a solver;
 * it returns the same type.
 */

/** What the hand does at one moment. */
export interface HandSample {
  t: number;
  x: number;
  y: number;
  /** Gap between the tip of the tool and the sheet (mm). 0 = touching. */
  z: number;
  /** Lean of the tool from upright (radians) and the direction it leans towards. */
  tilt: number;
  lean: number;
  /** Trigger of a glue gun, or the squeeze on a bottle: 0 released .. 1 as hard as it goes. NOT the flow: that follows with a delay. */
  trigger: number;
  /** Force of the tool on the paper (N). Glue stick, brush, finger; 0 for a gun or a bottle held in the air. */
  force: number;
}

/** A flat sheet pressed down on the glue: how far it is from the paper from `t` on (it takes `over` seconds to get there). */
export interface Press {
  t: number;
  over: number;
  gap: number;
}

export interface GlueCase {
  name: string;
  what: string;
  /** Size of the area (mm). */
  w: number;
  h: number;
  hand: HandSample[];
  /** Height of the surface under the glue (mm): a glued piece has an edge. Flat when left out. */
  ground?: (x: number, y: number) => number;
  press?: Press;
}

/** A thread or drop that hangs free of the paper. */
export interface Strand {
  /** x, y, z, radius (mm). */
  pts: [number, number, number, number][];
}

export interface GlueResult {
  /** Cells. */
  w: number;
  h: number;
  /** Cell size (mm). */
  cell: number;
  /** Thickness of the glue over the ground (mm), row by row. */
  height: Float32Array;
  strands: Strand[];
  /** What it cost to work out (ms). */
  ms: number;
  /** Volume that left the tool and volume in the result (mm3): they must agree, or say where the rest went. */
  volumeIn: number;
  volumeOut: number;
}

export type GlueSolver = (c: GlueCase, cell: number) => GlueResult;

/** A corner point of a movement; between two of them everything goes in a straight line. */
type Key = Partial<HandSample> & { t: number };

export const DT = 0.005;

export function handFrom(keys: Key[]): HandSample[] {
  const full: HandSample[] = [];
  let last: HandSample = { t: 0, x: 0, y: 0, z: 1.5, tilt: 0.5, lean: 0, trigger: 0, force: 0 };
  for (const k of keys) full.push((last = { ...last, ...k }));
  const out: HandSample[] = [];
  const mix = (a: number, b: number, q: number) => a + (b - a) * q;
  let i = 0;
  const steps = Math.round((full[full.length - 1].t - full[0].t) / DT);
  for (let s = 0; s <= steps; s++) {
    const t = full[0].t + s * DT;
    while (i < full.length - 2 && t > full[i + 1].t) i++;
    const a = full[i], b = full[Math.min(full.length - 1, i + 1)];
    const q = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 1;
    out.push({
      t,
      x: mix(a.x, b.x, q),
      y: mix(a.y, b.y, q),
      z: mix(a.z, b.z, q),
      tilt: mix(a.tilt, b.tilt, q),
      lean: mix(a.lean, b.lean, q),
      trigger: mix(a.trigger, b.trigger, q),
      force: mix(a.force, b.force, q),
    });
  }
  return out;
}

/** The trigger of a real gun is squeezed again and again; each squeeze pushes the stick a little further. */
function squeezes(keys: Key[], on: number, off: number, level: number): Key[] {
  const base = handFrom(keys), out: Key[] = [];
  const period = on + off;
  for (let i = 0; i < base.length; i += 4) {
    const s = base[i], u = s.t % period;
    const f = Math.min(1, u / 0.08) * (u < on ? 1 : Math.max(0, 1 - (u - on) / 0.06));
    out.push({ ...s, trigger: level * f });
  }
  return out;
}

function wave(n: number, t0: number, t1: number, f: (q: number) => Partial<HandSample>): Key[] {
  return Array.from({ length: n + 1 }, (_, i) => ({ t: t0 + ((t1 - t0) * i) / n, ...f(i / n) }));
}

/** For everything that is squeezed out: hot glue gun, white glue bottle, glitter glue. */
export const FLOW_CASES: GlueCase[] = /* @__PURE__ */ (() => [
  {
    name: 'line',
    what: 'A straight line with one steady squeeze, let go before the end',
    w: 100, h: 20,
    hand: handFrom([{ t: 0, x: 10, y: 10 }, { t: 0.1, trigger: 0.6 }, { t: 0.4, x: 10 }, { t: 3.6, x: 82, trigger: 0.6 }, { t: 3.65, trigger: 0 }, { t: 4, x: 90, z: 1.5 }, { t: 4.4, x: 92, z: 20 }]),
  },
  {
    name: 'squeezes',
    what: 'The same line with a squeeze every second, as with a real gun',
    w: 100, h: 20,
    hand: handFrom(squeezes([{ t: 0, x: 10, y: 10 }, { t: 0.4, x: 10 }, { t: 5, x: 90 }, { t: 5.4, x: 92, z: 20 }], 0.7, 0.35, 0.8)),
  },
  {
    name: 'corners',
    what: 'A sharp corner and a turn back: the hand slows down, the glue does not',
    w: 80, h: 50,
    hand: handFrom([{ t: 0, x: 8, y: 8 }, { t: 0.1, trigger: 0.6 }, { t: 0.4, x: 8 }, { t: 2.4, x: 60, y: 8 }, { t: 2.8, x: 62, y: 10 }, { t: 4.2, x: 62, y: 38 }, { t: 4.7, x: 60, y: 41 }, { t: 5.1, x: 57, y: 38 }, { t: 6.6, x: 40, y: 18, trigger: 0.6 }, { t: 6.65, trigger: 0 }, { t: 7.1, x: 38, y: 16, z: 20 }]),
  },
  {
    name: 'crossing',
    what: 'A wavy line that crosses itself: old and new glue meet, the first already cooler',
    w: 90, h: 50,
    hand: handFrom([
      ...wave(60, 0.1, 5, (q) => ({ x: 10 + 70 * q, y: 25 + 13 * Math.sin(q * 11), z: 1.5, trigger: 0.6 })),
      ...wave(30, 5.6, 8, (q) => ({ x: 80 - 70 * q, y: 25 + 4 * Math.sin(q * 5), z: 1.8, trigger: 0.6 })),
      { t: 8.05, trigger: 0 }, { t: 8.5, x: 9, y: 25, z: 20 },
    ]),
  },
  {
    name: 'dots',
    what: 'Five dots, the tool lifted and moved on each time: tips and threads between them',
    w: 100, h: 24,
    hand: handFrom([0, 1, 2, 3, 4].flatMap((i): Key[] => {
      const t = i * 1.6, x = 12 + i * 19;
      return [{ t, x, y: 12, z: 2, trigger: 0 }, { t: t + 0.1, trigger: 0.7 }, { t: t + 0.4 + i * 0.12, x, trigger: 0.7 }, { t: t + 0.46 + i * 0.12, trigger: 0 }, { t: t + 0.95, x, z: 2 }, { t: t + 1.25, x: x + 6, z: 18 }, { t: t + 1.5, x: x + 19, z: 12 }];
    })),
  },
  {
    name: 'high',
    what: 'A slow line while the tool rises from 1 to 25 mm: pressed flat, round, then falling and coiling',
    w: 110, h: 24,
    hand: handFrom([{ t: 0, x: 10, y: 12, z: 1 }, { t: 0.1, trigger: 0.5 }, { t: 0.5, x: 10, z: 1 }, { t: 8, x: 98, z: 25, trigger: 0.5 }, { t: 8.05, trigger: 0 }, { t: 9, x: 99, z: 30 }]),
  },
  {
    name: 'edge',
    what: 'Across the edge of a glued piece of card, 0.35 mm high, and back along the edge',
    w: 80, h: 40,
    ground: (x) => (x > 40 ? 0.35 : 0),
    hand: handFrom([{ t: 0, x: 10, y: 10 }, { t: 0.1, trigger: 0.6 }, { t: 0.4, x: 10 }, { t: 3, x: 66, y: 12 }, { t: 3.6, x: 66, y: 18 }, { t: 4.8, x: 41, y: 20 }, { t: 6, x: 40, y: 34, trigger: 0.6 }, { t: 6.05, trigger: 0 }, { t: 6.5, y: 35, z: 20 }]),
  },
  {
    name: 'press',
    what: 'A zigzag, and three seconds later a flat piece is pressed on it',
    w: 60, h: 50,
    hand: handFrom([{ t: 0, x: 10, y: 8 }, { t: 0.1, trigger: 0.6 }, { t: 1.4, x: 48, y: 10 }, { t: 2.8, x: 11, y: 20 }, { t: 4.2, x: 49, y: 30 }, { t: 5.6, x: 12, y: 41, trigger: 0.6 }, { t: 5.65, trigger: 0 }, { t: 6, x: 11, z: 20 }]),
    press: { t: 8.6, over: 0.8, gap: 0.3 },
  },
])(); // (pure: only tests ask for them, the program is built without)

/** For everything that is rubbed or spread on: glue stick, brush, finger. Force 2 to 8 N is a normal hand. */
export const RUB_CASES: GlueCase[] = [
  {
    name: 'stroke',
    what: 'One stroke with an even hand',
    w: 90, h: 30,
    hand: handFrom([{ t: 0, x: 15, y: 15, z: 0, tilt: 0.2, force: 0 }, { t: 0.1, force: 4 }, { t: 1.1, x: 75, force: 4 }, { t: 1.2, x: 77, force: 0 }]),
  },
  {
    name: 'pressure',
    what: 'One stroke from almost no pressure to as hard as it goes',
    w: 110, h: 30,
    hand: handFrom([{ t: 0, x: 15, y: 15, z: 0, tilt: 0.2, force: 0.3 }, { t: 1.6, x: 95, force: 14 }, { t: 1.65, x: 97, force: 0 }]),
  },
  {
    name: 'zigzag',
    what: 'Covering a piece: back and forth without lifting, each turn a little beside the last',
    w: 80, h: 80,
    hand: handFrom(wave(160, 0, 6, (q) => {
      const u = q * 10, k = Math.floor(u), r = u - k;
      return { x: 14 + 52 * (k % 2 ? 1 - r : r), y: 12 + 56 * q, z: 0, tilt: 0.25, force: 4 + 2 * Math.cos(r * 2 * Math.PI) };
    })),
  },
  {
    name: 'over-edge',
    what: 'A stroke that starts on the piece and runs off over its edge onto the paper below',
    w: 80, h: 40,
    ground: (x) => (x < 40 ? 0.25 : 0),
    hand: handFrom([{ t: 0, x: 12, y: 20, z: 0, tilt: 0.2, force: 4 }, { t: 1.2, x: 68, force: 4 }, { t: 1.25, force: 0 }]),
  },
  {
    name: 'again',
    what: 'Three strokes over the same place, the last after the first has become sticky',
    w: 90, h: 30,
    hand: handFrom([
      { t: 0, x: 15, y: 15, z: 0, tilt: 0.2, force: 4 }, { t: 0.9, x: 75, force: 4 }, { t: 1, force: 0, z: 6 }, { t: 1.6, x: 18, y: 16, force: 0 }, { t: 1.7, z: 0, force: 4 }, { t: 2.6, x: 72, y: 15, force: 4 },
      { t: 2.7, force: 0, z: 6 }, { t: 30, x: 16, y: 14, force: 0 }, { t: 30.1, z: 0, force: 5 }, { t: 31, x: 74, y: 15, force: 5 }, { t: 31.1, force: 0, z: 6 },
    ]),
  },
];
