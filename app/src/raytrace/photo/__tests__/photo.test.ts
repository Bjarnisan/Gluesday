/** The parts of a photo that can be checked without a graphics card: light, camera, table, sizes. */
import { describe, expect, it } from 'vitest';
import { presetLighting } from '../../../model/scene';
import { createProject } from '../../../model/factory';
import { STYLES } from '../../../model/styles';
import { computeLight } from '../../../render/light';
import { luminance, type RtCamera, type RtScene, type V3 } from '../../scene';
import { PARAMS_BYTES, traceWgsl } from '../../shaders';
import { aim, ANGLES, anglesOf, type CardShot } from '../camera';
import { blackOf, PIVOT } from '../black';
import { casual, keepsWords, lensTint, lightOf, nightOf, ROOM_LEAST, whiteOf } from '../casual';
import { aboutTime, guessMs, pictureSize } from '../job';
import { aliasTable, FALL_OFF, FALL_OFF_OTHER, fallOff, flatOf, glow, intoTurn, keptWarmth, lowered, makeSky, placeLamps, ROOM_SHARE, SHAPE, shareOut, SKY_CELLS, skyFlat, turned, turnOf, usualRoomLight, whiteAt, windowHeight, withRoomLight } from '../light';
import { lightness, metered } from '../meter';
import { footprint, layTable, tiles, type Patch } from '../table';
import { PHOTO_PRESENT_WGSL } from '../wgsl';

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Where a point shows in the picture: -1..1 across and down. */
const seen = (c: RtCamera, p: V3): [number, number] => {
  const d: V3 = [p[0] - c.eye[0], p[1] - c.eye[1], p[2] - c.eye[2]], f = dot(d, c.forward);
  return [dot(d, c.right) / f / dot(c.right, c.right), dot(d, c.down) / f / dot(c.down, c.down)];
};
const rigOf = (id: string) => {
  const p = createProject();
  p.lighting = presetLighting(id);
  return computeLight(p, { cardThickMm: 0.3 }).rig!;
};

describe('the camera', () => {
  for (const [w, h] of [[148, 210], [210, 148], [120, 120], [105, 297]]) for (const a of ANGLES.filter((x) => !x.at)) it(`${a.name} shows all of a ${w} x ${h} card, large`, () => {
    for (const light of [-1, 1]) {
      const { width, height } = pictureSize(a, w, h, 1000), c = aim(a, w, h, 0.3, width / height, light);
      const at = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => seen(c, [x, y, 0.3])).flat().map(Math.abs);
      expect(Math.max(...at)).toBeLessThan(1.004);
      expect(Math.max(...at)).toBeGreaterThan(1 - 2 * a.margin - 0.01);
      expect(Math.abs(Math.hypot(...c.forward) - 1)).toBeLessThan(1e-9);
      expect(Math.abs(dot(c.right, c.down))).toBeLessThan(1e-9);
    }
  });
  it('only the card is cropped to its edges and has no blur', () => {
    const a = ANGLES.find((x) => x.id === 'card')!, { width, height } = pictureSize(a, 148, 210, 3000), c = aim(a, 148, 210, 0.3, width / height);
    expect(seen(c, [0, 0, 0.3]).map((x) => Math.round(x * 500) / 500)).toEqual([-1, -1]);
    expect(c.lens!.radius).toBe(0);
  });
  it('stands on the side the light comes from, never against it', () => {
    expect(aim(ANGLES[0], 148, 210, 0, 0.75, -1).eye[0]).toBeLessThan(74);
    expect(aim(ANGLES[0], 148, 210, 0, 0.75, 1).eye[0]).toBeGreaterThan(74);
  });
  it('the table reaches the corners of the picture', () => {
    const c = aim(ANGLES[0], 148, 210, 0.3, 0.75), r = footprint(c, [74, 105], 900);
    // cut into tiles that cover all of it once, each at least as fine as the picture shows it, in as much memory as is fair
    for (const a of ANGLES) {
      const camera = aim(a, 148, 210, 0.3, 0.75), half = footprint(camera, [74, 105], 900) + 5, t = tiles([{ camera, tall: 3000 }], [74, 105], half);
      expect(t.reduce((s, x) => s + x.rect[2] * x.rect[3], 0)).toBeCloseTo((2 * half) ** 2, 0);
      expect(t.reduce((s, x) => s + x.px ** 2, 0)).toBeLessThan(31e6);
      expect(t.length).toBeLessThan(120);
      for (const [u, v] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9], [0, 0.95]]) {
        const d = [0, 1, 2].map((k) => camera.forward[k] + u * camera.right[k] + v * camera.down[k]), k = -camera.eye[2] / d[2], x = camera.eye[0] + d[0] * k, y = camera.eye[1] + d[1] * k;
        const at = t.find((q) => x >= q.rect[0] && y >= q.rect[1] && x < q.rect[0] + q.rect[2] && y < q.rect[1] + q.rect[3])!;
        expect(at.px / at.rect[2]).toBeGreaterThan(3000 / (2 * Math.hypot(...camera.down) * k)); // (k: how deep the point lies)
      }
    }
    // the coarse table lies whole under them, and a tile shows just its own part of what was painted
    const tex = { width: 1, height: 1, data: new Uint8Array(4) }, patch = (tile: Patch['rect'], e: number): Patch => ({ colour: tex, skin: tex, tile, rect: [tile[0] - e, tile[1] - e, tile[2] + 2 * e, tile[3] + 2 * e] });
    const rt = { textures: [], materials: [{}], meshes: [{}] } as unknown as RtScene;
    layTable(rt, [patch([-100, -100, 200, 200], 0), patch([0, 0, 10, 10], 1)]);
    expect(rt.meshes[0].positions[2]).toBeLessThan(rt.meshes[1].positions[2]);
    expect(rt.meshes[1].uvs![0]).toBeCloseTo(1 / 12);
    expect(rt.meshes.map((m) => m.material)).toEqual([0, 1]);
    expect(r).toBeGreaterThan(105);
    expect(r).toBeLessThan(900);
  });
});

