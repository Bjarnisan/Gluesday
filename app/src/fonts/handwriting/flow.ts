/**
 * The hand of writing made from now on (WrittenText.flow, NFR: handwriting that is no font): the shapes of alphabet.ts
 * written as one hand would. Where the pen would stay down a letter is one stroke (the stem of an n is gone over and the
 * shoulder grows out of it), corners are rounded by the speed of the hand, neighbours are joined by a practised writer,
 * every letter is bent a little its own way, the line climbs and sinks, and each point carries how hard the tip bore down
 * and how broad it touched: heavier going down, turning and stopping, lighter going up and running off.
 * Since flow 3 a child has shapes and ways of its own (child.ts).
 * Writing saved without the mark is laid out by write.ts, as it was. Pure (no DOM), lengths in mm.
 */
import type { MarkStroke, MarkTool } from '../../build/marks/types';
import { noise1 } from '../../build/marks/hand';
import { hashSeed, mulberry32 } from '../../util/random';
import { expand, glyphFor } from './alphabet';
import { atEdge, CAPITALS_TO, CHILD_TO, isKidKey, kid, kidGlyph, kidStroke, squeezed } from './child';
import { HANDS, type Hand } from './hands';
import { BAR, JOINED, joinsPair, O_ON, roomFor, sureOf, wayInto, type Way } from './joins';
import type { HandId } from '../../model/types';
import { level, tipWidth, type Squeeze, type WriteOptions, type Written } from './write';

/** Letters written another way than printed: one stroke where the pen stays down. A doubled point is a corner. */
const STEM_UP = '0,-0.3 0,-0.3 0.15,-3 0.6,-6.4';
const FLOW: Record<string, string> = {
  a: '~7,-8.3 4.6,-10 1.6,-9 0.1,-5.4 0.7,-1.4 3,0 5.4,-1.2 6.8,-4 7.2,-7.4 7.2,-10 7.2,-10 7,-5 7,-1.8 7.6,-0.2 8.6,-0.5',
  b: `~0,-15 0,-15 0,-8 ${STEM_UP} 2.8,-9.6 5.6,-9.8 7.8,-7 7.8,-3 5.5,-0.2 2.5,-0.2 0.3,-1.6`,
  d: '~7.9,-7.6 5.6,-9.8 2.6,-9.8 0.4,-7 0.2,-3 2.5,-0.2 5.4,-0.3 7.6,-2.6 8,-7 8,-11 8,-15 8,-15 8,-6 8,-1.6 8.6,-0.1 9.4,-0.7',
  e: '~0.4,-4.8 4,-5 7.5,-5.6 6.9,-8.6 4.2,-10 1.2,-8.6 0,-5 1,-1.5 4.2,0 7.5,-1.5',
  f: '~6,-13.8 4.4,-15 2.6,-13.8 2,-10.5 2,-5 1.9,0|0,-9 5,-9.2',
  g: '~7,-8.3 4.6,-10 1.6,-9 0,-5.4 0.8,-1.7 3.4,-0.7 5.6,-1.8 6.9,-5 7,-10 7,-10 7,-4 7,0.6 6.2,3.6 3.8,5 1.4,4',
  h: `~0,-15 0,-15 0,-8 ${STEM_UP} 2.8,-9.3 5.5,-10 7.4,-8.4 8,-5 8,-1.5 8.3,-0.2`,
  j: '~4,-10 4,-5 4,1 3.1,3.8 1.5,4.8 0,4|4,-14 4,-13.2',
  l: '~0.5,-15 0.5,-9 0.6,-2.8 1.3,-0.5 3,-0.3',
  m: `~0,-10 0,-10 0,-5 ${STEM_UP} 2.4,-9.3 4.5,-9.7 5.8,-8 6,-5 6,-0.3 6,-0.3 6.1,-3 6.6,-6.4 8.6,-9.3 10.7,-9.7 11.9,-7.8 12,-4 12,0`,
  n: `~0,-10 0,-10 0,-5 ${STEM_UP} 2.8,-9.3 5.5,-10 7.4,-8.4 8,-5 8,-1.5 8.3,-0.2`,
  o: '~4.8,-9.9 1.6,-9 0,-5.2 0.8,-1.4 3.8,0 6.8,-1.2 8,-4.8 7.2,-8.4 4.6,-10.1 3,-9.3',
  p: '~0,-10 0,-10 0,-2 0,5 0,5 0,-1 0.3,-5.6 1.2,-8.2 3,-9.8 5.6,-9.8 7.8,-7 7.8,-3 5.5,-0.2 2.6,-0.2 0.3,-1.8',
  q: '~7.9,-7.6 5.6,-9.8 2.6,-9.8 0.4,-7 0.2,-3 2.5,-0.2 5.4,-0.3 7.6,-2.6 8,-7 8,-10 8,-10 8,-3 8,5',
  r: `~0,-10 0,-10 0,-5 ${STEM_UP} 2,-9 4,-10 6,-9.2`,
  t: '~2.5,-14 2.5,-8 2.6,-2.8 3.4,-0.5 5,0 6.8,-1|0,-10 6,-10',
  u: '~0,-10 0,-7 0.1,-3.4 1.2,-0.8 3.5,0 6,-1.2 7.5,-4 8,-7.5 8,-10 8,-10 8,-5 8,-1.6 8.6,-0.2 9.2,-0.5',
  y: '~0,-10 0.6,-6 1.6,-2 3.6,-0.4 6,-1.6 7.4,-5 8,-10 8,-10 7.6,-3 6.4,2 4.2,4.6 1.6,4.8',
  O: '~5.4,-14.9 1.6,-13 0,-7.6 1.4,-2 4.8,0 8.4,-1.8 10,-7.2 8.8,-12.8 5.6,-15.1 3.6,-14.2',
};
/** A writer who joins: from these (their first stroke ends at the line) into those (theirs begins at the left). Not into h, i,
 * j, k, l or t: a stroke up into a lone or tall stem draws a u ("hello" read "heuo"). */
