/** The light round a photo: a second lamp in every shot, and walls with colours. White paper keeps its light, and light and colour change over it as on real paper. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../../model/factory';
import { presetLighting } from '../../../model/scene';
import { kelvinLin } from '../../../render/environment';
import { computeLight } from '../../../render/light';
import { hash01 } from '../../../render/util';
import type { RtLight, RtScene, V3 } from '../../scene';
import { luminance } from '../../scene';
import { ANGLES, aim } from '../camera';
import { lightOf } from '../casual';
import { flatOf, keptWarmth, placeLamps, SHAPE, skyFlat, type Placed } from '../light';
import { across, addSecond, DARKEST, hazeOf, isWhite, shadeOf, shareWith, SIDE, sideOf, upright, wanted } from '../places/second';
import { blockers, seenOf } from '../places/shade';
import { DEPTH, lying, shaded, shadowOn, standing, unseen } from '../places/shadow';
import { colourWalls } from '../places/walls';
import { backOf, painted, riseBehind, roomFor, sweep, wallBehind } from '../places/behind';

const W = 127, H = 178, TOP = 0.3, MID: V3 = [W / 2, H / 2, TOP], SHEET = { w: W, h: H, mid: MID };
/** The window by day, or the lamp in the evening, as light.ts places them. */
function lamps(day: boolean, left: boolean): Placed {
  const x = left ? 1 : -1, l: RtLight = day
    ? { center: [MID[0] - 550 * x, MID[1] - 958, 545], u: [230 * x, -133, 0], v: [0, 0, 360], dir: [0.5 * x, 0.866, 0], radiance: [1.04, 1, 0.93], shape: SHAPE.window }
    : { center: [MID[0] - 900 * x, MID[1] - 900, 900], u: [130, -130 * x, 0], v: [76 * x, 76, 153], dir: [0.577 * x, 0.577, -0.577], radiance: [1.3, 0.96, 0.55], shape: SHAPE.round };
  const k = 0.8 / flatOf(l, MID) / luminance(l.radiance);
  l.radiance = l.radiance.map((c) => c * k) as V3;
  return { lamps: [l], suns: [], key: { kind: day ? 'window' : 'lamp' } as Placed['key'], white: 0.8, roomTint: [1, 1, 1], room: 0.13, shotTint: [1, 1, 1] };
}
const rigFor = (id: string) => { const p = createProject(); p.lighting = presetLighting(id); return computeLight(p, { cardThickMm: 0.3 }).rig!; };
const white = (p: Placed): number => p.lamps.reduce((a, l) => a + luminance(l.radiance) * seenOf(l, MID, [], undefined, 24), 0);

