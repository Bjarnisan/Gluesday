import { describe, expect, it } from 'vitest';
import { AWAY_MS, pickMs, pickPose, tugMs } from '../pickMotion';
import { glueHolds } from '../tear';
import { soundBites, tornPath } from '../torn';
import type { Pt } from '../types';

describe('picking a craft thing off', () => {
  it('takes about a second when glue has it, and less when it lies loose', () => {
    expect(pickMs(1)).toBeLessThanOrEqual(950);
    expect(pickMs(1)).toBeGreaterThan(800);
    expect(pickMs(0)).toBeLessThan(700);
    expect(tugMs(0)).toBeLessThan(tugMs(1));
  });

  it('holds on during the tug, then comes free and leaves what was under it for a moment only', () => {
    expect(pickPose(tugMs(1) - 1, 1)).toMatchObject({ free: false, away: 0, left: 0 });
    expect(pickPose(tugMs(1) + 100, 1)).toMatchObject({ free: true, left: 1 });
    const end = pickPose(tugMs(1) + AWAY_MS, 1);
    expect(end.away).toBe(1);
    expect(end.pulled).toBe(1);
    expect(end.left).toBe(0);
  });

  it('comes easily by the paper rule: loose, removable or fresh glue does not hold', () => {
    expect(glueHolds({ glued: false, glue: 'pva' })).toBe(0);
    expect(glueHolds({ glued: true, glue: 'rubber-cement' })).toBe(0);
    expect(glueHolds({ glued: true, glue: 'pva', ageSeconds: 0 })).toBe(0);
    expect(glueHolds({ glued: true, glue: 'pva' })).toBe(1);
    expect(glueHolds({ glued: true, glue: 'glue-stick' })).toBeLessThan(1);
  });
});

describe('a small rip leaves nothing hair thin', () => {
  // a candle: a flame like a drop on a narrow stick above a slab
  const flame: Pt[] = [[20, 0], [24, 8], [25, 12], [23, 16], [21, 17], [21, 22], [40, 22], [40, 40], [0, 40], [0, 22], [19, 22], [19, 17], [17, 16], [15, 12], [16, 8]];
  const card: Pt[] = [[0, 0], [30, 0], [30, 20], [0, 20]];

  it('sees a bite that leaves a wisp, and one that does not', () => {
    const sound = soundBites([card]);
    // a long cut 0.4 mm inside the top edge leaves a hair along it
    expect(sound([[2, 0.4], [28, 0.4], [28, 8], [2, 8]])).toBe(false);
    // a bite off the corner
    expect(sound([[-3, -3], [6, -3], [6, 6], [-3, 6]])).toBe(true);
  });

  it('picks a sound place for every small rip', () => {
    for (const rings of [[flame], [card]]) {
      const sound = soundBites(rings);
      for (let seed = 1; seed <= 24; seed++) {
        const path = tornPath({ rings, corner: (seed % 4) as 0 | 1 | 2 | 3, bite: 0.06, grainAngle: 0, paper: { tearFibreMm: 0.8 } as never, seed });
        expect(sound(path), `seed ${seed}`).toBe(true);
      }
    }
  });
});
