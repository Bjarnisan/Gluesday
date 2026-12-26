/** Framing a photo by hand: how far the camera may go, and that what the window shows while one drags is what the finished photo shows. */
import { describe, expect, it } from 'vitest';
import { aim, ANGLES, STANDING } from '../camera';
import { cleanFraming, farSeen, framed, isFramed, LIMITS, limited, LOWEST, NEAREST, seenAt, TABLE_SEEN, UNFRAMED, wrongWith, zoomed, type Framing, type Ground } from '../framing';
import { pictureSize, SHAPES } from '../job';
import { leant } from '../ui/warp';
import { cardsFor, shotOf } from './shots';

const corners = (g: Ground, c: ReturnType<typeof aim>): [number, number][] => g.card.map((p) => seenAt(c, p)!);

describe('the person’s own framing', () => {
  it('untouched is the ready angle itself, and "only the card" is never framed', () => {
    for (const a of ANGLES) expect(framed(a, UNFRAMED)).toBe(a);
    const clean = ANGLES.find((a) => a.clean)!;
    expect(framed(clean, { ...UNFRAMED, turn: 40, near: 2 })).toBe(clean);
    expect(isFramed(UNFRAMED)).toBe(false);
  });

  it('what was remembered is read within its limits, and anything else is as the angle has it', () => {
    expect(cleanFraming(undefined)).toEqual(UNFRAMED);
    expect(cleanFraming('junk')).toEqual(UNFRAMED);
    expect(cleanFraming({ turn: 1000, high: Number.NaN, near: 'x', y: -3 })).toEqual({ ...UNFRAMED, turn: LIMITS.turn[1], y: LIMITS.y[0] });
  });

  it('every ready view of every card, held every way, is allowed', () => {
    for (const k of cardsFor()) for (const a of k.angles) for (let take = 0; take < 6; take++) {
      const s = shotOf(k, a, take);
      expect(wrongWith(s.camera, s.ground), `${k.name} ${a.id} ${take}`).toBe('');
    }
  });

  /** A walk to the ends of every control, and to far corners of all of them at once. */
  const tries: Framing[] = (Object.keys(LIMITS) as (keyof Framing)[]).flatMap((k) => LIMITS[k].map((v) => ({ ...UNFRAMED, [k]: v })));
  for (let i = 0; i < 40; i++) {
    const r = (k: keyof Framing, j: number): number => LIMITS[k][0] + (((i + 1) * [0.618, 0.755, 0.57, 0.819, 0.671, 0.437, 0.707][j]) % 1) * (LIMITS[k][1] - LIMITS[k][0]);
    tries.push({ turn: r('turn', 0), high: r('high', 1), near: r('near', 2), roll: r('roll', 3), x: r('x', 4), y: r('y', 5), zoom: r('zoom', 6) });
  }

  it('is cut back at the limits: never under the table, never into the card, never past the end of the table or the wall', () => {
    for (const k of cardsFor()) for (const a of k.angles) {
      const ok = (f: Framing): boolean => !wrongWith(shotOf(k, a, 0, f).camera, shotOf(k, a, 0, f).ground);
      for (const t of tries) {
        const got = limited(UNFRAMED, t, ok), { camera: c, ground: g } = shotOf(k, a, 0, got);
        expect(wrongWith(c, g), `${k.name} ${a.id} ${JSON.stringify(t)}`).toBe('');
        expect(c.eye[2]).toBeGreaterThanOrEqual(Math.min(LOWEST, g.ready!.eye[2]) - 0.1);
        const near = (from: typeof c): number => Math.min(...g.card.map((p) => Math.hypot(...p.map((v, i) => v - from.eye[i]))));
        expect(near(c)).toBeGreaterThanOrEqual(Math.min(NEAREST, near(g.ready!)) - 0.1);
        // every corner of the picture meets the table, or the wall, not far from the card
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const d = [0, 1, 2].map((i) => c.forward[i] + sx * c.right[i] + sy * c.down[i]), table = d[2] < 0 ? -c.eye[2] / d[2] : Infinity;
          const toward = g.wall ? d[0] * g.wall.back[0] + d[1] * g.wall.back[1] : 0;
          const wall = toward > 0 ? (g.wall!.from - ((c.eye[0] - g.mid[0]) * g.wall!.back[0] + (c.eye[1] - g.mid[1]) * g.wall!.back[1])) / toward : Infinity;
          const t2 = Math.min(table, wall);
          const seen = Number.isFinite(t2) ? Math.hypot(c.eye[0] + d[0] * t2 - g.mid[0], c.eye[1] + d[1] * t2 - g.mid[1]) : Infinity;
          if (table <= wall) expect(seen).toBeLessThanOrEqual(Math.max(TABLE_SEEN, 1.1 * farSeen(g.ready!, g)) + 1);
        }
      }
    }
  });

  it('zooms as a phone does: from the same place, up to five times, to any corner of the card, and what is under the pointer stays there', () => {
    const k = cardsFor()[0], a = k.angles[0], ok = (f: Framing): boolean => !wrongWith(shotOf(k, a, 0, f).camera, shotOf(k, a, 0, f).ground);
    expect(limited(UNFRAMED, { ...UNFRAMED, zoom: 5 }, ok).zoom).toBe(5);
    expect(limited(UNFRAMED, { ...UNFRAMED, zoom: 0.5 }, ok).zoom).toBeLessThan(0.8);
    const plain = shotOf(k, a, 0), near = shotOf(k, a, 0, { ...UNFRAMED, zoom: 3 });
    expect(near.camera.eye).toEqual(plain.camera.eye);
    for (const p of plain.ground.card) {
      const [x, y] = seenAt(plain.camera, p)!, [u, v] = seenAt(near.camera, p)!;
      expect(u).toBeCloseTo(3 * x, 6);
      expect(v).toBeCloseTo(3 * y, 6);
    }
    for (const p of plain.ground.card) {
      const [x, y] = seenAt(plain.camera, p)!, to = zoomed(UNFRAMED, 4, [x / 2, y / 2]), c = shotOf(k, a, 0, to);
      expect(ok(to), 'a corner of the card may be looked at').toBe(true);
      const [u, v] = seenAt(c.camera, p)!;
      expect(Math.max(Math.abs(u - x), Math.abs(v - y)) / 2, 'share of the picture it moved (it is seen aslant, so not nothing; without this it would be more than one)').toBeLessThan(0.5);
    }
    expect(zoomed(zoomed(UNFRAMED, 4, [0.3, 0.2]), 1, [0.3, 0.2])).toEqual({ ...UNFRAMED, x: expect.closeTo(0, 9), y: expect.closeTo(0, 9) });
  });

  it('can be taken far: all the way round a lying card, from nearly straight above to low, twice as near', () => {
    const k = cardsFor()[0], a = k.angles[0], ok = (f: Framing): boolean => !wrongWith(shotOf(k, a, 0, f).camera, shotOf(k, a, 0, f).ground);
    for (const turn of [-180, -90, 90, 180]) expect(limited(UNFRAMED, { ...UNFRAMED, turn }, ok).turn).toBe(turn);
    expect(limited(UNFRAMED, { ...UNFRAMED, high: 45 }, ok).high).toBe(45);
    expect(limited(UNFRAMED, { ...UNFRAMED, high: -20 }, ok).high).toBeLessThan(-7);
    expect(limited(UNFRAMED, { ...UNFRAMED, near: 1.8 }, ok).near).toBe(1.8);
  });
});

