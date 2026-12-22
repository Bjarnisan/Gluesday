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
  /** added after, 0..255 (rubbed fibres and the crumbs lying on it) */
  add: [number, number, number];
}

const hash = (a: number, b: number, n: number): number => {
  let t = Math.imul(a * 374761393 + b * 668265263 + n * 2246822519, 1274126177);
  t = Math.imul(t ^ (t >>> 15), 2246822519);
  return ((t ^ (t >>> 13)) >>> 0) / 4294967296;
};

/** A crumb reaches a couple of mm past the place that was rubbed. */
const nearRubbed = (g: SpillGrid, u: number, v: number, jitter: number): boolean =>
  sampleSpill(g, 3, u, v) + sampleSpill(g, 3, u - 2 * jitter, v) + sampleSpill(g, 3, u + 2 * jitter, v) + sampleSpill(g, 3, u, v - 2 * jitter) + sampleSpill(g, 3, u, v + 2 * jitter) > 0;

/** mm between the places where a crumb may lie. */
const EVERY = 4.2;

/** How much of (mx, my) is covered by a crumb, and by its shadow. */
function crumbs(g: SpillGrid, u: number, v: number, mx: number, my: number, jitter: number, out: Tint): void {
  const ci = Math.floor(mx / EVERY), cj = Math.floor(my / EVERY);
  let body = 0, shadow = 0, light = 0, shade = 0;
  for (let j = cj - 1; j <= cj + 1; j++)
    for (let i = ci - 1; i <= ci + 1; i++) {
      const x = (i + 0.1 + 0.8 * hash(i, j, 1)) * EVERY, y = (j + 0.1 + 0.8 * hash(i, j, 2)) * EVERY;
      const long = 0.45 + 1.7 * hash(i, j, 3) ** 2, wide = 0.2 + 0.2 * hash(i, j, 4);
      if (Math.abs(mx - x) > long + 1 || Math.abs(my - y) > long + 1) continue;
      // only where the paper under its middle was rubbed
      const rubbed = sampleSpill(g, 3, u + (x - mx) * jitter, v + (y - my) * jitter) / SCALE.pill;
      // they gather in places
      if (hash(i, j, 5) > (rubbed - 0.08) * 2.4 * noise01(x, y, 53, 9, 2) ** 2) continue;
      const turn = (hash(i, j, 6) - 0.5) * 2.2, c = Math.cos(turn), s = Math.sin(turn);
      // thickest in the middle, a little bent
      const at = (px: number, py: number): number => {
        const along = (px - x) * c + (py - y) * s;
        const t = clamp((along / long) * 0.5 + 0.5);
        const across = -(px - x) * s + (py - y) * c - (hash(i, j, 7) - 0.5) * 2.6 * t * (1 - t) * long - 0.08 * Math.sin(along * 4 + i + j);
        const end = Math.max(0, Math.abs(along) - long);
        const r = wide * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(0.96, Math.max(0.04, t))));
        return clamp((r - Math.hypot(end, across)) / 0.12 + 0.5);
      };
      const on = at(mx, my);
      if (on > body) {
        body = on;
        shade = hash(i, j, 8);
        // the side towards the window is the pale one
        light = -(mx - x) * s + (my - y) * c > 0 ? 0 : 1;
      }
      shadow = Math.max(shadow, at(mx - 0.3, my - 0.45));
    }
  const dark = Math.max(0, shadow - body) * 0.4;
  if (dark) for (let c = 0; c < 3; c++) out.mul[c] *= 1 - dark;
  if (body) {
    // a roll of the paper it lies on, paler and dirtied: it takes some of that colour with it
    const colour = [224 - 46 * shade, 208 - 52 * shade, 184 - 56 * shade];
    const solid = body * 0.72;
    for (let c = 0; c < 3; c++) {
      out.mul[c] *= 1 - solid;
      out.add[c] = colour[c] * solid * (light ? 1.06 : 0.8);
    }
  }
}

/**
 * The tint at (u, v) of the grid's own coordinates, which lie at (mx, my) mm on the thing. False = untouched there.
 * `jitter` = grid units per mm: the edge of a stain is finer than the cells it was run on.
 */
export function tintAt(g: SpillGrid, u: number, v: number, mx: number, my: number, jitter: number, out: Tint): boolean {
  const ju = u + (noise01(mx, my, 61, 1.5, 3) - 0.5) * 1.4 * jitter, jv = v + (noise01(mx, my, 67, 1.5, 3) - 0.5) * 1.4 * jitter;
  const pill = sampleSpill(g, 3, ju, jv) / SCALE.pill;
  // rubbed wet: the brown is worked into the fibres, it does not come away white
  const rubbed = pill > 0.02 ? clamp(pill * 1.3) : 0;
  const brown = Math.max(sampleSpill(g, 0, ju, jv) / SCALE.brown, rubbed * (0.12 + 0.34 * noise01(mx * 0.8, my * 1.3, 43, 5, 3)));
  const tide = sampleSpill(g, 1, ju, jv) / SCALE.tide;
  const r = sampleSpill(g, 4, ju, jv) / SCALE.red, gr = sampleSpill(g, 5, ju, jv) / SCALE.green, b = sampleSpill(g, 6, ju, jv) / SCALE.blue;
  if (brown + tide + r + gr + b < 0.012 && !nearRubbed(g, ju, jv, jitter)) return false;
  // uneven the way paper drinks: fine tooth and broad patches
  const grain = 0.72 + 0.56 * noise01(mx, my, 3, 0.9, 3) + 0.5 * (noise01(mx, my, 9, 7, 2) - 0.5);
  const body = (1 - Math.exp(-brown * 3.2)) * 0.62 * grain;
  const rim = tide * (0.75 + 0.5 * noise01(mx, my, 31, 0.8, 2)) * 0.95;
  out.mul[0] = Math.exp(-(0.42 * body + 0.62 * rim + 2 * r));
  out.mul[1] = Math.exp(-(0.72 * body + 1.08 * rim + 2 * gr));
  out.mul[2] = Math.exp(-(1.12 * body + 1.62 * rim + 2 * b));
  out.add[0] = out.add[1] = out.add[2] = 0;
  if (rubbed) {
    // thinned and fuzzy: the top of the sheet is off in places, and short fibres stand up
    const thin = clamp((noise01(mx * 0.9, my * 1.6, 41, 3, 3) - 0.56) * 5) * rubbed;
    const fuzz = noise01(mx, my, 47, 0.45, 2) - 0.5;
    for (let c = 0; c < 3; c++) out.mul[c] = Math.min(1, (out.mul[c] + (1 - out.mul[c]) * thin * 0.35) * (1 + fuzz * 0.16 * rubbed));
  }
  // loose rolls of fibre, lying where the hand left them (they reach a little past the rubbed place)
  crumbs(g, ju, jv, mx, my, jitter, out);
  return true;
}