const OUT = 'acdehiklmnutzx';
const IN = 'emnpruvwy';

/** Values at Daycare, Kindergarten, Weekend crafter, Master, God-like. */
const HAND = {
  sizeVar: [0.2, 0.09, 0.075, 0.035, 0],
  turn: [0.22, 0.06, 0.065, 0.025, 0],
  seat: [0.17, 0.055, 0.045, 0.015, 0], // one letter off the line, share of the cap height
  drift: [0.2, 0.05, 0.085, 0.045, 0], // the line climbs and sinks
  uphill: [7, 1.2, 1.7, 0.7, 0], // degrees
  warp: [1.5, 0.65, 0.6, 0.28, 0], // how much a letter is bent out of its shape, glyph units
  tremor: [1, 0.8, 0.3, 0.14, 0],
  round: [0.2, 0.3, 0.6, 0.75, 0.75], // how far the hand's speed rounds a corner, glyph units
  slant: [0, 0, 0.1, 0.19, 0.19],
  slantOwn: [0, 0.06, 0.16, 0.08, 0], // between one person and the next
  slantVar: [0.18, 0.06, 0.095, 0.03, 0],
  join: [0, 0, 0.4, 0.92, 0.97],
  pairs: [0, 0, 0.65, 0.95, 1], // flow 2: of the pairs this hand can join, how many it does
  dyn: [0.45, 0.35, 1.15, 1.25, 0.95], // how much width and weight follow the movement: a child bears down evenly
  gapVar: [0.5, 0.2, 0.35, 0.18, 0],
  narrow: [1, 1.02, 0.95, 0.88, 0.88],
  flick: [0.05, 0, 0.3, 0.45, 0.3], // strokes that run off instead of stopping
} satisfies Record<string, number[]>;

function at(k: keyof typeof HAND, skill: number): number {
  const v = HAND[k];
  const x = Math.max(0, Math.min(1, skill)) * 4;
  const i = Math.min(3, Math.floor(x));
  return v[i] + (v[i + 1] - v[i]) * (x - i);
}

/** A child's hand since flow 3 (child.ts). */
const isKid = (o: WriteOptions): boolean => o.flow === 3 && o.skill < CHILD_TO;
/** The values of this piece of writing: a child's where it has its own. */
const valuesOf = (o: WriteOptions) => (k: keyof typeof HAND): number => (isKid(o) && isKidKey(k) ? kid(k, o.skill) : at(k, o.skill));

