/** The light round a photo: a second lamp in every shot, and walls with colours. White paper keeps its light, and light and colour change over it as on real paper. */
import { describe, expect, it } from 'vitest';
import { hash01 } from '../../../render/util';
import type { RtLight, V3 } from '../../scene';
import { luminance } from '../../scene';
import { flatOf, SHAPE, skyFlat, type Placed } from '../light';
import { across, addSecond, DARKEST, hazeOf, shareWith, SIDE, sideOf, upright, wanted } from '../places/second';
import { seenOf } from '../places/shade';
import { colourWalls } from '../places/walls';

const W = 127, H = 178, TOP = 0.3, MID: V3 = [W / 2, H / 2, TOP], SHEET = { w: W, h: H, mid: MID };
/** The window by day, or the lamp in the evening, as light.ts places them. */
function lamps(day: boolean, left: boolean): Placed {
  const x = left ? 1 : -1, l: RtLight = day
    ? { center: [MID[0] - 550 * x, MID[1] - 958, 545], u: [230 * x, -133, 0], v: [0, 0, 360], dir: [0.5 * x, 0.866, 0], radiance: [1.04, 1, 0.93], shape: SHAPE.window }
    : { center: [MID[0] - 900 * x, MID[1] - 900, 900], u: [130, -130 * x, 0], v: [76 * x, 76, 153], dir: [0.577 * x, 0.577, -0.577], radiance: [1.3, 0.96, 0.55], shape: SHAPE.round };
  const k = 0.8 / flatOf(l, MID) / luminance(l.radiance);
  l.radiance = l.radiance.map((c) => c * k) as V3;
  return { lamps: [l], suns: [], key: { kind: day ? 'window' : 'lamp' } as Placed['key'], white: 0.8, roomTint: [1, 1, 1], room: 0.13, shotTint: [1, 1, 1] };
}
const white = (p: Placed): number => p.lamps.reduce((a, l) => a + luminance(l.radiance) * seenOf(l, MID, [], undefined, 24), 0);

describe('the second light of a shot', () => {
  const dice = (id: string, n: number) => (k: string): number => hash01(id, 'light', n, k);
  const shots = Array.from({ length: 40 }, (_, i) => {
    const p = lamps(i % 3 !== 0, i % 2 === 0), r = dice(`p_${i % 8}`, i);
    return { p, day: i % 3 !== 0, settled: shareWith(p, across(p, SHEET, r), SHEET, hazeOf(p, MID, [1, 1, 1]), wanted(r)) };
  });

  it('leaves white paper its light', () => {
    for (const { p } of shots) {
      expect(p.lamps.length).toBe(2);
      expect(Math.abs(white(p) / 0.8 - 1)).toBeLessThan(0.07);
    }
  });

  it('changes the colour over the sheet, much in some shots, hardly in others, and never makes a dark corner', () => {
    for (const day of [true, false]) {
      const change = shots.filter((s) => s.day === day).map((s) => s.settled!.change).sort((a, b) => a - b);
      expect(change[0]).toBeLessThan(0.06);
      expect(change[change.length - 1]).toBeGreaterThan(0.16);
      expect(change[change.length - 1]).toBeLessThan(0.4);
    }
    expect(Math.max(...shots.map((s) => s.settled!.darker))).toBeLessThanOrEqual(DARKEST + 0.02);
  });

  it('does not even out the light: about as much is lost over the sheet as under the main light alone', () => {
    const lost = (p: Placed): number => { const y = [[-0.45, -0.45], [0.45, -0.45], [0.45, 0.45], [-0.45, 0.45]].map(([x, z]) => p.lamps.reduce((a, l) => a + luminance(l.radiance) * flatOf(l, [MID[0] + W * x, MID[1] + H * z, TOP]), 0)); return 1 - Math.min(...y) / Math.max(...y); };
    const kept = shots.filter((s) => s.day).map((_, i) => { const p = lamps(true, i % 2 === 0), was = lost(p); addSecond(p, SHEET, [1, 1, 1], dice(`p_${i % 8}`, i), i); return lost(p) / was; }).sort((a, b) => a - b);
    expect(kept[Math.floor(kept.length / 2)]).toBeGreaterThan(0.8);
  });

  it('stays away from a flash and from a full rig', () => {
    const p = lamps(true, true), q = lamps(true, true);
    p.lamps[0].flash = true;
    while (q.lamps.length < 8) q.lamps.push(structuredClone(q.lamps[0]));
    for (const x of [p, q]) {
      const was = JSON.stringify(x);
      addSecond(x, SHEET, [1, 1, 1], dice('a', 0));
      expect(JSON.stringify(x)).toBe(was);
    }
  });
});

