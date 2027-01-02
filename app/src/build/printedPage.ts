/**
 * A page out of a newspaper or a magazine (PaperParams.used 'page'): columns of small print, a headline now and then, a picture. A piece is cut from
 * somewhere on it, any way round, so its outline cuts lines and pictures off where it likes, and the other side of the sheet shows through, mirrored and soft.
 *
 * Every word and both pictures are made for this program: no real paper's name, article or photograph. The letters are the outlines of the program's own
 * font files (fonts/fontFiles.ts), drawn here and not by a canvas, so a worker, a test and every computer make the same page. One page of each kind is laid
 * out once, as ink on cells of a sixteenth of a mm with averaged smaller copies, and repeats; build/usedSheet.ts paints it. Loaded with the first piece that has one.
 * Lengths in mm.
 */
import { face, loadFaces, type FaceKey } from '../fonts/fontFiles';
import { flattenGlyph } from '../fonts/ttf';
import type { PaperTypeId } from '../model/types';
import { hashSeed, Rng } from '../util/random';

/** Cells of the plate to a mm; of the coloured picture under it. */
const FINE = 16, COARSE = 5;
/** The page that repeats: two columns and their gaps. Real ones are larger; on a card nobody sees a whole one. */
const WIDE = 96, HIGH = 200, COLUMN = 45, GAP = 3;

interface Level { w: number; h: number; d: Uint8Array }
export interface Page {
  /** How much ink is where, 0..255, at FINE cells to a mm, then at half of that, and so on. */
  plate: Level[];
  /** A magazine's: what colour the paper has where something is printed in colour, COARSE cells to a mm, rgb; and in which ink the letters there are (INKS). */
  tint?: Level;
  inks?: Level;
  ink: readonly (readonly number[])[];
}

/** Printer's black on newsprint is a dark warm grey (fonts/scraps.ts NEWS_BLACK); on coated paper it is black. */
const NEWS = [[62, 60, 58]], GLOSSY = [[30, 28, 30], [178, 38, 44], [34, 84, 142], [250, 248, 242]];

const BODY = ('The snow came in the night, and in the morning there was not a track on the whole of the hill. By ten the children had been up it forty times. ' +
  'Nobody could say who had left the basket of apples at the school gate, but there was one for each of us and two for the cook. ' +
  'Cut along the line, said the teacher, and we all cut beside it. The stars came out with six points, or five, and one had eleven. ' +
  'The old ferry will sail again from the first of May. It has been painted blue, and the bell has been found behind the coal. ' +
  'To make the cake you need four eggs, a cup of sugar and a good deal of patience. Let it cool before you look at it. ' +
  'A grey cat has moved in at the library. It sleeps among the long books on the lowest shelf and has asked for nothing so far. ' +
  'The band plays in the park on Sunday if it does not rain. If it rains the band plays under the bridge, where it sounds better anyway. ' +
  'My grandmother kept every ribbon, every button and each piece of paper that was too good to throw away. This is one of them. ' +
  'Three hundred people came to see the longest scarf in the valley. It goes twice round the church and is still being knitted. ' +
  'Plant the bulbs as deep as your hand is long and forget where they are. In April they will remind you. ' +
  'The baker opens at six and the best buns are gone by seven. The late ones get a smile and yesterday\'s bread. ' +
  'A kite was found in the tall tree by the river. Whoever has lost it may come and look at it, for nobody can get it down. ' +
  'The night train stops here again, for two minutes, and somebody always gets off. ' +
  'It was so quiet on the ice that we heard the clock across the water strike nine. ' +
  'Wash the brush before the paint dries, and your hands before you touch the door. Both have been tried the other way round. ' +
  'The choir has room for two low voices and any number of high ones. Bring a chair. ' +
  'Of the forty lamps that were hung along the harbour, thirty-nine are lit. The last one is looking for a screw. ' +
  'She wrote the whole letter on the back of a map, so that he would know both how she was and where. ' +
  'Mushrooms were early this year and the bilberries late. In the woods nobody seemed to mind. ' +
  'The smallest house in the street has the largest pumpkin. It had to be rolled out through the window. ').trim().split(' ');
const HEADS = { newspaper: ['Snow in the night', 'A cat moves in', 'Ferry sails again', 'Kite still in tree', 'Two low voices'], magazine: ['PAPER STARS', 'A SLOW CAKE', 'RED AND GREEN', 'OUT IN THE COLD'] } as const;
const FACES = { newspaper: { head: 'playfair-900', body: 'playfair-400', small: 'oswald-400' }, magazine: { head: 'oswald-700', body: 'playfair-400', small: 'oswald-400' } } as const satisfies Record<string, Record<string, FaceKey>>;
type Kind = keyof typeof HEADS;

