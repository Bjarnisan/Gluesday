/**
 * What a crease leaves for good (photo quality). Where paper was bent too far its fibres let go of each other: the line is full of small new
 * surfaces that scatter light, so the dye counts for less and the line is paler; a coating or toner is cracked there and dull; and
 * what was only on the skin of the sheet, ink or a colour, is cracked and shows the core. WHERE a sheet broke is not decided here
 * (shape/): it comes as a small picture per sheet.
 *
 * Measured on folds of red, orange and pink paper (references 05): the pale line is what 1.25 to 1.65 times the scattering does to each of the
 * three colours, the same for all, and it comes and goes along the line. (Plain paper keeps its own faint shine there: without it a deep red line came out darker.) White has no dye to lose, so there only the shade of the ridge is seen.
 */
import { toSrgb } from '../../three/render/mixing';
import type { Creases } from '../../three/scene3d/photo';
import type { RtTexture } from '../scene';

/** What is in Creases: over the flat sheet, in the uv of its picture, linear bytes: red how broken (0..255), and 0 again a millimetre from the line (between two lines the
 *  sign of the distance jumps: that is no crease), green 255 = this side is the outside of the bend,
 *  blue 255 = which stretches are broken is settled here, and the noise along the line has no say,
 *  alpha signed distance to the nearest crease, -CREASE_REACH to CREASE_REACH mm (128 = on it). A distance may be coarse and the line is still sharp. */
export const CREASE_REACH = 2;

const LINEAR = Uint8Array.from({ length: 256 }, (_, i) => Math.round(255 * toSrgb(i / 255)));
const made = new WeakMap<Creases, RtTexture>();
/** For the atlas, whose colours are read as sRGB (alpha is not). */
export function creaseTexture(c: Creases): RtTexture {
  let t = made.get(c);
  if (!t) {
    const data = new Uint8Array(c.data);
    for (let i = 0; i < data.length; i++) if ((i & 3) !== 3) data[i] = LINEAR[data[i]];
    made.set(c, (t = { width: c.width, height: c.height, data }));
  }
  return t;
}

export const CREASE_FLOATS = 8;

export const CREASE_WGSL = /* wgsl */ `
/** x: how torn the fibres are here, 0..1; y: 1 on the outside of the bend, 0 on the inside, where they are crushed. */
fn tornAt(M: Matter, uv: vec2f, mm: vec2f) -> vec2f {
  if (M.core.w < 0.5) { return vec2f(0.0); }
  let k = textureSampleLevel(atlas, samp, M.crease.xy + uv * M.crease.zw, i32(M.core.w) - 1, 0.0); if (k.r < 0.01) { return vec2f(0.0); }
  // (no ruler: it runs from fibre to fibre)
  let t = (k.a * 255.0 - 128.0) * ${(CREASE_REACH / 127).toFixed(6)} + 0.11 * (vnoise(mm / 0.45 + 5.0) - 0.5) + 0.06 * (vnoise(mm / 0.13 + 23.0) - 0.5);
  let wide = 0.08 + 0.12 * k.r;
  // (it comes and goes; a sharp fold is torn nearly all along)
  // (blue: the sheet says itself where, shape/kinks.ts Kink.pale)
  let there = mix(smoothstep(0.55, 1.05, 0.55 * vnoise(mm / 1.3 + 61.0) + 0.45 * vnoise(mm / 0.3 + 83.0) + 0.42 * k.r), 1.0, k.b);
  return vec2f(k.r * there * exp(-t * t / (wide * wide)), k.g);
}
/** A dyed sheet that scatters 'more' times as much (Kubelka and Munk): paler, each colour as far as its own dye holds light back. */
fn looser(c: vec3f, more: f32) -> vec3f { let r = clamp(c, vec3f(1e-3), vec3f(0.999)); let q = (1.0 - r) * (1.0 - r) / (2.0 * r * more); return 1.0 + q - sqrt(q * q + 2.0 * q); }
/** The colour of the sheet there. core: what is under its skin (the sheet's own colour if it is dyed all through). */
fn tornDye(M: Matter, c: vec3f, z: vec2f) -> vec3f {
  let bent = mix(0.35, 1.0, z.y) * z.x;
  return mix(looser(c, 1.0 + 1.4 * bent), max(c, M.core.rgb), 0.55 * bent) * (1.0 - 0.07 * z.x * (1.0 - z.y));
}
/** How much of the ink is gone. hard: a coating or toner breaks off in flakes, ink that sank in goes with its fibres only. */
fn tornInk(z: vec2f, hard: bool) -> f32 { return min(1.0, mix(0.35, 1.0, z.y) * z.x * select(0.34, 1.0, hard)); }
`;
