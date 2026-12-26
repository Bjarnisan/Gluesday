/** White paper by lamp, candle and fire: in the finished picture, with the colour of the light in it, inside the owner's limits, over many cards and shots. */
import { describe, expect, it } from 'vitest';
import { hash01 } from '../../../render/util';
import { createProject } from '../../../model/factory';
import { presetLighting } from '../../../model/scene';
import { computeLight } from '../../../render/light';
import type { V3 } from '../../scene';
import { ANGLES } from '../camera';
import { casual, lightOf, warmLean, warmLit, whiteOf } from '../casual';
import { keptWarmth, placeLamps, whiteAt, type Placed } from '../light';
import { addSecond } from '../places/second';
import { aimByLamp, evened, PAPER, WHITE_LAMP, whiteOnPages } from '../standingWhite';

const W = 127, H = 178, MID: V3 = [W / 2, H / 2, 0.3], PLACES = [0.05, 0.5, 0.95].flatMap((x) => [0.05, 0.5, 0.95].map((y): V3 => [W * x, H * y, 0.3]));

/** The colour of white at nine places of a card, before the camera, and what the camera makes of it (as RayRenderer.takePhoto does it, without the picture). */
function shot(light: string, id: string, n: number): { bare: V3; seen: V3[]; flame: number } {
  const p = createProject();
  p.id = id; // (its lamps get their colours from it: the same cards in every run)
  p.lighting = presetLighting(light);
  const rig = computeLight(p, { cardThickMm: 0.3 }).rig!, warm = keptWarmth(rig), L: Placed = placeLamps(rig, MID, lightOf(id, n, Math.hypot(W, H)));
  for (const l of L.lamps) l.radiance = l.radiance.map((x, c) => x * warm[c]) as V3;
  addSecond(L, { w: W, h: H, mid: MID }, warm, (k) => hash01(id, 'light', n, k), n, L.hard);
  const key = [0, 1, 2].map((c) => rig.col[c] * warm[c]) as V3, held = casual(ANGLES[0], id, n, { w: W, h: H, aspect: 0.75 }), goal = aimByLamp(key, held.white!), of = (): V3[] => PLACES.map((q) => whiteAt(L, q, warm));
  const bare = whiteAt(L, MID, warm), to = whiteOnPages(of(), goal.missed, goal.aim, undefined, WHITE_LAMP, [1, 1, 1]);
  evened(L, to, warm);
  return { bare, seen: of().map((q) => q.map((x, c) => (x / to.away[c]) * to.white[c]) as V3), flame: goal.aim[2] };
}
const middle = (x: number[]): number => [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)];