it('a second light takes nothing from the main one when the card stands', () => {
  for (const stands of [false, true]) {
    const p = lamps(true, true), was = luminance(p.lamps[0].radiance);
    addSecond(p, { ...SHEET, stands }, [1, 1, 1], () => 0.5, 0);
    expect(p.lamps).toHaveLength(2);
    if (stands) expect(luminance(p.lamps[0].radiance)).toBeCloseTo(was, 9);
    else expect(luminance(p.lamps[0].radiance)).toBeLessThan(was);
  }
});

it('on a card that stands, the side to the second lamp stays much darker than the front', () => {
  for (let i = 0; i < 30; i++) {
    const p = lamps(i % 3 !== 0, i % 2 === 0), front = upright(p, MID);
    addSecond(p, { ...SHEET, stands: true }, [1, 1, 1], (k) => hash01(`p_${i}`, 'light', i % 5, k), i % 5);
    const l = p.lamps[1];
    expect(luminance(l.radiance) * seenOf(l, MID, [], sideOf(l))).toBeLessThanOrEqual(SIDE * front * 1.001);
  }
});

describe('the walls of a room', () => {
  const N = 64, room = (id: string): Float32Array => { const px = new Float32Array(N * N * 4).fill(0.5); colourWalls(px, N, [0.5, 0.866, 0], (k) => hash01(id, 'walls', k)); return px; };
  /** What a sheet that stands on the table and faces n shows of it. */
  const upright = (px: Float32Array, n: V3): V3 => {
    const s: V3 = [0, 0, 0];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = ((i + 0.5) / N) * 2 - 1, v = ((j + 0.5) / N) * 2 - 1, x = (u + v) / 2, y = (u - v) / 2, l = Math.hypot(x, y, 1 - Math.abs(x) - Math.abs(y)), c = Math.max(0, (x * n[0] + y * n[1]) / l) / l ** 3;
      for (let k = 0; k < 3; k++) s[k] += px[(j * N + i) * 4 + k] * c;
    }
    return s;
  };

  it('leave a flat sheet exactly its white, and give a standing one a warm and a cool side', () => {
    const grey = skyFlat(new Float32Array(N * N * 4).fill(0.5), N), sides: number[] = [];
    for (let i = 0; i < 12; i++) {
      const px = room(`p_${i}`), flat = skyFlat(px, N), a = upright(px, [0.5, 0.866, 0]), b = upright(px, [-0.5, -0.866, 0]);
      flat.forEach((v, k) => expect(v / grey[k]).toBeCloseTo(1, 5));
      expect(Math.min(...px)).toBeGreaterThan(0);
      sides.push(a[0] / a[2] / (b[0] / b[2]));
      expect(sides[i]).toBeGreaterThan(1.05);
      expect(sides[i]).toBeLessThan(2);
    }
    expect(new Set(sides.map((v) => v.toFixed(3))).size).toBeGreaterThan(8);
  });
});

it('light is counted as light.ts does', () => {
  const l = lamps(true, true).lamps[0];
  expect(seenOf(l, MID, [], undefined, 48) / flatOf(l, MID)).toBeCloseTo(1, 1);
});
