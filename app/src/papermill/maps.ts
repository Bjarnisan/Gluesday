/**
 * The pixels of a handmade sheet, made from its recipe: colour and height (mm). Seeded, so a card looks the same after
 * opening again and in an export. Runs on the main thread and in the piece workers (OffscreenCanvas). Low skill gives a
 * lumpy, cloudy sheet; God-like is perfectly even, but still fibres, bits and a soft torn edge.
 */
import type { HandSheet, Project } from '../model/types';
import { mulberry32 } from '../util/random';
import { mixPulp, toTriple } from './sheets';

/** The whole sheet, mm: larger than a card, so the card is one piece of it. */
export const SHEET_MM = 200;
/** Pixels per mm of the full maps. */
export const SHEET_RES = 8;

export interface SheetMap {
  /** Side in px and px per mm. */
  size: number;
  res: number;
  data: Uint8ClampedArray;
  /** Thickness above the flattest, mm. */
  height: Float32Array;
}

type Triple = [number, number, number];
type Noise = (x: number, y: number) => number;

function valueNoise(seed: number): Noise {
  const r = mulberry32(seed);
  const t = new Float32Array(65536);
  for (let i = 0; i < t.length; i++) t[i] = r();
  return (x, y) => {
    const xf = Math.floor(x), yf = Math.floor(y);
    const xi = xf & 255, yi = yf & 255, x1 = (xi + 1) & 255, y1 = (yi + 1) & 255;
    let fx = x - xf, fy = y - yf;
    fx *= fx * (3 - 2 * fx);
    fy *= fy * (3 - 2 * fy);
    const a = t[(yi << 8) | xi], b = t[(yi << 8) | x1], c = t[(y1 << 8) | xi], d = t[(y1 << 8) | x1];
    return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
  };
}

const rgba = (c: Triple, a: number): string => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