describe('the second light of a shot', () => {
  const dice = (id: string, n: number) => (k: string): number => hash01(id, 'light', n, k);
  const shots = Array.from({ length: 40 }, (_, i) => {
    const p = lamps(i % 3 !== 0, i % 2 === 0), r = dice(`p_${i % 8}`, i);
    return { p, day: i % 3 !== 0, settled: shareWith(p, across(p, SHEET, r), SHEET, hazeOf(p, MID, [1, 1, 1]), wanted(r)) };
  });

  it('leaves white paper its light', () => {
    for (const { p } of shots) {
      expect(p.lamps.length).toBe(2);
      expect(Math.abs(white(p) / 0.8 - 1)).toBeLessThan(0.07);
    }
  });

  it('changes the colour over the sheet, much in some shots, hardly in others, and never makes a dark corner', () => {
    for (const day of [true, false]) {
      const change = shots.filter((s) => s.day === day).map((s) => s.settled!.change).sort((a, b) => a - b);
      expect(change[0]).toBeLessThan(0.06);
      expect(change[change.length - 1]).toBeGreaterThan(0.16);
      expect(change[change.length - 1]).toBeLessThan(0.4);
    }
    expect(Math.max(...shots.map((s) => s.settled!.darker))).toBeLessThanOrEqual(DARKEST + 0.02);
  });

  it('does not even out the light: about as much is lost over the sheet as under the main light alone', () => {
    const lost = (p: Placed): number => { const y = [[-0.45, -0.45], [0.45, -0.45], [0.45, 0.45], [-0.45, 0.45]].map(([x, z]) => p.lamps.reduce((a, l) => a + luminance(l.radiance) * flatOf(l, [MID[0] + W * x, MID[1] + H * z, TOP]), 0)); return 1 - Math.min(...y) / Math.max(...y); };
    const kept = shots.filter((s) => s.day).map((_, i) => { const p = lamps(true, i % 2 === 0), was = lost(p); addSecond(p, SHEET, [1, 1, 1], dice(`p_${i % 8}`, i), i); return lost(p) / was; }).sort((a, b) => a - b);
    expect(kept[Math.floor(kept.length / 2)]).toBeGreaterThan(0.8);
  });

  it('shadows on white paper are a little warm, never brown and never blue, in any light', () => {
    for (const id of ['daylight-window', 'studio', 'snowy-day', 'christmas-evening', 'candlelight', 'cosy-fireside'] as const) {
      const all: number[] = [];
      for (let n = 0; n < 24; n++) {
        const s = lightOf('shade', n), rig = rigFor(id), warm = keptWarmth(rig), p = placeLamps(rig, MID, s);
        for (const l of p.lamps) l.radiance = l.radiance.map((x, c) => x * warm[c]) as V3;
        const haze = hazeOf(p, MID, warm), before = p.lamps.reduce((a, l) => a + luminance(l.radiance) * flatOf(l, MID), 0);
        addSecond(p, { w: 127, h: 178, mid: MID }, warm, (k) => hash01('shade', 'light', n, k), n, s.hard);
        all.push(shadeOf(p, MID, haze));
        // (and the sheet stays as light as it was)
        expect(p.lamps.reduce((a, l) => a + luminance(l.radiance) * flatOf(l, MID), 0) / before).toBeCloseTo(1, 1);
      }
      all.sort((a, b) => a - b);
      expect(all[0], id).toBeGreaterThan(0.85);
      expect(all[23], id).toBeLessThan(1.5);
      expect(all[12], id).toBeGreaterThan(1.05);
      expect(all[12], id).toBeLessThan(1.35);
    }
  });
  it('stays away from a flash and from a full rig', () => {
    const p = lamps(true, true), q = lamps(true, true);
    for (const k of [1500, 2700, 5000, 10000]) expect(isWhite(kelvinLin(k)), `${k} K`).toBe(true);
    for (const c of [[0.1, 1, 0.2], [1, 0.1, 0.08], [0.6, 0.1, 1], [0.05, 0.12, 1], [1, 0.9, 0.05], [0.1, 1, 1]] as V3[]) expect(isWhite(c)).toBe(false);
    p.lamps[0].flash = true;
    while (q.lamps.length < 8) q.lamps.push(structuredClone(q.lamps[0]));
    for (const x of [p, q]) {
      const was = JSON.stringify(x);
      addSecond(x, SHEET, [1, 1, 1], dice('a', 0));
      expect(JSON.stringify(x)).toBe(was);
    }
  });
});

it('a second light takes nothing from the main one when the card stands', () => {
  for (const stands of [false, true]) {
    const p = lamps(true, true), was = luminance(p.lamps[0].radiance);
    addSecond(p, { ...SHEET, stands }, [1, 1, 1], () => 0.5, 0);
    expect(p.lamps).toHaveLength(2);
    if (stands) expect(luminance(p.lamps[0].radiance)).toBeCloseTo(was, 9);
    else expect(luminance(p.lamps[0].radiance)).toBeLessThan(was);
  }
});

it('on a card that stands, the side to the second lamp stays much darker than the front', () => {
  for (let i = 0; i < 30; i++) {
    const p = lamps(i % 3 !== 0, i % 2 === 0), front = upright(p, MID);
    addSecond(p, { ...SHEET, stands: true }, [1, 1, 1], (k) => hash01(`p_${i}`, 'light', i % 5, k), i % 5);
    const l = p.lamps[1];
    expect(luminance(l.radiance) * seenOf(l, MID, [], sideOf(l))).toBeLessThanOrEqual(SIDE * front * 1.001);
  }
});

