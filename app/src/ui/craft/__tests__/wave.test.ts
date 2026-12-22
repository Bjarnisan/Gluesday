/** The plan of the paper wave (UI-34, 35, 36, 39, SKL-67). How it plays in a browser: tests/ui/craft.mjs. */
import { describe, expect, it } from 'vitest';
import { PIECE_MAX_MS, pieceFrames, planWave, waveDuration, type PieceBox, type PieceKind } from '../wave';

const box = (x: number, y: number, w = 40, h = 30): PieceBox => ({ x, y, w, h, kind: 'chip' });
const grid = Array.from({ length: 60 }, (_, i) => box((i % 10) * 140, Math.floor(i / 10) * 140));

describe('how long a wave lasts (UI-36)', () => {
  it('220 + 520 x the change, between 220 and 700 ms', () => {
    expect(waveDuration(0)).toBe(220);
    expect(waveDuration(0.25)).toBe(350);
    expect(waveDuration(-0.5)).toBe(480);
    expect(waveDuration(1)).toBe(700);
    expect(waveDuration(-1)).toBe(700);
  });
  it('depends on the size of the change, not on the level (UI-32)', () => {
    const p = (from: number, to: number) => planWave({ from, to, origin: { x: 0, y: 0 }, pieces: grid });
    expect(p(0, 0.25).duration).toBe(p(0.75, 1).duration);
    expect(p(0, 0.25).pieces).toEqual(p(1, 0.75).pieces);
  });
});

describe('who moves when (UI-35, UI-36)', () => {
  for (const change of [0.01, 0.25, 0.5, 1]) {
    const plan = planWave({ from: 0, to: change, origin: { x: 700, y: 420 }, pieces: grid });
    it(`every piece starts and ends inside the wave (change ${change})`, () => {
      for (const p of plan.pieces) {
        expect(p.delay).toBeGreaterThanOrEqual(0);
        expect(p.delay + p.duration).toBeLessThanOrEqual(plan.duration);
        expect(p.duration).toBeLessThanOrEqual(PIECE_MAX_MS);
      }
      expect(Math.max(...plan.pieces.map((p) => p.delay + p.duration))).toBe(plan.duration);
    });
  }
  it('spreads out from where the change was made', () => {
    const plan = planWave({ from: 0.5, to: 1, origin: { x: 0, y: 0 }, pieces: [box(5, 5), box(300, 0), box(900, 0)] });
    const d = plan.pieces.map((p) => p.delay);
    expect(d[0]).toBeLessThan(d[1]);
    expect(d[1]).toBeLessThan(d[2]);
  });
  it('a big sheet under the hand starts at once', () => {
    const plan = planWave({ from: 0, to: 1, origin: { x: 500, y: 500 }, pieces: [box(0, 0, 1000, 1000), box(1200, 500)] });
    expect(plan.pieces[0].delay).toBe(0);
  });
  it('the pointer has one moment, half way', () => {
    expect(planWave({ from: 0, to: 1, origin: { x: 0, y: 0 }, pieces: grid }).midpoint).toBe(350);
  });
  it('an empty screen is fine', () => {
    expect(planWave({ from: 0, to: 1, origin: { x: 0, y: 0 }, pieces: [] }).pieces).toEqual([]);
  });
});

describe('how a piece moves (UI-34, UI-35)', () => {
  const kinds: PieceKind[] = ['chip', 'sheet', 'tape'];
  const turn = (f: Keyframe) => Math.abs(parseFloat(String(f.rotate)));
  it('starts and ends exactly at rest, so nothing jumps', () => {
    for (const k of kinds)
      for (const dir of ['up', 'down'] as const) {
        const f = pieceFrames(k, dir, 80, 1);
        expect(f[f.length - 1]).toEqual(f[0]);
        expect(f[0]).toMatchObject({ translate: '0px 0px', rotate: '0deg' });
      }
  });
  it('scissors take several snips going down, the knife one pass going up', () => {
    expect(pieceFrames('chip', 'down', 80, 1).length).toBeGreaterThan(pieceFrames('chip', 'up', 80, 1).length);
  });
  it('only translate, rotate and the opacity of tape: nothing that lays anything out', () => {
    for (const k of kinds) for (const f of pieceFrames(k, 'down', 80, 1)) for (const p of Object.keys(f)) expect(['translate', 'rotate', 'offset', ...(k === 'tape' ? ['opacity'] : [])]).toContain(p);
  });
  it('a big sheet turns so little that its edge moves no more than about 2 px', () => {
    for (const size of [200, 600, 1400]) {
      const deg = Math.max(...pieceFrames('sheet', 'down', size, 1).map(turn));
      expect(Math.tan((deg * Math.PI) / 180) * (size / 2)).toBeLessThanOrEqual(2);
    }
  });
});
