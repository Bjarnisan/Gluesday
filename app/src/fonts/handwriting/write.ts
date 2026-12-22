/**
 * Turns a text into the pen strokes of one hand: letter shapes from alphabet.ts, placed, wrapped and spoilt by skill.
 * Pure (no DOM). All lengths in mm, the block centred on (0, 0).
 */
import type { MarkStroke, MarkTool } from '../../build/marks/types';
import { hashSeed, mulberry32 } from '../../util/random';
import { expand, glyphFor } from './alphabet';

export interface WriteOptions {
  text: string;
  tool: MarkTool;
  /** Cap height in mm. */
  sizeMm: number;
  /** 0..1 on the skill ladder. */
  skill: number;
  /** One hand per card. */
  handSeed: number;
  /** Changes the accidents of this piece of writing. */
  seed: number;
  /** Widest a line may be, mm. */
  maxWidthMm: number;
  align: 'left' | 'center' | 'right';
  /** Extra space between letters, share of the cap height. */
  letterSpacing: number;
  /** Line advance as a multiple of the cap height. */
  lineSpacing: number;
  /** 0..1, the layer's Wonkiness. */
  wonkiness: number;
  /** Colour of the n-th written letter. */
  colorOf: (letter: number) => string;
}

export interface Written {
  strokes: MarkStroke[];
  /** Ink bounds, mm (tip width included). */
  box: [number, number, number, number];
  /** The characters written, line by line (for tests: nothing typed may be missing). */
  lines: string[];
}

/** Values at Daycare, Kindergarten, Weekend crafter, Master, God-like. */
const LEVELS = {
  size: [1.3, 1.12, 1, 1, 1], // Daycare writes big
  sizeVar: [0.3, 0.15, 0.1, 0.015, 0],
  turn: [0.3, 0.12, 0.075, 0.008, 0],
  seat: [0.2, 0.09, 0.055, 0.005, 0], // baseline jumps, share of the cap height
  uphill: [7, 2.8, 1.7, 0.2, 0], // degrees
  jitter: [2.1, 0.85, 0.6, 0.06, 0], // each corner and curve point, glyph units
  lift: [2.2, 0.65, 0.45, 0, 0], // strokes of one letter do not meet
  mirror: [0.25, 0.1, 0, 0, 0], // TXT-17, of the letters that can be told apart mirrored
  restart: [0.16, 0.025, 0, 0, 0],
  slant: [0, 0.03, 0.22, 0.1, 0.1],
  gap: [3.6, 3.5, 2.6, 2.9, 2.9],
} satisfies Record<string, number[]>;

export function level(k: keyof typeof LEVELS, skill: number): number {
  const v = LEVELS[k];
  const x = Math.max(0, Math.min(1, skill)) * 4;
  const i = Math.min(3, Math.floor(x));
  return v[i] + (v[i + 1] - v[i]) * (x - i);
}

const TIP: Record<MarkTool, [number, number, number]> = {
  // share of the cap height, thinnest mm, thickest mm
  felt: [0.1, 0.6, 2.6],
  crayon: [0.17, 1.2, 3.8],
  pencil: [0.09, 0.75, 1.7],
  poster: [0.18, 1.4, 5.5],
};
export const tipWidth = (tool: MarkTool, capMm: number): number => Math.max(TIP[tool][1], Math.min(TIP[tool][2], TIP[tool][0] * capMm));

interface Letter {
  ch: string;
  /** strokes in mm, baseline origin at the letter's left */
  strokes: number[][][];
  curve: boolean[];
  width: number;
  left: number;
}

function letter(ch: string, o: WriteOptions, index: number, capMm: number, hand: { slant: number; wide: number }): Letter | null {
  const g = glyphFor(ch);
  if (!g) return null;
  const r = mulberry32(hashSeed(o.seed, ch, index));
  const s = o.skill;
  const spread = 0.6 + o.wonkiness;
  const two = () => r() - 0.5 + (r() - 0.5); // -1..1, mostly small
  const k = (capMm / 15) * (1 + two() * level('sizeVar', s));
  const turn = two() * level('turn', s) * spread;
  const seat = two() * level('seat', s) * spread * capMm;
  const slant = level('slant', s) + hand.slant * (s < 1 ? 1 : 0);
  const mirrored = r() < level('mirror', s) && /[BCDEFGJKLNPRSZabdpqsz2345679?]/.test(ch);
  const jit = level('jitter', s), lift = level('lift', s);
  const restarted = r() < level('restart', s);
  const [w] = g;
  const parts = g[1].split('|');
  const strokes: number[][][] = [];
  const curve: boolean[] = [];
  const cos = Math.cos(turn), sin = Math.sin(turn);
  parts.forEach((part, pi) => {
    const smooth = part.startsWith('~');
    const lx = two() * lift, ly = two() * lift;
    const pts = part.slice(smooth ? 1 : 0).split(' ').map((p) => {
      let [x, y] = p.split(',').map(Number);
      if (mirrored) x = w - x;
      // small children draw a dot as a dot: keep tiny strokes together
      x += lx + two() * jit;
      y += ly + two() * jit;
      x = x * hand.wide - y * slant;
      const px = x * k, py = y * k;
      return [px * cos - py * sin, px * sin + py * cos + seat];
    });
    if (restarted && pi === 0 && pts.length > 1) {
      // a false start: a bit of the first stroke, lifted, begun again beside it
      const off = 0.13 * capMm;
      strokes.push(pts.slice(0, Math.max(2, Math.ceil(pts.length * 0.4))).map(([x, y]) => [x - off, y - off * 0.4]));
      curve.push(smooth);
    }
    strokes.push(pts);
    curve.push(smooth);
  });
  let lo = Infinity, hi = -Infinity;
  for (const st of strokes) for (const [x] of st) {
    lo = Math.min(lo, x);
    hi = Math.max(hi, x);
  }
  const tuck = ch === 'j' ? 2.5 * k : 0; // the tail hangs under the letter before
  return { ch, strokes, curve, width: hi - lo - tuck, left: lo + tuck };
}