/** Weight of a tip at rest [pressure, width it gains at a stop]. A wax stick is borne on lightly in small writing: the paper's tooth shows. */
const PEN: Record<MarkTool, { p: number; pool: number; wide: number }> = {
  felt: { p: 0.72, pool: 0.08, wide: 1 },
  crayon: { p: 0.69, pool: 0.03, wide: 0.86 },
  pencil: { p: 0.78, pool: 0, wide: 1 },
  ballpoint: { p: 0.76, pool: 0, wide: 1 },
  poster: { p: 0.8, pool: 0.06, wide: 0.78 },
};

type Pt = [number, number];
interface Path {
  pts: Pt[];
  color: string;
  n: number;
  si: number;
  /** size against the asked size */
  m: number;
  dot: boolean;
}
interface Letter {
  ch: string;
  base: string;
  /** strokes in mm, baseline origin at the letter's left; the first `main` are written at once, the rest after the word */
  strokes: Pt[][];
  main: number;
  width: number;
  left: number;
  /** size against the asked size, and mm to one glyph unit */
  m: number;
  unit: number;
  /** The pen goes on into the next letter (flow 2). */
  on?: boolean;
  /** Turned down along the edge of the card: this far under its line, mm (child.ts). */
  down?: number;
}

/** A glyph's stroke, followed closely (glyph units). */
export function follow(part: string): Pt[] {
  const curve = part.startsWith('~');
  let P = part.slice(curve ? 1 : 0).split(' ').map((p) => p.split(',').map(Number) as Pt);
  if (!curve) P = P.flatMap((p, i) => (i > 0 && i < P.length - 1 ? [p, p] : [p]));
  const get = (i: number) => P[Math.max(0, Math.min(P.length - 1, i))];
  const out: Pt[] = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    if (len < 1e-6) continue;
    const n = Math.max(1, Math.ceil(len / 0.35));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((d) => 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t3)) as Pt);
    }
  }
  out.push(P[P.length - 1]);
  return out;
}

/** The hand of this piece of writing. A child prints: of the hand it will have it shows only the lean and the width, but capitals it can write. */
function handFor(o: WriteOptions): Hand | null {
  const h = o.hand && o.hand !== 'plain' ? HANDS[o.hand] : null;
  const child = isKid(o) && o.skill < CAPITALS_TO;
  if (!h || (!child && (o.skill >= 0.35 || h.capitals))) return h;
  return { ...h, own: {}, ...(child ? { capitals: undefined } : {}), slant: h.slant * 0.5, wide: 0.5 + 0.5 * h.wide, gap: 1, small: 1, tall: 1, join: 0, loose: 1, flick: undefined };
}

/** How this letter is joined (flow 2): whose hand it is, and whether the pen goes on into the next one. */
interface Joining { who: HandId; on: boolean }

/** The strokes of a character as this hand writes it, and how many of them it writes at once. */
function parts(typed: string, hand: Hand | null, how?: Joining): { w: number; strokes: string[]; main: number; base: string; size: number } | null {
  // (small capitals: a letter that has a capital is written as that, smaller; ß stays)
  const big = typed.toUpperCase(), size = hand?.capitals && big !== typed && big.length === 1 ? hand.capitals : 1, ch = size < 1 ? big : typed;
  const g = glyphFor(ch);
  if (!g) return null;
  const base = ch.normalize('NFD')[0];
  let strokes = g[1].split('|');
  const plain = glyphFor(base)?.[1].split('|').length ?? strokes.length;
  let own = base === ch ? strokes.length : base === 'i' ? 1 : plain;
  let flow = (hand?.own[base] ?? FLOW[base])?.split('|');
  // (letters that had no shape to be joined with, and an o that goes on into the next letter)
  const o = how?.on && how.who !== 'school' && how.who !== 'hurried' ? O_ON : (hand?.own.o ?? FLOW.o);
  if (how && (base === 'ø' || (base === 'o' && how.on))) flow = base === 'ø' ? [o, BAR] : [o];
  else if (how) flow = ((how.who === 'school' || how.who === 'hurried' ? JOINED[how.who][base] : undefined) ?? JOINED.all[base])?.split('|') ?? flow;
  // (no dot under an accent)
  if (flow && base === 'i' && ch !== 'i') flow = flow.slice(0, 1);
  if (flow) {
    strokes = [...flow, ...strokes.slice(own)];
    own = flow.length;
  }
  // (dots, crossbars and accents come when the word is down)
  const later = (how ? 'ijtfxÆø' : 'ijtfxÆ').includes(base) ? 1 : own;
  return { w: g[0], strokes, main: Math.max(1, Math.min(later, own)), base, size };
}

