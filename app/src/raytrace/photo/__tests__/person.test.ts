/** Whoever takes the photo: wherever the camera goes they hold it, their arms reach, nothing of them is in the picture or before the lens, and their shadow lies where it is asked to. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../../model/factory';
import { computeLight } from '../../../render/light';
import { presetLighting } from '../../../model/scene';
import type { RtCamera, V3 } from '../../scene';
import { wrongWith, LIMITS, limited, UNFRAMED, type Framing } from '../framing';
import { placeLamps } from '../light';
import { seenOf } from '../places/shade';
import { lying } from '../places/shadow';
import { cast, covered, inTheWay, MOST_COVERED } from '../person/cast';
import { bend, meshOf, pose, REACH, type Held, type Person } from '../person/pose';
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

const HELD: Held[] = ['phone', 'compact'];
const personOf = (k: Case, camera: RtCamera, held: Held, upright: boolean, whole: boolean, id = 'p_test'): Person =>
  pose({ camera, held, upright, whole, card: { mid: [k.w / 2, k.h / 2, k.top], reach: Math.hypot(k.w, k.h) / 2 }, id });

/** The ends of what one can ask for, and far corners of all of it, as far as the limits let it. */
function framings(k: Case, a: Case['angles'][number]): Framing[] {
  const ok = (f: Framing): boolean => { const s = shotOf(k, a, 0, f); return !wrongWith(s.camera, s.ground); };
  const tries: Framing[] = (['turn', 'high', 'near', 'x', 'y', 'roll'] as const).flatMap((n) => LIMITS[n].map((v) => ({ ...UNFRAMED, [n]: v })));
  for (let i = 0; i < 8; i++) tries.push({ turn: LIMITS.turn[i & 1], high: LIMITS.high[(i >> 1) & 1], near: LIMITS.near[(i >> 2) & 1], roll: 0, x: 0.3, y: -0.3 });
  return [UNFRAMED, ...tries.map((t) => limited(UNFRAMED, t, ok))];
}

