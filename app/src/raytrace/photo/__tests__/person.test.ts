/** Whoever takes the photo: wherever the camera goes they hold it, their arms reach, nothing of them is in the picture or before the lens, and their shadow lies where it is asked to. */
import { describe, expect, it } from 'vitest';
import type { RtLight, RtCamera, V3 } from '../../scene';
import { wrongWith, LIMITS, limited, UNFRAMED, type Framing } from '../framing';
import { lying } from '../places/shadow';
import { cast, handOf, hidden, softOf } from '../person/cast';
import { HAND_VEC4S } from '../../shaders';
import { bend, meshOf, pose, sized, sizeFor, REACH, type Person } from '../person/pose';
import { SHAPES } from '../job';
import { cardsFor, shotOf, type Case } from './shots';

const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** How many points of the person a picture from `c` would show, or would stand before the lens (the lens has a width: camera.ts). */
function inPicture(p: Person, c: RtCamera): { seen: number; lens: number } {
  const radius = c.lens?.radius ?? 0, meshes = meshOf(p, 24).put([], 0, 0, 0, 0), hx = Math.hypot(...c.right), hy = Math.hypot(...c.down);
  let seen = 0, lens = 0;
  for (const { positions: q, indices } of meshes) {
    const at = (i: number): V3 => [q[3 * i], q[3 * i + 1], q[3 * i + 2]];
    for (let i = 0; i < q.length / 3; i++) {
      const s = at(i), d = [s[0] - c.eye[0], s[1] - c.eye[1], s[2] - c.eye[2]], f = dot(d, c.forward), x = Math.abs(dot(d, c.right) / hx), y = Math.abs(dot(d, c.down) / hy);
      if (Math.abs(f) < 0.5 && Math.hypot(x, y) < radius + 1) lens++;
    }
    // every triangle, cut against the plane of the lens and the four sides of all that the lens takes in (a forearm can cross the view between its corners)
    for (let k = 0; k < indices.length; k += 3) {
      let poly = [0, 1, 2].map((j) => {
        const s = at(indices[k + j]), d = [s[0] - c.eye[0], s[1] - c.eye[1], s[2] - c.eye[2]];
        return [dot(d, c.right) / hx, dot(d, c.down) / hy, dot(d, c.forward)];
      });
      for (const side of [(v: number[]) => v[2], (v: number[]) => v[2] * hx + radius - v[0], (v: number[]) => v[2] * hx + radius + v[0], (v: number[]) => v[2] * hy + radius - v[1], (v: number[]) => v[2] * hy + radius + v[1]]) {
        const kept: number[][] = [];
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i], b = poly[(i + 1) % poly.length], ga = side(a), gb = side(b);
          if (ga > 0) kept.push(a);
          if (ga > 0 !== gb > 0) kept.push(a.map((v, m) => v + ((b[m] - v) * ga) / (ga - gb)));
        }
        poly = kept;
        if (!poly.length) break;
      }
      if (poly.length) seen++;
    }
  }
  return { seen, lens };
}

const personOf = (k: Case, camera: RtCamera, upright: boolean, id = 'p_test'): Person =>
  pose({ camera, upright, card: { mid: [k.w / 2, k.h / 2, k.top], reach: Math.hypot(k.w, k.h) / 2 }, id });

/** The ends of what one can ask for, and far corners of all of it, as far as the limits let it. */
function framings(k: Case, a: Case['angles'][number]): Framing[] {
  const ok = (f: Framing): boolean => { const s = shotOf(k, a, 0, f); return !wrongWith(s.camera, s.ground); };
  const tries: Framing[] = (['turn', 'high', 'near', 'zoom', 'x', 'y', 'roll'] as const).flatMap((n) => LIMITS[n].map((v) => ({ ...UNFRAMED, [n]: v })));
  for (let i = 0; i < 8; i++) tries.push({ turn: LIMITS.turn[i & 1], high: LIMITS.high[(i >> 1) & 1], near: LIMITS.near[(i >> 2) & 1], zoom: 1, roll: 0, x: 0.3, y: -0.3 });
  return [UNFRAMED, ...tries.map((t) => limited(UNFRAMED, t, ok))];
}

