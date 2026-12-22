/**
 * The colours of burnt paper, written once: the piece build (build/burnPiece.ts) and the card pass (render/burnCard.ts)
 * bake them on the CPU, the live view (burn/view.ts) has the same ramp in GLSL.
 */

/** [scorch, r, g, b]: what paper's own colour is multiplied by. */
export const RAMP: readonly (readonly [number, number, number, number])[] = [
  [0.06, 1, 1, 1],
  [0.26, 0.96, 0.86, 0.63],
  [0.46, 0.8, 0.55, 0.29],
  [0.66, 0.47, 0.25, 0.11],
  [0.83, 0.2, 0.1, 0.055],
  [0.95, 0.055, 0.042, 0.036],
];

export function scorchTint(s: number, out: [number, number, number]): [number, number, number] {
  let i = 1;
  while (i < RAMP.length - 1 && s > RAMP[i][0]) i++;
  const a = RAMP[i - 1], b = RAMP[i];
  const t = Math.min(1, Math.max(0, (s - a[0]) / (b[0] - a[0])));
  out[0] = a[1] + (b[1] - a[1]) * t;
  out[1] = a[2] + (b[2] - a[2]) * t;
  out[2] = a[3] + (b[3] - a[3]) * t;
  return out;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How brown a point is, from the scorch stored there, its distance (mm) to a hole and two noise values 0..1. */
export function rimScorch(stored: number, dMm: number, n: number, n2: number): number {
  // black and thin at the very edge, brown behind it
  if (dMm < 0.55 + 0.55 * n) return 1;
  const near = (1 - smooth(0.4, 2.2 + 3.2 * n, dMm)) * 0.86;
  return Math.max(near, stored * (0.72 + 0.56 * n2));
}

/** 1 at the edge of a hole, 0 a couple of mm in: where the edge curls up. */
export const curlAt = (dMm: number): number => (1 - smooth(0, 2.6, dMm)) ** 2;

/** Upper left, the way the card is lit in the pictures (x right, y down). */
export const LIGHT: readonly [number, number] = [-0.57, -0.82];