function letter(ch: string, o: WriteOptions, index: number, capMm: number, m: number, hand: { slant: number; wide: number; whose: Hand | null }, how?: Joining, first = false): Letter | null {
  const child = isKid(o), kr = mulberry32(hashSeed(o.seed, ch, index, 'child')), v = valuesOf(o);
  const g = child && o.skill < CAPITALS_TO ? kidGlyph(ch, o.skill, o.handSeed, first, kr) : parts(ch, hand.whose, how), who = hand.whose;
  if (!g) return null;
  const r = mulberry32(hashSeed(o.seed, ch, index, 'flow'));
  const s = o.skill;
  const spread = (0.6 + o.wonkiness) * (who?.loose ?? 1);
  const two = () => r() - 0.5 + (r() - 0.5); // -1..1, mostly small
  const unit = (capMm * m * g.size) / 15;
  // (small letters of this hand are higher or lower than usual, and so is what stands up out of them)
  const low_ = who && /\p{Ll}/u.test(ch) && g.size === 1 ? who : null, top = low_ ? 10 * low_.small : 10;
  const k = unit * (1 + two() * 2 * v('sizeVar'));
  const turn = two() * v('turn') * spread;
  const seat = two() * v('seat') * spread * capMm * m;
  const slant = at('slant', s) + hand.slant + two() * v('slantVar') * spread;
  const mirrored = child ? 'turned' in g && g.turned : r() < level('mirror', s) && /[BCDEFGJKLNPRSZabdpqsz2345679?]/.test(ch);
  const lift = child ? kid('lift', s) : level('lift', s);
  const restarted = r() < (child ? kid('restart', s) : level('restart', s));
  // this time's shape: a slow bend that leaves what was joined joined, its own width and height
  const A = v('warp') * spread;
  const ph = [r(), r(), r(), r(), r(), r()].map((v) => v * 6.28);
  const wx = 1 + two() * 0.16 * Math.min(1, A * 1.6), hi = 1 + two() * 0.18 * Math.min(1, A * 1.6), low = 1 + two() * 0.24 * Math.min(1, A * 1.6);
  const bend = (x: number, y: number): Pt => [
    x * wx * (who?.wide ?? 1) + A * (0.75 * Math.sin(y * 0.27 + ph[0]) + 0.45 * Math.sin(y * 0.62 + x * 0.21 + ph[1])),
    (y < -10 ? -top + (y + 10) * hi * (low_?.tall ?? 1) : y > 0 ? y * low : (y * top) / 10) + A * (0.65 * Math.sin(x * 0.34 + ph[2]) + 0.35 * Math.sin(x * 0.57 + y * 0.3 + ph[3])),
  ];
  const cos = Math.cos(turn), sin = Math.sin(turn);
  const place = ([x, y]: Pt): Pt => {
    const px = (x * hand.wide - y * slant) * k, py = y * k;
    return [px * cos - py * sin, px * sin + py * cos + seat];
  };
  const strokes: Pt[][] = [];
  let main = 0;
  g.strokes.forEach((part, pi) => {
    const lx = two() * lift, ly = two() * lift;
    const drawn = child ? kidStroke(follow(part), s, kr) : [follow(part)];
    const [pts, again] = drawn.map((p) => p.map(([x, y]) => {
      const [bx, by] = bend(mirrored ? g.w - x : x, y);
      return place([bx + lx, by + ly]);
    }));
    if (restarted && pi === 0 && pts.length > 1) {
      const off = 0.13 * capMm * m;
      strokes.push(pts.slice(0, Math.max(2, Math.ceil(pts.length * 0.3))).map(([x, y]) => [x - off, y - off * 0.4] as Pt));
      main++;
    }
    strokes.push(pts);
    if (pi < g.main) main++;
    if (again) { strokes.push(again); main++; }
  });
  let lo = Infinity, hix = -Infinity;
  // (letters that lean stand as close as upright ones: their room is measured along the lean. The plain hand did not know.)
  const lean = who ? at('slant', s) + hand.slant : 0;
  for (const st of strokes) for (const [x, y] of st) {
    lo = Math.min(lo, x + y * lean);
    hix = Math.max(hix, x + y * lean);
  }
  const tuck = g.base === 'j' ? 2.5 * k : 0;
  return { ch, base: g.base, strokes, main, m, unit: k, width: hix - lo - tuck, left: lo + tuck };
}

