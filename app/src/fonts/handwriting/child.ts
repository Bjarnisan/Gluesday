/**
 * How a child of 4 to 7 writes (WrittenText.flow 3; Daycare and Kindergarten, TXT-25). Mostly capitals, drawn one line at a time: lines that do not
 * quite meet or run over, a round letter closed by a second try, a corner taken as a curve, now and then a small letter among them or one the wrong
 * way round. Where the room ends, the last letters are squeezed, turned down along the edge, or go on in the next line.
 * What is known and what is an estimate stands in the requirements. Pure (no DOM); flow.ts lays it out.
 */
import { hashSeed } from '../../util/random';
import { glyphFor } from './alphabet';

/** Below this skill a hand prints capitals; from CHILD_TO on nothing here applies. */
export const CAPITALS_TO = 0.35, CHILD_TO = 0.5;

/** Values at Daycare, Kindergarten, Weekend crafter. The last are flow.ts HAND's, or nothing. */
const KID = {
  sizeVar: [0.32, 0.13, 0.075],
  turn: [0.3, 0.09, 0.065],
  seat: [0.23, 0.085, 0.045],
  drift: [0.2, 0.09, 0.085],
  uphill: [6, 3, 1.7],
  warp: [1.3, 0.55, 0.6],
  tremor: [0.7, 0.3, 0.3],
  slantVar: [0.36, 0.13, 0.095],
  gapVar: [0.95, 0.45, 0.35],
  mirror: [0.25, 0.1, 0], // TXT-17, the owner's: of all letters that look another way in a mirror (turnedShare)
  restart: [0.04, 0.02, 0],
  lift: [1.4, 0.4, 0.45], // a whole stroke beside its place, glyph units
  ends: [2.3, 0.8, 0], // how far an end stops short or runs over, glyph units
  ring: [0.92, 0.6, 0], // of the round letters, how many do not close in one go
  corner: [0.45, 0.2, 0], // corners taken as a curve
  small: [0.14, 0.2, 0], // of the letters a child may know as small ones, how many it does
  first: [0.3, 0.16, 0], // the first letter larger than the rest
  space: [0.45, 1, 1], // between words, times the usual: a small child hardly leaves any
  lineOwn: [2.5, 1.2, 0], // each line its own way up or down, degrees
  squeeze: [0.45, 0.4, 0], // what becomes of a word with too little room
  down: [0.3, 0.2, 0],
  broken: [0.15, 0.08, 0],
} satisfies Record<string, [number, number, number]>;
export type KidKey = keyof typeof KID;

export function kid(k: KidKey, skill: number): number {
  const v = KID[k], x = Math.max(0, Math.min(1, skill * 2)) * 2, i = Math.min(1, Math.floor(x));
  return v[i] + (v[i + 1] - v[i]) * (x - i);
}
export const isKidKey = (k: string): k is KidKey => k in KID;

/** Characters that look another way in a mirror (not the small a, which would read as a D), and those among them that children turn round most: what looks to the left, and the S and the N. */
export const MIRRORED = 'BCDEFGJKLNPQRSZ2345679er', OFTEN = 'SNJZ37';
const MORE = 1.5, LESS = (MIRRORED.length - MORE * OFTEN.length) / (MIRRORED.length - OFTEN.length);
/** How often this one is turned round: more or less than the level's share, which is kept over all of them. */
export const turnedShare = (ch: string, skill: number): number => (MIRRORED.includes(ch) ? kid('mirror', skill) * (OFTEN.includes(ch) ? MORE : LESS) : 0);