const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
const ramp = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Slow noise, 0..1, that repeats with the page. */
function slow(seed: number, across: number, down: number): (x: number, y: number) => number {
  const r = new Rng(hashSeed('page', seed)), g = Float32Array.from({ length: across * down }, () => r.float());
  return (x, y) => {
    const u = (((x / WIDE) % 1) + 1) % 1 * across, v = (((y / HIGH) % 1) + 1) % 1 * down, i = Math.floor(u), j = Math.floor(v), s = ramp(0, 1, u - i), t = ramp(0, 1, v - j);
    const at = (a: number, b: number): number => g[(b % down) * across + (a % across)];
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  };
}

/** Ink laid by outlines: signed areas added up cell by cell and summed along each row (so the edge of a letter is as exact as its outline). What goes over an edge comes in at the other. */
class Plate {
  readonly w = WIDE * FINE;
  readonly h = HIGH * FINE;
  readonly d = new Uint8Array(this.w * this.h);
  /** Lays one glyph's rings with the pen at (x, y) mm. */
  lay(rings: readonly (readonly (readonly [number, number])[])[], x: number, y: number, ink = 255): void {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of rings) for (const [a, b] of r) { if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; }
    if (!(x1 > x0)) return;
    const X = Math.floor((x + x0) * FINE) - 1, Y = Math.floor((y + y0) * FINE) - 1, w = Math.ceil((x1 - x0) * FINE) + 4, h = Math.ceil((y1 - y0) * FINE) + 4, acc = new Float32Array(w * h);
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) edge(acc, w, (x + r[j][0]) * FINE - X, (y + r[j][1]) * FINE - Y, (x + r[i][0]) * FINE - X, (y + r[i][1]) * FINE - Y);
    for (let j = 0; j < h; j++) {
      let sum = 0;
      const row = ((((Y + j) % this.h) + this.h) % this.h) * this.w;
      for (let i = 0; i < w; i++) {
        sum += acc[j * w + i];
        const v = Math.min(1, Math.abs(sum)) * ink;
        if (v > 0.5) { const k = row + ((((X + i) % this.w) + this.w) % this.w); if (v > this.d[k]) this.d[k] = v; }
      }
    }
  }
  box(x0: number, y0: number, x1: number, y1: number, ink = 255): void { this.lay([[[0, 0], [x1 - x0, 0], [x1 - x0, y1 - y0], [0, y1 - y0]]], x0, y0, ink); }
}
/** One edge of an outline: how much of each cell lies to the right of it. */
function edge(acc: Float32Array, w: number, ax: number, ay: number, bx: number, by: number): void {
  if (ay === by) return;
  const dir = ay < by ? 1 : -1;
  if (dir < 0) { [ax, bx] = [bx, ax]; [ay, by] = [by, ay]; }
  const slope = (bx - ax) / (by - ay);
  for (let j = Math.floor(ay), x = ax; j < by; j++) {
    const top = Math.max(ay, j), low = Math.min(by, j + 1), dy = low - top, next = x + slope * dy, d = dir * dy, l = Math.min(x, next), r = Math.max(x, next), i0 = Math.floor(l), i1 = Math.ceil(r), row = j * w;
    if (i1 <= i0 + 1) { const mid = 0.5 * (l + r) - i0; acc[row + i0] += d * (1 - mid); acc[row + i0 + 1] += d * mid; }
    else {
      const s = 1 / (r - l), f = l - i0, a0 = 0.5 * s * (1 - f) * (1 - f), g = r - i1 + 1, am = 0.5 * s * g * g;
      acc[row + i0] += d * a0;
      if (i1 === i0 + 2) acc[row + i0 + 1] += d * (1 - a0 - am);
      else { const a1 = s * (1.5 - f); acc[row + i0 + 1] += d * (a1 - a0); for (let i = i0 + 2; i < i1 - 1; i++) acc[row + i] += d * s; acc[row + i1 - 1] += d * (1 - (a1 + (i1 - i0 - 3) * s) - am); }
      acc[row + i1] += d * am;
    }
    x = next;
  }
}