function draw(sheet: HandSheet, res: number): SheetMap {
  const mm = SHEET_MM, size = Math.round(mm * res);
  const bad = 1 - sheet.skill;
  const rnd = mulberry32(sheet.seed);
  const ground = toTriple(sheet.ground);
  const cv = new OffscreenCanvas(size, size);
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = sheet.ground;
  g.fillRect(0, 0, size, size);
  g.scale(res, res);
  g.lineCap = 'round';

  const colours = sheet.flecks.length ? sheet.flecks.map((f) => toTriple(f.c)) : [ground];
  const pick = (): Triple => {
    let t = rnd();
    for (let i = 0; i < sheet.flecks.length; i++) if ((t -= sheet.flecks[i].share) <= 0) return colours[i];
    return colours[0];
  };
  const soft = (c: Triple, by: number): Triple => mixPulp([{ colour: ground, mass: by }, { colour: c, mass: 1 }]);

  // felted short fibres, many; drawn in a few dozen batches so it stays quick
  const styles: { style: string; width: number; path: Path2D }[] = [];
  for (let i = 0; i < 32; i++) {
    const t = rnd();
    const c: Triple = t < 0.7 ? soft(pick(), 2) : t < 0.86 ? [244, 240, 229] : [96, 82, 70];
    styles.push({ style: rgba(c, 0.12 + rnd() ** 2 * 0.4), width: 0.07 + rnd() * 0.13, path: new Path2D() });
  }
  const stroke = (p: Path2D | CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, x: number, y: number, a: number, len: number): void => {
    const bend = (rnd() - 0.5) * len * 0.7, cos = Math.cos(a), sin = Math.sin(a);
    p.moveTo(x, y);
    p.quadraticCurveTo(x + cos * len * 0.5 - sin * bend, y + sin * len * 0.5 + cos * bend, x + cos * len, y + sin * len);
  };
  for (let i = Math.round(mm * mm * 1.3); i > 0; i--) stroke(styles[i & 31].path, rnd() * mm, rnd() * mm, rnd() * 6.283, 0.4 + rnd() * 1.6);
  for (const s of styles) {
    g.strokeStyle = s.style;
    g.lineWidth = s.width;
    g.stroke(s.path);
  }

  // bits of the scraps that did not dissolve: ragged, some on top, some deep in the sheet
  const n = sheet.flecks.length ? Math.round(mm * mm * 0.034) : 0;
  for (let i = 0; i < n; i++) {
    const c = pick();
    const x = rnd() * mm, y = rnd() * mm;
    const r = (0.25 + rnd() ** 3 * 1.6) * (0.85 + bad * 0.3);
    const deep = rnd() < 0.45;
    const path = new Path2D();
    const corners = 4 + Math.floor(rnd() * 4), turn = rnd() * 6.283, long = 0.6 + rnd();
    for (let k = 0; k < corners; k++) {
      const a = (k / corners) * 6.283, q = r * (0.55 + rnd() * 0.75);
      const u = Math.cos(a) * q * long, v = (Math.sin(a) * q) / long;
      const px = x + u * Math.cos(turn) - v * Math.sin(turn), py = y + u * Math.sin(turn) + v * Math.cos(turn);
      if (k) path.lineTo(px, py);
      else path.moveTo(px, py);
    }
    path.closePath();
    // soaked with the pulp: even a bit on top has taken up a little of its colour
    g.fillStyle = rgba(soft(c, 0.12), deep ? 0.25 + rnd() * 0.25 : 0.92);
    g.fill(path);
    // wet fibres of the pulp felt over the bit's rim
    g.beginPath();
    for (let k = 0; k < 4 + r * 3; k++) {
      const a = rnd() * 6.283;
      stroke(g, x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8, rnd() * 6.283, 0.4 + rnd() * 0.9);
    }
    g.strokeStyle = rnd() < 0.7 ? rgba(ground, 0.7) : rgba(c, 0.55);
    g.lineWidth = 0.09;
    g.stroke();
  }
  // long stray fibres
  for (let i = 0; i < 420; i++) {
    const t = rnd();
    g.beginPath();
    stroke(g, rnd() * mm, rnd() * mm, rnd() * 6.283, 3 + rnd() * 10);
    g.strokeStyle = rgba(t < 0.35 ? [104, 86, 68] : t < 0.6 ? [250, 246, 236] : pick(), 0.3 + rnd() * 0.4);
    g.lineWidth = 0.08 + rnd() * 0.13;
    g.stroke();
  }

  // thickness: where the pulp settled thick or thin; lumps that never opened
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  const height = new Float32Array(size * size);
  const a = valueNoise(sheet.seed + 1), b = valueNoise(sheet.seed + 2);
  const cloud = 0.008 + bad * 0.13, floc = 0.022 + bad * 0.03;
  for (let py = 0, i = 0; py < size; py++) {
    const y = py / res;
    for (let px = 0; px < size; px++, i++) {
      const x = px / res;
      const big = (a((x + y * 0.6) / 24, (y - x * 0.6) / 24) - 0.5) * 1.3 + (b((x - y * 1.7) / 17, (y + x * 1.7) / 17) - 0.5) * 0.7;
      const small = (b((x + y * 0.6) / 3, (y - x * 0.6) / 3) - 0.5) * 0.65 + (a((x - y * 1.7) / 3.4, (y + x * 1.7) / 3.4) - 0.5) * 0.35;
      const grain = a(x / 0.55, y / 0.55) - 0.5;
      const wad = bad > 0.3 ? Math.min(1, Math.max(0, b((x + y * 0.8) / 4.5 + 9, (y - x * 0.8) / 4.5) * 0.7 + a((x - y) / 1.6, (x + y) / 1.6) * 0.3 - 0.69) * 9) * bad : 0;
      // thin is darker and less bright, a heap is paler
      const k = 1 + big * cloud + small * floc + grain * 0.035;
      const lift = wad * 30;
      const j = i * 4;
      d[j] = d[j] * k + lift;
      d[j + 1] = d[j + 1] * k + lift;
      d[j + 2] = d[j + 2] * k + lift;
      d[j + 3] = 255;
      height[i] = Math.max(0, 0.12 + big * (0.04 + bad * 0.28) + small * (0.05 + bad * 0.1) + grain * 0.07 + wad * 0.4);
    }
  }
  return { size, res, data: d, height };
}

const cache = new Map<string, SheetMap>();
const keyOf = (s: HandSheet, res: number): string => `${s.id}:${s.seed}:${res}`;
function keep(key: string, m: SheetMap): void {
  cache.set(key, m);
  if (cache.size > 3) cache.delete(cache.keys().next().value!);
}

