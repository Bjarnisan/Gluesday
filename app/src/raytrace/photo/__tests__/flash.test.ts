/** The flash of a photo (flash.ts, RND-278), in numbers, beside a real phone's (Galaxy S25, measured 2 Jan 2027). */
import { describe, expect, it } from 'vitest';
import { resolveCapture } from '../../../model/capture';
import { createProject } from '../../../model/factory';
import { presetLighting } from '../../../model/scene';
import { computeLight } from '../../../render/light';
import { luminance, type RtCamera, type V3 } from '../../scene';
import { addFlash, brightest, FLASH, hasFlash, inSight, led, ofFlash, ofLamps, roomShare, spotsOn } from '../flash';
import { placeLamps, SHAPE } from '../light';
import { nightOf } from '../casual';
import { traceWgsl } from '../../shaders';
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

  it('is a lamp of its own in the shader: with no flash the first lamp is asked as before, and nothing is multiplied', () => {
    const t = traceWgsl('photo');
    expect(SHAPE.flash).toBeLessThan(0);
    expect(t).toContain('return scn.lights[u32(max(0.0, -scn.lights[0].p2))];');
    expect(t).toContain('select(1.0, pow(max(c, 1e-3), beam - 1.0), beam > 0.0)');
    expect(t.match(/beamed\(/g)).toHaveLength(3);
  });
});
