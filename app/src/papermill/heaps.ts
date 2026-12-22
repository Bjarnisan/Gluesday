/** EXPERIMENT (paper mill): the scraps: what is cut from which paper, and the three heaps. */
import { seeded, mixPulp, Tub, area, type Flake, type Kind, type Pt, type RGB } from './pulp';
import { RES, canvas, swatch } from './shots';
import type { Textures } from './sheet';

export const TUB = { w: 240, h: 172 };

export interface Stock {
  tex: Textures;
  id: Record<string, number>;
}

/** The mean colour of a picture inside a ring of mm. */
function meanColour(img: HTMLCanvasElement, u: number, v: number, ring: readonly Pt[]): RGB {
  const [, g] = canvas(12, 12);
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  g.drawImage(img, (u + x0) * RES, (v + y0) * RES, Math.max(1, (Math.max(...xs) - x0) * RES), Math.max(1, (Math.max(...ys) - y0) * RES), 0, 0, 12, 12);
  const d = g.getImageData(0, 0, 12, 12).data;
  let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) (r += d[i]), (gg += d[i + 1]), (b += d[i + 2]), n++;
  return n ? [Math.round(r / n), Math.round(gg / n), Math.round(b / n)] : [235, 230, 215];
}

export async function makeStock(good: HTMLCanvasElement, bad: HTMLCanvasElement): Promise<Stock> {
  const page = ['and on the third day of the', 'snow the post came late, with', 'parcels tied in string and a', 'letter from the north that we', 'read twice by the stove while', 'the kettle sang to itself and'];
  const list: HTMLCanvasElement[] = [];
  const id: Record<string, number> = {};
  const add = (name: string, c: HTMLCanvasElement): void => void (id[name] = list.push(c) - 1);
  add('good', good);
  add('bad', bad);
  add('red', await swatch('#c0282d', 'construction'));
  add('green', await swatch('#2f6b45', 'construction'));
  add('blue', await swatch('#2b5fa8', 'construction'));
  add('yellow', await swatch('#e9c043', 'construction'));
  add('cream', await swatch('#f3ecd9', 'cardstock'));
  add('white', await swatch('#f8f8f5', 'printer'));
  add('kraft', await swatch('#b48958', 'kraft'));
  add('tissue', await swatch('#e8718a', 'tissue'));
  add('page', await swatch('#e4ddcc', 'newspaper', { font: 'Georgia, serif', colour: '#1c1a17', size: 4.2, lines: page }));
  add('letter', await swatch('#f3ecd9', 'cardstock', { font: '"Playfair Display", Georgia, serif', colour: '#a3161c', size: 30, lines: ['RYR', 'YRY'] }));
  // petals, foil and glitter are not sheets of paper: small pictures of their own
  const flat = (base: string, spot: (g: CanvasRenderingContext2D, x: number, y: number, r: () => number) => void, n: number): HTMLCanvasElement => {
    const [c, g] = canvas(90 * RES, 90 * RES);
    g.fillStyle = base;
    g.fillRect(0, 0, c.width, c.height);
    const r = seeded(n);
    for (let i = 0; i < n; i++) spot(g, r() * c.width, r() * c.height, r);
    return c;
  };
  add('petal', flat('#d9577a', (g, x, y, r) => {
    g.strokeStyle = r() < 0.5 ? 'rgba(255,205,215,0.5)' : 'rgba(130,25,70,0.35)';
    g.lineWidth = 1 + r() * 2;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + 10, y + 30, x + r() * 20 - 4, y + 60);
    g.stroke();
  }, 2400));
  const facet = (light: number) => (g: CanvasRenderingContext2D, x: number, y: number, r: () => number): void => {
    g.fillStyle = `hsl(${40 + r() * 8}, 75%, ${30 + r() * r() * light}%)`;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 5 + r() * 9, y + r() * 4);
    g.lineTo(x + r() * 6, y + 5 + r() * 9);
    g.fill();
  };
  add('gold', flat('#a57c22', facet(62), 5200));
  return { tex: { list, res: RES }, id };
}

/** An irregular offcut about `size` mm across: a strip, a corner, a sliver. */
export function scrapRing(size: number, r: () => number): Pt[] {
  const n = 4 + Math.floor(r() * 3), stretch = 0.45 + r() * 0.75;
  const turn = r() * 6.283, c = Math.cos(turn), s = Math.sin(turn);
  return Array.from({ length: n }, (_, i) => {
    const a = ((i + r() * 0.6) / n) * 6.283, k = (size / 2) * (0.65 + r() * 0.55);
    const x = Math.cos(a) * k / Math.sqrt(stretch), y = Math.sin(a) * k * Math.sqrt(stretch);
    return [x * c - y * s, x * s + y * c] as Pt;
  });
}

export interface Item {
  from: string;
  kind: Kind;
  n: number;
  size: [number, number];
  keep?: string;
  colour?: RGB;
}

