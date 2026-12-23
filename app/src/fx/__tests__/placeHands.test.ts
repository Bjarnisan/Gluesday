/** UI-123: the hand that brings, presses and carries pieces: where it is and when. */
import { describe, expect, it } from 'vitest';
import type { Project } from '../../model/types';
import { PLACE_MS, sizeOf } from '../../hands/hold';
import { mannerOf } from '../arriveMotion';
import { along, BringingHand, CarryingHand, COME_MS, GO_MS, SLOWER, type Coming } from '../overlay/placeHands';
import type { Pt } from '../types';

const room = { w: 1200, h: 800, mm: 4, dpr: 1 };
const who = { project: {} as Project, skill: 0.5, card: 'orange' as const, left: false };
const box = (x: number, y: number, s = 80): Pt[][] => [[[x, y], [x + s, y], [x + s, y + s], [x, y + s]]];
const piece = (over: Partial<Coming> = {}): Coming => ({ rings: box(500, 300), how: 'hand', tape: false, line: null, startMs: COME_MS, ms: 800, ...over });
const still = (p: Pt): Pt => p;
const seen = (at: Pt): boolean => at[0] >= 0 && at[0] <= room.w && at[1] <= room.h;

describe('a hand that places a piece', () => {
  it('comes with the piece from outside the view, presses it down and leaves', () => {
    const h = new BringingHand(who, room, [piece()]);
    const [dx, dy] = h.shift(0);
    expect(500 + dx > room.w || 300 + dy > room.h).toBe(true);
    expect(h.shift(COME_MS)).toEqual([0, 0]);
    const at = (t: number) => h.pose(t, still, 0, 0, [540, 340])!;
    expect(at(COME_MS + 100).pose).toBe('tips');
    const down = at(COME_MS + 700);
    expect(down).toMatchObject({ pose: 'point', away: 0 });
    // (a small piece is pressed near its rim, on the side of the hand, so that it is seen)
    expect(down.at.every((v, i) => v > [540, 340][i] + 5 && v < [580, 380][i])).toBe(true);
    expect(at(h.endMs).away).toBe(1);
    expect(h.endMs).toBe(COME_MS + 800 + GO_MS);
  });

  it('holds a small piece with the finger tips and a sheet with the whole hand', () => {
    const pose = (s: number) => new BringingHand(who, room, [piece({ rings: box(400, 200, s) })]).pose(COME_MS + 50, still, 0, 0, [0, 0])!.pose;
    expect([pose(80), pose(400)]).toEqual(['tips', 'pinch']);
    // (a sheet is pressed in the middle)
    expect(new BringingHand(who, room, [piece({ rings: box(400, 200, 400) })]).pose(COME_MS + 700, still, 0, 0, [600, 400])!.at).toEqual([600, 400]);
  });

  it('holds the edge that is nearest to its own side, right or left', () => {
    const grip = (left: boolean) => new BringingHand({ ...who, left }, room, [piece({ rings: box(560, 100) })]).pose(COME_MS, still, 0, 0, [0, 0])!.at;
    expect(grip(false)[0]).toBeGreaterThan(600);
    expect(grip(true)[0]).toBeLessThan(600);
  });

  it('lets a button go and leaves while it falls', () => {
    const h = new BringingHand(who, room, [piece({ how: 'drop', ms: 500 })]);
    h.pose(COME_MS - 1, still, 0, 0, [0, 0]);
    // (the finger tips stay as they were: a hand that opens would cover the button)
    const p = h.pose(COME_MS + 50, still, 0, 0, [0, 0])!;
    expect(p.pose).toBe('tips');
    expect(p.lift).toBeGreaterThan(0);
    expect(p.away).toBeGreaterThan(0);
    expect(h.endMs).toBe(COME_MS + GO_MS);
  });

  it('goes along with yarn and tape as they are laid', () => {
    const line: Pt[] = [[100, 300], [500, 300]];
    expect(along(line, 0.5)).toEqual([300, 300]);
    for (const [q, pose] of [[piece({ how: 'lay', line }), 'tips'], [piece({ tape: true, line }), 'point']] as const) {
      const h = new BringingHand(who, room, [q]);
      expect(h.carries).toBe(false);
      expect(h.pose(COME_MS, still, 0, 0, [0, 0])).toMatchObject({ pose, at: [100, 300], away: 0 });
      expect(h.pose(COME_MS + 800, still, 0, 0, [0, 0])!.at).toEqual([500, 300]);
    }
  });

  it('one hand taps every letter once', () => {
    const letters = [0, 1, 2, 3].map((i) => piece({ rings: box(200 + i * 100, 300), startMs: COME_MS + i * 100 }));
    const h = new BringingHand(who, room, letters);
    letters.forEach((l, i) => expect(h.pose(l.startMs + l.ms * 0.72, still, 0, 0, [0, 0])!.at).toEqual([240 + i * 100, 340]));
  });

  it('takes about a second in all, most of it at the work', () => {
    const ms = mannerOf(0.5).ms * SLOWER;
    expect(PLACE_MS).toBe(1000);
    expect(new BringingHand(who, room, [piece({ ms })]).endMs).toBeCloseTo(PLACE_MS, 6);
    expect(ms).toBeGreaterThan(COME_MS + GO_MS);
  });

  it('holds yarn with the ends of the fingers, beside its end', () => {
    const p = new BringingHand(who, room, [piece({ how: 'lay', line: [[100, 300], [500, 300]] })]).pose(COME_MS, still, 0, 0, [0, 0])!;
    // (further out than where it holds a sheet: nothing of the hand is ahead of the thread)
    expect(p.touch![1]).toBeGreaterThan(65);
  });

  it('is never wider than about half of a small card', () => {
    const card = { x: 300, y: 100, w: 296, h: 420 };
    expect(sizeOf({ ...room, card }) * 82).toBeCloseTo(296 * 0.55, 6);
    expect(sizeOf({ ...room, card: { ...card, w: 592, h: 700 } })).toBeCloseTo(sizeOf(room), 6);
  });

  it('is never wider than about a fifth of the view', () => {
    expect(sizeOf({ ...room, mm: 100 }) * 82).toBeCloseTo(room.w * 0.22, 6);
    expect(sizeOf({ ...room, mm: 1 })).toBeCloseTo(0.8, 6);
  });
});

describe('a hand at a piece that is dragged', () => {
  it('stays at the same place of the piece, gets see-through when it goes slowly, and leaves after it let go', () => {
    const h = new CarryingHand(who, room, 0);
    const first = h.pose(box(400, 300), 0, 0, null)!;
    let p = first, x = 400;
    for (let t = 16; t < 800; t += 16) p = h.pose(box((x += 8), 300), t, 0, null)!;
    expect(p.alpha).toBeGreaterThan(0.9);
    expect(p.away).toBe(0);
    expect(p.at[0] - x).toBeCloseTo(first.at[0] - 400, 6);
    for (let t = 800; t < 2400; t += 16) p = h.pose(box(x, 300), t, 0, null)!;
    expect(p.alpha).toBeLessThan(0.35);
    expect(h.pose(box(x, 300), 2400 + 60 + GO_MS, 0, 2400)!.away).toBe(1);
    expect(seen(first.at)).toBe(true);
  });
});
