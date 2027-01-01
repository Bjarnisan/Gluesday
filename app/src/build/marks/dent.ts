/**
 * The dent a pen leaves in paper (WrittenText.dent, StoredStroke.dent): a hard small tip presses a shallow groove along its line, a few hundredths of a
 * mm deep, with a faint raised lip at its sides where the sheet is thin and firm. It follows the weight of the hand: more where a line begins, turns
 * and ends, and no two strokes alike. Where the ball slipped there is no ink, but there is a groove.
 * The pen's part is laid here without knowing the sheet (`layDent`); what the sheet under each dot takes of it is `taken`. It goes along in the third
 * channel of the ink's map (`rest` = not pressed), so that no view needs a picture or a pass more: render/inkPass.ts, three/render/inks.ts, and a
 * photo turns the paper itself by it (raytrace/films.ts, matter/clear.ts).
 */
import type { PaperTypeId } from '../../model/types';
import { mulberry32 } from '../../util/random';
import { handStroke, noise1, type Sample } from './hand';
import { corners } from './media';
import type { MarkStroke, MarkTool } from './types';

/** The map's third channel: this byte is the sheet as it was, one step is so many mm (down below it, up above it). */
export const DENT = { rest: 160, mm: 0.0008 } as const;
/** In what `layDent` gives: the sheet as it was. 127 steps down are the full groove, 127 up the full lip. */
export const LEVEL = 128;
/** ... and a full line (weight 1) is so many steps. */
const BYTE = 127 / 1.2;

/** How deep, mm, in the softest paper at full weight, and half the width of the groove, mm. Felt is soft, wax and paint lie on top: none. */
export const TIPS: Partial<Record<MarkTool, { deep: number; half: number }>> = {
  ballpoint: { deep: 0.1, half: 0.22 },
  pencil: { deep: 0.032, half: 0.25 },
};
/** The lip lies from here to there, in half widths, and the most one stroke weighs more than a full one. */
const LIP = [0.9, 1.75] as const, MOST = 1.2;

/** What a sheet takes of the groove (1 the softest), and how high its lip is, as a share of its own groove. */
const SHEETS: Partial<Record<PaperTypeId, readonly [number, number]>> = {
  construction: [1, 0.05], watercolor: [0.95, 0.05], 'watercolor-rough': [0.95, 0.05], 'watercolor-smooth': [0.85, 0.06], handmade: [0.9, 0.04],
  newspaper: [0.8, 0.14], recycled: [0.75, 0.12], printer: [0.68, 0.22], laid: [0.65, 0.2], kraft: [0.65, 0.16], washi: [0.65, 0.1], magazine: [0.6, 0.2],
  crepe: [0.6, 0.04], parchment: [0.5, 0.15], wrapping: [0.5, 0.2], tissue: [0.45, 0.1], foil: [0.55, 0.2], linen: [0.5, 0.08], cardboard: [0.6, 0.06],
  greyboard: [0.5, 0.05], cardstock: [0.52, 0.1], 'matte-photo': [0.45, 0.1], 'glossy-photo': [0.32, 0.12], vellum: [0.4, 0.18],
  // (flakes in hard glue, and a cloth that springs back)
  glitter: [0, 0], felt: [0, 0],
};
export const softnessOf = (paper: PaperTypeId): readonly [number, number] => SHEETS[paper] ?? [0.5, 0.1];

/** Depth of the groove (1 in its middle) and height of the lip, by the square of the distance from the line in shares of LIP[1]: no root and no cosine per dot. */
const STEPS = 512;
const groove = new Float32Array(STEPS + 1), lip = new Float32Array(STEPS + 1);
for (let i = 0; i <= STEPS; i++) {
  const u = LIP[1] * Math.sqrt(i / STEPS);
  if (u < 1) groove[i] = 0.5 + 0.5 * Math.cos(Math.PI * u);
  if (u > LIP[0]) lip[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * (u - LIP[0])) / (LIP[1] - LIP[0]));
}

