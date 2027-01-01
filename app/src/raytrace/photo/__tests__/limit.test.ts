/** How uneven the light on a lying card may be in a photo (photo/places/limit.ts): as much as in real ones, and never past what the owner allows. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../../model/factory';
import { presetLighting } from '../../../model/scene';
import { computeLight } from '../../../render/light';
import { hash01 } from '../../../render/util';
import { luminance, type V3 } from '../../scene';
import { LIFE } from '../../shape/life';
import { lightOf, nightOf } from '../casual';
import { exposureOf, keptWarmth, MOST_DARKER, placeLamps } from '../light';
import { darker, further, higher, leftOf, mostDarker, paperOf, takenIn, within } from '../places/limit';
import { addSecond, hazeOf } from '../places/second';
import { seenOf } from '../places/shade';

const W = 127, H = 178, MID: V3 = [W / 2, H / 2, 0.3], SHEET = { w: W, h: H, mid: MID };
const COLOURS: V3[] = [[0.85, 0.85, 0.82], [0.03, 0.09, 0.5], [0.02, 0.02, 0.02], [0.8, 0.3, 0.4]];

/** A photo's lamps are placed once, and everyone gets a list of them of their own: the guard puts another lamp in the place of one that is too near, and changes none. */
const placed = new Map<string, ReturnType<typeof place>>();
function shot(...a: Parameters<typeof place>): ReturnType<typeof place> {
  const key = a.join(), s = placed.get(key) ?? place(...a);
  placed.set(key, s);
  return { ...s, lamps: { ...s.lamps, lamps: [...s.lamps.lamps] } };
}
/** The lamps of one photo of a card, as RayRenderer places them, and what the guard needs to know. */
function place(id: string, n: number, preset: string) {
  const p = createProject();
  p.id = id;
  p.lighting = presetLighting(preset);
  const rig = computeLight(p, { cardThickMm: 0.3 }).rig!, warm = keptWarmth(rig), lamps = placeLamps(rig, MID, lightOf(id, n, Math.hypot(W, H)));
  for (const l of lamps.lamps) l.radiance = l.radiance.map((x, c) => x * warm[c]) as V3;
  addSecond(lamps, SHEET, warm, (k) => hash01(id, 'light', n, k), n, lamps.hard, 0.5);
  const z = LIFE.bow!(p, W, H).z;
  return { lamps, haze: hazeOf(lamps, MID, warm), up: (x: number, y: number) => z(x, -y), taken: (paper: V3) => takenIn(paper, nightOf(lamps.key?.kind), exposureOf(lamps.key, p)) };
}

