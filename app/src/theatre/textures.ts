/** The painted card of the theatre itself: proscenium, hills, ledge. Drawn once on canvases; grain and light come later. */
import type { Ring } from './geometry';

export function painted(box: { x0: number; y0: number; x1: number; y1: number }, rings: Ring[], fill: string, paint?: (g: CanvasRenderingContext2D) => void, k = 4): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round((box.x1 - box.x0) * k);
  c.height = Math.round((box.y1 - box.y0) * k);
  const g = c.getContext('2d')!;
  // (canvas y runs down, stage y up)
  g.setTransform(c.width / (box.x1 - box.x0), 0, 0, -c.height / (box.y1 - box.y0), -box.x0 * (c.width / (box.x1 - box.x0)), box.y1 * (c.height / (box.y1 - box.y0)));
  g.beginPath();
  for (const r of rings) {
    r.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
  }
  g.clip('evenodd');
  g.fillStyle = fill;
  g.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
  paint?.(g);
  return c;
}

export const circle = (x: number, y: number, r: number, n = 20): Ring => Array.from({ length: n }, (_, i): [number, number] => [x + r * Math.cos((i / n) * Math.PI * 2), y + r * Math.sin((i / n) * Math.PI * 2)]);

export function star(x: number, y: number, r: number, turn = 0): Ring {
  return Array.from({ length: 10 }, (_, i): [number, number] => {
    const a = turn + Math.PI / 2 + (i / 10) * Math.PI * 2, q = i % 2 ? r * 0.46 : r;
    return [x + q * Math.cos(a), y + q * Math.sin(a)];
  });
}

/** A hand-cut wavy strip from x0 to x1, standing on `base`. */
export function hills(x0: number, x1: number, base: number, height: number, humps: number, rnd: () => number): Ring {
  const top: Ring = [];
  const N = 70;
  const phase = rnd() * 6;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const y = base + height * (0.62 + 0.3 * Math.sin(u * humps * Math.PI * 2 + phase) + 0.1 * Math.sin(u * humps * 13 + phase * 2)) + (rnd() - 0.5) * 0.9;
    top.push([x0 + (x1 - x0) * u, y]);
  }
  return [[x0, base], ...[...top], [x1, base]];
}

export function mix(a: string, b: string, t: number): string {
  const p = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const q = p(b);
  return '#' + p(a).map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