const warming = new Set<string>();
/** Has the full maps drawn in a worker ahead of use (about a second of work). */
export function warmSheet(sheet: HandSheet): void {
  const key = keyOf(sheet, SHEET_RES);
  if (typeof Worker === 'undefined' || cache.has(key) || warming.has(key)) return;
  warming.add(key);
  const w = new Worker(new URL('./warm.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (e: MessageEvent<{ map: SheetMap }>) => (keep(key, e.data.map), warming.delete(key));
  w.onerror = () => (warming.delete(key), w.terminate());
  w.postMessage(sheet);
}
/** The maps of a sheet (kept, a few at a time). Null where there is no canvas (unit tests). */
export function sheetMap(sheet: HandSheet, res = SHEET_RES): SheetMap | null {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const key = keyOf(sheet, res);
  let m = cache.get(key);
  if (m) cache.delete(key);
  else m = draw(sheet, res);
  keep(key, m);
  return m;
}

/** Back and forth over the sheet, so a piece bigger than it never meets a seam. */
const mirror = (v: number, n: number): number => {
  const m = ((v % (2 * n)) + 2 * n) % (2 * n);
  return m < n ? m : 2 * n - 1 - m;
};

/** Where on the sheet a piece with this seed was cut from, mm. */
const cutAt = (seed: number): [number, number] => {
  const r = mulberry32(seed ^ 0x51ee7);
  return [20 + r() * 110, 20 + r() * 110];
};

/** Calls `f(pixel, sheetPixel)` for every pixel of a piece's rect. */
function overPiece(map: SheetMap, w: number, h: number, ox: number, oy: number, pxPerMm: number, seed: number, f: (i: number, j: number) => void): void {
  const [ax, ay] = cutAt(seed);
  const step = map.res / pxPerMm;
  const cols = new Int32Array(w);
  for (let u = 0; u < w; u++) cols[u] = mirror(Math.floor((ox + u + 0.5) * step + ax * map.res), map.size);
  for (let v = 0, i = 0; v < h; v++) {
    const row = mirror(Math.floor((oy + v + 0.5) * step + ay * map.res), map.size) * map.size;
    for (let u = 0; u < w; u++, i++) f(i, row + cols[u]);
  }
}

/** Gives a piece's fill the sheet: `replace` takes the sheet's own colour, else what is printed or drawn lies on it. */
export function sheetAlbedo(sheet: HandSheet, data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, pxPerMm: number, seed: number, replace: boolean): void {
  const map = sheetMap(sheet);
  if (!map) return;
  const s = map.data;
  overPiece(map, w, h, ox, oy, pxPerMm, seed, (i, j) => {
    const p = i * 4, q = j * 4;
    for (let c = 0; c < 3; c++) data[p + c] = replace ? s[q + c] : (data[p + c] * s[q + c]) / 255;
  });
}

/** The sheet's lumps as lift of the piece (fields A, in units of `liftMm`). */
export function sheetRelief(sheet: HandSheet, fields: Float32Array, w: number, h: number, ox: number, oy: number, pxPerMm: number, seed: number, liftMm = 3): void {
  const map = sheetMap(sheet);
  if (!map) return;
  overPiece(map, w, h, ox, oy, pxPerMm, seed, (i, j) => {
    fields[i * 4 + 3] += map.height[j] / liftMm;
  });
}

const cards = new Map<string, ImageBitmap>();
/** The card made from a sheet, as the picture the renderer lays on the card. Null when the card is not of one. */
export function cardSheetImage(p: Pick<Project, 'sheets' | 'background' | 'canvas'>): ImageBitmap | null {
  const bg = p.background.paper;
  if (bg.type !== 'handmade' || !bg.sheetId || p.background.imageAssetId) return null;
  const sheet = p.sheets?.list.find((s) => s.id === bg.sheetId);
  if (!sheet || typeof OffscreenCanvas === 'undefined') return null;
  const w = (p.canvas.widthPx * 25.4) / p.canvas.dpi, h = (p.canvas.heightPx * 25.4) / p.canvas.dpi;
  const key = `${sheet.id}:${sheet.seed}:${w.toFixed(1)}x${h.toFixed(1)}`;
  let out = cards.get(key);
  if (out) return out;
  const map = sheetMap(sheet)!;
  const W = Math.round(w * map.res), H = Math.round(h * map.res);
  const img = new ImageData(W, H);
  const x0 = Math.floor((map.size - W) / 2), y0 = Math.floor((map.size - H) / 2);
  for (let y = 0, i = 0; y < H; y++) {
    const row = mirror(y + y0, map.size) * map.size;
    for (let x = 0; x < W; x++, i += 4) {
      const j = (row + mirror(x + x0, map.size)) * 4;
      img.data.set(map.data.subarray(j, j + 4), i);
    }
  }
  const cv = new OffscreenCanvas(W, H);
  cv.getContext('2d')!.putImageData(img, 0, 0);
  out = cv.transferToImageBitmap();
  cards.set(key, out);
  if (cards.size > 4) cards.delete(cards.keys().next().value!);
  return out;
}

/** The uneven edge of a sheet of `w` x `h` mm lifted off the mould: points in mm. */
export function deckle(sheet: HandSheet, w: number, h: number): [number, number][] {
  const a = valueNoise(sheet.seed + 3), b = valueNoise(sheet.seed + 4);
  const bad = 1 - sheet.skill;
  const amp = 0.35 + bad * 2.6, inset = amp + 1;
  const out: [number, number][] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number, at: number): void => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.ceil(len / 0.8);
    for (let i = 0; i < steps; i++) {
      const t = i / steps, s = at + t * len;
      const off = (a(s / 13, 3) - 0.5) * 2 * amp + (b(s / 3.2, 7) - 0.5) * 1.3 + (a(s / 0.9, 9) - 0.5) * 0.9 + (b(s / 1.7, 30) > 0.82 ? 1.1 : 0);
      out.push([x0 + (x1 - x0) * t + nx * off, y0 + (y1 - y0) * t + ny * off]);
    }
  };
  edge(inset, inset, w - inset, inset, 0, -1, 0);
  edge(w - inset, inset, w - inset, h - inset, 1, 0, 300);
  edge(w - inset, h - inset, inset, h - inset, 0, 1, 600);
  edge(inset, h - inset, inset, inset, -1, 0, 900);
  return out;
}
