/**
 * A careless laced hole in the sprite: the form of a hole of version 2 (holes/form.ts), lit from above (holes/lightForm.ts, as the Holes
 * tool's holes are) and painted over whatever paper is below: shade and light as thin dark and white, the torn middle pale, the opening dark.
 */
import { COARSE, holeForm, liftMm } from '../holes/form';
import { formStamp, outlineOf } from '../holes/lightForm';
import type { LacedPoke } from './lacedPoke';
import type { Canvas } from './sprites';

/** What one sees down the hole (sRGB), as the needle holes have it (holes.ts). */
const IN_HOLE = [0.43, 0.37, 0.31] as const;
/** The paper it is made for, mm thick. */
const THICK = 0.3;
/** How far round its middle it is painted, in its width: the faint dent beyond is left out, softly. */
const ROUND = 1.3;

/** Seen straight down and small on the screen, the whole of the torn width reads as a black patch: drawn narrower in the sprite. */
const SPRITE = 0.78;

export function paintLacedHole(cv: Canvas, { poke: whole, m }: LacedPoke): void {
  const poke = { ...whole, d: SPRITE * whole.d };
  const ppm = cv.ppm, roomMm = THICK + liftMm(poke, THICK);
  const form = holeForm(poke, { thickMm: THICK, roomMm, grain: { angle: 0, strength: 0.3 }, fibreMm: 0.8, fuzz: 1 }, COARSE), ring = outlineOf(form);
  const far = ROUND * poke.d + 0.3, w = Math.ceil(2 * far * ppm * 1.2), h = w;
  const cx = poke.x * ppm - cv.x0, cy = poke.y * ppm - cv.y0, x0 = Math.floor(cx - w / 2), y0 = Math.floor(cy - h / 2);
  const s = formStamp(poke, form, ring, roomMm, w, h, cx - x0, cy - y0, [ppm * m[0], ppm * m[1], ppm * m[2], ppm * m[3]]);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const X = x0 + i, Y = y0 + j;
      if (X < 0 || Y < 0 || X >= cv.w || Y >= cv.h) continue;
      const o = j * w + i, k = Y * cv.w + X;
      const gone = Math.min(1, Math.max(0, s.open[o]));
      const d = Math.hypot(i + 0.5 - (cx - x0), j + 0.5 - (cy - y0)) / (far * ppm), fade = Math.min(1, Math.max(0, (1.1 - d) / 0.35));
      const lit = s.lit[o], core = s.core[o];
      // (the face round it: its slopes and tongues)
      const shade = lit < 1 ? Math.min(0.75, (1 - lit) * 1.1) : Math.min(0.55, (lit - 1) * 1.6);
      if (fade * shade > 0.02) cv.put(k, fade * shade * (1 - gone), lit < 1 ? [0.2, 0.17, 0.14] : [1, 0.99, 0.96], 0.02, { gloss: 0, rough: 0.9, op: 0.15 });
      // (the torn middle of the sheet, pale)
      if (core > 0.05) cv.put(k, 0.85 * core * (1 - gone), [0.93 * Math.min(1, 0.35 + 0.65 * lit), 0.9 * Math.min(1, 0.35 + 0.65 * lit), 0.83 * Math.min(1, 0.35 + 0.65 * lit)], 0.05, { gloss: 0, rough: 0.9, op: 0.4 });
      if (gone > 0.02) {
        const light = 1 - 0.6 * s.shade[o] + 0.45 * (1 - s.shade[o]);
        cv.put(k, 0.96 * gone, [IN_HOLE[0] * light, IN_HOLE[1] * light, IN_HOLE[2] * light], 0.02, { gloss: 0, rough: 1, occ: 0.85, op: 1 });
        if (gone > 0.5) cv.top[k] = 0.02;
      }
    }
}