/** Type of one face at one height of its capitals. */
class Type {
  private readonly made = new Map<string, { rings: [number, number][][]; on: number }>();
  constructor(private readonly key: FaceKey, readonly cap: number, private readonly tight = 1) {}
  private glyph(ch: string): { rings: [number, number][][]; on: number } {
    let g = this.made.get(ch);
    if (!g) {
      const f = face(this.key), s = this.cap / f.capHeight, q = f.glyph(f.glyphIndex(ch.codePointAt(0)!));
      this.made.set(ch, (g = { rings: flattenGlyph(q, s, 0.012), on: q.advance * s * this.tight }));
    }
    return g;
  }
  long(text: string): number { let x = 0; for (const ch of text) x += this.glyph(ch).on; return x; }
  /** Sets a word with its foot at y; returns where the pen is then. */
  set(p: Plate, text: string, x: number, y: number, ink = 255): number { for (const ch of text) { const g = this.glyph(ch); if (g.rings.length) p.lay(g.rings, x, y, ink); x += g.on; } return x; }
}

/** Small print from (x, y) down to `end`, set to the width of its column; begins at word `from` of BODY. Returns the next word. */
function column(p: Plate, t: Type, x: number, y: number, end: number, leading: number, from: number): number {
  const space = t.cap * 0.42;
  for (let indent = 0; y <= end; y += leading) {
    const line: string[] = [];
    let long = indent, last = false;
    while (true) {
      const word = BODY[from % BODY.length], more = t.long(word);
      if (line.length && long + space + more > COLUMN) break;
      long += (line.length ? space : 0) + more;
      line.push(word);
      from++;
      // (a paragraph ends now and then, where a sentence does)
      if (/[.]$/.test(word) && hashSeed('end', from) % 100 < 22) { last = true; break; }
    }
    const open = last || line.length < 2 ? space : space + (COLUMN - long) / (line.length - 1);
    let at = x + indent;
    for (const word of line) at = t.set(p, word, at, y) + open;
    indent = last ? 3.2 : 0;
  }
  return from;
}

interface Box { x: number; y: number; w: number; h: number }
/** Two pictures of our own, as light 0..1 at a place 0..1 across and down: a hill with a house and firs in the snow; a boat on a lake in the evening. */
function hill(u: number, v: number, n: (x: number, y: number) => number): number {
  let l = 0.5 + 0.34 * v + 0.16 * (n(60 * u, 30 * v) - 0.5);
  const far = 0.5 - 0.1 * Math.sin(3.1 * u + 0.6) - 0.03 * Math.sin(11 * u), near = 0.74 - 0.13 * Math.sin(2.6 * u + 2.5);
  if (v > far) l = 0.58 + 0.12 * (n(90 * u, 60 * v) - 0.5);
  for (const [x, foot, tall] of [[0.1, 0.72, 0.36], [0.2, 0.76, 0.27], [0.82, 0.72, 0.4], [0.93, 0.76, 0.3]] as const) { const t = (v - foot + tall) / tall; if (t > 0 && t < 1 && Math.abs(u - x) < 0.075 * t * (0.72 + 0.28 * ((t * 4.5) % 1))) l = 0.14 + 0.14 * n(200 * u, 200 * v); }
  if (v > near) l = 0.93 - 0.2 * (v - near) - 0.1 * n(40 * u, 80 * v);
  if (u > 0.42 && u < 0.64 && v > 0.52 && v < near + 0.06) l = u < 0.5 ? 0.3 : 0.44;
  if (v < 0.53 && v > 0.36 && Math.abs(u - 0.53) < 0.16 * ((v - 0.34) / 0.19)) l = 0.88;
  if (v > 0.58 && v < 0.67 && (Math.abs(u - 0.55) < 0.016 || Math.abs(u - 0.6) < 0.016)) l = 0.95;
  return clamp(l);
}
function lake(u: number, v: number, n: (x: number, y: number) => number): readonly number[] {
  const shore = 0.5 - 0.05 * Math.sin(5 * u) - 0.04 * Math.sin(13 * u + 1), t = v < 0.52 ? v / 0.52 : (1 - v) / 0.48, c = 0.12 * (n(20 * u, 90 * v) - 0.5);
  let q = [clamp(0.36 + 0.56 * t + c), clamp(0.5 + 0.22 * t + c), clamp(0.66 - 0.2 * t + c)];
  if (v > shore && v < 0.53) q = [0.16, 0.24, 0.27];
  if (v >= 0.53) { const s = 0.88 + 0.16 * n(26 * u, 190 * v); q = q.map((k) => clamp(k * s)); }
  const hull = (v - 0.66) / 0.07;
  if (hull > 0 && hull < 1 && Math.abs(u - 0.55) < 0.17 - 0.06 * hull) q = [0.66, 0.16, 0.13];
  if (v > 0.26 && v < 0.655 && u > 0.56 && u < 0.56 + 0.17 * ((v - 0.26) / 0.395)) q = [0.94, 0.91, 0.84];
  if (v > 0.24 && v < 0.67 && Math.abs(u - 0.55) < 0.005) q = [0.2, 0.15, 0.12];
  return q;
}

