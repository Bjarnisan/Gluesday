/**
 * The dent a pen leaves in paper (WrittenText.dent, StoredStroke.dent). Two things: a hard small tip presses a shallow groove along its line, a few
 * hundredths of a mm deep, with a faint raised lip at its sides where the sheet is thin and firm; and the sheet, which lies on other paper, gives round
 * the line and sinks with it, softly, for the better part of a mm to each side (with the groove alone nothing was seen in a photo: it lies under its
 * own ink). Where lines lie close these join: a written word sinks as a whole and the paper between its letters stays up.
 * Both follow the weight of the hand: more where a line begins, turns and ends, and no two strokes alike. Where the ball slipped there is no ink, but there is a groove.
 * It is laid without knowing the sheet under each dot (`layDent`); how much that one takes is `softnessOf`. It goes along in the third and fourth
 * channel of the ink's map (the high and the low byte of a height), so that no view needs a picture or a pass more: render/inkPass.ts,
 * three/render/inks.ts, and a photo turns the paper itself by it (raytrace/films.ts, matter/clear.ts).
 */
import { stockOf } from '../../model/papers';
import type { PaperType, PaperTypeId } from '../../model/types';
import { mulberry32 } from '../../util/random';
import { handStroke, noise1, type Sample } from './hand';
import { corners } from './media';
import type { MarkStroke, MarkTool } from './types';

/** In the map: third channel + fourth / 255 = `rest` is the sheet as it was, one step of the third is so many mm (down below it, up above it). */
export const DENT = { rest: 160, mm: 0.0013 } as const;
/** In what `layDent` gives: the sheet as it was, and so many steps are 1, the depth of a full line in the softest paper. */
export const LEVEL = 32768;
const ONE = 12288; // (a groove where many lines meet, 1.2, in the deepest sink, about 0.95, is still within what the number holds)

/** How deep, mm, in the softest paper at full weight, and half the width of the groove, mm. Felt is soft, wax and paint lie on top: none.
 * (A half more, the owner found it very good, "but make it a bit less deep", 2 Jan.) */
export const TIPS: Partial<Record<MarkTool, { deep: number; half: number }>> = {
  ballpoint: { deep: 0.06, half: 0.27 },
  pencil: { deep: 0.02, half: 0.25 },
};
/** The lip lies from here to there, in half widths, and the most one stroke weighs more than a full one. */
const LIP = [0.9, 1.75] as const, MOST = 1.2;

/** What a sheet takes of the groove (1 the softest), and how high its lip is, as a share of its own groove. (Twice and three times this drew a bright outline round every letter.) */
const SHEETS: Partial<Record<PaperTypeId, readonly [number, number]>> = {
  construction: [1, 0.02], watercolor: [0.95, 0.05], 'watercolor-rough': [0.95, 0.05], 'watercolor-smooth': [0.85, 0.06], handmade: [0.9, 0.04],
  newspaper: [0.8, 0.07], recycled: [0.75, 0.06], printer: [0.68, 0.11], laid: [0.65, 0.1], kraft: [0.65, 0.08], washi: [0.65, 0.05], magazine: [0.6, 0.11],
  crepe: [0.6, 0.04], parchment: [0.5, 0.08], wrapping: [0.5, 0.1], tissue: [0.45, 0.05], foil: [0.55, 0.12], linen: [0.5, 0.08], cardboard: [0.6, 0.06],
  greyboard: [0.5, 0.05], cardstock: [0.52, 0.05], 'matte-photo': [0.45, 0.05], 'glossy-photo': [0.32, 0.06], vellum: [0.4, 0.09],
  // (flakes in hard glue, and a cloth that springs back)
  glitter: [0, 0], felt: [0, 0],
};
export const softnessOf = (paper: PaperTypeId): readonly [number, number] => SHEETS[stockOf(paper)] ?? [0.5, 0.1];

/** Depth of the groove (1 in its middle) and height of the lip, by the square of the distance from the line in shares of LIP[1]: no root and no cosine per dot. */
const STEPS = 512;
const groove = new Float32Array(STEPS + 1), lip = new Float32Array(STEPS + 1);
for (let i = 0; i <= STEPS; i++) {
  const u = LIP[1] * Math.sqrt(i / STEPS);
  if (u < 1) groove[i] = 0.5 + 0.5 * Math.cos(Math.PI * u);
  if (u > LIP[0]) lip[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * (u - LIP[0])) / (LIP[1] - LIP[0]));
}

