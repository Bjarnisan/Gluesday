/**
 * Paper that was something else before: gift wrap with words, stars or stripes. Owner, 1 Jan, about a real card: "the paper used to make the tree has writing
 * on it ... an excellent example of the details that make a card look like it really is hand made". A piece is cut from somewhere on a larger sheet, any way round, so its outline
 * cuts the words off where it likes; and as the sheet is thin and printed on both sides, the print of its back shows through, mirrored, soft, a little paler than the ground.
 *
 * It is painted into the picture of the piece, under everything else, so all views and every print of the card have the same. The words are the program's own, in its own plain
 * letters (fonts/skeleton.ts): no font is needed, and it works in the workers. One sheet of each kind is worked out once, as distances to the edge of the ink, and repeats as
 * gift wrap does. Pure. Lengths in mm.
 */
import { getSkeleton, sampleStroke } from '../fonts/skeleton';
import type { Vec2 } from '../model/types';
import type { UsedPrint } from '../model/usedPrint';
import { hashSeed, Rng } from '../util/random';

type Words = readonly (readonly [text: string, high: number])[];
/** The lines of a sheet and how high their letters are, mm, on a roll of the usual size. Each line is repeated until it fills the sheet. Gift wrap repeats small things: several on one piece. */
const WORDS: Partial<Record<UsedPrint, Words>> = {
  words: [['HAPPY DAY ♥ ', 10.5], ['FOR YOU ★ ', 7], ['HURRAY ♥ ', 9], ['WITH LOVE ★ ', 7]],
  christmas: [['MERRY CHRISTMAS ★ ', 10.5], ['HO HO HO ♥ ', 7], ['JOY ★ PEACE ★ ', 9], ['LET IT SNOW ♥ ', 7]],
};
/** Of the height of a letter: its stroke, the gap to the next, a space, the gap to the next line. */
const STROKE = 0.2, GAP = 0.23, SPACE = 0.42, LEADING = 0.42;
/** Cells of the sheet, and how far from the ink its edge is still known. */
const CELL = 0.2, FAR = 1.2;

/** A sheet that repeats: how far each cell is from the edge of the ink, below 0 inside it. */
interface Sheet { w: number; h: number; d: Float32Array }

const blank = (wide: number, high: number): Sheet => { const w = Math.round(wide / CELL), h = Math.round(high / CELL); return { w, h, d: new Float32Array(w * h).fill(FAR) }; };
/** Lays something on the sheet: `away` tells how far a place is from it; only the box is asked. What goes over an edge comes in at the other. */
function lay(s: Sheet, x0: number, y0: number, x1: number, y1: number, away: (x: number, y: number) => number): void {
  for (let j = Math.floor((y0 - FAR) / CELL); j <= (y1 + FAR) / CELL; j++) for (let i = Math.floor((x0 - FAR) / CELL); i <= (x1 + FAR) / CELL; i++) {
    const k = (((j % s.h) + s.h) % s.h) * s.w + (((i % s.w) + s.w) % s.w), d = away((i + 0.5) * CELL, (j + 0.5) * CELL);
    if (d < s.d[k]) s.d[k] = d;
  }
}
function layLine(s: Sheet, a: Vec2, b: Vec2, half: number): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9;
  lay(s, Math.min(a[0], b[0]) - half, Math.min(a[1], b[1]) - half, Math.max(a[0], b[0]) + half, Math.max(a[1], b[1]) + half, (x, y) => {
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
    return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) - half;
  });
}
function layShape(s: Sheet, p: readonly Vec2[]): void {
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  lay(s, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (x, y) => {
    let best = Infinity, inside = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [ax, ay] = p[j], [bx, by] = p[i], dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1e-9)));
      best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
      if (ay > y !== by > y && x < ax + ((y - ay) * dx) / dy) inside = !inside;
    }
    return inside ? -best : best;
  });
}
const star = (cx: number, cy: number, r: number, turn: number): Vec2[] => Array.from({ length: 10 }, (_, i): Vec2 => { const a = turn + (i * Math.PI) / 5, q = i % 2 ? 0.45 * r : r; return [cx + q * Math.cos(a), cy + q * Math.sin(a)]; });