/** How far apart two cameras have the corners of the card, as a share of the picture. */
const apart = (g: Ground, a: ReturnType<typeof aim>, b: ReturnType<typeof aim>): number =>
  Math.max(...corners(g, a).map(([x, y], i) => { const [u, v] = corners(g, b)[i]; return Math.max(Math.abs(x - u), Math.abs(y - v)) / 2; }));

describe('the preview shows what the photo will show', () => {
  const some: Framing = { turn: 37, high: 14, near: 1.3, zoom: 1, roll: 4, x: 0.08, y: -0.06 };

  it('the small picture and the finished one have the corners of the card at the same places (within 1 % of the picture)', () => {
    let worst = 0;
    for (const k of cardsFor()) for (const a of k.angles) for (const shape of SHAPES) {
      const small = shotOf(k, a, 0, some, 520, shape);
      for (const long of [2000, 3000, 1632]) worst = Math.max(worst, apart(small.ground, small.camera, shotOf(k, a, 0, some, long, shape).camera));
    }
    console.log(`preview against photo, corners: at most ${(100 * worst).toFixed(3)} % of the picture`);
    expect(worst).toBeLessThan(0.01);
  });

  it('while one drags, the leant picture has the corners where the photo will have them', () => {
    const W = 450, H = 600;
    let worst = 0;
    for (const k of cardsFor().filter((c) => !c.body)) for (const a of k.angles) for (const f of [some, { ...UNFRAMED, turn: -25 }, { ...UNFRAMED, high: -12, near: 0.8 }]) {
      const was = shotOf(k, a, 0), is = shotOf(k, a, 0, f), css = leant(was.camera, is.camera, k.top, W, H);
      if (!css) continue;
      const m = css.slice(9, -1).split(',').map(Number);
      for (const p of is.ground.card) {
        const [x, y] = seenAt(was.camera, p)!, px = ((x + 1) / 2) * W, py = ((y + 1) / 2) * H, q = m[3] * px + m[7] * py + m[15];
        const got = [(m[0] * px + m[4] * py + m[12]) / q, (m[1] * px + m[5] * py + m[13]) / q], [u, v] = seenAt(is.camera, p)!;
        worst = Math.max(worst, Math.abs(got[0] - ((u + 1) / 2) * W) / W, Math.abs(got[1] - ((v + 1) / 2) * H) / H);
      }
    }
    expect(worst).toBeLessThan(0.001);
  });

  it('a shape of the picture does as it says, and "as the card" is as it was', () => {
    expect(pictureSize(ANGLES[0], 105, 148, 3000)).toEqual({ width: 2250, height: 3000 });
    expect(pictureSize(ANGLES[0], 148, 105, 3000)).toEqual({ width: 3000, height: 2250 });
    expect(pictureSize(ANGLES[0], 105, 148, 3000, 'lying')).toEqual({ width: 3000, height: 2250 });
    expect(pictureSize(ANGLES[0], 148, 105, 3000, 'upright')).toEqual({ width: 2250, height: 3000 });
    expect(pictureSize(ANGLES[0], 148, 105, 3000, 'square')).toEqual({ width: 3000, height: 3000 });
  });

  it('standing cards turn with the framing too', () => {
    const k = cardsFor().find((c) => c.body)!;
    expect(k.angles[0].yaw).toBe(STANDING[0].yaw);
    expect(apart(shotOf(k, k.angles[0], 0).ground, shotOf(k, k.angles[0], 0).camera, shotOf(k, k.angles[0], 0, { ...UNFRAMED, turn: 30 }).camera)).toBeGreaterThan(0.03);
  });
});
