/**
 * Dried glue stick. The app paints it as it is when it is put on: damp, so the paper under it is darker. A day later it is clear: on white
 * paper there is next to nothing to see, on dark paper a thin pale veil, and in low light a satin shine where the paper round it is dull.
 * Only the crumbs that rolled off the stick stay white. PURE.
 */
import { srgbToLinear } from '../../three/scene3d';
import { toSrgb } from '../../three/render/mixing';
import type { RtFilm } from '../films';

/** How much of the damp darkening stays when it has dried. */
const DAMP_LEFT = 0.22;
/** The veil at the thickest, and its colour (linear). */
const VEIL = 0.009, VEIL_COLOR = [0.9, 0.89, 0.85] as const;
/** The painted opacity (0..1) of a full swath. */
const FULL = 0.2;
/** The app paints most of its sheen away on porous paper; dry glue closes the pores: so many times more, and no more than clear plastic. */
const SHEEN = 2;
/** From this light on (linear, times opacity) a painted spot is a crumb. */
const CRUMB = [0.06, 0.25] as const;

const LIN = Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));
const dried = new WeakMap<RtFilm, RtFilm>();

export function driedStick(film: RtFilm): RtFilm {
  let done = dried.get(film);
  if (done) return done;
  const from = film.tex.data, out = new Uint8Array(from.length);
  for (let i = 0; i < from.length; i += 4) {
    const a = from[i + 3] / 255;
    if (!a) continue;
    const light = LIN[from[i + 1]], t = Math.min(1, Math.max(0, (light - CRUMB[0]) / (CRUMB[1] - CRUMB[0]))), crumb = t * t * (3 - 2 * t), veil = VEIL * Math.min(1, a / FULL);
    for (let c = 0; c < 3; c++) out[i + c] = Math.round(255 * toSrgb(crumb * LIN[from[i + c]] + (1 - crumb) * veil * VEIL_COLOR[c]));
    out[i + 3] = Math.max(1, Math.round(255 * (crumb * a + (1 - crumb) * Math.min(1, DAMP_LEFT * a + veil))));
  }
  let skin = film.skin;
  if (skin) {
    const data = new Uint8Array(skin.data);
    for (let i = 2; i < data.length; i += 4) if (data[i]) data[i] = Math.round(255 * toSrgb(Math.min(0.5, SHEEN * LIN[data[i]])));
    skin = { ...skin, data };
  }
  dried.set(film, (done = { ...film, tex: { ...film.tex, data: out }, ...(skin ? { skin } : {}) }));
  return done;
}