describe('whoever takes the photo', () => {
  it('is never in the picture and never before the lens, from any ready view or any framing, with any camera', () => {
    let checked = 0;
    for (const k of cardsFor()) for (const a of k.angles) for (const [n, f] of framings(k, a).entries()) {
      const shape = SHAPES[n % SHAPES.length], s = shotOf(k, a, n % 3, f, 520, shape);
      for (const held of n % 4 ? [HELD[0]] : HELD) {
        const got = inPicture(personOf(k, s.camera, held, s.size.height > s.size.width, true), s.camera);
        expect(got, `${k.name} ${a.id} ${held} ${shape} ${JSON.stringify(f)}`).toEqual({ seen: 0, lens: 0 });
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(300);
  });

  it('holds the camera wherever it is: the arms reach, the elbows bend and stay over the table, the head is behind the camera', () => {
    let longest = 0;
    for (const k of cardsFor()) for (const a of k.angles) for (const [n, f] of framings(k, a).entries()) {
      const s = shotOf(k, a, 0, f), held = HELD[n % HELD.length], p = personOf(k, s.camera, held, s.size.height > s.size.width, true);
      for (const i of [0, 1] as const) {
        const far = dist(p.shoulders[i], p.wrists[i]);
        longest = Math.max(longest, far);
        expect(far, `${k.name} ${a.id} ${held} ${JSON.stringify(f)}`).toBeLessThanOrEqual(REACH + 1);
        expect(dist(p.shoulders[i], p.elbows[i])).toBeCloseTo(310, 0);
        expect(dist(p.elbows[i], p.wrists[i])).toBeLessThan(330);
        // (a hand a little below the edge of the table is under it; an elbow is not put through the card)
        expect(Math.hypot(p.elbows[i][0] - k.w / 2, p.elbows[i][1] - k.h / 2) > Math.min(k.w, k.h) / 2 || p.elbows[i][2] > k.top + 20).toBe(true);
      }
      // the wrists are near the camera
      for (const w of p.wrists) expect(dist(w, s.camera.eye)).toBeLessThan(320);
      expect(dot(p.head!.map((v, i) => v - s.camera.eye[i]), s.camera.forward)).toBeLessThan(-60);
    }
    console.log(`arms: at most ${longest.toFixed(0)} mm from shoulder to wrist of ${REACH.toFixed(0)}`);
  });

  it('nothing of them goes into the card', () => {
    for (const k of cardsFor()) for (const a of k.angles) for (const f of framings(k, a)) {
      const s = shotOf(k, a, 0, f), p = personOf(k, s.camera, 'phone', s.size.height > s.size.width, true);
      for (const m of meshOf(p, 12).put([], 0, 0, 0, 0)) for (let i = 0; i < m.positions.length; i += 3) {
        const [x, y, z] = [m.positions[i], m.positions[i + 1], m.positions[i + 2]];
        if (!k.body) expect(x > 0 && x < k.w && y > 0 && y < k.h && z < k.top + 12 && z > -4, `${k.name} ${a.id} ${JSON.stringify(f)}`).toBe(false);
      }
    }
  });

  it('camera and hands is only that; a whole person has a head, and each has their own skin and sleeves', () => {
    const k = cardsFor()[0], s = shotOf(k, k.angles[0], 0), hands = personOf(k, s.camera, 'phone', true, false), whole = personOf(k, s.camera, 'phone', true, true);
    expect(hands.lofts.some((l) => l.name === 'head')).toBe(false);
    expect(hands.head).toBeNull();
    for (const n of ['head', 'neck', 'chest', 'hair', 'left finger 4', 'right finger 0']) expect(whole.lofts.some((l) => l.name === n), n).toBe(true);
    const skins = new Set(Array.from({ length: 30 }, (_, i) => personOf(k, s.camera, 'phone', true, false, `card ${i}`).lofts[0].look.color.join()));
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
  const lampsFor = (id: string) => {
    const project = createProject();
    project.lighting = presetLighting(id);
    return placeLamps(computeLight(project, { cardThickMm: 0.3 }).rig!, mid, { high: 0.3, loss: 0.6, hard: 0.5, room: 0.22 });
  };

  it('lies on the card as much as is asked for, and the card keeps its light where nobody is in the way', () => {
    for (const id of ['daylight-window', 'christmas-evening', 'studio', 'candlelight']) for (const [i, whole] of [false, true].entries()) for (const a of k.angles) {
      const s = shotOf(k, a, i), who = personOf(k, s.camera, 'phone', true, whole), got: number[] = [];
      for (const amount of [0, 0.25, 0.5, 1]) {
        const lamps = lampsFor(id), before = seenOf(lamps.lamps[0], mid, [], face.n, 24) * lamps.lamps[0].radiance[0], was = lamps.lamps.length;
        const c = cast(lamps, face, amount, who);
        const lamp = lamps.lamps[0];
        got.push(covered(face, lamp.center, lamp.u, lamp.v, inTheWay(who)));
        expect(c.covered).toBeCloseTo(got[got.length - 1], 6);
        expect(lamps.lamps.length).toBe(was);
        expect((seenOf(lamp, mid, [], face.n, 24) * lamp.radiance[0]) / before, `${id} light`).toBeCloseTo(1, 1);
      }
      const why = `${id} ${a.id} ${whole ? 'whole' : 'hands'} ${got.map((x) => x.toFixed(2)).join(' ')}`;
      expect(got[0], why).toBeLessThan(0.04);
      expect(got[2], why).toBeGreaterThan(0.1);
      expect(got[2], why).toBeLessThan(0.45);
      expect(got[3], why).toBeGreaterThanOrEqual(got[2] - 0.03);
      expect(got[3], why).toBeLessThanOrEqual(MOST_COVERED + 0.13);
    }
  });

  // (the two gaps between fingers and phone let light through: the shadow had two eyes)
  it('lets no light through between the hands and what they hold', () => {
    const tilt = Math.PI / 3, eye: V3 = [0, 330 * Math.cos(tilt), 330 * Math.sin(tilt)], N = 160, MM = 3;
    for (const [held, upright] of [['phone', true], ['phone', false], ['compact', false]] as const) for (const high of [45, 60, 74]) {
      const camera: RtCamera = { eye, forward: [0, -Math.cos(tilt), -Math.sin(tilt)], right: [0.36, 0, 0], down: [0, 0.36 * Math.sin(tilt), -0.36 * Math.cos(tilt)] };
      const p = pose({ camera, held, upright, whole: false, card: { mid: [0, 0, 0], reach: 90 }, id: 'p_test' }), h = (high * Math.PI) / 180;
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
      expect(dark.filter((v) => !v).length * MM * MM, `${held} ${upright ? 'upright' : 'on its side'}, light from ${high} degrees: holes, mm2`).toBeLessThan(90);
    }
  });
});
