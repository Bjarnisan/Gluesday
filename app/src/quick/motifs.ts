/**
 * How the quick card builds one shape of the occasions out of paper: its outline, and the small pieces glued on it
 * (a window on a house, eyes on a rabbit). Outlines come from model/occasions.ts MOTIFS.
 */
import { MOTIFS, STOCK, type Stock } from '../model/occasions';
import type { ShapeKind, Vec2 } from '../model/types';

/** A small piece on a motif, in the motif's 100 x 100 box (y down). */
export interface Detail {
  shape: 'circle' | 'rect' | 'star' | 'heart' | 'self';
  x: number;
  y: number;
  w: number;
  h: number;
  rot?: number;
  /** A stock colour, or 'light' / 'dark' = the nearest that shows on the motif. */
  c: Stock | 'light' | 'dark';
  /** From which level it is made: 0 all, 1 Weekend crafter, 2 Master. */
  from: 0 | 1 | 2;
  /** Accent paper (glitter or foil) where the occasion has it. */
  shiny?: boolean;
  /** Always there, however thin: a Norwegian flag without its blue is another flag. */
  must?: true;
}

const d = (shape: Detail['shape'], x: number, y: number, w: number, h: number, c: Detail['c'], from: Detail['from'], more: Partial<Detail> = {}): Detail => ({ shape, x, y, w, h, c, from, ...more });

export const DETAILS: Record<string, Detail[]> = {
  sun: [d('circle', 50, 50, 42, 42, 'yellow', 1), d('circle', 50, 50, 24, 24, 'orange', 2)],
  rosette: [d('circle', 50, 50, 56, 56, 'cream', 0), d('star', 50, 50, 40, 40, 'amber', 0, { shiny: true })],
  flower: [d('circle', 50, 50, 27, 27, 'amber', 0), d('circle', 50, 50, 12, 12, 'rust', 2)],
  balloon: [d('star', 52, 43, 38, 38, 'light', 1), d('circle', 27, 24, 6, 12, 'white', 2, { rot: 0.5 })],
  cake: [d('rect', 50, 63, 82, 7, 'light', 1), d('circle', 26, 80, 9, 9, 'amber', 0), d('circle', 50, 80, 9, 9, 'sky', 0), d('circle', 74, 80, 9, 9, 'amber', 0), d('rect', 50, 38, 17, 15, 'cream', 0), d('circle', 50, 17, 13, 21, 'amber', 0)],
  present: [d('rect', 50, 66, 11, 56, 'light', 0), d('rect', 50, 44.5, 89, 5, 'light', 2)],
  heart: [d('self', 50, 50, 64, 64, 'blush', 1), d('self', 50, 50, 34, 34, 'darkred', 2)],
  egg: [d('circle', 38, 38, 12, 12, 'light', 0), d('circle', 60, 52, 12, 12, 'light', 0), d('circle', 40, 70, 12, 12, 'light', 0)],
  house: [d('rect', 27, 58, 13, 15, 'yellow', 0), d('rect', 73, 58, 13, 15, 'yellow', 0)],
  bird: [d('circle', 66, 34, 6, 6, 'black', 0), d('circle', 44, 59, 32, 19, 'light', 1, { rot: 0.3 })],
  rabbit: [d('circle', 40, 65, 6, 6, 'black', 0), d('circle', 60, 65, 6, 6, 'black', 0), d('heart', 50, 75, 8, 7, 'pink', 0), d('circle', 35, 27, 6, 27, 'blush', 1, { rot: -0.12 }), d('circle', 65, 27, 6, 27, 'blush', 1, { rot: 0.12 })],
  // 22 x 16 parts of 4: white cross 4 parts wide, blue 2, as in the real flag; the pole last
  flag: [d('rect', 41, 38, 16, 64, 'white', 0, { must: true }), d('rect', 53, 38, 88, 16, 'white', 0, { must: true }), d('rect', 41, 38, 8, 64, 'navy', 0, { must: true }), d('rect', 53, 38, 88, 8, 'navy', 0, { must: true }), d('rect', 6.5, 51, 5, 94, 'brown', 0, { must: true })],
  'ribbon-rosette': [
    d('rect', 38.5, 77, 11, 31, 'white', 0, { rot: 0.27, must: true }), d('rect', 38.5, 77, 5, 31, 'navy', 0, { rot: 0.27, must: true }),
    d('rect', 61.5, 77, 11, 31, 'white', 0, { rot: -0.27, must: true }), d('rect', 61.5, 77, 5, 31, 'navy', 0, { rot: -0.27, must: true }),
    d('circle', 50, 34, 42, 42, 'white', 0, { must: true }), d('circle', 50, 34, 23, 23, 'navy', 0, { must: true }),
  ],
  leaf: [d('rect', 52, 45, 3, 52, 'light', 2, { rot: 0.36 })],
};

