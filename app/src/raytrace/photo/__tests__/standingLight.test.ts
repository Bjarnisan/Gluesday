/** A card that stands gets more of the room's light than one that lies: that makes the shadow behind it lighter, and must not make its white front grey. */
import { describe, expect, it } from 'vitest';
import type { V3 } from '../../scene';
import { exposed, type Stood } from '../../shape/standing';
import { lightOf } from '../casual';
import type { Placed } from '../light';

const at = { yaw: 0, seen: [[[74, 0, 100], [0, 1, 0.026]], [[74, -40, 100], [0, -1, -0.026]], [[40, -20, 100], [0, 1, -0.026]], [[100, -20, 100], [0, 1, 0.026]]] } as unknown as Stood, eye: V3 = [74, 600, 300];
/** One sun, this high over the table and in front of the card, with white paper on the table at 1. */
const sun = (high: number, room: number, lying?: number): Placed => ({ lamps: [], suns: [{ position: null, direction: [0, Math.cos(high), Math.sin(high)], color: [1, 1, 1], radius: 0, falloff: null }], key: null, white: 1, roomTint: [1, 1, 1], shotTint: [1, 1, 1], room, lying });
/** The front as the camera shows it: its light by what the camera takes in. */
const front = (high: number, room: number, lying?: number): number => ((1 - room) * (Math.cos(high) + 0.026 * Math.sin(high)) / Math.sin(high) + room * 0.513) / exposed(at, sun(high, room, lying), eye);

describe('the light on a card that stands', () => {
  it('leaves its front as light as with the room of a card that lies', () => {
    for (let n = 0; n < 20; n++) {
      const s = lightOf('card', n, 256, true);
      expect(s.lying).toBe(lightOf('card', n, 256).room);
      expect(s.room!).toBeGreaterThan(s.lying!);
      for (const high of [0.3, 0.45, 0.8, 1.2]) expect(front(high, s.room!, s.lying)).toBeCloseTo(front(high, s.lying!), 6);
    }
  });

  it('changes nothing for a card that lies', () => expect(lightOf('card', 3, 256).lying).toBeUndefined());
});
