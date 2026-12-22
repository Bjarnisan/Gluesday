import { describe, expect, it } from 'vitest';
import { getPreset } from '../../../model/scene';
import type { Project } from '../../../model/types';
import { exposureOf } from '../light';
import { DENTS, WEAR, WEAR_CLEAR_MM, WEAR_MAT, WEAR_WOOD, wearOf, wearUniforms } from '../wear';

const ids = Array.from({ length: 300 }, (_, i) => `card-${i}`), W = 127, H = 178;
/** How far a point lies outside the card (mm). */
const outside = (x: number, y: number): number => Math.hypot(Math.max(0, -x, x - W), Math.max(0, -y, y - H));

describe('what years of use left on the table', () => {
  it('is the same for the same card and another for the next', () => {
    expect(wearOf('a', W, H)).toEqual(wearOf('a', W, H));
    expect(new Set(ids.map((id) => JSON.stringify(wearOf(id, W, H)))).size).toBe(ids.length);
  });
  it('leaves the card alone: dents and cup rings lie outside it, a ring always behind it', () => {
    for (const id of ids) {
      const { ring, dents } = wearOf(id, W, H);
      if (ring[3]) {
        expect(outside(ring[0], ring[1]) - ring[2]).toBeGreaterThan(5);
        expect(ring[1]).toBeLessThan(H / 2);
      }
      for (const d of dents) if (d[2]) expect(outside(d[0], d[1])).toBeGreaterThan(WEAR_CLEAR_MM - 0.01);
    }
  });
  it('some tables have a ring and some have none; the number of dents differs', () => {
    const all = ids.map((id) => wearOf(id, W, H)), rings = all.filter((w) => w.ring[3] > 0).length / all.length;
    expect(rings).toBeGreaterThan(0.3);
    expect(rings).toBeLessThan(0.55);
    expect(new Set(all.map((w) => w.dents.filter((d) => d[2] > 0).length)).size).toBe(DENTS);
  });
  it('every uniform it sets is one that the shader has', () => {
    for (const [name, ...value] of wearUniforms('a', W, H)) {
      expect(WEAR).toMatch(new RegExp(`uniform (float|vec4) [^;]*\\b${name}\\b`));
      expect([1, 4]).toContain(value.length);
    }
    for (const text of [WEAR_WOOD, WEAR_MAT]) expect(text).not.toMatch(/undefined|NaN/);
  });
});

describe('how much light the camera takes in', () => {
  const card = (preset: string, color = '#f4f1ea', ev = 0): Pick<Project, 'lighting' | 'background'> => {
    const lighting = structuredClone(getPreset(preset as never).lighting) as Project['lighting'];
    lighting.rig!.exposureEv = ev;
    return { lighting, background: { color, imageAssetId: null } as Project['background'] };
  };
  const of = (preset: string, color?: string, ev?: number): number => {
    const c = card(preset, color, ev);
    return exposureOf({ kind: c.lighting.rig!.key.kind }, c);
  };
  it('by day exactly as before', () => {
    for (const p of ['daylight-window', 'snowy-day', 'studio', 'kitchen-table', 'scanner']) expect(of(p)).toBe(1);
  });
  it('in the evening half a stop less', () => {
    for (const p of ['warm-evening', 'christmas-evening', 'candlelight', 'cosy-fireside']) {
      expect(-Math.log2(of(p))).toBeGreaterThan(0.4);
      expect(-Math.log2(of(p))).toBeLessThan(0.7);
    }
  });
  it('a dark card loses less, or dark letters on it would be lost', () => {
    expect(of('candlelight', '#1f2a44')).toBeGreaterThan(of('candlelight') * 1.2);
    expect(of('candlelight', '#1f2a44')).toBeLessThan(1);
  });
  it("the card's own Exposure comes on top", () => {
    expect(of('daylight-window', undefined, 0.5)).toBeCloseTo(2 ** 0.5);
    expect(of('candlelight', undefined, 0.5) / of('candlelight')).toBeCloseTo(2 ** 0.5);
  });
});
