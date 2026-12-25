/**
 * One trip through the post (docs/GOLD_AND_POST.md 2): from one number, which corner went first into the sack, how the sorting
 * belts ran and where the postmark landed; from the roughness, how far all of it goes. The creases (post/sheet.ts) and the
 * marks (craftbox/postSprite.ts) are both made from this, so they fit together. Pure. Card mm, (0, 0) its upper left corner.
 */
import { hashSeed } from '../util/random';

export const roll = (seed: number, k: string | number): number => hashSeed(seed, 'post', k) / 4294967296;

/** A dog ear: the fold crosses the edges `a` mm along and `b` mm down from the corner. */
export interface Bent {
  corner: 0 | 1 | 2 | 3;
  /** Legs along the top/bottom edge and along the side, mm. */
  a: number;
  b: number;
  /** How far the tip still stands up (rad), and how sharply it was bent. */
  lift: number;
  sharp: number;
}

/** A soft crease: a line of the card (a point, its direction) over `from..to` mm; + = a ridge. */
export interface Line {
  x: number;
  y: number;
  dx: number;
  dy: number;
  from: number;
  to: number;
  sharp: number;
  up: 1 | -1;
}

export interface Trip {
  w: number;
  h: number;
  seed: number;
  /** 0 gentle .. 1 rough. */
  rough: number;
  bent: Bent[];
  creases: Line[];
  /** How far each corner is worn round, mm (clockwise from the upper left). */
  blunt: [number, number, number, number];
  /** The corner that went first: it has the most of everything. */
  lead: 0 | 1 | 2 | 3;
  /** The belts ran along the card's long side. */
  along: 'x' | 'y';
  stamp: { x: number; y: number; r: number; turn: number };
}

export const cornerAt = (w: number, h: number, c: number): [number, number] => [c === 1 || c === 2 ? w : 0, c >= 2 ? h : 0];

export function planTrip(seed: number, rough: number, w: number, h: number): Trip {
  const t = Math.min(1, Math.max(0, rough));
  const r = (k: string | number) => roll(seed, k);
  const lead = Math.floor(r('lead') * 4) as 0 | 1 | 2 | 3;
  const small = Math.min(w, h) / 105;
  const count = t < 0.35 ? 1 : t < 0.75 ? 1 + (r('n') < 0.6 ? 1 : 0) : 2 + (r('n') < 0.7 ? 1 : 0);
  // (first the lead corner, then the one opposite it, which the same jolt caught)
  const order = [lead, (lead + 2) % 4, (lead + (r('side') < 0.5 ? 1 : 3)) % 4] as const;
  const bent: Bent[] = order.slice(0, count).map((corner, i) => {
    const reach = (6 + 15 * t) * (i ? 0.45 + 0.25 * r(`size${i}`) : 0.9 + 0.2 * r('size')) * small;
    const lean = 0.7 + 0.6 * r(`lean${i}`);
    return { corner: corner as Bent['corner'], a: reach * lean, b: reach / lean, lift: (0.09 + 0.2 * t) * (i ? 0.7 : 1), sharp: (0.75 + 1.5 * t) * (i ? 0.75 : 1) };
  });
  const creases: Line[] = [];
  const many = Math.max(0, Math.round(t * 4.2 - 0.6));
  for (let i = 0; i < many; i++) {
    // across the card from one side, a little askew; the roughest trip has one right across the middle
    const across = i === 0 && t > 0.7;
    const a = (across ? (h > w ? 0 : Math.PI / 2) : r(`ca${i}`) * Math.PI) + (r(`cb${i}`) - 0.5) * 0.5;
    const x = w * (across ? 0.4 + 0.2 * r(`cx${i}`) : 0.1 + 0.8 * r(`cx${i}`)), y = h * (across ? 0.3 + 0.4 * r(`cy${i}`) : 0.1 + 0.8 * r(`cy${i}`));
    const long = across ? Math.hypot(w, h) : (14 + 38 * r(`cl${i}`)) * small;
    creases.push({ x, y, dx: Math.cos(a), dy: Math.sin(a), from: -long / 2, to: long / 2, sharp: across ? 0.6 + 0.3 * t : 0.45 + 0.3 * t * r(`cs${i}`), up: r(`cu${i}`) < 0.5 ? 1 : -1 });
  }
  const blunt = [0, 1, 2, 3].map((c) => (0.5 + 3.2 * t ** 1.3) * (c === lead ? 1 : 0.3 + 0.5 * r(`blunt${c}`))) as Trip['blunt'];
  // the postmark goes by a corner of the top edge, a little over it
  const right = r('pm') < 0.75, sr = 11 * small;
  return {
    w, h, seed, rough: t, bent, creases, blunt, lead,
    along: w >= h ? 'x' : 'y',
    stamp: { x: right ? w - sr * (1 + 0.5 * r('px')) : sr * (1 + 0.5 * r('px')), y: sr * (0.9 + 0.5 * r('py')), r: sr, turn: (r('pt') - 0.5) * 0.7 },
  };
}