const lengthOf = (p: Pt[]): number => p.reduce((a, q, i) => (i ? a + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);

/** The path in even steps. */
function even(p: Pt[], step: number): Pt[] {
  const total = lengthOf(p), n = Math.max(1, Math.ceil(total / step));
  const out: Pt[] = [p[0]];
  let i = 1, gone = 0;
  for (let k = 1; k < n; k++) {
    const want = (total * k) / n;
    let d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    while (gone + d < want && i < p.length - 1) {
      gone += d;
      i++;
      d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    }
    const t = d > 0 ? (want - gone) / d : 0;
    out.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t]);
  }
  out.push(p[p.length - 1]);
  return out;
}

/** A hand in motion cuts its corners; where it sets down and stops it is where it meant to be. */
function rounded(p: Pt[], sigma: number): Pt[] {
  if (sigma <= 0.3) return p;
  const reach = Math.ceil(sigma * 2);
  return p.map((q, i) => {
    const w = Math.min(reach, i, p.length - 1 - i);
    let x = 0, y = 0, sum = 0;
    for (let j = -w; j <= w; j++) {
      const g = Math.exp((-j * j) / (2 * sigma * sigma));
      x += p[i + j][0] * g;
      y += p[i + j][1] * g;
      sum += g;
    }
    return w ? [x / sum, y / sum] : q;
  });
}

/** [x, y, pressure, width] along a path: what the movement does to the line. */
function weigh(path: Pt[], tool: MarkTool, tip: number, unit: number, skill: number, seed: number, off?: number): number[][] {
  const step = Math.max(0.15, 0.55 * unit);
  const p = rounded(even(path, step), (at('round', skill) * unit) / step);
  const r = mulberry32(seed), pen = PEN[tool], dyn = at('dyn', skill), steady = skill >= 0.999;
  const nw = noise1(seed + 1), np = noise1(seed + 2);
  const total = lengthOf(p), flick = total > 3 * tip && r() < (off === undefined ? at('flick', skill) : off * Math.min(1, 0.4 + at('flick', skill)));
  const span = Math.max(1, Math.round((1.3 * unit) / step));
  let s = 0;
  return p.map(([x, y], i) => {
    if (i) s += Math.hypot(x - p[i - 1][0], y - p[i - 1][1]);
    const a = p[Math.max(0, i - span)], b = p[Math.min(p.length - 1, i + span)];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const down = Math.max(0, (b[1] - a[1]) / d), up = Math.max(0, (a[1] - b[1]) / d);
    let turned = Math.abs(Math.atan2(b[1] - y, b[0] - x) - Math.atan2(y - a[1], x - a[0]));
    if (turned > Math.PI) turned = 2 * Math.PI - turned;
    const slow = i && i < p.length - 1 ? Math.min(1, turned / 1.3) : 0;
    let wide = 1 + dyn * (0.22 * down - 0.2 * up + 0.14 * slow) + (steady ? 0 : 0.14 * nw(s / (5 * unit)));
    let press = pen.p + dyn * (0.13 * down - 0.15 * up + 0.12 * slow) + (steady ? 0 : 0.09 * np(s / (8 * unit)));
    // set down, then stopped or run off
    const from = Math.max(0, 1 - s / (1.3 * tip)), to = Math.max(0, 1 - (total - s) / ((flick ? 3.5 : 1.3) * tip));
    if (tool === 'felt' || tool === 'poster') wide += pen.pool * from * (tool === 'poster' ? -1 : 1);
    else press *= 1 - 0.18 * from;
    if (flick) {
      wide *= 1 - 0.45 * to * dyn;
      press *= 1 - 0.35 * to;
    } else {
      wide += pen.pool * to;
      press += 0.1 * to;
    }
    return [x, y, Math.max(0.2, Math.min(1, press)), Math.max(0.45, Math.min(1.6, wide)) * pen.wide];
  });
}

