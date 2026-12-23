/**
 * A quick card on a card with a shape (CUT-195). The layouts are made for a rectangle, and stay so: the whole layout is laid, a little
 * smaller, where the shape has the most room for it. Its corners may be cut into, because hardly anything lies there.
 */
import { pointInRings } from '../geometry/polygon';
import { drawnShape, type CardShape } from '../model/cardShapes';
import type { Project } from '../model/types';

type P2 = [number, number];

/** Round the edge of a card (-1..1 both ways) with its corners rounded off by a good quarter; `full`: with its corners. */
const rim = (full: boolean): P2[] =>
  Array.from({ length: 48 }, (_, i): P2 => {
    const a = (i / 48) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), k = full ? 1 / Math.max(Math.abs(c), Math.abs(s)) : (c ** 4 + s ** 4) ** -0.25;
    return [c * k, s * k];
  });

/** Words that would run over the edge of the shape (the youngest write right up to it): first towards the middle, then smaller. mm. */
export function wordsOn(shape: CardShape, canvas: Project['canvas'], box: { x: number; y: number; w: number; h: number; turn: number }, middle: number): Fit {
  const mm = canvas.dpi / 25.4, { rings } = drawnShape(shape, canvas.widthPx / mm, canvas.heightPx / mm, 1);
  const c = Math.cos(box.turn), s = Math.sin(box.turn), free = 1.5;
  const on = (x: number, size: number): boolean => rim(true).every(([u, v]) => {
    const a = u * ((box.w * size) / 2 + free), b = v * ((box.h * size) / 2 + free);
    return pointInRings(x + a * c - b * s, box.y + a * s + b * c, rings);
  });
  for (let size = 1; size > 0.5; size -= 0.04) for (let k = 0; k <= 1.001; k += 0.1) {
    const x = box.x + (middle - box.x) * k;
    if (on(x, size)) return { x, y: box.y, size };
  }
  return { x: box.x, y: box.y, size: 1 };
}

/** Where a layout for the whole card goes: its middle (mm) and how large it is (1 = as it is). */
export interface Fit { x: number; y: number; size: number }

/** `full`: a sheet of paper lies under everything, so the corners count too. */
export function fitOn(shape: CardShape, canvas: Project['canvas'], full = false): Fit {
  const mm = canvas.dpi / 25.4, W = canvas.widthPx / mm, H = canvas.heightPx / mm;
  const { rings, punched } = drawnShape(shape, W, H, 1), pts = rim(full);
  const inside = (x: number, y: number, k: number): boolean =>
    pts.every(([u, v]) => pointInRings(x + (u * k * W * 0.995) / 2, y + (v * k * H * 0.995) / 2, rings))
    && punched.every((c) => Math.abs(c.x - x) > (k * W) / 2 + c.r || Math.abs(c.y - y) > (k * H) / 2 + c.r);
  if (inside(W / 2, H / 2, 1)) return { x: W / 2, y: H / 2, size: 1 };
  let best: Fit = { x: W / 2, y: H / 2, size: 0.3 };
  // (of places that are as good, the one nearest the middle of the card)
  const out = (i: number): number => (i % 2 ? 1 : -1) * Math.ceil(i / 2);
  for (let j = 0; j <= 40; j++) for (let i = 0; i <= 20; i++) {
    const x = W * (0.5 + out(i) * 0.03), y = H * (0.5 + out(j) * 0.02);
    if (!inside(x, y, best.size + 0.01)) continue;
    let lo = best.size + 0.01, hi = 1;
    while (hi - lo > 0.004) {
      const m = (lo + hi) / 2;
      if (inside(x, y, m)) lo = m;
      else hi = m;
    }
    best = { x, y, size: lo };
  }
  return best;
}
