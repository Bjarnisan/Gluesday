/**
 * The music box's tune, from the outlines of the card's own pieces. Each page is read left to right like a punched strip:
 * the melody follows the skyline (the higher an edge, the higher the note), and every half bar the piece underneath adds a
 * low one. Then a hand of the card's skill punches it: young hands put some holes on the wrong line. Pure.
 * Times are in slots (eighth notes) along the strip; rows are the comb's teeth (0 = lowest).
 */

/** A 15 note paper-strip movement: diatonic C5 .. C7. */
export const ROW_HZ = [523.25, 587.33, 659.26, 698.46, 783.99, 880, 987.77, 1046.5, 1174.66, 1318.51, 1396.91, 1567.98, 1760, 1975.53, 2093];
/** C D E G A over the whole comb: whatever the card looks like, it cannot clash. */
export const PENTA = [0, 1, 2, 4, 5, 7, 8, 9, 11, 12, 14];
/** The other teeth (F and B): where a wrong note lands, because it is heard as wrong. */
const WRONG = [3, 6, 10, 13];
export const SLOT_S = 0.2;

export type Material = 'card' | 'foil' | 'tissue' | 'kraft';

/** One outline on a page, in shares of the card (0..1 across and down). */
export interface Piece {
  id: string;
  ring: [number, number][];
  material: Material;
}

export interface Note {
  t: number;
  row: number;
  vel: number;
  material: Material;
  /** The pieces that hop when it sounds. */
  pieces: string[];
}

/** Where on the strip a page is read, and across which part of the card. */
export interface PageSpan {
  start: number;
  slots: number;
  x0: number;
  x1: number;
}

