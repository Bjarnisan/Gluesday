/**
 * Turns a text into the pen strokes of one hand: letter shapes from alphabet.ts, placed, wrapped and spoilt by skill.
 * From Master upwards the hand is calligraphic (slanted broad nib: thick and thin, entry to exit joins).
 * Pure (no DOM). All lengths in mm, the block centred on (0, 0).
 */
import type { MarkStroke, MarkTool } from '../../build/marks/types';
import { hashSeed, mulberry32 } from '../../util/random';
import { expand, glyphFor } from './alphabet';
import { layoutBlocks } from './blocks';
import { layoutFlow } from './flow';
import type { HandId } from '../../model/types';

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
  /** Tallest the whole block may be, mm (the card). */
  maxHeightMm?: number;
  align: 'left' | 'center' | 'right';
  /** Extra space between letters, share of the cap height. */
  letterSpacing: number;
  /** Line advance as a multiple of the cap height. */
  lineSpacing: number;
  /** 0..1, the layer's Wonkiness. */
  wonkiness: number;
  /** The hand that writes now (flow.ts). Absent = as writing was laid out before it. */
  flow?: 1 | 2 | 3;
  /** Whose hand (hands.ts; only with `flow`). Absent = the one hand there was. */
  hand?: HandId;
  /** Big letters drawn round and coloured in (blocks.ts). Absent = written. */
  block?: 1;
  /** Colour of the n-th written letter. */
  colorOf: (letter: number) => string;
}

export interface Written {
  strokes: MarkStroke[];
  /** Ink bounds, mm (tip width included). */
  box: [number, number, number, number];
  /** The characters written, line by line (for tests: nothing typed may be missing). */
  lines: string[];
  /** Size of the last and of the first letter against the asked size (1 = not squeezed). */
  squeeze: [number, number];
}

/** Values at Daycare, Kindergarten, Weekend crafter, Master, God-like. */
const LEVELS = {
  size: [1.3, 1.12, 1, 1, 1], // Daycare writes big
  sizeVar: [0.3, 0.15, 0.1, 0.03, 0],
  turn: [0.3, 0.12, 0.075, 0.018, 0],
  seat: [0.2, 0.09, 0.055, 0.014, 0], // baseline jumps, share of the cap height
  uphill: [7, 2.8, 1.7, 0.5, 0], // degrees
  jitter: [2.1, 0.85, 0.6, 0.2, 0], // each corner and curve point, glyph units
  lift: [2.2, 0.65, 0.45, 0, 0], // strokes of one letter do not meet
  mirror: [0.25, 0.1, 0, 0, 0], // TXT-17, of the letters that can be told apart mirrored
  restart: [0.16, 0.025, 0, 0, 0],
  slant: [0, 0.03, 0.22, 0.16, 0.16],
  gap: [3.6, 3.5, 2.6, 2.3, 2.3],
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
  ballpoint: [0.045, 0.36, 0.62],
  poster: [0.18, 1.4, 5.5],
};
export const tipWidth = (tool: MarkTool, capMm: number): number => Math.max(TIP[tool][1], Math.min(TIP[tool][2], TIP[tool][0] * capMm));
/** How much a calligrapher's broad tip differs between its thick and thin direction. */
const NIB: Record<MarkTool, number> = { felt: 0.78, crayon: 0.5, pencil: 0.55, poster: 0.72, ballpoint: 0.2 };

/** Letters whose downstroke turns up into an exit stroke in a calligraphic hand. */
const EXIT = 'adhiklmnu';
/** Small letters that start at the top left, where an exit stroke can run up into them. */
const JOINED = 'imnpruvwy';

interface Letter {
  ch: string;
  /** strokes in mm, baseline origin at the letter's left */
  strokes: number[][][];
  curve: boolean[];
  width: number;
  left: number;
  /** where the exit stroke ends, and the top left a join runs into */
  exit: number[] | null;
  entry: number[] | null;
  /** size against the asked size */
  m: number;
}

