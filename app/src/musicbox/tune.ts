/**
 * EXPERIMENT (music box card). Pure: the comb's range, how the pieces on a card become notes, a public-domain tune
 * (Jingle Bells, James Lord Pierpont, 1857), and how a hand of a given skill punches the holes.
 * Times are in eighth notes along the strip; rows are teeth (0 = lowest).
 */

/** A 15 note paper-strip movement: diatonic C5 .. C7. */
export const ROW_HZ = [523.25, 587.33, 659.26, 698.46, 783.99, 880, 987.77, 1046.5, 1174.66, 1318.51, 1396.91, 1567.98, 1760, 1975.53, 2093];
/** C D E G A over the whole comb: whatever the card looks like, it cannot clash. */
const PENTA = [0, 1, 2, 4, 5, 7, 8, 9, 11, 12, 14];

export type Material = 'card' | 'foil' | 'tissue' | 'kraft';

export interface Note {
  t: number;
  row: number;
  vel: number;
  material: Material;
  /** The piece that made it (it twitches). */
  piece?: string;
}

export interface CardPiece {
  id: string;
  /** Outline in card mm. */
  ring: [number, number][];
  material: Material;
  color: string;
}

export interface Hole {
  /** Position along the strip and across it: fractions are a hand that missed the line. */
  t: number;
  row: number;
  /** 0 clean .. 1 torn open. */
  ragged: number;
  r: number;
  vel: number;
  material: Material;
  piece?: string;
}

export interface Pluck {
  t: number;
  row: number;
  vel: number;
  buzz: number;
  material: Material;
  piece?: string;
}

/** Highest and lowest y of the ring on the vertical line at x, or null. */
export function span(ring: readonly [number, number][], x: number): [number, number] | null {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
    if ((ax <= x) === (bx <= x)) continue;
    const y = ay + ((x - ax) / (bx - ax)) * (by - ay);
    lo = Math.min(lo, y);
    hi = Math.max(hi, y);
  }
  return hi >= lo ? [lo, hi] : null;
}

const areaOf = (r: readonly [number, number][]): number => Math.abs(r.reduce((s, [x, y], i) => s + x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * y, 0)) / 2;

export interface Box { x0: number; x1: number; y0: number; y1: number }

/**
 * The card read left to right like a punched strip. The melody follows the skyline (the higher an edge, the higher the
 * note); on each half bar the body of the piece below it adds a low note. Bigger pieces are louder.
 */
export function compose(pieces: readonly CardPiece[], box: Box, slots = 32): Note[] {
  const rowAt = (y: number): number => PENTA[Math.max(0, Math.min(10, Math.round(((box.y1 - y) / (box.y1 - box.y0)) * 10)))];
  const notes: Note[] = [];
  let last = -1;
  for (let i = 0; i < slots - 2; i++) {
    const x = box.x0 + ((i + 0.5) / slots) * (box.x1 - box.x0);
    const hits = pieces.flatMap((p) => {
      const s = span(p.ring, x);
      return s ? [{ p, top: s[0], mid: (s[0] + s[1]) / 2 }] : [];
    }).sort((a, b) => a.top - b.top);
    if (!hits.length) {
      last = -1;
      continue;
    }
    const lead = hits[0];
    const row = rowAt(lead.top);
    const vel = Math.max(0.45, Math.min(1, 0.3 + Math.sqrt(areaOf(lead.p.ring)) / 45));
    if (i % 2 === 0 || Math.abs(row - last) > 1) notes.push({ t: i, row, vel, material: lead.p.material, piece: lead.p.id });
    last = row;
    if (i % 4 === 0) {
      const low = hits[hits.length - 1];
      const at = PENTA.indexOf(rowAt(low.mid));
      const bass = PENTA[Math.max(0, Math.min(4, at - 4))];
      if (bass !== row) notes.push({ t: i, row: bass, vel: vel * 0.7, material: low.p.material, piece: low.p.id });
    }
  }
  // home: the last bar ends on a C chord, played by the last piece
  const end = notes[notes.length - 1];
  for (const [row, vel] of [[0, 0.7], [2, 0.6], [7, 0.9]]) notes.push({ t: slots - 2, row, vel, material: end?.material ?? 'card', piece: end?.piece });
  return notes;
}