describe('white card by lamp', () => {
  for (const light of ['warm-evening', 'christmas-evening', 'candlelight', 'cosy-fireside']) it(`${light}: white everywhere on the card, in every shot, and a little warm`, () => {
    const red: number[] = [], blue: number[] = [], as: number[] = [];
    for (let i = 0; i < 16; i++) {
      const s = shot(light, `card ${i % 8}`, i);
      for (const [r, g, b] of s.seen) {
        expect(r / g).toBeGreaterThan(WHITE_LAMP[0][0]);
        expect(r / g).toBeLessThan(WHITE_LAMP[0][1]);
        expect(b / g).toBeGreaterThan(WHITE_LAMP[1][0]);
        expect(b / g).toBeLessThan(WHITE_LAMP[1][1]);
      }
      red.push(s.seen[4][0] / s.seen[4][1]);
      blue.push(s.seen[4][2] / s.seen[4][1]);
      // (as it was: the camera took a third of the colour away, and the paper was beige)
      const old = s.bare.map((x, c) => x ** 0.67 * whiteOf({ white: [0, 0] }, 1)[c]);
      as.push(old[0] / old[1]);
    }
    expect(middle(red)).toBeGreaterThan(1);
    expect(middle(red)).toBeLessThan(1.06);
    expect(middle(blue)).toBeGreaterThan(0.77);
    expect(middle(blue)).toBeLessThan(0.93);
    // (shots differ)
    expect(Math.max(...blue) - Math.min(...blue)).toBeGreaterThan(0.1);
    expect(middle(as)).toBeGreaterThan(WHITE_LAMP[0][1]);
  }, 60000);

  it('a card that stands is asked for less, by just what the wood before it adds', () => {
    for (const light of [[2, 1.4, 1], [2.9, 1.7, 1]] as V3[]) {
      const lies = aimByLamp(light, [0, 0]).aim, stands = aimByLamp(light, [0, 0], true).aim;
      for (const c of [0, 2]) expect(stands[c] * PAPER.UP_BY_LAMP[c]).toBeCloseTo(lies[c], 6);
      // (asked for the same it came out too red)
      expect(lies[0] * PAPER.UP_BY_LAMP[0]).toBeGreaterThan(WHITE_LAMP[0][1]);
    }
  });

  it('a window that was given the colour of a lamp is balanced as a lamp is, a window of daylight is not', () => {
    const key = (light: string, kelvin?: number): V3 => {
      const p = createProject();
      p.id = 'card 1';
      p.lighting = presetLighting(light);
      if (kelvin) p.lighting.rig!.key.kelvin = kelvin;
      const rig = computeLight(p, { cardThickMm: 0.3 }).rig!, warm = keptWarmth(rig);
      return [0, 1, 2].map((c) => rig.col[c] * warm[c]) as V3;
    };
    for (const k of [7500, 6000, 5000, 4500]) expect(warmLit(key('daylight-window', k))).toBe(false);
    for (const k of [3500, 3000, 2800, 2500]) expect(warmLit(key('daylight-window', k))).toBe(true);
    expect(warmLit(key('snowy-day'))).toBe(false);
    expect(warmLit(key('warm-evening'))).toBe(true);
    // and white paper by such a window is a little warm: less than by a lamp of the same colour, and in every shot (owner, 26 Dec: "too yellow")
    const light = key('daylight-window', 2800);
    for (const white of [[0, 0], [1, 0], [-1, 0]] as const) {
      const lamp = aimByLamp(light, white), window = aimByLamp(light, white, false, true);
      expect(window.aim[2]).toBeGreaterThan(lamp.aim[2] * 1.08);
      expect(window.missed[2]).toBeGreaterThan(0.8); // (the picture that was too yellow: 0.74)
      expect(window.missed[2]).toBeLessThan(1.02);
      expect(window.missed[0]).toBeLessThan(1.05);
    }
  });

  it('a flame leaves the paper warmer than a lamp shade does', () => {
    // (the lamp of every shot has a warmth of its own: many shots)
    const mean = (light: string): number => [0, 1, 2, 3, 4, 5, 6, 7].reduce((a, k) => a + shot(light, 'a', k).flame / 8, 0);
    expect(mean('candlelight')).toBeLessThan(mean('warm-evening') - 0.03);
  }, 60000);
});

describe('the warmer end of a sheet by lamp', () => {
  const card = { w: 100, h: 150 }, right: V3 = [1, 0, 0], down: V3 = [0, 1, 0], warmerRight = (x: number): number => 1.1 + 0.001 * x;
  it('is where the lights already make it warmer, by 2 to 12 %, the same every time', () => {
    for (let take = 0; take < 40; take++) {
      const [x, y] = warmLean('a card', take, card, warmerRight, [-1, 0, 0], right, down);
      expect(y).toBeCloseTo(0, 9);
      expect(x).toBeGreaterThanOrEqual(0.02);
      expect(x).toBeLessThanOrEqual(0.12);
      expect(warmLean('a card', take, card, warmerRight, [-1, 0, 0], right, down)[0]).toBe(x);
    }
  });
  it('goes away from the lamp when the lights are all of one colour', () => {
    const [x, y] = warmLean('a card', 0, card, () => 1.1, [0, -1, 0], right, down);
    expect(x).toBeCloseTo(0, 9);
    expect(y).toBeLessThan(0);
  });
});