describe('whoever takes the photo', () => {
  // (card by card: each is a test with a time limit of its own)
  it.each(cardsFor().map((k) => [k.name, k] as const))('is never in the picture and never before the lens, from any ready view or any framing, with any camera: %s', (_, k) => {
    let checked = 0;
    for (const a of k.angles) for (const [n, f] of framings(k, a).entries()) {
      const shape = SHAPES[n % SHAPES.length], s = shotOf(k, a, n % 3, f, 520, shape);
      const got = inPicture(personOf(k, s.camera, s.size.height > s.size.width), s.camera);
      expect(got, `${k.name} ${a.id} ${shape} ${JSON.stringify(f)}`).toEqual({ seen: 0, lens: 0 });
      checked++;
    }
    // (six cards: more than 300 pictures)
    expect(checked).toBeGreaterThan(50);
  });

  it('holds the phone wherever it is: the arm reaches, the elbow bends and stays over the table, whoever it is stands behind the phone', () => {
    let longest = 0;
    for (const k of cardsFor()) for (const a of k.angles) for (const [n, f] of framings(k, a).entries()) {
      const s = shotOf(k, a, n % 2, f), p = personOf(k, s.camera, s.size.height > s.size.width);
      {
        const far = dist(p.shoulder, p.wrist);
        longest = Math.max(longest, far);
        expect(far, `${k.name} ${a.id} ${JSON.stringify(f)}`).toBeLessThanOrEqual(REACH + 1);
        expect(dist(p.shoulder, p.elbow)).toBeCloseTo(310, 0);
        expect(dist(p.elbow, p.wrist)).toBeLessThan(330);
        // (a hand a little below the edge of the table is under it; an elbow is not put through the card)
        expect(Math.hypot(p.elbow[0] - k.w / 2, p.elbow[1] - k.h / 2) > Math.min(k.w, k.h) / 2 || p.elbow[2] > k.top + 20).toBe(true);
      }
      // the wrist is near the camera
      expect(dist(p.wrist, s.camera.eye)).toBeLessThan(320);
      expect(dot(p.stands.map((v, i) => v - s.camera.eye[i]), s.camera.forward)).toBeLessThan(0);
    }
    console.log(`arm: at most ${longest.toFixed(0)} mm from shoulder to wrist of ${REACH.toFixed(0)}`);
  });

  // (a card that stands has no flat place to look at)
  it.each(cardsFor().filter((k) => !k.body).map((k) => [k.name, k] as const))('nothing of them goes into the card: %s', (_, k) => {
    for (const a of k.angles) for (const f of framings(k, a)) {
      const s = shotOf(k, a, 0, f), p = personOf(k, s.camera, s.size.height > s.size.width);
      for (const m of meshOf(p, 12).put([], 0, 0, 0, 0)) for (let i = 0; i < m.positions.length; i += 3) {
        const x = m.positions[i], y = m.positions[i + 1], z = m.positions[i + 2];
        if (x > 0 && x < k.w && y > 0 && y < k.h && z < k.top + 12 && z > -4) expect.fail(`${k.name} ${a.id} ${JSON.stringify(f)}: ${x}, ${y}, ${z}`);
      }
    }
  });

  it('is one hand with a phone and its arm, nobody else, each with their own skin', () => {
    const k = cardsFor()[0], s = shotOf(k, k.angles[0], 0), names = personOf(k, s.camera, true).lofts.map((l) => l.name);
    expect(names.filter((n) => /^finger \d$/.test(n))).toEqual(['finger 0', 'finger 1', 'finger 2', 'finger 3', 'finger 4']);
    expect(names.filter((n) => /head|neck|chest|hair/.test(n))).toEqual([]);
    const skins = new Set(Array.from({ length: 30 }, (_, i) => personOf(k, s.camera, true, `card ${i}`).lofts[0].look.color.join()));
    expect(skins.size).toBeGreaterThan(3);
  });

  it('an arm of 310 and 265 mm bends to reach', () => {
    const e = bend([0, 0, 0], [300, 0, 0], [0, 0, -1]);
    expect(Math.hypot(...e)).toBeCloseTo(310, 3);
    expect(dist(e, [300, 0, 0])).toBeCloseTo(265, 3);
    expect(e[2]).toBeLessThan(0);
  });
});

