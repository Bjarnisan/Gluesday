/**
 * Craft box things (three/scene3d/craft.ts) for the tracer: a hard thing is a solid with its own picture on it, wool, yarn and loose
 * fibres are see-through films on their real shape. The fine relief in the thing's normal picture is left out.
 */
import { toSrgb } from '../three/render/mixing';
import { srgbToLinear, type Skin3D } from '../three/scene3d';
import { cutFilm, type RtFilm } from './films';
import type { RtTexture } from './scene';

/** How much of the painted shade in the hollows is kept: the traced light brings the rest (three/render/craftLook.ts). */
const SHADE = 0.4;
const LIN = Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));
const byte = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v)));

export interface HardSkin {
  tex: RtTexture;
  /** Means over the body: how glossy (0..1), how rough. */
  gloss: number;
  roughness: number;
}
interface Made {
  hard?: HardSkin;
  /** By part and opacity. */
  soft: Map<string, RtFilm | null>;
}
/** By picture: a thing that is only moved keeps them. */
const made = new WeakMap<Uint8Array, Made>();
function of(s: Skin3D): Made {
  let m = made.get(s.albedo);
  if (!m) made.set(s.albedo, (m = { soft: new Map() }));
  return m;
}
const shaded = (s: Skin3D, i: number, c: number): number => LIN[s.albedo[i + c]] * (1 - SHADE + (SHADE * s.normal[i + 3]) / 255);

/** Fibres: seen by their coverage. */
export const isSoft = (s: Skin3D): boolean => s.part === 'fuzz' || s.airy;

export function hardSkin(s: Skin3D): HardSkin {
  const m = of(s);
  if (m.hard) return m.hard;
  const data = new Uint8Array(s.albedo.length);
  let n = 0, gloss = 0, rough = 0;
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) data[i + c] = byte(toSrgb(shaded(s, i, c)));
    data[i + 3] = 255;
    if (s.surface[i + 2] < 128) continue;
    n++;
    gloss += s.surface[i];
    rough += s.surface[i + 1];
  }
  return (m.hard = { tex: { width: s.width, height: s.height, data }, gloss: n ? gloss / n / 255 : 0, roughness: n ? rough / n / 255 : 0.6 });
}

/** Colour times coverage, and coverage. Null = there is nothing to see. */
export function softSkin(s: Skin3D): RtFilm | null {
  const m = of(s), key = `${s.part}|${s.opacity}`;
  let film = m.soft.get(key);
  if (film === undefined) {
    const data = new Uint8Array(s.albedo.length);
    for (let i = 0; i < data.length; i += 4) {
      const a = (s.albedo[i + 3] / 255) * s.opacity * (s.part === 'fuzz' ? 1 - s.surface[i + 2] / 255 : 1);
      if (a < 0.004) continue;
      for (let c = 0; c < 3; c++) data[i + c] = byte(toSrgb(shaded(s, i, c) * a));
      data[i + 3] = byte(a);
    }
    film = cutFilm(data, s.width, s.height);
    m.soft.set(key, film);
  }
  return film;
}
