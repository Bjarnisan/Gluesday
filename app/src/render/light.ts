/** Lighting setup (project lighting -> LightInfo). OWNER: renderer agent. */
import type { Lighting, Project } from '../model/types';
import type { LightInfo } from './contracts';

/** Effective lighting: a flatbed scanner replaces the room light with its own lamp. */
export function effectiveLighting(project: Project): Lighting {
  const l = project.lighting;
  if (project.finish.mode === 'scan') {
    // Scanner lamp: a bar sweeping under the glass. Light comes from one side of the bar
    // (screen top), fairly steep, quite soft, neutral-cool white.
    return { azimuthDeg: 90, elevationDeg: 58, intensity: 1, ambient: 0.62, warmth: -0.08, softness: 0.4 };
  }
  return l;
}

export function lightColor(warmth: number): [number, number, number] {
  const w = Math.max(-1, Math.min(1, warmth));
  // tungsten-ish at +1, overcast/sky at -1 (linear RGB, roughly unit luminance)
  if (w >= 0) return [1 + 0.1 * w, 1 - 0.04 * w, 1 - 0.3 * w];
  const c = -w;
  return [1 - 0.16 * c, 1 - 0.03 * c, 1 + 0.2 * c];
}

export function computeLight(project: Project): LightInfo {
  const l = effectiveLighting(project);
  const az = (l.azimuthDeg * Math.PI) / 180;
  const el = (Math.max(5, Math.min(90, l.elevationDeg)) * Math.PI) / 180;
  // Canvas space: x right, y DOWN, z up. Azimuth 90 = light from the top of the screen (-y).
  const dir: [number, number, number] = [Math.cos(el) * Math.cos(az), -Math.cos(el) * Math.sin(az), Math.sin(el)];
  return {
    dir,
    color: lightColor(l.warmth),
    ambient: Math.max(0, l.ambient),
    intensity: Math.max(0, l.intensity),
    softness: Math.max(0, Math.min(1, l.softness)),
  };
}

/** Ambient (fill) colour: slightly cooler than the key light, like a room. */
export function ambientColor(warmth: number): [number, number, number] {
  const c = lightColor(-warmth * 0.35);
  return c;
}

/**
 * Normalisation so that a flat, unshadowed surface reproduces its albedo exactly
 * (users pick colours; lighting should only add relief and shadow).
 */
export function lightNorm(li: LightInfo): number {
  return 1 / Math.max(0.05, li.ambient + li.intensity * li.dir[2]);
}

/** Fraction of the light on a flat surface that comes from the key light (what a shadow removes). */
export function directFraction(li: LightInfo): number {
  const d = li.intensity * li.dir[2];
  return d / Math.max(0.05, li.ambient + d);
}