/** How long a line is, in heights of its letters. */
const longOf = (text: string): number => [...text].reduce((x, ch) => x + (ch === ' ' ? SPACE : (getSkeleton(ch, STROKE)?.width ?? 0) + STROKE + GAP), 0);

function wordsSheet(lines: Words): Sheet {
  const wide = Math.max(...lines.map(([t, high]) => longOf(t) * high)), s = blank(wide, lines.reduce((y, [, high]) => y + high * (1 + STROKE + LEADING), 0)), W = s.w * CELL;
  let y = 0;
  lines.forEach(([text, high], row) => {
    const long = longOf(text) * high, times = Math.max(1, Math.round(W / long)), more = W / (times * long);
    y += (high * (STROKE + LEADING)) / 2;
    for (let n = 0; n < times; n++) {
      // (each line begins somewhere else, or the words would stand in columns)
      let x = (n * W) / times + 0.37 * row * W;
      for (const ch of text) {
        const g = ch === ' ' ? null : getSkeleton(ch, STROKE), step = (g ? g.width + STROKE + GAP : SPACE) * high * more;
        if (g) {
          const at = ([a, b]: Vec2): Vec2 => [x + (a + STROKE / 2) * high, y + b * high];
          for (const st of g.strokes) { const q = sampleStroke(st, { arcStepDeg: 12 }), pts = q.pts.map(at); if (q.closed) pts.push(pts[0]); for (let i = 1; i < pts.length; i++) layLine(s, pts[i - 1], pts[i], 0.5 * (st.sw ?? STROKE) * high); }
          for (const d of g.dots) layLine(s, at(d), at(d), 0.6 * STROKE * high);
          for (const f of g.fills) layShape(s, f.map(at));
        }
        x += step;
      }
    }
    y += high * (1 + (STROKE + LEADING) / 2);
  });
  return s;
}

function starsSheet(): Sheet {
  const s = blank(90, 81), rng = new Rng(hashSeed('gift wrap', 'stars')), across = 5, down = 6;
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
    const x = ((i + (j % 2) / 2 + rng.range(-0.14, 0.14)) * 90) / across, y = ((j + rng.range(-0.14, 0.14)) * 81) / down, r = rng.chance(0.4) ? rng.range(4.5, 6) : rng.range(2, 3.4);
    layShape(s, star(x, y, r, rng.range(0, Math.PI)));
  }
  return s;
}
/** A broad stripe and a narrow one. */
function stripesSheet(): Sheet {
  const s = blank(13, 4);
  for (const [x, half] of [[3, 1.9], [8.6, 0.55]]) layLine(s, [x, -20], [x, 28], half);
  return s;
}

const made = new Map<UsedPrint, Sheet>();
function sheetOf(kind: UsedPrint): Sheet {
  let s = made.get(kind);
  if (!s) made.set(kind, (s = WORDS[kind] ? wordsSheet(WORDS[kind]!) : kind === 'stars' ? starsSheet() : stripesSheet()));
  return s;
}
/**
 * How much ink is where, 0..255, for a picture whose first pixel lies at (u, v) cells on the endless sheet and whose next one in a row is (du, dv) further, the next row (-dv, du).
 * `flip`: seen from behind. soft: how far the edge of the ink runs, mm. (Most places are far from any edge: one look at the nearest cell tells.)
 */
function inkOver(s: Sheet, w: number, h: number, u: number, v: number, du: number, dv: number, soft: number, flip: boolean): Uint8Array {
  const out = new Uint8Array(w * h), { d } = s, W = s.w, H = s.h, sure = 0.5 * soft + 0.75 * CELL, turn = flip ? -1 : 1;
  for (let y = 0, k = 0; y < h; y++) {
    let a = (turn * (u - y * dv) + (flip ? 31 * W : 0)) % W, b = (v + y * du) % H;
    const da = (turn * du) % W, db = dv % H;
    if (a < 0) a += W; if (b < 0) b += H;
    for (let x = 0; x < w; x++, k++) {
      const i = a | 0, j = b | 0, q = d[j * W + i];
      let t = q;
      if (q > -sure && q < sure) {
        const e = a - 0.5, f = b - 0.5, i0 = Math.floor(e), j0 = Math.floor(f), fu = e - i0, fv = f - j0, x0 = i0 < 0 ? W - 1 : i0, x1 = i0 + 1 === W ? 0 : i0 + 1, y0 = (j0 < 0 ? H - 1 : j0) * W, y1 = (j0 + 1 === H ? 0 : j0 + 1) * W;
        t = (d[y0 + x0] * (1 - fu) + d[y0 + x1] * fu) * (1 - fv) + (d[y1 + x0] * (1 - fu) + d[y1 + x1] * fu) * fv;
      }
      if (t < 0.5 * soft) out[k] = t <= -0.5 * soft ? 255 : 255 * (0.5 - t / soft);
      a += da; b += db;
      if (a >= W) a -= W; else if (a < 0) a += W;
      if (b >= H) b -= H; else if (b < 0) b += H;
      // (rounding can land on the far edge itself)
      if (a >= W) a = 0;
      if (b >= H) b = 0;
    }
  }
  return out;
}