/** How a sheet gives round a line: how deep beside the groove's 1, and how far, mm (standard deviation). Thin paper more and wider, card stiffer and closer. */
export function givesOf(paper: PaperType): { deep: number; wide: number } {
  const stiff = Math.min(1, Math.max(0, (paper.thicknessMm - 0.1) / 0.25));
  return { deep: 0.66 - 0.16 * stiff, wide: 0.4 - 0.1 * stiff };
}
/** The farthest it reaches from a line, mm: so much room the picture of an ink needs round its strokes. */
export const DENT_REACH = 1.1;

/** What the strokes press into a sheet lying on this paper's like. Null: these leave nothing. `paths`: the ways of the hand, where they are worked out already. */
export function layDent(w: number, h: number, ox: number, oy: number, pxPerMm: number, paper: PaperType, strokes: readonly MarkStroke[], paths?: readonly Sample[][]): Uint16Array | null {
  const tip = TIPS[strokes[0]?.tool];
  if (!tip || !strokes[0].dent) return null;
  const out = new Uint16Array(w * h).fill(LEVEL), rim = softnessOf(paper.id)[1];
  // the sink round the lines, in cells of two dots: the weight of the lines, spread out below
  const cell = Math.max(1, Math.round(0.17 * pxPerMm)), gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2, sink = new Float32Array(gw * gh);
  strokes.forEach((st, index) => {
    const path = paths?.[index] ?? handStroke(st, index), r = mulberry32((st.seed ?? 1) * 1361 + index * 89 + 17), own = 0.84 + 0.32 * r(), slow = noise1((st.seed ?? 1) * 31 + index), give = noise1((st.seed ?? 1) * 57 + index);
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
      const x = p.x * pxPerMm - ox, y = p.y * pxPerMm - oy, weight = Math.min(MOST, own * (0.34 + 0.72 * p.p + 0.07 * slow(p.s / 4) + 0.24 * stay));
      if (X.length) {
        // (the sheet gives more here and less there, whatever the hand does: it does not lie on glass)
        const k = X.length - 1, much = (Math.hypot(x - X[k], y - Y[k]) / pxPerMm) * 0.5 * (weight + M[k]) * (1 + 0.35 * give(p.s / 2.7)), cx = (x + X[k]) / 2 / cell + 0.5, cy = (y + Y[k]) / 2 / cell + 0.5, i0 = Math.floor(cx), j0 = Math.floor(cy), fx = cx - i0, fy = cy - j0;
        if (i0 >= 0 && j0 >= 0 && i0 < gw - 1 && j0 < gh - 1) { const c = j0 * gw + i0; sink[c] += much * (1 - fx) * (1 - fy); sink[c + 1] += much * fx * (1 - fy); sink[c + gw] += much * (1 - fx) * fy; sink[c + gw + 1] += much * fx * fy; }
      }
      X.push(x); Y.push(y); M.push(weight);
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
          const at = (d2 * k2) | 0, k = y * w + x, weight = (wa + dw * t) * ONE, d = weight * groove[at];
          // (the deepest counts; a line that runs through a lip presses it flat)
          if (d > 190) { if (LEVEL - d < out[k]) out[k] = LEVEL - d; } else if (out[k] >= LEVEL) { const e = LEVEL + weight * rim * lip[at]; if (e > out[k]) out[k] = e; }
        }
      }
    }
  });
  // (weight per mm of line, spread: 1 in the middle of one long line. Two lines beside each other do not sink twice as deep)
  const { deep, wide } = givesOf(paper), mm = cell / pxPerMm;
  spread(sink, gw, gh, wide / mm);
  const k = (wide * Math.sqrt(2 * Math.PI)) / (mm * mm);
  for (let i = 0; i < sink.length; i++) sink[i] = sink[i] > 1e-5 ? (ONE * deep * (1 - Math.exp(-1.2 * k * sink[i]))) / (1 - Math.exp(-1.2)) : 0;
  // (row by row: the cells of two rows mixed once, then only where something sank)
  const row = new Float32Array(gw + 1);
  for (let y = 0; y < h; y++) {
    const cy = (y + 0.5) / cell + 0.5, j = Math.floor(cy), fy = cy - j, a = j * gw, b = a + gw;
    for (let i = 0; i < gw; i++) row[i] = sink[a + i] * (1 - fy) + sink[b + i] * fy;
    for (let i = 0; i < gw - 1; i++) {
      const p = row[i], q = row[i + 1];
      if (p < 1 && q < 1) continue;
      // (the dots whose place, x + 0.5 over the cell + 0.5, lies between this cell and the next)
      const from = Math.max(0, Math.ceil((i - 0.5) * cell - 0.5)), to = Math.min(w, Math.ceil((i + 0.5) * cell - 0.5)), step = (q - p) / cell;
      let d = p + ((from + 0.5) / cell + 0.5 - i) * (q - p);
      for (let k = y * w + from, e = y * w + to; k < e; k++) { out[k] -= d; d += step; }
    }
  }
  return out;
}