/** What the strokes press, whatever they lie on. Null: these leave nothing. `paths`: the ways of the hand, where they are worked out already. */
export function layDent(w: number, h: number, ox: number, oy: number, pxPerMm: number, strokes: readonly MarkStroke[], paths?: readonly Sample[][]): Uint8ClampedArray | null {
  const tip = TIPS[strokes[0]?.tool];
  if (!tip || !strokes[0].dent) return null;
  const out = new Uint8ClampedArray(w * h).fill(LEVEL);
  strokes.forEach((st, index) => {
    const path = paths?.[index] ?? handStroke(st, index), r = mulberry32((st.seed ?? 1) * 1361 + index * 89 + 17), own = 0.84 + 0.32 * r(), slow = noise1((st.seed ?? 1) * 31 + index);
    if (!path.length) return;
    const last = path.length - 1, rests = [path[0], path[last], ...corners(path)];
    // (every third point of the path, a third of a mm apart: between two of them the line is as good as straight)
    const X: number[] = [], Y: number[] = [], M: number[] = [];
    for (let i = 0; i <= last; i = i === last ? last + 1 : Math.min(last, i + 3)) {
      const p = path[i];
      let stay = 0;
      for (let q = 0; q < rests.length; q++) {
        const far = (p.x - rests[q].x) ** 2 + (p.y - rests[q].y) ** 2;
        if (far < 1.6) stay = Math.max(stay, (q < 2 ? 1 : 0.7) * Math.exp(-far / 0.35));
      }
      X.push(p.x * pxPerMm - ox); Y.push(p.y * pxPerMm - oy); M.push(Math.min(MOST, own * (0.34 + 0.72 * p.p + 0.07 * slow(p.s / 4) + 0.24 * stay)));
    }
    if (X.length < 2) { X.push(X[0] + 0.01); Y.push(Y[0]); M.push(M[0]); }
    const n = X.length - 1, LX = new Float64Array(n + 2), LY = new Float64Array(n + 2);
    for (let i = 1; i <= n; i++) { const l = Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]) || 1; LX[i] = (X[i] - X[i - 1]) / l; LY[i] = (Y[i] - Y[i - 1]) / l; }
    for (let i = 1; i <= n; i++) {
      const ax = X[i - 1], ay = Y[i - 1], dx = X[i] - ax, dy = Y[i] - ay, wa = M[i - 1], dw = M[i] - wa, l2 = dx * dx + dy * dy || 1e-9, l = Math.sqrt(l2);
      const R = tip.half * pxPerMm * (0.86 + 0.16 * (wa + dw / 2)) * LIP[1], R2 = R * R, k2 = STEPS / R2;
      // (each stretch draws only what lies beside it, and a little over: round its end it goes only where the line ends or turns)
      const q0 = LX[i] * LX[i - 1] + LY[i] * LY[i - 1] > 0.94 ? -0.3 : -R / l, q1 = LX[i] * LX[i + 1] + LY[i] * LY[i + 1] > 0.94 ? 1.3 : 1 + R / l;
      const y0 = Math.max(0, Math.floor(Math.min(ay, ay + dy) - R)), y1 = Math.min(h - 1, Math.floor(Math.max(ay, ay + dy) + R));
      const left = Math.max(0, Math.floor(Math.min(ax, ax + dx) - R)), right = Math.min(w - 1, Math.floor(Math.max(ax, ax + dx) + R));
      for (let y = y0; y <= y1; y++) {
        const py = y + 0.5 - ay;
        let x0 = left, x1 = right;
        if (Math.abs(dy) > 0.2 * l) { const mid = ax + (py * dx) / dy, side = (R * l) / Math.abs(dy); x0 = Math.max(x0, Math.floor(mid - side)); x1 = Math.min(x1, Math.floor(mid + side)); }
        if (Math.abs(dx) > 0.2 * l) { const a = ax + (q0 * l2 - py * dy) / dx, b = ax + (q1 * l2 - py * dy) / dx; x0 = Math.max(x0, Math.floor(Math.min(a, b))); x1 = Math.min(x1, Math.floor(Math.max(a, b))); }
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5 - ax, q = (px * dx + py * dy) / l2, t = q < 0 ? 0 : q > 1 ? 1 : q, ex = px - t * dx, ey = py - t * dy, d2 = ex * ex + ey * ey;
          if (d2 >= R2) continue;
          const at = (d2 * k2) | 0, k = y * w + x, weight = (wa + dw * t) * BYTE, d = weight * groove[at];
          // (the deepest counts; a line that runs through a lip presses it flat)
          if (d > 2) { if (LEVEL - d < out[k]) out[k] = LEVEL - d; } else if (out[k] >= LEVEL) { const e = LEVEL + weight * lip[at]; if (e > out[k]) out[k] = e; }
        }
      }
    }
  });
  return out;
}

/** What a sheet takes of the pen's dent, as it stands in the map: for every byte of `layDent`. */
export function takes(tool: MarkTool, paper: PaperTypeId): Uint8ClampedArray {
  const [soft, rim] = softnessOf(paper), k = (soft * (TIPS[tool]?.deep ?? 0) / BYTE) / DENT.mm;
  return Uint8ClampedArray.from({ length: 256 }, (_, v) => DENT.rest + (v < LEVEL ? v - LEVEL : (v - LEVEL) * rim) * k);
}

/** Writes the dent into a map (its third channel); `of`: what the sheet under that dot takes. */
export function intoMap(map: Uint8ClampedArray, dent: Uint8ClampedArray, of: (i: number) => Uint8ClampedArray): void {
  for (let i = 0; i < dent.length; i++) map[i * 4 + 2] = dent[i] === LEVEL ? DENT.rest : of(i)[dent[i]];
}
