/** Whoever takes the photo: wherever the camera goes they hold it, their arms reach, nothing of them is in the picture or before the lens, and their shadow lies where it is asked to. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../../model/factory';
import { computeLight } from '../../../render/light';
import { presetLighting } from '../../../model/scene';
import type { RtCamera, V3 } from '../../scene';
import { wrongWith, LIMITS, limited, UNFRAMED, type Framing } from '../framing';
import { placeLamps } from '../light';
import { lying } from '../places/shadow';
import { cast, covered, inTheWay, litOf, MOST_COVERED, softOf } from '../person/cast';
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
  it('is never in the picture and never before the lens, from any ready view or any framing, with any camera', () => {
    let checked = 0;
    for (const k of cardsFor()) for (const a of k.angles) for (const [n, f] of framings(k, a).entries()) {
      const shape = SHAPES[n % SHAPES.length], s = shotOf(k, a, n % 3, f, 520, shape);
      const got = inPicture(personOf(k, s.camera, s.size.height > s.size.width), s.camera);
      expect(got, `${k.name} ${a.id} ${shape} ${JSON.stringify(f)}`).toEqual({ seen: 0, lens: 0 });
      checked++;
    }
    expect(checked).toBeGreaterThan(300);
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

  it('nothing of them goes into the card', () => {
    for (const k of cardsFor()) for (const a of k.angles) for (const f of framings(k, a)) {
      const s = shotOf(k, a, 0, f), p = personOf(k, s.camera, s.size.height > s.size.width);
      for (const m of meshOf(p, 12).put([], 0, 0, 0, 0)) for (let i = 0; i < m.positions.length; i += 3) {
        const [x, y, z] = [m.positions[i], m.positions[i + 1], m.positions[i + 2]];
        if (!k.body) expect(x > 0 && x < k.w && y > 0 && y < k.h && z < k.top + 12 && z > -4, `${k.name} ${a.id} ${JSON.stringify(f)}`).toBe(false);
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

/** What a white sheet at `at` gets of all the lamps, past what is in the way. */
const lightAt = (lamps: ReturnType<typeof placeLamps>, at: V3, by: ReturnType<typeof inTheWay> = []): number => lamps.lamps.reduce((s, l) => s + litOf(l, at, [0, 0, 1], by) * l.radiance[0], 0);