/** A grey picture of a newspaper: dots on a screen turned by 45 degrees, larger where it is dark, and never quite none nor quite full. */
function screened(p: Plate, b: Box, light: (u: number, v: number) => number): void {
  const PITCH = 0.3, k = Math.PI / (PITCH * Math.SQRT1_2), [i0, j0, i1, j1] = [b.x, b.y, b.x + b.w, b.y + b.h].map((v) => Math.round(v * FINE)), wave = Float32Array.from({ length: i1 - i0 + j1 }, (_, q) => 0.25 * Math.cos((k * (q + i0 + 1)) / FINE)), anti = Float32Array.from({ length: i1 + j1 }, (_, q) => 0.25 * Math.cos((k * q) / FINE));
  // (light is asked for every third cell: the screen is coarser)
  for (let j = j0; j < j1; j += 3) for (let i = i0; i < i1; i += 3) {
    const dark = clamp(1 - light((i + 1.5 - i0) / (i1 - i0), (j + 1.5 - j0) / (j1 - j0)), 0.06, 0.94);
    // (the two waves make a hill of every dot and a hollow between; their sum is over 1 - dark on about that share of it)
    for (let y = j; y < Math.min(j + 3, j1); y++) for (let x = i; x < Math.min(i + 3, i1); x++) p.d[(y % p.h) * p.w + (x % p.w)] = 255 * clamp(0.5 + (0.5 + wave[x + y - i0] + anti[Math.abs(x - y)] - 1 + dark) * 3.2);
  }
}

function smaller({ w, h, d }: Level): Level {
  const W = w >> 1, H = h >> 1, o = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = 2 * (j * w + i); o[j * W + i] = (d[k] + d[k + 1] + d[k + w] + d[k + w + 1] + 2) >> 2; }
  return { w: W, h: H, d: o };
}
/** The ink lies not quite evenly: a little thinner here and there, and where the sheet has small hollows. */
function unevenly(p: Plate, much: number): void {
  const broad = slow(1, 11, 15), fine = new Rng(hashSeed('page', 'hollows')), tile = Float32Array.from({ length: 4096 }, () => fine.float());
  for (let j = 0; j < p.h; j += 4) for (let i = 0; i < p.w; i += 4) {
    let keep = 0;
    for (let y = j; y < j + 4; y++) for (let k = y * p.w + i, e = k + 4; k < e; k++) if (p.d[k]) p.d[k] *= keep ||= 1 - much * (0.16 * broad(i / FINE, j / FINE) + 0.24 * tile[((j >> 2) & 63) * 64 + ((i >> 2) & 63)] ** 3);
  }
}

function newspaper(): Page {
  const p = new Plate(), f = FACES.newspaper, body = new Type(f.body, 2.05, 0.97), small = new Type(f.small, 1.7), [L, R] = [GAP / 2, GAP / 2 + COLUMN + GAP], rule = (x0: number, x1: number, y: number, t: number): void => p.box(x0, y, x1, y + t);
  const head = (text: string, x: number, y: number, cap: number): void => void new Type(f.head, cap, 0.95).set(p, text, x, y);
  let w = column(p, body, L, 2.6, 30, 3.1, 0);
  rule(L, WIDE - L, 33.4, 0.35);
  head(HEADS.newspaper[0], L, 43.6, 7.6);
  const picture = { x: L, y: 47.5, w: 62, h: 41 }, n = slow(3, 24, 33);
  screened(p, picture, (u, v) => hill(u, v, n));
  small.set(p, 'The hill behind the school on Monday morning', L, 92);
  w = column(p, body, L, 97, 128.5, 3.1, w);
  w = column(p, body, R, 2.6, 15, 3.1, w);
  head(HEADS.newspaper[1], R, 23.6, 4.6);
  w = column(p, body, R, 29, 31, 3.1, w);
  // (beside the picture a narrow stretch stays free but for one large figure of the weather)
  head('-7', 68, 60, 9.5); small.set(p, 'IN THE VALLEY', 68.4, 65); rule(68, 93, 68, 0.12); small.set(p, 'Snow until noon,', 68.4, 72); small.set(p, 'then sun.', 68.4, 75);
  head(HEADS.newspaper[2], R, 97.4, 4.1);
  w = column(p, body, R, 103, 146, 3.1, w);
  w = column(p, body, L, 131.1, 168, 3.1, w);
  head(HEADS.newspaper[3], R, 153.4, 4.2);
  w = column(p, body, R, 159, 197, 3.1, w);
  rule(L, L + COLUMN, 171.5, 0.25);
  head(HEADS.newspaper[4], L, 178, 4.6);
  column(p, body, L, 183.6, 197, 3.1, w);
  // the line between the columns
  for (const [a, b] of [[0, 31], [93.5, HIGH]]) p.box(WIDE / 2 - 0.05, a, WIDE / 2 + 0.05, b);
  unevenly(p, 1);
  return { plate: levels(p), ink: NEWS };
}
const levels = (p: Plate): Level[] => { const out: Level[] = [p]; while (out.length < 6) out.push(smaller(out[out.length - 1])); return out; };

