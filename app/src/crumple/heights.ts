/** The creased card as a height over the table, for the modes that draw real sheets (three/scene3d). Reads what is baked; never bakes. */
import type { ID, Layer, Project } from '../model/types';
import type { CreaseMap } from './bake';
import { creaseMap } from './maps';
import { creaseView } from './record';
import { spillRelief } from '../spill/relief';
import { hasSpill } from '../model/spill';

export interface CreaseHeights {
  /** Changes whenever the heights do. */
  key: string;
  /** mm over the table; x = card mm from the left, y = card mm from the top. */
  at(x: number, y: number): number;
  /** The slopes there (mm per mm along x and y), with the fine ridges that are in the light only: the heights do not have them. */
  slope?(x: number, y: number): [number, number];
  /** The piece was on the card when it was crumpled, and is still there: its paper follows every crease. */
  creased(l: Layer): boolean;
  /** The heights under one box (mm, as in `at`) as plain data, for a worker: heightIn() reads them. Absent where a card that was wet has waves as well. */
  part?(x0: number, y0: number, x1: number, y1: number): CreasePart;
}

/** One number per texel of a picture that lies over the whole card, or of a part of it from texel i0, j0 on: number k of a row stands at k * step + off. */
interface Layer2D { width: number; height: number; k: number; z: Float32Array; row: number; step: number; off: number; i0: number; j0: number }
/** The heights of a crumpled card, or of a part of it: it has been turned over (fx, fy, up), and `top` is then its highest place. */
export interface CreasePart { W: number; H: number; fx: boolean; fy: boolean; up: number; top: number; layers: Layer2D[] }

/** The heights in such a part. Off it there are none (NaN), and whoever asked there would be found out. */
export function heightIn({ W, H, fx, fy, up, top, layers }: CreasePart): (x: number, y: number) => number {
  const h = (x: number, y: number): number => {
    const u = fx ? 1 - x / W : x / W, v = fy ? 1 - y / H : y / H;
    let z = 0;
    for (const { width, height, k, z: d, row, step, off, i0, j0 } of layers) {
      const a = Math.min(width - 1.001, Math.max(0, u * width - 0.5)), b = Math.min(height - 1.001, Math.max(0, v * height - 0.5));
      const i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j;
      if (i < i0 || (i - i0 + 1) * step >= row) return NaN;
      const o = (j - j0) * row + (i - i0) * step + off;
      z += k * ((d[o] * (1 - s) + d[o + step] * s) * (1 - t) + (d[o + row] * (1 - s) + d[o + row + step] * s) * t);
    }
    return z;
  };
  return up > 0 ? h : (x, y) => Math.max(0, top - h(x, y));
}

/** Which texels of such a picture lie under a box, and two more all round. */
export function texelsUnder(width: number, height: number, { W, H, fx, fy }: Pick<CreasePart, 'W' | 'H' | 'fx' | 'fy'>, x0: number, y0: number, x1: number, y1: number): { i0: number; j0: number; w: number; h: number } {
  const along = (a: number, b: number, flip: boolean, n: number): [number, number] => {
    const [p, q] = flip ? [1 - b, 1 - a] : [a, b], from = Math.min(n - 2, Math.max(0, Math.floor(p * n) - 2));
    return [from, Math.min(n, Math.max(from + 2, Math.ceil(q * n) + 3)) - from];
  };
  const [i0, w] = along(x0 / W, x1 / W, fx, width), [j0, h] = along(y0 / H, y1 / H, fy, height);
  return { i0, j0, w, h };
}