/** Usual colour of a thing, best first. Things not listed take the occasion's colours in turn. */
export const NATURAL: Record<string, Stock[]> = {
  sun: ['amber', 'orange', 'yellow'], rosette: ['red', 'salmon', 'orange'], leaf: ['leaf', 'mint', 'yellow'], cloud: ['white', 'paleblue', 'sky'], crescent: ['yellow', 'amber', 'white'],
  heart: ['red', 'darkred', 'pink', 'blush'], egg: ['yellow', 'pink', 'sky'], house: ['rust', 'red'], bird: ['sky', 'blue', 'salmon'], rabbit: ['white', 'brown', 'kraft'], cake: ['pink', 'salmon', 'red', 'blush'],
  'app:tree': ['leaf', 'mint', 'white'], 'app:star': ['amber', 'yellow', 'orange', 'red'], 'app:snowflake': ['white', 'sky', 'paleblue'], 'app:bell': ['amber', 'orange'], 'app:ornament': ['red', 'amber', 'sky'],
};

/** Things that come in several colours: each one on the card takes the next. */
export const MIXED: Record<string, Stock[]> = {
  flower: ['salmon', 'red', 'pink', 'amber', 'lavender'], balloon: ['red', 'sky', 'amber', 'mint', 'pink'],
};

/** Things that have one right colour, on any card. */
export const FIXED: Record<string, Stock> = { flag: 'red', 'ribbon-rosette': 'red' };

const SEGMENTS = 16;
const cache = new Map<string, Vec2[]>();

/** The outline of a motif as one ring in unit space (100 box units = 1, centred on the box). Null = a shape the app draws itself. */
export function motifRing(id: string): Vec2[] | null {
  const name = id;
  const hit = cache.get(name);
  if (hit) return hit;
  if (name === 'rosette') {
    // a pleated rosette: sixteen soft scallops
    const round = Array.from({ length: 192 }, (_, i): Vec2 => {
      const a = (i / 192) * 2 * Math.PI, r = 0.44 + 0.055 * Math.abs(Math.sin(a * 8));
      return [Math.cos(a) * r, Math.sin(a) * r];
    });
    cache.set(name, round);
    return round;
  }
  if (name === 'flag') {
    const field: Vec2[] = [[-0.41, -0.44], [0.03, -0.44], [0.47, -0.44], [0.47, -0.12], [0.47, 0.2], [0.03, 0.2], [-0.41, 0.2], [-0.41, -0.12]];
    cache.set(name, field);
    return field;
  }
  if (name === 'ribbon-rosette') {
    // a pleated round with two ribbon ends under it
    const both = Array.from({ length: 121 }, (_, i): Vec2 => {
      const a = ((60 - (i / 120) * 300) * Math.PI) / 180, r = 0.3 + 0.03 * Math.abs(Math.sin(a * 9));
      return [Math.cos(a) * r, Math.sin(a) * r - 0.16];
    });
    both.push([-0.27, 0.42], [-0.15, 0.39], [-0.07, 0.48], [0, 0.2], [0.07, 0.48], [0.15, 0.39], [0.27, 0.42]);
    cache.set(name, both);
    return both;
  }
  if (name.startsWith('app:') || !(name in MOTIFS)) return null;
  const tok = MOTIFS[name].d.match(/[MLCQZ]|-?[\d.]+/g) ?? [];
  const ring: Vec2[] = [];
  let cmd = '';
  let i = 0;
  const point = (): Vec2 => [Number(tok[i++]) / 100 - 0.5, Number(tok[i++]) / 100 - 0.5];
  while (i < tok.length) {
    if (/[MLCQZ]/.test(tok[i])) cmd = tok[i++];
    if (cmd === 'Z') break;
    if (cmd === 'M' || cmd === 'L') ring.push(point());
    else {
      const ctrl: Vec2[] = [ring[ring.length - 1], point(), point()];
      if (cmd === 'C') ctrl.push(point());
      for (let s = 1; s <= SEGMENTS; s++) {
        let q = ctrl;
        const t = s / SEGMENTS;
        while (q.length > 1) q = q.slice(1).map((b, j): Vec2 => [q[j][0] + (b[0] - q[j][0]) * t, q[j][1] + (b[1] - q[j][1]) * t]);
        ring.push(q[0]);
      }
    }
  }
  cache.set(name, ring);
  return ring;
}

export interface MotifBox { x0: number; y0: number; w: number; h: number }

/** The motif's own bounds inside its unit box. */
export function motifBox(id: string): MotifBox {
  if (id === 'flag') return { x0: -0.46, y0: -0.46, w: 0.93, h: 0.94 }; // with its pole
  const ring = motifRing(id);
  if (!ring) return { x0: -0.5, y0: -0.5, w: APP_ASPECT[id] ?? 1, h: 1 };
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  return { x0, y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
}

/** Width / height of the shapes the app draws itself, where they are not square. */
const APP_ASPECT: Record<string, number> = { 'app:tree': 0.75, 'app:ornament': 0.85, 'app:bell': 0.9 };

export const motifAspect = (id: string): number => { const b = motifBox(id); return b.w / b.h; };

export const appKind = (id: string): ShapeKind => (id.startsWith('app:') ? (id.slice(4) as ShapeKind) : id === 'heart' ? 'heart' : 'polygon');

/** Has an up and a down. */
export const hasUp = (id: string): boolean => !['app:circle', 'app:snowflake', 'app:star', 'flower', 'sun', 'leaf', 'rosette'].includes(id);

export const stockHex = (s: Stock): string => STOCK[s];