it('the second lamp never outshines the main light on a standing card, by day, in the evening and by candle, hard or soft', () => {
  // (it once shone straight onto the side: orange, and as bright as the front)
  for (const id of ['daylight-window', 'christmas-evening', 'candlelight']) {
    const project = createProject();
    project.lighting = presetLighting(id);
    const rig = computeLight(project, { cardThickMm: 0.3 }).rig!, warm = keptWarmth(rig);
    for (let n = 0; n < 12; n++) {
      const s = lightOf(`p_${n % 4}`, n), p = placeLamps(rig, MID, s), had = p.lamps.length;
      for (const l of p.lamps) l.radiance = l.radiance.map((x, c) => x * warm[c]) as V3;
      const front = upright(p, MID);
      addSecond(p, { ...SHEET, stands: true }, warm, (k) => hash01(`p_${n % 4}`, 'light', n, k), n, s.hard);
      if (p.lamps.length === had) continue; // (a full rig, or a flash)
      const l = p.lamps[p.lamps.length - 1];
      // on any upright side, wherever it looks
      for (let a = 0; a < 12; a++) {
        const side: V3 = [Math.cos((a * Math.PI) / 6), Math.sin((a * Math.PI) / 6), 0];
        expect(luminance(l.radiance) * seenOf(l, MID, [], side), `${id}, shot ${n}`).toBeLessThanOrEqual(0.2 * front);
      }
    }
  }
});

describe('the walls of a room', () => {
  const N = 64, room = (id: string): Float32Array => { const px = new Float32Array(N * N * 4).fill(0.5); colourWalls(px, N, [0.5, 0.866, 0], (k) => hash01(id, 'walls', k)); return px; };
  /** What a sheet that stands on the table and faces n shows of it. */
  const upright = (px: Float32Array, n: V3): V3 => {
    const s: V3 = [0, 0, 0];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = ((i + 0.5) / N) * 2 - 1, v = ((j + 0.5) / N) * 2 - 1, x = (u + v) / 2, y = (u - v) / 2, l = Math.hypot(x, y, 1 - Math.abs(x) - Math.abs(y)), c = Math.max(0, (x * n[0] + y * n[1]) / l) / l ** 3;
      for (let k = 0; k < 3; k++) s[k] += px[(j * N + i) * 4 + k] * c;
    }
    return s;
  };

  it('leave a flat sheet exactly its white, and give a standing one a warm and a cool side', () => {
    const grey = skyFlat(new Float32Array(N * N * 4).fill(0.5), N), sides: number[] = [];
    for (let i = 0; i < 12; i++) {
      const px = room(`p_${i}`), flat = skyFlat(px, N), a = upright(px, [0.5, 0.866, 0]), b = upright(px, [-0.5, -0.866, 0]);
      flat.forEach((v, k) => expect(v / grey[k]).toBeCloseTo(1, 5));
      expect(Math.min(...px)).toBeGreaterThan(0);
      sides.push(a[0] / a[2] / (b[0] / b[2]));
      expect(sides[i]).toBeGreaterThan(1.05);
      expect(sides[i]).toBeLessThan(2);
    }
    expect(new Set(sides.map((v) => v.toFixed(3))).size).toBeGreaterThan(8);
  });
});

it('light is counted as light.ts does', () => {
  const l = lamps(true, true).lamps[0];
  expect(seenOf(l, MID, [], undefined, 48) / flatOf(l, MID)).toBeCloseTo(1, 1);
});

