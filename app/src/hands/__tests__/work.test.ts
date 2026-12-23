/** UI-123, step 3: hands with tools: what is in the hand, when it comes and goes, and where it has hold of things. */
import { describe, expect, it } from 'vitest';
import { matchHeld } from '../../burn/overlay';
import { drawNeedle, needleHeld } from '../../fx/overlay/needle';
import { FOLD_SECONDS, foldedAt, OPEN_SECONDS } from '../../snowflake/draw';
import { AFTER, BEFORE, foldingHands, openingHands } from '../../snowflake/hands';
import { MUG_R, type MugPose } from '../../spill/mug';
import { doing, handleAt, spinFor } from '../../spill/hands';
import { inHand, PointerHand, WAIT_MS } from '../atPointer';
import { COME_MS, GO_MS } from '../hold';

const prefs = { glitterStep: 'pour' as const, glitterInk: 'gold', glitterBusy: null };
const draw = { on: true, tool: 'crayon' as const, color: '#c81e32' };

describe('what is in the hand', () => {
  it('is the tool that is picked, in its colour', () => {
    expect(inHand({ tool: 'text' }, prefs, draw)).toEqual({ tool: 'crayon', colour: '#c81e32' });
    expect(inHand({ tool: 'text' }, prefs, { ...draw, on: false })).toBeNull();
    expect(inHand({ tool: 'glue' }, prefs, draw)!.tool).toBe('glue');
    expect(inHand({ tool: 'glitter' }, prefs, draw)!.tool).toBe('shaker');
    expect(inHand({ tool: 'glitter' }, { ...prefs, glitterStep: 'glue' }, draw)!.tool).toBe('glue');
  });
  it('is nothing for scissors, for picking, for blowing and while glitter falls', () => {
    for (const tool of ['lasso', 'select', 'pan', 'shape'] as const) expect(inHand({ tool }, prefs, draw)).toBeNull();
    expect(inHand({ tool: 'glitter' }, { ...prefs, glitterStep: 'blow' }, draw)).toBeNull();
    expect(inHand({ tool: 'glitter' }, { ...prefs, glitterBusy: 'pour' }, draw)).toBeNull();
  });
});

describe('a hand at the pointer', () => {
  const pen = { tool: 'crayon' as const, colour: '#000000' };
  it('has its tip exactly at the pointer, waits for the next stroke and then goes', () => {
    const h = new PointerHand(pen, [10, 20], 0, 1);
    expect(h.pose(0).away).toBe(1);
    h.move([30, 40]);
    expect(h.pose(COME_MS)).toMatchObject({ tip: [30, 40], away: 0, lift: 0 });
    h.release(1000);
    expect(h.pose(1000 + WAIT_MS)).toMatchObject({ away: 0 });
    expect(h.pose(1000 + WAIT_MS).lift).toBeGreaterThan(0);
    expect(h.over(1000 + WAIT_MS + GO_MS - 1)).toBe(false);
    expect(h.over(1000 + WAIT_MS + GO_MS)).toBe(true);
  });
  it('stays for a second stroke, and does not wait over a button', () => {
    const h = new PointerHand(pen, [0, 0], 0, 1);
    h.release(500);
    h.press([5, 5], 700);
    expect(h.pose(720)).toMatchObject({ away: 0, tip: [5, 5] });
    h.release(1000);
    h.leave(1010);
    expect(h.over(1010 + GO_MS)).toBe(true);
  });
  it('coming back on its way out, it does not jump', () => {
    const h = new PointerHand(pen, [0, 0], 0, 1);
    h.release(500);
    const t = 500 + WAIT_MS + GO_MS * 0.7, before = h.pose(t).away;
    h.press([0, 0], t);
    expect(h.pose(t).away).toBeGreaterThan(0);
    expect(Math.abs(h.pose(t).away - before)).toBeLessThan(0.3);
  });
});

describe('where things are held', () => {
  it('the match near its far end, below and to the right of the flame', () => {
    const [x, y] = matchHeld({ x: 10, y: 10 }, [100, 50], 5);
    expect(x - 150).toBeGreaterThan(5 * 30);
    expect(y - 100).toBeGreaterThan(5 * 20);
  });
  it('the needle at the eye, the same distance from the cloth all the way', () => {
    const line = [[0, 0], [100, 0]] as [number, number][];
    for (const u of [0.1, 0.5, 0.9]) {
      const [x, y] = needleHeld(line, u, '#b3262c');
      expect(Math.hypot(x - 100 * u, y)).toBeCloseTo(25, 6);
      expect(y).toBeLessThan(0);
    }
    expect(drawNeedle.length).toBe(4);
  });
  it('the mug by its handle, on the side of the hand', () => {
    const mug: MugPose = { x: 100, y: 80, dx: -1, dy: 0, tip: 0, spin: spinFor(false), fill: 1, lift: 0 };
    const [x, y] = handleAt(mug, [100, 80]), [lx] = handleAt({ ...mug, spin: spinFor(true) }, [100, 80]);
    expect(Math.hypot(x - 100, y - 80)).toBeGreaterThan(MUG_R);
    expect(x).toBeGreaterThan(100);
    expect(lx).toBeLessThan(100);
    // (lying on its side it is further along the way it fell)
    expect(handleAt({ ...mug, tip: Math.PI / 2 }, [100, 80])[0]).toBeLessThan(x);
  });
  it('nobody holds the mug while it lies there', () => {
    expect([0.1, 1.5, 3, 3.6].map((t) => doing('idle', { kind: 'knock', t }, false))).toEqual(['nudge', null, 'hold', null]);
    expect([doing('ring', null, true), doing('towel', null, true), doing('towel', null, false), doing('idle', null, true)]).toEqual(['hold', 'dab', null, null]);
  });
});

describe('the snowflake', () => {
  it('there is a hand at every fold, at the edge that moves, and none when the snipping starts', () => {
    for (const [t, layer, at] of [[0.5, 8, [-0.5, -0.96]], [1, 0, [0.95, 0.12]], [1.3, 5, [-0.95, 0.12]], [1.75, 3, [-0.5, 0.95]]] as const) {
      const [x, y] = foldedAt(120, layer, [at[0], at[1]], t);
      expect(foldingHands(120, t, false).some((h) => h.pose.away === 0 && Math.hypot(h.pose.at[0] - x, h.pose.at[1] - y) < 1e-6)).toBe(true);
    }
    expect(foldingHands(120, 0, false)).toEqual([]);
    expect(foldingHands(120, FOLD_SECONDS, false)).toEqual([]);
  });
  it('no hand jumps from one fold to the next', () => {
    let last = new Map<boolean, readonly number[]>();
    for (let t = 0; t <= FOLD_SECONDS; t += 1 / 120) {
      const now = new Map(foldingHands(120, t, false).map((h) => [h.left, h.pose.at]));
      for (const [k, p] of now) if (last.has(k)) expect(Math.hypot(p[0] - last.get(k)![0], p[1] - last.get(k)![1])).toBeLessThan(26);
      last = now;
    }
  });
  it('two hands open it and leave', () => {
    const [r, l] = openingHands(BEFORE + OPEN_SECONDS / 2);
    expect(r.pose.at[0] + l.pose.at[0]).toBeCloseTo(560, 6);
    expect([openingHands(0)[0].pose.away, openingHands(BEFORE)[0].pose.away, openingHands(BEFORE + OPEN_SECONDS + AFTER)[0].pose.away]).toEqual([1, 0, 1]);
  });
});