/** One line at a time. What is not here is drawn as in alphabet.ts. */
const SHAPES: Record<string, string> = {
  A: '5.5,-15 0,0|5.5,-15 11,0|2,-5 9,-5',
  B: '0,-15 0,0|~0,-15 5.5,-14.4 7,-11.6 5.5,-8.6 0,-8|~0,-8 7,-7.2 8.8,-4 6.6,-0.8 0,0',
  D: '0,-15 0,0|~0,-15 6,-13.5 9.6,-7.5 6,-1.5 0,0',
  E: '0,-15 0,0|0,-15 7.5,-15|0,-7.8 6.5,-7.8|0,0 7.8,0',
  F: '0,-15 0,0|0,-15 7.8,-15|0,-8 6.2,-8',
  G: '~9.5,-12.5 6.5,-15 2,-13 0,-7.5 2,-2 6,0 9.6,-2.4 10,-6|10,-6 5.6,-6',
  I: '2,-15 2,0',
  J: '~7,-15 7,-5 6,-1.2 3.5,0 1,-1 0,-4',
  K: '0,-15 0,0|8.6,-15 0,-7|0.6,-7.4 9,0',
  L: '0,-15 0,0 8,0',
  M: '0,-15 0,0|0,-15 6,-5|6,-5 12,-15|12,-15 12,0',
  N: '0,-15 0,0|0,-15 10,0|10,-15 10,0',
  P: '0,-15 0,0|~0,-15 7,-14.2 8.8,-11 7,-7.8 0,-7',
  R: '0,-15 0,0|~0,-15 6.8,-14.2 8.6,-11.4 6.8,-8.6 0,-8|2,-8 9,0',
  U: '~0,-15 0,-5 1.5,-1 5,0 8.5,-1 10,-5 10,-15',
  V: '0,-15 5.5,0|11,-15 5.5,0',
  W: '0,-15 3.7,0|7.5,-12 3.7,0|7.5,-12 11.3,0|15,-15 11.3,0',
  Y: '0,-15 5,-7.5|10,-15 5,-7.5|5,-7.5 5,0',
  '1': '0.5,-11.5 4,-15 4,0',
  '4': '2.5,-15 0.5,-6 9.5,-6|7,-11 7,0',
};
/** The small letters a child may have picked up, chiefly from its own name. Not those that read as another letter (b d p q l). */
const SMALL: Record<string, string> = {
  a: '~7,-8.5 4,-10 1,-8.5 0,-5 1,-1 3.5,0 6,-1.5 7,-4|~7.2,-10.6 7.4,-4 7.7,-0.4 9,-0.3',
  e: '~0.4,-4.8 4,-5 7.5,-5.6 6.9,-8.6 4.2,-10 1.2,-8.6 0,-5 1,-1.5 4.2,0 7.5,-1.5',
  h: '0,-15 0,0|~0,-6.5 2.5,-9.5 5.5,-10 7.5,-8 8,-5 8,0',
  i: '1,-10 1,0|1,-14 1,-13.2',
  m: '0,-10 0,0|~0,-6.5 2,-9.5 4.5,-9.5 6,-7 6,0|~6,-6.5 8,-9.5 10.5,-9.5 12,-7 12,0',
  n: '0,-10 0,0|~0,-6.5 2.5,-9.5 5.5,-10 7.5,-8 8,-5 8,0',
  r: '0,-10 0,0|~0,-6 1.8,-9 4,-10 6,-9.3',
  t: '2.5,-14 2.5,0|0,-10 6,-10',
  u: '~0,-10 0,-4 1,-1 3.5,0 6,-1 8,-4|8,-10 8,0',
};

export interface KidGlyph { w: number; strokes: string[]; main: number; base: string; size: number; turned: boolean }

/** A character as this child draws it. `first`: of its word; `r` gives the accidents. */
export function kidGlyph(typed: string, skill: number, handSeed: number, first: boolean, r: () => number): KidGlyph | null {
  const big = typed.toUpperCase(), cap = [...big].length === 1 && skill < CAPITALS_TO ? big : typed;
  const knows = !first && cap !== typed && !!SMALL[typed] && hashSeed(handSeed, typed, 'small') / 4294967296 < 1.3 * kid('small', skill) && r() < 0.65;
  const ch = knows ? typed : cap, g = glyphFor(ch);
  if (!g) return null;
  const base = ch.normalize('NFD')[0], all = g[1].split('|');
  // (an accent, ring or dot over the letter stays: what the alphabet has beyond the bare letter)
  const marks = base === ch ? [] : all.slice(glyphFor(base)?.[1].split('|').length ?? all.length);
  const own = (knows ? SMALL : SHAPES)[base]?.split('|') ?? (marks.length ? all.slice(0, all.length - marks.length) : all);
  const soft = own.map((s) => (!s.startsWith('~') && s.split(' ').length > 2 && r() < kid('corner', skill) ? curved(s) : s));
  const strokes = [...soft, ...marks];
  return { w: g[0], strokes, main: strokes.length, base, size: knows ? 1.15 : 1, turned: r() < turnedShare(ch, skill) };
}

/** Straight lines whose corners are taken in a swing. */
function curved(s: string): string {
  const p = s.split(' ').map((q) => q.split(',').map(Number)), out = [p[0]];
  for (let i = 1; i < p.length - 1; i++) for (const [q, t] of [[p[i - 1], 0.3], [p[i + 1], 0.3]] as const) out.push([p[i][0] + (q[0] - p[i][0]) * t, p[i][1] + (q[1] - p[i][1]) * t]);
  return '~' + [...out, p[p.length - 1]].map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
}