function letter(ch: string, o: WriteOptions, index: number, capMm: number, m: number, hand: { slant: number; wide: number }): Letter | null {
  const g = glyphFor(ch);
  if (!g) return null;
  const r = mulberry32(hashSeed(o.seed, ch, index));
  const s = o.skill;
  const spread = 0.6 + o.wonkiness;
  const two = () => r() - 0.5 + (r() - 0.5); // -1..1, mostly small
  const k = ((capMm * m) / 15) * (1 + two() * level('sizeVar', s));
  const turn = two() * level('turn', s) * spread;
  const seat = two() * level('seat', s) * spread * capMm * m;
  const slant = level('slant', s) + hand.slant * (s < 0.999 ? 1 : 0);
  const mirrored = r() < level('mirror', s) && /[BCDEFGJKLNPRSZabdpqsz2345679?]/.test(ch);
  const jit = level('jitter', s), lift = level('lift', s);
  const restarted = r() < level('restart', s);
  const base = ch.normalize('NFD')[0];
  const [w] = g;
  const parts = g[1].split('|').map((part) => ({
    curve: part.startsWith('~'),
    pts: part.slice(part.startsWith('~') ? 1 : 0).split(' ').map((p) => p.split(',').map(Number)),
  }));

  // the exit stroke: the downstroke that reaches the baseline furthest right turns round and up
  let exitPart = -1;
  if (s >= 0.7 && EXIT.includes(base)) {
    let best = -1;
    parts.forEach((p, i) => {
      const [x, y] = p.pts[p.pts.length - 1];
      if (y >= -0.9 && x > best) {
        best = x;
        exitPart = i;
      }
    });
    if (exitPart >= 0) {
      const p = parts[exitPart];
      const pts = p.curve ? p.pts : p.pts.flatMap((q, i) => (i > 0 && i < p.pts.length - 1 ? [q, q] : [q]));
      let [x] = pts.pop()!;
      // a foot the letter already has (a, l) gives way to the exit stroke
      if (pts.length > 1 && pts[pts.length - 1][1] > -2.5) [x] = pts.pop()!;
      parts[exitPart] = { curve: true, pts: [...pts, [x, -2.4], [x + 0.5, -0.6], [x + 1.4, -0.1], [x + 2.6, -1.6]] };
    }
  }

  const cos = Math.cos(turn), sin = Math.sin(turn);
  const place = (x: number, y: number) => {
    const px = (x * hand.wide - y * slant) * k, py = y * k;
    return [px * cos - py * sin, px * sin + py * cos + seat];
  };
  const strokes: number[][][] = [];
  const curve: boolean[] = [];
  parts.forEach((part, pi) => {
    const lx = two() * lift, ly = two() * lift;
    const pts = part.pts.map(([x, y]) => place((mirrored ? w - x : x) + lx + two() * jit, y + ly + two() * jit));
    if (restarted && pi === 0 && pts.length > 1) {
      // a false start: a bit of the first stroke, lifted, begun again beside it
      const off = 0.13 * capMm * m;
      strokes.push(pts.slice(0, Math.max(2, Math.ceil(pts.length * 0.4))).map(([x, y]) => [x - off, y - off * 0.4]));
      curve.push(part.curve);
    }
    strokes.push(pts);
    curve.push(part.curve);
  });
  let lo = Infinity, hi = -Infinity;
  for (const st of strokes) for (const [x] of st) {
    lo = Math.min(lo, x);
    hi = Math.max(hi, x);
  }
  const tuck = base === 'j' ? 2.5 * k : 0; // the tail hangs under the letter before
  const flick = exitPart >= 0 ? 1.9 * k : 0; // the next letter may sit over the exit stroke
  const end = exitPart >= 0 ? strokes[strokes.length - parts.length + exitPart] : null;
  const first = parts[0].pts[0];
  return {
    ch, strokes, curve, m,
    width: hi - lo - tuck - flick,
    left: lo + tuck,
    exit: end ? end[end.length - 1] : null,
    entry: s >= 0.7 && JOINED.includes(base) ? place(first[0], Math.max(first[1], -10) + 0.8) : null,
  };
}

