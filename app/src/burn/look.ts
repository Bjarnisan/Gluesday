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
  [0.83, 0.26, 0.165, 0.115],
  // (char is no black hole: it gives back some 3 % of the light, and in daylight one sees a dark brown grey, and its fibres)
  [0.95, 0.19, 0.155, 0.138],
];
/** Char, sRGB 0..1. */
export const CHAR_RGB = RAMP[RAMP.length - 1].slice(1) as [number, number, number];

/**
 * The black and the dark brown along a burnt edge, over the scorch: from and to (mm in from the edge), how ragged their inner side is (mm), and the
 * brown (sRGB 0..1) with how much of the paper it covers. A photo (raytrace/shape/charred.ts), 3D paper (three/scene3d/singed.ts) and Standard's
 * shader (which has the same numbers) lay them alike.
 */
export const EDGE_BLACK = [0.45, 0.65] as const, EDGE_BROWN = [0.45, 1.3] as const, EDGE_RAGGED = 0.35, EDGE_BROWN_RGB = [0.27, 0.16, 0.09] as const, EDGE_BROWNED = 0.8;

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

/**
 * How far in from a hole the paper is black, mm: a thread where the fire ran past, a band where it stayed. `wide`: burn/rag.ts, 0..1; `n`: fine noise
 * 0..1.
 */
export const blackMm = (wide: number, n: number): number => 0.05 + 0.25 * n + 2.2 * wide ** 2;
/** The fibres that still show in char, as light and dark: `n` fine noise 0..1, `sc` how burnt it is. */
export const charGrain = (n: number, sc: number): number => 1 + 0.9 * (n - 0.5) * smooth(0.6, 0.9, sc);
/** Beyond this, mm, no hole colours the paper. */
export const RIM_MM = 7.6;
/** How brown a point is, from the scorch stored there, its distance (mm) to a hole, how wide the char is there and fine noise (both 0..1). */
export function rimScorch(stored: number, dMm: number, wide: number, n: number): number {
  const black = blackMm(wide, n), reach = black + 1.5 + 3.2 * wide;
  // (where the fire stayed, all that it heated is darker)
  stored *= 0.8 + 0.3 * wide;
  if (dMm >= reach) return stored;
  // black at the edge, and from there one soft slope
  const t = Math.max(0, (dMm - black) / (reach - black));
  return Math.max(stored, 0.97 * (1 - t) ** 2.2);
}

/** The rim of a hole bends over so far in, mm, and rises this much at its edge. `lift` and `wide`: burn/rag.ts. Char shrinks: most where it is widest. */
export const CURL_MM = 5;
export const curlMm = (dMm: number, lift: number, wide: number): number => (dMm >= CURL_MM ? 0 : lift * (0.5 + 2.3 * wide) * (1 - smooth(-CURL_MM, CURL_MM, dMm)) ** 2 * 4);

/** Upper left, the way the card is lit in the pictures (x right, y down). */
export const LIGHT: readonly [number, number] = [-0.57, -0.82];
