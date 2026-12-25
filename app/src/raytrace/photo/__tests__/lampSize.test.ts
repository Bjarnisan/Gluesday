/** A lamp in an evening shot is as large and as low as one beside the card, so its shadows are wide and fade at the edge. And what else keeps the darks of a photo clean. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../../model/factory';
import { presetLighting } from '../../../model/scene';
import { computeLight } from '../../../render/light';
import type { V3 } from '../../scene';
import { denoiseWgsl } from '../../shaders';
import { lightOf } from '../casual';
import { placeLamps, type ShotLight } from '../light';
import { CALM, PHOTO_PRESENT_WGSL } from '../wgsl';

const MID: V3 = [63, 89, 0.3];
/** Of the brightest lamp: how high it stands, and half of how wide it looks, both in degrees. */
const main = (id: string, shot?: ShotLight): { up: number; half: number } => {
  const p = createProject();
  p.lighting = presetLighting(id);
  const { lamps } = placeLamps(computeLight(p, { cardThickMm: 0.3 }).rig!, MID, shot), l = lamps[0], d = Math.hypot(...l.center.map((x, i) => x - MID[i]));
  return { up: (Math.asin((l.center[2] - MID[2]) / d) * 180) / Math.PI, half: (Math.atan(Math.hypot(...l.u) / d) * 180) / Math.PI };
};

describe('the lamp of an evening shot', () => {
  it('is a shade beside the card: large and low in every shot', () => {
    for (let n = 0; n < 12; n++) {
      const { up, half } = main('warm-evening', lightOf('card', n));
      expect(half).toBeGreaterThan(5);
      expect(half).toBeLessThan(12);
      expect(up).toBeGreaterThan(22);
      expect(up).toBeLessThan(35);
    }
    // (without a shot it is what the Light tab says: a small one, higher up, as it was in shots too)
    const plain = main('warm-evening');
    expect(plain.half).toBeLessThan(5);
    expect(plain.up).toBeGreaterThan(35);
  });
  it('a flame stays small: its shadows have an edge', () => {
    for (let n = 0; n < 12; n++) expect(main('candlelight', lightOf('card', n)).half).toBeLessThan(1.1);
  });
});

describe('noise', () => {
  it('the filter follows the slope of a page in a photo, and only there', () => {
    expect(denoiseWgsl('photo').match(/dot\(gz, vec2f\(q - vec2i\(g\.xy\)\)\)/g)).toHaveLength(2);
    expect(denoiseWgsl('photo', true)).toContain('slopeAt(vec2i(g.xy), z)');
    expect(denoiseWgsl('live')).not.toContain('slopeAt');
  });
  it('the sensor is calmer where it is nearly black', () => {
    expect(CALM[0]).toBeLessThan(0.6);
    expect(PHOTO_PRESENT_WGSL).toContain(`mix(${CALM[0]}, 1.0, smoothstep(0.0, ${CALM[1]}, y0))`);
  });
});