/** Jingle Bells, chorus (J. L. Pierpont, 1857, public domain), in C with a simple bass. */
export function jingleBells(): Note[] {
  const melody = 'E E E - E E E - E G C D E - - - F F F F F E E E E D D E D - G - E E E - E E E - E G C D E - - - F F F F F E E E G G F D C - - -';
  const row: Record<string, number> = { C: 7, D: 8, E: 9, F: 10, G: 11 };
  const notes: Note[] = melody.split(' ').flatMap((n, t): Note[] => (n === '-' ? [] : [{ t, row: row[n], vel: 0.9, material: 'card' }]));
  // one low note per half bar: C C C C F C G G(7)  C C C C F C G C
  const bass = [0, 4, 0, 4, 0, 4, 0, 4, 3, 5, 0, 4, 1, 4, 4, 6, 0, 4, 0, 4, 0, 4, 0, 4, 3, 5, 0, 4, 4, 6, 0, 4];
  bass.forEach((r, i) => i * 2 < 64 && notes.push({ t: i * 2, row: r, vel: 0.5, material: 'card' }));
  return notes.sort((a, b) => a.t - b.t);
}

export function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Knots over the skill ladder: Daycare, Kindergarten, Weekend crafter, Master, God-like. */
const ladder = (s: number, v: number[]): number => {
  const i = Math.min(3, Math.floor(Math.max(0, s) * 4));
  return v[i] + (v[i + 1] - v[i]) * (Math.max(0, Math.min(1, s)) * 4 - i);
};

export function punch(notes: readonly Note[], skill: number, seed = 1): Hole[] {
  const r = rng(seed);
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const dt = ladder(skill, [0.3, 0.13, 0.05, 0.01, 0]);
  const dy = ladder(skill, [0.34, 0.15, 0.07, 0.015, 0]);
  const ragged = ladder(skill, [1, 0.55, 0.25, 0.04, 0]);
  return notes.map((n) => ({
    t: n.t + gauss() * dt,
    row: Math.max(0, Math.min(14, n.row + gauss() * dy)),
    ragged: ragged * (0.5 + 0.5 * r()),
    r: 1 + gauss() * ragged * 0.16,
    vel: n.vel,
    material: n.material,
    piece: n.piece,
  }));
}

/** What the comb makes of the holes: off the line = two teeth, far off = the wrong one, torn = stutter or nothing. */
export function pluckHoles(holes: readonly Hole[], seed = 2): Pluck[] {
  const r = rng(seed);
  const out: Pluck[] = [];
  for (const h of holes) {
    const near = Math.round(h.row), off = Math.abs(h.row - near);
    const base = { t: h.t, material: h.material, piece: h.piece };
    const buzz = Math.max(0, h.ragged - 0.2);
    if (r() < h.ragged * 0.05) continue;
    if (off > 0.34) {
      // the hole straddles two teeth: both, a hair apart
      const other = Math.max(0, Math.min(14, near + (h.row > near ? 1 : -1)));
      out.push({ ...base, row: near, vel: h.vel * 0.7, buzz });
      out.push({ ...base, row: other, t: h.t + 0.1, vel: h.vel * 0.55, buzz });
    } else out.push({ ...base, row: near, vel: h.vel * (1 - off * 1.4), buzz: Math.max(buzz, off > 0.2 ? 0.6 : 0) });
    if (r() < h.ragged * 0.16) out.push({ ...base, row: near, t: h.t + 0.32, vel: h.vel * 0.45, buzz: 0.8 });
  }
  return out.sort((a, b) => a.t - b.t);
}
