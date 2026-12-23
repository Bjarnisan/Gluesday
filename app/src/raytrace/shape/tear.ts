/**
 * The torn edge of a sheet as a shape (final picture only). A tear is two lines (cut/tornLine.ts): the outline, and where the printed
 * front skin ends. Both are in the piece's fields (build/types.ts), and Standard draws its pale band from them; here the same two
 * lines give the sheet its thickness, so a tear is the same tear in every mode, wide and narrow on the same sides.
 *
 * Between the lines the sheet has split: a step down where the skin ends, with the skin's edge a ragged, slightly lifted lip, then the flat
 * core; a wide band thins to nearly nothing at the outline, a narrow one stays a small wall. Where the BACK skin
 * came away there is no band: the print runs to the outline and the sheet only gets thinner (the wedge of render/shaders/piece.ts). That
 * paper is missing from BELOW: the face hardly sinks, there is air under it.
 * Heights by eye from reference 03 (rainbow-dyed-through, white-core bands): no photo gives a scale for them.
 */
import { fbm2D } from '../../geometry/noise';
import { TORN_LINE_BIAS } from '../../build/rasterize';
import type { Tear } from '../../three/scene3d/photo';

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Mesh width on the band, mm. */
const FINE_MM = 0.07;
/** Share of the sheet left at the end of the skin: the core lies clearly lower than the print. */
const STEP = 0.66;
/** How high the lip of the skin stands, as a share of the sheet (by some hundredths of a mm on copy paper). */
const LIP = 0.1;

/** Share of the sheet that is left `e` mm in from the outline on a band `gap` mm wide: the core lies flat and runs out to nearly nothing
 *  (half as high a quarter of the way in); a closed tear is nearly a wall. */
export function wedge(gap: number, e: number): number {
  const rim = 0.55 - 0.5 * smooth(0.1, 1.2, gap);
  return rim + (STEP - rim) * Math.min(1, Math.max(0, e / Math.max(gap, 0.02))) ** 0.5;
}

/** The same where the skin did not break off but thinned away with the core: one slope from the print to the outline, no drop beside it. */
const slope = (gap: number, e: number): number => {
  const rim = 0.55 - 0.5 * smooth(0.1, 1.2, gap);
  return rim + (1 - rim) * Math.min(1, Math.max(0, e / Math.max(gap, 0.02))) ** 0.9;
};
/** How clearly the skin ends in a step, 0..1 along the tear: for some mm it stands and throws a shadow, then it thins out and there is
 *  nothing to see. A drop of even depth is a line drawn with a pencil. */
export const stepAt = (u: number, v: number, seed: number): number =>
  smooth(-0.02, 0.42, 0.8 * fbm2D(u, v, seed ^ 0x53, 5, 2) + 0.45 * fbm2D(u, v, seed ^ 0x2b, 1.3, 2));

/** Width of the band (mm) and how far the back skin is the missing one (0..1), from the three field values of a spot. */
export function bandAt(edge: number, second: number, crease: number, mm: number): { gap: number; front: number; back: number } {
  if (second > -0.5) return { gap: 0, front: 1e3, back: 0 };
  const front = (second + TORN_LINE_BIAS) * mm;
  return { gap: Math.max(0, Math.max(0, edge * mm) - front), front, back: Math.min(1, Math.max(0, -crease)) };
}

/** Share of the sheet that went with the back skin, `front` mm in from where that ends. */
const lost = (front: number): number => 0.7 * smooth(0, 1, (0.6 - front) / 1.3);
/** ... and how much of that the thin rim sinks by, more in one spot than in another. */
const sag = (u: number, v: number, seed: number): number => 0.22 + 0.2 * fbm2D(u, v, seed ^ 0x6d, 3.5, 2);

/** `field`: channel of the piece's fields at sheet mm; `mm`: per texel. */
export function tearOf(field: (ch: number, u: number, v: number) => number, mm: number, seed: number): Tear {
  return {
    fineMm: FINE_MM,
    fine(u, v) {
      if ((field(1, u, v) + TORN_LINE_BIAS) * mm > 0.22) return false;
      const b = bandAt(field(0, u, v), field(1, u, v), field(2, u, v), mm);
      return b.front < 0.22 && b.gap > 0.02 && b.back < 0.9;
    },
    share(u, v) {
      // (most of a sheet is far from its tear)
      const second = field(1, u, v);
      if (second > -0.5 || (second + TORN_LINE_BIAS) * mm > 1.5) return 1;
      const edge = field(0, u, v), b = bandAt(edge, second, field(2, u, v), mm);
      const e = Math.max(0, edge * mm);
      // felt: bumps no wider than a few fibres, hardly anything larger
      const felt = 0.015 * fbm2D(u, v, seed, 0.9, 2) + 0.035 * fbm2D(u, v, seed ^ 0x35, 0.15, 2);
      // the skin broke fibre by fibre: its edge is sharp and ragged, and stands up a little, more here than there
      const front = b.front + 0.035 * fbm2D(u, v, seed ^ 0x71, 0.12, 2);
      const stands = stepAt(u, v, seed);
      const skin = smooth(-0.11 - 0.3 * (1 - stands), 0.03, front);
      const lip = LIP * stands * Math.exp(-(((front - 0.04) / 0.07) ** 2)) * smooth(0.04, 0.15, b.gap);
      const open = Math.min(0.93, Math.max(0.1, slope(b.gap, e) + (wedge(b.gap, e) - slope(b.gap, e)) * stands + felt * smooth(0.03, 0.2, b.gap)));
      const shown = open + (1 - open) * skin + lip;
      return b.back > 0 ? shown + (1 - lost(b.front) * sag(u, v, seed) - shown) * b.back : shown;
    },
    hollow(u, v) {
      const crease = field(2, u, v), second = field(1, u, v);
      return crease < 0 && second < -0.5 ? Math.min(1, -crease) * lost((second + TORN_LINE_BIAS) * mm) * (1 - sag(u, v, seed)) : 0;
    },
  };
}