/** The pen stays down from the end of one letter into the beginning of the next. 'over': that begins at its top right, so the line goes up over the letter and back. */
function join(a: Pt[], b: Pt[], way: Way): Pt[] {
  const p = a[a.length - 1], q = b[0];
  const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const off = (of: Pt, x: number, y: number): Pt => [of[0] + d * x, of[1] + d * y];
  const [c1, c2]: [Pt, Pt] = way === 'over' ? [off(p, 0.45, 0.08), off(q, -0.5, -0.02)]
    : way === 'up' ? [[q[0] - d * 0.06, p[1] + d * 0.12], off(q, 0.04, 0.4)] // (along the line first, then close beside the stem)
      : way === 'across' ? [[p[0] + (q[0] - p[0]) * 0.45, p[1] + (q[1] - p[1]) * 0.15], [q[0] - (q[0] - p[0]) * 0.3, q[1] - (q[1] - p[1]) * 0.4]]
        : [off(p, 0.45, 0.08), off(q, -0.22, 0.34)];
  const mid: Pt[] = [];
  for (let k = 1; k < 10; k++) {
    const t = k / 10, u = 1 - t;
    mid.push([0, 1].map((i) => u * u * u * p[i] + 3 * u * u * t * c1[i] + 3 * u * t * t * c2[i] + t * t * t * q[i]) as Pt);
  }
  return [...a, ...mid, ...b];
}

type Placed = { l: Letter; x: number; n: number; first: boolean };

