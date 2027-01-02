/**
 * How much of a card marks change as one sees it from arm's length: the card in flat colours at the size of a photo 1125 px wide, without the marks and
 * with them, and the share of it that differs by more than 12 of 255. No light and no grain in it: made to hold amounts, not looks.
 */
import type { RenderLayer } from '../../render/contracts';
import type { Project } from '../../model/types';
import { withHands } from '../among';
import { Ground, inside, type Lying } from '../ground';
import { HandMarks } from '../layers';

const WIDE = 1125;
export interface Seen { /** Per cent of the card. */ share: number; /** Places at least so wide that they are found at once (20 mm2 of change that hang together). */ places: number; w: number; h: number; before: Float32Array; after: Float32Array }

export function seen(p: Project, layers: readonly RenderLayer[], ppm: number, width = WIDE): Seen {
  const marks = new HandMarks();
  marks.plan(p, layers, ppm);
  const g = new Ground(p, layers, ppm), w = width, k = g.w / w, h = Math.round(g.h / k), of = new Map<RenderLayer, Lying[]>();
  for (const q of g.pieces) of.set(q.rl, [...(of.get(q.rl) ?? []), q]);
  const draw = (stack: readonly RenderLayer[]): Float32Array => {
    const out = new Float32Array(3 * w * h);
    for (let i = 0; i < out.length; i++) out[i] = g.card[i % 3];
    const each = ([x0, y0, x1, y1]: readonly number[], to: (x: number, y: number, o: number) => void): void => {
      for (let y = Math.max(0, Math.floor(y0 / k)); y < Math.min(h, Math.ceil(y1 / k)); y++) for (let x = Math.max(0, Math.floor(x0 / k)); x < Math.min(w, Math.ceil(x1 / k)); x++) to((x + 0.5) * k, (y + 0.5) * k, 3 * (y * w + x));
    };
    for (const rl of stack) {
      if (rl.rides === undefined) {
        for (const q of of.get(rl) ?? []) each(q.box, (x, y, o) => { if (inside(q, x, y) > 0) for (let c = 0; c < 3; c++) out[o + c] = q.color[c]; });
        continue;
      }
      const { width: W, height: H, albedo: { data }, ink } = rl.built!.pieces[0], m = rl.layerMatrix, det = m[0] * m[4] - m[1] * m[3], at = (u: number, v: number): [number, number] => [(m[0] * u + m[3] * v + m[6]) / ppm, (m[1] * u + m[4] * v + m[7]) / ppm];
      const c4 = [at(0, 0), at(W, 0), at(0, H), at(W, H)], box = [Math.min(...c4.map((c) => c[0])), Math.min(...c4.map((c) => c[1])), Math.max(...c4.map((c) => c[0])), Math.max(...c4.map((c) => c[1]))];
      each(box, (x, y, o) => {
        const X = x * ppm - m[6], Y = y * ppm - m[7], u = Math.floor((m[4] * X - m[3] * Y) / det), v = Math.floor((-m[1] * X + m[0] * Y) / det);
        if (u < 0 || v < 0 || u >= W || v >= H) return;
        const i = 4 * (v * W + u);
        for (let c = 0; c < 3; c++) out[o + c] = ink!.multiply ? (out[o + c] * data[i + c]) / 255 : data[i + c] / 255 + (1 - data[i + 3] / 255) * out[o + c];
      });
    }
    return out;
  };
  const before = draw(layers), after = draw(withHands({ layers: [...layers], hands: marks.lying(layers, true) })), hit = new Uint8Array(w * h);
  let n = 0, places = 0;
  for (let i = 0; i < w * h; i++) if (255 * Math.abs(after[3 * i] + after[3 * i + 1] + after[3 * i + 2] - before[3 * i] - before[3 * i + 1] - before[3 * i + 2]) > 36) (hit[i] = 1), n++;
  // (what hangs together, over gaps of a mm)
  const cell = Math.max(1, Math.round(1 / k)), cw = Math.ceil(w / cell), ch = Math.ceil(h / cell), many = new Float32Array(cw * ch);
  for (let i = 0; i < hit.length; i++) if (hit[i]) many[Math.floor(Math.floor(i / w) / cell) * cw + Math.floor((i % w) / cell)]++;
  for (let s = 0; s < many.length; s++) {
    if (!many[s]) continue;
    let sum = 0;
    for (const todo = [s]; todo.length; ) {
      const q = todo.pop()!;
      if (!many[q]) continue;
      sum += many[q];
      many[q] = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = (q % cw) + a, y = Math.floor(q / cw) + b; if (x >= 0 && y >= 0 && x < cw && y < ch) todo.push(y * cw + x); }
    }
    if (sum * k * k > 8) places++;
  }
  return { share: (100 * n) / (w * h), places, w, h, before, after };
}
