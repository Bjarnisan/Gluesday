/**
 * Channel codes of the hot-glue map (the CPU fields in hotGlue.ts / painters.ts / strokes.ts /
 * overlay.ts write them, the GT == 6 branch of the glue surface shader in shaders.ts reads them).
 * Hot glue is shaded as a thin transparent lens, so what the shader needs is a smooth edge and a
 * smooth thickness, not a coverage mask:
 *
 *   G  signed distance D (mm, + inside the glue) to the glue outline, G = 0.5 + D / (2 HOT_DR),
 *      clamped to D in [-HOT_DR, +HOT_DR]. Bilinear filtering of a distance code keeps the outline
 *      smooth (sub-texel accurate) at any zoom; the shader anti-aliases it from the pixel size.
 *   B  thickness in mm / HOT_HEIGHT_MM (a paraboloid cap profile: finite contact angle at the edge).
 *   A  thin strings ("angel hair"): A = 1 - d / HOT_STR_TEXELS, d = distance to the string line in map
 *      texels (1 on the line, 0 beyond ~2 texels).
 *   R  adhesive under the paper (unchanged: bond for the lift and the paper shader).
 */
import { clamp01 } from './noise';

/** G range: D is coded within +-HOT_DR mm (0.008 mm per 8-bit level). */
export const HOT_DR = 1.0;
/** A range of the string distance code, in map texels (resolution independent: a coarse map keeps a continuous ramp). */
export const HOT_STR_TEXELS = 1.8;
/** Thickness (mm) that B = 1 stands for. */
export const HOT_HEIGHT_MM = 2.4;

export function hotEncodeD(d: number): number {
  return clamp01(0.5 + d / (2 * HOT_DR));
}

export function hotDecodeD(g: number): number {
  return (g - 0.5) * 2 * HOT_DR;
}

/**
 * Thickness profile over the inside distance: u = D / Rt in [0, 1] rises as a paraboloid cap,
 * 1 - (1 - u)^2, from 0 at the outline (slope 2 T / Rt there: a contact angle of 20-45 degrees for
 * real blobs) to the full thickness T at the crest.
 */
export function hotProfile(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const q = 1 - u;
  return 1 - q * q;
}
