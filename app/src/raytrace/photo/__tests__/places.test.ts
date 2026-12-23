/** The room round a photo: nobody sees it, it leaves the card as much light as before, and light and colour change over it as on real paper. */
import { describe, expect, it } from 'vitest';
import type { RtLight, RtScene, V3 } from '../../scene';
import { luminance } from '../../scene';
import { ANGLES, aim } from '../camera';
import { flatOf, SHAPE, type Placed } from '../light';
import { needsOf } from '../needs';
import { AROUND_SHARE, DARKEST, furnish, unseen, type RoomAt } from '../places/around';
import { blockers, seenOf } from '../places/shade';
import { fromCard } from '../things/place';

const W = 127, H = 178, TOP = 0.3, MID: V3 = [W / 2, H / 2, TOP];
const scene = (): RtScene => ({ meshes: [], materials: [], textures: [], lights: [], env: { zenith: [1, 1, 1], horizon: [1, 1, 1] }, view: { x: 0, y: 0, width: W, height: H }, cameraHeightMm: 0, seed: 1 });
/** The window by day, or the lamp in the evening, as light.ts places them. */
function lamps(day: boolean, left: boolean): Placed {
  const x = left ? 1 : -1, l: RtLight = day
    ? { center: [MID[0] - 550 * x, MID[1] - 958, 545], u: [230 * x, -133, 0], v: [0, 0, 360], dir: [0.5 * x, 0.866, 0], radiance: [1.04, 1, 0.93], shape: SHAPE.window }
    : { center: [MID[0] - 900 * x, MID[1] - 900, 900], u: [130, -130 * x, 0], v: [76 * x, 76, 153], dir: [0.577 * x, 0.577, -0.577], radiance: [1, 1, 1], shape: SHAPE.round };
  const k = 0.8 / flatOf(l, MID) / luminance(l.radiance);
  l.radiance = l.radiance.map((c) => c * k) as V3;
  return { lamps: [l], suns: [], key: { kind: day ? 'window' : 'lamp' } as Placed['key'], white: 0.8, roomTint: [1, 1, 1] };
}
const cameras = (left: boolean): RoomAt['cameras'] => ANGLES.map((a) => aim(a, W, H, TOP, 0.75, left ? -0.5 : 0.5));
function made(seed: string, day = true, left = true): { rt: RtScene; at: RoomAt; settled: NonNullable<ReturnType<typeof furnish>['settled']> } {
  const rt = scene(), at: RoomAt = { w: W, h: H, mid: MID, points: [[0, 0, TOP], [W, 0, TOP], [W, H, TOP], [0, H, TOP]], lamps: lamps(day, left), haze: new Float32Array(8).fill(1), seed, cameras: cameras(left) };
  return { rt, at, settled: furnish(rt, at).settled! };
}
const all = Array.from({ length: 24 }, (_, i) => made(`p_${i}`, i % 3 !== 0, i % 2 === 0));

describe('a room round the photo', { timeout: 120000 }, () => {
  it('is the same for the same card and another for the next', () => {
    const bytes = (m: { rt: RtScene; at: RoomAt }): string => JSON.stringify([m.rt.meshes.map((x) => Array.from(x.positions.slice(0, 12))), m.at.lamps.lamps]);
    expect(bytes(all[1])).toBe(bytes(made('p_1', true, false)));
    expect(new Set(all.map(bytes)).size).toBe(all.length);
  });

  it('is seen by no camera and stays clear of the card', () => {
    all.forEach(({ rt, at }, i) => {
      expect(rt.meshes.length, `card ${i}`).toBeGreaterThan(4);
      for (const m of rt.meshes) {
        for (const c of at.cameras) expect(unseen(m.positions, c), `card ${i}`).toBe(true);
        for (let k = 0; k < m.positions.length; k += 3) if (m.positions[k + 2] < 60) expect(fromCard(m.positions[k], m.positions[k + 1], W, H)).toBeGreaterThan(15);
        expect(m.positions.every(Number.isFinite) && m.normals.every(Number.isFinite)).toBe(true);
      }
    });
  });

  it('asks nothing new of the shader', () => {
    for (const { rt } of all) expect([...needsOf(rt.materials)]).toEqual([]);
  });

  it('gives a white card as much light as it had', () => {
    for (const { rt, at } of all) {
      const by = blockers(rt.meshes), got = at.lamps.lamps.reduce((a, l) => a + luminance(l.radiance) * seenOf(l, MID, by, undefined, 24), 0);
      expect(got / 0.8).toBeGreaterThan(0.85);
      expect(got / 0.8).toBeLessThan(1.12);
    }
  });

  it('light and colour change over white paper as in real photos', () => {
    const dark = all.map((m) => m.settled.darker), change = all.map((m) => m.settled.change).sort((a, b) => a - b);
    // (its bend comes on top: light.ts MOST_DARKER)
    expect(Math.max(...dark)).toBeLessThanOrEqual(DARKEST + 0.01);
    expect(change[Math.floor(all.length / 2)]).toBeGreaterThan(0.08);
    expect(change[all.length - 1]).toBeLessThan(0.45);
    expect(AROUND_SHARE).toBeLessThan(0.3);
  });

  it('counts light as light.ts does when nothing is in the way', () => {
    const l = lamps(true, true).lamps[0];
    expect(seenOf(l, MID, [], undefined, 48) / flatOf(l, MID)).toBeCloseTo(1, 1);
  });
});
