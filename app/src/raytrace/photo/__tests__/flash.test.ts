/** The flash of a photo (flash.ts, RND-278), in numbers, beside a real phone's (Galaxy S25, measured 2 Jan 2027). */
import { describe, expect, it } from 'vitest';
import { resolveCapture } from '../../../model/capture';
import { createProject } from '../../../model/factory';
import { presetLighting } from '../../../model/scene';
import { computeLight } from '../../../render/light';
import { luminance, type RtCamera, type V3 } from '../../scene';
import { addFlash, brightest, FLASH, hasFlash, inSight, leaned, led, ofFlash, ofLamps, roomShare, spotsOn } from '../flash';
import { placeLamps, SHAPE } from '../light';
import { casual, nightOf } from '../casual';
import { traceWgsl } from '../../shaders';
import { aim } from '../camera';
import { shotOf, cardsFor } from './shots';

/** That phone's lens: 24 mm on full frame, 3 to 4; so near, with a little less in the picture. */
const LENS = 0.85, LONG = 0.721 * LENS, SHORT = 0.541 * LENS;
/** Held upright over a flat sheet, `far` mm from where it looks at, leaning `tilt` degrees towards `way` (degrees, 0 = its right edge nearer to the sheet, 90 = its lower edge). */
function held(far: number, tilt: number, way: number): RtCamera {
  const t = (tilt * Math.PI) / 180, w = (way * Math.PI) / 180, out: V3 = [Math.sin(t) * Math.cos(w), Math.sin(t) * Math.sin(w), Math.cos(t)];
  // (turned about a line in the sheet, so that the picture is not turned in itself)
  const turn = (v: V3): V3 => { const a: V3 = [-Math.sin(w), Math.cos(w), 0], c = Math.cos(t), s = Math.sin(t), d = v[0] * a[0] + v[1] * a[1], x: V3 = [a[1] * v[2] - a[2] * v[1], a[2] * v[0] - a[0] * v[2], a[0] * v[1] - a[1] * v[0]]; return v.map((q, i) => q * c + x[i] * s + a[i] * d * (1 - c)) as V3; };
  return { eye: out.map((x) => x * far) as V3, forward: out.map((x) => -x) as V3, right: turn([1, 0, 0]).map((x) => x * SHORT) as V3, down: turn([0, 1, 0]).map((x) => x * LONG) as V3 };
}
/** What a white sheet shows at a place of the picture, -1..1 each way. */
function at(c: RtCamera, x: number, y: number): number {
  const d = c.forward.map((f, i) => f + x * c.right[i] + y * c.down[i]) as V3, k = -c.eye[2] / d[2];
  return ofFlash(led(c, true), [c.eye[0] + k * d[0], c.eye[1] + k * d[1], 0]);
}
function look(c: RtCamera): { most: number; where: [number, number]; corners: number[]; middle: number } {
  let most = 0, where: [number, number] = [0, 0];
  for (let i = 0; i <= 60; i++) for (let j = 0; j <= 60; j++) { const v = at(c, i / 30 - 1, j / 30 - 1); if (v > most) { most = v; where = [i / 60, j / 60]; } }
  return { most, where, corners: [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => (100 * at(c, x, y)) / most), middle: (100 * at(c, 0, 0)) / most };
}
describe('the light beside the lens', () => {
  it('falls on a bare wall as the one of a real phone does: both tables of corners, top left, top right, bottom left, bottom right', () => {
    for (const [far, tilt, way, real] of [[345, 14, 10, [33, 62, 33, 60]], [307, 30, 190, [73, 16, 41, 10]]] as const) {
      const { corners } = look(held(far, tilt, way));
      corners.forEach((v, i) => expect(Math.abs(v - real[i]), `${far} mm, corner ${i}: ${v.toFixed(0)}`).toBeLessThan(8));
    }
  });

  it('throws the shadow of a piece to the right and down, 7 to 12 % as wide as the piece is high; on its side the phone is turned to the left', () => {
    for (const far of [200, 345]) {
      const c = held(far, 0, 0), l = led(c, true), k = 1 / (l.center[2] - 1), right = -(l.center[0] - c.eye[0]) * k, down = -(l.center[1] - c.eye[1]) * k;
      expect(right).toBeGreaterThan(0);
      expect(down).toBeGreaterThan(0);
      expect(Math.hypot(right, down)).toBeGreaterThan(0.065);
      expect(Math.hypot(right, down)).toBeLessThan(0.125);
    }
    const c = held(300, 0, 0), l = led(c, false);
    expect(l.center[0] - c.eye[0]).toBeCloseTo(-FLASH.above);
    expect(l.center[1] - c.eye[1]).toBeCloseTo(FLASH.beside);
  });
});