type Placed = { l: Letter; x: number; n: number; first: boolean };

/** Size of the letter at share `t` (0..1) through the text: `end` = the last one, shrinking from `from` on. */
export interface Squeeze {
  all: number;
  from: number;
  end: number;
}

function layout(o: WriteOptions, q: Squeeze): Written {
  const s = o.skill;
  const capMm = o.sizeMm * level('size', s);
  const hr = mulberry32(o.handSeed >>> 0);
  const hand = { slant: (hr() - 0.5) * 0.1, wide: (0.9 + hr() * 0.2) * (s >= 0.7 ? 0.92 : 1) };
  const gr = mulberry32(hashSeed(o.seed, 'gaps'));
  const sizeAt = (t: number) => q.all * (t <= q.from ? 1 : 1 + ((q.end - 1) * (t - q.from)) / Math.max(1e-6, 1 - q.from));
  const words = o.text.replace(/\r/g, '').split('\n').map((p) => p.split(/[ \t]+/).filter(Boolean).map((w) => [...w.normalize('NFC')].flatMap((c) => [...expand(c)])));
  const total = Math.max(1, words.flat(2).length - 1);

  // lay the words out, breaking lines at the card's width; a word wider than a whole line is broken itself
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
  for (const paragraph of words) {
    for (const word of paragraph) {
      const letters: Letter[] = [];
      for (const ch of word) {
        m = sizeAt(index / total);
        const l = letter(ch, o, index++, capMm, m, hand);
        if (l) letters.push(l);
      }
      const gap = ((level('gap', s) * capMm) / 15 + o.letterSpacing * capMm * 0.6) * m;
      const space = ((10 * capMm) / 15) * m;
      const long = letters.reduce((a, l) => a + l.width + gap, -gap);
      if (width > 0 && width + space + long > o.maxWidthMm) flush();
      if (width > 0) width += space * (1 + (gr() - 0.5) * (1 - s));
      let previous: Letter | null = null;
      for (const l of letters) {
        const g = gap * (1 + (gr() - 0.5) * Math.max(0, 0.75 - s));
        // a word is only cut when it is longer than a whole line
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

  const spacing = Math.max(o.lineSpacing, 1.15 + level('seat', s));
  const tip = tipWidth(o.tool, capMm);
  const widest = Math.max(0, ...lines.map((l) => l.width));
  // a line moves further down when a tail above would run into an accent (Å, É) below it
  const reach = (ln: (typeof lines)[number], pick: (...v: number[]) => number) => pick(0, ...ln.items.flatMap(({ l }) => l.strokes.flatMap((st) => st.map((p) => p[1]))));
  const baselines: number[] = [0];
  for (let i = 1; i < lines.length; i++)
    baselines.push(baselines[i - 1] + Math.max(capMm * lines[i].m * spacing, reach(lines[i - 1], Math.max) - reach(lines[i], Math.min) + (tip + 0.04 * capMm) * lines[i].m));
  const cap0 = capMm * (lines[0]?.m ?? 1);
  const top = -(baselines[baselines.length - 1] + cap0) / 2;
  const cal = s >= 0.7;
  const strokes: MarkStroke[] = [];
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  const slope = Math.tan((level('uphill', s) * (0.7 + 0.6 * hr()) * Math.PI) / 180);
  lines.forEach((ln, li) => {
    const x0 = o.align === 'left' ? -widest / 2 : o.align === 'right' ? widest / 2 - ln.width : -ln.width / 2;
    const base = top + cap0 + baselines[li] + (ln.width / 2) * slope; // uphill around the line's middle
    let before: Placed | null = null;
    for (const item of ln.items) {
      const { l, x, n } = item;
      const color = o.colorOf(n);
      const to = (p: number[], at: Placed) => [x0 + at.x + p[0] - at.l.left, base + p[1] - at.x * slope];
      const add = (pts: number[][], si: number, nib: boolean) => {
        for (const p of pts) {
          box[0] = Math.min(box[0], p[0]);
          box[1] = Math.min(box[1], p[1]);
          box[2] = Math.max(box[2], p[0]);
          box[3] = Math.max(box[3], p[1]);
        }
        // a full stop or the dot of an i is pressed down and turned, or it would be next to nothing
        const dot = pts.every((p) => Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) < 0.12 * capMm * l.m);
        // signs and dots are drawn with the nib's corner: an even line of middle weight
        const broad = cal && nib && !dot && /[\p{L}\p{N}]/u.test(l.ch);
        const w = tipWidth(o.tool, capMm * l.m) * (dot ? 1.2 : broad ? 1.65 : 1);
        strokes.push({
          tool: o.tool,
          color,
          widthMm: w,
          // God-like presses evenly; everyone else lets the hand decide
          // (writing with a pencil, one bears down harder than when shading)
          points: dot || o.tool === 'pencil' ? pts.map((p) => [p[0], p[1], 1]) : s >= 0.999 ? pts.map((p) => [p[0], p[1], 0.85]) : pts,
          skill: s,
          shake: s >= 0.999 ? 0 : ((capMm * l.m) / 15) * (cal ? 0.6 : 1),
          seed: hashSeed(o.seed, n, si) % 100000,
          ...(broad ? { nib: NIB[o.tool] } : {}),
          ...(s >= 0.999 ? { clean: true } : {}),
        });
      };
      l.strokes.forEach((st, si) => {
        const pts = st.map((p) => to(p, item));
        // straight lines: double the inner points so the smoothing keeps the corner
        add(l.curve[si] ? pts : pts.flatMap((p, i) => (i > 0 && i < pts.length - 1 ? [p, p] : [p])), si, true);
      });
      if (!item.first && before?.l.exit && l.entry) {
        const a = to(before.l.exit, before), b = to(l.entry, item);
        // a hairline up into the next letter; not across a word space or backwards
        if (b[0] > a[0] - 0.05 * capMm && b[0] - a[0] < 0.6 * capMm) add([a, [(a[0] + b[0]) / 2 + 0.03 * capMm, (a[1] + b[1]) / 2], b], 99, true);
      }
      before = item;
    }
  });
  const pad = tip * 1.4 + capMm * 0.12;
  const squeeze: [number, number] = [sizeAt(1), sizeAt(0)];
  if (!strokes.length) return { strokes, box: [-pad, -pad, pad, pad], lines: [], squeeze };
  return {
    strokes,
    box: [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad],
    lines: lines.map((l) => l.items.map((i) => i.l.ch).join('')),
    squeeze,
  };
}

/**
 * The text keeps its size and takes more lines; when the card is full, a child runs out of room and crams smaller
 * letters in at the end, while a grown-up who plans ahead writes it all a little smaller.
 */
export function writeText(o: WriteOptions): Written {
  const max = o.maxHeightMm ?? Infinity;
  const tall = (w: Written) => w.box[3] - w.box[1] > max;
  const lay = o.block ? layoutBlocks : o.flow ? layoutFlow : layout;
  let q: Squeeze = { all: 1, from: 1, end: 1 };
  let w = lay(o, q);
  if (o.skill < 0.7)
    for (let i = 1; i <= 8 && tall(w); i++) {
      // (letters this big are not left to shrivel: a child sees in time that the sheet is full)
      q = { all: 1, from: Math.max(0.1, 0.8 - 0.09 * i), end: Math.max(o.block ? 0.64 : 0.3, 1 - 0.09 * i) };
      w = lay(o, q);
    }
  for (let i = 0; i < 30 && tall(w); i++) {
    q = { ...q, all: q.all * 0.9 };
    w = lay(o, q);
  }
  return w;
}