function magazine(): Page {
  const p = new Plate(), f = FACES.magazine, body = new Type(f.body, 2.15), small = new Type(f.small, 1.9, 1.06), [L, R] = [GAP / 2, GAP / 2 + COLUMN + GAP];
  const tint: Level = { w: WIDE * COARSE, h: HIGH * COARSE, d: new Uint8Array(3 * WIDE * COARSE * HIGH * COARSE).fill(255) }, inks: Level = { w: WIDE, h: HIGH, d: new Uint8Array(WIDE * HIGH) }, n = slow(4, 24, 33);
  const paint = (b: Box, of: (u: number, v: number) => readonly number[]): void => { for (let j = Math.round(b.y * COARSE); j < (b.y + b.h) * COARSE; j++) for (let i = Math.round(b.x * COARSE); i < (b.x + b.w) * COARSE; i++) {
    // (the mean of nine places: an edge has no steps)
    const sum = [0, 0, 0];
    for (let q = 0; q < 9; q++) of(((i + (q % 3) / 3 + 1 / 6) / COARSE - b.x) / b.w, ((j + Math.floor(q / 3) / 3 + 1 / 6) / COARSE - b.y) / b.h).forEach((v, k) => (sum[k] += (255 * v) / 9));
    tint.d.set(sum, 3 * ((j % tint.h) * tint.w + (i % tint.w)));
  } };
  const inked = (b: Box, which: number): void => { for (let j = b.y; j < b.y + b.h; j++) inks.d.fill(which, j * WIDE + b.x, j * WIDE + b.x + b.w); };
  const head = (text: string, x: number, y: number, cap: number, which: number): void => { new Type(f.head, cap, 1.02).set(p, text, x, y); inked({ x: 0, y: Math.floor(y - cap - 1), w: WIDE, h: Math.ceil(cap + 2) }, which); };
  paint({ x: 0, y: 0, w: 66, h: 50 }, (u, v) => lake(u, v, n));
  small.set(p, 'The lake in the', 69, 6); small.set(p, 'first week of', 69, 9.4); small.set(p, 'October.', 69, 12.8);
  head(HEADS.magazine[3], L, 64.5, 9.4, 1);
  let w = column(p, body, L, 71.5, 129, 3.7, 40);
  w = column(p, body, R, 71.5, 86, 3.7, w);
  // a box of colour with white letters in it
  const box = { x: 49, y: 90, w: 47, h: 30 };
  paint(box, (u, v) => [0.16 + 0.03 * v, 0.42 + 0.03 * u, 0.4]);
  for (const [text, cap, y] of [[HEADS.magazine[0], 5.4, 99.5], ['You need a square sheet,', 2.3, 105.5], ['a pair of scissors and', 2.3, 109.7], ['one quiet evening.', 2.3, 113.9]] as const) new Type(cap > 3 ? f.head : f.small, cap, 1.03).set(p, text, 52.5, y);
  inked(box, 3);
  w = column(p, body, R, 125, 152, 3.7, w);
  w = column(p, body, L, 130.7, 160, 3.7, w);
  // a stripe of colour over the whole page, and the next piece
  paint({ x: 0, y: 165, w: WIDE, h: 9 }, () => [0.93, 0.73, 0.2]);
  new Type(f.head, 4.6, 1.05).set(p, HEADS.magazine[1], L, 171.8);
  w = column(p, body, L, 180, 197, 3.7, w);
  column(p, body, R, 180, 197, 3.7, w);
  new Type(f.head, 5.2, 1.02).set(p, HEADS.magazine[2], R, 160);
  inked({ x: 48, y: 154, w: 48, h: 8 }, 2);
  unevenly(p, 0.35);
  return { plate: levels(p), tint, inks, ink: GLOSSY };
}