describe('what takes light from the card', { timeout: 120000 }, () => {
  /** A bare bulb: small lamps draw hard edges. */
  const small = (): Placed => { const p = lamps(false, true), l = p.lamps[0], k = 0.35; Object.assign(l, { u: l.u.map((v) => v * k) as V3, v: l.v.map((v) => v * k) as V3, radiance: l.radiance.map((v) => v / k ** 2) as V3 }); return p; };
  const face = lying(W, H, MID), shots = Array.from({ length: 45 }, (_, i) => {
    const p = i % 3 === 2 ? small() : lamps(i % 3 === 0, i % 2 === 0), haze = hazeOf(p, MID, [1, 1, 1]), cams = ANGLES.filter((a) => !a.clean).map((a) => aim(a, W, H, TOP, 0.75, i % 2 ? 0.5 : -0.5));
    addSecond(p, SHEET, [1, 1, 1], (k) => hash01(`p_${i}`, 'light', 0, k), 0, 0.8);
    return { i, p, cams, haze, got: shadowOn(p, face, haze, cams, (k) => hash01(`p_${i}`, 'shadow', 0, k)) };
  });
  const there = shots.filter((s) => s.got).map((s) => ({ ...s, got: s.got! }));
  /** How much darker the darkest corner is without it. */
  const bare = (p: Placed, haze: V3): number => {
    const y = [[-0.47, -0.47], [0.47, -0.47], [0.47, 0.47], [-0.47, 0.47]].map(([a, b]) => luminance(haze) + p.lamps.reduce((s, l) => s + luminance(l.radiance) * flatOf(l, [MID[0] + a * W, MID[1] + b * H, TOP]), 0));
    return 1 - Math.min(...y) / Math.max(...y);
  };

  it('is there in about half of the shots, by the number of the shot', () => {
    const n = Array.from({ length: 400 }, (_, i) => shaded(`p_${i % 20}`, i)).filter(Boolean).length;
    expect(n).toBeGreaterThan(160);
    expect(n).toBeLessThan(240);
    expect(there.length / shots.length).toBeGreaterThan(0.85);
  });

  it('is never in the picture', () => {
    for (const { cams, got } of there) for (const m of got.body.put([], 0, 0, 0, 0)) for (const c of cams) expect(unseen(m.positions, c)).toBe(true);
  });

  it('stays clear of a door that stands open on the card', () => {
    const reach = Math.hypot(W / 2, 0) + Math.hypot(0, H / 2) + 60;
    for (const { i, p, haze, cams } of shots.slice(0, 9)) {
      const got = shadowOn(p, { ...face, top: 140 }, haze, cams, (k) => hash01(`p_${i}`, 'shadow', 0, k));
      for (const m of got?.body.put([], 0, 0, 0, 0) ?? []) for (let k = 0; k < m.positions.length; k += 3)
        expect(m.positions[k + 2] >= 160 || Math.hypot(m.positions[k] - MID[0], m.positions[k + 1] - MID[1]) >= reach).toBe(true);
    }
  });
  it('makes a large part of the card darker, and never makes it look dirty', () => {
    const deep = there.map((s) => s.got.depth).sort((a, b) => a - b);
    expect(deep[0]).toBeGreaterThanOrEqual(0.05);
    expect(deep[deep.length - 1]).toBeLessThanOrEqual(DEPTH[1]);
    const broad = there.map((s) => s.got.broad).sort((a, b) => a - b);
    expect(broad[Math.floor(broad.length / 2)]).toBeGreaterThan(0.1);
    for (const { p, haze, got } of there) {
      expect(got.darker).toBeLessThanOrEqual(Math.max(DARKEST, bare(p, haze)) + 0.02);
      expect(got.gain).toBeGreaterThanOrEqual(0.999);
      expect(got.gain).toBeLessThan(1.3);
    }
  });

  it('has no edge one can point at', () => {
    for (const { p, haze, got } of there) {
      const by = blockers(got.body.put([], 0, 0, 0, 0)), at = (q: V3, b: typeof by): number => luminance(haze) + p.lamps.reduce((a, l) => a + luminance(l.radiance) * seenOf(l, q, b, [0, 0, 1], 24), 0);
      for (const y of [-0.3, 0.3]) for (const over of [true, false]) {
        const left = Array.from({ length: 12 }, (_, i) => -0.45 + (0.9 * i) / 11).map((s): V3 => (over ? [MID[0] + s * W, MID[1] + y * H, TOP] : [MID[0] + y * W, MID[1] + s * H, TOP])).map((q) => at(q, by) / at(q, []));
        const step = (0.9 * (over ? W : H)) / 11;
        // (0.4 % of the light in a mm)
        for (let i = 1; i < left.length; i++) expect(Math.abs(left[i] - left[i - 1])).toBeLessThan(0.004 * step);
      }
    }
  });

  it('finds the side of a standing card that the light falls on', () => {
    const p = lamps(true, true), f = standing([[[60, 40, 89], [-0.5, -0.86, 0]], [[60, 90, 89], [0.5, 0.86, 0]]], W, H, p);
    expect(f.n).toEqual([-0.5, -0.86, 0]);
    expect(Math.abs(f.y[2])).toBeCloseTo(H / 2, 0);
    expect(Math.hypot(...f.x)).toBeCloseTo(W / 2, 5);
  });
});