describe('the flash in a photo', () => {
  const project = (flash: boolean, preset = 'daylight-window') => { const p = createProject(), c = resolveCapture(p.finish); return { ...p, lighting: presetLighting(preset), finish: { ...p.finish, capture: { ...c, mode: 'phone' as const, phone: { ...c.phone, flash } } } }; };
  const MID: V3 = [63, 88, 0.3], rig = (p: ReturnType<typeof project>) => computeLight(p, { cardThickMm: 0.3 }).rig!;

  it('takes the place of the flash of a camera look, and the light of the room is not less for it', () => {
    expect([hasFlash(project(true)), hasFlash(project(false)), hasFlash(createProject())]).toEqual([true, false, false]);
    const on = placeLamps(rig(project(true)), MID), off = placeLamps(rig(project(false)), MID);
    expect(on.lamps.some((l) => l.flash)).toBe(false);
    expect(on.lamps).toHaveLength(off.lamps.length);
    const sum = on.lamps.reduce((a, l) => a + luminance(l.radiance) * ofOne(l), 0);
    expect(sum).toBeCloseTo(on.white, 1);
    expect(on.white).toBeGreaterThan(0.5);
  });
  const ofOne = (l: Parameters<typeof ofFlash>[0]): number => luminance(ofLamps({ lamps: [{ ...l, radiance: [1, 1, 1] }], suns: [] } as unknown as Parameters<typeof ofLamps>[0], MID, [0, 0, 1]));

  it('leaves the room 3 % by a candle and 15 % by a window, and is nearly white: more red and blue than green', () => {
    expect(roomShare(nightOf('window'))).toBeCloseTo(0.15);
    expect(roomShare(nightOf('candle'))).toBeCloseTo(0.03);
    expect(roomShare(nightOf('lamp'))).toBeLessThan(0.09);
    for (const k of cardsFor().filter((c) => !c.body)) for (const a of k.angles) {
      const { camera, size } = shotOf(k, a, 0), lamps = placeLamps(rig(project(false)), MID), upright = size.height >= size.width, room: V3 = [0.9, 1, 1.1], more: V3 = [1.1, 1, 0.9];
      const spot = brightest(camera, upright, spotsOn([k.w / 2, k.h / 2, k.top], [0, 0, 1], k.w, k.h)), had = lamps.lamps.length, all = addFlash(lamps, camera, upright, spot, room, more, 0.1), l = lamps.lamps[had], f = ofFlash(l, ...spot);
      const seen = l.radiance.map((x, c) => x * f * more[c]);
      expect(luminance(seen as V3) / all, `${k.name}, ${a.id}`).toBeCloseTo(0.9);
      expect(luminance(room.map((x, c) => x * more[c]) as V3) / all).toBeCloseTo(0.1);
      expect(seen[0] / seen[2]).toBeCloseTo(FLASH.white[0] / FLASH.white[2]);
      // (and nowhere in sight is there more of it on the card)
      for (const s of spotsOn([k.w / 2, k.h / 2, k.top], [0, 0, 1], k.w, k.h, 5)) if (inSight(camera, s)) expect(ofFlash(l, ...s), `${k.name}, ${a.id}`).toBeLessThan(1.02 * f);
    }
  });

  it('on a page that stands goes by the page and not by the table', () => {
    const page = spotsOn([50, 20, 70], [0, 1, 0], 100, 140);
    expect(page).toHaveLength(49);
    for (const [[x, y, z]] of page) { expect(y).toBeCloseTo(20); expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(100); expect(z).toBeGreaterThan(0); expect(z).toBeLessThan(140); }
  });

  it('has the phone lean a few degrees, another way for each shot, with the card where it is in the picture', () => {
    const angle = (a: V3, b: V3): number => (Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180) / Math.PI;
    for (const k of cardsFor()) for (const a of k.angles) {
      const leans = Array.from({ length: 12 }, (_, n) => leaned(a, 'p_one', n));
      if (a.at) { expect(leans[3]).toBe(a); continue; }
      const aspect = 0.75, camera = (x: typeof a) => aim(x, k.w, k.h, k.top, aspect, -1, k.body), was = camera(a);
      const box = (c: RtCamera): number[] => { const at = (k.body?.points ?? [[0, 0, k.top], [k.w, 0, k.top], [0, k.h, k.top], [k.w, k.h, k.top]] as V3[]).map((p) => { const d = p.map((v, i) => v - c.eye[i]), on = (v: V3): number => d[0] * v[0] + d[1] * v[1] + d[2] * v[2], f = on(c.forward); return [on(c.right) / f / (c.right[0] ** 2 + c.right[1] ** 2 + c.right[2] ** 2), on(c.down) / f / (c.down[0] ** 2 + c.down[1] ** 2 + c.down[2] ** 2)]; }); return [0, 1].flatMap((i) => [Math.min(...at.map((q) => q[i])) + Math.max(...at.map((q) => q[i])), Math.max(...at.map((q) => Math.abs(q[i])))]); };
      const off = leans.map((l) => angle(camera(l).forward, was.forward)), before = box(was);
      expect(Math.max(...off), `${k.name}, ${a.id}`).toBeLessThan(7);
      expect(Math.max(...off)).toBeGreaterThan(3);
      expect(new Set(off.map((v) => v.toFixed(3))).size).toBe(12);
      for (const l of leans) { const now = box(camera(l)); expect(Math.hypot(now[0] - before[0], now[2] - before[2])).toBeLessThan(0.02); expect(Math.max(now[1], now[3])).toBeCloseTo(Math.max(before[1], before[3]), 1); }
      // (from low down never lower)
      if (a.tilt > 45) for (const l of leans) expect(l.lean![1]).toBeLessThanOrEqual(0);
    }
  });

  it('from above is taken with the wide lens of the phone: the card as large as before, and the corners of the table well darker', () => {
    const all: number[] = [];
    for (const k of cardsFor().filter((c) => !c.body)) for (let n = 0; n < 8; n++) {
      const a = k.angles.find((x) => x.id === 'above')!, { camera: was } = shotOf(k, a, n), aspect = k.w > k.h ? 4 / 3 : 3 / 4;
      const held = casual(a, 'p_test', n, { w: k.w, h: k.h, aspect, words: [], lightX: -1 }), c = aim(leaned(held, 'p_test', n), k.w, k.h, k.top, aspect, -1), far = Math.hypot(...c.eye.map((x, i) => x - c.lens!.at[i]));
      const light = (x: number, y: number): number => { const d = c.forward.map((f, i) => f + x * c.right[i] + y * c.down[i]) as V3, q = (k.top - c.eye[2]) / d[2]; return ofFlash(led(c, aspect < 1), [c.eye[0] + q * d[0], c.eye[1] + q * d[1], k.top]); };
      let most = 0;
      for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) most = Math.max(most, light(i / 10, j / 10));
      const corners = [light(-1, -1), light(1, -1), light(-1, 1), light(1, 1)].map((v) => v / most);
      const name = `${k.name}, shot ${n}`, tall = (x: RtCamera): number => { const at = ([[0, 0], [k.w, 0], [0, k.h], [k.w, k.h]] as const).map(([x0, y0]) => { const d = [x0 - x.eye[0], y0 - x.eye[1], k.top - x.eye[2]], on = (v: V3): number => d[0] * v[0] + d[1] * v[1] + d[2] * v[2]; return on(x.down) / on(x.forward) / (x.down[0] ** 2 + x.down[1] ** 2 + x.down[2] ** 2); }); return Math.max(...at) - Math.min(...at); };
      expect(far, name).toBeGreaterThan(FLASH.nearest - 4);
      expect(far, name).toBeLessThan(Math.hypot(...was.eye.map((x, i) => x - was.lens!.at[i])));
      expect(Math.abs(tall(c) / tall(was) - 1), name).toBeLessThan(0.12);
      for (const v of corners) { expect(v, name).toBeGreaterThan(0.1); expect(v, name).toBeLessThan(0.75); }
      all.push(...corners);
    }
    // (a real phone's over a table: 0.19, 0.41, 0.65 and 0.32 of its brightest place, 0.39 on average)
    expect(all.reduce((x, y) => x + y, 0) / all.length).toBeGreaterThan(0.33);
    expect(all.reduce((x, y) => x + y, 0) / all.length).toBeLessThan(0.45);
  });

  it('is a lamp of its own in the shader: with no flash the first lamp is asked as before, and nothing is multiplied', () => {
    const t = traceWgsl('photo');
    expect(SHAPE.flash).toBeLessThan(0);
    expect(t).toContain('return scn.lights[u32(max(0.0, -scn.lights[0].p2))];');
    expect(t).toContain('select(1.0, pow(max(c, 1e-3), beam - 1.0), beam > 0.0)');
    // (fur, and the wire in it, in every photo and not only beside cotton wool)
    expect(traceWgsl('photo', new Set())).toContain('furLets = FUR_LETS * straight');
    expect(t.match(/beamed\(/g)).toHaveLength(3);
  });
});
