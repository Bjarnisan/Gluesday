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
/** The skin frays this far into the print (mm): as far the mesh is fine. */
const FRAY_MM = 0.4;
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

/** How far (mm) the end of the printed skin is out of its line at a spot: it does not end, it frays. Where it stands as a step only by single
 *  fibres, where it thinned away by tufts of some tenths. In the two real photos with a white core the colour comes up over 0.6 mm. */
export const frayed = (u: number, v: number, seed: number): number =>
  (0.09 + 0.3 * (1 - stepAt(u, v, seed))) * (0.8 * strands(u, v, 0.6, seed ^ 0x39) + 0.8 * strands(u, v, -0.75, seed ^ 0x9d) + 0.4 * fbm2D(u, v, seed ^ 0x1c7, 0.6, 2));
/** Fibres that lie about one way: streaks 0.1 mm wide and five times as long. */
const strands = (u: number, v: number, way: number, seed: number): number => {
  const a = way + 0.7 * fbm2D(u, v, seed ^ 0x5, 2.5, 1), c = Math.cos(a), s = Math.sin(a);
  return fbm2D((u * c + v * s) / 5, v * c - u * s, seed, 0.13, 2);
};
/** Over how many mm (half of it) colour gives way to bare core there: single fibres lie across the end of the skin. */
export const hazy = (u: number, v: number, seed: number): number => 0.05 + 0.15 * (1 - stepAt(u, v, seed));

/** How light the bare core is at a spot, about 1: matted here, thin there. */
export const coreTone = (u: number, v: number, seed: number): number => 0.95 + 0.11 * fbm2D(u, v, seed ^ 0x2e3, 1.3, 2) + 0.07 * fbm2D(u, v, seed ^ 0x18d, 0.3, 2);

/** How much more of the sheet (a share of it) is missing where a layer of the core came away too: in patches a wide band has a faint
 *  step inside the white, that runs about along the tear in its own course (thick white paper torn along a fold, a film frame). */
export function layerGone(u: number, v: number, e: number, gap: number, seed: number): number {
  const there = smooth(0.6, 1.3, gap) * smooth(0, 0.3, fbm2D(u, v, seed ^ 0x4a1, 8, 2));
  if (there <= 0) return 0;
  const line = gap * (0.45 + 0.4 * fbm2D(u, v, seed ^ 0x3f7, 4, 2)) + 0.12 * fbm2D(u, v, seed ^ 0x1d3, 0.7, 2);
  return LAYER * there * (1 - smooth(-0.05, 0.05, e - line));
}
const LAYER = 0.13;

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
      if ((field(1, u, v) + TORN_LINE_BIAS) * mm > FRAY_MM) return false;
      const b = bandAt(field(0, u, v), field(1, u, v), field(2, u, v), mm);
      return b.front < FRAY_MM && b.gap > 0.02 && b.back < 0.9;
    },
    share(u, v) {
      // (most of a sheet is far from its tear)
      const second = field(1, u, v);
      if (second > -0.5 || (second + TORN_LINE_BIAS) * mm > 1.5) return 1;
      const edge = field(0, u, v), b = bandAt(edge, second, field(2, u, v), mm);
      const e = Math.max(0, edge * mm);
      // felt: bumps no wider than a few fibres, and on a wide band low lumps
      const felt = (0.015 + 0.045 * smooth(0.6, 1.5, b.gap)) * fbm2D(u, v, seed, 0.9, 2) + 0.045 * fbm2D(u, v, seed ^ 0x35, 0.15, 2);
      // the skin broke fibre by fibre: its edge is sharp and ragged, and stands up a little, more here than there
      const front = b.front + frayed(u, v, seed);
      const stands = stepAt(u, v, seed);
      // (what of it reaches out over the core hangs down on that, its tip lowest)
      const hangs = smooth(0, 0.1, -b.front);
      const skin = smooth(-0.16 - 0.45 * (1 - stands), 0.05, front) * (1 - 0.25 * hangs - 0.45 * smooth(0.1, 0.4, -b.front));
      const lip = LIP * stands * stands * (1 - hangs) * Math.exp(-(((front - 0.04) / 0.07) ** 2)) * smooth(0.04, 0.15, b.gap);
      const open = Math.min(0.93, Math.max(0.1, slope(b.gap, e) + (wedge(b.gap, e) - slope(b.gap, e)) * stands + felt * smooth(0.03, 0.2, b.gap) - layerGone(u, v, e, b.gap, seed)));
      const shown = open + (1 - open) * skin + lip;
      return b.back > 0 ? shown + (1 - lost(b.front) * sag(u, v, seed) - shown) * b.back : shown;
    },
    hollow(u, v) {
      const crease = field(2, u, v), second = field(1, u, v);
      return crease < 0 && second < -0.5 ? Math.min(1, -crease) * lost((second + TORN_LINE_BIAS) * mm) * (1 - sag(u, v, seed)) : 0;
    },
  };
}