describe('the studio paper behind a card that stands', () => {
  const mid: V3 = [W / 2, H / 2, H / 2], front = (): Placed => { const p = lamps(true, true); for (const l of p.lamps) { l.center = [mid[0] - 550, mid[1] + 900, 500]; l.dir = [0.52, -0.85, 0]; } return p; };

  it('begins on the table without a step, ends upright, and looks at the card all the way', () => {
    const back = backOf(20), room = roomFor(front(), mid, back, H, 'paper', (k) => hash01('p', 'behind', k))!, m = sweep(mid, back, room, 700, -0.05, [mid[0] - 1500, mid[1] - 1500, 3000, 3000], 3);
    const at = (i: number, of: Float32Array = m.positions): V3 => [of[3 * i], of[3 * i + 1], of[3 * i + 2]], last = m.positions.length / 3 - 1;
    expect(at(0)[2]).toBeLessThan(0.05);
    expect(at(0, m.normals)[2]).toBeCloseTo(1, 6);
    expect(at(last)[2]).toBeGreaterThan(690);
    expect(Math.abs(at(last, m.normals)[2])).toBeLessThan(1e-6);
    for (let i = 0; i <= last; i++) {
      const [p, n] = [at(i), at(i, m.normals)];
      expect(Math.hypot(...n)).toBeCloseTo(1, 5);
      // (never nearer than a hand behind it, and the camera's side of it is the one that is lit)
      expect((p[0] - mid[0]) * back[0] + (p[1] - mid[1]) * back[1]).toBeGreaterThan(160);
      expect(n[0] * (mid[0] - p[0]) + n[1] * (mid[1] - p[1]) + n[2] * (900 - p[2])).toBeGreaterThan(0);
      expect(m.uvs![2 * i]).toBeGreaterThanOrEqual(0);
      expect(m.uvs![2 * i]).toBeLessThanOrEqual(1);
    }
    // (the triangles turn the way their normals look)
    for (let i = 0; i < m.indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at(m.indices[i + k])), u = b.map((v, k) => v - a[k]), v = c.map((x, k) => x - a[k]), n = at(m.indices[i], m.normals);
      expect((u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2]).toBeGreaterThan(0);
    }
  });

  it('leaves the lamps free: one that would stand behind it goes round the card, and gives it as much as before', () => {
    for (const kind of ['paper', 'wall'] as const) {
      const p = front(), back = backOf(0), dice = (k: string): number => hash01('q', 'behind', k), main = JSON.stringify(p.lamps[0]);
      p.lamps.push({ ...structuredClone(p.lamps[0]), center: [mid[0] + 60, mid[1] - 520, 300], dir: [0, 1, 0], u: [100, 0, 0], v: [0, 0, 100] });
      const flat = flatOf(p.lamps[1], mid), room = roomFor(p, mid, back, H, kind, dice)!, l = p.lamps[1];
      expect(room.from).toBeGreaterThan(150);
      expect(JSON.stringify(p.lamps[0])).toBe(main);
      for (const a of [-1, 1]) for (const b of [-1, 1]) expect(mid[1] - (l.center[1] + a * l.u[1] + b * l.v[1])).toBeLessThan(room.from - 100);
      expect(flatOf(l, mid) / flat).toBeCloseTo(1, 1);
      // (twice is no more than once: the camera measures the light in between)
      const once = JSON.stringify(p.lamps);
      expect(roomFor(p, mid, back, H, kind, dice)).toEqual(room);
      expect(JSON.stringify(p.lamps)).toBe(once);
    }
  });

  it('has a strip of wood along its foot now and then, which touches the table and the wall and looks into the room', () => {
    const mk = (s: number): RtScene => { const rt = { textures: [], materials: [{}], meshes: [{ positions: new Float32Array([0, 0, -0.07]) }] } as unknown as RtScene; wallBehind(rt, mid, backOf(0), { from: 200, round: 0 }, 600, (k) => (k === 'strip' ? s : 0.5)); return rt; };
    expect(mk(0.9).meshes).toHaveLength(3);
    const wood = mk(0.1).meshes.slice(2, -1), all = wood.flatMap((m) => Array.from({ length: m.positions.length / 3 }, (_, i) => [0, 1, 2].map((k) => m.positions[3 * i + k])));
    expect(wood).toHaveLength(5);
    expect(Math.min(...all.map((p) => p[2]))).toBeCloseTo(-0.07, 4);
    // (y down: the wall is at mid - 200, the strip before it)
    expect(Math.min(...all.map((p) => p[1]))).toBeCloseTo(mid[1] - 200, 3);
    expect(Math.max(...all.map((p) => p[1]))).toBeLessThan(mid[1] - 178);
    for (const m of wood) for (let i = 0; i < m.indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((q) => m.positions[3 * m.indices[i + k] + q])), u = b.map((v, k) => v - a[k]), v = c.map((x, k) => x - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      expect(n[0] * m.normals[0] + n[1] * m.normals[1] + n[2] * m.normals[2]).toBeGreaterThan(0);
    }
  });

  it('is not there when the main light shines from behind', () => {
    const p = front();
    p.lamps[0].center = [mid[0], mid[1] - 500, 300];
    expect(roomFor(p, mid, backOf(0), H, 'wall', () => 0.5)).toBeNull();
  });

  it('gives each strip of the studio paper its own axes, in which it is flat', () => {
    const rt = { textures: [], materials: [{}], meshes: [{ positions: new Float32Array([0, 0, -0.07]) }] } as unknown as RtScene, room = { from: 210, round: 250 }, whole = sweep(mid, backOf(20), room, 700, -0.05, [0, 0, 3000, 3000], 0);
    riseBehind(rt, mid, backOf(20), room, 700, [0, 0, 3000, 3000]);
    const strips = rt.meshes.slice(1);
    // (none is lost, none comes twice)
    expect(strips.flatMap((m) => [...m.indices])).toEqual([...whole.indices]);
    for (const m of strips) {
      const l = rt.materials[m.material].leaf!, high = [...m.indices].map((i) => l[8] * m.positions[3 * i] + l[9] * m.positions[3 * i + 1] + l[10] * m.positions[3 * i + 2] + l[11]);
      expect(Math.max(...high) - Math.min(...high)).toBeLessThan(0.02);
      for (const [a, b] of [[0, 4], [0, 8], [4, 8]]) expect(l[a] * l[b] + l[a + 1] * l[b + 1] + l[a + 2] * l[b + 2]).toBeCloseTo(0, 5);
    }
  });

  it('paints a wall that is nearly even, and stands it on the table', () => {
    const dice = (k: string): number => hash01('w', 'behind', k), t = painted(600, dice), g: number[] = [];
    for (let i = 1; i < t.data.length; i += 4) g.push(t.data[i]);
    const m = g.reduce((a, b) => a + b, 0) / g.length, sd = Math.sqrt(g.reduce((a, b) => a + (b - m) ** 2, 0) / g.length);
    expect(sd).toBeGreaterThan(0.5);
    expect(sd).toBeLessThan(4);
    const rt = { textures: [], materials: [{}], meshes: [{ positions: new Float32Array([0, 0, -0.07]) }] } as unknown as RtScene;
    wallBehind(rt, mid, backOf(0), { from: 200, round: 0 }, 600, dice);
    const wall = rt.meshes[1].positions, z = Array.from(wall).filter((_, i) => i % 3 === 2);
    expect(Math.min(...z)).toBeCloseTo(-0.07, 5);
    expect(Math.max(...z)).toBeCloseTo(600, 3);
    for (let i = 1; i < wall.length; i += 3) expect(wall[i]).toBeCloseTo(mid[1] - 200, 3);
    // (in its own axes it lies flat, at height 0, facing up: else the noise filter smooths it row by row)
    const l = rt.materials[rt.meshes[1].material].leaf!, row = (k: number, v: readonly number[], w: number): number => l[k] * v[0] + l[k + 1] * v[1] + l[k + 2] * v[2] + w * l[k + 3];
    for (let i = 0; i < wall.length; i += 3) expect(row(8, [wall[i], wall[i + 1], wall[i + 2]], 1)).toBeCloseTo(0, 3);
    expect(row(8, rt.meshes[1].normals.subarray(0, 3) as unknown as number[], 0)).toBeCloseTo(1, 5);
    // (the gap is there all along the part one sees)
    const gap = rt.meshes[rt.meshes.length - 1].positions;
    for (let i = 0; i < gap.length / 2; i += 3) if (Math.abs(gap[i] - mid[0]) < 380) expect(gap[i + 1]).toBeGreaterThan(mid[1] - 200.01);
  });
});