describe('held by hand', () => {
  const shots = (a: (typeof ANGLES)[number], w: number, h: number, id: string, words?: number[][]) =>
    Array.from({ length: 12 }, (_, n) => casual(a, id, n, { w, h, aspect: w > h ? 4 / 3 : 3 / 4, words }));
  it('every shot shows all of the card, off the middle and crooked, never two alike', () => {
    for (const [w, h] of [[127, 178], [210, 148], [105, 297]]) for (const a of ANGLES.filter((x) => !x.at && !x.clean)) for (const id of ['a', 'b7', 'card-3']) {
      const all = shots(a, w, h, id);
      for (const s of all) {
        const c = aim(s, w, h, 0.3, w > h ? 4 / 3 : 3 / 4), at = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => seen(c, [x, y, 0.3])).flat().map(Math.abs);
        expect(Math.max(...at)).toBeLessThan(0.985);
        expect(s.tilt).toBeLessThan(55);
      }
      for (let i = 1; i < all.length; i++) expect(Math.abs(all[i].yaw - all[i - 1].yaw) + Math.abs(all[i].tilt - all[i - 1].tilt)).toBeGreaterThan(4);
    }
  });
  it('the same card and number is the same shot, another card another one', () => {
    expect(shots(ANGLES[0], 127, 178, 'x')).toEqual(shots(ANGLES[0], 127, 178, 'x'));
    expect(shots(ANGLES[0], 127, 178, 'x')[0]).not.toEqual(shots(ANGLES[0], 127, 178, 'y')[0]);
  });
  it('close up cuts no word off', () => {
    const close = ANGLES.find((a) => a.at)!;
    for (const words of [[[12, 149, 115, 161]], [[8, 10, 119, 30], [20, 150, 100, 165]], [[10, 60, 117, 110]]]) for (const s of shots(close, 127, 178, 'words', words)) {
      expect(keepsWords(s, 127, 178, 0.75, words)).toBe(true);
    }
  });
  it('"Only the card" is held by nobody', () => {
    const a = ANGLES.find((x) => x.clean)!;
    expect(casual(a, 'x', 3, { w: 127, h: 178, aspect: 0.7 })).toBe(a);
  });
  // The owner approved these limits on 23 December 2026 ("Yes, widen the limit. Realism is number 1 priority"): in real photos the white of paper is as
  // often warm or bluish as white, and with 0.89 to 1.04 for blue and 0.98 to 1.05 for red ours was told apart by it. They are the outer edge, not the aim.
  it('white is never far off, and lamp light stays warm', () => {
    for (const w of [-1, 0, 1]) for (const g of [-1, 0, 1]) for (const night of [0, 1]) {
      const [r, gg, b] = whiteOf({ white: [w, g] }, night);
      expect(r / gg).toBeGreaterThan(0.94);
      expect(r / gg).toBeLessThan(1.08);
      expect(b / gg).toBeGreaterThan(0.7);
      expect(b / gg).toBeLessThan(night ? 1.05 : 1.15);
    }
    expect(nightOf('candle')).toBeGreaterThan(nightOf('window'));
    expect(nightOf(undefined)).toBe(0);
  });
});

