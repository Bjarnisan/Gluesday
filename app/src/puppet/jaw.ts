/** The shape of the jaw from the three points of the mouth, and where its split pin goes. Pure. */
import type { P } from './face';

const add = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k];
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
const bez = (a: P, b: P, c: P, d: P, t: number): P => {
  const u = 1 - t;
  return [0, 1].map((i) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]) as P;
};

export interface Jaw {
  /** The mouth line, left to right. */
  line: P[];
  /** The whole outline: the mouth line, then down round the chin and back. */
  outline: P[];
  pin: P;
  centre: P;
  /** Width of the mouth and height from it to the chin. */
  width: number;
  height: number;
  /** Which way the jaw swings about the pin so that its far end goes down, and by how much at full. */
  turn: number;
  /** Unit vector from the mouth to the chin. */
  down: P;
}

/** `wobble` (px) and `seed`: an unsteady hand cuts beside the line. */
export function jawShape(left: P, right: P, chin: P, wobble = 0, seed = 1): Jaw {
  const mid: P = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
  const d = sub(chin, mid);
  const height = Math.max(1, Math.hypot(d[0], d[1]));
  const width = Math.max(1, Math.hypot(right[0] - left[0], right[1] - left[1]));
  const n = 20;
  const line = Array.from({ length: n + 1 }, (_, i): P => {
    const t = i / n;
    return add(add(left, sub(right, left), t), d, 0.3 * 4 * t * (1 - t) * 0.6);
  });
  const half = (from: P, to: P): P[] => {
    // leaves the corner downwards and arrives at the chin level
    const c1 = add(from, d, 0.75);
    const c2 = add(to, sub(from, mid), 0.55);
    return Array.from({ length: n }, (_, i) => bez(from, c1, c2, to, (i + 1) / n));
  };
  const lower = [...half(right, chin), ...half(left, chin).slice(0, -1).reverse(), left];
  let outline = [...line, ...lower.slice(0, -1)];
  if (wobble > 0) {
    const r = (i: number, k: number): number => Math.sin((i + seed) * (1.7 + k)) * 0.6 + Math.sin((i + seed * 3) * (0.53 + k)) * 0.4;
    outline = outline.map((p, i): P => [p[0] + r(i, 0.11) * wobble, p[1] + r(i, 0.37) * wobble]);
  }
  const pin = add(add(right, sub(mid, right), 0.16), d, 0.2);
  const arm = sub(left, pin);
  const turn = (-arm[1] * d[0] + arm[0] * d[1] >= 0 ? 1 : -1) * Math.min(0.4, Math.max(0.12, (0.6 * height) / Math.hypot(arm[0], arm[1])));
  return {
    line: outline.slice(0, n + 1),
    outline,
    pin,
    centre: add(mid, d, 0.5),
    width,
    height,
    turn,
    down: [d[0] / height, d[1] / height],
  };
}

export const turnAbout = (p: P, about: P, a: number): P => {
  const c = Math.cos(a), s = Math.sin(a), x = p[0] - about[0], y = p[1] - about[1];
  return [about[0] + c * x - s * y, about[1] + s * x + c * y];
};