describe('the light across a card', () => {
  const PRESETS = ['daylight-window', 'warm-evening', 'candlelight', 'cosy-fireside'];
  /** How dark the darkest place is without the guard. Asked twice, worked out once. */
  const known = new Map<string, number>();
  const before = (preset: string, i: number, n: number, paper: V3): number => {
    const key = [preset, i, n, ...paper].join(), s = shot('p_l' + i, n, preset), v = known.get(key) ?? darker(s.lamps, SHEET, s.haze, s.up, paper, s.taken(paper));
    known.set(key, v);
    return v;
  };
  it.each(PRESETS)('never leaves a side or a corner darker than is allowed, whatever the lamp, the bend and the colour: %s', (preset) => {
    for (let i = 0; i < 6; i++) for (const n of [0, 1, 2]) for (const paper of COLOURS) {
      before(preset, i, n, paper);
      const s = shot('p_l' + i, n, preset), bright = s.taken(paper);
      within(s.lamps, SHEET, s.haze, s.up, paper, bright);
      expect(darker(s.lamps, SHEET, s.haze, s.up, paper, bright), `${preset} ${i} ${n}`).toBeLessThanOrEqual(leftOf(MOST_DARKER) + 1e-6);
    }
  });

  it('has something to do, and is no rule for every photo', () => {
    let past = 0, all = 0;
    for (const preset of PRESETS) for (let i = 0; i < 6; i++) for (const n of [0, 1, 2]) for (const paper of COLOURS) {
      if (before(preset, i, n, paper) > MOST_DARKER) past++;
      all++;
    }
    expect(past).toBeGreaterThan(0);
    expect(past).toBeLessThan(0.6 * all);
  });

  it('is held back further where a shadow comes on top', () => {
    for (let i = 0; i < 6; i++) {
      const s = shot('p_l' + i, 1, 'warm-evening'), paper = COLOURS[0], bright = s.taken(paper);
      expect(within(s.lamps, SHEET, s.haze, null, paper, bright, true)).toBeLessThanOrEqual(leftOf(MOST_DARKER, true) + 1e-6);
    }
  });

  it('is as different from photo to photo as in real ones, and never more uneven than those', () => {
    const throws = Array.from({ length: 200 }, (_, i) => (i + 0.5) / 200), day = throws.map((u) => mostDarker(true, u)), lamp = throws.map((u) => mostDarker(false, u));
    expect(Math.max(...day)).toBeLessThanOrEqual(0.55);
    expect(Math.max(...lamp)).toBeLessThanOrEqual(0.64);
    expect(Math.min(...day)).toBe(MOST_DARKER);
    // (by lamp a third is calm, half go past the old 30 %)
    expect(lamp.filter((x) => x < 0.28).length / 200).toBeGreaterThan(0.25);
    expect(lamp.filter((x) => x > MOST_DARKER).length / 200).toBeGreaterThan(0.5);
    for (const n of [0, 1, 2]) for (const u of [0.1, 0.6, 0.99]) {
      const s = shot('p_l2', n, 'warm-evening'), paper = COLOURS[0], bright = s.taken(paper), limit = mostDarker(false, u);
      expect(within(s.lamps, SHEET, s.haze, s.up, paper, bright, false, undefined, undefined, limit)).toBeLessThanOrEqual(leftOf(limit) + 1e-6);
    }
  });

  it('keeps the light in the middle, and the size and the place of the lamp as seen from there', () => {
    const { lamps } = shot('p_l1', 0, 'warm-evening'), l = lamps.lamps[0], far = further(l, MID, 3), lit = (x: typeof l): number => luminance(x.radiance) * seenOf(x, MID, [], [0, 0, 1], 8);
    expect(lit(far) / lit(l)).toBeCloseTo(1, 2);
    const way = (x: typeof l): number[] => { const d = x.center.map((c, i) => c - MID[i]), k = Math.hypot(...d); return d.map((c) => c / k); };
    way(far).forEach((c, i) => expect(c).toBeCloseTo(way(l)[i], 6));
  });

  it('comes from higher up with the same light in the middle, on the same side', () => {
    const { lamps } = shot('p_l1', 0, 'candlelight'), l = lamps.lamps[0], up = higher(l, MID, 0.2), lit = (x: typeof l): number => luminance(x.radiance) * seenOf(x, MID, [], [0, 0, 1], 8);
    const at = (x: typeof l): { high: number; side: number } => { const d = x.center.map((c, i) => c - MID[i]); return { high: Math.atan2(d[2], Math.hypot(d[0], d[1])), side: Math.atan2(d[1], d[0]) }; };
    expect(at(up).high - at(l).high).toBeCloseTo(0.2, 6);
    expect(at(up).side).toBeCloseTo(at(l).side, 6);
    expect(lit(up) / lit(l)).toBeCloseTo(1, 6);
  });

  it('leaves a photo alone that is within the limit', () => {
    const s = shot('p_l0', 0, 'daylight-window'), paper = COLOURS[0], bright = s.taken(paper);
    within(s.lamps, SHEET, s.haze, null, paper, bright);
    const was = [...s.lamps.lamps];
    within(s.lamps, SHEET, s.haze, null, paper, bright);
    expect(s.lamps.lamps.every((l, i) => l === was[i])).toBe(true);
  });

  it('takes the colour of the card, and white for one with a picture on it', () => {
    const p = createProject();
    p.background.paper.tint = null;
    p.background.color = '#0000ff';
    p.background.imageAssetId = null;
    expect(paperOf(p)[2]).toBeGreaterThan(0.8);
    expect(paperOf(p)[0]).toBe(0);
    p.background.imageAssetId = 'a';
    expect(paperOf(p)).toEqual([0.85, 0.85, 0.85]);
  });
});