describe('the shadow of whoever takes it', () => {
  const k = cardsFor()[0], mid: V3 = [k.w / 2, k.h / 2, k.top], face = lying(k.w, k.h, mid);
  const lampsFor = (id: string) => {
    const project = createProject();
    project.lighting = presetLighting(id);
    return placeLamps(computeLight(project, { cardThickMm: 0.3 }).rig!, mid, { high: 0.3, loss: 0.6, hard: 0.5, room: 0.22 });
  };

  it('lies on the card as much as is asked for, and the card keeps its light where nobody is in the way', () => {
    for (const id of ['daylight-window', 'christmas-evening', 'studio', 'candlelight']) for (const upright of [true, false]) for (const a of k.angles) {
      const s = shotOf(k, a, upright ? 0 : 1, UNFRAMED, 520, upright ? 'upright' : 'lying'), who = personOf(k, s.camera, upright), got: number[] = [];
      for (const amount of [0, 0.25, 0.5, 1]) {
        const lamps = lampsFor(id), before = lightAt(lamps, mid), was = lamps.lamps.length;
        const c = cast(lamps, face, amount, who);
        // (the part of the main light that the hand hides is one lamp more, the last one; with no shadow asked for nothing changes)
        const lamp = lamps.lamps[lamps.lamps.length - 1];
        got.push(amount > 0 ? covered(face, lamp.center, lamp.u, lamp.v, inTheWay(who)) : 0);
        expect(c.covered).toBeCloseTo(got[got.length - 1], 6);
        expect(lamps.lamps.length).toBe(amount > 0 ? was + 1 : was);
        expect(lightAt(lamps, mid) / before, `${id} light`).toBeCloseTo(1, 1);
      }
      const why = `${id} ${a.id} ${upright ? 'upright' : 'lying'} ${got.map((x) => x.toFixed(2)).join(' ')}`;
      expect(got[0], why).toBeLessThan(0.04);
      expect(got[2], why).toBeGreaterThan(0.1);
      expect(got[2], why).toBeLessThan(0.45);
      expect(got[3], why).toBeGreaterThanOrEqual(got[2] - 0.03);
      expect(got[3], why).toBeLessThanOrEqual(MOST_COVERED + 0.13);
    }
  });

  // (the owner, 26 Dec: "can you make the shadow softer?")
  it('is as soft as asked for with every light, never deep, and the card keeps its light', () => {
    for (const id of ['daylight-window', 'christmas-evening', 'studio', 'candlelight']) for (const a of k.angles) for (const softness of [0, 0.5, 1]) {
      const lamps = lampsFor(id), was = structuredClone(lamps.lamps), before = lightAt(lamps, mid), n = lamps.lamps.length;
      cast(lamps, face, 0.5, personOf(k, shotOf(k, a, 0).camera, true), null, undefined, softness);
      const l = lamps.lamps[n];
      // (the lamps of the shot stay where and as large as they were)
      expect(lamps.lamps.slice(0, n).map((x) => [x.center, x.u, x.v]), id).toEqual(was.map((x) => [x.center, x.u, x.v]));
      const { half, take } = softOf(softness);
      expect((Math.atan(Math.hypot(...l.u) / dist(l.center, mid)) * 180) / Math.PI, `${id} ${a.id}`).toBeCloseTo(half, 1);
      expect(lamps.lamps.length).toBe(n + 1);
      expect(lightAt(lamps, mid) / before, `${id} ${a.id} light`).toBeCloseTo(1, 1);
      // (the owner likes it weak: "visible, but not distracting")
      expect(take).toBeLessThanOrEqual(0.2);
    }
    expect(softOf(1).half).toBeGreaterThan(softOf(0.5).half);
    // how strong it is, is asked for by itself
    expect(softOf(1).take).toBe(softOf(0.5).take);
    for (const [weak, strong] of [[0, 0.25], [0.25, 0.5], [0.5, 0.75], [0.75, 1]]) {
      expect(softOf(0.5, strong).take).toBeGreaterThan(softOf(0.5, weak).take);
      expect(softOf(0.5, strong).half).toBe(softOf(0.5, weak).half);
    }
  });

  // (the owner, 31 Dec: "I only want a faint shadow option as a harsh shadow doesn't make sense")
  it('is faint at every setting: the darkest spot of the card keeps most of its light, more at the weak end, and it is there to see', () => {
    for (const id of ['daylight-window', 'christmas-evening', 'studio', 'candlelight']) {
      const s = shotOf(k, k.angles[0], 0, UNFRAMED, 520, 'upright'), who = sized(personOf(k, s.camera, true), s.camera.eye, sizeFor(0.5)), by = inTheWay(who);
      for (const softness of [0, 0.5, 1]) {
        const kept = [0, 0.5, 1].map((strength) => {
          const lamps = lampsFor(id);
          cast(lamps, face, 0.125, who, null, s.camera, softness, strength);
          // (light that comes back from the room is in no way of the hand: room 0.22 of all)
          const room = (lightAt(lamps, mid) * lamps.room) / (1 - lamps.room);
          let least = 1;
          for (let i = 0; i < 9; i++) for (let j = 0; j < 13; j++) {
            const at: V3 = [k.w * (0.03 + (0.94 * i) / 8), k.h * (0.03 + (0.94 * j) / 12), k.top + 0.4];
            least = Math.min(least, (lightAt(lamps, at, by) + room) / (lightAt(lamps, at) + room));
          }
          return least;
        });
        const why = `${id} softness ${softness}: kept ${kept.map((x) => x.toFixed(2)).join(' ')}`;
        expect(kept[0], why).toBeGreaterThan(0.78);
        expect(kept[1], why).toBeGreaterThan(0.68);
        expect(kept[2], why).toBeGreaterThan(0.6);
        expect(kept[0], why).toBeGreaterThan(kept[2]);
        expect(kept[1], why).toBeLessThan(0.93);
      }
    }
  }, 120000);

  it('does not turn the table down beside a card that stands', () => {
    const up: V3 = [mid[0], mid[1], k.h / 2], stands = { mid: up, x: [k.w / 2, 0, 0] as V3, y: [0, 0, k.h / 2] as V3, n: [0, -1, 0] as V3 };
    for (const id of ['daylight-window', 'christmas-evening', 'studio', 'candlelight', 'warm-evening']) {
      const lamps = lampsFor(id), table: V3 = [mid[0], mid[1], 0.4], room = (lightAt(lamps, table) * lamps.room) / (1 - lamps.room), before = lightAt(lamps, table) + room;
      cast(lamps, stands, 0.125, personOf(k, shotOf(k, k.angles[0], 0).camera, true), null, undefined, 0.5, 1);
      const now = (lightAt(lamps, table) + room) / before;
      expect(now, id).toBeGreaterThan(0.89);
      expect(now, id).toBeLessThan(1.11);
    }
  });

  it('takes the photo from a little to the side rather than stand before the lamp', () => {
    const lamps = lampsFor('warm-evening'), who = personOf(k, shotOf(k, k.angles[0], 0).camera, true), by = inTheWay(who);
    const at: V3 = [mid[0], mid[1], 0.4];
    // (a lamp as far as can be behind the hand that holds the phone, seen from the middle of the card)
    const hand = who.slabs[0].c, far = 20, key = lamps.lamps[0], to: V3 = [mid[0] + (hand[0] - mid[0]) * far, mid[1] + (hand[1] - mid[1]) * far, hand[2] * far];
    key.center = to;
    key.dir = [(mid[0] - to[0]) / dist(to, mid), (mid[1] - to[1]) / dist(to, mid), (mid[2] - to[2]) / dist(to, mid)];
    const room = (lightAt(lamps, at) * lamps.room) / (1 - lamps.room), before = lightAt(lamps, at) + room;
    // (much of that lamp is behind the hand)
    expect(1 - lightAt(lamps, at, by) / lightAt(lamps, at)).toBeGreaterThan(0.2);
    cast(lamps, face, 0.125, who);
    expect(1 - lightAt(lamps, at, by) / lightAt(lamps, at)).toBeLessThan(0.2);
    expect((lightAt(lamps, at, by) + room) / before).toBeGreaterThan(0.75);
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
      const lit = (p: typeof who, amount: number) => { const lamps = lampsFor('daylight-window'); return cast(lamps, face, amount, p, null, s.camera).covered; };
      expect(lit(small, 0.5 * 0.7 ** 2), a.id).toBeLessThan(lit(who, 1));
      expect(lit(small, 0.5 * 0.7 ** 2), a.id).toBeLessThan(0.3);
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