describe('the lamps', () => {
  for (const id of ['daylight-window', 'christmas-evening', 'candlelight', 'kitchen-table', 'studio', 'snowy-day', 'cosy-fireside']) it(`${id}: a white sheet shows as much of them as the Light tab says`, () => {
    const mid: V3 = [74, 105, 0.3], p = placeLamps(rigOf(id), mid);
    const sum = p.lamps.reduce((s, l) => s + luminance(l.radiance) * flatOf(l, mid), 0) + p.suns.reduce((s, l) => s + luminance(l.color), 0);
    expect(p.lamps.length + p.suns.length).toBeGreaterThan(0);
    expect(sum).toBeCloseTo(p.white, 5);
    for (const l of p.lamps) expect(l.center[2] - Math.abs(l.v[2])).toBeGreaterThan(0); // no lamp reaches into the table
  });
  it('light falls off over the card, away from the window', () => {
    const p = placeLamps(rigOf('daylight-window'), [74, 105, 0.3]), k = p.lamps[0], s = Math.sign(k.center[0] - 74);
    const near = flatOf(k, [74 + s * 74, 105, 0.3]), far = flatOf(k, [74 - s * 74, 105, 0.3]);
    expect(near / far).toBeGreaterThan(1.05);
    expect(near / far).toBeLessThan(2);
  });
  it('the room may give more of the light, and white paper stays as light', () => {
    const mid: V3 = [74, 105, 0.3], sky = ROOM_SHARE / (1 - ROOM_SHARE), sum = (p: ReturnType<typeof placeLamps>): number => p.lamps.reduce((s, l) => s + luminance(l.radiance) * flatOf(l, mid), 0);
    for (const room of [0.1, 0.13, 0.4]) {
      const p = placeLamps(rigOf('daylight-window'), mid, { high: 1, loss: 1, room }), more = luminance(shareOut(p)), lamps = sum(p) / p.white;
      expect(sky / (lamps + sky)).toBeCloseTo(room, 6);
      expect((lamps + sky) * more).toBeCloseTo(1 + sky, 6);
    }
  });
  it('the camera knows what colour the light has on the card, whatever lamps there are', () => {
    for (const id of ['daylight-window', 'snowy-day', 'christmas-evening']) {
      const mid: V3 = [74, 105, 0.3], rig = rigOf(id), warm = keptWarmth(rig), p = placeLamps(rig, mid, { high: 1, loss: 1, tint: -1 });
      for (const l of p.lamps) l.radiance = l.radiance.map((x, c) => x * warm[c]) as V3; // (as RayRenderer.photo does)
      const white = whiteAt(p, mid, warm);
      expect(luminance(white)).toBeCloseTo(1, 6);
      if (id === 'christmas-evening') expect(white[0] / white[2]).toBeGreaterThan(1.3);
    }
  });
  it('window and room may change colours', () => {
    const mid: V3 = [74, 105, 0.3], sky = ROOM_SHARE / (1 - ROOM_SHARE);
    for (const shot of [{ tint: 1 }, { tint: -1.5 }, { tint: 0, room: 0.4 }]) {
      const p = placeLamps(rigOf('daylight-window'), mid, { high: 1, loss: 1, ...shot }), tint = p.shotTint, more = shareOut(p);
      const room = p.roomTint.map((x, c) => sky * x * more[c]); // (the room as the camera sees it)
      expect(room[2] / room[0]).toBeCloseTo(tint[2] / tint[0], 6);
    }
  });
  it('most shots miss white by little, a few by much', () => {
    const b = Array.from({ length: 400 }, (_, i) => whiteOf(casual(ANGLES[0], `c${i % 80}`, i % 5, { w: 127, h: 178, aspect: 0.75 }), 0)[2]).sort((x, y) => x - y);
    expect(b[300] - b[100]).toBeLessThan(0.16);
    expect(b[380] - b[20]).toBeGreaterThan(0.24);
  });
  it('bluish white is bluish, not lilac', () => {
    for (const g of [-1, 0, 1]) { const [r, gg] = whiteOf({ white: [-1, g] }, 0); expect(r / gg).toBeLessThan(0.98); }
  });
  it('the first shot of a card is never far off in brightness', () => {
    for (let i = 0; i < 60; i++) expect(casual(ANGLES[0], `c${i}`, 0, { w: 127, h: 178, aspect: 0.75 }).bright).toBeGreaterThan(0.74);
  });
  it('the lens shifts colours over the picture as over real sheets, and not in the middle', () => {
    const over = Array.from({ length: 200 }, (_, i) => { const [x, y, z] = lensTint(`c${i % 40}`, i % 5), at = (a: number, b: number): number => { const s = x * a + y * b + z * (a * a + b * b); return (1 + s) / (1 - s); }; const all = [at(-0.5, -0.6), at(0.5, -0.6), at(-0.5, 0.6), at(0.5, 0.6), at(0, 0)]; expect(all[4]).toBe(1); return Math.max(...all) / Math.min(...all) - 1; }).sort((a, b) => a - b);
    expect(over[199]).toBeLessThan(0.25);
    expect(over[100]).toBeGreaterThan(0.03);
    expect(over[100]).toBeLessThan(0.12);
  });
  it('the darkest thing in a picture comes out nearly black, and black paper keeps what it shows', () => {
    const picture = (dark: number, share = 0.01) => Uint8Array.from({ length: 40000 }, (_, i) => (i % 4 === 3 ? 255 : i < 40000 * share ? dark : 200));
    expect(blackOf(picture(4))).toBe(0);
    for (const [dark, most] of [[37, 19], [50, 26], [22, 12]]) {
      const y = dark / 255, b = blackOf(picture(dark)), out = 255 * (y - b * (1 - y / PIVOT) ** 2);
      expect(out).toBeLessThan(most);
      expect(out).toBeGreaterThan(5);
    }
    // (darker stays darker, also with the most it may do; and medium light is not touched)
    const most = blackOf(picture(90));
    expect(most).toBeLessThanOrEqual(0.35);
    for (let y = 0; y < PIVOT; y += 0.01) expect(y + 0.01 - most * Math.max(0, 1 - (y + 0.01) / PIVOT) ** 2).toBeGreaterThan(y - most * (1 - y / PIVOT) ** 2);
  });
  it('the meter: a white card comes out greyer, on a colourful one white stays white', () => {
    const sheet = (color: V3) => ({ textures: [], materials: [{ color, transmit: 0, thicknessMm: 0.3, roughness: 0.5, f0: 0.04, tooth: 0 }], meshes: [{ positions: new Float32Array([0, 0, 0, 127, 0, 0, 127, 178, 0, 0, 178, 0]), normals: new Float32Array(12), indices: new Uint32Array([0, 1, 2, 0, 2, 3]), material: 0 }] });
    const seen = (c: V3) => lightness(sheet(c), aim(ANGLES[2], 127, 178, 0, 0.75));
    expect(seen([0.85, 0.85, 0.85])).toBeCloseTo(0.85, 3);
    expect(metered(seen([0.85, 0.85, 0.85]))).toBeLessThan(0.62);
    expect(metered(seen([0.4, 0.05, 0.06]))).toBe(1);
  });
  it('the light goes round a standing card only when it was turned on purpose', () => {
    for (const az of [90, 120, 165]) expect(turnOf(az)).toBeCloseTo(0);
    expect(Math.abs(turnOf(300))).toBeCloseTo((130 * Math.PI) / 180);
    const mid: V3 = [74, 105, 0], a = placeLamps(rigOf('daylight-window'), mid), b = turned(placeLamps(rigOf('daylight-window'), mid), mid, 1);
    expect(flatOf(b.lamps[0], mid)).toBeCloseTo(flatOf(a.lamps[0], mid), 9);
    expect(b.lamps[0].center).not.toEqual(a.lamps[0].center);
  });
  it('looking into a card, no shot has the lamp behind a page', () => {
    const lit = anglesOf({ pose: 'standing', angle: 1.2 } as CardShot).find((a) => a.lit)!.lit!;
    for (let n = 0; n < 60; n++) {
      const at = lit - (intoTurn(lightOf('card', n, 218, true)) * 180) / Math.PI;
      expect(at).toBeGreaterThan(105);
      expect(at).toBeLessThan(155);
    }
  });
  it('looking into a card, the first shot and most others leave one page in more shade than the other', () => {
    // (between about 135 and 155 degrees the light comes into the middle of the fold: both pages alike)
    for (const id of ['card', 'other', 'third']) {
      const at = Array.from({ length: 40 }, (_, n) => 130 - (intoTurn(lightOf(id, n, 218, true)) * 180) / Math.PI);
      expect(at[0]).toBeLessThan(125);
      expect(at.filter((a) => a < 126).length).toBeGreaterThan(24);
      expect(at.filter((a) => a > 135).length).toBeGreaterThan(0);
    }
  });
  it('a window stands as high as it was set, and a shot may have it lower', () => {
    expect(windowHeight(55)).toBe(55);
    expect(windowHeight(55, 0)).toBeCloseTo(26.2);
    expect(windowHeight(15, 0)).toBe(15);
    const all = Array.from({ length: 40 }, (_, n) => lightOf('card', n)), mid: V3 = [74, 105, 0.3];
    // no room has black walls: by day at least a tenth of the light comes from it, in every shot; by lamp it may be less
    for (const id of ['card', 'other', 'third']) for (let n = 0; n < 60; n++) for (const stands of [false, true]) {
      const s = lightOf(id, n, 218, stands);
      expect(Math.min(s.room!, s.lying ?? 1)).toBeGreaterThanOrEqual(ROOM_LEAST);
      expect(s.dusk!.room).toBeGreaterThan(0.01);
    }
    // (often nearly even, now and then as uneven as may be)
    expect(all.filter((x) => x.loss < 0.4).length).toBeGreaterThan(15);
    expect(Math.max(...all.map((x) => x.loss))).toBeGreaterThan(0.85);
    for (const loss of [0.2, 1]) expect(fallOff(placeLamps(rigOf('daylight-window'), mid, { high: 0, loss }).lamps[0], mid)).toBeLessThan(FALL_OFF * loss + 0.005);
  });
  it('by day the room fills the shadows as much, and as unevenly from shot to shot, as in real photos', () => {
    // (casual.ts ROOM_LEAST: 16 photos; hard light at the low end, some soft ones high, none without a shadow)
    const all = ['card', 'other', 'third', 'p_4'].flatMap((id) => Array.from({ length: 250 }, (_, n) => lightOf(id, n + 1))), rooms = all.map((s) => s.room!).sort((a, b) => a - b);
    const at = (q: number): number => rooms[Math.floor(q * (rooms.length - 1))], mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
    for (const [q, want] of [[0.1, 0.113], [0.25, 0.139], [0.5, 0.207], [0.75, 0.317], [0.9, 0.413]]) expect(Math.abs(at(q) / want - 1)).toBeLessThan(0.12);
    expect(at(1)).toBeLessThanOrEqual(0.5);
    expect(mean(all.filter((s) => s.hard! > 0.5).map((s) => s.room!))).toBeLessThan(0.8 * mean(all.filter((s) => s.hard! < 0.5).map((s) => s.room!)));
  });
  const usual = () => usualRoomLight(presetLighting('daylight-window'), presetLighting('daylight-window'));
  it('Room light: as the shot has it where the style starts, and the ready lights go the same way', () => {
    for (const style of STYLES) {
      const p = createProject();
      p.lighting = structuredClone({ ...p.lighting, ...style.lighting });
      expect(usualRoomLight(p.lighting, style.lighting)).toBe(p.lighting.ambient);
    }
    // the ready lights go the same way: by candles there is less of it than on a warm evening, and that one is as the shot has it
    const day = presetLighting('daylight-window'), of = (id: string): number => { const l = presetLighting(id); return withRoomLight(lightOf('card', 1), l.ambient, usualRoomLight(l, day)).dusk!.room!; };
    expect(of('warm-evening')).toBe(lightOf('card', 1).dusk!.room);
    expect(of('candlelight')).toBeLessThan(of('cosy-fireside'));
    expect(of('cosy-fireside')).toBeLessThan(of('warm-evening'));
  });
  it.each([false, true].flatMap((stands) => [0, 10, 20].map((from) => [stands, from] as const)))('Room light: lighter shadows to the right, deeper ones to the left (a card that stands: %s, shots from %i on)', (stands, from) => {
    const at = usual();
    for (let n = from; n < from + 10; n++) {
      const s = lightOf('card', n, 218, stands);
      expect(withRoomLight(s, at, at)).toBe(s);
      let had = 0, dusk = 0;
      for (const set of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
        const x = withRoomLight(s, set, at);
        // (the share of the light that a shadow keeps is what comes from the room)
        const by = (rig: string): number => placeLamps(rigOf(rig), [74, 105, 0.3], x).room;
        const now = by('daylight-window'), dim = by('candlelight');
        expect(now).toBeGreaterThan(had);
        expect(dim).toBeGreaterThan(dusk);
        [had, dusk] = [now, dim];
        if (stands) expect(x.room!).toBeGreaterThan(x.lying!);
      }
      expect(had).toBeLessThan(0.92);
    }
  });
  it('the first shot: a window and its room, not a bare lamp, and as low as shows the paper', () => {
    for (const id of ['a', 'card', 'white', 'x7', 'demo', 'p_3']) {
      const s = lightOf(id, 0);
      expect(s.hard).toBeGreaterThanOrEqual(0.35);
      expect(s.hard).toBeLessThanOrEqual(0.6);
      // (0.08 to 0.15 before: a shadow kept 3 % of the light in the finished picture, less than in any of 16 real photos with a hard shadow. The middle one of them has
      // 10 %, half of them 5.6 to 17.5: that is a fifth to a quarter of the light from the room)
      expect(s.room).toBeGreaterThanOrEqual(0.2);
      expect(s.room).toBeLessThanOrEqual(0.28);
      expect(s.high * (1 - s.hard!)).toBeLessThanOrEqual(0.25);
      // (not by lamp light: more of the white room, and the evening would be cooler)
      const by = (rig: string): number => placeLamps(rigOf(rig), [74, 105, 0.3], s).room;
      expect(by('daylight-window')).toBe(s.room);
      for (const rig of ['warm-evening', 'candlelight', 'cosy-fireside']) expect(by(rig)).toBeLessThan(0.13);
      expect(by('candlelight')).toBe(s.dusk!.room);
      expect(placeLamps(rigOf('candlelight'), [74, 105, 0.3], s).hard).toBeGreaterThanOrEqual(0.75);
    }
  });
  it('a window that shines along the table loses no more light over it than FALL_OFF says', () => {
    for (const id of ['daylight-window', 'snowy-day']) {
      const mid: V3 = [74, 105, 0.3], k = placeLamps(rigOf(id), mid, { high: 0, loss: 1 }).lamps[0], x = k.center.map((v, i) => v - mid[i]);
      const el = (Math.atan2(x[2], Math.hypot(x[0], x[1])) * 180) / Math.PI;
      expect(el).toBeGreaterThan(8);
      expect(el).toBeLessThan(32);
      expect(fallOff(k, mid)).toBeLessThan(FALL_OFF + 0.005);
    }
  });
  it('lamps, candles and a fire stand far enough away as well', () => {
    for (const id of ['warm-evening', 'candlelight', 'cosy-fireside']) {
      const mid: V3 = [74, 105, 0.3];
      expect(fallOff(placeLamps(rigOf(id), mid).lamps[0], mid)).toBeLessThan(FALL_OFF_OTHER + 0.005);
    }
  });
  it('a high lamp comes down, a low one stays', () => {
    expect(lowered(20)).toBe(20);
    expect(lowered(55)).toBeCloseTo(38.5);
    expect(lowered(90)).toBeLessThan(60);
  });
  it('a camera leaves candlelight warm and daylight white', () => {
    const c = keptWarmth(rigOf('candlelight')), d = keptWarmth(rigOf('daylight-window'));
    expect(c[0] / c[2]).toBeGreaterThan(1.3);
    expect(luminance(c)).toBeCloseTo(1);
    expect(Math.abs(d[0] / d[2] - 1)).toBeLessThan(0.12);
  });
  it('in a shot the lights of the tree have no edge, and an evening room is warmer than its lamps', () => {
    const mid: V3 = [74, 105, 0.3], asked = { high: 0.5, loss: 0.5, hard: 0.5 }, tree = (p: ReturnType<typeof placeLamps>): number => p.lamps.filter((l) => l.shape === SHAPE.tree).length;
    expect(glow(SHAPE.tree, 0, 0)).toBe(1);
    expect(glow(SHAPE.tree, 0.99, 0)).toBeLessThan(0.03);
    expect(glow(SHAPE.tree, 0.9, 0.9)).toBe(0);
    expect(tree(placeLamps(rigOf('christmas-evening'), mid, asked))).toBe(1);
    for (const id of ['warm-evening', 'christmas-evening', 'cosy-fireside', 'candlelight', 'daylight-window'] as const) {
      const rig = rigOf(id), p = placeLamps(rig, mid, asked), all = p.lamps.reduce<V3>((a, l) => a.map((x, c) => x + l.radiance[c] * flatOf(l, mid)) as V3, [0, 0, 0]), warmer = p.shotTint[0] / p.shotTint[2] / (all[0] / all[2]);
      expect(luminance(p.shotTint), id).toBeCloseTo(1, 6);
      if (id === 'daylight-window') expect(warmer).toBeLessThan(1);
      else { expect(warmer, id).toBeGreaterThan(1.4); expect(warmer, id).toBeLessThan(1.6); }
      // (without the number of a shot all is as it was)
      expect(tree(placeLamps(rig, mid)), id).toBe(0);
      if (id !== 'daylight-window') placeLamps(rig, mid).shotTint.forEach((x) => expect(x, id).toBeCloseTo(1, 6));
    }
  });
  it('window bars are dark, a round shade ends', () => {
    expect(glow(SHAPE.window, 0, 0.3)).toBeLessThan(0.1);
    expect(glow(SHAPE.window, 0.5, 0.1)).toBeGreaterThan(0.5);
    expect(glow(SHAPE.round, 0.9, 0.9)).toBe(0);
  });
});