export interface Tune {
  notes: Note[];
  /** One per page given; a page with nothing on it has no slots. */
  spans: PageSpan[];
  /** The slot of the closing chord. */
  end: number;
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

const extent = (v: readonly number[]): [number, number] => v.reduce<[number, number]>(([a, b], x) => [Math.min(a, x), Math.max(b, x)], [Infinity, -Infinity]);

/** At least `least` wide, around the same middle. */
const widen = ([a, b]: [number, number], least: number): [number, number] => (b - a >= least ? [a, b] : [(a + b - least) / 2, (a + b + least) / 2]);

const covers = (p: Piece): boolean => {
  const [x0, x1] = extent(p.ring.map((q) => q[0])), [y0, y1] = extent(p.ring.map((q) => q[1]));
  return x1 - x0 > 0.85 && y1 - y0 > 0.85;
};

/** An empty card plays its own edge. */
const EDGE: Piece = { id: '', ring: [[0.04, 0.04], [0.96, 0.04], [0.96, 0.96], [0.04, 0.96]], material: 'card' };

export function compose(pages: readonly (readonly Piece[])[]): Tune {
  const used = pages.filter((p) => p.length).length;
  const notes: Note[] = [];
  const spans: PageSpan[] = [];
  let at = 0;
  for (const [n, page] of pages.entries()) {
    // (a sheet that covers the whole card would be the only skyline there is: it stays out if anything else is there)
    const small = page.filter((p) => !covers(p));
    const pieces = small.length ? small : page.length ? page : !used && n === 0 ? [EDGE] : [];
    if (!pieces.length) {
      spans.push({ start: at, slots: 0, x0: 0, x1: 1 });
      continue;
    }
    const slots = !used ? 24 : used === 1 ? 48 : 32;
    const xs = extent(pieces.flatMap((p) => p.ring.map((q) => q[0])));
    const [x0, x1] = widen([Math.max(0, xs[0]), Math.min(1, xs[1])], 0.5);
    const columns = Array.from({ length: slots }, (_, i) => {
      const x = x0 + ((i + 0.5) / slots) * (x1 - x0);
      return pieces
        .flatMap((p) => {
          const s = span(p.ring, x);
          return s ? [{ p, top: s[0], mid: (s[0] + s[1]) / 2 }] : [];
        })
        .sort((a, b) => a.top - b.top);
    });
    const [lo, hi] = widen(extent(columns.flatMap((c) => (c.length ? [c[0].top] : []))), 0.45);
    const step = (y: number): number => Math.max(0, Math.min(10, Math.round(((hi - y) / (hi - lo)) * 10)));
    let last = -9, flat = 0, sounded = -1, sinceRow = -9;
    for (let i = 0; i < slots; i++) {
      const hits = columns[i];
      if (!hits.length) {
        last = -9;
        continue;
      }
      const lead = hits[0], k = step(lead.top), beat = i % 2 === 0;
      const moved = Math.abs(k - last) > 1;
      if (beat || moved) {
        flat = k === last ? flat + 1 : 0;
        last = k;
        // a level edge walks down the chord and back instead of hammering one tooth
        const row = PENTA[Math.max(0, k + [0, -2, -1, -3][flat % 4])];
        if (row !== sounded || i - sinceRow > 1) {
          const vel = Math.max(0.5, Math.min(1, 0.45 + Math.sqrt(areaOf(lead.p.ring))));
          notes.push({ t: at + i, row, vel, material: lead.p.material, pieces: [lead.p.id] });
          (sounded = row), (sinceRow = i);
        }
      }
      if (i % 4 === 0) {
        const low = hits[hits.length - 1];
        const bass = PENTA[Math.max(0, Math.min(4, step(low.mid) - 4))];
        if (bass !== sounded) notes.push({ t: at + i, row: bass, vel: 0.5, material: low.p.material, pieces: [low.p.id] });
      }
    }
    spans.push({ start: at, slots, x0, x1 });
    at += slots + 4;
  }
  // home: a C chord, and everything hops
  const end = at - 2;
  const all = [...new Set(notes.flatMap((n) => n.pieces))];
  for (const [row, vel] of [[0, 0.8], [2, 0.65], [7, 0.95]]) notes.push({ t: end, row, vel, material: notes[0]?.material ?? 'card', pieces: all });
  return { notes: notes.sort((a, b) => a.t - b.t), spans, end };
}

export interface Hole extends Note {
  /** 0 clean .. 1 torn open. */
  ragged: number;
  /** Where the hole is drawn across the strip: `row`, or a little off the line. */
  y: number;
  /** Punched on the wrong line. */
  wrong: boolean;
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

/** How many of `n` notes a hand of this skill puts on the wrong line. */
export const wrongNotes = (n: number, skill: number): number => {
  const count = Math.round(ladder(skill, [0.2, 0.11, 0.05, 0.012, 0]) * n);
  return skill < 0.7 && n >= 4 ? Math.max(1, count) : count;
};

export function punch(notes: readonly Note[], skill: number, seed = 1): Hole[] {
  const r = rng(seed);
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const dt = ladder(skill, [0.2, 0.09, 0.035, 0.008, 0]);
  const dy = ladder(skill, [0.2, 0.12, 0.06, 0.01, 0]);
  const ragged = ladder(skill, [1, 0.55, 0.25, 0.04, 0]);
  // which ones go wrong (never the closing chord, so the tune still comes home)
  const order = notes.slice(0, -3).map((_, i) => ({ i, k: r() })).sort((a, b) => a.k - b.k);
  const wrong = new Set(order.slice(0, wrongNotes(notes.length, skill)).map((o) => o.i));
  return notes.map((n, i) => {
    const near = WRONG.filter((w) => Math.abs(w - n.row) <= 2);
    const row = !wrong.has(i) ? n.row : near.length ? near[Math.floor(r() * near.length)] : n.row > 7 ? n.row - 1 : n.row + 1;
    return { ...n, row, wrong: wrong.has(i), t: n.t + Math.max(-0.4, Math.min(0.4, gauss() * dt)), y: row + Math.max(-0.3, Math.min(0.3, gauss() * dy)), ragged: ragged * (0.5 + 0.5 * r()) };
  });
}

/** Seconds of standstill at both ends. */
export const LEAD_SLOTS = 6;

/**
 * The strip's position in slots every millisecond: a hand on a crank gets going, a young one surges and stalls, and it
 * stops a little after the last chord.
 */
export function cranking(end: number, skill: number): Float32Array {
  const wobble = Math.max(0, 0.75 - skill) / 0.75;
  const out: number[] = [];
  let at = -LEAD_SLOTS;
  for (let i = 0; ; i++) {
    const t = i / 1000;
    let v = i < 300 ? 0 : Math.min(1, 0.25 + (t - 0.3) / 0.5) / SLOT_S;
    v *= 1 + wobble * (0.16 * Math.sin(t * 4.7) + 0.08 * Math.sin(t * 11.3 + 1));
    if (at > end + 2) v *= Math.max(0, 1 - (at - end - 2) / 2);
    at += v / 1000;
    out.push(at);
    if (i > 300 && v < 0.3) break;
  }
  return Float32Array.from(out);
}

/** When slot `t` reaches the teeth, seconds; Infinity if the crank stops first. */
export function when(s: Float32Array, t: number): number {
  let lo = 0, hi = s.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (s[m] < t) lo = m + 1;
    else hi = m;
  }
  return lo < s.length ? lo / 1000 : Infinity;
}
