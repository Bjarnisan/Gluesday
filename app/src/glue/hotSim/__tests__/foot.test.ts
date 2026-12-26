/** The foot of hot glue goes by the paper it stands on (GLU-165, GlueLayer.laid.foot): free, pressed out, over a cut edge; and the quick glue falls where the slow one does (GLU-164). */
import { describe, expect, it, vi } from 'vitest';
import { getPaperType } from '../../../model/papers';
import { humanHand } from '../../sim/bead/hand';
import { runGun } from '../../sim/bead/gun';
import { falls } from '../../sim/joint/falls';
import { handSkill } from '../../sim/joint/good';
import { buildHotLayerMap } from '../../strokes';
import { CARD, contactTan } from '../free';
import { gluedOn, meetKey, meetOf, type MeetOn } from '../meet';
import { overGroup, type OverJob } from '../over';
import { pressPiece } from '../press';
import { solveStrokeQuick, strokeCase, strokeJob, type StrokeJob } from '../stroke';

vi.setConfig({ testTimeout: 90_000 });

const rough = meetOf(getPaperType('watercolor')), board = meetOf(getPaperType('cardstock')), slick = meetOf(getPaperType('glossy-photo'));
const spread = (paper: Parameters<typeof contactTan>[3]): { mean: number; wide: number } => {
  const a: number[] = [];
  for (let i = 0; i < 900; i++) a.push(contactTan((i % 30) * 0.7, Math.floor(i / 30) * 0.7, 5, paper));
  const mean = a.reduce((s, v) => s + v, 0) / a.length;
  return { mean, wide: Math.sqrt(a.reduce((s, v) => s + (v - mean) ** 2, 0) / a.length) };
};

describe('the foot of hot glue goes by its paper', () => {
  it('stands flatter and more ragged on rough soft paper than on a glossy sheet, always between 24 and 62 degrees', () => {
    const r = spread(gluedOn(rough)), b = spread(gluedOn(board)), s = spread(gluedOn(slick));
    expect(r.mean).toBeLessThan(b.mean);
    expect(b.mean).toBeLessThan(s.mean);
    expect(r.wide).toBeGreaterThan(1.15 * s.wide);
    for (const m of [rough, board, slick]) for (let i = 0; i < 300; i++) {
      const deg = (Math.atan(contactTan(i * 0.31, i * 0.17, 9, gluedOn(m))) * 180) / Math.PI;
      expect(deg).toBeGreaterThanOrEqual(23.9);
      expect(deg).toBeLessThanOrEqual(62.1);
    }
  });

  it('glue laid before this keeps the numbers of plain card', () => {
    expect(CARD.lean).toBeUndefined();
    // (as they were before papers had a say: a change here changes saved cards)
    expect([0, 1, 2, 3].map((i) => +contactTan(i * 1.3, i * 0.8, 7).toFixed(4))).toEqual([1.5011, 1.2977, 1.2312, 1.0965]);
  });

  it('what a pressed piece squeezes out lies wider on rough paper than on a glossy sheet, and none is lost', () => {
    const cell = 0.25, w = 100, h = 100, glue = new Float32Array(w * h), under = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = (i + 0.5) * cell, y = (j + 0.5) * cell, d = Math.hypot(x - 9.5, y - 12.5);
      if (x > 8 && x < 20 && y > 5 && y < 20) under[j * w + i] = 1;
      if (d < 3) glue[j * w + i] = 2 * (1 - (d * d) / 9);
    }
    const out = (m: typeof rough): { area: number; high: number } => {
      const r = pressPiece(w, h, cell, glue, under, { paperMm: 0.3, pressing: 0.8, skill: 0.75, seed: 3, on: gluedOn(m), piece: gluedOn(board) });
      expect(Math.abs(r.volumeOut / r.volumeIn - 1)).toBeLessThan(1e-3);
      let area = 0, high = 0;
      for (let k = 0; k < w * h; k++) if (!under[k] && r.thick[k] > 0.02) { area++; high = Math.max(high, r.thick[k]); }
      return { area: area * cell * cell, high };
    };
    const a = out(rough), b = out(slick);
    expect(a.area).toBeGreaterThan(1.05 * b.area);
    expect(a.high).toBeLessThan(b.high);
  });

  it('runs out along the corner under a cut edge where the paper drinks, not on a coated one; no glue is made or lost', () => {
    const pts: [number, number][] = [[10, 15], [50, 15]], { job, ox, oy } = strokeJob(pts, 4, 0.75, 7), shape = solveStrokeQuick(job);
    const ring: [number, number][] = [[30, 0], [64, 0], [64, 30], [30, 30]];
    const lay = (paper?: MeetOn): ReturnType<typeof overGroup> => {
      const j: OverJob = { over: true, parts: [{ shape, x: ox + shape.x0, y: oy + shape.y0 }], strokes: [{ pts, widthMm: 4, skill: 0.75 }], pieces: [{ rings: [ring], pressing: 0.5, mm: 0.3, thick: 0.3, raise: 0 }], ox: 0, oy: 0, wMm: 64, hMm: 30, ...(paper && { paper }) };
      return overGroup(j);
    };
    /** How far to either side of the line the glue reaches in the corner (0.2 mm beside the cut), beyond where it reaches 0.9 mm away from it. */
    const tongue = (g: ReturnType<typeof overGroup>): number => {
      const o = g.over!, T = g.part.shape.height, reach = (x: number): number => { let n = 0; for (let j = 0; j < o.h; j++) if (T[j * o.w + Math.floor(x / o.cell)] > 0.02) n++; return n * o.cell; };
      return reach(29.8) - reach(29.1);
    };
    const old = lay(), soft = lay({ base: rough, pieces: [{ rings: [ring], meet: board }], foot: true }), hard = lay({ base: slick, pieces: [{ rings: [ring], meet: board }], foot: true });
    for (const g of [old, soft, hard]) expect(Math.abs(g.volumeOut / g.volumeIn - 1)).toBeLessThan(1e-4);
    expect(tongue(soft)).toBeGreaterThan(tongue(old) + 0.3);
    expect(tongue(soft)).toBeGreaterThan(tongue(hard) + 0.3);
  });

  it('a card with the mark is another drawing for the cache, and only then the map knows how much the paper drinks', () => {
    const on: MeetOn = { base: rough, pieces: [] };
    expect(meetKey({ ...on, foot: true })).not.toBe(meetKey(on));
    const draw = (meet: MeetOn): NonNullable<ReturnType<typeof buildHotLayerMap>> => buildHotLayerMap([{ points: [[100, 100], [400, 120]], widthMm: 4 }], 10, 5, 0.5, { above: [], below: [], over: true, meet }, { sim: 'wait' })!;
    const was = draw(on), now = draw({ ...on, foot: true });
    expect(was.sim).toBeDefined();
    expect(was.sim!.foot).toBeUndefined();
    expect(now.sim!.foot!.base.soak).toBe(rough.soak);
    expect(Array.from(now.data)).not.toEqual(Array.from(was.data));
  });

  it('the soft shadow (GLU-NEW-1) is another drawing for the cache and leaves the glue itself as it was', () => {
    const on: MeetOn = { base: board, pieces: [], foot: true };
    expect(meetKey({ ...on, shade: true })).not.toBe(meetKey(on));
    const draw = (meet: MeetOn): NonNullable<ReturnType<typeof buildHotLayerMap>> => buildHotLayerMap([{ points: [[100, 100], [400, 120]], widthMm: 4 }], 10, 5, 0.5, { above: [], below: [], over: true, meet }, { sim: 'wait' })!;
    expect(Array.from(draw({ ...on, shade: true }).data)).toEqual(Array.from(draw(on).data));
  });
});