describe('the room as a light', () => {
  const size = 256, px = new Float32Array(size * size * 4).fill(0.2);
  for (let y = 40; y < 60; y++) for (let x = 100; x < 120; x++) px.fill(20, (y * size + x) * 4, (y * size + x) * 4 + 3);
  it('a plain sky of 1 shows as 1 on a white sheet', () => {
    expect(luminance(skyFlat(new Float32Array(size * size * 4).fill(1), size))).toBeCloseTo(1, 2);
  });
  it('gives its share of the light', () => {
    const s = makeSky(px, size, 0.8);
    expect(luminance(skyFlat(s.data, size)) / 0.8).toBeCloseTo(ROOM_SHARE / (1 - ROOM_SHARE), 5);
  });
  it('the table draws every cell as often as it says', () => {
    const t = aliasTable(px, size), n = SKY_CELLS ** 2, got = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      got[i] += t[4 * i] / n;
      got[t[4 * i + 1]] += (1 - t[4 * i]) / n;
    }
    let off = 0, sum = 0;
    for (let i = 0; i < n; i++) {
      off = Math.max(off, Math.abs(got[i] - t[4 * i + 2]) * n);
      sum += t[4 * i + 2];
    }
    expect(sum).toBeCloseTo(1, 4);
    expect(off).toBeLessThan(1e-3);
  });
});