type Pt = [number, number];
const gap = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** `p` without its last `by` units. */
function shortened(p: Pt[], by: number): Pt[] {
  let n = p.length, gone = 0;
  while (n > 2 && gone < by) gone += gap(p[n - 1], p[--n - 1]);
  return p.slice(0, n);
}
/** `p` carried on past its end, the way it was going. */
function longer(p: Pt[], by: number): Pt[] {
  const e = p[p.length - 1];
  let i = p.length - 2;
  while (i > 0 && gap(p[i], e) < 1.2) i--;
  const d = gap(p[i], e) || 1;
  return [...p, ...[0.5, 1].map((t): Pt => [e[0] + ((e[0] - p[i][0]) / d) * by * t, e[1] + ((e[1] - p[i][1]) / d) * by * t])];
}

/** One drawn line, in glyph units, as the hand of a child makes it: one path, or two where a ring is closed by a second try. */
export function kidStroke(p: Pt[], skill: number, r: () => number): Pt[][] {
  let long = 0;
  for (let i = 1; i < p.length; i++) long += gap(p[i], p[i - 1]);
  if (long < 4) return [p];
  const two = (): number => r() - 0.5 + (r() - 0.5);
  if (long > 16 && gap(p[0], p[p.length - 1]) < 0.5) {
    if (r() >= kid('ring', skill)) return [p];
    const how = r(), near = 0.5 + kid('ends', skill) * (0.5 + 0.5 * r());
    // it runs on over its own beginning, inside or outside of it
    if (how < 0.4) { const side = 0.5 * near * (r() < 0.5 ? -1 : 1), n = p.findIndex((q, i) => i > 3 && gap(q, p[0]) > 1.6 * near); return [[...p.slice(0, -2), ...p.slice(0, Math.max(3, n)).map(([x, y], i): Pt => [x, y - side * Math.min(1, i / 4)])]]; }
    const open = shortened(p, 1.1 * near);
    if (how < 0.7) return [open];
    // it stops short, and a second line closes it
    const a = open[Math.max(0, open.length - 5)], b = p[Math.min(p.length - 1, 5)], up = 0.35 * near;
    return [open, [0, 0.25, 0.5, 0.75, 1].map((t): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - up * Math.sin(Math.PI * t)])];
  }
  // (a bend goes less wrong than a straight line: an a or an e must not close up into an o)
  const far = kid('ends', skill) * (gap(p[0], p[p.length - 1]) < 0.9 * long ? 0.4 : 1), cut = (q: Pt[], by: number): Pt[] => (by < 0 ? shortened(q, Math.min(0.25 * long, -by)) : by > 0.05 ? longer(q, by) : q);
  // (the end goes wrong more than the beginning)
  return [cut(cut(p, (two() + 0.15) * far).reverse(), 0.5 * two() * far).reverse()];
}

/** What a child does with a word that no longer fits in its line. `room` and `long` in mm, `fit` letters would still go in, of `of`. */
export type AtEdge = 'squeeze' | 'down' | 'broken' | null;
export function atEdge(skill: number, u: number, room: number, long: number, fit: number, of: number, last: boolean): AtEdge {
  const s = kid('squeeze', skill), d = s + kid('down', skill), b = d + kid('broken', skill);
  if (u < s) return room > 0.62 * long ? 'squeeze' : null;
  if (u < d) return last && fit >= 2 && of - fit <= 3 ? 'down' : null;
  return u < b && fit >= 2 && of - fit >= 2 ? 'broken' : null;
}
/** Sizes of `n` letters that grow smaller towards the edge, so that widths `w` and the gaps come to `room`; the gaps close up with them. */
export function squeezed(w: number[], gapMm: number, room: number): number[] {
  const at = (e: number): number[] => w.map((_, i) => 1 + ((e - 1) * i) / Math.max(1, w.length - 1));
  const total = (e: number): number => at(e).reduce((a, k, i) => a + w[i] * k + (i ? gapMm * k : 0), 0);
  let lo = 0.3, hi = 1;
  for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (total(m) > room) hi = m; else lo = m; }
  const k = at(lo), over = room / Math.max(1e-6, total(lo));
  return over < 1 ? k.map((v) => v * over) : k;
}
