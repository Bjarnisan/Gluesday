/**
 * What a dried cocoa stain does to the colour under it: a multiplier (brown absorbs), and a little added where fibres
 * stand up. The same for the card, a piece and a craft thing, so the flat view, print, 3D and ray traced agree.
 */
import { fbm2D } from '../geometry/noise';
import { SCALE, sampleSpill, type SpillGrid } from '../model/spill';

const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const noise01 = (x: number, y: number, seed: number, wavelength: number, octaves: number): number => clamp(0.5 + 0.65 * fbm2D(x, y, seed, wavelength, octaves));

export interface Tint {
  mul: [number, number, number];
  add: number;
}

/**
 * The tint at (u, v) of the grid's own coordinates, which lie at (mx, my) mm on the thing. False = untouched there.
 * `jitter` = grid units per mm: the edge of a stain is finer than the cells it was run on.
 */
export function tintAt(g: SpillGrid, u: number, v: number, mx: number, my: number, jitter: number, out: Tint): boolean {
  const ju = u + (noise01(mx, my, 61, 1.5, 3) - 0.5) * 1.4 * jitter, jv = v + (noise01(mx, my, 67, 1.5, 3) - 0.5) * 1.4 * jitter;
  const brown = sampleSpill(g, 0, ju, jv) / SCALE.brown;
  const tide = sampleSpill(g, 1, ju, jv) / SCALE.tide;
  const pill = sampleSpill(g, 3, ju, jv) / SCALE.pill;
  const r = sampleSpill(g, 4, ju, jv) / SCALE.red, gr = sampleSpill(g, 5, ju, jv) / SCALE.green, b = sampleSpill(g, 6, ju, jv) / SCALE.blue;
  if (brown + tide + pill + r + gr + b < 0.012) return false;
  // uneven the way paper drinks: fine tooth and broad patches
  const grain = 0.72 + 0.56 * noise01(mx, my, 3, 0.9, 3) + 0.5 * (noise01(mx, my, 9, 7, 2) - 0.5);
  const body = (1 - Math.exp(-brown * 3.2)) * 0.62 * grain;
  const rim = tide * (0.75 + 0.5 * noise01(mx, my, 31, 0.8, 2)) * 0.95;
  out.mul[0] = Math.exp(-(0.42 * body + 0.62 * rim + 2 * r));
  out.mul[1] = Math.exp(-(0.72 * body + 1.08 * rim + 2 * gr));
  out.mul[2] = Math.exp(-(1.12 * body + 1.62 * rim + 2 * b));
  out.add = 0;
  if (pill > 0.02) {
    // fibres rubbed into little rolls, long across the grain, each with its own shadow
    const roll = clamp((noise01(mx * 2.2, my * 3.4, 41, 1, 2) - 0.55) * 7);
    const shade = clamp((noise01((mx - 0.25) * 2.2, (my - 0.35) * 3.4, 41, 1, 2) - 0.55) * 7);
    const k = clamp(pill * 1.8);
    const f = 1 + (roll * 0.05 - Math.max(0, shade - roll) * 0.28) * k;
    for (let c = 0; c < 3; c++) out.mul[c] = Math.min(1, out.mul[c] * f);
    out.add = 24 * roll * k;
  }
  return true;
}