describe('the shadow of whoever takes it', () => {
  const k = cardsFor()[0], mid: V3 = [k.w / 2, k.h / 2, k.top], face = lying(k.w, k.h, mid);
  const taken = (a: Case['angles'][number], upright: boolean, amount: number, softness = 0.5, strength = 0.5, byDay = true) => {
    const s = shotOf(k, a, upright ? 0 : 1, UNFRAMED, 520, upright ? 'upright' : 'lying'), who = sized(personOf(k, s.camera, upright), s.camera.eye, sizeFor(amount));
    return cast(face, amount, who, s.camera, softness, strength, byDay);
  };

  // (31 Dec: at the default size 15 to 30 % of the card, coming in from the side the photographer stands, over a corner or the lower part)
  it('at the default size lies on a sixth to a third of the card, a corner of the phone and fingers on it, its middle left alone', () => {
    for (const a of k.angles) for (const upright of [true, false]) {
      const c = taken(a, upright, 0.5), why = `${a.id} ${upright ? 'upright' : 'lying'} covered ${c.covered.toFixed(2)} middle ${c.middle.toFixed(2)} corners ${c.corners} tips ${c.tips}`;
      expect(c.covered, why).toBeGreaterThan(0.15);
      expect(c.covered, why).toBeLessThan(0.3);
      expect(c.middle, why).toBeLessThan(0.3);
      expect(c.corners, why).toBeGreaterThan(0);
      // (on its side and near, the fingers are behind the phone: then it is its corner and the hand)
      expect(c.corners + c.tips, why).toBeGreaterThan(a.id === 'close' && !upright ? 0 : 2);
      expect(c.data!.length).toBe(HAND_VEC4S * 4);
    }
    const a = k.angles[0];
    expect(taken(a, true, 0).data).toBeUndefined();
    expect(taken(a, true, 1).covered).toBeGreaterThan(taken(a, true, 0.15).covered + 0.08);
  });

  // (the owner, 31 Dec: "I only want a faint shadow option as a harsh shadow doesn't make sense"; 1 Jan: "Make sure the max is higher than what you show here")
  it('is faint as it comes and stronger only when asked for, there to see, soft at the edge, cooler by day and warmer by a lamp', () => {
    expect(softOf(0.5).take).toBeLessThanOrEqual(0.22);
    expect(softOf(0.5, 0).take).toBeCloseTo(0.1, 5);
    expect(softOf(0.5, 1).take).toBeGreaterThanOrEqual(0.45);
    for (const [weak, strong] of [[0, 0.25], [0.25, 0.5], [0.5, 0.75], [0.75, 1]]) {
      expect(softOf(0.5, strong).take).toBeGreaterThan(softOf(0.5, weak).take);
      expect(softOf(0.5, strong).edge).toBe(softOf(0.5, weak).edge);
    }
    expect(softOf(1).edge).toBeGreaterThan(softOf(0.5).edge);
    expect(softOf(1).take).toBe(softOf(0.5).take);
  });
  it.each([0, 0.5, 1].flatMap((softness) => [0, 0.5, 1].map((strength) => [softness, strength])))('and so it is cast: softness %f, strength %f', (softness, strength) => {
    const { edge, take } = softOf(softness, strength);
    expect(take).toBeGreaterThanOrEqual(0.08);
    expect(take).toBeLessThanOrEqual(0.55);
    expect(edge).toBeGreaterThanOrEqual(5);
    const day = taken(k.angles[0], true, 0.5, softness, strength).data!, lamp = taken(k.angles[0], true, 0.5, softness, strength, false).data!;
    expect(day[5]).toBeCloseTo(take, 5);
    expect(day[6]).toBeLessThan(day[4]);
    expect(lamp[6]).toBeGreaterThan(lamp[4]);
  });

  // (the owner, 1 Jan: "some of the photos I sent has a double shadow of the phone")
  it('is two by lamp light where a second lamp matters, the second weaker, and one by day', () => {
    const s = shotOf(k, k.angles[0], 0, UNFRAMED, 520, 'upright'), who = sized(personOf(k, s.camera, true), s.camera.eye, sizeFor(0.5));
    const lamp = (x: number, y: number, bright: number, colour: V3): RtLight => {
      const center: V3 = [mid[0] + x, mid[1] + y, 900], d = Math.hypot(x, y, 900);
      return { center, u: [100, 0, 0], v: [0, 100, 0], dir: [-x / d, -y / d, -900 / d], radiance: colour.map((c) => c * bright) as V3 } as RtLight;
    };
    const main = lamp(-600, 300, 1, [1, 0.8, 0.6]), other = lamp(700, -100, 0.4, [0.8, 0.9, 1]), faint = lamp(700, -100, 0.05, [1, 1, 1]);
    const taken2 = (lamps: RtLight[], byDay: boolean) => cast(face, 0.5, who, s.camera, 0.5, 0.5, byDay, lamps);
    const two = taken2([main, other], false), d = two.data!;
    expect(two.second).toBeGreaterThan(0.03);
    expect(two.second).toBeLessThan(softOf(0.5).take / 2);
    expect(d[5] + d[25]).toBeLessThan(0.3);
    expect(d[25]).toBeLessThan(d[5]);
    const apart = (Math.acos(d[0] * d[20] + d[1] * d[21] + d[2] * d[22]) * 180) / Math.PI;
    expect(apart).toBeGreaterThan(7);
    expect(apart).toBeLessThan(19);
    expect(taken2([main, other], true).second).toBe(0);
    expect(taken2([main], false).second).toBe(0);
    expect(taken2([main, faint], false).second).toBe(0);
  });

  it('is in the way of the light only where hand and phone are', () => {
    const s = shotOf(k, k.angles[0], 0, UNFRAMED, 520, 'upright'), hand = handOf(personOf(k, s.camera, true)), c = hand.phone.c;
    const under: V3 = [c[0], c[1], 0];
    expect(hidden(hand, under, [0, 0, 1])).toBe(true);
    expect(hidden(hand, [c[0] - 900, c[1], 0], [0, 0, 1])).toBe(false);
    expect(hidden(hand, under, [0, 0, -1])).toBe(false);
  });

  it('lies on a card that stands too', () => {
    const s = shotOf(k, k.angles[0], 0, UNFRAMED, 520, 'upright'), stands = { mid: [mid[0], mid[1], k.h / 2] as V3, x: [k.w / 2, 0, 0] as V3, y: [0, 0, k.h / 2] as V3, n: [0, 1, 0] as V3 };
    const c = cast(stands, 0.5, sized(personOf(k, s.camera, true), s.camera.eye, sizeFor(0.5)), s.camera);
    expect(c.covered).toBeGreaterThan(0);
  });

  // (the owner, 26 Dec: "the shadow is too large")
  it('is smaller than a real phone throws until it is asked for life size, and stays out of the picture', () => {
    expect(sizeFor(1)).toBe(1);
    expect(sizeFor(0.5)).toBeCloseTo(0.7, 6);
    const upright = true;
    for (const a of k.angles) {
      const s = shotOf(k, a, 0), who = personOf(k, s.camera, upright), small = sized(who, s.camera.eye, sizeFor(0.5));
      expect(Math.hypot(...small.slabs[0].y)).toBeCloseTo(0.7 * Math.hypot(...who.slabs[0].y), 4);
      const behind = (p: typeof who) => Math.min(...p.lofts.flatMap((l) => l.rings.map((r) => dot(r.c.map((v, i) => s.camera.eye[i] - v), s.camera.forward))));
      expect(Math.sign(behind(small))).toBe(Math.sign(behind(who)));
    }
  });

  // (gaps between fingers and phone let light through: the shadow of two hands had two eyes)
  it('lets no light through between the hand and the phone', () => {
    const tilt = Math.PI / 3, eye: V3 = [0, 330 * Math.cos(tilt), 330 * Math.sin(tilt)], N = 160, MM = 3;
    for (const upright of [true, false]) for (const high of [45, 60, 74]) {
      const camera: RtCamera = { eye, forward: [0, -Math.cos(tilt), -Math.sin(tilt)], right: [0.36, 0, 0], down: [0, 0.36 * Math.sin(tilt), -0.36 * Math.cos(tilt)] };
      const p = pose({ camera, upright, card: { mid: [0, 0, 0], reach: 90 }, id: 'p_test' }), h = (high * Math.PI) / 180;
      // the shadow on the table, on a net of 3 mm round the middle of what is held
      const flat = (q: ArrayLike<number>, i = 0): [number, number] => [q[i], q[i + 1] - (q[i + 2] * Math.cos(h)) / Math.sin(h)], mid = flat(p.slabs[0].c), dark = new Uint8Array(N * N);
      for (const { positions: q, indices } of meshOf(p, 24).put([], 0, 0, 0, 0)) for (let k = 0; k < indices.length; k += 3) {
        const [a, b, c] = [0, 1, 2].map((n) => flat(q, 3 * indices[k + n]).map((v, m) => (v - mid[m]) / MM + N / 2)), size = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(size) < 1e-9) continue;
        for (let y = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))); y <= Math.min(N - 1, Math.max(a[1], b[1], c[1])); y++) for (let x = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))); x <= Math.min(N - 1, Math.max(a[0], b[0], c[0])); x++) {
          const u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / size, v = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / size;
          if (u >= 0 && v >= 0 && u + v <= 1) dark[y * N + x] = 1;
        }
      }
      // all light that is reached from the edge of the net; what is left is a hole
      const todo: number[] = [];
      for (let i = 0; i < N; i++) todo.push(i, (N - 1) * N + i, i * N, i * N + N - 1);
      while (todo.length) {
        const i = todo.pop()!;
        if (dark[i]) continue;
        dark[i] = 2;
        if (i % N) todo.push(i - 1);
        if (i % N < N - 1) todo.push(i + 1);
        if (i >= N) todo.push(i - N);
        if (i < N * (N - 1)) todo.push(i + N);
      }
      expect(dark.filter((v) => !v).length * MM * MM, `${upright ? 'upright' : 'on its side'}, light from ${high} degrees: holes, mm2`).toBeLessThan(90);
    }
  });
});