export function layoutFlow(o: WriteOptions, q: Squeeze): Written {
  const s = o.skill, child = isKid(o), v = valuesOf(o);
  const capMm = o.sizeMm * level('size', s);
  const hr = mulberry32(o.handSeed >>> 0);
  const who = handFor(o), into = who?.in ?? IN, from_ = who?.out ?? OUT, far = who?.join === 1 ? 1.05 : 0.65;
  // (whose hand it is says how it leans; how one such writer differs from the next is less)
  const own = who ? 0.4 : 1, hand = { slant: (hr() - 0.45) * own * at('slantOwn', s) + (who?.slant ?? 0), wide: (0.9 + hr() * 0.2) * at('narrow', s), whose: who };
  const joins = who?.join === undefined ? at('join', s) : who.join === 1 ? (s >= 0.7 ? 1 : 0.9) : who.join;
  const gr = mulberry32(hashSeed(o.seed, 'gaps', 'flow'));
  const jr = mulberry32(hashSeed(o.seed, 'joins'));
  // (since flow 2 a hand joins the same pairs every time: joins.ts. A less practised writer with no joined hand of their own does so with some pairs only, always the same)
  const whose: HandId = o.hand ?? 'plain', byPair = (o.flow ?? 1) >= 2 && joins > 0;
  const base = (ch: string | undefined): string => (ch ?? ' ').normalize('NFD')[0];
  const paired = (a: string, b: string | undefined, i: number): boolean => {
    const from = base(a), into = base(b);
    if (!byPair || !joinsPair(whose, from, into) || (whose === 'plain' && hashSeed(o.handSeed, from, into, 'pair') / 4294967296 >= at('pairs', s))) return false;
    return s >= 0.999 || hashSeed(o.seed, i, 'joined') / 4294967296 < sureOf(whose);
  };
  const sizeAt = (t: number) => q.all * (t <= q.from ? 1 : 1 + ((q.end - 1) * (t - q.from)) / Math.max(1e-6, 1 - q.from));
  const words = o.text.replace(/\r/g, '').split('\n').map((p) => p.split(/[ \t]+/).filter(Boolean).map((w) => [...w.normalize('NFC')].flatMap((c) => [...expand(c)])));
  const total = Math.max(1, words.flat(2).length - 1);

  const lines: { items: Placed[]; width: number; m: number }[] = [];
  let line: Placed[] = [];
  let width = 0;
  let index = 0;
  let written = 0;
  let m = sizeAt(0);
  const flush = () => {
    lines.push({ items: line, width, m: line.length ? Math.max(...line.map((i) => i.l.m)) : m });
    line = [];
    width = 0;
  };
  const er = mulberry32(hashSeed(o.seed, 'edge')), final = words.flat().length;
  let nth = 0;
  for (const paragraph of words) {
    for (const word of paragraph) {
      nth++;
      const letters: Letter[] = [];
      word.forEach((ch, i) => {
        // (a child begins large)
        m = sizeAt(index / total) * (child ? 1 + kid('first', s) * Math.max(0, 1 - index / 3) : 1);
        const on = paired(ch, word[i + 1], index), l = letter(ch, o, index++, capMm, m, hand, byPair ? { who: whose, on } : undefined, i === 0);
        if (l) letters.push(byPair ? { ...l, on } : l);
      });
      const gap = ((level('gap', s) * (who?.gap ?? 1) * capMm) / 15 + o.letterSpacing * capMm * 0.6) * m;
      const space = ((10 * capMm) / 15) * m;
      const long = letters.reduce((a, l) => a + l.width + gap, -gap);
      let close = 1, breakAt = -1, downAt = -1;
      if (width > 0 && width + space + long > o.maxWidthMm) {
        const room = o.maxWidthMm - width - space;
        let fit = 0, used = 0;
        while (fit < letters.length && used + letters[fit].width <= room) used += letters[fit++].width + gap;
        const then = child ? atEdge(s, er(), room, long, fit, letters.length, nth === final) : null;
        if (then === 'squeeze') {
          const ks = squeezed(letters.map((l) => l.width), 0.7 * gap, room);
          letters.forEach((l, i) => Object.assign(l, { strokes: l.strokes.map((st) => st.map(([x, y]): Pt => [x * ks[i], y * ks[i]])), width: l.width * ks[i], left: l.left * ks[i], unit: l.unit * ks[i] }));
          close = 0.7 * ks[ks.length - 1];
        } else if (then === 'broken') breakAt = fit;
        else if (then === 'down') downAt = fit;
        else flush();
      }
      // (a child's gaps are uneven; at Kindergarten a space stays wider than any gap between letters)
      if (width > 0) width += close < 1 ? space : space * (child ? kid('space', s) : 1) * (1 + (child ? 0.5 * gr() * v('gapVar') : (gr() - 0.5) * (at('gapVar', s) + 0.1)) * (s < 0.999 ? 1 : 0));
      let previous: Letter | null = null;
      for (const [i, l] of letters.entries()) {
        if (i === breakAt) {
          flush();
          previous = null;
        }
        if (downAt >= 0 && i >= downAt && previous) {
          // (under the letter before, its middle under that one's)
          const from: Placed = line[line.length - 1];
          line.push({ l: { ...l, down: (from.l.down ?? 0) + capMm * m * 1.22 }, x: from.x + (from.l.width - l.width) / 2, n: written++, first: false });
          previous = l;
          continue;
        }
        const g = gap * close * (1 + (close < 1 ? 0 : (gr() - 0.5) * 2 * v('gapVar'))) + (previous?.on ? roomFor(whose) * capMm * m : 0);
        if (width > 0 && long > o.maxWidthMm && width + g + l.width > o.maxWidthMm) {
          flush();
          previous = null;
        }
        const x = width + (previous ? g : 0);
        line.push({ l, x, n: written++, first: !previous });
        width = x + l.width;
        previous = l;
      }
    }
    flush();
  }

  const spacing = Math.max(o.lineSpacing, 1.15 + v('seat') + v('drift') * 0.6);
  const tip = tipWidth(o.tool, capMm);
  const widest = Math.max(0, ...lines.map((l) => l.width));
  const reach = (ln: (typeof lines)[number], pick: (...v: number[]) => number) => pick(0, ...ln.items.flatMap(({ l }) => l.strokes.flatMap((st) => st.map((p) => p[1]))));
  const baselines: number[] = [0];
  for (let i = 1; i < lines.length; i++)
    baselines.push(baselines[i - 1] + Math.max(capMm * lines[i].m * spacing, reach(lines[i - 1], Math.max) - reach(lines[i], Math.min) + (tip + 0.04 * capMm) * lines[i].m));
  const cap0 = capMm * (lines[0]?.m ?? 1);
  const top = -(baselines[baselines.length - 1] + cap0) / 2;
  const strokes: MarkStroke[] = [];
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  // (a child's line may as well sink, and each goes its own way)
  const way = child && hashSeed(o.seed, 'sinks') % 10 < 3 ? -1 : 1, rise = v('uphill') * (0.5 + hr()) * way;
  const slopeOf = (li: number): number => Math.tan(((rise + (child ? kid('lineOwn', s) * ((hashSeed(o.seed, li, 'rise') % 1000) / 500 - 1) : 0)) * Math.PI) / 180);
  const wave = noise1(hashSeed(o.seed, 'line')), lean = noise1(hashSeed(o.seed, 'lean'));
  const emit = (path: Path, unit: number) => {
    const span = Math.max(...path.pts.map((p) => Math.hypot(p[0] - path.pts[0][0], p[1] - path.pts[0][1])));
    // a full stop or the dot of an i is pressed down and turned, or it would be next to nothing
    const dot = span < 0.12 * capMm * path.m;
    const widthMm = tipWidth(o.tool, capMm * path.m) * (dot ? 1.2 : 1);
    const seed = hashSeed(o.seed, path.n, path.si) % 100000;
    const points = dot ? path.pts.map((p) => [p[0], p[1], 1]) : weigh(path.pts, o.tool, widthMm, unit, s, seed, who?.flick);
    for (const p of points) {
      box[0] = Math.min(box[0], p[0]);
      box[1] = Math.min(box[1], p[1]);
      box[2] = Math.max(box[2], p[0]);
      box[3] = Math.max(box[3], p[1]);
    }
    strokes.push({
      tool: o.tool,
      color: path.color,
      widthMm,
      points,
      skill: s,
      shake: s >= 0.999 ? 0 : ((capMm * path.m) / 15) * v('tremor'),
      seed,
      flow: true,
      ...(s >= 0.999 ? { clean: true } : {}),
    });
  };
  lines.forEach((ln, li) => {
    const x0 = o.align === 'left' ? -widest / 2 : o.align === 'right' ? widest / 2 - ln.width : -ln.width / 2;
    const slope = slopeOf(li), base = top + cap0 + baselines[li] + (ln.width / 2) * slope;
    const drift = (x: number) => v('drift') * (who?.loose ?? 1) * capMm * wave(x / (3.2 * capMm) + li * 17.3 + 0.5);
    // one word: what is written at once, then its dots and bars
    let down: (Path & { unit: number; base?: string })[] = [], after: (Path & { unit: number })[] = [], open: (Path & { unit: number; base: string }) | null = null, before: Letter | null = null;
    const word = () => {
      for (const p of [...down, ...after]) emit(p, p.unit);
      down = [];
      after = [];
      open = null;
    };
    for (const item of ln.items) {
      const { l, x, n } = item;
      if (item.first) word();
      const color = o.colorOf(n);
      const slant = 0.07 * lean(x / (6 * capMm) + li * 7) * (s < 0.999 ? 1 - s : 0);
      const move = (p: Pt): Pt => {
        const px = x0 + x + p[0] - l.left, py = p[1] + (l.down ?? 0);
        return [px - p[1] * slant, base + py - x * slope + drift(px - x0)];
      };
      l.strokes.forEach((st, si) => {
        const path = { pts: st.map(move), color, n, si, m: l.m, dot: false, unit: l.unit };
        if (si >= l.main) after.push(path);
        else if (byPair) {
          // (not on over the end of a line, where a word was broken)
          const from = open?.pts[open.pts.length - 1], to = path.pts[0];
          if (si === 0 && open && from && before?.on && !item.first && open.color === color && to[0] > from[0] - 0.12 * capMm && to[0] - from[0] < 1.3 * capMm) {
            open.pts = join(open.pts, path.pts, wayInto(whose, l.base));
            open.base = l.base;
          } else down.push((open = { ...path, base: l.base }));
        }
        else if (si === 0 && open && into.includes(l.base) && from_.includes(open.base) && open.color === color && jr() < joins) {
          const from = open.pts[open.pts.length - 1], to = path.pts[0];
          if (to[0] > from[0] - 0.05 * capMm && to[0] - from[0] < far * capMm) open.pts = join(open.pts, path.pts, who && 'acdgoq'.includes(l.base) ? 'over' : 'swing');
          else down.push((open = { ...path, base: l.base }));
          open.base = l.base;
        } else down.push((open = { ...path, base: l.base }));
      });
      before = l;
    }
    word();
  });
  const pad = tip * 1.5 + capMm * 0.14;
  const squeeze: [number, number] = [sizeAt(1), sizeAt(0)];
  if (!strokes.length) return { strokes, box: [-pad, -pad, pad, pad], lines: [], squeeze };
  return {
    strokes,
    box: [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad],
    lines: lines.map((l) => l.items.map((i) => i.l.ch).join('')),
    squeeze,
  };
}