/** Spreads what lies in the cells like a bell of this width (standard deviation, cells): three running means, along and across. */
function spread(v: Float32Array, w: number, h: number, sd: number): void {
  // (three boxes of 2 r + 1 cells: variance r (r + 1))
  const r = Math.max(1, Math.round((Math.sqrt(1 + 4 * sd * sd) - 1) / 2)), n = 1 / (2 * r + 1), pad = new Float32Array(w + 2 * r + 1);
  const some = new Uint8Array(h);
  for (let y = 0; y < h; y++) for (let x = y * w, e = x + w; x < e; x++) if (v[x]) { some[y] = 1; break; }
  for (let y = 0; y < h; y++) {
    if (!some[y]) continue;
    for (let pass = 0; pass < 3; pass++) {
      const at = y * w;
      pad.set(v.subarray(at, at + w), r);
      let sum = 0;
      for (let i = 0; i < 2 * r; i++) sum += pad[i];
      for (let i = 0; i < w; i++) { sum += pad[i + 2 * r]; v[at + i] = sum * n; sum -= pad[i]; }
    }
  }
  // (across: whole rows are added and taken off, which the memory gives in order)
  let from: Float32Array = v, to: Float32Array = new Float32Array(w * h);
  const sum = new Float64Array(w);
  for (let pass = 0; pass < 3; pass++) {
    sum.fill(0);
    for (let y = -r; y < h; y++) {
      const on = (y + r) * w, off = (y - r - 1) * w, at = y * w;
      if (y + r < h) for (let x = 0; x < w; x++) sum[x] += from[on + x];
      if (y > r) for (let x = 0; x < w; x++) sum[x] -= from[off + x];
      if (y >= 0) for (let x = 0; x < w; x++) to[at + x] = sum[x] * n;
    }
    [from, to] = [to, from];
  }
  v.set(from);
}

/** The height a dot of the dent has in a sheet of this paper, steps of the map's third channel: what of 1 it takes. */
export const takes = (tool: MarkTool, paper: PaperTypeId): number => (softnessOf(paper)[0] * (TIPS[tool]?.deep ?? 0)) / DENT.mm / ONE;

/** Writes the dent into a map (its third and fourth channel); `of`: what the sheet under that dot takes, or what the one sheet does. */
export function intoMap(map: Uint8ClampedArray, dent: Uint16Array, of: number | ((i: number) => number)): void {
  // (setHeight, for as many dots as an ink has)
  const all = typeof of === 'number' ? of * 255 : 0, least = -255 * DENT.rest;
  for (let i = 0, at = 2; i < dent.length; i++, at += 4) {
    const d = dent[i] - LEVEL;
    if (d === 0) { map[at] = DENT.rest; map[at + 1] = 0; continue; }
    const k = typeof of === 'number' ? all : 255 * of(i), v = Math.max(least, Math.min(24225, Math.round(d * k))) - least, high = (v / 255) | 0;
    map[at] = high;
    map[at + 1] = v - 255 * high;
  }
}
/** A dot of the map: so many steps above (below 0: under) the sheet as it was. */
export function setHeight(map: Uint8ClampedArray, i: number, steps: number): void {
  const v = Math.round(Math.min(95, Math.max(-DENT.rest, steps)) * 255), high = Math.floor(v / 255);
  map[i * 4 + 2] = DENT.rest + high;
  map[i * 4 + 3] = v - 255 * high;
}
/** ... and read again. */
export const heightAt = (map: Uint8ClampedArray, i: number): number => map[i * 4 + 2] - DENT.rest + map[i * 4 + 3] / 255;
