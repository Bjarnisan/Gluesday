/**
 * Craft box things (three/scene3d/craft.ts) for the tracer: a hard thing is a solid with its own picture on it, wool, yarn and loose
 * fibres are see-through films on their real shape. Their relief, gloss and roughness go along as a skin (skin.ts).
 */
import { toSrgb } from '../three/render/mixing';
import { srgbToLinear, type Skin3D } from '../three/scene3d';
import { cutFilm, type RtFilm } from './films';
import type { RtTexture } from './scene';
import { skinTexel } from './skin';

/** How much of the painted shade in the hollows is kept: the traced light brings the rest (three/render/craftLook.ts). */
const SHADE = 0.4;
const LIN = Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));
const byte = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v)));

export interface HardSkin {
  tex: RtTexture;
  skin: RtTexture;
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
// (loose fibres have no hollows)
const shaded = (s: Skin3D, i: number, c: number): number => LIN[s.albedo[i + c]] * (s.part === 'fuzz' ? 1 : 1 - SHADE + (SHADE * s.normal[i + 3]) / 255);

/** The picture's normals, turned to the canvas (y down), its gloss and roughness; nothing mirrors where `seen` is clear. */
function reliefOf(s: Skin3D, seen?: Uint8Array): Uint8Array {
  const out = new Uint8Array(s.normal.length), [ax, ay, bx, by] = s.turn;
  for (let i = 0; i < out.length; i += 4) {
    // (a clear dome over a flat eye mirrors with its own surface)
    const dome = s.surface[i] > 242, from = dome ? s.light : s.normal, x = from[i] / 127.5 - 1, y = from[i + 1] / 127.5 - 1;
    const z = dome ? Math.sqrt(Math.max(0.05, 1 - x * x - y * y)) : Math.max(0.02, s.normal[i + 2] / 127.5 - 1);
    const X = ax * x + bx * y, Y = ay * x + by * y, l = Math.hypot(X, Y, z);
    skinTexel(out, i, X / l, -Y / l, (s.surface[i] / 255) * (seen ? seen[i + 3] / 255 : 1), Math.max(0.05, s.surface[i + 1] / 255) ** 2);
  }
  return out;
}

/** Fibres: seen by their coverage. */
export const isSoft = (s: Skin3D): boolean => s.part === 'fuzz' || s.airy;

export function hardSkin(s: Skin3D): HardSkin {
  const m = of(s);
  if (m.hard) return m.hard;
  const data = new Uint8Array(s.albedo.length);
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) data[i + c] = byte(toSrgb(shaded(s, i, c)));
    data[i + 3] = 255;
  }
  return (m.hard = { tex: { width: s.width, height: s.height, data }, skin: { width: s.width, height: s.height, data: reliefOf(s) } });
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
    film = cutFilm(data, s.width, s.height, reliefOf(s, data));
    m.soft.set(key, film);
  }
  return film;
}