/** Null without creases, and while they are being read (a frame follows as soon as they are, maps.ts). `as`: another reading of a baked map. */
export function creaseHeights(p: Project, as?: (m: CreaseMap) => CreaseMap): CreaseHeights | null {
  const folds = foldHeights(p, as);
  const waves = hasSpill(p) ? spillRelief(p) : null;
  if (!waves || (p.crease && !folds)) return folds;
  // (a card that was wet, spill/relief.ts: the same sheets follow its waves; lifted so that no trough goes under the table)
  let low = 0;
  for (let i = 2; i < waves.data.length; i += 4) low = Math.min(low, waves.data[i]);
  const W = (p.canvas.widthPx * 25.4) / p.canvas.dpi, H = (p.canvas.heightPx * 25.4) / p.canvas.dpi;
  const wave = (x: number, y: number): number => {
    const a = Math.min(waves.width - 1.001, Math.max(0, (x / W) * waves.width - 0.5)), b = Math.min(waves.height - 1.001, Math.max(0, (y / H) * waves.height - 0.5));
    const i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j;
    const o = (j * waves.width + i) * 4 + 2, r = waves.width * 4;
    const d = waves.data;
    return (d[o] * (1 - s) + d[o + 4] * s) * (1 - t) + (d[o + r] * (1 - s) + d[o + r + 4] * s) * t - low;
  };
  return {
    key: [folds?.key, waveId(waves)].join('|'),
    at: folds ? (x, y) => folds.at(x, y) + wave(x, y) : wave,
    ...(folds?.slope ? { slope: folds.slope } : {}),
    creased: (l) => !!l.spill || !!folds?.creased(l),
  };
}

const ids = new WeakMap<object, number>();
let made = 0;
const waveId = (m: object): number => ids.get(m) ?? (ids.set(m, ++made), made);

function foldHeights(p: Pick<Project, 'crease' | 'canvas' | 'opening'>, as: (m: CreaseMap) => CreaseMap = (m) => m): CreaseHeights | null {
  const c = p.crease;
  if (!c) return null;
  const maps = c.sheets.map((id: ID) => creaseMap(id));
  if (!maps.length || maps.some((m) => m === undefined)) return null;
  const { fx, fy, up } = creaseView(c, p.opening?.open, p.opening?.fold);
  const W = (p.canvas.widthPx * 25.4) / p.canvas.dpi, H = (p.canvas.heightPx * 25.4) / p.canvas.dpi;
  const layers = maps.flatMap((m, i) => (m ? [{ m: as(m), k: 0.65 ** (maps.length - 1 - i) * c.relief }] : []));
  const whole: CreasePart = { W, H, fx, fy, up: 1, top: 0, layers: layers.map(({ m, k }) => ({ width: m.width, height: m.height, k, z: m.data, row: 4 * m.width, step: 4, off: 2, i0: 0, j0: 0 })) };
  const h = heightIn(whole);
  const slope = (x: number, y: number): [number, number] => {
    const u = fx ? 1 - x / W : x / W, v = fy ? 1 - y / H : y / H;
    let gx = 0, gy = 0;
    for (const { m, k } of layers) {
      const o = 4 * (Math.min(m.height - 1, Math.max(0, Math.floor(v * m.height))) * m.width + Math.min(m.width - 1, Math.max(0, Math.floor(u * m.width))));
      gx += k * m.data[o];
      gy += k * m.data[o + 1];
    }
    return [gx * (fx ? -up : up), gy * (fy ? -up : up)];
  };
  let top = 0;
  if (up < 0) for (let y = 0; y <= H; y += 2) for (let x = 0; x <= W; x += 2) top = Math.max(top, h(x, y));
  return {
    key: [c.sheets.join(), c.relief, fx, fy, up].join('|'),
    at: up > 0 ? h : heightIn({ ...whole, up, top }),
    slope,
    part: (x0, y0, x1, y1) => ({
      ...whole, up, top,
      layers: whole.layers.map((l) => {
        const { i0, j0, w, h: rows } = texelsUnder(l.width, l.height, whole, x0, y0, x1, y1), z = new Float32Array(w * rows);
        for (let j = 0, o = 0; j < rows; j++) for (let i = 0; i < w; i++) z[o++] = l.z[(j0 + j) * l.row + (i0 + i) * l.step + l.off];
        return { ...l, z, row: w, step: 1, off: 0, i0, j0 };
      }),
    }),
    creased: (l) => {
      const t = c.at[l.id], q = l.transform;
      return !!t && t.x === q.x && t.y === q.y && t.rotation === q.rotation && t.scale === q.scale;
    },
  };
}