export function writeText(o: WriteOptions): Written {
  const s = o.skill;
  const capMm = o.sizeMm * level('size', s);
  const hr = mulberry32(o.handSeed >>> 0);
  const hand = { slant: (hr() - 0.5) * 0.1, wide: 0.9 + hr() * 0.2 };
  const gap = (level('gap', s) * capMm) / 15 + o.letterSpacing * capMm * 0.6;
  const space = (10 * capMm) / 15;
  const tip = tipWidth(o.tool, capMm);
  const gr = mulberry32(hashSeed(o.seed, 'gaps'));

  // lay the words out, breaking lines at the card's width; a word wider than a whole line is broken itself
  type Placed = { l: Letter; x: number; n: number };
  const lines: { items: Placed[]; width: number }[] = [];
  let line: Placed[] = [];
  let width = 0;
  let index = 0;
  let written = 0;
  const flush = () => {
    lines.push({ items: line, width });
    line = [];
    width = 0;
  };
  for (const paragraph of o.text.replace(/\r/g, '').split('\n')) {
    for (const word of paragraph.split(/[ \t]+/)) {
      if (!word) continue;
      const letters: Letter[] = [];
      for (const typed of word.normalize('NFC')) for (const ch of expand(typed)) {
        const l = letter(ch, o, index++, capMm, hand);
        if (l) letters.push(l);
      }
      const total = letters.reduce((a, l) => a + l.width + gap, -gap);
      if (width > 0 && width + space + total > o.maxWidthMm) flush();
      if (width > 0) width += space * (1 + (gr() - 0.5) * (1 - s));
      for (const l of letters) {
        const g = gap * (1 + (gr() - 0.5) * Math.max(0, 0.75 - s));
        if (width > 0 && width + g + l.width > o.maxWidthMm) flush();
        const x = width === 0 || line.length === 0 ? width : width + (line[line.length - 1].l === letters[letters.indexOf(l) - 1] ? g : 0);
        line.push({ l, x, n: written++ });
        width = x + l.width;
      }
    }
    flush();
  }

  const advance = capMm * Math.max(o.lineSpacing, 1.15 + level('seat', s));
  const widest = Math.max(0, ...lines.map((l) => l.width));
  // a line moves further down when a tail above would run into an accent (Å, É) below it
  const reach = (ln: (typeof lines)[number], pick: (...v: number[]) => number) => pick(0, ...ln.items.flatMap(({ l }) => l.strokes.flatMap((st) => st.map((p) => p[1]))));
  const baselines: number[] = [0];
  for (let i = 1; i < lines.length; i++) baselines.push(baselines[i - 1] + Math.max(advance, reach(lines[i - 1], Math.max) - reach(lines[i], Math.min) + tip + 0.04 * capMm));
  const top = -(baselines[baselines.length - 1] + capMm) / 2;
  const strokes: MarkStroke[] = [];
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  const slope = Math.tan((level('uphill', s) * (0.7 + 0.6 * hr()) * Math.PI) / 180);
  lines.forEach((ln, li) => {
    const x0 = o.align === 'left' ? -widest / 2 : o.align === 'right' ? widest / 2 - ln.width : -ln.width / 2;
    const base = top + capMm + baselines[li] +(ln.width / 2) * slope; // uphill around the line's middle
    for (const { l, x, n } of ln.items) {
      const color = o.colorOf(n);
      l.strokes.forEach((st, si) => {
        const pts = st.map(([px, py]) => [x0 + x + px - l.left, base + py - x * slope]);
        // straight lines: double the inner points so the smoothing keeps the corner
        const path = l.curve[si] ? pts : pts.flatMap((p, i) => (i > 0 && i < pts.length - 1 ? [p, p] : [p]));
        for (const p of path) {
          box[0] = Math.min(box[0], p[0]);
          box[1] = Math.min(box[1], p[1]);
          box[2] = Math.max(box[2], p[0]);
          box[3] = Math.max(box[3], p[1]);
        }
        // a full stop or the dot of an i is pressed down and turned, or it would be next to nothing
        const dot = path.every((p) => Math.hypot(p[0] - path[0][0], p[1] - path[0][1]) < 0.12 * capMm);
        strokes.push({
          tool: o.tool,
          color,
          widthMm: dot ? tip * 1.2 : tip,
          // God-like presses evenly; everyone else lets the hand decide
          // (writing with a pencil, one bears down harder than when shading)
          points: dot || o.tool === 'pencil' ? path.map((p) => [p[0], p[1], 1]) : s >= 0.999 ? path.map((p) => [p[0], p[1], 0.85]) : path,
          skill: s,
          shake: s >= 0.999 ? 0 : capMm / 15,
          seed: hashSeed(o.seed, n, si) % 100000,
        });
      });
    }
  });
  const pad = tip + capMm * 0.12;
  if (!strokes.length) return { strokes, box: [-pad, -pad, pad, pad], lines: [] };
  return {
    strokes,
    box: [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad],
    lines: lines.map((l) => l.items.map((i) => i.l.ch).join('')),
  };
}