export interface UsedOptions {
  kind: UsedPrint;
  /** One number for every piece: where on its sheet it was cut, and which way round. */
  seed: number;
  /** One number for every roll (PaperParams.usedRoll): how large its print is and in which ink. */
  roll: number;
  /** 0..1: how much of the back shows through (PaperType.showThrough). */
  through: number;
}
/** How large the print of a roll is against the usual (letters of 6 to 14 mm), and how often it is one of the large ones, and then how large. */
const SIZES = [0.86, 1.32] as const, LARGE_P = 0.12, LARGE = [1.9, 2.4] as const;
/**
 * What is pale on coloured wrap is mostly the paper itself, which is cheap and a little grey, or a thin ink that the colour comes through: never as white as a card beside it, or the
 * strokes read as holes in the piece. So much of the ground is in it. On pale paper the print has one of these colours, thin too.
 */
const PALE = [229, 223, 207], THIN = 0.13, INKS = [[190, 42, 44], [38, 112, 70], [44, 84, 150], [176, 128, 40]];
/** Of the back through the sheet: how soft it is (mm), and how much of it there is at least. */
const SOFT = 0.9, GHOST = 0.15;

/** Prints the sheet over the plain colour that is there. w x h pixels from ox, oy; mm: pixels to a mm. */
export function paintUsedSheet(data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, mm: number, o: UsedOptions): void {
  if (o.kind === 'plain' || !(w > 0) || !(h > 0)) return;
  const rng = new Rng(hashSeed(o.seed, 'used sheet')), turn = rng.range(0, 2 * Math.PI), roll = new Rng(hashSeed(o.roll, 'roll')), large = roll.chance(LARGE_P), size = large ? roll.range(...LARGE) : roll.range(...SIZES), step = 1 / (mm * CELL * size), du = Math.cos(turn) * step, dv = Math.sin(turn) * step, at = (): number => rng.range(0, 400) / CELL;
  const fu = at(), fv = at(), bu = at(), bv = at(), which = roll.int(0, INKS.length - 1), s = sheetOf(o.kind), edge = Math.max(0.14, 1 / mm) / size;
  const m = 4 * ((h >> 1) * w + (w >> 1)), light = (0.2126 * data[m] + 0.7152 * data[m + 1] + 0.0722 * data[m + 2]) / 255, pure = light > 0.78 ? INKS[which] : PALE, ink = pure.map((v, k) => v + (data[m + k] - v) * THIN);
  // (the place goes by the piece, not by the picture's corner: a preview and a print of it are cut from the same spot, each pixel asked for at its middle)
  const X = ox + 0.5, Y = oy + 0.5, u = X * du - Y * dv, v = X * dv + Y * du, front = inkOver(s, w, h, fu + u, fv + v, du, dv, edge, false), back = inkOver(s, w, h, bu + u, bv + v, du, dv, SOFT / size, true), ghost = Math.min(0.4, GHOST + 0.9 * Math.max(0, o.through)) / 255;
  for (let k = 0, q = 0; k < front.length; k++, q += 4) {
    const a = front[k] / 255, t = a + (1 - a) * ghost * back[k];
    if (t > 0) { data[q] += (ink[0] - data[q]) * t; data[q + 1] += (ink[1] - data[q + 1]) * t; data[q + 2] += (ink[2] - data[q + 2]) * t; }
  }
}