describe('the rest', () => {
  it('a photo has the traces of a phone, only the card has none', () => {
    expect(ANGLES.filter((a) => a.clean).map((a) => a.id)).toEqual(['card']);
    expect(PHOTO_PRESENT_WGSL).toContain('V0.sensor > 0.0');
  });
  it('nothing of a photo is in the shader of the live picture', () => {
    const live = traceWgsl('live'), photo = traceWgsl('photo');
    for (const word of ['skyTab', 'glow(', 'P.lens', 'sN.w']) {
      expect(live).not.toContain(word);
      expect(photo).toContain(word);
    }
    expect(PARAMS_BYTES % 16).toBe(0);
  });
  it('says how long in words', () => {
    expect(aboutTime(3000)).toBe('a few seconds');
    expect(aboutTime(43000)).toBe('about 40 seconds');
    expect(aboutTime(300000)).toBe('about 5 minutes');
    expect(guessMs('good', null)).toBeNull();
    expect(guessMs('best', 80000)!).toBeGreaterThan(guessMs('good', 80000)!);
  });
  it('the picture lies down for a card that does', () => {
    expect(pictureSize(ANGLES[0], 210, 148, 3000)).toEqual({ width: 3000, height: 2250 });
    expect(pictureSize(ANGLES[0], 148, 210, 3000)).toEqual({ width: 2250, height: 3000 });
  });
});
