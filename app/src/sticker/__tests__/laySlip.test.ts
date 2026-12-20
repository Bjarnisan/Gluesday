/**
 * The slip of a sticker when it is laid (owner answer sticker-laying-slip: small slip, size by skill, none at God-like).
 */
import { describe, expect, it } from 'vitest';
import { SKILL_LADDER } from '../../model/skill';
import { createProject, createShapeLayer } from '../../model/factory';
import { useStore } from '../../state/store';
import { laidTransform, laySlip, SLIP_ANGLE_SD_DEG, SLIP_CAP_DEG, SLIP_CAP_MM, SLIP_POSITION_SD_MM, slipLimits, slipSd } from '../laySlip';

const ids = Array.from({ length: 4000 }, (_, i) => `l_sticker_${i.toString(36)}`);
const sd = (xs: number[]): number => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) * (b - m), 0) / xs.length);
};
const STOPS = SKILL_LADDER.map((s) => s.value);

describe('the slip table', () => {
  it('has five stops, Daycare the largest and God-like none, falling at every step', () => {
    expect(STOPS).toEqual([0, 0.25, 0.5, 0.75, 1]);
    for (const t of [SLIP_ANGLE_SD_DEG, SLIP_POSITION_SD_MM]) {
      expect(t).toHaveLength(5);
      for (let i = 1; i < 5; i++) expect(t[i]).toBeLessThan(t[i - 1]);
      expect(t[4]).toBe(0);
    }
    expect(slipSd(0)).toEqual({ angleDeg: 8, positionMm: 3 });
    expect(slipSd(1)).toEqual({ angleDeg: 0, positionMm: 0 });
  });

  it('is linear between the stops and never goes up as the skill goes up', () => {
    expect(slipSd(0.125).angleDeg).toBeCloseTo((8 + 5.66) / 2, 10);
    expect(slipSd(0.625).positionMm).toBeCloseTo((0.8 + 0.4) / 2, 10);
    let prev = slipSd(0);
    for (let s = 0.01; s <= 1.0001; s += 0.01) {
      const v = slipSd(s);
      expect(v.angleDeg).toBeLessThanOrEqual(prev.angleDeg + 1e-12);
      expect(v.positionMm).toBeLessThanOrEqual(prev.positionMm + 1e-12);
      prev = v;
    }
  });

  it('a skill that is not a number or out of range is treated as the nearest end or the middle', () => {
    expect(slipSd(-3)).toEqual(slipSd(0));
    expect(slipSd(9)).toEqual(slipSd(1));
    expect(slipSd(NaN)).toEqual(slipSd(0.5));
  });

  it('the limits are the design caps (8 degrees, 4 mm) or 2.5 SD, whichever is less', () => {
    expect(slipLimits(0)).toEqual({ angleDeg: SLIP_CAP_DEG, positionMm: SLIP_CAP_MM });
    expect(slipLimits(0.25).angleDeg).toBeCloseTo(8, 10); // 2.5 x 5.66 = 14.15, so the 8 degree cap rules
    expect(slipLimits(0.25).positionMm).toBeCloseTo(4, 10); // 2.5 x 2.12 = 5.3: the 4 mm cap
    expect(slipLimits(0.5).angleDeg).toBeCloseTo(5, 10);
    expect(slipLimits(0.5).positionMm).toBeCloseTo(2, 10);
    expect(slipLimits(0.75).positionMm).toBeCloseTo(1, 10);
    expect(slipLimits(1)).toEqual({ angleDeg: 0, positionMm: 0 });
  });
});