const made = new Map<Kind, Page>();
/** The page of this paper. Its letters must have been read (pageReady). */
export function pageOf(paper: PaperTypeId): Page {
  const kind: Kind = paper === 'magazine' ? 'magazine' : 'newspaper';
  let p = made.get(kind);
  if (!p) made.set(kind, (p = kind === 'magazine' ? magazine() : newspaper()));
  return p;
}
/** Reads the letters of both pages. */
export const pageReady = (): Promise<void> => loadFaces(Object.values(FACES).flatMap((f) => Object.values(f)));

/** Value of a level at (x, y) of its own cells, between the four round it. */
function at({ w, h, d }: Level, x: number, y: number, n = 1, c = 0): number {
  x -= 0.5; y -= 0.5;
  let i = Math.floor(x), j = Math.floor(y);
  const s = x - i, t = y - j;
  i = ((i % w) + w) % w; j = ((j % h) + h) % h;
  const k = i + 1 === w ? 0 : i + 1, a = j * w, b = (j + 1 === h ? 0 : j + 1) * w;
  return (d[n * (a + i) + c] * (1 - s) + d[n * (a + k) + c] * s) * (1 - t) + (d[n * (b + i) + c] * (1 - s) + d[n * (b + k) + c] * s) * t;
}

export interface PageOptions {
  paper: PaperTypeId;
  /** One number for every piece: where on the page it was cut, and which way round. */
  seed: number;
  /** 0..1: how much of the other side shows through. */
  through: number;
}
/** How far the print of the other side has spread when it comes through, mm. */
const SOFT = 0.45;

/** Prints the page over the plain sheet that is there. w x h pixels from ox, oy; mm: pixels to a mm. */
export function paintPage(data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, mm: number, o: PageOptions): void {
  const page = pageOf(o.paper), rng = new Rng(hashSeed(o.seed, 'page')), turn = rng.range(0, 2 * Math.PI), du = Math.cos(turn) / mm, dv = Math.sin(turn) / mm, fu = rng.range(0, WIDE), fv = rng.range(0, HIGH), bu = rng.range(0, WIDE), bv = rng.range(0, HIGH);
  const { plate, tint, inks, ink } = page, top = plate.length - 1, fine = clamp(Math.log2(FINE / mm), 0, top), lo = Math.floor(fine), hi = Math.min(top, lo + 1), part = fine - lo, one = FINE / 2 ** lo, two = FINE / 2 ** hi;
  const soft = clamp(Math.round(Math.log2(FINE * Math.max(SOFT, 1 / mm))), 0, top), back = FINE / 2 ** soft, through = o.through * (tint ? 0.6 : 1.25);
  for (let y = 0, q = 0; y < h; y++) for (let x = 0; x < w; x++, q += 4) {
    const X = ox + x + 0.5, Y = oy + y + 0.5, u = X * du - Y * dv, v = X * dv + Y * du, a = fu + u, b = fv + v;
    let s = at(plate[lo], a * one, b * one);
    if (part > 0.02 && hi > lo) s += (at(plate[hi], a * two, b * two) - s) * part;
    s /= 255;
    // (from behind: mirrored)
    const g = 1 - through * (at(plate[soft], (bu - u) * back, (bv + v) * back) / 255) * (1 - s);
    const c = inks ? ink[inks.d[((Math.floor(b) % HIGH) + HIGH) % HIGH * WIDE + ((Math.floor(a) % WIDE) + WIDE) % WIDE]] : ink[0], pale = c[0] > 240;
    for (let k = 0; k < 3; k++) {
      const sheet = data[q + k] * g, under = tint ? (sheet * at(tint, a * COARSE, b * COARSE, 3, k)) / 255 : sheet;
      // (ink takes light from the sheet it is on; white letters are the sheet itself, left free)
      data[q + k] = under + ((pale ? sheet : Math.min(under, (sheet * c[k]) / 232)) - under) * s;
    }
  }
}