describe('the quick glue comes down where the thread does', () => {
  const fall = (job: StrokeJob, z?: number): { x: number; vol: number; gave: number } => {
    const { c, gun } = strokeCase(job), hand = humanHand(c.hand, handSkill(job.skill), job.seed, { strokeSeconds: gun.stroke / gun.full }).map((s) => (z !== undefined && s.z < 8 ? { ...s, z } : s)), g = runGun(hand, gun, {});
    let gave = 0;
    for (let i = 1; i < hand.length; i++) gave += 0.5 * (g.q[i] + g.q[i - 1]) * (hand[i].t - hand[i - 1].t);
    const f = falls(hand, g.q, c.w, c.h, 4, gun.hot), vol = f.vol.reduce((a, b) => a + b, 0);
    return { x: f.x.reduce((s, x, i) => s + x * f.vol[i], 0) / vol, vol, gave };
  };
  const line = strokeJob([[0, 0], [0, 40]], 4, 0.5, 11).job;

  it('to the side the gun points at, further from higher up', () => {
    // (the gun leans half a radian over x: from 4 mm up the glue lands about 1.1 mm further that way than from 2 mm)
    const low = fall(line, 2), high = fall(line, 4);
    expect(low.x - high.x).toBeGreaterThan(0.6);
    expect(low.x - high.x).toBeLessThan(1.6);
  });

  it('nearly all of what the gun gives comes down, and the same every time', () => {
    for (const skill of [0, 0.25, 0.5, 0.75]) {
      const r = fall({ ...line, skill });
      expect(r.vol / r.gave).toBeGreaterThan(0.93);
      expect(r.vol / r.gave).toBeLessThan(1.02);
    }
    expect(fall(line)).toEqual(fall(line));
  });
});