describe('the slip of one sticker', () => {
  it('is the same every time for the same id and skill (laying again, redo, reopening)', () => {
    for (const id of ids.slice(0, 50)) for (const s of STOPS) expect(laySlip(id, s)).toEqual(laySlip(id, s));
  });

  it('differs between stickers, and between levels for one sticker', () => {
    const a = laySlip('l_a', 0);
    expect(laySlip('l_b', 0)).not.toEqual(a);
    expect(new Set(ids.slice(0, 200).map((i) => laySlip(i, 0).angleDeg)).size).toBeGreaterThan(190);
    // one sticker, two levels: the same direction of slip, scaled (the same three random numbers are used)
    const d = laySlip('l_a', 0);
    const k = laySlip('l_a', 0.5);
    expect(Math.sign(k.angleDeg)).toBe(Math.sign(d.angleDeg));
    expect(Math.abs(k.angleDeg)).toBeLessThanOrEqual(Math.abs(d.angleDeg));
  });

  it('never goes past the caps or past 2.5 SD, at any skill, for thousands of stickers', () => {
    for (const s of [0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 1]) {
      const lim = slipLimits(s);
      for (const id of ids) {
        const v = laySlip(id, s);
        expect(Math.abs(v.angleDeg)).toBeLessThanOrEqual(Math.min(SLIP_CAP_DEG, lim.angleDeg) + 1e-12);
        expect(Math.abs(v.dxMm)).toBeLessThanOrEqual(Math.min(SLIP_CAP_MM, lim.positionMm) + 1e-12);
        expect(Math.abs(v.dyMm)).toBeLessThanOrEqual(Math.min(SLIP_CAP_MM, lim.positionMm) + 1e-12);
      }
    }
  });

  it('God-like gets no slip at all: exactly zero, for every id', () => {
    for (const id of ids) expect(laySlip(id, 1)).toEqual({ angleDeg: 0, dxMm: 0, dyMm: 0 });
    for (const id of ids.slice(0, 20)) for (const v of Object.values(laySlip(id, 1))) expect(Object.is(v, -0)).toBe(false);
  });

  it('the spread falls level by level: Daycare slips most, then Kindergarten, Weekend crafter, Master, God-like none', () => {
    const spread = STOPS.map((s) => ({ a: sd(ids.map((i) => laySlip(i, s).angleDeg)), p: sd(ids.flatMap((i) => [laySlip(i, s).dxMm, laySlip(i, s).dyMm])) }));
    for (let i = 1; i < 5; i++) {
      expect(spread[i].a).toBeLessThan(spread[i - 1].a);
      expect(spread[i].p).toBeLessThan(spread[i - 1].p);
    }
    expect(spread[4]).toEqual({ a: 0, p: 0 });
    // the measured SD is near the table where the cap does not bite (Weekend crafter and Master), and below it where it does
    expect(spread[2].a).toBeGreaterThan(SLIP_ANGLE_SD_DEG[2] * 0.9);
    expect(spread[2].a).toBeLessThan(SLIP_ANGLE_SD_DEG[2] * 1.05);
    expect(spread[3].p).toBeGreaterThan(SLIP_POSITION_SD_MM[3] * 0.9);
    expect(spread[3].p).toBeLessThan(SLIP_POSITION_SD_MM[3] * 1.05);
    expect(spread[0].a).toBeLessThanOrEqual(SLIP_ANGLE_SD_DEG[0]);
    expect(spread[0].a).toBeGreaterThan(SLIP_ANGLE_SD_DEG[0] * 0.6);
  });

  it('is centred: the mean slip is near zero and left and right are equally likely', () => {
    const a = ids.map((i) => laySlip(i, 0));
    const mean = (xs: number[]) => xs.reduce((p, q) => p + q, 0) / xs.length;
    expect(Math.abs(mean(a.map((v) => v.angleDeg)))).toBeLessThan(0.25);
    expect(Math.abs(mean(a.map((v) => v.dxMm)))).toBeLessThan(0.1);
    expect(Math.abs(mean(a.map((v) => v.dyMm)))).toBeLessThan(0.1);
    const pos = a.filter((v) => v.angleDeg > 0).length;
    expect(pos).toBeGreaterThan(ids.length * 0.45);
    expect(pos).toBeLessThan(ids.length * 0.55);
  });
});

describe('the laid transform', () => {
  const held = { x: 300, y: 400, rotation: 0.1, scale: 1.5, flipX: true };

  it('is the held transform plus the slip in canvas pixels and radians; scale and flip are untouched', () => {
    const t = laidTransform(held, 'l_x', 0, 300);
    const s = laySlip('l_x', 0);
    expect(t.x).toBeCloseTo(300 + (s.dxMm * 300) / 25.4, 10);
    expect(t.y).toBeCloseTo(400 + (s.dyMm * 300) / 25.4, 10);
    expect(t.rotation).toBeCloseTo(0.1 + (s.angleDeg * Math.PI) / 180, 12);
    expect(t.scale).toBe(1.5);
    expect(t.flipX).toBe(true);
    expect(held).toEqual({ x: 300, y: 400, rotation: 0.1, scale: 1.5, flipX: true }); // the held transform is not changed
  });

  it('at God-like it is the held transform, field for field', () => {
    expect(laidTransform(held, 'l_x', 1, 300)).toEqual(held);
  });

  it('moves by at most 4 mm along each axis and turns by at most 8 degrees, at Daycare', () => {
    for (const id of ids.slice(0, 500)) {
      const t = laidTransform(held, id, 0, 300);
      expect(Math.abs(t.x - held.x)).toBeLessThanOrEqual((SLIP_CAP_MM * 300) / 25.4 + 1e-9);
      expect(Math.abs(t.y - held.y)).toBeLessThanOrEqual((SLIP_CAP_MM * 300) / 25.4 + 1e-9);
      expect(Math.abs(t.rotation - held.rotation)).toBeLessThanOrEqual((SLIP_CAP_DEG * Math.PI) / 180 + 1e-12);
    }
  });

  it('is one undo step that puts the exact held transform back (and redo the same laid one)', () => {
    const p = createProject();
    const l = createShapeLayer(p, 'rect' as never, '#b3202a');
    l.id = 'l_sticker_demo';
    l.transform = { ...held };
    p.layers.push(l);
    const st = useStore.getState();
    st.setProject(p);
    const before = JSON.stringify(useStore.getState().project.layers[0].transform);
    const laid = laidTransform(held, l.id, 0.25, p.canvas.dpi);
    st.updateLayer(l.id, (d) => void (d.transform = { ...d.transform, ...laid }), { label: 'Lay sticker' });
    const after = JSON.stringify(useStore.getState().project.layers[0].transform);
    expect(after).not.toBe(before);
    expect(useStore.getState().past.at(-1)?.label).toBe('Lay sticker');
    useStore.getState().undo();
    expect(JSON.stringify(useStore.getState().project.layers[0].transform)).toBe(before);
    useStore.getState().redo();
    expect(JSON.stringify(useStore.getState().project.layers[0].transform)).toBe(after);
    // laying it again from the same held transform gives the very same slip
    expect(JSON.stringify({ ...held, ...laidTransform(held, l.id, 0.25, p.canvas.dpi) })).toBe(after);
  });
});