/** Throws scraps of a recipe into a tub; `place` says where each lands. */
export function throwIn(tub: Tub, stock: Stock, items: readonly Item[], seed: number, place?: (i: number, r: () => number) => Pt): Flake[] {
  const r = seeded(seed);
  const out: Flake[] = [];
  let i = 0;
  for (const it of items)
    for (let k = 0; k < it.n; k++, i++) {
      const tex = stock.id[it.from];
      const img = stock.tex.list[tex] as HTMLCanvasElement;
      const w = img.width / RES, h = img.height / RES;
      const size = it.size[0] + r() * (it.size[1] - it.size[0]);
      let ring = scrapRing(size, r);
      if (it.kind === 'yarn') ring = [[-size, -0.6], [size, -0.3], [size, 0.6], [-size, 0.4]];
      if (it.kind === 'petal') ring = Array.from({ length: 12 }, (_, j) => {
        const a = (j / 12) * 6.283;
        return [Math.cos(a) * size * 0.55, Math.sin(a) * size * 0.34 * (1 + 0.25 * Math.cos(a))] as Pt;
      });
      const u = Math.min(w - size, Math.max(size, size + r() * (w - 2 * size)));
      const v = Math.min(h - size, Math.max(size, size + r() * (h - 2 * size)));
      const [x, y] = place ? place(i, r) : ([15 + r() * (tub.w - 30), 15 + r() * (tub.h - 30)] as Pt);
      out.push(tub.add({ kind: it.kind, ring, x, y, a: r() * 6.283, tex, u, v, colour: it.colour ?? meanColour(img, u, v, ring), keep: it.keep }));
    }
  return out;
}

/** The half letter and the red fleck: the two bits that must be found again in the new sheet. */
export function keepsakes(tub: Tub, stock: Stock, at: Pt, red: Pt): void {
  const img = stock.tex.list[stock.id.letter] as HTMLCanvasElement;
  // the lower part of the big R of the first row, torn across
  const ring: Pt[] = [[-11, -10], [-3, -11.5], [8, -10], [10, -2], [10.5, 3], [5, 5.5], [1, 3.5], [-5, 6], [-11, 4]];
  const u = 13, v = 18.5;
  tub.add({ kind: 'card', ring, x: at[0], y: at[1], a: -0.3, tex: stock.id.letter, u, v, colour: meanColour(img, u, v, ring), keep: 'letter', depth: 0 });
  tub.add({ kind: 'card', ring: [[-4, -3], [1, -4.5], [5, -1], [3, 4], [-3.5, 3]], x: red[0], y: red[1], a: 0.4, tex: stock.id.red, u: 40, v: 40, colour: [186, 34, 40], keep: 'red', depth: 0.05 });
}

/** Heap 1: the finished card's offcuts and the failed card, with petals, yarn, glitter and an old page. */
export const HEAP_XMAS: Item[] = [
  { from: 'cream', kind: 'card', n: 22, size: [14, 30] },
  { from: 'bad', kind: 'card', n: 6, size: [30, 44] },
  { from: 'good', kind: 'card', n: 8, size: [16, 28] },
  { from: 'red', kind: 'paper', n: 8, size: [10, 22] },
  { from: 'green', kind: 'paper', n: 6, size: [10, 22] },
  { from: 'page', kind: 'paper', n: 7, size: [20, 34] },
  { from: 'white', kind: 'paper', n: 8, size: [14, 28] },
  { from: 'petal', kind: 'petal', n: 7, size: [9, 14] },
  { from: 'red', kind: 'yarn', n: 4, size: [8, 14], colour: [168, 32, 44] },
  { from: 'gold', kind: 'glitter', n: 26, size: [2, 3.5] },
  { from: 'gold', kind: 'foil', n: 3, size: [8, 14] },
];
/** Heap 2: brown bags, blue paper and letters. */
export const HEAP_KRAFT: Item[] = [
  { from: 'kraft', kind: 'card', n: 34, size: [16, 34] },
  { from: 'blue', kind: 'paper', n: 15, size: [12, 26] },
  { from: 'page', kind: 'paper', n: 9, size: [16, 30] },
  { from: 'white', kind: 'paper', n: 5, size: [12, 24] },
  { from: 'blue', kind: 'yarn', n: 3, size: [8, 14], colour: [40, 66, 120] },
];
/** Heap 3: mostly white, a little pink tissue and yellow petals. */
export const HEAP_PALE: Item[] = [
  { from: 'white', kind: 'paper', n: 42, size: [16, 34] },
  { from: 'cream', kind: 'card', n: 14, size: [14, 28] },
  { from: 'tissue', kind: 'tissue', n: 7, size: [18, 30] },
  { from: 'yellow', kind: 'petal', n: 16, size: [8, 13] },
  { from: 'gold', kind: 'glitter', n: 12, size: [2, 3] },
];

/** Stirs a tub for `seconds` with a hand going round it. */
export function stir(tub: Tub, seconds: number, wear = 1.6, dt = 1 / 30): void {
  for (let t = 0; t < seconds; t += dt) {
    const a = t * 3.1, x = tub.w / 2 + Math.cos(a) * tub.w * 0.28, y = tub.h / 2 + Math.sin(a) * tub.h * 0.26;
    tub.stirrer = { x, y, vx: -Math.sin(a) * tub.w * 0.87, vy: Math.cos(a) * tub.h * 0.81 };
    tub.swirl = Math.min(2.4, tub.swirl + dt * 2);
    tub.step(dt, wear);
  }
  tub.stirrer = null;
}

export { mixPulp, area };
